// The state another version of the board left (2026-12-31): copied before this one first saves over it, once, whoever
// updated it; and a state no version wrote whole, which stopped the board as it started.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';

const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'));
const state = JSON.stringify({ pinned: ['/acme/widgets'], done: { one: '2026-12-01T09:00:00.000Z' } }, null, 1);
const setup = '{ "quick": "api" }\n';
const loops = '{"runs":{},"habits":{"never":[]}}';
const befores = dir => readdirSync(dir).filter(name => name.startsWith('before-'));
const mode = path => statSync(path).mode & 0o777;

const pin = (srv, pins) =>
  srv.api('api/pins', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pins }),
  });

test('the first start on another version’s state keeps a copy of it, the next ones none', async () => {
  const dir = tmpDir('peix-');
  const dotfiles = join(tmpDir('peix-dot-'), 'setup.json');
  const before = join(dir, `before-${version}`);

  writeFileSync(join(dir, 'state.json'), state);
  writeFileSync(dotfiles, setup);
  symlinkSync(dotfiles, join(dir, 'config.json'));
  writeFileSync(join(dir, 'loops.json'), loops);
  const srv = await startTestServer({ dir });

  const kept = () => ['state.json', 'config.json', 'loops.json'].map(name => readFileSync(join(before, name), 'utf8'));

  try {
    assert.equal((await pin(srv, ['/acme/api'])).status, 200);
    assert.deepEqual(kept(), [state, setup, loops], 'as they were, the pin made since not in them');

    assert.deepEqual(
      [mode(before), ...readdirSync(before).map(name => mode(join(before, name)))],
      [0o700, 0o600, 0o600, 0o600],
    );

    assert.equal(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).board, version);
    await srv.restart();
    assert.deepEqual([befores(dir), kept()], [[`before-${version}`], [state, setup, loops]]);
    assert.deepEqual((await srv.api('api/sessions')).body.pins, ['/acme/api']);
  } finally {
    await srv.stop();
  }
});

test('two such copies are kept, and nothing the board did not put there goes', async () => {
  const dir = tmpDir('peix-');

  const older = (name, days, file = 'state.json') => {
    mkdirSync(join(dir, name));
    writeFileSync(join(dir, name, file), '{}');
    const at = Date.now() / 1000 - days * 86_400;

    utimesSync(join(dir, name), at, at);
  };

  older('before-0.0.1', 30);
  older('before-0.0.2', 20);
  older('before-0.0.3', 10);
  older('before-lunch', 40);
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ board: '99.0.0', titles: { one: 'Refunds' } }));
  const srv = await startTestServer({ dir });

  try {
    assert.deepEqual(befores(dir).sort(), ['before-0.0.3', `before-${version}`, 'before-lunch'].sort());
  } finally {
    await srv.stop();
  }
});

test('nothing is copied of a state that is not there or does not parse, and a copy that fails stops nothing', async () => {
  const none = await startTestServer();

  try {
    assert.deepEqual(befores(none.dir), []);
    await none.restart(() => writeFileSync(join(none.dir, 'state.json'), '{"pinned": ['));
    assert.deepEqual(befores(none.dir), []);

    await none.restart(() => {
      writeFileSync(join(none.dir, 'state.json'), state);
      writeFileSync(join(none.dir, `before-${version}`), 'a file in its way');
    });

    assert.deepEqual((await none.api('api/sessions')).body.pins, ['/acme/widgets']);
    assert.match(none.logText(), /the state another version left is not copied whole/);
    assert.equal(existsSync(join(none.dir, 'state.json')), true);
  } finally {
    await none.stop();
  }
});

test('a project with no name or folders is let go, and the board starts', async () => {
  const dir = tmpDir('peix-');
  const fees = { id: 'fees', name: 'Fees', cwds: ['/acme/fees'], createdAt: '2026-12-01T09:00:00.000Z' };

  writeFileSync(
    join(dir, 'state.json'),
    JSON.stringify({
      projects: { fees, none: null, folders: { id: 'folders', name: 'A', cwds: 5 }, odd: { name: 'B', cwds: [null] } },
    }),
  );

  const srv = await startTestServer({ dir });

  try {
    assert.deepEqual(
      (await srv.api('api/projects')).body.projects.map(project => project.name),
      ['Fees'],
    );
  } finally {
    await srv.stop();
  }
});
