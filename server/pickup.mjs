// A reply the Mac cut off is picked up (2026-12-24): the lid closed on a turn, or the connection dropped, and Claude Code
// ends it with an error that nobody answers till you find the chat. Once that is over the board types `continue`, as you
// would, after HOLD_MS in sight at the chat's foot, where Not now stops it.
//   · Only these two (`session.stopped.cut`, the fold): never a plan's limit, a refusal, a login or any other error. And
//     only one seen as it happened, in a claude still running in a drawer here, with none of your words in its prompt.
//   · Slept: once somebody has touched the Mac since, for it also wakes by itself for a minute, with the lid shut, and a
//     reply begun then is cut again. Either way once api.anthropic.com takes a connection (nothing is sent on it).
//   · TRIES in a row at most, a reply that ends well between them; not while the loops are paused. What is not picked up
//     has Continue at its foot, and calls you as it always did.
import { randomUUID } from 'node:crypto';
import { connect } from 'node:net';
import { COMPUTER } from '../lib/platform.mjs';
import { autoOf, PICKUP_ID } from './auto.mjs';
import { startedByClaude } from './links.mjs';
import { touchedSince } from './loops/away.mjs';
import { loopRules, newRunId, sayLoops } from './loops/engine.mjs';
import { addRun, hiddenRun } from './loops/store.mjs';
import { queueNotify } from './notify.mjs';
import { statusOf } from './sessions.mjs';
import { setup } from './setup.mjs';
import { schedulePush } from './sse.mjs';
import { forgotten, isRemoved, sessions } from './state.mjs';
import { drawerOf, sayTo } from './terminals/say.mjs';
import { typedText } from './transcript/text.mjs';

const HOLD_MS = Number(process.env.PICKUP_HOLD_MS || 10_000);
const ASK_MS = Number(process.env.PICKUP_ASK_MS || 5000); // between two tries of the network
const TICK_MS = 1000;
const GAP_MS = 30_000; // the clock stood still this long: the Mac slept again
const TRIES = 3;
const [HOST, PORT = '443'] = (process.env.PICKUP_HOST || 'api.anthropic.com:443').split(':');

/** @typedef {{ id: string, mark: string, cut: string, seen: number, goes: number, asked: number, asking: boolean }} Pick */

/** @type {Map<string, Pick>} */
const picks = new Map(); // chat → its reply, to be picked up
const tries = new Map(); // chat → how many times in a row it was
const left = new Map(); // chat → the cut you said Not now to
let timer = null;
let ticked = 0;

const on = () => autoOf(setup).pickup.on;

/** Whether the API can be reached: a connection opened, and closed with nothing said. */
const reached = () =>
  new Promise(done => {
    const socket = connect({ host: HOST, port: Number(PORT), timeout: 3000 });

    const end = is => {
      socket.destroy();
      done(is);
    };

    socket.once('connect', () => end(true));
    socket.once('timeout', () => end(false));
    socket.once('error', () => end(false));
  });

const drop = (session, pick) => {
  if (picks.get(session.id) === pick) picks.delete(session.id);
  schedulePush(session);
};

/** Whether it can go on by itself: in a drawer here, with none of your words in its prompt. */
const reachable = session => !!drawerOf(session) && !drawerOf(session).draft;

/** Whether a chat still stands where it was cut, with nothing of yours in the way. */
const stands = (session, pick) =>
  session.stopped?.at === pick.mark &&
  statusOf(session) === 'idle' &&
  reachable(session) &&
  !isRemoved(session) &&
  !forgotten(session);

const WHY = {
  slept: `the ${COMPUTER} slept in the middle of the reply, and is awake again`,
  lost: 'the connection dropped in the middle of the reply, and is back',
};

async function goOn(session, pick) {
  picks.delete(session.id);
  tries.set(session.id, (tries.get(session.id) || 0) + 1);
  let no;

  try {
    no = (await sayTo(session, typedText('continue', WHY[pick.cut]))).error;
  } catch (error) {
    no = error.message;
  }

  const at = new Date().toISOString();

  addRun({
    id: newRunId(),
    loop: PICKUP_ID,
    name: 'A reply cut off',
    do: 'sent',
    at,
    end: at,
    why: 'event',
    ok: !no,
    found: true,
    landed: no ? 'failed' : 'sent',
    chat: session.id,
    said: pick.cut === 'slept' ? `The ${COMPUTER} slept mid-reply` : 'The connection dropped mid-reply',
    ...(no && { error: no }),
  });

  console.log(`[peixairada] chat ${session.id}: ${no ? `not picked up — ${no}` : `picked up, cut off (${pick.cut})`}`);
  if (no) queueNotify(session, 'reply');
  schedulePush(session);
  sayLoops();
}

function tick() {
  const now = Date.now();
  const slept = ticked && now - ticked > GAP_MS;

  ticked = now;

  for (const [id, pick] of [...picks]) {
    const session = sessions.get(id);

    if (!session) picks.delete(id);
    else if (!stands(session, pick)) {
      drop(session, pick);
      if (session.stopped?.at === pick.mark && !reachable(session)) queueNotify(session, 'reply'); // cut off still, and yours
    } else if (!on() || loopRules().paused) {
      drop(session, pick);
      queueNotify(session, 'reply');
    } else if (slept && pick.goes) {
      pick.goes = 0;
      schedulePush(session);
    } else if (pick.goes) {
      if (pick.goes <= now) void goOn(session, pick);
    } else if (!pick.asking && now - pick.asked >= ASK_MS && (pick.cut !== 'slept' || touchedSince(pick.seen))) {
      pick.asking = true;

      void reached().then(is => {
        Object.assign(pick, { asking: false, asked: Date.now(), goes: is ? Date.now() + HOLD_MS : 0 });
        if (is) schedulePush(session);
      });
    }
  }

  if (!picks.size) {
    clearInterval(timer);
    timer = null;
    ticked = 0;
  }
}

/** A turn ended on an error (the fold), or well: one the Mac cut off is picked up. */
export function turnOver(session) {
  const { stopped } = session;

  if (!stopped) return void tries.delete(session.id);
  if (!stopped.cut || !on() || loopRules().paused || (tries.get(session.id) || 0) >= TRIES) return;
  if (hiddenRun(session.id) || startedByClaude(session.id) || isRemoved(session)) return;
  if (!reachable(session)) return; // its error calls you, as any

  picks.set(session.id, {
    id: randomUUID(),
    mark: stopped.at,
    cut: stopped.cut,
    seen: Date.now(),
    goes: 0,
    asked: 0,
    asking: false,
  });

  timer ||= setInterval(tick, Math.min(TICK_MS, HOLD_MS));
}

/** Whether the board is about to pick a chat up: its error calls nobody. */
export const pickingUp = session => picks.get(session.id)?.mark === session.stopped?.at && picks.has(session.id);

/** For the chat's foot: a reply cut off and not gone on with, and when it is picked up — `goes`, or what that waits for. */
export function cutSaid(session) {
  const { stopped } = session;

  if (!stopped?.cut || left.get(session.id) === stopped.at || statusOf(session) !== 'idle' || !drawerOf(session)) {
    return null;
  }

  const pick = picks.get(session.id);

  return {
    why: stopped.cut,
    at: stopped.at,
    ...(pick && { waits: true }),
    ...(pick?.goes && { goes: new Date(pick.goes).toISOString() }),
  };
}

/** Your word on it: go on now, or not. Answers why it could not. */
export async function pickUp(session, { go, at }) {
  if (session.stopped?.at !== at || !session.stopped.cut) return 'the chat went on since';
  picks.delete(session.id);
  tries.delete(session.id);
  const no = go ? (await sayTo(session, 'continue')).error : null;

  if (!no) left.set(session.id, at);
  schedulePush(session);
  return no || null;
}
