// What held the server up (2026-12-25). It answers every page, drawer and poll on one thread, so a piece of work that
// keeps it for long keeps all of them waiting, and nothing said so. The known pieces — a route, a poll, a transcript's
// new lines — are timed by name (`held`); a slow heartbeat of the loop's own finds what has none. One line a minute at
// most in the log, `held up …`, and none where nothing was: a name in it is what to cut into slices or put on a thread.
import { monitorEventLoopDelay } from 'node:perf_hooks';

const STALL_MS = 50; // three frames: from here a key typed in a drawer is felt to wait
const LOOK_MS = 60_000;
const BEAT_MS = 100; // the heartbeat's: a stall reads up to so much shorter than it was; a tenth as often as Node's own costs nothing that shows
const ASLEEP_MS = 5000; // a Mac that slept reads as a stall as long as its sleep
const SLACK = 1.1; // the heartbeat reads a little over the pieces it was behind for: what ran between them

let stalls = new Map(); // a name → how many times, and the longest
let longest = 0; // of the turns' named pieces together, whatever they took
let turn = null; // the loop's own, from its first piece on: { ms, most, name }, what they took, and the longest of them
let inside = null; // the longest piece within the one at work: a poll is many

/** Runs `fn`, and notes under `name` how long it kept the thread: to its return, for an async one its first await. */
export function held(name, fn) {
  const outer = inside;
  const mine = (inside = { name: '', ms: 0 });
  const from = performance.now();

  try {
    return fn();
  } finally {
    const ms = performance.now() - from;
    const said = mine.ms > ms / 2 ? `${name} › ${mine.name}` : name;

    inside = outer;

    if (!outer) {
      note(said, ms);
      ranInTurn(said, ms);
    } else if (ms > outer.ms) Object.assign(outer, { name: said, ms });
  }
}

/** Pieces one after another keep the thread as one does, till the loop turns: slices that let it answer between are not. */
function ranInTurn(name, ms) {
  if (!turn) {
    turn = { ms: 0, most: 0, name: '' };
    setImmediate(endTurn);
  }

  turn.ms += ms;
  if (ms > turn.most) Object.assign(turn, { name, most: ms });
}

function endTurn() {
  if (!turn) return;
  const { ms, most, name } = turn;

  turn = null;
  longest = Math.max(longest, ms);
  if (ms - (most < STALL_MS ? 0 : most) >= STALL_MS) note(`several in a row, the longest ${name}`, ms);
}

function note(name, ms) {
  if (ms < STALL_MS) return;
  const was = stalls.get(name) || { times: 0, ms: 0 };

  stalls.set(name, { times: was.times + 1, ms: Math.max(was.ms, ms) });
}

const BREATH_MS = 8;

/** Work of many small pieces lets the rest be answered: awaited between two, it waits once they had the thread so long. */
export function breather() {
  let from = performance.now();

  return async () => {
    if (performance.now() - from < BREATH_MS) return;
    await new Promise(resolve => setImmediate(resolve));
    from = performance.now();
  };
}

/** A request by its path's words: no id, no name and no query of one. */
export const routeName = (method, path) =>
  `${method} ${path
    .split('/')
    .slice(0, 5)
    .map(part => (/^[a-z-]{0,20}$/.test(part) ? part : '…'))
    .join('/')}`;

/** What held the server up since this was last asked, in words, '' for nothing. `late`: the most the heartbeat was
 *  behind (ms), whoever kept it — more than the named pieces of any turn did, and something without one was at work. */
export function stallWords(late = 0) {
  endTurn();
  const known = [...stalls].sort(([, left], [, right]) => right.ms - left.ms);
  const unnamed = late >= STALL_MS && late > longest * SLACK && late < ASLEEP_MS;

  stalls = new Map();
  longest = 0;

  return [
    ...known.map(
      ([name, { times, ms }]) => `${Math.round(ms)} ms by ${name}${times > 1 ? ` (the longest of ${times})` : ''}`,
    ),
    ...(unnamed ? [`${Math.round(late)} ms by something with no name here`] : []),
  ].join(', ');
}

/** From the boot's end on: the heartbeat, and a look at it a minute. */
export function watchStalls() {
  const beat = monitorEventLoopDelay({ resolution: BEAT_MS });

  stallWords(); // the boot's own
  beat.enable();

  setInterval(() => {
    const words = stallWords(beat.max / 1e6 - BEAT_MS);

    beat.reset();
    if (words) console.log(`[peixairada] held up ${words}`);
  }, LOOK_MS).unref();
}

/** setInterval, each run of it timed by its function's name. One that throws, or whose promise does, is logged — the same
 *  words once — and runs again at its time: no clock ends the server. */
export function every(fn, ms) {
  let said = '';

  return setInterval(async () => {
    try {
      await held(fn.name, fn);
      said = '';
    } catch (error) {
      if (String(error) !== said) console.error(`[peixairada] ${fn.name}:`, error);
      said = String(error);
    }
  }, ms);
}
