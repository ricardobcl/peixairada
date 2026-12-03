// The board's own database (2026-12-01): one SQLite file in `db/` beside the state file, `db/board.db` — with its -wal and
// -shm, a folder of their own —, through Node's built-in
// `node:sqlite` (compiled into node since 22.5, without a flag since 22.13 — no package, nothing an `npm ci
// --ignore-scripts` can leave unbuilt). What the board learns and keeps over time goes here; what it decides stays in
// state.json and the setup in config.json, small files a person can read and edit.
// Generic: a feature names its tables' steps and calls `migrate(name, steps)` from its own init, run from the boot —
// each feature's version kept in `migrations`, its steps applied once, in order, each in a transaction. Opened in
// main() (an import neither reads nor writes it), WAL, the file this user's alone. Without node:sqlite (a node before
// 22.13) the board runs on and says why: `dbWhyNot()`, and what keeps its data here keeps none.
// Beside the features' tables, the database's own two, made at open: `migrations`, and `kept` — a feature's last word
// on something, a value under a name (`keepValue`, 2026-12-01: the plan usage's last numbers, through a restart).
import { chmodSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { STATE_FILE } from './env.mjs';

const OWN_DIR = join(dirname(STATE_FILE), 'db'); // the board's own folder for it

export const DB_FILE = process.env.DB_FILE || join(OWN_DIR, 'board.db');

let handle = null;
let whyNot = 'not opened yet';
const statements = new Map();

/** The database's folder as `privateDir` holds the state folder (2026-12-02, the review): 0700, and one not this user's
 *  refused — its own copy, as key.mjs imports half the server. Made to 0700, or set so when it is the board's own; a
 *  folder DB_FILE names elsewhere is left as it is (2026-12-03): the file in it is 0600. */
function ownDir(dir) {
  const made = !existsSync(dir);

  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = statSync(dir);

  if (!st.isDirectory() || st.uid !== process.getuid()) {
    throw new Error(`${dir} is not a folder of this user's — not used`);
  }

  if (st.mode & 0o077 && (made || dir === OWN_DIR)) chmodSync(dir, 0o700);
}

/** Open the file (or `:memory:`), once. Returns whether there is a database. */
export async function openDb(file = DB_FILE) {
  if (handle) return true;
  let sqlite;

  try {
    sqlite = await import('node:sqlite');
  } catch (error) {
    whyNot = `node ${process.versions.node} has no node:sqlite (22.13 or later has it): ${error.message}`;
    console.error(`[peixairada] no database — ${whyNot}`);
    return false;
  }

  try {
    const fresh = file !== ':memory:' && !existsSync(file);

    if (file !== ':memory:') ownDir(dirname(file)); // its folder this user's alone, made or found (2026-12-02)
    handle = new sqlite.DatabaseSync(file);
    if (file !== ':memory:' && (fresh || statSync(file).mode & 0o077)) chmodSync(file, 0o600); // this user's alone, as the state folder is

    // secure_delete (2026-12-03): a deleted row's bytes zeroed in its page, not left in the file as free space
    handle.exec(
      'PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 2000; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;',
    );

    handle.exec('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY, version INTEGER NOT NULL)');
    handle.exec('CREATE TABLE IF NOT EXISTS kept (name TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL)');
    whyNot = '';
    return true;
  } catch (error) {
    handle = null;
    whyNot = `${file}: ${error.message}`;
    console.error(`[peixairada] no database — ${whyNot}`);
    return false;
  }
}

export const dbOpen = () => !!handle;
export const dbWhyNot = () => whyNot;

/** The handle; a caller checks dbOpen() first. */
export function db() {
  if (!handle) throw new Error(`no database: ${whyNot}`);
  return handle;
}

/** A prepared statement, made once per text. */
export function stmt(sql) {
  let made = statements.get(sql);

  if (!made) {
    made = db().prepare(sql);
    statements.set(sql, made);
  }

  return made;
}

/** `fn` in one transaction: all of it or none. */
export function tx(fn) {
  const conn = db();

  conn.exec('BEGIN IMMEDIATE');

  try {
    const out = fn(conn);

    conn.exec('COMMIT');
    return out;
  } catch (error) {
    conn.exec('ROLLBACK');
    throw error;
  }
}

/** A feature's tables: `steps[i]` takes it from version i to i + 1, SQL text or a function of the handle. Returns the
 *  version it is at, or 0 with no database. A step that throws rolls back with the version unchanged, and is logged. */
export function migrate(name, steps) {
  if (!handle) return 0;
  const row = stmt('SELECT version FROM migrations WHERE name = ?').get(name);
  let version = row ? row.version : 0;

  for (; version < steps.length; version++) {
    const step = steps[version];

    try {
      tx(conn => {
        if (typeof step === 'function') step(conn);
        else conn.exec(step);

        stmt(
          'INSERT INTO migrations (name, version) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET version = excluded.version',
        ).run(name, version + 1);
      });
    } catch (error) {
      console.error(`[peixairada] ${name}: migration ${version + 1} failed — ${error.message}`);
      break;
    }
  }

  return version;
}

/** A value kept under a name, as text (JSON for anything else), with when; a name's value replaced whole. */
export function keepValue(name, value, at = Date.now()) {
  if (!handle) return;

  stmt(
    'INSERT INTO kept (name, value, at) VALUES (?, ?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value, at = excluded.at',
  ).run(name, value, at);
}

/** `{ value, at }`, or null: nothing kept under the name, or no database. */
export const keptValue = name => (handle && stmt('SELECT value, at FROM kept WHERE name = ?').get(name)) || null;

export function dropValue(name) {
  if (handle) stmt('DELETE FROM kept WHERE name = ?').run(name);
}

/** What was deleted, gone from the disk too (2026-12-03): the WAL checkpointed and truncated — its frames held the rows
 *  before the delete —, and with `vacuum` the file rebuilt, its free pages gone. After a switch turned off and Forget…;
 *  never at the deletion's cost: a failure is logged. */
export function scrubDb({ vacuum = false } = {}) {
  if (!handle) return;

  try {
    if (vacuum) handle.exec('VACUUM');
    handle.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch (error) {
    console.error(`[peixairada] database not scrubbed — ${error.message}`);
  }
}

/** Closed (tests, a shutdown); a later openDb opens it again. */
export function closeDb() {
  statements.clear();
  handle?.close();
  handle = null;
  whyNot = 'closed';
}
