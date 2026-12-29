// The button on a query or a command (chat/block-button.js). What this checks. In the transcript: on every block something
// takes, one that came late too, always in sight, a folded one's on its row, where a press takes it and opens no fold; not among the words. Over
// Claude's terminal, on the newest reply's blocks: on the blank row above one, by its code; where words stand right above,
// at the end of its first line; where that is full, of its last; the same query in an older reply has none; a press hands
// over the block as Claude wrote it and Claude hears nothing of it; the ▾ lists what else can be done; a wheel over it is
// the terminal's; a drag, a question, a panel of Claude's own, a line of it gone and the switch each leave none, and it is
// back after.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chatLines, makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-button-');
const cwd = join(dir, 'orders');
const screen = join(dir, 'screen.json');

mkdirSync(cwd);

const QUERY = `select id, state
from ledger.entries
where state = 'pending';`;

const LONG = `kubectl --context dev get pods --namespace orders --selector app=orders --output wide --watch --sort-by=.metadata.creationTimestamp --all-namespaces | head -20`;

const FOLD = Array.from({ length: 8 }, (_, line) => `echo ${line}`).join('\n');
const fence = (lang, text) => `\`\`\`${lang}\n${text}\n\`\`\``;
const older = `Before:\n\n${fence('sql', QUERY)}`;
const reply = `The stuck ones:\n\n${fence('sql', QUERY)}\n\nThen:\n${fence('bash', 'git status --short')}\n\nAnd:\n${fence('bash', LONG)}\n\n${fence('bash', FOLD)}`;

const drawn = (text, columns) => {
  const rows = [];
  let row = '';

  for (const word of text.split(' ')) {
    if (row && `${row} ${word}`.length > columns) {
      rows.push(row);
      row = word;
    } else row = row ? `${row} ${word}` : word;
  }

  return [...rows, row];
};

const lines = columns => [
  '⏺ Before:',
  '',
  ...QUERY.split('\n').map(row => `  ${row}`),
  '',
  '> And the stuck ones?',
  '',
  '⏺ The stuck ones:',
  '',
  ...QUERY.split('\n').map(row => `  ${row}`),
  '',
  '  Then:',
  '  git status --short',
  '',
  '  And:',
  ...drawn(LONG, columns).map(row => `  ${row}`),
  '',
  ...FOLD.split('\n').map(row => `  ${row}`),
  '',
];

writeFileSync(screen, JSON.stringify({ screen: lines(134) }));

export const meta = { server: true, fake: true, fixture: 'auto', env: { FAKE_SCREEN: screen, FAKE_TUI: 'fullscreen' } };

export default async function (ctx) {
  const out = {};
  const at = seconds => new Date(Date.now() - seconds * 1000);
  const { chats } = makeFixture(ctx.fixture.dir, [{ cwd, title: 'Stuck', prompt: 'why?', reply: older, at: at(600) }]);
  const [{ id, file }] = chats;

  writeFileSync(
    file,
    [
      ...chatLines({ id, cwd, prompt: 'why?', reply: older, at: at(600) }),
      ...chatLines({ id, cwd, prompt: 'And the stuck ones?', reply, at: at(300) }),
    ]
      .map(line => `${JSON.stringify(line)}\n`)
      .join(''),
  );

  await ctx.evaluate(`(() => {
    window.pressed = [];
    const take = label => given => window.pressed.push({ label, ...given });
    window.peix.ext.register('acme', {
      blocks: block => block.kind === 'sql' ? new Promise(done => setTimeout(done, 400, { label: 'Run orders · production', tone: 'production', fn: take('sql') }))
        : block.text.startsWith('git') ? { label: 'Take it', fn: take('git') } : null,
    });
  })()`);

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'the card' });
  await ctx.openChat(id);

  // in the transcript
  await ctx.waitFor(`document.querySelectorAll('#log .offb').length === 5`, { what: 'a button a block' });
  await ctx.settle();
  await ctx.shot('1-transcript');

  out.log = await ctx.evaluate(
    `[...document.querySelectorAll('#log .offb')].map(el => [el.parentElement.className || el.parentElement.localName, el.querySelector('.offgo').textContent, el.querySelectorAll('button').length])`,
  );

  ctx.assert.deepEqual(out.log[0], ['codebox', 'Run orders · production', 1]);
  ctx.assert.deepEqual(out.log.at(-1).slice(0, 1), ['summary']);
  ctx.assert.equal(out.log[2][2], 2, 'two things to do with one');
  ctx.assert.ok(await ctx.evaluate(`document.querySelector('#log .offb').checkVisibility({ opacityProperty: true })`));
  await ctx.evaluate(`document.querySelectorAll('#log .offb .offgo')[1].click()`);
  await ctx.waitFor(`window.pressed.length === 1`, { what: 'its press' });
  ctx.assert.equal(await ctx.evaluate(`window.pressed[0].text`), QUERY);
  ctx.assert.match(await ctx.evaluate(`window.pressed[0].before`), /^The stuck ones:/);

  // the narrow window he keeps beside another
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 520,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.settle();
  await ctx.shot('2-transcript-narrow');

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1700,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });

  // over Claude's terminal
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.waitFor(`document.querySelectorAll('#termBody .offl .offb').length === 4`, { what: 'the buttons over it' });
  await ctx.settle();
  await ctx.shot('3-terminal');

  const spots = () =>
    ctx.evaluate(`(() => {
      const xt = window.peix.xt();
      const box = document.querySelector('#termBody .xterm-screen').getBoundingClientRect();
      const [width, height] = [box.width / xt.cols, box.height / xt.rows];
      const buffer = xt.buffer.active;
      const text = row => buffer.getLine(buffer.viewportY + row).translateToString(true);
      return [...document.querySelectorAll('#termBody .offl .offb')].map(el => {
        const at = el.getBoundingClientRect();
        const row = Math.round((at.top - box.top) / height);
        const col = Math.round((at.left - box.left) / width);
        return { label: el.querySelector('.offgo').textContent, row: text(row), under: text(row + 1), col, free: !text(row).slice(col, col + Math.ceil(at.width / width)).trim(), fits: at.right <= box.right };
      });
    })()`);

  // the grid is the pane's a moment after it comes up: the rows drawn again
  for (let look = 0; look < 40 && !/head -20$/.test((out.spots = await spots())[2]?.row); look++) await ctx.sleep(100);

  ctx.assert.ok(
    out.spots.every(spot => spot.free && spot.fits),
    'over no word',
  );

  ctx.assert.deepEqual([out.spots[0].row, out.spots[0].under.trim(), out.spots[0].col], ['', 'select id, state', 2]);
  ctx.assert.equal(out.spots[1].row, '  git status --short', 'words above it: at the end of its line');
  ctx.assert.match(out.spots[2].row, /head -20$/, 'its first line full: at the end of its last');
  ctx.assert.equal(out.spots[3].under.trim(), 'echo 0');

  const mouse = async (selector, type, more = {}) => {
    const point = await ctx.evaluate(
      `(rect => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
    );

    await ctx.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', buttons: 1, clickCount: 1, ...more });
  };

  // what the page sends Claude, from here on
  await ctx.evaluate(`(() => {
    window.sent = [];
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) { if (typeof data === 'string' && data.includes('"in"')) window.sent.push(JSON.parse(data).d); return send.call(this, data); };
    window.keys = document.querySelector('#termBody textarea');
    window.keys.focus();
    return new Promise(done => window.peix.xt().write('\\x1b[?1003h\\x1b[?1006h', done));
  })()`);

  const first = '#termBody .offl .offgo';

  await ctx.waitFor(`document.querySelectorAll('${first}').length === 4`, {
    what: 'the buttons, with the mouse Claude’s',
  });

  // with room for it the terminal goes under the header a moment after it comes up, and the buttons with it (checkRoom)
  await ctx.waitFor(`document.querySelector('#term').classList.contains('under')`, { what: 'it under the header' });
  await ctx.settle();
  await mouse(first, 'mousePressed');
  await mouse(first, 'mouseReleased');
  await ctx.waitFor(`window.pressed.length === 2`, { what: 'a press over the terminal' });
  ctx.assert.equal(await ctx.evaluate(`window.pressed[1].text`), QUERY);

  ctx.assert.deepEqual(
    await ctx.evaluate(`window.sent.filter(data => /\\[<(?:0|2);/.test(data))`),
    [],
    'no press of it is Claude’s',
  );

  ctx.assert.ok(await ctx.evaluate(`document.activeElement === window.keys`), 'the keys stay where they were');

  // what else it can do
  await mouse('#termBody .offl .offmore', 'mousePressed');
  await mouse('#termBody .offl .offmore', 'mouseReleased');
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the rest of it' });
  await ctx.settle();
  await ctx.shot('4-more');
  out.more = await ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].map(row => row.textContent)`);
  ctx.assert.equal(out.more.at(-1), 'Take it');
  await ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].at(-1).click()`);
  await ctx.waitFor(`window.pressed.length === 3`, { what: 'the other offer' });

  // the wheel over one is the terminal's
  await ctx.evaluate(`window.sent = []`);
  await mouse(first, 'mouseWheel', { deltaX: 0, deltaY: -120, button: 'none', buttons: 0 });
  await ctx.waitFor(`window.sent.some(data => /\\[<64;/.test(data))`, { what: 'the wheel, Claude’s' });

  const count = () => ctx.evaluate(`document.querySelectorAll('#termBody .offl .offb').length`);

  await ctx.waitFor(`document.querySelectorAll('${first}').length === 4`, { what: 'back, the rows still' });

  // a drag over the words
  const edge = await ctx.evaluate(
    `(rect => ({ x: rect.right - 30, y: rect.top + 200 }))(document.querySelector('#termBody .xterm-screen').getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    ...edge,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });

  ctx.assert.equal(await count(), 0, 'none under a drag');

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    ...edge,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });

  ctx.assert.equal(await count(), 4, 'let go');

  // a line of it another's: Claude's panel over part of the block
  const write = text =>
    ctx.evaluate(
      `new Promise(done => window.peix.xt().write(${JSON.stringify(text)}, () => requestAnimationFrame(() => done())))`,
    );

  const line = await ctx.evaluate(
    `(() => { const xt = window.peix.xt(), buffer = xt.buffer.active; return Array.from({ length: xt.rows }, (_, row) => buffer.getLine(buffer.viewportY + row).translateToString(true)).findLastIndex(row => row.includes('from ledger.entries')) + 1; })()`,
  );

  await write(`\x1b7\x1b[${line};60H│ + a line of the diff\x1b8`);
  await ctx.waitFor(`document.querySelectorAll('${first}').length === 3`, { what: 'none on that one' });
  await write(`\x1b7\x1b[${line};60H                      \x1b8`);
  await ctx.waitFor(`document.querySelectorAll('${first}').length === 4`, { what: 'whole again' });

  // the blank row above it drawn again, by spaces: blank still
  const above = () => ctx.evaluate(`document.querySelector('#termBody .offl .offat').classList.contains('above')`);

  await write(`\x1b7\x1b[${line - 2};1H${' '.repeat(40)}\x1b8`);
  await ctx.settle();
  ctx.assert.ok(await above(), 'a row of spaces is a blank one');

  // a panel of Claude's own where its prompt was
  const rule = await ctx.evaluate(
    `(() => { const xt = window.peix.xt(), buffer = xt.buffer.active; return Array.from({ length: xt.rows }, (_, row) => buffer.getLine(buffer.viewportY + row).translateToString(true)).findLastIndex(row => /^\\s*[❯>]/.test(row)) + 1; })()`,
  );

  await write(`\x1b7\x1b[${rule};1HX Select model\x1b8`);
  await ctx.waitFor(`document.querySelectorAll('${first}').length === 0`, { what: 'none while its panel is open' });
  await write(`\x1b7\x1b[${rule};1H❯              \x1b8`);
  await ctx.waitFor(`document.querySelectorAll('${first}').length === 4`, { what: 'back with its prompt' });

  // the switch
  await ctx.evaluate(`document.querySelector('#blockButtons').click()`);
  ctx.assert.equal(await count(), 0);
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#log .offb').length`), 0);
  ctx.assert.equal((await ctx.peix('prefs()')).blockButtons, false);
  await ctx.evaluate(`document.querySelector('#blockButtons').click()`);
  ctx.assert.equal(await count(), 4);

  // a question open: none, though the reply is still drawn over it
  await ctx.type('/permission');

  await ctx.waitFor(
    `document.querySelector('#slist > .card[data-id="${id}"]').matches('.ask, .asking, [data-rank="0"]') || window.peix.session('${id}').status === 'waiting'`,
    { what: 'it asks' },
  );

  await ctx.waitFor(`document.querySelectorAll('${first}').length === 0`, { what: 'none while it asks' });

  ctx.assert.ok(
    (await ctx.screen()).some(row => row.includes('where state')),
    'its reply in sight',
  );

  return out;
}
