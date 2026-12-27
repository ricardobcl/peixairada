// What the board itself counts for Settings › Usage's What you open and press (2026-12-24), beside what a page says
// (uses.mjs): where a yes of yours to a chat's question came from, and once a minute how many chats ask, work and are
// ready. No chat, no word of yours or of its: a count under a name of the board's own.
import { saidYes } from './asks.mjs';
import { hiddenRun } from './loops/store.mjs';
import { closingOf, statusOf } from './sessions.mjs';
import { saidForYou } from './standing.mjs';
import { indexing, isDone, isRemoved, sessions, snoozed, tracked } from './state.mjs';
import { countUse } from './uses.mjs';

export const COUNT_NOW_MS = Number(process.env.COUNT_NOW_MS || 60_000);
const RECENT_MS = 24 * 3_600_000; // a chat with no word since is on the list, and not on your hands
const PRESSED_MS = 60_000; // from the press to its line in the transcript
const FROM = ['foot', 'banner', 'sitting', 'fish'];

/** @type {Map<string, { by: string, at: number }>} */
const pressed = new Map(); // chat → where the answer on its way was pressed

/** An answer sent through the board, before the chat's transcript has it. */
export function pressedAt(session, by) {
  if (FROM.includes(by)) pressed.set(session.id, { by, at: Date.now() });
}

/** Words that answer the question a chat's last reply ended on (the fold): one more yes, from where it was. */
export function countYes(session, words) {
  const from = pressed.get(session.id);

  pressed.delete(session.id);
  if (session.silent || indexing || !tracked('uses')) return;
  if (saidForYou(session)) countUse('yes:standing');
  else if (saidYes(words)) countUse(`yes:${from && Date.now() - from.at < PRESSED_MS ? from.by : 'typed'}`);
}

/** How the day's chats stand, once a minute: what asks you — a question on screen, or the one its last reply ended on —,
 *  what works, and the rest. `now:samples` is how many times it was looked at, which makes an average of the others. */
export function countNow(now = Date.now()) {
  if (indexing || !tracked('uses')) return;
  const counts = { asking: 0, clauding: 0, ready: 0 };

  for (const session of sessions.values()) {
    if (!(Date.parse(session.lastActivity) > now - RECENT_MS)) continue;
    if (isDone(session) || isRemoved(session) || snoozed[session.id] || hiddenRun(session.id)) continue;
    const status = statusOf(session);

    if (status === 'working') counts.clauding++;
    else if (status === 'needs-input' || closingOf(session, status)) counts.asking++;
    else counts.ready++;
  }

  countUse('now:samples');
  for (const [name, count] of Object.entries(counts)) if (count) countUse(`now:${name}`, count);
}
