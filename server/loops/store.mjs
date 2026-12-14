// Loops' runs (2026-12-14): what each loop did, kept in the state folder — never under ~/.claude, never in the setup.
//
// <state dir>/loops.json holds every loop's runs, the newest RUNS_KEPT of each, and what the clock keeps of each loop
// (`marks`: where its clock last looked, its failures in a row, whether it is held). Written beside itself and renamed
// over, 0600, as the state file is. A run's diff and a command's output are files of their own in <state dir>/loops/.
// A claude a run starts is a chat on disk (its transcript is Claude Code's), so the board keeps which chats are runs
// (`runOfChat`): hidden from the list until the run lands as one or you continue it, and passed over by the registry
// while it runs (`ownRun`).
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { STATE_FILE } from '../env.mjs';
import { privateDir } from '../key.mjs';

export const LOOPS_FILE = join(dirname(STATE_FILE), 'loops.json');
export const LOOPS_DIR = join(dirname(STATE_FILE), 'loops');
const RUNS_KEPT = 50;

/** @typedef {{ id: string, loop: string, name: string, do?: string, at: string, end?: string, why: string, ok?: boolean,
 *    found?: boolean, said?: string, landed?: string, waits?: boolean, home?: boolean, shown?: boolean,
 *    session?: string, cwd?: string, tree?: string, branch?: string, diff?: object, brief?: object, items?: object[],
 *    error?: string, late?: boolean, report?: string, out?: boolean, chat?: string, draft?: object }} Run */
/** @typedef {{ dueFrom?: number, strikes?: number, held?: string | null, told?: Record<string, number>,
 *    holding?: { why: string, until?: string, said: string } | null }} Mark */

export const store = {
  /** @type {Record<string, Run[]>} loop id → its runs, oldest first */
  runs: {},
  /** @type {Record<string, Mark>} */
  marks: {},
  /** @type {Record<string, { at: string, title: string, words: string, draft: object }>} a chat ticked done with a loop
   *  of its own: Keep it on Home for a day */
  offers: {},
  loaded: false,
};

const byId = new Map(); // run id → run
const byChat = new Map(); // a run's claude's chat id → run id

export const runPids = new Set(); // the claudes and commands a run has going: the registry passes over them

let saveTimer = null;

export function loadStore() {
  store.loaded = true;

  try {
    const read = JSON.parse(readFileSync(LOOPS_FILE, 'utf8'));

    store.runs = read?.runs && typeof read.runs === 'object' ? read.runs : {};
    store.marks = read?.marks && typeof read.marks === 'object' ? read.marks : {};
    store.offers = read?.offers && typeof read.offers === 'object' ? read.offers : {};
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(`[peixairada] ${LOOPS_FILE} not read — ${error.message}`);
  }

  byId.clear();
  byChat.clear();

  for (const runs of Object.values(store.runs)) {
    for (const run of Array.isArray(runs) ? runs : []) {
      // a run the board was stopped in the middle of: it did not finish
      if (!run.end) {
        Object.assign(run, { end: run.at, ok: false, found: false, error: 'the board stopped while it ran' });
      }

      byId.set(run.id, run);
      if (run.session) byChat.set(run.session, run.id);
    }
  }
}

/** Written a moment on: a burst of changes is one write. */
export function saveStore(now = false) {
  clearTimeout(saveTimer);
  if (now) return writeStore();
  saveTimer = setTimeout(writeStore, 300);
}

function writeStore() {
  const tmp = `${LOOPS_FILE}.${process.pid}.tmp`;

  try {
    privateDir(dirname(LOOPS_FILE));
    writeFileSync(tmp, JSON.stringify({ runs: store.runs, marks: store.marks, offers: store.offers }), { mode: 0o600 });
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

  while (runs.length > RUNS_KEPT) {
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

/** A loop gone from the setup: its runs and marks with it. */
export function forgetLoop(loopId) {
  for (const run of store.runs[loopId] || []) {
    byId.delete(run.id);
    if (run.session) byChat.delete(run.session);
    rmSync(join(LOOPS_DIR, `${run.id}.diff`), { force: true });
    rmSync(join(LOOPS_DIR, `${run.id}.out`), { force: true });
  }

  delete store.runs[loopId];
  delete store.marks[loopId];
  saveStore();
}

/** The run a chat is, or null: `{ loop, name, run, shown, waits }`. A run's chat is on the list only once it is
 *  shown; while it waits on you it is what wants you, not a reply. */
export function runOfChat(sessionId) {
  const run = byChat.has(sessionId) ? byId.get(byChat.get(sessionId)) : null;

  return run ? { loop: run.loop, name: run.name, run: run.id, shown: !!run.shown, waits: !!run.waits } : null;
}

/** A run's chat kept off the list: its alerts call nobody. */
export const hiddenRun = sessionId => {
  const run = byChat.has(sessionId) ? byId.get(byChat.get(sessionId)) : null;

  return !!run && !run.shown;
};

/** The registry's entry is a run's own claude, at work. */
export const ownRun = reg =>
  runPids.has(reg.pid) || (byChat.has(reg.sessionId) && !byId.get(byChat.get(reg.sessionId))?.shown);

/** Every run, newest first. */
export const allRuns = () =>
  Object.values(store.runs)
    .flat()
    .sort((left, right) => right.at.localeCompare(left.at));
