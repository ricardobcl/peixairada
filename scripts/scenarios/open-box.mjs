// The boxes that open anything (2026-12-24): a new tab's and ⌥⌘L's, one list by one function (js/pickers/open-box.js).
// What the text is comes first (a port, a PR by its number, a ticket's key, a path with its line, an address), then what
// it names here (an open tab, the chat's pages, a file of the repo, the newest in Downloads), the web last. ⏎ before the
// files are in waits for them. A file opens beside the chat at its line, where the new tab was, one of Downloads and one
// on a branch alone too; from ⌥⌘L ⌘⏎ puts it on a tab behind and ⌥⏎ in your editor, and one on a tab already is that
// tab's row. Downloads is not read until a box is opened. ⌘L edits the address of the page in front.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';

const dir = realpathSync(tmpDir('peix-openbox-'));
const repo = join(dir, 'shop');
const downloads = join(dir, 'down');

for (const file of ['src/cart/total.ts', 'src/cart/index.ts', 'docs/checkout.md', 'server.mjs']) {
  mkdirSync(join(repo, file, '..'), { recursive: true });
  writeFileSync(join(repo, file), file);
}

const git = (...args) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });

execFileSync('git', ['init', '-q', repo]);
git('add', 'server.mjs');
git('commit', '-qm', 'one');
git('checkout', '-qb', 'old-till');
git('mv', 'server.mjs', 'till.mjs');
git('commit', '-qm', 'two');
git('checkout', '-q', '-');
execFileSync('git', ['-C', repo, 'remote', 'add', 'origin', 'https://github.com/acme/shop.git']);
mkdirSync(downloads);
writeFileSync(join(downloads, 'invoice-december.pdf'), 'x');
writeFileSync(join(downloads, 'total-by-month.csv'), 'month,total\nMay,12\nJune,14\n');

const prs = join(dir, 'prs.json');

writeFileSync(prs, JSON.stringify({ 'acme/shop#57': { state: 'OPEN', title: 'Add up the cart' } }));

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  prefs: { autoTile: false },
  env: { FAKEGH_PRS: prs, DOWNLOADS_DIR: downloads },
};

export default async function (ctx) {
  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd: repo,
      title: 'The cart’s total',
      prompt: 'see https://github.com/acme/shop/pull/57',
      reply: 'On it.',
      at: new Date(Date.now() - 60_000),
    },
  ]);

  const [chat] = chats;

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      window.__posts = [];
      window.webkit = { messageHandlers: { hub: { postMessage: msg => window.__posts.push(msg) } } };
      window.__asked = [];
      window.__slow = 0;
      const real = window.fetch;
      window.fetch = async (url, opts) => {
        if (/named-files|downloads/.test(String(url))) window.__asked.push(String(url));
        if (/named-files/.test(String(url)) && window.__slow) await new Promise(done => setTimeout(done, window.__slow));
        return real(url, opts);
      };`,
  });

  // a number alone is a PR of the folder's repository, which the server asks git for on a poll of its own
  await waitFor(async () => (await ctx.server.api('api/sessions')).body.repos[repo], {
    what: 'the folder’s repository',
    timeout: 20_000,
  });

  await ctx.reload();

  await ctx.waitFor(`window.peix.session(${JSON.stringify(chat.id)})?.prs?.some(pr => pr.title)`, {
    what: 'its PR',
    timeout: 20_000,
  });

  await ctx.openChat(chat.id);
  await ctx.sleep(300);
  ctx.assert.deepEqual(await ctx.evaluate(`window.__asked`), [], 'nothing read by the board itself');

  const press = (box, key) =>
    ctx.evaluate(
      `document.querySelector(${JSON.stringify(box)}).dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true }))`,
    );

  const rows = where =>
    ctx
      .evaluate(
        `JSON.stringify([...document.querySelectorAll(${JSON.stringify(`${where} .pkrow`)})].map(row => [
          [...row.classList].find(name => ['chat', 'pr', 'ticket', 'url', 'tab', 'file', 'action', 'project', 'skill', 'toggle'].includes(name)),
          row.querySelector('.n').textContent, row.title]))`,
      )
      .then(JSON.parse);

  const blank = () => ctx.waitFor(`document.activeElement?.matches('.paddr')`, { what: 'a new tab’s box' });
  const front = () => ctx.evaluate(`window.peix.state().halves[1]`);

  const newTab = async () => {
    await ctx.cmd('KeyT');
    await blank();
  };

  const typed = async text => {
    await ctx.fill('.paddr', text);

    await ctx.waitFor(`window.__asked.at(-1)?.endsWith(${JSON.stringify(`q=${encodeURIComponent(text)}`)})`, {
      what: `${text} asked about`,
    });

    await ctx.sleep(150);
    return rows('.gblank');
  };

  // a page first, then a new tab: the chat's pages and the newest downloads under an empty box
  await ctx.key('KeyE');
  await ctx.waitFor(`/^ide:http/.test(window.peix.state().halves[1] || '')`, { what: 'the editor', timeout: 15_000 });
  await ctx.evaluate(`void window.peixPaneOpen(window.peix.state().halves[1], 'https://docs.acme.dev/cart', false)`);
  await ctx.waitFor(`(window.peix.state().halves[1] || '').startsWith('gh:https://docs.acme.dev')`, { what: 'a page' });
  await newTab();
  await ctx.waitFor(`document.querySelectorAll('.gblank .pkrow.file').length === 2`, { what: 'the newest downloads' });

  const heads = await ctx.evaluate(`[...document.querySelectorAll('.gblank .bhd')].map(head => head.textContent)`);

  ctx.assert.deepEqual(heads, ["This chat's pages", 'Downloads']);
  await ctx.settle();
  await ctx.shot('empty');

  // what the text is leads; what it names here follows; the web is last
  const total = await typed('total');

  ctx.assert.deepEqual(
    total.map(([kind, name]) => [kind, name]),
    [
      ['file', 'total.ts'],
      ['file', 'total-by-month.csv'],
      ['url', 'Search the web for “total”'],
    ],
  );

  await ctx.settle();
  await ctx.shot('typed');

  ctx.assert.deepEqual((await typed('3000')).map(row => row[2]).slice(0, 2), [
    'http://localhost:3000',
    'https://github.com/acme/shop/pull/3000',
  ]);

  ctx.assert.deepEqual((await typed('#57'))[0].slice(0, 1), ['pr'], 'the chat’s own PR');
  ctx.assert.equal((await typed('#13'))[0][2], 'https://github.com/acme/shop/pull/13', 'one the chat never named');
  ctx.assert.equal((await typed('till#4'))[0][2], 'https://github.com/acme/till/pull/4', 'another repo’s');
  ctx.assert.equal((await typed('docs.acme'))[0][0], 'tab', 'an open tab before the same address again');
  ctx.assert.deepEqual((await typed('server.mjs'))[0].slice(0, 2), ['file', 'server.mjs'], 'a file before a site');
  ctx.assert.equal((await typed('utf-8'))[0][1], 'Search the web for “utf-8”', 'no ticket');
  ctx.assert.equal((await typed('invoice'))[0][1], 'invoice-december.pdf');
  ctx.assert.equal((await typed('cart/total.ts:42'))[0][1], 'total.tsline 42');

  // ⏎ at once, the files not in yet: it waits for them, and the file is where the new tab was, at its line
  await ctx.evaluate(`window.__slow = 400`);
  await ctx.fill('.paddr', 'src/cart/total.ts:7');
  await press('.paddr', 'Enter');
  const fileKey = path => `file:${path}`;
  const shown = `document.querySelector('.fview:not([hidden]) .fvbody')?.textContent || ''`;
  const isFront = path => `window.peix.state().halves[1] === ${JSON.stringify(fileKey(path))}`;

  await ctx.waitFor(isFront(join(repo, 'src/cart/total.ts')), { what: 'the file on a tab' });
  await ctx.waitFor(`(${shown}).includes('src/cart/total.ts')`, { what: 'its text' });
  await ctx.evaluate(`window.__slow = 0`);
  ctx.assert.ok(await ctx.evaluate(`!!document.activeElement.closest('.fview')`), 'the keys in it');

  ctx.assert.equal(
    (await ctx.peix('state().tabs')).some(key => key.startsWith('new:')),
    false,
    'the new tab gone',
  );

  // it is a tab's row from now on, and a line of it a file's again
  await newTab();
  ctx.assert.deepEqual((await typed('total.ts'))[0].slice(0, 2), ['tab', 'Total.ts']);
  ctx.assert.deepEqual((await typed('total.ts:3'))[0].slice(0, 2), ['file', 'total.tsline 3']);

  // one of Downloads: outside the chat's folder, and shown, for the box offered it
  await typed('total-by');
  await press('.paddr', 'Enter');
  await ctx.waitFor(isFront(join(downloads, 'total-by-month.csv')), { what: 'the download on a tab' });
  await ctx.waitFor(`(${shown}).includes('June')`, { what: 'its table' });
  await ctx.settle();
  await ctx.shot('download');

  // a server that never offered it: the tab says so, and the box, its path in it, is the way back
  await ctx.server.restart();

  await ctx.waitFor(`(${shown}).includes('once you open it from the box')`, {
    what: 'the refusal in its tab',
    timeout: 20_000,
  });

  await ctx.settle();
  await ctx.shot('forgotten');

  await ctx.evaluate(
    `[...document.querySelectorAll('.fview:not([hidden]) .fvbtns button')].find(button => button.textContent === 'Open the box').click()`,
  );

  await blank();
  ctx.assert.equal(await ctx.evaluate(`document.activeElement.value`), join(downloads, 'total-by-month.csv'));

  await ctx.waitFor(`document.querySelector('.gblank .pkrow')?.textContent.includes('total-by-month.csv')`, {
    what: 'its row',
  });

  await press('.paddr', 'Enter');
  await ctx.waitFor(isFront(join(downloads, 'total-by-month.csv')), { what: 'its tab again' });
  await ctx.waitFor(`(${shown}).includes('June')`, { what: 'its table again' });

  // one on a branch alone, by its path
  await newTab();
  const old = (await typed('./till.mjs'))[0];

  ctx.assert.deepEqual(old.slice(0, 2), ['file', 'till.mjson a branch']);
  await press('.paddr', 'Enter');
  await ctx.waitFor(`window.peix.state().halves[1]?.startsWith('file:@')`, { what: 'the branch’s file' });
  await ctx.waitFor(`(${shown}).includes('server.mjs')`, { what: 'its text there' });

  // an open tab picked: that one in front, the new tab gone; a PR in the new tab's place
  await newTab();
  await typed('docs.acme');
  await press('.paddr', 'Enter');

  await ctx.waitFor(`(window.peix.state().halves[1] || '').startsWith('gh:https://docs.acme.dev')`, {
    what: 'the open tab',
  });

  await newTab();
  await typed('#57');
  await press('.paddr', 'Enter');
  await ctx.waitFor(`window.peix.state().halves[1] === 'gh:https://github.com/acme/shop/pull/57'`, { what: 'the PR' });

  ctx.assert.equal(
    (await ctx.peix('state().tabs')).some(key => key.startsWith('new:')),
    false,
  );

  // ⌘L: the address of the page in front, from the transcript too; esc puts it back
  await ctx.cmd('Digit1');
  await ctx.cmd('KeyL');
  await ctx.waitFor(`document.activeElement?.matches('#ptabsB .pedit')`, { what: 'its address in a box' });
  ctx.assert.equal(await ctx.evaluate(`document.activeElement.value`), 'https://github.com/acme/shop/pull/57');
  await press('.pedit', 'Escape');
  await ctx.waitFor(`!document.querySelector('.pedit')`, { what: 'the address back' });

  // ⌥⌘L: the same rows, under a section's head, a chat's name as before
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
  await ctx.fill('#pickq', 'total.ts');
  await ctx.waitFor(`document.querySelector('#picklist .pkrow.file')`, { what: 'the file in the launcher' });
  let list = await rows('#picklist');

  ctx.assert.deepEqual(list[0].slice(0, 2), ['file', 'total.ts'], 'typed as a file is, it leads');
  ctx.assert.equal(list.at(-1)[1], 'Search the web for “total.ts”');
  await ctx.fill('#pickq', 'total');
  await ctx.waitFor(`document.querySelectorAll('#picklist .pkrow.file').length === 2`, { what: 'its files' });
  list = await rows('#picklist');
  ctx.assert.equal(list[0][0], 'chat', 'the chat of that name leads');
  ctx.assert.ok(list.findIndex(row => row[0] === 'file') > 0 && list.at(-1)[0] === 'url');
  await ctx.settle();
  await ctx.shot('launcher');
  await ctx.fill('#pickq', `${repo}/docs/checkout.md`);
  await ctx.waitFor(`document.querySelector('#picklist .pkrow.file')`, { what: 'a path from the root, no skill’s /' });

  // held with ⌘ a file goes behind, with ⌥ to your editor; the first row is the one ⏎ takes as the files come in
  const pressed = async (text, held, wait = true) => {
    await ctx.fill('#pickq', text);

    if (wait) {
      await ctx.waitFor(`document.querySelector('#picklist .pkrow.sel')?.matches('.file')`, { what: `${text} first` });
    }

    await ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...${JSON.stringify(held)}, bubbles: true, cancelable: true }))`,
    );
  };

  const was = await front();

  await ctx.evaluate(`window.__slow = 400`);
  await pressed('docs/checkout.md', { metaKey: true }, false); // at once: kept, ⌘ with it, till the files are in

  await ctx.waitFor(`window.peix.state().tabs.includes(${JSON.stringify(fileKey(join(repo, 'docs/checkout.md')))})`, {
    what: 'the file on a tab behind',
  });

  ctx.assert.equal(await front(), was, 'the tab in front as it was');
  await ctx.evaluate(`window.__slow = 0`);
  await ctx.key('KeyL');
  await pressed('cart/index.ts:4', { altKey: true });
  await ctx.waitFor(`window.__posts.some(msg => msg.type === 'external')`, { what: 'the file handed on' });

  ctx.assert.equal(
    await ctx.evaluate(`window.__posts.filter(msg => msg.type === 'external').pop().url`),
    `vscode://file${repo}/src/cart/index.ts:4`,
  );

  await ctx.key('KeyL');
  await ctx.fill('#pickq', '8080');

  await ctx.waitFor(`document.querySelector('#picklist .pkrow.sel')?.title === 'http://localhost:8080'`, {
    what: 'a port',
  });

  await press('#pickq', 'Enter');
  await ctx.waitFor(`window.peix.state().halves[1] === 'gh:http://localhost:8080'`, { what: 'the port on a tab' });
  return { front: await front() };
}
