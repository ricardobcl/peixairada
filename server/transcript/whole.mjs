// A long chat's older part (2026-12-21). The board keeps an open chat's last MAX_ENTRIES entries, and ⌘F in it searches
// the whole of it: the file is folded once more, beside the chat the board holds, and its entries kept while they are
// asked for. Numbered as the chat's are (entryCount), so the page's oldest one is a place in this list.
import { closeSync, fstatSync, openSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { TAIL_BYTES } from '../env.mjs';
import { newSession } from '../sessions.mjs';
import { fold } from './fold.mjs';
import { parseLine, readLines, readSliced, stopTimers } from './read.mjs';
import { drawnText, foldText } from './text.mjs';

const HOLD_MS = 10 * 60_000;

/** @type {{ id: string, gen: number, reading: Promise<any[]>, texts: string[], timer?: NodeJS.Timeout } | null} */
let held = null;

/** A chat's look-alike, read beside the one the board holds: `aside` keeps every entry (pushEntry) and tells the plugins
 *  nothing (noteText), a first line already known ties no copies (noteFirstLine), and a re-read alerts nobody. */
export const asideChat = session =>
  Object.assign(newSession(session.id, session.file), {
    aside: true,
    silent: true,
    loaded: true,
    reading: true,
    firstUuid: 'aside',
    live: session.live,
  });

/** A chat's last words, `[text, ts, by]` each, as the boot reads them, read once more beside the one the board holds and up
 *  to what it has read: for a plugin, where they were not kept as they were said (plugins.mjs, readBack). */
export function lastWords(session) {
  const fd = openSync(session.file, 'r');

  try {
    for (let back = TAIL_BYTES; ; back *= 2) {
      const from = Math.max(0, session.offset - back);
      const end = Object.assign(asideChat(session), { heldWords: [] });
      let skip = from > 0; // it starts mid-line

      readLines(fd, from, session.offset, raw => {
        if (skip) skip = false;
        else parseLine(raw, line => fold(end, line), session.file);
      });

      stopTimers(end);
      if (end.heldWords.length || !from) return end.heldWords;
    }
  } finally {
    closeSync(fd);
  }
}

async function readWhole(session) {
  const whole = asideChat(session);
  const fd = openSync(session.file, 'r');

  try {
    await readSliced(
      fd,
      0,
      fstatSync(fd).size,
      raw => parseLine(raw, line => fold(whole, line), session.file),
      new StringDecoder('utf8'),
    );
  } finally {
    closeSync(fd);
    stopTimers(whole);
  }

  return whole.entries;
}

function letGo() {
  clearTimeout(held?.timer);
  held = null;
}

/** A chat's every entry, `upTo` of them at least: read again when the chat has grown past what was. */
async function wholeOf(session, upTo) {
  for (let again = false; ; again = true) {
    if (held?.id !== session.id || held.gen !== session.gen || again) {
      letGo();
      held = { id: session.id, gen: session.gen, reading: readWhole(session), texts: [] };
    }

    const mine = held;

    clearTimeout(mine.timer);

    mine.timer = setTimeout(() => {
      if (held === mine) letGo();
    }, HOLD_MS);

    mine.timer.unref();

    try {
      const entries = await mine.reading;

      if (entries.length >= upTo || again) return { entries, texts: mine.texts };
    } catch (error) {
      if (held === mine) letGo();
      throw error;
    }
  }
}

/** Whose words an entry is, as the box narrows by it: you, claude or tools — '' for what is nobody's. */
const sayer = entry =>
  entry.kind === 'text'
    ? entry.role === 'user'
      ? 'you'
      : 'claude'
    : entry.kind === 'skill'
      ? 'you'
      : entry.kind === 'tool_use' || entry.kind === 'tool_result'
        ? 'tools'
        : '';

function timesIn(text, word) {
  let times = 0;

  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) times++;
  return times;
}

const HITS_MAX = 2000;

/** Where `word` stands in the chat before its entry number `before`: `[number, times]` each, the newest first, and how
 *  many times in all. */
export async function findOlder(session, word, who, before) {
  const { entries, texts } = await wholeOf(session, before);
  const looked = foldText(word.trim());
  const hits = [];
  let total = 0;

  if (!looked) return { hits, total };

  for (let index = Math.min(before, entries.length) - 1; index >= 0; index--) {
    const entry = entries[index];

    if (who && sayer(entry) !== who) continue;

    texts[index] ??= foldText(
      sayer(entry) === 'tools' || entry.kind === 'skill'
        ? `${entry.name || ''} ${entry.text || entry.args || ''}`
        : drawnText(entry.text || ''),
    );

    const times = timesIn(texts[index], looked);

    if (!times) continue;
    total += times;
    if (hits.length < HITS_MAX) hits.push([index, times]);
  }

  return { hits, total };
}

const SINCE_ROOM = 12; // entries over the one asked for by its time

/** The chat's entries from one number up to another, or from what was said `since` that time (ms) up to it. */
export async function olderEntries(session, from, to, since = 0) {
  const kept = session.entryCount - session.entries.length; // the oldest the board itself holds

  if (session.loaded && !since && from >= kept) return session.entries.slice(from - kept, Math.max(0, to - kept));
  const { entries } = await wholeOf(session, to);
  const first = since ? entries.findIndex(entry => entry.ts && Date.parse(entry.ts) >= since) : -1;

  return entries.slice(first < 0 ? from : Math.max(0, first - SINCE_ROOM), to);
}
