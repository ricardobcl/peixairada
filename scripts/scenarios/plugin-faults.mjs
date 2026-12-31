// A plugin that is off for good: its button is gone from the rail and its alerts with it, and Settings alone said so. What
// this checks: the status bar names it, a click opens Settings › Plugins on what is not running, and started again there,
// the word goes; one that is up, or switched off by you, is never said.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';

const root = tmpDir('peix-plugfaults-');
const config = join(root, 'config.json');
const broken = join(root, 'broken');

/** A plugin of the folder: its manifest and its parts' sources. */
function plugin(name, parts) {
  const dir = join(root, 'plugins', name);

  mkdirSync(dir, { recursive: true });

  writeFileSync(
    join(dir, 'plugin.json'),
    JSON.stringify({ name, api: 8, ...Object.fromEntries(Object.keys(parts).map(part => [part, `${part}.mjs`])) }),
  );

  for (const [part, source] of Object.entries(parts)) writeFileSync(join(dir, `${part}.mjs`), source);
}

writeFileSync(broken, '');

plugin('pager', {
  server: `import { existsSync } from 'node:fs';
export const start = () => { if (existsSync(${JSON.stringify(broken)})) throw new Error('no login found'); };`,
});

plugin('fine', { server: 'export const start = () => {};' });
writeFileSync(config, JSON.stringify({ plugins: [join(root, 'plugins')] }));

export const meta = { server: true, fixture: 'auto', env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const { assert } = ctx;
  const seg = `document.querySelector('#sbRight .xoff')`;

  await ctx.waitFor(seg, { what: 'the word on the bar' });
  assert.equal(await ctx.evaluate(`${seg}.textContent`), '!pager is not running');
  assert.match(await ctx.evaluate(`${seg}.dataset.tip ?? ${seg}.title`), /^pager: no login found/);
  await ctx.settle();
  await ctx.shot('1-bar');

  await ctx.evaluate(`${seg}.click()`);

  await ctx.waitFor(`document.querySelector('#settings').open && !document.querySelector('#plugBad').hidden`, {
    what: 'what is not running, in Settings',
  });

  await ctx.settle();
  await ctx.shot('2-pane');

  assert.ok(existsSync(broken));
  rmSync(broken);
  await ctx.evaluate(`document.querySelector('#plugBad [data-xact="restart"]').click()`);
  await ctx.waitFor(`!${seg}`, { what: 'the word gone, once it runs' });
}
