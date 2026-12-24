// A chat grown heavy (2026-12-24): every turn reads all that was said in it again, so past HEAVY tokens its foot offers,
// while its claude is idle, to compact it, to have its PR reviewed by a sub-agent that starts with none of it, or one
// after the other (chat/foot.js). Each is typed into the chat at your press, as you would type it; nothing here goes by
// itself. The size is what the last reply was given to read (`session.ctx`, the fold), and none is known between a
// compaction and the next reply.
import { shownPr } from './prs/refs.mjs';
import { statusOf } from './sessions.mjs';
import { schedulePush } from './sse.mjs';
import { drawerOf, sayTo } from './terminals/say.mjs';

const HEAVY = Number(process.env.HEAVY_TOKENS || 200_000);
const OWED_MS = 10 * 60_000; // a compaction that takes longer did not happen
const READY_MS = 1500; // from the boundary's line to a prompt that takes words

/** @type {Map<string, { at: number, text: string }>} */
const owed = new Map(); // chat → the review to ask for once it is compacted
/** @type {Map<string, { at: string, why: string }>} */
const failed = new Map(); // chat → why that review was not asked for, till your next word

/** What a reply was given to read, by its `usage`; 0 for a line that does not say. */
export const readBy = usage =>
  ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'].reduce(
    (sum, name) => sum + (Number(usage?.[name]) || 0),
    0,
  );

/** The PR a chat is about: of the open ones it works on, the one last spoken of. */
const prOf = session =>
  session.prs
    .filter(
      pr => pr.home && (pr.tie === 'owns' || pr.tie === 'works') && shownPr(pr) && ['open', 'draft'].includes(pr.state),
    )
    .reduce((latest, pr) => (!latest || pr.lastAt > latest.lastAt ? pr : latest), null);

export const reviewText = url =>
  `review ${url} in a sub-agent with a fresh context: give it the link and what to check, and none of what we said here. Post nothing before I say so`;

/** For the chat's foot: how much it holds and the PR to review, or null for one that is light, busy or not here. */
export function heavySaid(session) {
  const no = failed.get(session.id);

  if (no && session.lastUserAt > no.at) failed.delete(session.id);
  const wrong = failed.get(session.id)?.why;

  if (!(session.ctx >= HEAVY || wrong) || statusOf(session) !== 'idle' || !drawerOf(session)) return null;
  const pr = prOf(session);

  return { tokens: session.ctx, pr: pr && { label: pr.label, url: pr.url }, ...(wrong && { wrong }) };
}

/** What you pressed: `compact`, `review`, or both, the review once it is compacted. Answers why not. */
export async function lighten(session, { compact, review }) {
  const pr = prOf(session);

  if (review && !pr) return 'it has no open PR to review';
  if (statusOf(session) !== 'idle') return 'it is at work';
  failed.delete(session.id);
  owed.delete(session.id);
  if (!compact) return (await sayTo(session, reviewText(pr.url))).error || null;
  if (review) owed.set(session.id, { at: Date.now(), text: reviewText(pr.url) }); // before it: a short chat's is done at once
  const { error } = await sayTo(session, '/compact');

  if (error) owed.delete(session.id);
  return error || null;
}

/** A /compact is done (the fold): the review that waits for it, unless you wrote something else meanwhile. The /compact
 *  itself may be no word of yours: 2.1.358 writes none of it before the boundary, older ones a plain prompt line. */
export function compacted(session) {
  const due = owed.get(session.id);

  owed.delete(session.id);
  if (!due || Date.now() - due.at > OWED_MS) return;

  setTimeout(async () => {
    if (Date.parse(session.lastUserAt) > due.at && session.lastPrompt !== '/compact') return;
    let why;

    try {
      why = drawerOf(session) ? (await sayTo(session, due.text)).error : 'its claude has ended';
    } catch (error) {
      why = error.message;
    }

    if (!why) return;
    console.error(`[peixairada] chat ${session.id}: compacted, its review not asked for — ${why}`);
    failed.set(session.id, { at: session.lastUserAt, why });
    schedulePush(session);
  }, READY_MS);
}
