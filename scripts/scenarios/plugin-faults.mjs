// A plugin that is off for good: its button is gone from the rail and its alerts with it, and Settings alone said so. What
// this checks: the status bar names it, a click opens Settings › Plugins on what is not running, and started again there,
// the word goes; one that is up, or switched off by you, is never said. And one whose page part does not load, for its
// syntax or a throw before it registers, says so in its row, with its name in the log; one whose hook throws counts it.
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
plugin('syntax', { page: 'const half = ;' });
plugin('early', { page: `throw new Error('too early');` });

plugin('throws', {
  page: `window.peix.ext.register('throws', { bar: () => { throw new Error('no such field'); } });`,
});

plugin('page-fine', { page: `window.peix.ext.register('page-fine', {});` });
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

  const row = name =>
    ctx.evaluate(
      `(at => [at.querySelector('.xopen small').textContent, at.querySelector('.xstat')?.textContent ?? null])(document.querySelector('#plugList .xplug[data-name="${name}"]'))`,
    );

  const mute = 'Its page part did not start: ~/Library/Logs/peixairada.log says why';

  assert.deepEqual(
    [await row('syntax'), await row('early')],
    [
      [mute, null],
      [mute, null],
    ],
  );

  assert.deepEqual(await row('page-fine'), ['page', null]);
  assert.match((await row('throws'))[1], /^\d+ errors?$/);

  const log = ctx.server.logText();

  // Firefox names no script for one it cannot read
  assert.match(log, ctx.firefox ? /SyntaxError: expected expression, got ';'/ : /SyntaxError.*syntax\/page\.js/);
  assert.match(log, /too early[^]*?early\/page\.js/); // on a line of its own, from Firefox

  // the two made here, taken off the run's: any other still fails it
  for (const made of [/^SyntaxError: (?:Unexpected token|expected expression, got) ';'/, /^Error: too early/]) {
    const at = ctx.exceptions.findIndex(text => made.test(text));

    assert.ok(at >= 0, `${made}, seen by the harness too`);
    ctx.exceptions.splice(at, 1);
  }

  assert.ok(existsSync(broken));
  rmSync(broken);
  await ctx.evaluate(`document.querySelector('#plugBad [data-xact="restart"]').click()`);
  await ctx.waitFor(`!${seg}`, { what: 'the word gone, once it runs' });
}
