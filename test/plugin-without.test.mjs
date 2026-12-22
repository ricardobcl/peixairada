// One plugin of a source switched off alone (2026-12-21, the entry's `without`): ended and said as off, what it is read
// all the same; the rest run on, the same processes; kept in the setup file; and an update that would not load it, off,
// is not held back for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { repoOf, SERVER } from './plugin-repo.mjs';

test('plugins: one of a source switched off, the others running on', async () => {
  const github = realpathSync(tmpDir('peix-github-'));
  const dir = tmpDir('peix-');
  const id = 'gh:acme/tools';

  const manifest = (name, api = 8) =>
    JSON.stringify({ name, api, version: '1.0.0', description: `The ${name} one`, server: 'server.mjs' });

  const tools = repoOf(join(github, 'acme'), 'tools', {
    'left/plugin.json': manifest('left'),
    'left/server.mjs': SERVER('left'),
    'right/plugin.json': manifest('right'),
    'right/server.mjs': SERVER('right'),
  });

  const srv = await startTestServer({ dir, env: { PLUGIN_GITHUB: github } });
  const post = (path, body = {}) => srv.post(`api/plugins/${path}`, { id, ...body });
  const listed = () => JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')).plugins[0];
  const entry = async () => (await srv.api('api/plugins')).body.entries[0];
  const pid = async name => (await srv.api(`api/x/${name}/`)).body.pid;

  try {
    const { look } = (await post('look', { source: 'acme/tools' })).body;

    await post('install', { look: look.id });
    const right = await pid('right');

    assert.equal((await post('set', { plugin: '../left', on: false })).status, 400);
    assert.equal((await post('set', { plugin: 'left', on: false })).status, 200);
    assert.deepEqual(listed().without, ['left']);
    assert.equal((await srv.api('api/x/left/')).status, 404);
    assert.equal(await pid('right'), right, 'the other one was not started again');

    const left = (await entry()).plugins.find(plugin => plugin.name === 'left');

    assert.deepEqual([left.off, left.ok, left.error, left.description], [true, false, null, 'The left one']);
    await post('restart', { dir: left.dir });
    assert.equal((await srv.api('api/x/left/')).status, 404, 'off is off');

    // a tip on a newer API: held for one that runs, not for one that does not
    tools.push({ 'left/plugin.json': manifest('left', 99) }, 'left on a newer one');
    await post('check');
    assert.equal((await entry()).news.why, null);
    assert.equal((await post('set', { plugin: 'left', on: true })).status, 200);
    assert.equal(listed().without, undefined);
    assert.equal((await srv.api('api/x/left/')).body.word, 'left');
    await post('check');
    assert.match((await entry()).news.why, /^needs a newer board: left asks for the plugin API 99/);

    // what a repo keeps beside its plugins to try them changes none of them
    tools.push({ 'left/plugin.json': manifest('left'), 'scenarios/left.mjs': 'export {};\n' }, 'back, and a scenario');
    await post('check');
    const { news } = await entry();

    assert.deepEqual([news.count, news.plugins, news.shared, news.why], [2, [], false, null]);
  } finally {
    await srv.stop();
    rmSync(github, { recursive: true, force: true });
  }
});
