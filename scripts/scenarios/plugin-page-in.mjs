// A web page inside a plugin's place (pageIn, API 8, 2026-12-21): over a box of its own `main` place, on no chat's tab.
// Through the app's bridge (stood in for): its cookies go to the shell first, under a key no page had, and the pane is
// posted over the box; a menu, the box hidden and the place shut put it down, kept in the keys; put, nav and go; a click
// on it gives it the keys and Esc gives them back before it shuts the place, `back` asked in between; a second login is
// another key; close lets it go. In a browser, a window. Refused: a box that is none, an address openPage refuses,
// another host in go, a fifth page.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plpi-'));
const config = join(box, 'config.json');
const dir = join(box, 'admin');

mkdirSync(dir);
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'admin', api: 8, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `const admin = window.peix.ext.register('admin', { places: [{ id: 'home', title: 'Admin', area: 'main', icon: '',
    open: el => { el.innerHTML = '<div style="display:grid;grid-template-columns:200px 1fr;height:500px"><p>people</p><div class="web"></div></div>'; },
    back: () => { window.__backs = (window.__backs || 0) + 1; return window.__backs === 1; } }] });
  window.__admin = admin;`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [dir] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: box, title: 'A chat', prompt: 'hi', reply: 'Hello.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};
  const [chat] = fixture.chats;
  const url = 'https://admin.acme.dev/home';

  const tried = code =>
    ctx.evaluate(
      `(async () => { try { return await (${code}); } catch (error) { return { error: error.message }; } })()`,
    );

  const web = `document.querySelector('#xmain .web')`;

  // ---- a browser: a window, its handle doing nothing
  await ctx.evaluate(
    `window.__opened = []; window.open = (...given) => { window.__opened.push(given); return null; }; 0`,
  );

  await ctx.evaluate(`window.__admin.openPlace('home')`);
  await ctx.waitFor(`!!${web}`, { what: 'the place' });

  ctx.assert.equal(
    await ctx.evaluate(
      `window.__admin.pageIn(${web}, ${JSON.stringify(url)}, { cookies: [{ name: 'sid', value: 'one' }] }).then(page => (page.nav('back'), page.close(), page.shown))`,
    ),
    'window',
  );

  ctx.assert.equal((await ctx.evaluate(`window.__opened`))[0][0], url);

  // ---- the app, stood in for
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => { window.__posts.push(m); if (m.type === 'pageCookies') setTimeout(() => window.peixPageReady(m.seq, null)); } } } };`,
  });

  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.evaluate(`window.__admin.openPlace('home')`);
  await ctx.waitFor(`!!${web}`, { what: 'the place again' });

  const pane = () => ctx.evaluate(`window.__posts.filter(m => m.type === 'pane').at(-1)`);

  const settled = (test, what) =>
    ctx.waitFor(`(pane => ${test})(window.__posts.filter(m => m.type === 'pane').at(-1))`, { what });

  const opened = name =>
    ctx.evaluate(
      `window.__admin.pageIn(${web}, ${JSON.stringify(url)}, { cookies: [{ name: 'sid', value: 'one', httpOnly: true }], onUrl: to => (window.__at = to) }).then(page => ((window[${JSON.stringify(name)}] = page), page.shown))`,
    );

  ctx.assert.equal(await opened('__one'), 'place');
  const first = await pane();
  const { key } = first.panes[0];

  ctx.assert.match(key, /^ghk\d{10,}:https:\/\/admin\.acme\.dev\/home$/, 'a logged-in key none had');
  ctx.assert.equal(first.panes.length, 1);
  ctx.assert.equal(first.focus, null, "the keys stay the board's");

  const at = await ctx.evaluate(
    `(r => ({ left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }))(${web}.getBoundingClientRect())`,
  );

  ctx.assert.deepEqual({ ...first.panes[0], key: undefined }, { ...at, key: undefined }, 'over its box');

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `window.__posts.find(m => m.type === 'pageCookies').cookies.map(one => [one.name, one.httpOnly])`,
    ),
    [['sid', true]],
  );

  ctx.assert.equal(
    await ctx.evaluate(`[...document.querySelectorAll('.ptab')].some(tab => tab.dataset.tab.startsWith('ghk'))`),
    false,
    "no chat's tab",
  );

  // where it goes is its plugin's to hear, and its url
  await ctx.evaluate(`window.peixPaneUrl(${JSON.stringify(key)}, 'https://admin.acme.dev/users/7')`);

  ctx.assert.deepEqual(
    await ctx.evaluate(`[window.__at, window.__one.url()]`),
    Array(2).fill('https://admin.acme.dev/users/7'),
  );

  await ctx.evaluate(`window.__one.nav('reload'); window.__one.go('https://admin.acme.dev/users/8')`);

  ctx.assert.deepEqual(await ctx.evaluate(`window.__posts.filter(m => m.type === 'nav')`), [
    { type: 'nav', what: 'reload', key },
    { type: 'nav', what: 'go', key, url: 'https://admin.acme.dev/users/8' },
  ]);

  // a menu puts it down, its shutting up again; so does its box hidden
  await ctx.evaluate(`window.__admin.menu([{ t: 'A row', fn() {} }], [300, 200])`);
  await settled('!pane.panes.length', 'down under a menu');
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);
  await settled('pane.panes.length === 1', 'up after it');
  await ctx.evaluate(`${web}.hidden = true; ${web}.style.display = 'none'`);
  await settled(`!pane.panes.length && pane.keys.includes(${JSON.stringify(key)})`, 'down with its box, kept');
  await ctx.evaluate(`${web}.hidden = false; ${web}.style.display = ''`);
  await settled('pane.panes.length === 1', 'up with its box');

  // a click on it, as the shell says it: the keys are its; Esc: the board's, then `back`'s step, then the place shut
  await ctx.evaluate(`window.peixPaneFocus(${JSON.stringify(key)})`);
  ctx.assert.equal((await pane()).focus, key);
  await ctx.evaluate(`window.peixKey('Escape')`);
  ctx.assert.equal((await pane()).focus, null, 'the keys back');
  await ctx.evaluate(`window.peixKey('Escape')`);
  ctx.assert.equal(await ctx.evaluate(`!!${web} && window.__backs === 1`), true, 'a step back within it');
  await ctx.evaluate(`window.peixKey('Escape')`);
  await settled(`!pane.panes.length && pane.keys.includes(${JSON.stringify(key)})`, 'the place shut: down, kept');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#xmain').hidden`), true);

  // opened again: its box is a new one, so it is put there
  await ctx.evaluate(`window.__admin.openPlace('home'); window.__one.put(${web})`);
  await settled('pane.panes.length === 1', 'up over the new box');

  // a second login: a key of its own; four at once
  ctx.assert.equal(await opened('__two'), 'place');
  const keys = (await pane()).panes.map(one => one.key);

  ctx.assert.equal(new Set(keys).size, 2);
  await ctx.evaluate(`window.__one.close()`);
  await settled(`pane.panes.length === 1 && !pane.keys.includes(${JSON.stringify(key)})`, 'the first let go');
  for (const name of ['__three', '__four', '__five']) await opened(name);

  // ---- refused, with why
  for (const [code, said] of [
    [`window.__admin.pageIn(${web}, ${JSON.stringify(url)})`, /^pageIn: 4 pages at once/],
    [`(window.__two.close(), window.__admin.pageIn(null, ${JSON.stringify(url)}))`, /^pageIn: a box of its place/],
    [`window.__admin.pageIn(${web}, 'http://admin.acme.dev/')`, /^pageIn: https, or http on localhost/],
    [
      `window.__admin.pageIn(${web}, ${JSON.stringify(url)}, { cookies: [{ name: 'a b', value: 'x' }] })`,
      /^pageIn: cookie 1/,
    ],
    [`window.__three.go('https://other.acme.dev/')`, /go is for its own site/],
  ]) {
    ctx.assert.match((await tried(code))?.error || '', said, code);
  }

  out.keys = keys.length;
  return out;
}
