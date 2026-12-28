// The answers written in a thread's card (2026-12-28; chat/slack-cards.js), and where each stands: on its way, refused, or
// gone. In memory alone, by chat and thread, never their words; that one may have gone is on disk, as a draft's is, till
// its end is known (send.mjs).
import { slackKept } from '../state.mjs';
import { UNHEARD } from './drafts.mjs';
import { slackOn } from './threads.mjs';

const KEPT_MAX = 100;
const stands = new Map(); // answerKey → {sending} | {error, maybe?} | {sent: {at, link}}

/** What an answer is kept by: its chat, and its thread's `channel:ts`. */
export const answerKey = (session, key) => `answer:${session.id}:${key}`;

export function answerStands(session, key, how) {
  const id = answerKey(session, key);

  stands.delete(id);
  stands.set(id, how);
  if (stands.size > KEPT_MAX) stands.delete(stands.keys().next().value);
}

/** The place of a thread this chat has, read by its Claude or linked in its words: `{channel, thread}`, or null. */
export function answerPlace(session, key) {
  const bag = session.slack;
  const known = bag && (bag.threads.has(key) || [bag.from, ...bag.links].some(link => link?.key === key));
  const [channel, thread] = known ? key.split(':') : [];

  return channel && thread ? { channel, thread } : null;
}

/** The chat's answers for its summary, `[{key, …}]`: null for none, and while Slack is off. */
export function answersSaid(session) {
  if (!session.slack || !slackOn()) return null;
  const own = answerKey(session, '');
  const ids = new Set([...stands.keys(), ...Object.keys(slackKept.maybe)].filter(id => id.startsWith(own)));

  return ids.size ? [...ids].map(id => ({ key: id.slice(own.length), ...(stands.get(id) || UNHEARD) })) : null;
}
