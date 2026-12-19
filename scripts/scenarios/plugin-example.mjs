// The example plugin (examples/plugin, docs/PLUGINS.md), as a board loads it from a folder: it keeps the API honest. Its
// line under a card naming a TODO; its place on the rail, counting those chats and listing them; its tab, the clock its
// server part streams on its own socket; its row on a card's right-click, its server part's answer; its own section of
// Settings › Plugins.
import { realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const EXAMPLE = fileURLToPath(new URL('../../examples/plugin', import.meta.url));
const box = realpathSync(tmpDir('peix-plex-'));
const config = join(box, 'config.json');

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [EXAMPLE] }));

const fixture = makeFixture(join(box, 'claude'), [
  { cwd: box, title: 'A chat', prompt: 'what is left?', reply: 'One TODO in the parser.' },
]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};
  const [chat] = fixture.chats;
  const place = `document.querySelector('#rail [data-place="x:example:hello"]')`;

  out.under = await ctx.waitFor(`document.querySelector('#slist > .card .xund')?.textContent`, { what: 'its line' });
  ctx.assert.equal(out.under, '▸ 1 TODO');
  out.count = await ctx.waitFor(`${place}?.querySelector('.rdot')?.textContent`, { what: 'its place, counting' });
  ctx.assert.equal(out.count, '1');
  await ctx.evaluate(`${place}.click()`);

  out.listed = await ctx.waitFor(`document.querySelector('#xlist .xexample button')?.textContent`, {
    what: 'its list',
  });

  ctx.assert.equal(out.listed, 'A chat');

  // its tab: the clock its server part streams, under /x/example/clock
  await ctx.evaluate(`document.querySelector('#xlist .xexample button').click()`);
  await ctx.openChat(chat.id);
  await ctx.evaluate(`document.querySelector('#plusBtn').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm[open] button')`, { what: '＋’s list' });

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.trim().startsWith('Clock')).click()`,
  );

  out.clock = await ctx.waitFor(
    `(text => /^\\d{4}-\\d\\d-\\d\\dT/.test(text || '') && text)(document.querySelector('.xtab:not([hidden]) .xclock')?.textContent)`,
    { what: 'the stream’s first tick' },
  );

  // its row on the card's menu
  await ctx.evaluate(
    `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 30, clientY: r.top + 12 })); })(document.querySelector('#slist > .card'))`,
  );

  await ctx.waitFor(`document.querySelector('#ctxm[open] button')`, { what: "the card's menu" });

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.includes('Say hello')).click()`,
  );

  await ctx.waitFor(`document.querySelector('.note')?.textContent.includes('hello from example')`, {
    what: 'its server part’s answer',
  });

  await ctx.settle();
  await ctx.shot('example');

  // its own section of Settings › Plugins
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stPlugins').click()`);

  out.own = await ctx.waitFor(`document.querySelector('#plugOwn .xset[data-plugin="example"] .sl b')?.textContent`, {
    what: 'its own section',
  });

  return out;
}
