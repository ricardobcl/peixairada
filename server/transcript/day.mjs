// A long chat's day, whole (2026-12-31). The boot reads the last TAIL_BYTES of a transcript, and half the chats at work
// today have more of today before that: after a restart Home said that Claude had worked less. Once the board is up each
// is read from midnight on, a slice at a time beside the chat it holds, and its spans alone are taken over (today.mjs).
import { closeSync, openSync, readSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { TAIL_BYTES } from '../env.mjs';
import { sessions } from '../state.mjs';
import { fold } from './fold.mjs';
import { parseLine, readSliced, stopTimers } from './read.mjs';
import { asideChat } from './whole.mjs';

const WAIT_MS = 3000; // for the first ask of the day to have it whole; a longer reading is in the next one

/** When the first whole line after `from` was written, in ms; NaN when none up to `end` says. */
function stampAfter(fd, from, end) {
  for (let size = 1 << 16; ; size *= 4) {
    const buf = Buffer.allocUnsafe(Math.min(size, end - from));
    const got = readSync(fd, buf, 0, buf.length, from);

    for (const raw of buf.toString('utf8', 0, got).split('\n').slice(1, -1)) {
      let at = NaN;

      parseLine(raw, line => (at = Date.parse(line.timestamp)), '');
      if (at) return at;
    }

    if (got < size) return NaN;
  }
}

/** Where to read from for all of it since `since`: null when the boot's own reading has that. */
function placeOf(fd, end, since) {
  for (let back = TAIL_BYTES; back < end; back *= 2) {
    if (stampAfter(fd, end - back, end) <= since) return back === TAIL_BYTES ? null : end - back;
  }

  return end > TAIL_BYTES ? 0 : null;
}

/** One chat's spans since `since` (ms), under those the board has of it. */
export async function readDay(session, since) {
  const { offset: end, turnStart: was } = session;
  const fd = openSync(session.file, 'r');
  const whole = Object.assign(asideChat(session), { loaded: false }); // its entries are not asked for

  try {
    const from = placeOf(fd, end, since);

    if (from === null) return;
    let skip = from > 0; // it starts mid-line

    await readSliced(
      fd,
      from,
      end,
      raw => {
        if (skip) skip = false;
        else parseLine(raw, line => fold(whole, line), session.file);
      },
      new StringDecoder('utf8'),
    );
  } finally {
    closeSync(fd);
    stopTimers(whole);
  }

  if (sessions.get(session.id) !== session) return; // read whole meanwhile, its day with it
  const day = whole.day || [];

  // the turn it is in began before what the board read of it: the part of it that was missing
  if (session.alive && whole.turnStart && (!was || whole.turnStart < was)) {
    day.push({ k: 'w', from: whole.turnStart, to: was || whole.lastActivity });
  }

  const had = new Set(day.map(span => `${span.k}|${span.to}`));

  session.day = [...day, ...(session.day || []).filter(span => !had.has(`${span.k}|${span.to}`))].sort((left, right) =>
    left.to.localeCompare(right.to),
  );
}

let reading = Promise.resolve();

async function readAll(since) {
  const from = new Date(since).toISOString();

  for (const session of [...sessions.values()]) {
    if (!session.truncatedHead || !(session.lastActivity >= from)) continue;

    try {
      await readDay(session, since);
    } catch (error) {
      console.error(`[peixairada] ${session.file}: its day was not read — ${error.message}`);
    }
  }
}

/** The day of every chat the boot read the end of, since this midnight. */
export const readDays = () => (reading = readAll(new Date().setHours(0, 0, 0, 0)));

/** Till it is in, or long enough. */
export const daysIn = () => Promise.race([reading, new Promise(resolve => setTimeout(resolve, WAIT_MS).unref())]);
