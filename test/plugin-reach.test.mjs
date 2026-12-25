// The plugins an update leaves running (2026-12-21, server/plugin-reach.mjs): those whose folder is as it was, and every
// folder they reach by a `../`; a path that cannot be told reaches everything; whatever your git settings add to what
// git finds. And over a real update: the one changed started again, the other's process the same, back as well as on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { leadsTo, runOn, runOnOver } from '../server/plugin-reach.mjs';
import { repoOf, SERVER } from './plugin-repo.mjs';

test('plugins: where a path in a plugin leads', () => {
  for (const [file, word, to, top] of [
    ['db/server.mjs', '../lib/envs.mjs', 'lib'],
    ['db/parts/page.mjs', '../../lib/envs.mjs', 'lib'],
    ['db/parts/page.mjs', '../query.mjs', 'db'],
    ['db/server.mjs', './../login/who.mjs', 'login'],
    ['db/server.mjs', '...rest', null],
    ['db/server.mjs', 'and.. so', null],
    ['db/server.mjs', '../../board/lib/api', null], // out of the clone
    ['db/server.mjs', '..', '*'],
    ['db/server.mjs', '../', '*'],
    ['db/server.mjs', '../..', '*'],
    ['db/server.mjs', '../shared.mjs', '*'],
    ['db/server.mjs', '../${name}/x.mjs', '*'],
    ['db/server.mjs', 'dirname(ctx.dir', '*'],
    ['db/server.mjs', 'dirname(dirname', '*'],
    ['more/db/server.mjs', '../lib/envs.mjs', 'lib', 'more/'],
    ['more/db/server.mjs', '../../lib/envs.mjs', '*', 'more/'],
  ]) {
    assert.equal(leadsTo(file, word, top), to, `${file}: ${word}`);
  }
});

test('plugins: whom a change reaches', () => {
  const plugins = ['db', 'login', 'logs'].map(name => ({ name, folder: `${name}/` }));

  const refs = [
    { file: 'db/server.mjs', word: '../lib/envs.mjs' },
    { file: 'lib/envs.mjs', word: '../base/clusters.mjs' },
    { file: 'logs/server.mjs', word: '..' },
  ];

  const on = (...changed) => runOn(plugins, changed, refs);

  assert.deepEqual(on('login/page.js'), ['db'], 'logs may reach anything');
  assert.deepEqual(on('lib/envs.mjs'), ['login']);
  assert.deepEqual(on('base/clusters.mjs'), ['login'], 'by way of another folder');
  assert.deepEqual(on('scenarios/db.mjs', 'README.md'), ['db', 'login']);
  assert.deepEqual(on('package.json'), []);
  assert.deepEqual(runOn([{ name: 'one', folder: '' }], ['page.js'], []), [], 'a repo that is one plugin');
  assert.deepEqual(runOn([{ name: 'db', folder: 'more/db/' }], ['more/lib/a.mjs'], [], 'more/'), ['db']);
});

test('plugins: whom a change reaches, read with git settings that mark what is found', async () => {
  const github = realpathSync(tmpDir('peix-github-'));
  const plugins = ['alone', 'shares'].map(name => ({ name, folder: `${name}/` }));

  repoOf(github, 'acme/tools', {
    'lib/word.mjs': `export const WORD = 'one';\n`,
    'alone/server.mjs': SERVER('alone'),
    'shares/server.mjs': `import { WORD } from '../lib/word.mjs';\n`,
  });

  const clone = join(github, 'acme/tools.git');
  const move = { to: 'main', was: plugins, will: plugins, files: ['lib/word.mjs'], top: '' };

  for (const [name, value] of [
    ['grep.lineNumber', 'true'],
    ['grep.column', 'true'],
    ['color.grep', 'always'],
  ]) {
    execFileSync('git', ['-C', clone, 'config', name, value]);
    assert.deepEqual(await runOnOver(clone, move), ['alone'], name);
  }

  rmSync(github, { recursive: true, force: true });
});

test('plugins: an update starts again what it changed, and leaves the rest running', async () => {
  const github = realpathSync(tmpDir('peix-github-'));
  const id = 'gh:acme/tools';
  const manifest = name => JSON.stringify({ name, api: 8, server: 'server.mjs' });
  const shared = `import { WORD } from '../lib/word.mjs';\n${SERVER('').replace('""', 'WORD')}`;

  const tools = repoOf(join(github, 'acme'), 'tools', {
    'lib/word.mjs': `export const WORD = 'one';\n`,
    'alone/plugin.json': manifest('alone'),
    'alone/server.mjs': SERVER('alone'),
    'shares/plugin.json': manifest('shares'),
    'shares/server.mjs': shared,
  });

  const srv = await startTestServer({ env: { PLUGIN_GITHUB: github } });
  const post = (path, body = {}) => srv.post(`api/plugins/${path}`, { id, ...body });
  const said = async name => (await srv.api(`api/x/${name}/`)).body;

  const update = async () => {
    await post('check');
    const moved = await post('update');

    assert.equal(moved.status, 200, JSON.stringify(moved.body));
  };

  try {
    const { look } = (await post('look', { source: 'acme/tools' })).body;

    await post('install', { look: look.id });
    const [alone, shares] = [await said('alone'), await said('shares')];

    tools.push({ 'lib/word.mjs': `export const WORD = 'two';\n` }, 'what they share');
    await update();
    assert.deepEqual(await said('alone'), alone, 'the same process');
    assert.equal((await said('shares')).word, 'two');
    const again = await said('shares');

    tools.push({ 'alone/server.mjs': SERVER('changed') }, 'alone, changed');
    await update();
    assert.equal((await said('alone')).word, 'changed');
    assert.deepEqual(await said('shares'), again, 'the same process, two commits on');
    await srv.post('api/plugins/set', { id, watch: false }); // a sync: nothing of it is behind its commit
    assert.deepEqual(await said('shares'), again);

    await post('back');
    assert.equal((await said('alone')).word, 'alone');
    assert.deepEqual(await said('shares'), again, 'back, too');
    assert.notEqual(again.pid, shares.pid);
  } finally {
    await srv.stop();
    rmSync(github, { recursive: true, force: true });
  }
});
