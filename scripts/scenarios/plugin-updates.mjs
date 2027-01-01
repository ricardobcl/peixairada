// Plugins' updates, where they are seen and taken (2026-12-20; one press since 2026-12-21): one installed from GitHub
// (here a folder of bare repos, PLUGIN_GITHUB) that names its keys, and signed commits pushed past it. Look for updates
// heads Settings › Plugins, above Add one, and says what came with its signer; Updates & access says the same beside the
// board's own. Update takes it with no dialog of the Mac's, and the page loads again by itself, at once, its new part in
// it; one taken elsewhere waits for the page to be left be, the settings open. One that changes the keys says the Mac asks
// first, and does; and going back holds what it left.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plugupd-'));
const dev = join(box, 'dev');
const github = join(box, 'github');
const origin = join(github, 'acme', 'tools.git');
const config = join(box, 'config.json');
const dialogs = join(box, 'dialogs');

const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.com',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com',
};

const keyOf = who => {
  const key = join(box, who);

  if (!existsSync(key)) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', who, '-f', key]);
  return `${who}@example.com namespaces="git" ${readFileSync(`${key}.pub`, 'utf8').trim().split(' ').slice(0, 2).join(' ')}\n`;
};

const signers = (...who) => who.map(keyOf).join('');

const git = (...args) =>
  execFileSync(
    'git',
    [
      ...['-c', 'gpg.format=ssh', '-c', `user.signingkey=${join(box, 'ana')}`, '-c', 'commit.gpgsign=true'],
      ...['-c', 'core.hooksPath=/dev/null', '-C', dev, ...args],
    ],
    { encoding: 'utf8', env: gitEnv },
  ).trim();

const put = (file, text) => {
  mkdirSync(join(dev, file, '..'), { recursive: true });
  writeFileSync(join(dev, file), text);
};

const version = (now, words) => {
  put('hello/plugin.json', JSON.stringify({ name: 'hello', api: 8, version: now, page: 'page.js' }));
  put('hello/page.js', `window.hello = '${now}'; window.peix.ext.register('hello', {});\n`);
  git('add', '-A');
  git('commit', '-q', '-m', words);
};

mkdirSync(dev);
put('.github/allowed_signers', signers('ana'));
git('init', '-q', '-b', 'main');
version('1.0.0', 'first');
mkdirSync(join(github, 'acme'), { recursive: true });
execFileSync('git', ['clone', '-q', '--bare', dev, origin]);
git('remote', 'add', 'origin', origin);
writeFileSync(config, '{}');

const fixture = makeFixture(join(box, 'claude'), [{ cwd: box, title: 'A chat', prompt: 'hi', reply: 'hello' }]);

export const meta = {
  server: true,
  fixture: fixture.dir,
  env: { CONFIG_FILE: config, PLUGIN_GITHUB: github, FAKE_OPEN_LOG: dialogs },
};

export default async function (ctx) {
  const out = {};

  const asked = () =>
    (existsSync(`${dialogs}.dialogs`) ? readFileSync(`${dialogs}.dialogs`, 'utf8').trim() : '').split('\n');

  const look = (await ctx.server.post('api/plugins/look', { source: 'acme/tools' })).body.look;

  ctx.assert.equal((await ctx.server.post('api/plugins/install', { look: look.id })).status, 200);
  await ctx.waitFor(`window.hello === '1.0.0'`, { what: 'the page loaded again by itself, the plugin in it' });

  const push = (now, words) => {
    version(now, words);
    git('push', '-q', 'origin', 'main');
  };

  const plugins = async () => {
    await ctx.cmd('Comma');
    await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
    await ctx.evaluate(`document.querySelector('#stPlugins').click()`);
  };

  const row = where => `document.querySelector('${where} .srow')?.textContent`;
  const button = act => `document.querySelector('#plugSet [data-xact="${act}"]')`;

  push('1.1.0', 'hello, with rows');
  await plugins();
  out.before = await ctx.waitFor(row('#plugUpd'), { what: 'the updates, at the top' });
  ctx.assert.match(out.before, /^Not looked at yet/);

  ctx.assert.ok(
    await ctx.evaluate(
      `!!(document.querySelector('#plugUpd').compareDocumentPosition(document.querySelector('#plugSrc')) & Node.DOCUMENT_POSITION_FOLLOWING)`,
    ),
    'above Add one',
  );

  await ctx.evaluate(`${button('check')}.click()`);
  out.found = await ctx.waitFor(`(text => /→/.test(text) && text)(${row('#plugUpd')})`, { what: 'the look' });

  ctx.assert.match(
    out.found,
    /^hello 1\.0\.0 → 1\.1\.0acme\/tools.*signed by ana@example\.com.*1 commit.*hello, with rowsUpdate$/,
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#plugList :is([data-xact="check"], [data-xact="update"])').length`),
    0,
    'not again below',
  );

  await ctx.settle();
  await ctx.shot('plugins-top');

  // Updates & access: the same, beside the board's own, and taken from there: one press, the Mac not asked, and the page
  // loaded again with it though the settings are open
  await ctx.evaluate(`document.querySelector('#stSystem').click()`);
  out.system = await ctx.waitFor(row('#updPlug'), { what: 'the updates in Updates & access' });
  ctx.assert.equal(out.system, out.found);
  await ctx.settle();
  await ctx.shot('updates-access');
  const before = asked().length;

  await ctx.evaluate(`document.querySelector('#updPlug [data-xact="update"]').click()`);
  await ctx.waitFor(`window.hello === '1.1.0'`, { what: 'taken, and the page loaded again with it' });
  ctx.assert.equal(asked().length, before, 'the Mac asked nothing');
  ctx.assert.equal((await ctx.server.api('api/plugins')).body.entries[0].commit, git('rev-parse', 'HEAD'));

  // taken elsewhere: this page waits, its settings open, and says so; closed and left be, it loads again
  push('1.2.0', 'hello, elsewhere');
  await plugins();
  const [{ id }] = (await ctx.server.post('api/plugins/check', {})).body.entries;

  ctx.assert.equal((await ctx.server.post('api/plugins/update', { id })).status, 200);

  out.waits = await ctx.waitFor(`document.querySelector('#sbar .upg.page')?.textContent`, {
    what: 'the page wanting it',
  });

  ctx.assert.match(out.waits, /plugins changed · reload the page/);
  ctx.assert.equal(await ctx.evaluate('window.hello'), '1.1.0', 'not under an open dialog');
  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.waitFor(`window.hello === '1.2.0'`, { what: 'loaded again once left be', timeout: 40_000 });

  // the status bar's word on one that waits, found with nobody at the pane: a click opens it
  push('1.2.1', 'hello, on the bar');
  await ctx.server.post('api/plugins/check', {});
  out.bar = await ctx.waitFor(`document.querySelector('#sbar .xnew')?.textContent`, { what: 'the word on the bar' });
  ctx.assert.equal(out.bar, 'hello 1.2.1');

  ctx.assert.match(
    await ctx.evaluate(`(el => el.dataset.tip ?? el.title)(document.querySelector('#sbar .xnew'))`),
    /^hello 1\.2\.0 → 1\.2\.1 — click for Settings › Plugins$/,
  );

  await ctx.settle();
  await ctx.shot('bar');
  await ctx.evaluate(`document.querySelector('#sbar .xnew').click()`);

  await ctx.waitFor(
    `document.querySelector('#settings').open && document.querySelector('#spPlugins').checkVisibility()`,
    { what: 'the pane, by the word' },
  );

  // …and switched to take them by itself, the word is not said: there is nothing for you to do
  await ctx.evaluate(`document.querySelector('#plugUpd [data-xact="auto"]').click()`);
  await ctx.waitFor(`!document.querySelector('#sbar .xnew')`, { what: 'the word gone, the switch on' });
  ctx.assert.equal((await ctx.server.api('api/plugins')).body.auto, true);
  await ctx.evaluate(`document.querySelector('#plugUpd [data-xact="auto"]').click()`);
  await ctx.waitFor(`!!document.querySelector('#sbar .xnew')`, { what: 'the word back, the switch off' });
  await ctx.evaluate(`document.querySelector('#settings').close()`);

  // the keys changed: the Mac is said to ask first, and does
  put('.github/allowed_signers', signers('ana', 'rui'));
  push('1.3.0', 'and Rui');
  await plugins();
  await ctx.server.post('api/plugins/check', {});

  out.keys = await ctx.waitFor(`(text => /(Mac|computer) asks/.test(text) && text)(${row('#plugUpd')})`, {
    what: 'the look',
  });

  ctx.assert.match(
    out.keys,
    /th(e Mac|is computer|e computer) asks first: the keys its updates are signed with change.*Update…$/,
  );

  await ctx.evaluate(`${button('update')}.click()`);
  await ctx.waitFor(`window.hello === '1.3.0'`, { what: 'taken, through the dialog' });
  ctx.assert.match(asked().at(-1), /changes the keys .* \+ rui@example\.com/);

  // back, through the dialog: the page follows, and what it left is said as such
  await plugins();
  await ctx.waitFor(button('back'), { what: 'Back…' });
  await ctx.evaluate(`${button('back')}.click()`);
  await ctx.waitFor(`window.hello === '1.2.0'`, { what: 'the commit before' });
  await plugins();
  await ctx.waitFor(button('check'), { what: 'its look again' });
  await ctx.evaluate(`${button('check')}.click()`);
  out.held = await ctx.waitFor(`(text => /→/.test(text) && text)(${row('#plugUpd')})`, { what: 'the look' });
  ctx.assert.match(out.held, /the one you went back from/);
  return out;
}
