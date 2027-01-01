// The words of every chat, indexed (2026-12-21): the thread that reads the transcripts, writes `db/find.db` and answers
// ⇧⌘F, so neither the first read — gigabytes, once — nor a search holds the server. A file of its own beside board.db,
// since switching the index off deletes it. It holds what you and Claude said, a row a message, with how far each
// transcript has been read; a tool's calls and results are not in it. What it is told, it is told by index.mjs.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { closeDb, dbWhyNot, migrate, openDb, stmt, tx } from '../db.mjs';
import {
  argsIn,
  cleanPrompt,
  drawnText,
  foldText,
  fromAgents,
  SKILL_BASE_RE,
  SYNTHETIC_RE,
  takenIn,
  textOf,
  untagged,
  withoutRows,
} from '../transcript/text.mjs';

const SLICE = 8 << 20; // read at a time, a search answered between
const FOUND_MAX = 3000; // the most matches a search looks at, the newest
const EACH_MAX = 30; // …and sends of one chat
const BEFORE = 60; // characters of a message before its match, and in all
const AROUND = 260;
const YOU = 1;
const CLAUDE = 2;

const AGAIN = `DELETE FROM chats; DELETE FROM said; DELETE FROM texts; INSERT INTO words (words) VALUES ('delete-all');`;

const STEPS = [
  `CREATE TABLE chats (chat INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, offset INTEGER NOT NULL, ino INTEGER NOT NULL);
   CREATE TABLE said (said INTEGER PRIMARY KEY, chat INTEGER NOT NULL, at INTEGER NOT NULL, who INTEGER NOT NULL);
   CREATE INDEX said_chat ON said (chat);
   CREATE TABLE texts (said INTEGER PRIMARY KEY, text TEXT NOT NULL);
   CREATE VIRTUAL TABLE words USING fts5(text, content='', contentless_delete=1, tokenize='trigram case_sensitive 1');`,
  // every transcript read again (2026-12-26): what you said while Claude worked, and after a skill's name, was left out
  AGAIN,
  // what an agent said to its chat was yours (2026-12-31)
  `UPDATE said SET who = 2 WHERE who = 1 AND said IN (
     SELECT said FROM texts WHERE text LIKE 'Another Claude session sent a message:%<%-message %');`,
  // …and again (2026-12-31): code had lost its marks, and what you pasted stood in its tags
  AGAIN,
];

// `all`, never `run`: a delete from `words` leaves SQLite a last row id past 2^53, which `run` hands back from any
// statement but an insert, and Node 26 throws on it
const dropRows = chat => {
  stmt('DELETE FROM words WHERE rowid IN (SELECT said FROM said WHERE chat = ?)').all(chat);
  stmt('DELETE FROM texts WHERE said IN (SELECT said FROM said WHERE chat = ?)').all(chat);
  stmt('DELETE FROM said WHERE chat = ?').all(chat);
};

function dropChat(id) {
  const row = stmt('SELECT chat FROM chats WHERE id = ?').get(id);

  if (!row) return;

  tx(() => {
    dropRows(row.chat);
    stmt('DELETE FROM chats WHERE chat = ?').all(row.chat);
  });
}

/** What a line of a transcript says, `{at, who, text}`, or null: a tool's, a side chain's, Claude Code's own. `asked`
 *  holds what you typed after a `/name` till its skill comes in, the line the transcript draws it on. */
function saidIn(raw, asked) {
  if (!/"type":"(user|assistant|queued_command)"/.test(raw)) return null;
  let line;

  try {
    line = JSON.parse(raw);
  } catch {
    return null;
  }

  line = takenIn(line) || line;
  if (line.isSidechain || line.isCompactSummary) return null;
  const at = Date.parse(line.timestamp);
  const content = line.message?.content;

  if (!Number.isFinite(at)) return null;

  if (line.isMeta) {
    const { words } = asked;

    if (!words || line.sourceToolUseID || !SKILL_BASE_RE.test(textOf(content).trimStart())) return null;
    asked.words = '';
    return { at, who: YOU, text: words };
  }

  if (line.type === 'assistant') {
    const text = drawnText(textOf(content)).trim();

    return text ? { at, who: CLAUDE, text } : null;
  }

  if (line.type !== 'user') return null;
  if (Array.isArray(content) && content.some(block => block?.type === 'tool_result')) return null;
  const text = withoutRows(cleanPrompt(textOf(content))).trim();

  if (text.includes('<command-name>')) asked.words = argsIn(text);
  const agents = fromAgents(text);

  if (agents) return { at, who: CLAUDE, text: drawnText(agents.map(one => one.text).join('\n\n')) };

  return !text || SYNTHETIC_RE.test(text) || text.startsWith('[Request interrupted')
    ? null
    : { at, who: YOU, text: drawnText(untagged(text)) };
}

/** @type {Map<string, { file: string }>} */
const queue = new Map(); // chat id → its file, to be read on: an ask of its own each time, so one made while it is read is kept
let reading = false;

/** One transcript read on from where it was left, a slice at a time. */
async function readChat(id, file) {
  let fd;

  try {
    fd = openSync(file, 'r');
  } catch {
    return; // gone since: its rows go with the next `keep`
  }

  try {
    const stat = fstatSync(fd, { bigint: true });
    const size = Number(stat.size);
    const ino = Number(stat.ino % 2n ** 52n); // whole, a Linux's may be past what SQLite gives back as a number
    let row = stmt('SELECT chat, offset, ino FROM chats WHERE id = ?').get(id);

    if (row && (row.ino !== ino || row.offset > size)) {
      dropChat(id); // another file under its name, or one cut short: read anew
      row = undefined;
    }

    if (!row) {
      stmt('INSERT INTO chats (id, offset, ino) VALUES (?, 0, ?)').run(id, ino);
      row = stmt('SELECT chat, offset, ino FROM chats WHERE id = ?').get(id);
    }

    const asked = { words: '' };
    let buffer = Buffer.allocUnsafe(Math.max(1, Math.min(SLICE, size - row.offset)));

    for (let from = row.offset; from < size;) {
      const got = readSync(fd, buffer, 0, Math.min(buffer.length, size - from), from);
      const end = buffer.subarray(0, got).lastIndexOf(10); // whole lines alone: the last may still be being written

      if (end < 0) {
        if (!got || from + got >= size) break;
        buffer = Buffer.allocUnsafe(buffer.length * 2); // a line longer than a slice
        continue;
      }

      from += end + 1;

      tx(() => {
        for (const raw of buffer.toString('utf8', 0, end).split('\n')) {
          const said = saidIn(raw, asked);

          if (!said) continue;

          const { lastInsertRowid } = stmt('INSERT INTO said (chat, at, who) VALUES (?, ?, ?)').run(
            row.chat,
            said.at,
            said.who,
          );

          // the words folded as the page folds what it compares, so the two find the same (foldText)
          stmt('INSERT INTO texts (said, text) VALUES (?, ?)').run(lastInsertRowid, said.text);
          stmt('INSERT INTO words (rowid, text) VALUES (?, ?)').run(lastInsertRowid, foldText(said.text));
        }

        stmt('UPDATE chats SET offset = ? WHERE chat = ?').all(from, row.chat);
      });

      await new Promise(resolve => setImmediate(resolve));
      if (!stmt('SELECT chat FROM chats WHERE chat = ?').get(row.chat)) return; // let go meanwhile
    }
  } finally {
    closeSync(fd);
  }
}

async function readOn() {
  if (reading) return;
  reading = true;
  const from = queue.size;

  for (const [id, ask] of queue) {
    try {
      await readChat(id, ask.file);
    } catch (error) {
      parentPort.postMessage({ said: `${id}: ${error.message}` });
    }

    if (queue.get(id) === ask) queue.delete(id);
    if (from > 1) parentPort.postMessage({ left: queue.size });
    await new Promise(resolve => setImmediate(resolve));
  }

  reading = false;
  if (queue.size) return readOn();
  parentPort.postMessage({ left: 0 });
}

/** The words of a message about its first match: `{before, hit, after}`, each a slice of it as it was written. */
function around(text, word) {
  const at = Math.max(0, foldText(text).indexOf(word));
  let from = Math.max(0, at - BEFORE);

  if (from) from = text.indexOf(' ', from) + 1 || from; // from a word's start
  if (from > at) from = at;
  const end = at + word.length;

  return {
    before: (from ? '…' : '') + text.slice(from, at),
    hit: text.slice(at, end),
    after: text.slice(end, from + AROUND) + (from + AROUND < text.length ? '…' : ''),
  };
}

/** The chats a word is said in, the one said in last first, each with its newest matches. */
function search({ q, who, since, ids, count }) {
  const word = foldText(String(q || '').trim());

  if (word.length < 3) return { chats: [], total: 0, short: true };
  const match = `"${word.replaceAll('"', '""')}"`;

  const rows = stmt(
    `SELECT said.said, chats.id, said.at, said.who FROM words
       JOIN said ON said.said = words.rowid JOIN chats ON chats.chat = said.chat
      WHERE words MATCH ? AND said.at >= ? AND (? = 0 OR said.who = ?)
        AND (? = '' OR chats.id IN (SELECT value FROM json_each(?)))
      ORDER BY said.at DESC LIMIT ?`,
  ).all(match, since || 0, who || 0, who || 0, ids ? 'some' : '', JSON.stringify(ids || []), FOUND_MAX);

  const chats = new Map();

  for (const row of rows) {
    if (!chats.has(row.id)) chats.set(row.id, { id: row.id, total: 0, hits: [] });
    const chat = chats.get(row.id);

    chat.total++;
    if (count || chat.hits.length >= EACH_MAX) continue;
    const { text } = stmt('SELECT text FROM texts WHERE said = ?').get(row.said);

    chat.hits.push({ at: row.at, who: row.who === YOU ? 'you' : 'claude', ...around(text, word) });
  }

  return { chats: [...chats.values()], total: rows.length, more: rows.length === FOUND_MAX };
}

const asks = {
  /** Every chat the board has: those it no longer has let go, each read on from where it was. */
  keep(files) {
    for (const { id } of stmt('SELECT id FROM chats').all()) {
      if (files.has(id)) continue;

      try {
        dropChat(id);
      } catch (error) {
        parentPort.postMessage({ said: `${id}: ${error.message}` }); // the rest are read all the same
      }
    }

    for (const [id, file] of files) queue.set(id, { file });
    readOn();
  },

  read(files) {
    for (const [id, file] of files) queue.set(id, { file });
    readOn();
  },

  drop(id) {
    queue.delete(id);
    dropChat(id);
  },
};

if (await openDb(workerData.file)) {
  if (migrate('find', STEPS) !== STEPS.length) parentPort.postMessage({ failed: 'its tables could not be made' });
  else parentPort.postMessage({ ready: true });
} else parentPort.postMessage({ failed: dbWhyNot() });

parentPort.on('message', message => {
  if (message.end) {
    closeDb();
    parentPort.close();
    return;
  }

  if (message.ask) {
    try {
      parentPort.postMessage({ ask: message.ask, answer: search(message.search) });
    } catch (error) {
      parentPort.postMessage({ ask: message.ask, error: error.message });
    }

    return;
  }

  try {
    asks[message.do](message.with);
  } catch (error) {
    parentPort.postMessage({ said: `${message.do}: ${error.message}` });
  }
});
