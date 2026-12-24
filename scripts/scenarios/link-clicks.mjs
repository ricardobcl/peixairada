// What a press on a link does (chat/click.js), the app's bridge faked so what leaves the board is a posted `external`: a
// click opens a file, a GitHub page and a page of this Mac beside the chat, whatever Settings › Links says of other
// sites; ⌘-click adds a tab behind and nothing else moves; ⌥-click goes to the editor or the browser. A card's PR and a
// document's own links do the same, a PR of another chat put behind there without leaving this one. A link at rest under
// the pointer says its address and where each press sends it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { pagesOut: true } };

const cwd = join(realpathSync(tmpDir('peix-clicks-')), 'storefront');

const put = (file, text) => {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  writeFileSync(join(cwd, file), text);
};

export default async function (ctx) {
  const out = {};
  const pr = 'https://github.com/acme/repo-a/pull/12';

  put('src/totals.js', 'const one = 1;\nconst two = 2;\nconst three = 3;\n');
  put('src/cart.js', 'const cart = [];\n');
  put('docs/README.md', 'See [the cart](../src/cart.js) and [the site](https://example.com/docs).\n');
  execFileSync('git', ['-C', cwd, 'init', '-q', '-b', 'main']);

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'Clicks',
      prompt: 'where is it?',
      reply: `In src/totals.js:2, src/cart.js and docs/README.md. It runs on http://localhost:3000/orders, the PR is ${pr}, and https://example.com/a has more.`,
      at: new Date(),
    },
  ]);

  const { id } = chats[0];

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();
  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'the card' });
  await ctx.openChat(id);
  await ctx.waitFor(`document.querySelectorAll('#log a[data-path][href]').length === 3`, { what: 'the paths found' });

  const press = (words, held = {}, root = '#log') =>
    ctx.evaluate(
      `[...document.querySelectorAll('${root} a[href]')].find(at => at.textContent.includes(${JSON.stringify(words)})).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...${JSON.stringify(held)} }))`,
    );

  const now = () =>
    ctx.evaluate(`({
      tabs: [...document.querySelectorAll('.ptabs .ptab')].map(tab => tab.dataset.tab.replace(${JSON.stringify(cwd)}, '.')).sort(),
      front: window.peix.state().tab?.replace(${JSON.stringify(cwd)}, '.'),
      out: window.__posts.filter(said => said.type === 'external').map(said => said.url.replace(${JSON.stringify(cwd)}, '.')),
    })`);

  const alt = { altKey: true };
  const meta = { metaKey: true };

  // ---- outside: the editor at the line, the browser for a page of any kind
  await press('totals.js', alt);
  await press('localhost', alt);
  await press('/pull/12', alt);
  await press('example.com', alt);
  out.outside = await now();
  ctx.assert.deepEqual(out.outside.tabs, []);

  ctx.assert.deepEqual(out.outside.out, [
    'vscode://file./src/totals.js:2',
    'http://localhost:3000/orders',
    pr,
    'https://example.com/a',
  ]);

  // ---- behind: tabs, and the chat still in front
  await press('totals.js', meta);
  await press('localhost', meta);
  await press('/pull/12', meta);
  await ctx.waitFor(`document.querySelectorAll('.ptabs .ptab').length === 4`, { what: 'three tabs behind the chat' });
  out.behind = await now();
  ctx.assert.equal(out.behind.front, 'chat', 'you stay');
  ctx.assert.ok(await ctx.evaluate(`document.querySelector('#log').getClientRects().length > 0`), 'on the chat');
  ctx.assert.ok(!(await ctx.evaluate(`!!document.querySelector('.ptab.loose')`)), 'each a tab of its own');
  await press('totals.js', meta);
  ctx.assert.equal((await now()).tabs.length, 4, 'one already there is not opened twice');
  await ctx.shot('behind');

  // ---- beside: a file at its line, and a page of this Mac, though other sites go to the browser
  await press('cart.js');

  await ctx.waitFor(`document.querySelector('.fview:not([hidden]) .flt')?.textContent.includes('cart = []')`, {
    what: 'the file',
  });

  await press('localhost');
  await ctx.waitFor(`window.peix.state().tab === 'gh:http://localhost:3000/orders'`, { what: 'the page of this Mac' });
  await press('example.com');
  ctx.assert.deepEqual((await now()).out.slice(4), ['https://example.com/a'], 'another site: Settings › Links');

  // ---- a document's own links, the same three ways
  await press('README.md');
  await ctx.waitFor(`document.querySelector('.fview:not([hidden]) .fvdoc a')`, { what: 'the document' });
  await press('the cart', alt, '.fvdoc');
  ctx.assert.equal((await now()).out.at(-1), 'vscode://file./src/cart.js');
  const count = (await now()).tabs.length;

  await press('the cart', meta, '.fvdoc');

  await ctx.waitFor(`document.querySelectorAll('.ptabs .ptab').length === ${count + 1}`, {
    what: 'the cart behind it',
  });

  ctx.assert.match((await now()).front, /README\.md$/);

  // ---- a link at rest says where it goes
  const says = async words => {
    const at = await ctx.evaluate(
      `(r => ({ x: r.left + 8, y: r.top + r.height / 2 }))([...document.querySelectorAll('#log a[href]')].find(at => at.textContent.includes(${JSON.stringify(words)})).getClientRects()[0])`,
    );

    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
    await ctx.waitFor(`document.querySelector('#tip')?.matches(':popover-open')`, { what: `what ${words} says` });
    return ctx.evaluate(`document.querySelector('#tip').innerText`);
  };

  out.tips = [await says('totals.js'), await says('example.com')];
  ctx.assert.match(out.tips[0], /^src\/totals\.js:2\nclick: beside · ⌘: behind · ⌥: in VS Code$/);
  ctx.assert.match(out.tips[1], /^example\.com\/a\nclick: your browser$/);
  await says('totals.js');
  await ctx.shot('tip');

  // ---- a PR on another chat's card: behind, on that chat, and this one stays
  const [other] = ctx.fixture.chats;
  const chip = `document.querySelector('#slist > .card[data-id="${other.id}"] [data-url$="/pull/12"]')`;

  await ctx.waitFor(`!!${chip}`, { what: 'the PR on the other card' });

  await ctx.evaluate(
    `${chip}.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }))`,
  );

  ctx.assert.equal(await ctx.evaluate(`window.peix.state().current`), id, 'you stay in this chat');

  await ctx.evaluate(
    `${chip}.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, altKey: true }))`,
  );

  ctx.assert.equal((await now()).out.at(-1), pr);
  ctx.assert.equal(await ctx.evaluate(`window.peix.state().current`), id);
  await ctx.openChat(other.id);

  await ctx.waitFor(`[...document.querySelectorAll('.ptabs .ptab')].some(tab => tab.dataset.tab === 'gh:${pr}')`, {
    what: 'the PR behind, there',
  });

  return out;
}
