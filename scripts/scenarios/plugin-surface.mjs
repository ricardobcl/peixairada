// A program's own picture inside a plugin's place (surfaceIn, API 11, 2026-12-23), through the app's bridge (stood in for;
// the real one is shell-checks/surface.mjs'): refused in a browser and in an app that cannot, so the plugin shows it
// another way. In one that can: its name and word handed back, named among the pane's keys before the app has it, placed
// over its box with its corners once it does; what the app says of it reaches the plugin; a menu puts it down with a
// still left in its box; it has the keys at a click, its box saying so; its end with its place, or by `close`.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plsf-'));
const config = join(box, 'config.json');
const dir = join(box, 'screens');

mkdirSync(dir);
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'screens', api: 11, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `window.__screens = window.peix.ext.register('screens', { places: [{ id: 'home', title: 'Screens', area: 'main', icon: '',
    open: el => { el.innerHTML = '<div class="glass" style="width:200px;height:400px;margin:40px;border-radius:24px"></div>'; } }] });`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [dir] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: box, title: 'A chat', prompt: 'hi', reply: 'Hello.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const { assert } = ctx;
  const glass = `document.querySelector('#xmain .glass')`;

  const asked = () =>
    ctx.evaluate(
      `window.__said = []; window.__screens.surfaceIn(${glass}, { onShow: () => window.__said.push('show'), onEnd: () => window.__said.push('end'), onPaste: () => window.__said.push('paste') }).then(one => { window.__one = one; return { name: one.name, word: one.word }; }, error => ({ error: error.message }))`,
    );

  const place = async () => {
    await ctx.evaluate(`window.__screens.openPlace('home')`);
    await ctx.waitFor(`!!${glass}`, { what: 'the place' });
  };

  const pane = () => ctx.evaluate(`window.__posts.filter(m => m.type === 'pane').at(-1)`);

  const settled = (test, what) =>
    ctx.waitFor(`(pane => ${test})(window.__posts.filter(m => m.type === 'pane').at(-1))`, { what });

  // ---- a browser, then an app from before it
  await place();
  assert.deepEqual(await asked(), { error: 'surfaceIn: only in the app' });

  const app = can =>
    `window.__posts = []; ${can ? `window.PEIX_CAN = ['surface'];` : ''} window.webkit = { messageHandlers: { hub: { postMessage: m => { window.__posts.push(m); if (m.type === 'surface') setTimeout(() => window.peixSurface(m.key, window.__refuse ? 'refused' : 'open', 'the.port aword')); } } } };`;

  const older = await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: app(false) });

  await ctx.reload();
  await place();
  assert.deepEqual(await asked(), { error: 'surfaceIn: an app older than the board: update it' });
  await ctx.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: older.result.identifier });
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: app(true) });
  await ctx.reload();
  await place();

  // ---- one that can
  assert.deepEqual(await asked(), { name: 'the.port', word: 'aword' });
  const [{ key }] = await ctx.evaluate(`window.__posts.filter(m => m.type === 'surface')`);

  assert.match(key, /^srf\d+:screens$/);
  await settled(`pane.panes.some(one => one.key === ${JSON.stringify(key)})`, 'placed');
  const [placed] = (await pane()).panes;

  assert.deepEqual([placed.width, placed.height, placed.corner], [200, 400, 24]);

  const say = (what, detail = null) =>
    ctx.evaluate(`window.peixSurface(${JSON.stringify(key)}, '${what}', ${JSON.stringify(detail)})`);

  for (const what of ['shown', 'paste', 'gone', 'shown']) await say(what);
  assert.deepEqual(await ctx.evaluate(`window.__said`), ['show', 'paste', 'end', 'show']);

  // the keys, at a click on it (the shell's word), and back at one on the board
  await ctx.evaluate(`window.peixPaneFocus(${JSON.stringify(key)})`);
  await settled(`pane.focus === ${JSON.stringify(key)}`, 'its keys');
  assert.equal(await ctx.evaluate(`${glass}.hasAttribute('data-keys')`), true);
  await ctx.evaluate(`document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
  await settled(`pane.focus === null`, 'the keys back');
  assert.equal(await ctx.evaluate(`${glass}.hasAttribute('data-keys')`), false);

  // a dialog
  await ctx.evaluate(`document.querySelector('#ctxm').showModal(); window.__one.put(${glass})`);

  await settled(
    `pane.lowered && !pane.panes.length && pane.keys.includes(${JSON.stringify(key)})`,
    'lowered, and kept',
  );

  await say('still', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=');
  assert.match(await ctx.evaluate(`${glass}.style.background`), /data:image\/gif/);
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);
  await settled(`!pane.lowered && pane.panes.length === 1`, 'up again');

  // ---- its end, by hand and with its place
  await ctx.evaluate(`window.__one.close()`);
  await settled(`!pane.keys.includes(${JSON.stringify(key)})`, 'closed');
  assert.equal(await ctx.evaluate(`${glass}.style.background`), '');
  await asked();
  await settled(`pane.panes.length === 1`, 'another');
  await ctx.evaluate(`window.__screens.closePlace()`);
  await settled(`!pane.keys.some(one => one.startsWith('srf'))`, 'gone with its place');

  await place();
  await ctx.evaluate(`window.__refuse = true`);
  assert.match((await asked()).error, /^surfaceIn: the app opened none/);
  await settled(`!pane.keys.some(one => one.startsWith('srf'))`, 'none kept');
  return { key };
}
