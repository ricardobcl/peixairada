// A long chat's older part (2026-12-21). The board keeps an open chat's last MAX_ENTRIES entries, and ⌘F in it searches
// the whole of it: the file is folded once more, beside the chat the board holds, and its entries kept while they are
// asked for. Numbered as the chat's are (entryCount), so the page's oldest one is a place in this list.
import { closeSync, fstatSync, openSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { newSession } from '../sessions.mjs';
import { fold } from './fold.mjs';
import { parseLine, readLines } from './read.mjs';
import { foldText } from './text.mjs';

const HOLD_MS = 10 * 60_000;
const SLICE = 4 << 20; // read this much at a time, the server answering between: a transcript can be 90 MB

/** @type {{ id: string, gen: number, reading: Promise<any[]>, texts: string[], timer?: NodeJS.Timeout } | null} */
let held = null;

async function readWhole(session) {
  // the chat's look-alike: `aside` keeps every entry (pushEntry) and tells the plugins nothing (noteText), a first line
  // already known ties no copies (noteFirstLine), and a re-read alerts nobody
  const whole = Object.assign(newSession(session.id, session.file), {
    aside: true,
    silent: true,
    loaded: true,
    reading: true,
    firstUuid: 'aside',
    live: session.live,
  });

  const fd = openSync(session.file, 'r');

  try {
    const { size } = fstatSync(fd);
    const dec = new StringDecoder('utf8');
    let lead = ''; // a line the last slice cut

    for (let from = 0; from < size; from += SLICE) {
      const rest = readLines(
        fd,
        from,
        Math.min(size, from + SLICE),
        raw => {
          parseLine(lead + raw, line => fold(whole, line), session.file);
          lead = '';
        },
        dec,
      );

      lead += rest;
      await new Promise(resolve => setImmediate(resolve));
    }
  } finally {
    closeSync(fd);
    for (const timer of ['pushTimer', 'notifyTimer', 'driftTimer']) clearTimeout(whole[timer]);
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

/** Markdown's marks that a match may stand across, taken out: what is left reads as the page draws it. */
const drawn = text =>
  text
    .replace(/!?\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))+\)/g, '$1')
    .replace(/\*\*|`/g, '')
    .replace(/(^|[\s(])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?=[\s).,;:!?]|$)/gm, '$1$2');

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
        ? `${entry.name || ''} ${entry.text || ''}`
        : drawn(entry.text || ''),
    );

    const times = timesIn(texts[index], looked);

    if (!times) continue;
    total += times;
    if (hits.length < HITS_MAX) hits.push([index, times]);
  }

  return { hits, total };
}

/** The chat's entries from one number up to another. */
export async function olderEntries(session, from, to) {
  const { entries } = await wholeOf(session, to);

  return entries.slice(from, to);
}
