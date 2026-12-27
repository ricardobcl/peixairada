// The place you are on, over a reload of the board (tabs-reload.js, settings/updates.js): a plugin's in the chat's column
// is open again once its chat is back, as from the rail — not handed again what it was opened with —, and PRs is, one shut
// before is not. A plugin's part changed meanwhile does not take the page from under an open place: the bar says what it
// waits for, and the page goes once the place is shut. Nor from under words begun in a box.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-place-reload-'));
const work = join(box, 'acme');
const config = join(box, 'config.json');

const plugin = (name, page) => {
  const dir = join(box, 'plugins', name);

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name, api: 12, server: 'server.mjs', page: 'page.js' }));
  writeFileSync(join(dir, 'server.mjs'), 'export const start = () => {};\n');
  writeFileSync(join(dir, 'page.js'), page);
  return dir;
};

mkdirSync(work);

plugin(
  'rows',
  `window.rows = window.peix.ext.register('rows', { places: [{ id: 'all', title: 'Rows', area: 'main', icon: '<circle cx="8" cy="8" r="5"/>',
    open(at, handle, arg) { at.innerHTML = '<p class="acme-rows">12 rows, asked ' + JSON.stringify(arg ?? null) + '</p>'; } }] });\n`,
);

const other = plugin('other', `window.other = 1; window.peix.ext.register('other', {});\n`);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: work, title: 'A chat', prompt: 'hi', reply: 'Hi.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const [{ id }] = fixture.chats;
  const rows = `document.querySelector('#xmain:not([hidden]) .acme-rows')?.textContent`;
  const why = `window.peix.state().reload?.why`;

  const changed = async count => {
    writeFileSync(join(other, 'page.js'), `window.other = ${count}; window.peix.ext.register('other', {});\n`);
    await ctx.server.post('api/plugins/restart', { dir: other });
  };

  await ctx.openChat(id);
  await ctx.evaluate(`window.rows.openPlace('all', { run: true })`);
  ctx.assert.equal(await ctx.evaluate(rows), '12 rows, asked {"run":true}');

  await ctx.reload();
  await ctx.waitFor(rows, { what: 'the place, open again' });
  ctx.assert.equal(await ctx.evaluate(rows), '12 rows, asked null', 'as from the rail');
  ctx.assert.equal((await ctx.peix('state()')).current, id, 'its chat under it');

  // ---- another plugin's part changed: not from under the place
  await changed(2);
  await ctx.waitFor(`${why} === 'place'`, { what: 'the reload, waiting for the place' });

  ctx.assert.match(
    await ctx.evaluate(`(el => el.dataset.tip ?? el.title)(document.querySelector('#sbar .upg.page'))`),
    /a plugin’s place is open/,
  );

  await ctx.sleep(3500); // past the test's RELOAD_IDLE_MS
  ctx.assert.equal(await ctx.evaluate(`window.other`), 1, 'still the page it was');
  await ctx.shot('held');
  await ctx.evaluate(`window.rows.closePlace()`);
  await ctx.waitFor(`window.other === 2`, { what: 'the page, once the place is shut', timeout: 20_000 });
  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(id)}`, { what: 'the chat back' });
  await ctx.settle();
  ctx.assert.ok(!(await ctx.evaluate(rows)), 'shut, it stays shut');

  // ---- one of the board's own
  await ctx.evaluate('window.peix.loops()');
  await ctx.waitFor(`!document.querySelector('#loops').hidden`, { what: 'Loops' });
  await ctx.reload();
  await ctx.waitFor(`!document.querySelector('#loops').hidden`, { what: 'Loops, open again' });

  // ---- words begun in a box of it, the keys elsewhere
  await ctx.evaluate(`document.querySelector('#lpNew').click()`);
  await ctx.waitFor(`document.activeElement.id === 'lgSay'`, { what: 'its box' });
  await ctx.fill('#lgSay', 'Review every open PR');
  await ctx.evaluate(`document.activeElement.blur()`);
  await changed(3);
  await ctx.waitFor(`${why} === 'words'`, { what: 'the reload, waiting for the words' });
  await ctx.sleep(3500);
  ctx.assert.equal(await ctx.evaluate(`window.other`), 2, 'not over words');
  await ctx.fill('#lgSay', '');
  await ctx.evaluate(`document.activeElement.blur()`);
  await ctx.waitFor(`window.other === 3`, { what: 'the page, once they are gone', timeout: 20_000 });
  await ctx.waitFor(`!document.querySelector('#loops').hidden`, { what: 'Loops, open again' });
  return {};
}
