// A page, and a program's picture, over a box of a plugin's own tab in a chat (API 12, 2026-12-24), through the app's
// bridge (stood in for; the real one is shell-checks/tab-page.mjs'): one tab from "starting" to the page. The page comes
// while the keys are Claude's and takes none; a click gives it them, and its half; Esc gives them back to Claude's pane;
// its tab gone to by a key, it has them again. Down behind a dialog, another tab, a place over both columns, another chat;
// its new window a tab of the chat's. It ends as its tab closes, and the app is told to let go of its login.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plpt-'));
const config = join(box, 'config.json');
const dir = join(box, 'runner');

mkdirSync(dir);
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'runner', api: 12, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `window.__runner = window.peix.ext.register('runner', {
    places: [{ id: 'home', title: 'Runner', area: 'main', icon: '', open: el => { el.innerHTML = '<p>all of them</p>'; } }],
    tabs: [{ kind: 'app', title: 'The app', icon: '<circle cx="8" cy="8" r="5"/>', mount: el => {
      el.innerHTML = '<div style="display:flex;flex-direction:column;height:100%"><p class="steps">Starting…</p><div class="web" style="flex:1"></div></div>';
      return {};
    } }],
  });`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [dir] }));

const fixture = makeFixture(join(box, 'claude'), [
  { cwd: box, title: 'A chat', prompt: 'hi', reply: 'Hello.' },
  { cwd: box, title: 'Another', prompt: 'hi', reply: 'Hello.' },
]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const { assert } = ctx;
  const [chat, other] = fixture.chats;
  const url = 'http://127.0.0.1:5199/home';
  const web = `document.querySelector('.xtab .web')`;

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.PEIX_CAN = ['surface']; window.webkit = { messageHandlers: { hub: { postMessage: m => { window.__posts.push(m); if (m.type === 'pageCookies') setTimeout(() => window.peixPageReady(m.seq, null)); if (m.type === 'surface') setTimeout(() => window.peixSurface(m.key, 'open', 'the.port aword')); } } } };`,
  });

  await ctx.reload();
  await ctx.openChat(chat.id);

  const pane = () => ctx.evaluate(`window.__posts.filter(m => m.type === 'pane').at(-1)`);

  const settled = (test, what) =>
    ctx.waitFor(`(pane => ${test})(window.__posts.filter(m => m.type === 'pane').at(-1))`, { what });

  const half = () => ctx.evaluate(`document.querySelector('.grp.on').dataset.g`);

  assert.equal(await ctx.evaluate(`window.__runner.openTab(${JSON.stringify(chat.id)}, 'app')`), 'x:runner:app');
  await ctx.waitFor(`!!${web}`, { what: 'its tab, starting' });
  await ctx.evaluate(`document.querySelector('.ptab[data-tab="chat"]').click()`); // back to Claude meanwhile
  assert.equal(await half(), '0');

  const opened = () =>
    ctx.evaluate(
      `window.__runner.pageIn(${web}, ${JSON.stringify(url)}, { cookies: [{ name: 'sid', value: 'one' }] }).then(page => ((window.__page = page), page.shown))`,
    );

  assert.equal(await opened(), 'tab');
  await settled('pane.panes.length === 1', 'the page up');
  const first = await pane();
  const { key } = first.panes[0];
  const quoted = JSON.stringify(key);

  const at = await ctx.evaluate(
    `(r => ({ left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }))(${web}.getBoundingClientRect())`,
  );

  assert.deepEqual({ ...first.panes[0], key: undefined }, { ...at, key: undefined }, 'over its box');
  assert.equal(first.focus, null, 'it takes no keys as it comes');
  assert.equal(await half(), '0');

  // a click on it, as the shell says it: its half's, its keys; Esc: Claude's pane, the tab staying
  await ctx.evaluate(`window.peixPaneFocus(${quoted})`);
  await settled(`pane.focus === ${quoted}`, 'its keys');
  assert.equal(await half(), '1');
  await ctx.evaluate(`window.peixKey('Escape')`);
  await settled(`pane.focus === null && pane.panes.length === 1`, 'the keys back, the page still up');
  assert.equal(await half(), '0');

  // gone to with it there: it has them
  await ctx.evaluate(`document.querySelector('.ptab[data-tab="x:runner:app"]').click()`);
  await settled(`pane.focus === ${quoted}`, 'its tab gone to');

  // a dialog, another tab in its half, a place, another chat: down each time, up after
  await ctx.evaluate(`window.__runner.menu([{ t: 'A row', fn() {} }], [300, 200])`);
  await settled('pane.lowered && !pane.panes.length', 'down under a menu');
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);
  await settled('pane.panes.length === 1', 'up after it');

  await ctx.evaluate(`window.__runner.openPlace('home')`);
  await settled('!pane.panes.length', 'down under a place');
  await ctx.evaluate(`window.__runner.closePlace()`);
  await settled('pane.panes.length === 1', 'up once it shuts');

  await ctx.openChat(other.id);
  await settled(`!pane.panes.length && !pane.keys.includes(${quoted})`, "another chat: down, the app's to let go of");
  await ctx.openChat(chat.id);
  await settled(`pane.panes.length === 1 && pane.keys.includes(${quoted})`, 'and back');

  // a window it opens: a tab of the chat's, in its login
  assert.equal(await ctx.evaluate(`window.peixPaneOpen(${quoted}, 'http://127.0.0.1:5199/users/7')`), true);

  await ctx.waitFor(`document.querySelector('.ptab[data-tab="ghk:http://127.0.0.1:5199/users/7"]')`, {
    what: 'its new window on a tab',
  });

  await settled(`!pane.panes.some(one => one.key === ${quoted})`, 'behind it');
  await ctx.evaluate(`document.querySelector('.ptab[data-tab^="ghk:"] .x').click()`);
  await ctx.evaluate(`document.querySelector('.ptab[data-tab="x:runner:app"]').click()`);
  await settled(`pane.panes.some(one => one.key === ${quoted})`, 'in front again');

  // a program's picture in its place, then the tab closed: both gone, the login with them
  await ctx.evaluate(
    `window.__runner.surfaceIn(document.querySelector('.xtab .steps')).then(one => (window.__one = one).name)`,
  );

  await settled(`pane.panes.some(one => /^srf\\d+:runner$/.test(one.key))`, "a program's picture beside it");
  await ctx.evaluate(`document.querySelector('.ptab[data-tab="x:runner:app"] .x').click()`);
  await settled(`!pane.panes.length && !pane.keys.some(one => one.startsWith('srf') || one === ${quoted})`, 'gone');

  assert.deepEqual(await ctx.evaluate(`window.__posts.filter(m => m.type === 'nav')`), [
    { type: 'nav', what: 'closed', key: 'ghk:http://127.0.0.1:5199/users/7' }, // its new window's, let go of in a while
    { type: 'nav', what: 'end', key },
  ]);

  // its tab closed while its login was on the way: refused, nothing left up
  await ctx.evaluate(`window.__runner.openTab(${JSON.stringify(chat.id)}, 'app')`);
  await ctx.waitFor(`!!${web}`, { what: 'its tab again' });

  assert.match(
    await ctx.evaluate(
      `(() => { const asked = window.__runner.pageIn(${web}, ${JSON.stringify(url)}).then(() => 'up', error => error.message); document.querySelector('.ptab[data-tab="x:runner:app"] .x').click(); return asked; })()`,
    ),
    /^pageIn: its tab closed/,
  );

  return { key };
}
