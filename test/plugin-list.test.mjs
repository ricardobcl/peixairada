// The plugins' list and their clones kept together (2026-12-21, server/plugin-sources.mjs): the Mac's dialog may be up
// for minutes, and a switch pressed, the file edited or broken meanwhile never leaves the clone at one commit and the
// list at another; a clone moved by hand, or by a board that ended half-way, is put back at the commit its entry names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { repoOf, SERVER } from './plugin-repo.mjs';

const MANIFEST = JSON.stringify({ name: 'hello', api: 8, server: 'server.mjs' });
const ID = 'gh:acme/tools';

test('plugins: an update and the list move together, whatever happens while the Mac asks', async () => {
  const github = realpathSync(tmpDir('peix-github-'));
  const dir = tmpDir('peix-');
  const config = join(dir, 'config.json');
  const clone = join(dir, 'plugin-repos', 'acme-tools');

  const tools = repoOf(join(github, 'acme'), 'tools', { 'plugin.json': MANIFEST, 'server.mjs': SERVER('one') });
  const srv = await startTestServer({ dir, env: { PLUGIN_GITHUB: github } });
  const answer = button => writeFileSync(join(dir, 'opened.answer'), button);
  const asked = () => readFileSync(join(dir, 'opened.dialogs'), 'utf8').trim().split('\n').length;
  const post = (path, body = {}) => srv.post(`api/plugins/${path}`, { id: ID, ...body });
  const head = () => execFileSync('git', ['-C', clone, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const entry = async () => (await srv.api('api/plugins')).body.entries[0];
  const word = async () => (await srv.api('api/x/hello/')).body?.word;

  /** An update asked for, `meanwhile` done with the Mac's dialog up, then its button pressed. */
  const updateWhile = async (words, meanwhile) => {
    const sha = tools.push({ 'server.mjs': SERVER(words) }, words);

    await post('check');
    answer('Hold');
    const before = asked();
    const update = post('update');

    await waitFor(() => asked() > before, { what: 'the Mac asking' });
    await meanwhile();
    answer('OK');
    return { sha, answered: await update };
  };

  try {
    const { look } = (await post('look', { source: 'acme/tools' })).body;

    assert.equal((await post('install', { look: look.id })).status, 200);

    // its switch pressed twice: another object of the same entry, and the update lands on it
    const switched = await updateWhile('two', async () => {
      await post('set', { on: false });
      await post('set', { on: true });
    });

    assert.equal(switched.answered.status, 200, JSON.stringify(switched.answered.body));
    assert.deepEqual([head(), (await entry()).commit, await word()], [switched.sha, switched.sha, 'two']);

    // turned off meanwhile: it moves, and stays off
    const off = await updateWhile('three', () => post('set', { on: false }));

    assert.deepEqual([off.answered.status, (await entry()).off, (await entry()).commit], [200, true, off.sha]);
    await post('set', { on: true });
    assert.equal(await word(), 'three');

    // the file broken meanwhile: said, and the clone back where the list has it
    const good = readFileSync(config, 'utf8');
    const broken = await updateWhile('four', async () => writeFileSync(config, `${good}x`));

    assert.equal(broken.answered.status, 500);
    assert.match(broken.answered.body.error, /the setup file was not written/);
    assert.deepEqual([head(), (await entry()).commit, await word()], [off.sha, off.sha, 'three']);
    writeFileSync(config, good);

    // removed meanwhile: nothing to move
    const gone = await updateWhile('five', () => post('remove'));

    assert.equal(gone.answered.status, 409);
    assert.match(gone.answered.body.error, /changed in the list while the Mac asked/);
    assert.equal(await entry(), undefined);
  } finally {
    answer('OK');
    await srv.stop();
    rmSync(github, { recursive: true, force: true });
  }
});

test('plugins: a clone away from its entry’s commit is put back, or not run', async () => {
  const github = realpathSync(tmpDir('peix-github-'));
  const dir = tmpDir('peix-');
  const clone = join(dir, 'plugin-repos', 'acme-tools');

  const tools = repoOf(join(github, 'acme'), 'tools', { 'plugin.json': MANIFEST, 'server.mjs': SERVER('one') });
  const srv = await startTestServer({ dir, env: { PLUGIN_GITHUB: github } });
  const post = (path, body = {}) => srv.post(`api/plugins/${path}`, { id: ID, ...body });
  const git = (...args) => execFileSync('git', ['-C', clone, ...args], { encoding: 'utf8' }).trim();
  const plugin = async () => (await srv.api('api/plugins')).body.entries[0].plugins[0];

  try {
    const { look } = (await post('look', { source: 'acme/tools' })).body;

    await post('install', { look: look.id });
    const first = git('rev-parse', 'HEAD');
    const second = tools.push({ 'server.mjs': SERVER('two') }, 'two');

    git('fetch', '-q', 'origin');
    git('checkout', '-q', '--detach', second); // as a board ended between the clone's move and the list's write
    await post('set', { on: false });
    await post('set', { on: true });
    assert.deepEqual([git('rev-parse', 'HEAD'), (await srv.api('api/x/hello/')).body.word], [first, 'one']);

    // …with a change in it: never moved over, and not run as the commit it is not at
    git('checkout', '-q', '--detach', second);
    writeFileSync(join(clone, 'server.mjs'), SERVER('mine'));
    await post('set', { on: false });
    await post('set', { on: true });
    const refused = await plugin();

    assert.deepEqual([refused.ok, git('rev-parse', 'HEAD')], [false, second]);
    assert.match(refused.error, /its clone is not at [0-9a-f]{7}, the commit you installed: files are changed in it/);

    // the change gone, *Start again* looks at it again
    git('checkout', '-q', '--', 'server.mjs');
    await post('restart', { dir: refused.dir });
    assert.deepEqual([(await plugin()).ok, (await srv.api('api/x/hello/')).body.word], [true, 'one']);
  } finally {
    await srv.stop();
    rmSync(github, { recursive: true, force: true });
  }
});
