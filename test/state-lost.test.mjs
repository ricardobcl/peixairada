// A state file that did not read as the server began (2026-12-31): one that does not parse is set aside and said on every
// page, one that could not be read is left as it is, and what only a switch of yours lets go is kept meanwhile. The loops'
// file goes by the same rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sleep, startTestServer, waitFor } from '../lib/testserver.mjs';

const TRACKING = Object.fromEntries(
  ['usage', 'tokens', 'names', 'projects', 'model', 'uses'].map(kind => [kind, true]),
);

/** A board that keeps its usage, with a week of it in its database and a pin; `lose` changes its files while it is down. */
async function board() {
  const srv = await startTestServer();
  const file = srv.env.STATE_FILE;
  const database = join(srv.dir, 'db', 'board.db');

  const put = (path, body) =>
    srv.api(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  await put('api/tracking', TRACKING);
  await put('api/pins', { pins: ['/acme/widgets'] });

  return {
    srv,
    file,
    put,
    read: () => JSON.parse(readFileSync(file, 'utf8')),
    pins: async () => (await srv.api('api/sessions')).body.pins,
    bad: () => readdirSync(srv.dir).filter(name => name.startsWith('state.json.bad-')),
    lose: how =>
      srv.restart(() => {
        const conn = new DatabaseSync(database);

        conn.exec(`INSERT INTO uses VALUES ('2026-12-30', 'open:pr', 'bar', 41, 0)`);

        conn
          .prepare('INSERT INTO usage_samples (window, resets_at, at, percent, joined) VALUES (?, ?, ?, ?, 0)')
          .run('session', Date.now() + 3600e3, Date.now(), 10);

        conn.close();
        how(file);
      }),
    /** The rows its database holds of what is tracked. */
    kept: () => {
      const conn = new DatabaseSync(database, { readOnly: true });

      const counts = ['usage_samples', 'uses'].map(table => conn.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n);

      conn.close();
      return counts;
    },
    /** What a page just opened is told of the state file. */
    lost: async () => {
      const end = new AbortController();
      const stream = await fetch(`${srv.url}events?key=${srv.key}`, { signal: end.signal });
      let text = '';

      for await (const chunk of stream.body) {
        text += Buffer.from(chunk).toString();
        if (text.includes('\n\n')) break;
      }

      end.abort();
      return JSON.parse(text.match(/^data: (.*)$/m)[1]).lost;
    },
  };
}

for (const [what, text] of [
  ['cut short', '{"done": {"x": "2026-10-0'],
  ['empty', ''],
  ['a list', '[]'],
]) {
  test(`a state file ${what}: kept beside itself and said, its usage history let go only at your word`, async () => {
    const { srv, bad, kept, lose, lost, put, read, pins } = await board();

    try {
      await lose(file => writeFileSync(file, text));
      assert.equal(bad().length, 1);
      assert.equal(readFileSync(join(srv.dir, bad()[0]), 'utf8'), text, 'as it was');
      assert.deepEqual(await pins(), []);
      assert.deepEqual(kept(), [1, 1], 'the usage, whose switches are not yours to go by');
      const said = await lost();

      assert.equal(said.file, join(srv.dir, bad()[0]));
      assert.ok(Date.parse(said.at) > Date.now() - 60_000);
      await put('api/pins', { pins: ['/acme/new'] });
      await srv.restart();
      assert.deepEqual([await pins(), await lost(), kept()], [['/acme/new'], said, [1, 1]], 'and after another start');

      assert.equal((await srv.api('api/lost-state', { method: 'DELETE' })).status, 200);
      assert.equal(await lost(), null);
      assert.equal('lost' in read(), false);
      assert.equal(bad().length, 1, 'the file stays');
      await srv.restart();
      assert.deepEqual([await lost(), kept()], [null, [0, 0]], 'the switches are yours again');
    } finally {
      await srv.stop();
    }
  });
}

test('the word of a kept file goes with the file', async () => {
  const { srv, bad, lose, lost } = await board();

  try {
    await lose(file => writeFileSync(file, '{'));
    assert.ok(await lost());
    await srv.restart(() => rmSync(join(srv.dir, bad()[0])));
    assert.equal(await lost(), null);
  } finally {
    await srv.stop();
  }
});

test('a state file that can’t be read is left as it is, and is the board’s again once it can be', async () => {
  const { srv, bad, file, kept, lose, lost, pins, put } = await board();
  const was = readFileSync(file, 'utf8');

  try {
    await lose(() => chmodSync(file, 0o000));
    assert.deepEqual(await lost(), { file, unread: true });
    assert.equal((await put('api/pins', { pins: ['/acme/other'] })).status, 200);
    assert.equal((await srv.api('api/lost-state', { method: 'DELETE' })).status, 409);
    assert.deepEqual([bad(), kept()], [[], [1, 1]]);
    assert.equal(srv.logText().match(/could not be read/g).length, 1, 'said once');
    chmodSync(file, 0o600);
    assert.equal(readFileSync(file, 'utf8'), was);
    await srv.restart();
    assert.deepEqual([await pins(), await lost()], [['/acme/widgets'], null]);

    // a fault that passes while the board starts
    const again = srv.restart(() => chmodSync(file, 0o000));

    await waitFor(() => srv.logText().match(/could not be read/g).length === 2, { every: 20, what: 'the first try' });
    chmodSync(file, 0o600);
    await again;
    await waitFor(async () => (await pins()).length, { what: 'the pins' });
    assert.equal(await lost(), null);
  } finally {
    await srv.stop();
  }
});

test('a state file that makes no sense and can’t be set aside is not written over', async ctx => {
  if (process.platform !== 'darwin') return ctx.skip('a Mac’s chflags');

  const { srv, bad, file, kept, lose, lost, put } = await board();

  try {
    await lose(() => {
      writeFileSync(file, '{"done": {');
      execFileSync('/usr/bin/chflags', ['uchg', file]);
    });

    assert.deepEqual(await lost(), { file, unread: true });
    execFileSync('/usr/bin/chflags', ['nouchg', file]);
    await put('api/pins', { pins: ['/acme/other'] });
    assert.deepEqual([readFileSync(file, 'utf8'), bad(), kept()], ['{"done": {', [], [1, 1]]);
  } finally {
    execFileSync('/usr/bin/chflags', ['nouchg', file]);
    await srv.stop();
  }
});

test('with no state file the board starts as a new one, with nothing to say', async () => {
  const { srv, bad, lose, lost, pins } = await board();

  try {
    await lose(file => rmSync(file));
    assert.deepEqual([await pins(), await lost(), bad()], [[], null, []]);
  } finally {
    await srv.stop();
  }
});

test('a loops file that does not read is kept, though the loops’ clock saves at its first look', async () => {
  const srv = await startTestServer({ env: { LOOPS_TICK_MS: '100' } });
  const file = join(srv.dir, 'loops.json');
  const never = { habits: { never: [{ kind: 'rebase', at: '2026-12-30T10:00:00.000Z' }] } };
  const read = () => JSON.parse(readFileSync(file, 'utf8'));
  const bad = () => readdirSync(srv.dir).filter(name => name.startsWith('loops.json.bad-'));
  const looked = { what: 'the clock’s first save' };

  try {
    await srv.restart(() => writeFileSync(file, JSON.stringify(never)));
    await waitFor(() => read().marks, looked);
    assert.deepEqual(read().habits.never, never.habits.never, 'one that reads goes on');
    const whole = readFileSync(file, 'utf8');

    await srv.restart(() => chmodSync(file, 0o000));
    await waitFor(() => /loops\.json not read .* left as it is/.test(srv.logText()), { what: 'said' });
    await sleep(700); // a look, and its save
    chmodSync(file, 0o600);
    assert.equal(readFileSync(file, 'utf8'), whole);
    assert.deepEqual(bad(), []);

    await srv.restart(() => writeFileSync(file, whole.slice(0, 40)));
    await waitFor(() => existsSync(file) && read().marks, looked);
    assert.equal(bad().length, 1);
    assert.equal(readFileSync(join(srv.dir, bad()[0]), 'utf8'), whole.slice(0, 40));
  } finally {
    await srv.stop();
  }
});
