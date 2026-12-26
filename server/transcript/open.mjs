// A chat opened (2026-12-25): its file read whole, its entries kept from then on. A short one is read at once. A long
// one — they reach 150 MB, a quarter of a second in which the server answered nobody — gives its end at once, for the
// page to draw, and is read whole in slices, the server answering between (readSliced). The chat the board holds stays
// as it is until the whole is in and takes its place (settleRead): a tail in its stead would have lost it what is said
// further up, a PR's home among it. The end is numbered by itself; an `entries` event then says how far those numbers
// are from the whole's (`was`, `by`) and where what the board keeps begins (`from`), and the page puts the rest on top
// (olderFill). The end's first reply may be to a word further up than it reaches: how long it took is said with that
// event too (`worked`).
import { closeSync, openSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { MAX_ENTRIES, OPEN_BYTES } from '../env.mjs';
import { resolvePeers } from '../peers.mjs';
import { asKnown } from '../prs/mentions.mjs';
import { applyLiveness } from '../registry.mjs';
import { newSession } from '../sessions.mjs';
import { broadcast } from '../sse.mjs';
import { sessions } from '../state.mjs';
import { fold } from './fold.mjs';
import { carryOver, indexFile, parseLine, readLines, readSliced, settleRead, stopTimers } from './read.mjs';
import { asideChat } from './whole.mjs';

const OPEN_LEAST = 30; // entries: about a window of them; an end of big results is read from further back

/** The long chats being read, by id: `{ session, end, size, rest }`; `end.timeless`, its reply with no known start. */
const opening = new Map();
const waiting = []; // of those, the ones not begun, the chat opened last at the end: the one you are on
let reading = false;

/** The whole reads, one at a time: two at once would be two slices between answers. */
async function readNext() {
  if (reading) return;
  reading = true;

  for (let next = waiting.pop(); next; next = waiting.pop()) {
    next.done(
      await readRest(next).catch(error => {
        console.error(`[peixairada] ${next.session.file} was not read whole: ${error.message}`);
        const { gen, entryCount: upto } = next.end;

        broadcast('entries', { sessionId: next.session.id, gen, upto, entries: [], was: gen, by: 0, from: upto }); // no more to come
        return null;
      }),
    );

    if (opening.get(next.session.id) === next) opening.delete(next.session.id);
  }

  reading = false;
}

/** The last OPEN_BYTES of the chat, up to what the board has read of it, beside the one it holds. */
function endOf(session, size) {
  const fd = openSync(session.file, 'r');

  try {
    for (let back = OPEN_BYTES; ; back *= 2) {
      const from = Math.max(0, size - back);
      const end = asideChat(session);
      let skip = from > 0; // it starts mid-line

      readLines(fd, from, size, raw => {
        if (skip) skip = false;
        else parseLine(raw, line => fold(end, line), session.file);
      });

      stopTimers(end);
      if (from && end.entries.length < OPEN_LEAST) continue;
      if (from) end.timeless = timeless(end.entries);
      const first = end.entries.findIndex(entry => entry.kind === 'text');

      if (end.entries.length - first >= OPEN_LEAST) end.entries.splice(0, first); // where words begin: a run of tool calls is drawn as one
      return end;
    }
  } finally {
    closeSync(fd);
  }
}

/** The first reply that ends a turn, unless the time it took is counted from a word of yours: its turn may have begun
 *  further up than was read, and that time, which would be from the first line that was, is taken off. */
function timeless(entries) {
  const reply = entries.find(entry => entry.turnEnd);
  const from = Date.parse(reply?.ts) - reply?.worked;

  if (!reply?.worked || entries.some(entry => entry.role === 'user' && Date.parse(entry.ts) === from)) return null;
  delete reply.worked;
  return reply;
}

const lastOf = end => end.entries.slice(-MAX_ENTRIES);

/** How far the end's numbers are from the whole's, both read to the same place; null where their entries differ. */
function shiftOf(whole, end) {
  const given = lastOf(end);
  const over = whole.entries.length - given.length;

  const same = given.every((entry, index) => {
    const its = whole.entries[over + index];

    return its && ['kind', 'ts', 'toolUseId', 'text'].every(key => its[key] === entry[key]);
  });

  return same ? whole.entryCount - end.entryCount : null;
}

/** What the end could not say of its first reply: `{ at, ms }`, its place among the end's entries and how long it took. */
function workedIn(whole, end) {
  const given = lastOf(end);
  const at = given.indexOf(end.timeless);
  const ms = whole.entries[whole.entries.length - given.length + at]?.worked;

  return at >= 0 && ms ? { at, ms } : null;
}

/** The whole of it, in the place of the chat the board had: that chat, or null when another reading took it first. */
async function readRest({ session: was, end, size }) {
  const whole = Object.assign(newSession(was.id, was.file), {
    bornAt: was.bornAt,
    silent: true,
    loaded: true,
    reading: true,
    dec: new StringDecoder('utf8'),
    heldWords: [],
  });

  carryOver(whole, was);
  const onLine = raw => parseLine(raw, line => fold(whole, line), was.file);
  const fd = openSync(was.file, 'r');
  let by;
  let worked = null;

  try {
    whole.partial = await readSliced(fd, 0, size, onLine, whole.dec);
    whole.offset = size;
    by = shiftOf(whole, end);
    if (by !== null && end.timeless) worked = workedIn(whole, end);
    whole.reading = false; // what was written since is new to the page; its alerts are the other's, which read it too

    while (whole.offset < was.offset) {
      const upTo = was.offset;

      whole.partial = await readSliced(fd, whole.offset, upTo, onLine, whole.dec, whole.partial);
      whole.offset = upTo;
    }
  } finally {
    closeSync(fd);
    stopTimers(whole);
  }

  if (sessions.get(was.id) !== was) {
    broadcast('entries', { sessionId: was.id, gen: 0, upto: 0, entries: [] }); // no reading's number: asked for again
    return null;
  }

  const { forkAt, newEntries } = whole;

  carryOver(whole, was); // as they are by now
  whole.forkAt ||= forkAt;
  for (const id of whole.tasksGone || []) whole.tasks?.delete(id);
  stopTimers(was);
  whole.newEntries = [];
  for (const pr of whole.prs) asKnown(pr); // GitHub may have answered while it was read, to the chat the board had
  settleRead(whole, was);
  applyLiveness(whole);
  resolvePeers(whole, newEntries);

  broadcast('entries', {
    sessionId: whole.id,
    gen: whole.gen,
    upto: whole.entryCount,
    entries: newEntries,
    ...(by !== null && { was: end.gen, by, from: whole.entryCount - whole.entries.length, worked }),
  });

  return whole;
}

/** The chat open: it, its last entries, their reading (`gen`) and count (`upto`) — and, of a long one, `rest`: the chat
 *  read whole, once it is. */
export function openChat(session) {
  const { id, file } = session;

  if (!session.loaded && file) {
    let under = opening.get(id);

    if (under?.session !== session) {
      under = null;

      if (session.offset <= 2 * OPEN_BYTES) {
        indexFile(file, { full: true });
        applyLiveness(sessions.get(id));
      } else {
        const size = session.offset;

        try {
          const { promise: rest, resolve: done } = Promise.withResolvers();

          under = { session, end: endOf(session, size), size, rest, done };
          opening.set(id, under);
          waiting.push(under);
        } catch (error) {
          console.error(`[peixairada] ${file} was not read: ${error.message}`);
        } // gone since: what the board has of it stands, as a short one's does
      }
    } else if (waiting.includes(under)) waiting.push(...waiting.splice(waiting.indexOf(under), 1)); // opened again: next

    if (under) {
      setImmediate(readNext); // after the end is sent
      return { session, entries: lastOf(under.end), gen: under.end.gen, upto: under.end.entryCount, rest: under.rest };
    }
  }

  const now = sessions.get(id);

  return { session: now, entries: now.entries, gen: now.gen, upto: now.entryCount, rest: null };
}

/** The chat as the board has it once all of its transcript is read, or undefined for none. */
export async function wholeChat(id) {
  const session = sessions.get(id);

  if (session && !session.loaded) await openChat(session).rest;
  return sessions.get(id);
}
