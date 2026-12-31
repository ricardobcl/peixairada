// Project input, small renderers, and the state file itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { tmpDir } from '../lib/testserver.mjs';

const tmp = tmpDir('peix-test-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';
const { projectInput, termSummary, summarizeToolInput, toolResultSnippet } = await import('../server.mjs');

test('projectInput: a name and absolute folders, trimmed and deduplicated; errors for the rest', () => {
  const project = projectInput({ name: '  Fees  ', cwds: ['/a/b', '/a/b/', ' /c ', ''] }, { cwds: [] });

  assert.equal(project.name, 'Fees');
  assert.deepEqual(project.cwds, ['/a/b', '/c']);

  assert.deepEqual(
    projectInput({ name: 'x', cwds: ['~/code/x'] }, {}).cwds,
    [join(homedir(), 'code/x')],
    '~ is the home, as the placeholder writes it',
  );

  assert.match(
    projectInput({ name: 'x', cwds: ['/a', 'relative'] }, {}).error,
    /not relative/,
    'a folder that is not absolute is said, not dropped',
  );

  assert.ok(projectInput({ name: '', cwds: ['/a'] }, {}).error);
  assert.ok(projectInput({ name: 'x', cwds: 'nope' }, { cwds: [] }).error);
});

test('small renderers', () => {
  assert.equal(termSummary(null), null);
  assert.match(summarizeToolInput('Bash', { command: 'ls -la' }), /ls -la/);
  assert.match(summarizeToolInput('Read', { file_path: '/a/b.txt' }), /b\.txt/);
  assert.equal(typeof toolResultSnippet({ type: 'tool_result', content: 'hello' }), 'string');
});

test(
  'a state file that does not read is kept aside, not written over; a save is whole or nothing',
  { timeout: 30_000 },
  async () => {
    const { startTestServer } = await import('../lib/testserver.mjs');
    const { readdirSync } = await import('node:fs');
    const dir = tmpDir('peix-');

    writeFileSync(join(dir, 'state.json'), '{"done": {"x": "2026-10-0'); // cut off mid-write
    const srv = await startTestServer({ dir });

    try {
      const bad = readdirSync(dir).filter(file => file.startsWith('state.json.bad-'));

      assert.equal(bad.length, 1, 'kept beside itself');
      assert.equal(readFileSync(join(dir, bad[0]), 'utf8'), '{"done": {"x": "2026-10-0', 'as it was');

      assert.equal(
        (
          await srv.api('api/notifications', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ on: false }),
          })
        ).status,
        200,
      );

      assert.equal(
        JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).notifications,
        false,
        'the next save is a whole file',
      );

      assert.deepEqual(
        readdirSync(dir).filter(file => file.endsWith('.tmp')),
        [],
        'and leaves nothing behind',
      );
    } finally {
      await srv.stop();
    }
  },
);

// A server that waits behind another for the port reads the state file once it has the port, not at its start
// (2026-10-14): one that waited (the agent behind the app's own, an npm start beside the agent) booted on the copy it had
// read then and saved it over what the live one had kept meanwhile.
test(
  'a server that waited for the port reads the state as the one before it left it, and saves nothing over it',
  { timeout: 60_000 },
  async () => {
    const { startTestServer, waitFor, sleep } = await import('../lib/testserver.mjs');
    const { spawn } = await import('node:child_process');
    const { closeSync, openSync } = await import('node:fs');
    const firstServer = await startTestServer({ keep: true });

    const blog = join(firstServer.dir, 'b.log');
    const fd = openSync(blog, 'a');

    // stdin a pipe, held open: firstServer.env carries PEIX_TEST_PARENT, and a test server ends when its stdin does
    let secondServer;

    try {
      secondServer = spawn(process.execPath, [join(import.meta.dirname, '..', 'server.mjs')], {
        env: firstServer.env,
        stdio: ['pipe', fd, fd],
      });
    } finally {
      closeSync(fd);
    }

    const said = re => re.test(readFileSync(blog, 'utf8'));

    const put = (path, body) =>
      fetch(firstServer.url + path, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-peix-key': firstServer.key },
        body: JSON.stringify(body),
      }).then(response => response.json());

    try {
      await waitFor(() => said(/port \d+ is busy/), { what: 'the second server waiting on the port' });

      assert.deepEqual((await put('api/pins', { pins: ['/acme/made-while-it-waited'] })).pins, [
        '/acme/made-while-it-waited',
      ]);

      await firstServer.stop();
      await waitFor(() => said(/listening on/), { what: 'the second server taking the port' });

      await waitFor(
        async () => {
          try {
            return (await fetch(`${firstServer.url}api/alive`)).ok;
          } catch {
            return false;
          }
        },
        { what: 'the second server answering' },
      );

      assert.deepEqual(
        (await firstServer.api('api/sessions')).body.pins,
        ['/acme/made-while-it-waited'],
        'the pin made while it waited',
      );

      await put('api/notifications', { on: false }); // a save
      const st = JSON.parse(readFileSync(firstServer.env.STATE_FILE, 'utf8'));

      assert.deepEqual([st.pinned, st.notifications], [['/acme/made-while-it-waited'], false], 'saved over nothing');
    } finally {
      if (secondServer.exitCode === null) {
        secondServer.kill('SIGTERM');

        await waitFor(() => secondServer.exitCode !== null || secondServer.signalCode, {
          what: 'the second server ended',
        }).catch(() => secondServer.kill('SIGKILL'));
      }

      await sleep(100);
    }
  },
);

test('a second server on another port leaves the first one’s state alone, and says which holds it', async () => {
  const { startTestServer } = await import('../lib/testserver.mjs');
  const first = await startTestServer();

  const pins = async () =>
    (
      await first.api('api/pins', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pins: ['/acme/widgets'] }),
      })
    ).body.pins;

  try {
    await assert.rejects(
      startTestServer({ dir: first.dir, keep: true }),
      new RegExp(`the board on port ${first.port} keeps its state in .+ — give this one a STATE_FILE of its own`),
    );

    assert.deepEqual(await pins(), ['/acme/widgets']);
    await first.restart();
    assert.deepEqual((await first.api('api/sessions')).body.pins, ['/acme/widgets'], 'let go with the server');
  } finally {
    await first.stop();
  }
});

// A key saved and forgotten in loadState is gone at the next restart, and the first save after wipes it off the file.
test('every key a save writes is read back', async () => {
  const state = await import('../server/state.mjs');
  const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'));
  const at = '2026-12-01T09:00:00.000Z';
  const url = 'https://github.com/acme/widgets/pull/7';

  const through = kept => {
    writeFileSync(process.env.STATE_FILE, JSON.stringify(kept));
    state.loadState();
    state.saveState();
    return JSON.parse(readFileSync(process.env.STATE_FILE, 'utf8'));
  };

  // each key with a value that is not what a board with no state file starts from
  const kept = {
    done: { one: at },
    forGood: { one: at },
    removed: { one: at },
    unlinked: { two: { [url]: at } },
    prHomes: { [url]: 'two' },
    seen: { two: at },
    seenSince: at,
    driftAcks: { two: 'main→login' },
    mutedChats: { two: at },
    favChats: { two: at },
    priority: ['two'],
    snoozed: { two: { at, until: '2026-12-02T09:00:00.000Z' } },
    woke: { two: { at, why: 'time' } },
    waits: { two: { off: true } },
    waitsFrom: at,
    wakes: {
      two: { jobs: [{ key: 'cron:a', kind: 'cron', at: Date.parse(at), recurring: false, from: 1 }], told: at },
    },
    wakesFrom: at,
    keeps: {
      two: {
        on: true,
        at,
        by: 'words',
        repos: ['acme/widgets'],
        drafts: false,
        may: 'post',
        over: true,
        known: { 'acme/widgets': [] },
        rounds: [{ at, end: at, by: 'look', out: 'quiet' }],
        off: null,
      },
    },
    slack: {
      sent: { call: { at, link: null } },
      seen: { key: '1.2' },
      told: { key: at },
      away: { call: at },
      maybe: { call: at },
      lookedAt: at,
    },
    projects: { fees: { id: 'fees', name: 'Fees', cwds: ['/acme/fees'], createdAt: at } },
    titles: { one: 'Refunds' },
    chatLooks: { one: { color: '#aa3344' } },
    autoIcons: true,
    findIndex: false,
    pinned: ['/acme/widgets'],
    hidden: ['/acme/old'],
    envs: { one: 'production' },
    notifications: false,
    gather: true,
    trials: Object.fromEntries(state.TRIAL_KINDS.map(kind => [kind, true])),
    tracking: Object.fromEntries(state.TRACKING_KINDS.map(kind => [kind, true])),
    plan: false,
    vswebDay: '2026-12-30',
    usagePoll: 15,
    prTurns: { [url]: { key: 'review', at } },
    prLogs: { [url]: { ev: [{ id: 'push', k: 'push', w: 'ana', a: at }], r: [], v: 1 } },
    awake: true,
    selfUpdate: true,
    updated: { at, from: 'a', to: 'b', count: 1, parts: [] },
    updateHeld: { to: 'c', why: 'it did not start', at },
    appBuild: { pid: 1, at, done: at, ok: true },
    updateChannel: 'main',
    pluginAuto: true,
    pluginNews: { 'gh:acme/tools': { from: 'a', count: 1 } },
    worktrees: { '/acme/widgets-login': { repo: '/acme/widgets', branch: 'login', pr: null, head: 'a', at } },
    keyEnforced: true,
    jiraTokenSite: 'acme.example',
    chatSeen: { 'acme/widgets#1': 'message' },
    chatQuiet: ['acme/widgets'],
    links: [{ k: 'merge', from: 'one', to: 'two', at }],
    lunch: {
      day: '2026-12-01',
      menus: { tasca: {} },
      went: 1,
      snooze: 2,
      back: 3,
      alerted: 4,
      looked: ['a'],
      slacked: ['b'],
      readAt: 5,
    },
  };

  const { board, ...fresh } = through({});
  const { board: again, ...back } = through(kept);

  assert.equal(board, version, 'who kept it');
  assert.equal(again, version);

  assert.deepEqual(Object.keys(kept), Object.keys(fresh), 'a key of the file’s missing here: give it a value above');

  for (const key of Object.keys(kept)) {
    assert.notDeepEqual(fresh[key], kept[key], `${key}: a value a fresh board has shows nothing`);
    assert.deepEqual(back[key], kept[key], `${key}: saved, and not read back (loadState)`);
  }
});

test('a key a newer version keeps goes through a save as it was, one no version reads any more goes', async () => {
  const state = await import('../server/state.mjs');

  const through = kept => {
    writeFileSync(process.env.STATE_FILE, JSON.stringify(kept));
    state.loadState();
    state.saveState();
    return JSON.parse(readFileSync(process.env.STATE_FILE, 'utf8'));
  };

  const newer = { board: '99.0.0', shelves: { acme: ['one', null] }, shelfOn: false, pinned: ['/acme/widgets'] };
  const { shelves, shelfOn, pinned, ...rest } = through({ ...newer, pins: ['/acme/old'], peacockMoved: true });

  assert.deepEqual([shelves, shelfOn, pinned], [newer.shelves, false, ['/acme/widgets']]);
  assert.equal('pins' in rest || 'peacockMoved' in rest, false);
  assert.equal('shelves' in through({ pinned: [] }), false, 'the file’s, and not this process’s');
});

test('a PR’s ledger is written as it is, whatever of it changed since the last save', async () => {
  const state = await import('../server/state.mjs');
  const { logBoard, logEvents, noteRounds } = await import('../server/prs/ledger.mjs');
  const [url, other] = [1, 2].map(number => `https://github.com/acme/widgets/pull/${number}`);
  const day = Date.parse('2026-12-01T09:00:00Z');
  const event = { id: 'push:ana:2026-12-01T08:00:00Z', k: 'push', w: 'ana', a: '2026-12-01T08:00:00Z' };

  const saved = what => {
    state.saveState();
    assert.deepEqual(JSON.parse(readFileSync(process.env.STATE_FILE, 'utf8')).prLogs, state.prLogs, what);
  };

  writeFileSync(process.env.STATE_FILE, '{}');
  state.loadState();
  logEvents(url, [event]);
  logEvents(other, [event]);
  saved('two');
  logEvents(url, [{ ...event, n: 3 }]);
  saved('an event counted again, in place');
  noteRounds(url, { you: true, at: event.a, why: 'pushed' }, true, day);
  logBoard(url, 'let go', day);
  saved('a round, and one more event');
  state.prLogs[url].r[0].let = '2026-12-01T09:00:00Z';
  state.prLogs[url].seen = '2026-12-01';
  saved('what moves no count');
  delete state.prLogs[other];
  state.prLogs[other] = { ev: [], r: [], v: 1 };
  saved('gone, and begun again');
  state.prLogs[other] = { ev: [event] };
  saved('one with no count');
});

test('a save that failed is tried again by itself, and one fault is said once', async () => {
  const { startTestServer, waitFor } = await import('../lib/testserver.mjs');
  const srv = await startTestServer({ env: { SAVE_AGAIN_MS: '100' } });
  const kept = () => JSON.parse(readFileSync(srv.env.STATE_FILE, 'utf8')).pinned;

  const pin = pins =>
    srv.api('api/pins', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pins }),
    });

  try {
    await pin(['/acme/first']);
    chmodSync(srv.dir, 0o500);
    await pin(['/acme/second']);
    await pin(['/acme/second', '/acme/third']);
    assert.deepEqual(kept(), ['/acme/first']);
    chmodSync(srv.dir, 0o700);
    await waitFor(() => kept().length === 2, { what: 'the save made again' });
    assert.equal(srv.logText().match(/could not save state/g).length, 1);
    assert.match(srv.logText(), /the state is saved again/);
  } finally {
    chmodSync(srv.dir, 0o700);
    await srv.stop();
  }
});

// Imported (the tests), the module reads no state file and writes none, nor a config file (2026-10-14): six test files import it with no
// STATE_FILE of their own, and read this Mac's real files. A child with a home of its own, so the files it would have
// touched are the test's.
test('an import with no STATE_FILE reads no state file and writes none', { timeout: 30_000 }, async () => {
  const { execFileSync } = await import('node:child_process');

  const home = tmpDir('peix-home-');
  const file = join(home, 'Library', 'Application Support', 'peixAIrada', 'state.json');
  const kept = JSON.stringify({ done: { x: '2026-10-01T00:00:00.000Z' } });

  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, kept);
  const env = { ...process.env, HOME: home, CLAUDE_DIR: join(home, 'claude'), USAGE: 'off', NOTIFY: 'off' };

  for (const name of ['STATE_FILE', 'CONFIG_FILE', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME']) delete env[name];

  const out = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const m = await import(${JSON.stringify(new URL('../server.mjs', import.meta.url).href)}); console.log(JSON.stringify(m.doneMarks)); process.exit(0);`,
    ],
    { env, encoding: 'utf8' },
  );

  assert.equal(out.trim().split('\n').at(-1), '{}', 'nothing read');
  assert.equal(readFileSync(file, 'utf8'), kept, 'nothing written');
  assert.throws(() => statSync(join(home, '.config', 'peixairada', 'config.json')), /ENOENT/, 'no config file either');
});

test(
  "the state folder is this user's alone (2026-11-06): made 0700 at boot, the state file 0600, the drawers' folder refused when it is not a folder of this user's",
  { timeout: 60_000 },
  async () => {
    const { startTestServer } = await import('../lib/testserver.mjs');
    const dir = tmpDir('peix-');

    chmodSync(dir, 0o755);
    const notDir = join(tmpDir('peix-terms-'), 'a file');

    writeFileSync(notDir, '');
    const srv = await startTestServer({ dir, env: { TERMS_DIR: notDir } });

    try {
      assert.equal(statSync(dir).mode & 0o777, 0o700, 'the folder, closed');
      await srv.post('api/seen', {}).catch(() => {});

      await srv.api('api/pins', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pins: [] }),
      }); // a save

      assert.equal(statSync(join(dir, 'state.json')).mode & 0o777, 0o600, "the state file, written this user's alone");
      const response = await srv.post('api/terminals', { cwd: dir, shell: true });

      assert.equal(response.status, 500);
      assert.match(response.body.error, /is not a folder of this user's — not used/);
    } finally {
      await srv.stop();
    }
  },
);
