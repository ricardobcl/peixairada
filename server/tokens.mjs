// A chat's tokens (2026-11-29; in the board's database 2026-12-01): exact sums of what each reply's `usage` says —
// input, cache writes, cache reads, output —, one row per message id (Claude Code writes a line per content block, each
// with the same usage), a chat's helper agents (`<id>/subagents/`, a workflow's a folder further down) into it. No weights
// and nothing worked out.
// Kept, with how far each transcript has been read (`transcript_reads`, keyed by `fileKey`, never the path, 2026-12-03):
// a restart reads only what was written since — the tokens turned on read every transcript touched in TOKENS_FIRST_MS,
// once, oldest first. From then on, what the folder's watch says was appended, on the registry's poll. Kept while its switch is on (Settings › Usage, off by
// default): turned off, or Forget…, deletes it.
// Per chat and per project (2026-12-01): each chat's folder, project folder and name (the registry's folder while it
// runs, else the transcript's; `nameOf`, never its last prompt), kept in `chats` — names and projects a switch each —
// and brought up to date whenever the chat writes, so a chat counts for its project after it has left the board.
// Each reply's model too, by its own switch (2026-12-01): turned on, the transcripts are read again from their start to
// fill it in for the replies already kept — the same reach as the first read, nothing counted twice (one row an id).
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { dbOpen, dbWhyNot, keepValue, keptValue, migrate, stmt, tx } from './db.mjs';
import { PROJECTS_DIR } from './env.mjs';
import { homeOf, nameOf, projectDir } from './sessions.mjs';
import { broadcast } from './sse.mjs';
import { sessions, tracked } from './state.mjs';

const TOKENS_FIRST_MS = 31 * 86_400_000; // the first read's reach: a money cap's month
const CHUNK = 1 << 20;
// a turn's read (2026-12-03): a 221 MB transcript read whole held the loop 0.4 s, and every drawer with it; 8 MB is ~15 ms
const SLICE = 8 << 20;

export const TOKEN_STEPS = [
  `CREATE TABLE replies (
     id TEXT PRIMARY KEY,
     chat TEXT NOT NULL,
     at INTEGER NOT NULL,
     input INTEGER NOT NULL,
     cache_write INTEGER NOT NULL,
     cache_read INTEGER NOT NULL,
     output INTEGER NOT NULL,
     model TEXT
   );
   CREATE INDEX replies_at ON replies (at);
   CREATE INDEX replies_chat ON replies (chat, at);
   CREATE TABLE chats (id TEXT PRIMARY KEY, cwd TEXT, dir TEXT, title TEXT, seen_at INTEGER NOT NULL);
   CREATE TABLE transcript_reads (path TEXT PRIMARY KEY, offset INTEGER NOT NULL, size INTEGER NOT NULL);`,
  // a transcript's path is `<cwd-slug>/…`, its folder, which only the projects switch may keep (2026-12-03): the read
  // positions by `fileKey` instead. The paths kept go: each transcript is read again from its start, its replies kept
  // once all the same — one row a message id
  `DROP TABLE transcript_reads;
   CREATE TABLE transcript_reads (file TEXT PRIMARY KEY, offset INTEGER NOT NULL, size INTEGER NOT NULL);`,
];

/** A transcript's key among the read positions (2026-12-03): a hash of its path under a salt of this database's own, so
 *  the key names no folder and a guessed path cannot be checked against it. */
function fileKey(rel) {
  let salt = keptValue('tokens.salt')?.value;

  if (!salt) {
    salt = randomBytes(16).toString('base64url');
    keepValue('tokens.salt', salt);
  }

  return createHash('sha256').update(salt).update(String(rel)).digest('base64url');
}

/** Everything the tokens keep, deleted — each table by a statement of its own, SQL literal (scripts/check-sql.mjs). */
const dropTokens = () => {
  stmt('DELETE FROM replies').run();
  stmt('DELETE FROM chats').run();
  stmt('DELETE FROM transcript_reads').run();
};

const dirty = new Set();
let ready = false;
let scanning = false;
// each scan its number (2026-12-01, the review): a newer one — Forget…, the tokens turned on again, the models turned
// on — takes over, and the older stops at its next file; the poll leaves what was written meanwhile to the scan's end,
// which reads it
let scanGen = 0;

/** The tables, from the boot once the database is open. */
export const initTokenStore = () => migrate('tokens', TOKEN_STEPS);

/** The chat a transcript counts for: `<slug>/<id>.jsonl`, or one of its agents', `<slug>/<id>/subagents/*.jsonl` and a
 *  workflow's `<slug>/<id>/subagents/workflows/<run>/*.jsonl`. */
const chatOf = rel => {
  const parts = String(rel).split('/');

  if (!parts.at(-1).endsWith('.jsonl')) return null;
  if (parts.length === 2) return parts[1].slice(0, -6);
  const agent = parts.length === 4 || (parts.length === 6 && parts[3] === 'workflows');

  return agent && parts[2] === 'subagents' ? parts[1] : null;
};

const count = value => (Number.isFinite(value) && value > 0 ? value : 0);

function noteLine(chat, line) {
  if (!line.includes('"output_tokens"')) return;
  let row;

  try {
    row = JSON.parse(line);
  } catch {
    return;
  }

  const message = row?.message;
  const usage = message?.usage;

  if (row.type !== 'assistant' || !usage || message.model === '<synthetic>') return;
  const at = Date.parse(row.timestamp);
  const id = message.id || row.requestId || row.uuid;

  if (!Number.isFinite(at) || !id) return;

  // a reply kept already keeps its counts; its model is filled in if it had none (2026-12-01)
  stmt(
    'INSERT INTO replies (id, chat, at, model, input, cache_write, cache_read, output) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET model = excluded.model WHERE replies.model IS NULL AND excluded.model IS NOT NULL',
  ).run(
    String(id),
    chat,
    at,
    tracked('model') && typeof message.model === 'string' ? message.model : null,
    count(usage.input_tokens),
    count(usage.cache_creation_input_tokens),
    count(usage.cache_read_input_tokens),
    count(usage.output_tokens),
  );
}

/** A chat's folder, project folder and title as the board shows them now — kept for when it is gone. */
function noteChat(id) {
  const session = sessions.get(id);

  if (!session || !keepsChats()) return;
  // its folder as `summary()` has it — the registry's while it runs —; its name by `nameOf`, never the last prompt the
  // board falls back on (2026-12-01): the switch keeps a chat's name, not your words
  const shown = { cwd: homeOf(session), title: nameOf(session) };
  const project = tracked('projects'); // its folder and project, and its name, each by its own switch (2026-12-01)

  stmt(
    'INSERT INTO chats (id, cwd, dir, title, seen_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET cwd = excluded.cwd, dir = excluded.dir, title = excluded.title, seen_at = excluded.seen_at',
  ).run(
    id,
    (project && shown.cwd) || null,
    (project && projectDir(shown.cwd)) || null,
    (tracked('names') && shown.title) || null,
    Date.now(),
  );
}

/** Whether a chat's row is kept at all: its name or its project. */
const keepsChats = () => tracked('names') || tracked('projects');

/** What a transcript gained since its read position, complete lines only, a slice at most (SLICE; past it only to end a
 *  line longer than a slice, 2026-12-03), in one transaction with the new position; one that shrank is read from its
 *  start (its replies already kept stay once). Whether it is read as far as `size` — false: a slice more to read. */
function readSlice(rel, size = null) {
  const chat = chatOf(rel);

  if (!chat || !dbOpen()) return true;
  const path = join(PROJECTS_DIR, rel);

  if (size == null) {
    try {
      size = statSync(path).size;
    } catch {
      return true;
    }
  }

  const key = fileKey(rel);
  const known = stmt('SELECT offset FROM transcript_reads WHERE file = ?').get(key);
  const offset = known && known.offset <= size ? known.offset : 0;

  if (known && offset === size) return true;
  let fd;
  let whole = true;

  try {
    fd = openSync(path, 'r');

    tx(() => {
      const buf = Buffer.allocUnsafe(CHUNK);
      const stop = Math.min(size, offset + SLICE);
      let pos = offset;
      let carry = null;
      let took = false; // a line ended in this slice

      while (pos < size && (pos < stop || !took)) {
        const read = readSync(fd, buf, 0, Math.min(CHUNK, size - pos), pos);

        if (!read) break;
        pos += read;
        const chunk = carry ? Buffer.concat([carry, buf.subarray(0, read)]) : buf.subarray(0, read);
        const end = chunk.lastIndexOf(10);

        if (end < 0) {
          carry = Buffer.from(chunk);
          continue;
        }

        took = true;
        for (const line of chunk.subarray(0, end).toString('utf8').split('\n')) noteLine(chat, line);
        carry = end + 1 < chunk.length ? Buffer.from(chunk.subarray(end + 1)) : null;
      }

      stmt(
        'INSERT INTO transcript_reads (file, offset, size) VALUES (?, ?, ?) ON CONFLICT (file) DO UPDATE SET offset = excluded.offset, size = excluded.size',
      ).run(key, pos - (carry ? carry.length : 0), size);

      noteChat(chat);
      whole = pos >= size;
    });
  } catch (error) {
    console.error('[peixairada] tokens', rel, error.message);
  } finally {
    if (fd != null) closeSync(fd);
  }

  return whole;
}

/** The folder's watch: a transcript written to. */
export function tokensTouched(rel) {
  if (tracked('tokens') && chatOf(rel)) dirty.add(String(rel));
}

let tallying = false;

/** The registry's poll: what was appended since, a slice a turn (2026-12-03: a chat resumed from past the first read's
 *  reach is read from its start). One tally at a time; a scan that begins takes over, as it reads every file not read to
 *  its end. */
export function tallyTokens() {
  if (!tracked('tokens')) return dirty.clear();
  if (scanning || tallying || !dirty.size) return; // kept for the scan's end, or the next poll
  const files = [...dirty];
  const gen = scanGen;

  dirty.clear();
  tallying = true;

  const step = () => {
    if (gen !== scanGen || !tracked('tokens') || !files.length) {
      tallying = false;
      return;
    }

    if (readSlice(files[0])) files.shift();
    setImmediate(step);
  };

  step();
}

/** Once, after the boot: every transcript the database has not read to its end — a known one from its position, a new
 *  one touched within TOKENS_FIRST_MS from its start —, a slice a turn (2026-12-03), the oldest born first. `refill`: the counts are
 *  whole already (a read from the start for the models), so they stay as ready as they were. A copy of a chat
 *  (`/branch`, `/fork`) holds the replies it was copied with, under their ids: read after the chat, they stay the
 *  chat's, as the board takes the oldest file for the chat (`tieCopies`) — readdir's order would give some to the copy
 *  (2026-12-01, the review). */
export function scanTokens(refill = false) {
  if (!dbOpen() || !tracked('tokens')) return;
  const gen = ++scanGen;

  scanning = true;
  if (!refill) ready = false;
  const todo = [];
  let swept = false;
  const since = Date.now() - TOKENS_FIRST_MS;

  const list = dir => {
    try {
      return readdirSync(dir, { withFileTypes: true });
    } catch {
      return [];
    }
  };

  const consider = rel => {
    try {
      const st = statSync(join(PROJECTS_DIR, rel));
      const known = stmt('SELECT offset FROM transcript_reads WHERE file = ?').get(fileKey(rel));

      if (known ? known.offset !== st.size : st.mtimeMs >= since) {
        todo.push({ rel, size: st.size, born: st.birthtimeMs });
      }
    } catch {
      // gone meanwhile
    }
  };

  const agentsIn = folder => {
    for (const agent of list(join(PROJECTS_DIR, folder))) {
      if (agent.isFile() && agent.name.endsWith('.jsonl')) consider(`${folder}/${agent.name}`);
    }
  };

  for (const slug of list(PROJECTS_DIR)) {
    if (!slug.isDirectory()) continue;

    for (const entry of list(join(PROJECTS_DIR, slug.name))) {
      if (entry.isFile() && entry.name.endsWith('.jsonl')) consider(`${slug.name}/${entry.name}`);
      else if (entry.isDirectory()) {
        const agents = `${slug.name}/${entry.name}/subagents`;

        agentsIn(agents);
        for (const run of list(join(PROJECTS_DIR, agents, 'workflows'))) agentsIn(`${agents}/workflows/${run.name}`);
      }
    }
  }

  todo.sort((one, two) => one.born - two.born || (one.rel < two.rel ? -1 : 1));

  const next = () => {
    if (gen !== scanGen) return; // a newer scan took over

    if (!tracked('tokens')) {
      scanning = false;
      return;
    } // turned off halfway

    const item = todo[0];

    if (!item) {
      // what was written while it read, after it, a slice a turn as the rest — once: what comes later is the poll's
      if (!swept && dirty.size) {
        swept = true;
        for (const rel of dirty) todo.push({ rel, size: null });
        dirty.clear();
        setImmediate(next);
        return;
      }

      noteAllChats();
      scanning = false;
      ready = true;
      broadcast('tokens', { ready: true }); // the pages ask for the counts now, not at their next interval
      return;
    }

    if (readSlice(item.rel, item.size)) todo.shift();
    setImmediate(next);
  };

  setImmediate(next); // not inside the request that turned it on (2026-12-02, the review)
}

/** Every chat with replies, as the board shows it now: a title or a folder that changed while nothing was written. Not
 *  kept, it is logged: each is noted again with its next reply. */
function noteAllChats() {
  if (!keepsChats()) return;

  try {
    tx(() => {
      for (const { chat } of stmt('SELECT DISTINCT chat FROM replies').all()) noteChat(chat);
    });
  } catch (error) {
    console.error(`[peixairada] chats not noted — ${error.message}`);
  }
}

/** Settings › Usage changed (2026-12-01): tokens turned on read what was written meanwhile — the transcripts keep it,
 *  each file's position too —, chats turned on are filled in for every chat; turned off, nothing more is read. */
export function trackingChanged(before) {
  if (!dbOpen()) return;

  // a switch turned off deletes what it kept (2026-12-01; kept till Forget… before): the tokens every reply, chat and
  // read position; a chat's name or its project its own column, the row gone with both; a reply's model its column.
  // Those three are tracked only with the tokens (`tracked`), so they stop with them too.
  const was = kind => before[kind] === true && (kind === 'tokens' || before.tokens === true);
  const stopped = kind => was(kind) && !tracked(kind);
  const started = kind => !was(kind) && tracked(kind);

  if (['tokens', 'names', 'projects', 'model'].some(stopped)) {
    tx(() => {
      if (stopped('tokens')) {
        dropTokens(); // the details with it
        return;
      }

      if (stopped('model')) stmt('UPDATE replies SET model = NULL WHERE model IS NOT NULL').run();
      if (!stopped('names') && !stopped('projects')) return;
      if (!keepsChats()) stmt('DELETE FROM chats').run();
      else if (stopped('names')) stmt('UPDATE chats SET title = NULL WHERE title IS NOT NULL').run();
      else stmt('UPDATE chats SET cwd = NULL, dir = NULL WHERE cwd IS NOT NULL OR dir IS NOT NULL').run();
    });
  }

  if (!tracked('tokens')) {
    scanGen++; // a scan running stops
    scanning = false;
    ready = false;
    dirty.clear();
    return;
  }

  if (!before.tokens) scanTokens();
  else if (started('model')) {
    // the replies kept already get theirs: every transcript read again from its start (2026-12-01)
    stmt('DELETE FROM transcript_reads').run();
    scanTokens(true); // a scan under way stops: it had passed some files
  } else if (!scanning && ['names', 'projects'].some(started)) noteAllChats();
}

/** At the boot (2026-12-03): what each switch off would delete, deleted — kept by a board stopped before its delete, or
 *  a state file set by hand. */
export function dropUntracked() {
  if (!dbOpen()) return;

  tx(() => {
    if (!tracked('tokens')) {
      dropTokens();
      return;
    }

    if (!tracked('model')) stmt('UPDATE replies SET model = NULL WHERE model IS NOT NULL').run();

    if (!keepsChats()) stmt('DELETE FROM chats').run();
    else if (!tracked('names')) stmt('UPDATE chats SET title = NULL WHERE title IS NOT NULL').run();
    else if (!tracked('projects')) {
      stmt('UPDATE chats SET cwd = NULL, dir = NULL WHERE cwd IS NOT NULL OR dir IS NOT NULL').run();
    }
  });
}

/** What is kept of the tokens, forgotten: every reply, chat and read position. Tracked still, the transcripts of the
 *  last TOKENS_FIRST_MS are read again from their start. */
export function forgetTokens() {
  if (!dbOpen()) return;

  tx(dropTokens);

  ready = false;
  scanTokens();
}

/** How much is kept: the replies and how many have their model, the chats and how many have a name and a project —
 *  what a switch turned off would delete, said before it is (2026-12-01). */
export const tokensKept = () =>
  dbOpen()
    ? {
        replies: stmt('SELECT COUNT(*) AS n FROM replies').get().n,
        models: stmt('SELECT COUNT(*) AS n FROM replies WHERE model IS NOT NULL').get().n,
        chats: stmt('SELECT COUNT(*) AS n FROM chats').get().n,
        names: stmt('SELECT COUNT(*) AS n FROM chats WHERE title IS NOT NULL').get().n,
        projects: stmt('SELECT COUNT(*) AS n FROM chats WHERE cwd IS NOT NULL OR dir IS NOT NULL').get().n,
      }
    : { replies: 0, models: 0, chats: 0, names: 0, projects: 0 };

const NOT_TRACKED = 'not tracked: Settings › Usage';

const countsOf = row => [row.input, row.write, row.read, row.output];

/** Each chat's four counts from `since` on, and whether the first read is done (till then, the counts are partial);
 *  `total` (2026-12-08), each chat on the board's in all, for its card. */
export function tokensSince(since) {
  const out = { ready, since: new Date(since).toISOString(), chats: {}, total: {} };

  if (!dbOpen()) return { ...out, ready: false, off: dbWhyNot() };
  if (!tracked('tokens')) return { ...out, ready: false, off: NOT_TRACKED };

  for (const row of stmt(
    'SELECT chat, SUM(input) AS input, SUM(cache_write) AS write, SUM(cache_read) AS read, SUM(output) AS output FROM replies WHERE at >= ? GROUP BY chat',
  ).all(since)) {
    out.chats[row.chat] = countsOf(row);
  }

  // the board's chats alone: the replies of those gone from it are kept for good, and this is asked every minute
  for (const row of stmt(
    'SELECT chat, SUM(input) AS input, SUM(cache_write) AS write, SUM(cache_read) AS read, SUM(output) AS output FROM replies WHERE chat IN (SELECT value FROM json_each(?)) GROUP BY chat',
  ).all(JSON.stringify([...sessions.keys()]))) {
    out.total[row.chat] = countsOf(row);
  }

  out.about = aboutChats(Object.keys(out.chats));
  return out;
}

/** What the board knew of each chat: `{id: {cwd, dir, title}}` — its project when it is no longer on the board. */
function aboutChats(ids) {
  const about = {};

  // one query, the ids a bound JSON array (2026-12-01, the review: a query a chat before)
  for (const row of stmt('SELECT id, cwd, dir, title FROM chats WHERE id IN (SELECT value FROM json_each(?))').all(
    JSON.stringify(ids),
  )) {
    about[row.id] = { cwd: row.cwd, dir: row.dir, title: row.title };
  }

  return about;
}

/** Each chat's four counts a day from `since` on, the days in the asker's zone (`tz`, minutes east of UTC). */
export function tokensByDay(since, tz = 0) {
  if (!dbOpen()) return { ready: false, off: dbWhyNot(), days: [], about: {} };
  if (!tracked('tokens')) return { ready: false, off: NOT_TRACKED, days: [], about: {} };
  const shift = Math.max(-840, Math.min(840, Math.round(tz))) * 60_000;

  const days = stmt(
    "SELECT strftime('%Y-%m-%d', (at + ?) / 1000, 'unixepoch') AS day, chat, SUM(input) AS input, SUM(cache_write) AS write, SUM(cache_read) AS read, SUM(output) AS output FROM replies WHERE at >= ? GROUP BY day, chat ORDER BY day, chat",
  )
    .all(shift, since)
    .map(row => ({ day: row.day, chat: row.chat, counts: countsOf(row) }));

  return {
    ready,
    since: new Date(since).toISOString(),
    tz: shift / 60_000,
    days,
    about: aboutChats([...new Set(days.map(row => row.chat))]),
  };
}
