// The board's database (2026-12-01): one SQLite file through node:sqlite. A feature's steps run once each, in order, its
// version kept by name; a step that throws leaves the version and the tables as they were; a transaction is all or
// nothing; the file is this user's alone; closed and opened again, everything is where it was.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { closeDb, db, migrate, openDb, stmt, tx } from '../server.mjs';
import { tmpDir } from '../lib/testserver.mjs';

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
