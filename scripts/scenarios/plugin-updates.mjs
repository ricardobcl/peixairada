// Plugins' updates, where they are seen (2026-12-20): one installed from GitHub (here a folder of bare repos,
// PLUGIN_GITHUB) and a commit pushed past it. Look for updates heads Settings › Plugins, above Add one, and says it
// with its subject and Update…, which the list below no longer repeats; Updates & access says the same beside the
// board's own, and its Update… takes it through the Mac's dialog (the fake osascript's yes): up to date, as of the look.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plugupd-'));
const dev = join(box, 'dev');
const github = join(box, 'github');
const origin = join(github, 'acme', 'tools.git');
const config = join(box, 'config.json');

const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.com',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com',
};

const git = (...args) =>
  execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-C', dev, ...args], {
    encoding: 'utf8',
    env: gitEnv,
  }).trim();

const put = (file, text) => writeFileSync(join(dev, 'hello', file), text);

mkdirSync(join(dev, 'hello'), { recursive: true });
put('plugin.json', JSON.stringify({ name: 'hello', api: 7, version: '1.0.0', page: 'page.js' }));
put('page.js', "window.peix.ext.register('hello', {});\n");
git('init', '-q', '-b', 'main');
git('add', '-A');
git('commit', '-q', '-m', 'first');
mkdirSync(join(github, 'acme'), { recursive: true });
execFileSync('git', ['clone', '-q', '--bare', dev, origin]);
git('remote', 'add', 'origin', origin);
writeFileSync(config, '{}');

const fixture = makeFixture(join(box, 'claude'), [{ cwd: box, title: 'A chat', prompt: 'hi', reply: 'hello' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config, PLUGIN_GITHUB: github } };

export default async function (ctx) {
  const out = {};
  const look = (await ctx.server.post('api/plugins/look', { source: 'acme/tools' })).body.look;

  ctx.assert.equal((await ctx.server.post('api/plugins/install', { look: look.id })).status, 200);
  put('page.js', "window.peix.ext.register('hello', { rows: () => [] });\n");
  git('commit', '-q', '-am', 'hello, with rows');
  git('push', '-q', 'origin', 'main');

  const row = where => `document.querySelector('${where} .srow')?.textContent`;

  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stPlugins').click()`);
  out.before = await ctx.waitFor(row('#plugUpd'), { what: 'the updates, at the top' });
  ctx.assert.match(out.before, /^Not looked at yet/);

  ctx.assert.ok(
    await ctx.evaluate(
      `!!(document.querySelector('#plugUpd').compareDocumentPosition(document.querySelector('#plugSrc')) & Node.DOCUMENT_POSITION_FOLLOWING)`,
    ),
    'above Add one',
  );

  await ctx.evaluate(`document.querySelector('#plugUpd [data-xact="check"]').click()`);
  out.found = await ctx.waitFor(`(text => /new commit/.test(text) && text)(${row('#plugUpd')})`, { what: 'the look' });
  ctx.assert.match(out.found, /^1 new commit.*acme\/tools.*hello, with rows/);
  ctx.assert.ok(await ctx.evaluate(`!!document.querySelector('#plugUpd [data-xact="update"]')`));

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#plugList :is([data-xact="check"], [data-xact="update"])').length`),
    0,
    'not again below',
  );

  await ctx.settle();
  await ctx.shot('plugins-top');

  // Updates & access: the same, beside the board's own, and taken from there
  await ctx.evaluate(`document.querySelector('#stSystem').click()`);
  out.system = await ctx.waitFor(row('#updPlug'), { what: 'the updates in Updates & access' });
  ctx.assert.equal(out.system, out.found);
  await ctx.settle();
  await ctx.shot('updates-access');
  await ctx.evaluate(`document.querySelector('#updPlug [data-xact="update"]').click()`);

  out.after = await ctx.waitFor(`(text => /^Up to date/.test(text) && text)(${row('#updPlug')})`, {
    what: 'taken, through the dialog',
  });

  ctx.assert.match(out.after, /^Up to date.*acme\/tools@main · looked at/);
  ctx.assert.equal((await ctx.server.api('api/plugins')).body.entries[0].commit, git('rev-parse', 'HEAD'));
  ctx.assert.match(await ctx.evaluate(row('#plugUpd')), /^Up to date/);
  return out;
}
