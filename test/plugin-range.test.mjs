// The plugin APIs a board has (2026-12-21, lib/plugin-range.mjs): a plugin's `api` is the least it needs, so one written
// before the board's newest hooks loads; an update whose tip wants a newer board is held back, what runs left running;
// and the board's own updater says which plugins an update of it would turn off, and does not take it by itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apiWhy, PLUGIN_API, PLUGIN_API_MIN, RANGE_FILE, rangeOf } from '../lib/plugin-range.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { repoOf, SERVER } from './plugin-repo.mjs';
import { project, ROOT } from './update-project.mjs';

const manifest = (name, api, version) => JSON.stringify({ name, api, version, server: 'server.mjs' });

test('plugins: the APIs a board loads, read from its file as another board’s commit has it', () => {
  const text = readFileSync(join(ROOT, RANGE_FILE), 'utf8');
  const page = readFileSync(join(ROOT, 'public/js/plugins.js'), 'utf8');

  assert.deepEqual(rangeOf(text), { min: PLUGIN_API_MIN, max: PLUGIN_API });
  assert.equal(Number(/EXT_API = (\d+);/.exec(page)[1]), PLUGIN_API, "the page's half says the same");

  assert.match(
    readFileSync(join(ROOT, 'docs', 'PLUGINS.md'), 'utf8').replace(/\s+/g, ' '),
    new RegExp(`This board is at ${PLUGIN_API} and loads what asks for ${PLUGIN_API_MIN} to ${PLUGIN_API};`),
    'and so does the guide to writing one',
  );

  assert.equal(rangeOf('export const PLUGIN_API = 8;'), null, 'a board from before the range says none');

  for (let api = PLUGIN_API_MIN; api <= PLUGIN_API; api++) assert.equal(apiWhy(api), null);
  assert.match(apiWhy(PLUGIN_API + 1), /^needs a newer board: it asks for the plugin API \d+, this one has \d+$/);
  assert.match(apiWhy(PLUGIN_API_MIN - 1), /^written for the plugin API \d+, which this board no longer has/);
  for (const none of [undefined, null, '8', 0, 7.5]) assert.match(apiWhy(none), /api must be the plugin API it needs/);
});

// What is of API 10 or later is experimental, and the page for authors marks it by its number alone (2026-12-31).
test('plugins: what the types say came with API 10 or later says so in its row of the authors’ page', () => {
  const types = readFileSync(join(ROOT, 'lib', 'plugin-api.d.ts'), 'utf8');

  const rows = readFileSync(join(ROOT, 'docs', 'PLUGINS.md'), 'utf8')
    .split('\n')
    .filter(line => line.startsWith('| `'));

  const bare = [];
  let seen = 0;

  for (const name of ['PluginContext', 'PluginHooks', 'PluginHandle']) {
    const body = new RegExp(`^export interface ${name} \\{\\n([\\s\\S]*?)^\\}`, 'm').exec(types)[1];

    for (const [, said, member] of body.matchAll(/^ {2}\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*(?:readonly )?(\w+)/gm)) {
      if (!/API 1\d/.test(said)) continue;
      seen++;
      const named = new RegExp(`\`${member}\\b`);

      if (!rows.some(row => named.test(row.split(' | ')[0]) && /API 1\d/.test(row))) bare.push(`${name}.${member}`);
    }
  }

  assert.ok(seen > 8, `${seen} read`);
  assert.deepEqual(bare, []);
});

test('plugins: an update that wants a newer board is held, and nothing stops', async () => {
  const github = realpathSync(tmpDir('peix-github-'));
  const id = 'gh:acme/tools';

  const tools = repoOf(join(github, 'acme'), 'tools', {
    'hello/plugin.json': manifest('hello', 3, '1.0.0'),
    'hello/server.mjs': SERVER('one'),
    'bye/plugin.json': manifest('bye', 8, '0.1.0'),
    'bye/server.mjs': SERVER('bye'),
    'lib/words.mjs': 'export const words = 1;\n',
  });

  const srv = await startTestServer({ env: { PLUGIN_GITHUB: github } });
  const post = (path, body = {}) => srv.post(`api/plugins/${path}`, { id, ...body });
  const check = async () => (await post('check')).body.entries[0].news;
  const word = async name => (await srv.api(`api/x/${name}/`)).body?.word;

  try {
    const { look } = (await post('look', { source: 'acme/tools' })).body;

    await post('install', { look: look.id });
    assert.deepEqual([await word('hello'), await word('bye')], ['one', 'bye'], 'written for 3 and for 8: both run');

    // one of them, and one new to it, want a newer board: held for the one that runs here, said by name
    tools.push(
      {
        'hello/plugin.json': manifest('hello', 99, '2.0.0'),
        'hello/server.mjs': SERVER('two'),
        'later/plugin.json': manifest('later', 99, '0.1.0'),
      },
      'on the next board’s hooks',
    );

    const held = await check();

    assert.equal(
      held.why,
      `needs a newer board: hello asks for the plugin API 99, this one has ${PLUGIN_API} — update the board first`,
    );

    assert.deepEqual(held.plugins, [
      { name: 'hello', from: '1.0.0', to: '2.0.0', how: 'changed' },
      { name: 'later', from: null, to: '0.1.0', how: 'new' },
    ]);

    const refused = await post('update');

    assert.deepEqual([refused.status, refused.body.error], [409, held.why]);
    assert.deepEqual([await word('hello'), await word('bye')], ['one', 'bye'], 'as they were');

    // the one that runs back on hooks this board has: the new one alone is no reason to hold the rest
    tools.push({ 'hello/plugin.json': manifest('hello', 8, '2.0.1'), 'lib/words.mjs': '// other\n' }, 'as before');
    const free = await check();

    assert.deepEqual([free.why, free.count, free.shared], [null, 2, true]);
    assert.equal((await post('update')).status, 200);
    assert.equal(await word('hello'), 'two');
    const later = (await srv.api('api/plugins')).body.entries[0].plugins.find(plugin => plugin.name === 'later');

    assert.match(later.error, /^needs a newer board/);

    // words alone change no plugin
    tools.push({ 'README.md': 'tools\n', 'hello/NOTES.md': 'x\n' }, 'notes');
    const notes = await check();

    assert.deepEqual([notes.count, notes.plugins, notes.shared], [1, [], false]);
  } finally {
    await srv.stop();
    rmSync(github, { recursive: true, force: true });
  }
});

test('the board’s own update says the plugins it would turn off, and waits for you', async () => {
  const board = project();
  const dir = tmpDir('peix-');
  const folder = realpathSync(tmpDir('peix-plugdir-'));

  mkdirSync(join(folder, 'old'));
  mkdirSync(join(folder, 'new'));
  writeFileSync(join(folder, 'old', 'plugin.json'), manifest('old', 3));
  writeFileSync(join(folder, 'old', 'server.mjs'), SERVER('old'));
  writeFileSync(join(folder, 'new', 'plugin.json'), JSON.stringify({ name: 'new', api: 8 }));
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [folder] }));
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ selfUpdate: true }));
  const srv = await startTestServer({ dir, env: { ...board.env, UPDATE_QUIET_MS: '0' } });

  try {
    await waitFor(async () => (await srv.api('api/update')).body.checkout, { what: 'the checkout read at boot' });
    const was = board.head();
    const range = readFileSync(join(ROOT, RANGE_FILE), 'utf8').replace(/PLUGIN_API_MIN = \d+/, 'PLUGIN_API_MIN = 5');

    board.push({ [RANGE_FILE]: range }, 'the hooks of 3 and 4 gone');
    const said = (await srv.post('api/update', {})).body;

    assert.deepEqual([said.why, said.plugins, board.head()], ['plugins', ['old'], was], 'said, not taken by itself');
    await srv.post('api/update', { apply: true });
    assert.notEqual(board.head(), was, 'Update now takes it all the same');
  } finally {
    await srv.stop();
  }
});
