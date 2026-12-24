// The right-click on a thing Claude names (chat/word-menu.js). What this checks, in the transcript: a file, a commit, a
// PR, a block and a table have the board's menu, each with its own rows; plain words, a web page's link and words you have
// selected keep the Mac's; the Finder is asked for the file and opens nothing; a table is copied as rows, tab-separated
// and as HTML; Ask Claude… hands over the thing's words and nothing is typed before. Over Claude's terminal: the same on a
// link and on a block of its newest reply, and Claude is sent none of that press, while a right-click on plain words goes
// on to it as before; a ⌃-click is a right one there, and opens no link.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { IS_LINUX } from '../../lib/platform.mjs';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = realpathSync(tmpDir('peix-wmenu-'));
const cwd = join(dir, 'shop');
const screen = join(dir, 'screen.json');
const prs = join(dir, 'prs.json');
const opened = join(dir, 'opened');

mkdirSync(join(cwd, 'src'), { recursive: true });
writeFileSync(join(cwd, 'src', 'cart.mjs'), 'export {};\n');

for (const part of ['web', 'api']) {
  mkdirSync(join(cwd, part, 'util'), { recursive: true });
  writeFileSync(join(cwd, part, 'util', 'index.mjs'), 'export {};\n');
}

for (const args of [
  ['init', '-q', '-b', 'main'],
  ['add', '.'],
]) {
  execFileSync('git', ['-C', cwd, ...args]);
} // names are found in a repo

writeFileSync(prs, JSON.stringify({ 'acme/shop#12': { state: 'OPEN', title: 'The totals' } }));

const COMMAND = 'git status --short';

const reply = `Look at [cart.mjs](src/cart.mjs#L3), on shop#12; the docs are at https://docs.example.com/tax.

Plain words here.

Two of \`util/index.mjs\`.

\`\`\`bash
${COMMAND}
\`\`\`

| item | tax |
|---|---|
| tea | 0.23 |
| <b>jam</b> \\| jelly | 0.06 |`;

writeFileSync(
  screen,
  JSON.stringify({
    screen: [
      '⏺ Look at cart.mjs (src/cart.mjs#L3), on shop#12; the docs are at https://docs.example.com/tax.',
      '',
      '  Plain words here.',
      '',
      '  Two of util/index.mjs.',
      '',
      `  ${COMMAND}`,
      '',
    ],
  }),
);

const LOGIN = basename(userInfo().shell || 'zsh'); // the shell a tab is, as the server reads it (LOGIN_SHELL)

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: {
    FAKE_SCREEN: screen,
    FAKE_TUI: 'fullscreen',
    FAKE_MACOPEN_LOG: opened,
    BUSCTL_BIN: fileURLToPath(new URL('../fakes/fakemacopen.mjs', import.meta.url)), // Linux's file manager is asked through it
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: prs,
  },
};

export default async function (ctx) {
  const { assert } = ctx;
  const out = {};

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'Totals',
      prompt: 'why? https://github.com/acme/shop/pull/12',
      reply,
      at: new Date(Date.now() - 60_000),
    },
  ]);

  const [{ id }] = chats;

  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'its card' });
  await ctx.openChat(id);
  await ctx.waitFor(`document.querySelector('#log a.plnk')`, { what: 'the PR, a link', timeout: 15_000 });
  await ctx.settle();

  // a right-click as a hand's: the press, then the menu's event
  const right = async (find, given = {}) => {
    const at = await ctx.evaluate(
      `(range => { const el = ${find}; el.scrollIntoView?.({ block: 'nearest' }); const rect = el.getBoundingClientRect(); return { x: rect.left + Math.min(12, rect.width / 2), y: rect.top + rect.height / 2 }; })()`,
    );

    await ctx.evaluate(
      `window.ctxLeft = null; document.addEventListener('contextmenu', event => { window.ctxLeft = !event.defaultPrevented; event.preventDefault(); }, { once: true });`,
    );

    const press = { ...at, button: 'right', buttons: 2, clickCount: 1, ...given };

    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
    await ctx.settle();
    await ctx.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...press });
    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...press, buttons: 0 });
    await ctx.settle();

    return ctx.evaluate(
      `({ open: document.querySelector('#ctxm').open, from: document.querySelector('#ctxm').open && [...document.querySelectorAll('#ctxm button')].map(row => { const said = row.cloneNode(true); said.querySelector('.csub')?.remove(); return said.textContent.trim(); }), left: window.ctxLeft })`,
    );
  };

  const take = label =>
    ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.startsWith(${JSON.stringify(label)})).click()`,
    );

  const shut = () => ctx.evaluate(`document.querySelector('#ctxm').close()`);
  const text = `document.querySelector('#log .msg.assistant .text')`;

  out.file = await right(`${text}.querySelector('a')`);
  await ctx.shot('file');
  assert.ok(out.file.open, 'a file has the menu');

  for (const row of [
    'Open it beside',
    'Open it in VS Code',
    'Show it in the Finder',
    'Copy its path',
    'Ask Claude about it…',
  ]) {
    assert.ok(out.file.from.includes(row), `${row}: ${out.file.from}`);
  }

  await take('Show it in the Finder');
  for (let look = 0; look < 40 && !existsSync(opened); look++) await ctx.sleep(100);
  const shown = JSON.parse(readFileSync(opened, 'utf8').trim());
  const cart = join(cwd, 'src', 'cart.mjs');

  if (IS_LINUX) assert.deepEqual(shown.slice(-5), ['ShowItems', 'ass', '1', pathToFileURL(cart).href, '']);
  else assert.deepEqual(shown, ['-R', cart]);

  const gone = await ctx.server.post('api/finder', { path: join(cwd, 'gone.mjs') });

  assert.equal(gone.status, 404);
  assert.equal((await ctx.server.post('api/finder', { path: 'src/cart.mjs' })).status, 400, 'a whole path alone');

  // a name two files have: the list says which, and no one of them is shown or copied for the other
  await ctx.waitFor(`${text}.querySelector('code a[href]')`, { what: 'the name two files have, a link' });
  out.two = await right(`${text}.querySelector('code a')`);
  assert.deepEqual(out.two.from, ['Open it beside', 'Open it in VS Code', 'Copy its path', 'Ask Claude about it…']);
  await take('Open it beside');
  await ctx.waitFor(`document.querySelectorAll('#ctxm button').length === 2`, { what: 'the two files, to pick' });
  await shut();

  out.pr = await right(`${text}.querySelector('a.plnk')`);
  assert.ok(out.pr.from.includes('Open the PR') && out.pr.from.includes('Its timeline'), `${out.pr.from}`);
  await shut();

  // the Mac's own, on what is no thing
  assert.deepEqual(await right(`${text}.querySelectorAll('p')[1]`), { open: false, from: false, left: true });

  assert.equal(
    (await right(`[...${text}.querySelectorAll('a')].find(el => el.href.includes('docs.example'))`)).open,
    false,
  );

  await ctx.evaluate(`getSelection().selectAllChildren(${text}.querySelector('pre code'))`);
  assert.equal((await right(`${text}.querySelector('pre code')`)).open, false, 'words you selected');
  await ctx.evaluate(`getSelection().removeAllRanges()`);

  // a block, a table
  out.block = await right(`${text}.querySelector('pre code')`);
  assert.deepEqual(out.block.from, [`Type in ${LOGIN}`, 'Copy it', 'Ask Claude about it…']);
  await ctx.shot('block');
  await take('Ask Claude about it…');

  const asked = async () => {
    await ctx.waitFor(`document.querySelector('#give').open`, { what: 'the sheet, with its words' });

    return ctx.evaluate(
      `(() => { const words = document.querySelector('#giveText').value; document.querySelector('#give').close(); return words; })()`,
    );
  };

  assert.equal((await asked()).trim(), `\`\`\`bash\n${COMMAND}\n\`\`\``);

  await ctx.evaluate(
    `window.copied = null; navigator.clipboard.write = async ([item]) => { window.copied = { text: await (await item.getType('text/plain')).text(), html: await (await item.getType('text/html')).text() }; };`,
  );

  out.table = await right(`${text}.querySelector('td')`);
  assert.deepEqual(out.table.from, ['Copy its rows', 'Ask Claude about it…']);
  await ctx.shot('table');
  await take('Copy its rows');
  await ctx.waitFor(`window.copied`, { what: 'the table copied' });
  out.copied = await ctx.evaluate(`window.copied`);
  assert.equal(out.copied.text, 'item\ttax\ntea\t0.23\njam | jelly\t0.06');
  assert.match(out.copied.html, /^<table><tr><th>item<\/th><th>tax<\/th><\/tr><tr><td>tea<\/td>/);

  // beside the chat, by the same function a press on the link has
  await right(`${text}.querySelector('a')`);
  await take('Open it beside');
  await ctx.waitFor(`document.querySelector('.ptab.on[data-tab*="cart.mjs"]')`, { what: 'the file on a tab' });
  await ctx.key('Escape');

  // over Claude's terminal, which asks for every mouse event
  await ctx.key('KeyC');

  await ctx.waitFor(`(window.peix.screen(0) || []).some(row => row.includes('git status'))`, {
    what: 'the reply on the screen',
  });

  await ctx.waitPrompt();

  await ctx.evaluate(`(() => {
    window.sent = [];
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) { if (typeof data === 'string' && data.includes('"in"')) window.sent.push(JSON.parse(data).d); return send.call(this, data); };
    return new Promise(done => window.peix.xt(0).write('\\x1b[?1003h\\x1b[?1006h', done));
  })()`);

  await ctx.waitFor(`document.querySelector('#termBody .offl .offb')`, { what: 'its button, the block found' });
  await ctx.settle();

  // a point of the terminal by the words of a row
  const cell = (words, into = 1) => `({ getBoundingClientRect: () => {
    const xt = window.peix.xt(0), box = document.querySelector('#termBody .xterm-screen').getBoundingClientRect(), buffer = xt.buffer.active;
    const rows = Array.from({ length: xt.rows }, (_, row) => buffer.getLine(buffer.viewportY + row).translateToString(true));
    const row = rows.findLastIndex(said => said.includes(${JSON.stringify(words)})), col = rows[row].indexOf(${JSON.stringify(words)}) + ${into};
    return new DOMRect(box.left + (col * box.width) / xt.cols, box.top + (row * box.height) / xt.rows, box.width / xt.cols, box.height / xt.rows);
  } })`;

  // the attach's repaint moves the rows once
  const where = () => ctx.evaluate(`(rect => [rect.x, rect.y].join())(${cell('cart.mjs')}.getBoundingClientRect())`);

  for (let was = '', now = await where(); was !== now; was = now, now = await where()) await ctx.sleep(500);

  const presses = () =>
    ctx.evaluate(`window.sent.splice(0).filter(data => /\\[<(?:[0-9]|1[0-9]|2[0-9]);.*[mM]$/.test(data))`);

  await presses();
  out.termLink = await right(cell('cart.mjs'));
  await ctx.shot('terminal');
  assert.deepEqual(out.termLink.from, out.file.from, 'the same rows on the same link');
  await shut();
  out.termBlock = await right(cell(COMMAND, 4));
  assert.deepEqual(out.termBlock.from, out.block.from);
  await shut();
  assert.deepEqual(await presses(), [], 'Claude hears of neither');

  out.ctrl = await right(cell('cart.mjs'), { button: 'left', buttons: 1, modifiers: 2 });
  assert.deepEqual(await presses(), [], 'nor of a ⌃-click');
  await shut();

  assert.equal((await right(cell('Plain words', 3))).open, false);
  out.plain = await presses();

  assert.ok(
    out.plain.some(data => /\[<2;.*M$/.test(data)),
    'one on plain words is Claude’s, as before',
  );

  return out;
}
