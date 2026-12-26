// The board's database (2026-12-01): one SQLite file through node:sqlite. A feature's steps run once each, in order, its
// version kept by name; a step that throws leaves the version and the tables as they were; a transaction is all or
// nothing; the file is this user's alone; closed and opened again, everything is where it was.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, closeSync, mkdirSync, openSync, readdirSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { closeDb, db, migrate, openDb, stmt, tx } from '../server.mjs';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';

test('steps once each, by name; a failing step changes nothing; a transaction is all or nothing; kept across a reopen', async () => {
  const file = join(tmpDir('peix-db-'), 'board.db');

  closeDb();
  assert.equal(await openDb(file), true);
  assert.equal(statSync(file).mode & 0o777, 0o600, "this user's alone");

  const steps = [
    'CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT NOT NULL)',
    "INSERT INTO notes (text) VALUES ('first')",
  ];

  assert.equal(migrate('notes', steps), 2);
  assert.equal(migrate('notes', steps), 2, 'again: nothing to do');
  assert.equal(stmt('SELECT COUNT(*) AS n FROM notes').get().n, 1, 'the second step ran once');

  // a third step that fails halfway: rolled back, the version still 2
  const failing = [...steps, conn => (conn.exec("INSERT INTO notes (text) VALUES ('half')"), conn.exec('NOT SQL'))];

  assert.equal(migrate('notes', failing), 2);
  assert.equal(stmt('SELECT COUNT(*) AS n FROM notes').get().n, 1, 'the half step left nothing');

  // another feature, its own version
  assert.equal(migrate('other', ['CREATE TABLE other (x INTEGER)']), 1);

  assert.throws(() =>
    tx(() => {
      stmt("INSERT INTO notes (text) VALUES ('lost')").run();
      throw new Error('no');
    }),
  );

  assert.equal(stmt('SELECT COUNT(*) AS n FROM notes').get().n, 1, 'a transaction that throws leaves nothing');
  tx(() => stmt("INSERT INTO notes (text) VALUES ('kept')").run());

  closeDb();
  assert.throws(() => db(), /no database/);
  assert.equal(await openDb(file), true);

  assert.deepEqual(
    stmt('SELECT text FROM notes ORDER BY id')
      .all()
      .map(row => row.text),
    ['first', 'kept'],
  );

  assert.deepEqual(
    stmt('SELECT name, version FROM migrations ORDER BY name')
      .all()
      .map(row => [row.name, row.version]),
    [
      ['notes', 2],
      ['other', 1],
    ],
  );

  closeDb();
});

test("a folder the board did not make keeps its mode (2026-12-03); one it makes is this user's alone", async () => {
  const theirs = join(tmpDir('peix-db-'), 'shared');

  mkdirSync(theirs);
  chmodSync(theirs, 0o755);
  closeDb();
  assert.equal(await openDb(join(theirs, 'board.db')), true);
  assert.equal(statSync(theirs).mode & 0o777, 0o755, 'left as it was');
  assert.equal(statSync(join(theirs, 'board.db')).mode & 0o777, 0o600, 'the file its own');
  closeDb();

  const made = join(tmpDir('peix-db-'), 'new', 'db');

  assert.equal(await openDb(join(made, 'board.db')), true);
  assert.equal(statSync(made).mode & 0o777, 0o700, 'made 0700');
  closeDb();
});

test('a database it cannot use stops no boot: a damaged one is kept beside the new, a locked one is left alone', async () => {
  const dir = tmpDir('peix-');
  const folder = join(dir, 'db');
  const file = join(folder, 'board.db');
  const away = 'https://github.com/acme/widgets/pull/1';
  const boot = () => startTestServer({ dir, keep: true });
  const aside = () => readdirSync(folder).filter(name => /^board\.db\.bad-\d+$/.test(name));

  const awayIn = name => {
    const conn = new DatabaseSync(join(folder, name), { readOnly: true });
    const urls = conn.prepare('SELECT url FROM desk_away').all();

    conn.close();
    return urls.map(row => row.url);
  };

  await (await boot()).stop();
  const conn = new DatabaseSync(file);

  conn.prepare('INSERT INTO desk_away (url, mark, at) VALUES (?, ?, ?)').run(away, '', Date.now());
  conn.exec("INSERT INTO usage_samples (window, resets_at, at, percent, joined) VALUES ('w', 1, 1, 1, 0)");
  conn.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  conn.exec('BEGIN IMMEDIATE'); // held through the boot: what it would delete waits for the next
  let srv = await boot();

  assert.match(srv.logText(), /forgetUsage — database is locked/);
  assert.equal((await srv.api('api/tracking')).body.off, undefined, 'the database there all the same');
  conn.exec('ROLLBACK');
  await srv.stop();
  assert.deepEqual([aside(), awayIn('board.db')], [[], [away]], 'a lock is no damage');

  // one page of it written over: a table's the boot deletes from
  const root = Number(conn.prepare("SELECT rootpage FROM sqlite_master WHERE name = 'usage_samples'").get().rootpage);
  const size = Number(conn.prepare('PRAGMA page_size').get().page_size);

  conn.close();
  const fd = openSync(file, 'r+');

  writeSync(fd, Buffer.alloc(size, 0x5a), 0, size, (root - 1) * size);
  closeSync(fd);
  srv = await boot();
  assert.equal((await srv.api('api/tracking')).body.off, undefined, 'a new one opened');
  await srv.stop();
  const [bad, ...more] = aside();

  assert.deepEqual([more, awayIn(bad), awayIn('board.db')], [[], [away], []], 'what was in it is still there to read');
  assert.match(srv.logText(), new RegExp(`the database is damaged \\(.+\\) — kept as .+${bad}`));

  writeFileSync(file, 'no database at all, '.repeat(400));
  srv = await boot();
  assert.equal((await srv.api('api/tracking')).body.off, undefined);
  await srv.stop();
  assert.equal(aside().length, 2, 'nor is one that is no database lost');
});
