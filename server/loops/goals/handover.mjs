// A chat given to a loop (2026-12-14): Keep going until it's ready, in its header, or the offer a chat begun with
// "review" and a PR's link makes. The loop goes on in that same chat, off the list till the loop is let go. A chat in the middle of a turn is
// taken as the turn ends: until then the hand-over waits (store.handing), and can be called off.
import { loadRegistry } from '../../registry.mjs';
import { schedulePush } from '../../sse.mjs';
import { sessions } from '../../state.mjs';
import { statusOf } from '../../sessions.mjs';
import { endClaude } from '../../terminals/terms.mjs';
import { boardLoops, loopFresh, sayLoops } from '../engine.mjs';
import { cleanLoop } from '../model.mjs';
import { runOfChat, saveStore, store } from '../store.mjs';
import { noBox } from './box.mjs';
import { goalTick } from './engine.mjs';
import { prParts } from './kinds.mjs';
import { reviewerOf, takePr } from './reviews.mjs';

const busy = session => session.alive && ['working', 'needs-input'].includes(statusOf(session));
const taking = new Set(); // a chat whose claude is being ended for it

/** Why a chat and a PR cannot be a loop's, or null: `{ code, error }`. */
function whyNot(session, pr) {
  if (!session) return { code: 404, error: 'unknown session' };
  if (!pr) return { code: 400, error: 'which PR? Give its address' };
  if (runOfChat(session.id)) return { code: 409, error: 'it is a loop’s chat already' };

  const taken = reviewerOf(pr.url);

  return taken ? { code: 409, error: `${pr.label} is ${taken.name}’s already` } : null;
}

/** The loop made and the chat its own: its claude ended where it runs, the PR kept at in it. */
async function take(session, pr, effort) {
  const { loop, error } = cleanLoop(
    { name: '', do: 'goal', goal: 'pr', args: { url: pr.url, effort }, made: new Date().toISOString() },
    true,
    new Set(boardLoops().map(one => one.id)),
  );

  if (error) return { code: 400, error };
  const cwd = session.live?.cwd || session.cwd;

  for (const entry of session.alive ? [session.live, ...session.rivals] : []) {
    const ended = await endClaude(entry);

    if (!ended.ok) return { code: ended.code, error: ended.error };
  }

  loadRegistry();
  store.once.push(loop);
  loopFresh(loop.id);

  const data = { begun: true, yours: true }; // yours: back on your list once the loop is let go
  const item = takePr(loop, pr.url, { session: session.id, cwd, data }, 'Taken over from your chat.');

  item.next.tell = `From here on this chat is a loop's: you work in rounds, and nobody answers in between. The goal: ${pr.url}, reviewed until it is ready to approve. Go on from what was said here so far, and do this round.`;
  saveStore();
  sayLoops();
  schedulePush(session);
  goalTick(loop);
  return { loop };
}

/** A chat handed over, now or as its turn ends: `{ loop }`, `{ waits: true }`, or `{ code, error }`. */
export async function handOver(sessionId, url, effort) {
  const session = sessions.get(String(sessionId || ''));
  const pr = prParts(url);
  const no = noBox() ? { code: 409, error: noBox() } : whyNot(session, pr);

  if (no) return no;
  if (taking.has(session.id)) return { code: 409, error: 'it is being handed over' };

  if (busy(session)) {
    store.handing[session.id] = { url: pr.url, ...(effort && { effort: String(effort) }) };
    saveStore();
    sayLoops();
    return { waits: true };
  }

  delete store.handing[session.id];
  taking.add(session.id);

  try {
    return await take(session, pr, effort);
  } finally {
    taking.delete(session.id);
    sayLoops();
  }
}

/** A hand-over that waits, called off: the chat stays yours. */
export function handBack(sessionId) {
  if (!store.handing[sessionId]) return false;
  delete store.handing[sessionId];
  saveStore();
  sayLoops();
  return true;
}

/** Every tick: the chats whose turn has ended since, taken. One that can no longer be is said no more. */
export function handTick() {
  for (const [id, { url, effort }] of Object.entries(store.handing)) {
    const session = sessions.get(id);

    if (taking.has(id) || (session && busy(session))) continue;

    handOver(id, url, effort).then(
      ({ error }) => {
        if (!error) return;
        console.error(`[peixairada] a chat was not handed to a loop — ${error}`);
        handBack(id);
      },
      error => console.error(`[peixairada] a chat was not handed to a loop — ${error.message}`),
    );
  }
}
