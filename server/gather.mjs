// The replies that only report, in one banner (2026-12-24): Settings › General's Gather what asks nothing, off at first.
// While it is on such a reply calls nobody as it comes (`quiet`, and the card has its mark as ever), and GATHER_MS after
// the first of them one banner says how many chats finished. Those you have read since, or gone on with, are not said:
// with none left there is no banner. A question, a turn that failed and a PR's turn ring as they always did (notify.mjs).
import { NOTIFY } from './env.mjs';
import { agentsAlone, statusOf } from './sessions.mjs';
import { broadcast } from './sse.mjs';
import { gatherOn, isDone, isRemoved, mutedChats, notificationsOn, seen, sessions, snoozed } from './state.mjs';

const GATHER_MS = Number(process.env.GATHER_MS || 15 * 60_000);
const NAMED = 3;

/** @typedef {{ at: string, name: string, project: string, snippet: string }} Held */

/** @type {Map<string, Held>} */
const held = new Map(); // chat → its last reply, unsaid
let timer = null;

const unread = (id, { at }) => {
  const session = sessions.get(id);

  return (
    !!session &&
    session.lastReplyAt === at &&
    (agentsAlone(session) || !['working', 'needs-input'].includes(statusOf(session))) &&
    !(seen[id] > at) &&
    !isDone(session) &&
    !mutedChats[id] &&
    !snoozed[id] &&
    !isRemoved(session)
  );
};

/** What the banner says of them: one is said as itself. */
export function gatheredSaid(list) {
  const [one] = list;

  if (list.length === 1) {
    return {
      heading: ['Claude replied', one.project].filter(Boolean).join(' · '),
      title: one.name,
      snippet: one.snippet,
    };
  }

  const names = list.slice(0, NAMED).map(({ name }) => name);
  const rest = list.length - names.length;

  return {
    heading: `${list.length} chats finished`,
    title: 'None of them asks you anything.',
    snippet: `${names.join(' · ')}${rest ? ` and ${rest} more` : ''}`,
  };
}

/** Said now: the time is up, or the switch went off with some unsaid. @param {(evt: any) => void} [native] */
export function sayGathered(native) {
  clearTimeout(timer);
  timer = null;
  const list = [...held].filter(([id, one]) => unread(id, one));

  held.clear();
  if (!list.length) return;

  const evt = {
    kind: 'gathered',
    ...gatheredSaid(list.map(([, one]) => one)),
    chat: list.length === 1 ? list[0][0] : null, // the one a click opens
    ts: new Date().toISOString(),
    quiet: !notificationsOn,
  };

  broadcast('alert', evt);
  if (!evt.quiet && NOTIFY === 'native') native?.(evt);
}

/** A reply that asks nothing, kept for the banner: true when it is. */
export function gathers(session, one, native) {
  held.delete(session.id); // what its last said is behind it
  if (!gatherOn) return false;
  held.set(session.id, { at: session.lastReplyAt, ...one });
  timer ||= setTimeout(() => sayGathered(native), GATHER_MS);
  return true;
}
