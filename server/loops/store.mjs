// Loops' runs (2026-12-14): what each loop did, kept in the state folder — never under ~/.claude, never in the setup.
//
// <state dir>/loops.json holds every loop's runs, the newest RUNS_KEPT of each, and what the clock keeps of each loop
// (`marks`: where its clock last looked, its failures in a row, whether it is held). Written beside itself and renamed
// over, 0600, as the state file is. A run's diff and a command's output are files of their own in <state dir>/loops/.
// A claude a run starts is a chat on disk (its transcript is Claude Code's), so the board keeps which chats are runs
// (`runOfChat`, a goal loop's by its item: `itemChats`): hidden from the list until the run lands as one or you continue it, and passed over by the registry
// while it runs (`ownRun`).
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readKept } from '../../lib/keptfile.mjs';
import { STATE_FILE } from '../env.mjs';
import { privateDir } from '../key.mjs';
import { schedulePush } from '../sse.mjs';
import { sessions } from '../state.mjs';

export const LOOPS_FILE = join(dirname(STATE_FILE), 'loops.json');
export const LOOPS_DIR = join(dirname(STATE_FILE), 'loops');
const RUNS_KEPT = 50;
const ROUNDS_KEPT = 200; // a goal loop's rounds, over every PR of it, and the looks of the chats that wait (waits.mjs)

/** @typedef {{ id: string, loop: string, name: string, do?: string, at: string, end?: string, why: string, ok?: boolean,
 *    found?: boolean, said?: string, landed?: string, sends?: string, waits?: boolean, home?: boolean, shown?: boolean,
 *    session?: string, cwd?: string, tree?: string, branch?: string, diff?: object, brief?: object, items?: object[],
 *    error?: string, late?: boolean, report?: string, out?: boolean, chat?: string, draft?: object, item?: string,
 *    round?: number, tell?: string, url?: string, conflicts?: string[], pid?: number, procStart?: string }} Run */
/** @typedef {{ dueFrom?: number, strikes?: number, held?: string | null, told?: Record<string, number>, tryOne?: number,
 *    again?: { count: number, at: number | null }, holding?: { why: string, until?: string, said: string } | null,
 *    chat?: string }} Mark
 *    `again`: its looks that failed in a row, and when the next is tried */

export const store = {
  /** @type {Record<string, Run[]>} loop id → its runs, oldest first */
  runs: {},
  /** @type {Record<string, Mark>} */
  marks: {},
  /** @type {Record<string, { at: string, title: string, words: string, draft: object }>} a chat ticked done with a loop
   *  of its own: Keep it on Home for a day */
  offers: {},
  /** @type {Record<string, import('./goals/items.mjs').Goal>} a goal loop's id → what it works on, and what it was told */
  goals: {},
  /** @type {import('./model.mjs').Loop[]} the goal loops that end by themselves: the board's to keep, not the setup's */
  once: [],
  /** @type {Record<string, string>} the chats of loops since let go: still off the list, by the loop's name */
  gone: {},
  /** @type {Record<string, { url: string, effort?: string }>} a chat at work that a loop takes as its turn ends */
  handing: {},
  /** @type {Record<string, { n: number, told?: boolean }>} your plain yeses in a row, by what and where (outbox.mjs) */
  yes: {},
  /** @type {Record<string, string>} chat → the reply whose question is yours, whatever yes stands (standing.mjs) */
  left: {},
  /** What you repeat by hand (habits.mjs): the offer that stands, the day of the last, each kind's last time, and what
   *  you said never to. @type {{ now: any, day: number, last: Record<string, number>,
   *    never: { kind: string, words?: string, at: string }[] }} */
  habits: { now: null, day: 0, last: {}, never: [] },
  loaded: false,
};

const byId = new Map(); // run id → run
const byChat = new Map(); // a run's claude's chat id → run id

export const itemChats = new Map(); // a goal loop's chat → { loop, name, item }: one chat an item, through every round

export const runPids = new Set(); // the claudes and commands a run has going: the registry passes over them

let saveTimer = null;
let unread = false; // the file is there and could not be opened (2026-12-31): nothing is saved over it

export function loadStore() {
  store.loaded = true;
  const { value: read, bad, why, ...rest } = readKept(LOOPS_FILE);

  unread = !!rest.unread;

  if (why) {
    console.error(
      `[peixairada] ${LOOPS_FILE} not read (${why}) — ${bad ? `kept as ${bad}, the loops start afresh` : 'left as it is, and nothing of the loops is saved'}`,
    );
  }

  if (read) {
    store.runs = read?.runs && typeof read.runs === 'object' ? read.runs : {};
    store.marks = read?.marks && typeof read.marks === 'object' ? read.marks : {};
    store.offers = read?.offers && typeof read.offers === 'object' ? read.offers : {};
    store.goals = read?.goals && typeof read.goals === 'object' ? read.goals : {};
    store.gone = read?.gone && typeof read.gone === 'object' ? read.gone : {};
    store.handing = read?.handing && typeof read.handing === 'object' ? read.handing : {};
    store.yes = read?.yes && typeof read.yes === 'object' ? read.yes : {};
    store.left = read?.left && typeof read.left === 'object' ? read.left : {};
    store.once = Array.isArray(read?.once) ? read.once : [];
    const { now = null, day = 0, last = {}, never = [] } = read?.habits || {};

    store.habits = { now, day, last, never };
  }

  byId.clear();
  byChat.clear();
  itemChats.clear();

  for (const [loop, goal] of Object.entries(store.goals)) {
    for (const item of goal.items || []) if (item.session) itemChats.set(item.session, { loop, item });
  }

  for (const runs of Object.values(store.runs)) {
    for (const run of Array.isArray(runs) ? runs : []) {
      // a run the board was stopped in the middle of: it did not finish (a goal loop's round goes on without it: adoptRounds)
      if (!run.end && !run.item) {
        Object.assign(run, { end: run.at, ok: false, found: false, error: 'the board stopped while it ran' });
      }

      byId.set(run.id, run);
      if (run.session) byChat.set(run.session, run.id);
    }
  }
}

/** Written a moment on: a burst of changes is one write. */
export function saveStore(now = false) {
  if (now) return writeStore();
  saveTimer ??= setTimeout(writeStore, 300); // never put off by the next change: a loop busy all day is still written
}

function writeStore() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (unread) return;
  const tmp = `${LOOPS_FILE}.${process.pid}.tmp`;

  try {
    privateDir(dirname(LOOPS_FILE));
    const { loaded, ...kept } = store;

    writeFileSync(tmp, JSON.stringify(kept), { mode: 0o600 });
    renameSync(tmp, LOOPS_FILE);
  } catch (error) {
    rmSync(tmp, { force: true });
    console.error(`[peixairada] loops not saved — ${error.message}`);
  }
}

export const runById = id => byId.get(id) || null;
export const runsOf = loopId => store.runs[loopId] || [];
export const markOf = loopId => (store.marks[loopId] ||= {});

/** A run begun: kept, its oldest past RUNS_KEPT let go with their files. */
export function addRun(run) {
  const runs = (store.runs[run.loop] ||= []);

  runs.push(run);
  byId.set(run.id, run);
  if (run.session) byChat.set(run.session, run.id);

  while (runs.length > (run.item || run.do === 'look' ? ROUNDS_KEPT : RUNS_KEPT)) {
    const old = runs.shift();

    byId.delete(old.id);
    if (old.session) byChat.delete(old.session);
    rmSync(join(LOOPS_DIR, `${old.id}.diff`), { force: true });
    rmSync(join(LOOPS_DIR, `${old.id}.out`), { force: true });
  }

  saveStore();
  return run;
}

export function patchRun(run, patch) {
  Object.assign(run, patch);
  if (run.session) byChat.set(run.session, run.id);
  saveStore();
  return run;
}

/** A run that never was: its loop's chat took no words. */
export function dropRun(run) {
  store.runs[run.loop] = runsOf(run.loop).filter(one => one !== run);
  byId.delete(run.id);
  saveStore();
}

/** A loop gone from the setup: its runs and marks with it. */
export function forgetLoop(loopId) {
  for (const run of store.runs[loopId] || []) {
    byId.delete(run.id);
    if (run.session) byChat.delete(run.session);
    rmSync(join(LOOPS_DIR, `${run.id}.diff`), { force: true });
    rmSync(join(LOOPS_DIR, `${run.id}.out`), { force: true });
  }

  for (const item of store.goals[loopId]?.items || []) {
    rmSync(join(LOOPS_DIR, 'work', item.id), { recursive: true, force: true });
    if (!item.session || item.shown) continue;

    if (item.data?.yours) {
      itemChats.delete(item.session);
      if (sessions.get(item.session)) schedulePush(sessions.get(item.session));
      continue; // a chat of yours, lent to it: back on your list
    }

    store.gone[item.session] = item.title || item.key; // what a loop did out of sight does not come into view as it goes
    itemChats.delete(item.session);
  }

  delete store.goals[loopId];
  store.once = store.once.filter(loop => loop.id !== loopId);
  delete store.runs[loopId];
  delete store.marks[loopId];
  saveStore();
}

/** The run a chat is, or null: `{ loop, name, run, shown, waits }`, and `item` for a goal loop's. A run's chat is on the
 *  list only once it is shown; while it waits on you it is what wants you, not a reply — a goal loop's never is: its
 *  question is the loop's own. */
export function runOfChat(sessionId) {
  const kept = itemChats.get(sessionId);

  if (kept) {
    return {
      loop: kept.loop,
      name: kept.item.title,
      run: '',
      item: kept.item.id,
      shown: !!kept.item.shown,
      waits: false,
    };
  }

  if (store.gone[sessionId]) return { loop: '', name: store.gone[sessionId], run: '', shown: false, waits: false };
  const run = byChat.has(sessionId) ? byId.get(byChat.get(sessionId)) : null;

  return run ? { loop: run.loop, name: run.name, run: run.id, shown: !!run.shown, waits: !!run.waits } : null;
}

/** A run's chat kept off the list: its alerts call nobody. */
export const hiddenRun = sessionId => runOfChat(sessionId)?.shown === false;

/** The registry's entry is a run's own claude, at work. A goal loop's chat is its own only by the process the loop
 *  started: one you resumed yourself is live like any other, and the loop waits for it. */
export const ownRun = reg =>
  runPids.has(reg.pid) || (!itemChats.has(reg.sessionId) && !store.gone[reg.sessionId] && hiddenRun(reg.sessionId));

/** Every run, newest first. */
export const allRuns = () =>
  Object.values(store.runs)
    .flat()
    .sort((left, right) => right.at.localeCompare(left.at));
