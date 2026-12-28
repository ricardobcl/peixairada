// The PRs and tickets a chat's Slack threads name (2026-12-28), and where each stands in a word or two, for the cards its
// claude draws (inchat.mjs). Asked of GitHub and Jira as those of the chat's own words are, by the same queues, and while
// that chat's drawer runs. A thread is somebody else's words: its PRs are not the chat's, and go on no card nor header.
import { queueTicket, ticketLook, ticketWanted } from '../jira.mjs';
import { prMatch, TICKET_KEY } from '../prs/mentions.mjs';
import { prAsked, prStatus, queuePr } from '../prs/status.mjs';

const MAX = 40; // a drawer
const AGAIN_MS = 5 * 60_000;

/** What a drawer's plugin says it named, as the board knows them by: anything else is dropped. */
export const thingsFrom = said =>
  [...new Set(Array.isArray(said) ? said.map(String) : [])]
    .filter(thing => prMatch(thing)?.[0] === thing || TICKET_KEY.test(thing))
    .slice(-MAX);

/** They are asked about, those not asked for a while. */
export function askThings(things) {
  for (const thing of things) {
    if (prMatch(thing)) queuePr(thing, AGAIN_MS);
    else if (ticketWanted(thing)) queueTicket(thing, AGAIN_MS);
  }
}

/** Whether an answer about one of them is still to come. */
export const waitedFor = things =>
  things.some(thing => (prMatch(thing) ? prAsked(thing) : ticketWanted(thing) && !ticketLook(thing)));

/** Where one stands, `{words, tone, more}`: null while nobody said. `out`: where the chat's own are out, as a plugin says. */
function stands(thing, out) {
  if (!prMatch(thing)) {
    const ticket = ticketLook(thing);

    return ticket?.found ? { words: ticket.status, tone: ticket.cat === 'done' ? 'ok' : 'dim' } : null;
  }

  const { state, checks, review, missing } = prStatus.get(thing) || {};

  if (!state || missing) return null;

  if (state === 'merged') {
    const [words, ...more] = (out?.[thing] || 'merged').split(' · ');

    return { words, tone: 'ok', ...(more.length && { more: more.join(' · ') }) };
  }

  if (state === 'closed' || state === 'draft') return { words: state, tone: 'dim' };
  if (checks === 'fail') return { words: 'checks failing', tone: 'bad' };
  if (review?.decision === 'changes') return { words: 'changes asked', tone: 'warn' };
  if (review?.decision === 'approved') return { words: '✓ approved', tone: 'ok' };
  return { words: 'in review', tone: 'dim' };
}

export const thingsSaid = (things, out = null) =>
  Object.fromEntries(things.map(thing => [thing, stands(thing, out)]).filter(([, said]) => said));
