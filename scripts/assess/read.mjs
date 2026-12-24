// What the assessment reads (scripts/assess.mjs): each source to plain records, nothing written, nothing sent.
//   · the transcripts: your words, what each answered and how long that had waited, and when each chat was at work
//   · the app's log: its banners, the PR pages you looked at, when you were away
//   · the board's database, opened read-only: the plan's use, the tokens, what you open and press
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { closingAsk, cleanPrompt, lookIn, nothingNew, textOf, typedIn } from '../../server/transcript/text.mjs';

const NOT_WORDS =
  /^\s*(?:\[Request interrupted|<local-command|<bash-|<task-notification|This session is being continued)/;

const COMMAND = /<command-name>([\s\S]*?)<\/command-name>(?:[\s\S]*?<command-args>([\s\S]*?)<\/command-args>)?/;
const LOG_LINE = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) (alert|pane|away): (.*)$/;
const GLIMPSE_MS = 60_000; // the same PR's page back within this is one visit
const STILL_MS = 30 * 60_000; // a turn with no line for this long was not at work: the Mac slept, or it asked you

/** @typedef {{ at: number, chat: string, cwd: string, words: string, by: 'you' | 'look' | 'typed', ask: string,
 *    waited: number | null }} Word what was said to a chat: by you, or typed by the board */
/** @typedef {{ from: number, to: number }} Span */

/** A line's own time, without parsing it: the last one on it, since what a tool was given may hold one too. */
function timeOf(raw) {
  const from = raw.lastIndexOf('"timestamp":"');

  return from < 0 ? NaN : Date.parse(raw.slice(from + 13, raw.indexOf('"', from + 13)));
}

/** What a prompt's line says, and who said it; null for a line that begins no turn. */
function prompted(line) {
  const text = textOf(line.message?.content);
  const command = COMMAND.exec(text);
  const from = line.origin?.kind;

  if (line.promptSource === 'sdk') return { by: 'loop', words: '' };
  // a command of Claude Code's own (/compact, /model) begins no turn and answers nothing; a skill's says so by its lines
  if (command && !line.isMeta) return { by: 'you', words: `${command[1]} ${command[2] || ''}`.trim(), command: true };

  if (from === 'task-notification' || from === 'peer' || (line.isMeta && line.promptSource)) {
    return { by: 'itself', words: '' };
  }

  if (line.isMeta || from !== 'human' || NOT_WORDS.test(text)) return null;

  const words = cleanPrompt(text);
  const look = lookIn(words);
  const typed = look || typedIn(words);

  if (typed) return { by: look ? 'look' : 'typed', words: typed.words, why: typed.why };
  return { by: 'you', words: words || '[a picture]' };
}

/** One transcript's words and turns since `since`. `seen` has the lines other files had: a /branch copies them. */
async function readChat(file, chat, since, seen, out) {
  let turn = null; // the one going on: { from, to }
  let ended = null; // the reply it came to, until something else begins: { at, ask }
  let copied = false;
  let look = false;

  const shut = () => {
    if (turn && turn.to > turn.from) out.turns.push(turn);
    turn = null;
  };

  const work = at => {
    if (turn && at - turn.to > STILL_MS) shut();
    if (turn) turn.to = at;
    else turn = { from: at, to: at };
  };

  for await (const raw of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    const user = raw.includes('"type":"user"');

    if ((!user && !raw.includes('"type":"assistant"')) || raw.includes('"isSidechain":true')) continue;
    const at = timeOf(raw);

    if (!(at >= since)) continue;

    if (user && !(raw.includes('"tool_result"') && !raw.includes('"origin"'))) {
      const line = parsed(raw);
      const said = line?.type === 'user' ? prompted(line) : null;

      if (said) {
        shut();
        copied = !!line.uuid && seen.has(line.uuid);
        if (line.uuid) seen.add(line.uuid);

        if (!copied) {
          if (!said.command) {
            turn = { from: at, to: at };
            look = said.by === 'look';
          }

          if (said.by !== 'itself' && said.by !== 'loop') {
            out.words.push({
              at,
              chat,
              cwd: line.cwd || '',
              words: said.words,
              by: said.by,
              ask: said.command ? '' : ended?.ask || '',
              waited: ended && !said.command ? at - ended.at : null,
            });
          }
        }

        if (!said.command) ended = null;
        continue;
      }

      continue; // a note of Claude Code's own: nobody is at work for it
    }

    if (copied) continue;
    work(at);
    if (user || !(raw.includes('"stop_reason":"end_turn"') || raw.includes('"<synthetic>"'))) continue;
    const line = parsed(raw);
    const text = textOf(line?.message?.content);

    if (line?.message?.model === '<synthetic>') out.stops.push({ at, chat, said: text.slice(0, 160) });
    shut();
    if (!text) continue;
    ended = { at, ask: closingAsk(text) };
    out.replies.push({ at, chat, asks: !!ended.ask, nothing: look && nothingNew(text) });
  }

  shut();
}

function parsed(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null; // a line cut short, or still being written
  }
}

/** Every chat's words, turns and replies since `since`.
 *  @returns {Promise<{ words: Word[], turns: Span[], replies: { at: number, chat: string, asks: boolean, nothing: boolean }[],
 *    stops: { at: number, chat: string, said: string }[] }>} */
export async function readChats(projects, since) {
  const out = { words: [], turns: [], replies: [], stops: [] };
  const seen = new Set();
  const files = [];

  for (const dir of names(projects)) {
    for (const name of names(join(projects, dir))) {
      if (!name.endsWith('.jsonl')) continue;
      const file = join(projects, dir, name);
      const { mtimeMs, birthtimeMs } = statSync(file);

      if (mtimeMs >= since) files.push({ file, chat: name.slice(0, -6), born: birthtimeMs });
    }
  }

  files.sort((left, right) => left.born - right.born); // a copy after the chat it copies
  for (const { file, chat } of files) await readChat(file, chat, since, seen, out);
  out.words.sort((left, right) => left.at - right.at);
  return out;
}

function names(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return []; // not a folder, or none yet
  }
}

/** The app's log: the banners that rang, the visits to a PR's page, and when you were away.
 *  @returns {{ banners: { at: number, kind: string }[], visits: { pr: string, from: number, to: number }[], away: Span[] }} */
export function readLog(file, since) {
  const out = { banners: [], visits: [], away: [] };
  let text;

  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return out; // the board without its app
  }

  let page = null;
  let gone = null;

  const leave = at => {
    const last = out.visits.at(-1);

    if (page && last?.pr === page.pr && page.from - last.to < GLIMPSE_MS) last.to = at;
    else if (page) out.visits.push({ ...page, to: at });
    page = null;
  };

  for (const line of text.split('\n')) {
    const match = LOG_LINE.exec(line);
    const at = match ? Date.parse(match[1]) : NaN;

    if (!(at >= since)) continue;
    const [, , what, rest] = match;

    if (what === 'alert' && !/\bquiet=true\b/.test(rest)) {
      out.banners.push({ at, kind: /\bkind=(\S+)/.exec(rest)?.[1] || '' });
    } else if (what === 'away') {
      if (/hidden/.test(rest)) gone ??= at;
      else if (gone) {
        out.away.push({ from: gone, to: at });
        gone = null;
      }
    } else if (what === 'pane') {
      const pr = /^\S*github\.com\/([^/\s]+\/[^/\s]+\/pull\/\d+)/.exec(rest)?.[1] || '';

      if (page && page.pr !== pr) leave(at);
      if (pr && !page) page = { pr, from: at };
    }
  }

  return out;
}

/** The board's database, read-only: null when there is none. */
export async function readDb(file, since) {
  try {
    statSync(file);
  } catch {
    return null;
  }

  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });

  const tables = new Set(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map(row => row.name),
  );

  const rows = (table, sql, ...values) => (tables.has(table) ? db.prepare(sql).all(...values) : []);

  try {
    return {
      plan: rows(
        'usage_samples',
        "SELECT at, percent, resets_at AS resets FROM usage_samples WHERE window = 'seven_day' AND at >= ? ORDER BY at",
        since,
      ),
      tokens: rows(
        'replies',
        'SELECT at, input, cache_write AS wrote, cache_read AS read, output FROM replies WHERE at >= ?',
        since,
      ),
      uses: rows(
        'uses',
        'SELECT day, what, SUM(times) AS times, SUM(failed) AS failed FROM uses GROUP BY day, what ORDER BY day',
      ),
    };
  } finally {
    db.close();
  }
}

/** A JSON file, or `none` when it is not there or does not parse. */
export function readJson(file, none) {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) ?? none;
  } catch {
    return none;
  }
}
