// A goal at work (2026-12-29): one chat holds the whole, and each part that ends in a PR or may ask you is a chat of its
// own. **Claude says what, the board says how far**: the aim, the parts, the decisions and the reports are Claude's to
// write (tools.mjs); where each part stands is read here, off its chat and GitHub, and never off what a Claude says of it.
//   · What starts: nothing before you press Start. Then the parts that wait for none, `width` at once; the others as a
//     place comes free and what they wait for is merged. What starts by itself obeys the limits every loop does (holdOf);
//     what your press starts does not. A part whose turn stopped short keeps its place, and is yours to tell to go on; one
//     stopped on the plan's limit holds the whole goal till that is back (limitOf).
//   · Where: the folder its plan names; in a git checkout, a worktree of its own there, on its own branch.
//   · What wakes the main chat: a report, a part that stopped without one, a decision made in a part's chat, once
//     SETTLE_MS passed with none more; never a merge, a check or a part that started. Marked as the board's (lookText).
//   · Cleared, the chat goes on under a new id, and the goal with it: the new one is told the sheet (carryGoal).
// A main chat ticked done or deleted holds its goal still: nothing starts, and its parts are cards of their own again.
import { randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
import { checkoutOf, isDir, rootFolders } from '../folders.mjs';
import { gitTopOf } from '../drift.mjs';
import { linksOf, placeholder } from '../links.mjs';
import { holdOf } from '../loops/engine.mjs';
import { mergedAtOf } from '../prs/ledger.mjs';
import { shownPr } from '../prs/refs.mjs';
import { prStatus, queuePr } from '../prs/status.mjs';
import { ownWork } from '../prs/ties.mjs';
import { goalNotify } from '../notify.mjs';
import { closingOf, homeOf, nameOf, statusOf } from '../sessions.mjs';
import { expandHome, tildePath } from '../setup.mjs';
import { endSnooze } from '../snooze.mjs';
import { broadcast, overhear } from '../sse.mjs';
import {
  doneMarks,
  indexing,
  inHold,
  isDone,
  isRemoved,
  removedMarks,
  saveState,
  sessions,
  titles,
} from '../state.mjs';
import { claudeTrusts } from '../terminals/launchers.mjs';
import { cannotSay, drawerOf, sayTo } from '../terminals/say.mjs';
import { spawnTerm } from '../terminals/spawn.mjs';
import { lookText, typedText } from '../transcript/text.mjs';
import { whom } from '../waits.mjs';
import { ensureWorktree } from '../worktrees.mjs';
import {
  afterSaid,
  backAt,
  briefText,
  cutPart,
  freshText,
  goesOnText,
  limitSaid,
  newsText,
  notTold,
  partOf,
  sheetText,
  stopSaid,
  takenText,
  tellText,
  waitsFor,
  WIDTH_MAX,
} from './model.mjs';
import { goalOf, goals, goalsWhyNot, openGoals, saveGoal } from './store.mjs';

/** @typedef {import('./model.mjs').Goal} Goal @typedef {import('./model.mjs').Part} Part */

export const GOAL_TICK_MS = Number(process.env.GOAL_TICK_MS || 5000);
const SETTLE_MS = Number(process.env.GOAL_SETTLE_MS || 60_000); // several reports, one waking; a report's PR, found
const STUCK_MS = Number(process.env.GOAL_STUCK_MS || 5 * 60_000); // a turn over that long, with nothing to show for it
const GOAL_PR_MS = Number(process.env.GOAL_PR_MS || 60_000);
const TRUST_MS = Number(process.env.GOAL_TRUST_MS || 10_000); // what a claude has to be up before it is taken to ask
const AGAIN_MS = 60_000; // after a start or a word that failed
const LOOK_MS = Number(process.env.GOAL_LOOK_MS || 10 * 60_000); // a sheet left that long is looked at anew
const FRESH_MS = 10 * 60_000; // how long a cleared chat may still be told the sheet
const NEWS_MS = 60 * 60_000; // a goal whose last part was done before that is no news: the board has just learnt to say so
const MOVES_MAX = 120;
const GOALS = { id: 'goals', do: 'goal' };

const iso = (ms = Date.now()) => new Date(ms).toISOString();
const msOf = time => Date.parse(time || '') || 0;

// ---- where a part stands ---------------------------------------------------------------------------------------------------

const isOpen = pr => ['open', 'draft'].includes(pr.state || '');

/** Whether a PR was over before the part began: named in its brief, or left on the branch its checkout stood on. */
function behind(pr, part) {
  if (!pr.state || isOpen(pr)) return false;
  const when = msOf(mergedAtOf(pr.url)) || msOf(prStatus.get(pr.url)?.updated);

  return !!part.had?.includes(pr.url) || (!!when && when < msOf(part.at));
}

/** The PRs that are a part's own, the open ones first: what its chat opened, and had opened before a /clear (`kept`).
 *  Never one it only named, reviewed or pushed to: what waits for the part begins on the merge of these. */
function prsOf(session, part) {
  const own = ownWork(session?.prs || []).filter(pr => pr.tie === 'owns' && shownPr(pr));

  const kept = (part.kept || [])
    .filter(({ url }) => !own.some(pr => pr.url === url))
    .map(pr => ({ ...pr, state: prStatus.get(pr.url)?.state || null }));

  return [...own, ...kept]
    .filter(pr => !behind(pr, part))
    .sort((left, right) => Number(isOpen(right)) - Number(isOpen(left)));
}

/** A question its last reply ended on and you did not answer, however long ago: a part is not over with one. */
const leftAsking = session => !!session.closing && !(session.lastUserAt > session.lastReplyAt);

/** How a part's last turn stopped short, or null. Not one let wrap up on a limit that reported its part done in it. */
const stopOf = (session, part) =>
  session.stopped &&
  !part.landed &&
  !(session.stopped.kind === 'wrap_up' && part.report?.finished && part.report.at > (session.turnFrom || ''))
    ? session.stopped
    : null;

/** The plan's limit a chat of the goal stopped on, till it is back: another begun meanwhile would stop on its first word.
 *  Over sooner where a turn that began after it ended well. */
function limitOf(goal, now = Date.now()) {
  const chats = [goal.chat, ...goal.parts.filter(part => part.st === 'on').map(part => part.chat)]
    .map(id => sessions.get(id))
    .filter(Boolean);

  const well = chats.filter(({ stopped, turnFrom, lastReplyAt }) => !stopped && turnFrom && lastReplyAt > turnFrom);
  const passed = Math.max(0, ...well.map(({ turnFrom }) => msOf(turnFrom)));

  const [last] = chats
    .map(({ stopped }) => stopped)
    .filter(stop => stop?.why === 'limit' && msOf(stop.at) > passed && backAt(stop) > now)
    .sort((left, right) => backAt(right) - backAt(left));

  return last || null;
}

/** Whether a part's Claude stands at Claude Code's own first question, whether to trust the folder: it is in no registry
 *  till that is answered, and only its screen says it. The plan's folder is asked about: a worktree is as trusted. */
const asksTrust = (session, part) =>
  !session.lastReplyAt &&
  !session.alive &&
  !!part.folder &&
  Date.now() - msOf(part.at) > TRUST_MS &&
  !!drawerOf(session) &&
  !claudeTrusts(part.folder);

/** Whether a part of the plan waits for this one. */
const waitedFor = (goal, part) =>
  goal.parts.some(other => (other.st === 'wait' || other.st === 'plan') && other.after.includes(part.n));

const prBrief = pr => ({ url: pr.url, label: pr.label, state: pr.state || null });

/** What the board can see of a report for itself: its PR, and its checks. */
export function seenOf(part) {
  const session = sessions.get(part.chat);
  const [pr] = prsOf(session, part);

  if (!pr) return 'no PR of this chat';
  const checks = { pass: 'checks green', fail: 'checks red', pending: 'checks running' }[prStatus.get(pr.url)?.checks];

  return [`${pr.label} ${pr.state || 'not read yet'}`, isOpen(pr) && checks].filter(Boolean).join(', ');
}

const STEP_SAID = {
  reply: 'its PR has a word for you',
  fix: 'its PR wants a fix',
  review: 'its PR wants your review',
  merge: 'ready to merge',
  draft: 'a draft, for you to look at',
};

/** Whose move a part is. `k`: `plan`, `cut`, `wait` (for a part, or its turn), `ask` (you, by a question), `yours`,
 *  `work` (Claude's), `others`, `over`. `at`: since when, where it is known. `lost`: nothing more comes of its chat by
 *  itself, so it can be begun again or left out. `stopped`: its turn stopped short, and goes on at a word of yours.
 *  `trust`: its question is on its screen alone.
 *  @param {Goal} goal @param {Part} part
 *  @returns {{ k: string, said: string, at?: string | null, prs?: any[], seen?: string, lost?: boolean, stopped?: boolean, trust?: boolean }} */
export function moveOf(goal, part) {
  if (part.st === 'plan' || part.st === 'cut') return { k: part.st, said: '' };

  if (part.st === 'wait') {
    const after = afterSaid(goal, part);

    return { k: part.error ? 'yours' : 'wait', said: part.error || after || goal.hold || 'waits for a free place' };
  }

  const session = sessions.get(part.chat);

  if (!session || isRemoved(session)) {
    return part.landed
      ? { k: 'over', said: 'done', at: part.landed }
      : { k: 'yours', said: 'its chat is gone', lost: true };
  }

  const prs = prsOf(session, part).map(prBrief);
  const status = statusOf(session);
  const seen = part.report ? seenOf(part) : undefined;
  const more = { prs, seen };

  if (status === 'needs-input') {
    const at = session.live?.status === 'waiting' && session.live.statusAt; // when it stopped on it, by the registry

    return { k: 'ask', said: 'asks you', at: at ? iso(at) : session.statusSince, ...more };
  }

  // before what its agents are at: it asks you while they work
  if (closingOf(session, status)) {
    return { k: 'ask', said: 'asks you', at: session.closingAt || session.lastReplyAt, ...more };
  }

  if (status === 'working') return { k: 'work', said: 'at work', at: session.statusSince || part.at, ...more };

  if (asksTrust(session, part)) {
    return { k: 'ask', said: 'Claude Code asks whether to trust the folder', at: part.at, ...more, trust: true };
  }

  const stop = stopOf(session, part);

  if (stop) return { k: 'yours', said: stopSaid(stop), at: stop.at, ...more, lost: true, stopped: true };
  const [open] = prs.filter(isOpen);

  if (open) {
    const known = prStatus.get(open.url);
    const step = known?.step?.k;

    if (step === 'wait') {
      return { k: 'others', said: `waits on ${whom(known).join(' and ')}`, at: known.updated, ...more };
    }

    return {
      ...{ k: 'yours', said: STEP_SAID[step] || 'its PR is open', at: known?.updated || session.lastReplyAt },
      ...more,
    };
  }

  if (part.landed) {
    const merged = prs.some(pr => pr.state === 'merged');

    return { k: 'over', said: merged ? 'merged' : 'done', at: part.landed, ...more };
  }

  if (!session.lastReplyAt && Date.now() - Math.max(msOf(part.at), part.asked || 0) < STUCK_MS) {
    return { k: 'work', said: 'starts', at: part.at, ...more };
  }

  // after a restart GitHub has not answered yet: it is where it was
  if (prs.some(pr => !pr.state)) {
    return { k: part.was === 'others' ? 'others' : 'yours', said: 'its PR is not read yet', ...more };
  }

  const said =
    part.stuck ||
    (part.report && !part.report.finished && 'can go no further') ||
    (part.report && !prs.length && waitedFor(goal, part) && 'says it is done, with no PR to see') ||
    'its turn is over';

  return { k: 'yours', said, at: session.lastReplyAt, ...more, lost: !!part.stuck };
}

/** Whether a part has a place among those at work: Claude is at it, or stopped, on a question of its own or short. One that
 *  is over has none for the words it ended on, only while its Claude is up to something. */
function hasPlace(goal, part) {
  if (part.st !== 'on') return false;
  const { k: kind, stopped } = moveOf(goal, part);

  if (part.landed && kind === 'ask') return ['working', 'needs-input'].includes(statusOf(sessions.get(part.chat)));
  return !!stopped || kind === 'work' || kind === 'ask';
}

/** The goal's own chat, while it is one that can hold it. */
const mainOf = goal => {
  const main = sessions.get(goal.chat);

  return main && !isRemoved(main) && !isDone(main) ? main : null;
};

/** Whether a chat is a part drawn on its goal's card, and not a card of its own. */
export const foldedIn = id => {
  const at = goalOf(id);

  return at?.part && mainOf(at.goal) ? at.goal : null;
};

// ---- what the page is told ---------------------------------------------------------------------------------------------------

export function goalSaid(goal) {
  return {
    ...{ id: goal.id, chat: goal.chat, aim: goal.aim, doneWhen: goal.doneWhen, at: goal.at, planAt: goal.planAt },
    ...{ width: goal.width, since: goal.since, hold: goal.hold || null, still: !mainOf(goal) },
    ...{ reached: goal.reached || null, seen: !!goal.seen },
    parts: goal.parts.map(part => ({
      ...{ n: part.n, title: part.title, folder: part.folder ? tildePath(part.folder) : null, chat: part.chat || null },
      ...{ brief: part.st === 'on' ? '' : part.brief, doneWhen: part.doneWhen, after: part.after, at: part.at || null },
      ...{ why: part.why || '', report: part.report || null, move: moveOf(goal, part) },
      told: part.st !== 'on' || !!part.told,
      again: !!part.brief, // whether there is a brief to begin it anew with
    })),
    decisions: goal.decisions.map(one => ({ ...one, notTold: notTold(goal, one).map(part => part.n) })),
    moves: goal.since ? goal.moves.filter(move => move.at > goal.since) : [],
  };
}

export const goalsSaid = () => openGoals().map(goalSaid);

let told = '';

/** The pages told, once what they would read has changed. */
function tell() {
  const said = goalsSaid();
  const now = JSON.stringify(said);

  if (now === told) return;
  told = now;
  broadcast('goals', { goals: said });
}

/** A goal changed: kept, and told. */
export function changed(goal) {
  saveGoal(goal);
  tell();
}

export const noted = (goal, part, said, at = iso()) => {
  const num = part?.n ?? 0;

  goal.moves = [...goal.moves.filter(one => one.n !== num || one.said !== said), { at, n: num, said }].slice(
    -MOVES_MAX,
  ); // once: the last time
};

/** A part something is to be thought about: the main chat hears of it with the rest. */
export function owe(goal, kind, num) {
  goal.owed = [...goal.owed.filter(one => one.k !== kind || one.n !== num), { k: kind, n: num, at: iso() }];
}

// ---- starting a part ---------------------------------------------------------------------------------------------------------

/** A folder of a plan's as a path: as it is written, or by the name a folder of the board's roots has. */
export function folderNamed(name) {
  const said = expandHome(name);

  if (said.startsWith('/')) return isDir(said) ? said : null;
  const found = rootFolders().filter(folder => folder.name === said.replace(/^.*\//, ''));

  return found.length === 1 ? (found[0].dir ?? null) : null;
}

const real = path => {
  try {
    return realpathSync(path);
  } catch {
    return path; // gone since: the start says so
  }
};

/** The folder a part's chat starts in: a worktree of its own, never the checkout, whose branch and edits are yours; with no
 *  git there, the folder itself. One made for a start that came to nothing is taken again (`place`). */
async function placeFor(part) {
  if (part.place && isDir(part.place.cwd)) return part.place;
  const top = checkoutOf(part.folder) && real(gitTopOf(part.folder) || part.folder);

  if (!top) return { cwd: part.folder, tree: null };

  for (let suffix = 1; suffix < 6; suffix++) {
    const branch = suffix === 1 ? part.branch : `${part.branch}-${suffix}`;
    const made = await ensureWorktree({ cwd: part.folder, branch, fresh: true });

    if (made.out) continue; // its `path` is whoever's has the branch
    if (!made.path) throw new Error(made.error);
    const inside = join(made.path, relative(top, real(part.folder))); // a package of the repo, in its own tree

    part.place = { cwd: isDir(inside) ? inside : made.path, tree: branch };
    return part.place;
  }

  throw new Error(`the branch ${part.branch} is out in other worktrees`);
}

const starting = new Set(); // `<goal> <part>`, one start of each at a time

/** A part begun: its chat, in its folder, on the brief the board writes. Why it did not, or null.
 *  @param {Goal} goal @param {Part} part @param {string} why */
export async function startPart(goal, part, why) {
  const key = `${goal.id} ${part.n}`;

  if (starting.has(key) || part.st === 'on') return null;
  starting.add(key);
  const id = randomUUID();
  const held = !!mainOf(goal);

  try {
    const { cwd, tree } = await placeFor(part);

    // a tree takes its time to make: what you did meanwhile stands
    const no = goal.over
      ? 'the goal has ended'
      : part.st !== 'wait' || !goal.parts.includes(part)
        ? 'the plan has changed'
        : held && !mainOf(goal) && 'the goal’s chat is done';

    if (no) return no;
    const size = drawerOf(sessions.get(goal.chat) || { id: goal.chat });

    const built = part.after
      .map(num => partOf(goal, num))
      .filter(Boolean)
      .map(({ title, report, prs }) => ({ title, report, prs: prs || [] }));

    // its chat is the part's before any page hears of it: never a card of its own for a moment
    Object.assign(part, { st: 'on', chat: id, tree, at: iso(), why, told: iso(), error: null, was: 'work' });
    placeholder(id, cwd);
    titles[id] = part.title; // its first words are the board's, and name nothing
    changed(goal);

    const spawned = await spawnTerm({
      ...{ cwd, newId: id, cols: size?.cols, rows: size?.rows },
      prompt: typedText(briefText(goal, part, { tree, built }), `a part of a goal, ${why}`),
    });

    if (spawned.code !== 201) throw new Error(spawned.error || 'its chat did not start');
    part.place = null;
    noted(goal, part, `${part.title} started: ${why}`);
    saveState();
    console.log(`[peixairada] goal ${goal.id}: part ${part.n} started in ${tildePath(cwd)}, ${why}`);
    return null;
  } catch (error) {
    sessions.delete(id);
    delete titles[id];
    Object.assign(part, { st: 'wait', chat: undefined, error: error.message, again: Date.now() + AGAIN_MS });
    console.error(`[peixairada] goal ${goal.id}: part ${part.n} did not start: ${error.message}`);
    return error.message;
  } finally {
    starting.delete(key);
    changed(goal);
  }
}

/** Why a part that waited starts now, in words. */
function whyNow(goal, part) {
  const merged = part.after.map(num => partOf(goal, num)).filter(other => other && other.st !== 'cut');
  const [last] = merged.toSorted((left, right) => msOf(right.landed) - msOf(left.landed));

  return last ? `${last.title} is ${last.prs?.length ? 'merged' : 'done'}` : 'a place came free';
}

const beginning = new Set(); // goals whose plan is being started by your press: the clock leaves them to it

/** The parts that can start, as many as there are places: at your press, or by the clock. */
async function startDue(goal, pressed = false) {
  if (!mainOf(goal) || (beginning.has(goal.id) && !pressed)) return;
  const due = goal.parts.filter(part => part.st === 'wait' && !waitsFor(goal, part).length);

  if (!due.length) {
    goal.hold = null;
    return;
  }

  for (const part of due) {
    if (goal.over || !mainOf(goal)) break; // ended, or ticked done, while the one before it began
    const limit = limitOf(goal); // …or that one stopped on it
    const hold = limit ? limitSaid(limit) : pressed ? null : holdOf(GOALS, Date.now())?.said;

    goal.hold = hold ? `held: ${hold}` : null;
    if (hold) return;
    if (goal.parts.filter(one => hasPlace(goal, one)).length >= goal.width) break;
    if (part.st !== 'wait' || (!pressed && (part.again || 0) > Date.now())) continue;
    await startPart(goal, part, pressed ? 'you started the plan' : whyNow(goal, part));
  }
}

// ---- your presses ------------------------------------------------------------------------------------------------------------

/** The plan as you left it, begun: `cut`, the parts you unticked. */
export async function startPlan(goal, cut = []) {
  for (const part of goal.parts) {
    if (part.st !== 'plan') continue;
    if (cut.includes(part.n)) cutPart(goal, part);
    else part.st = 'wait';
  }

  changed(goal);
  beginning.add(goal.id);

  try {
    await startDue(goal, true);
  } finally {
    beginning.delete(goal.id);
  }

  changed(goal);
}

/** A part whose chat came to nothing let go of it: that one is a chat of its own again. */
const letGo = part =>
  Object.assign(part, {
    ...{ chat: undefined, tree: null, report: null, stuck: null, landed: null, fresh: null, error: null, was: '' },
    ...{ prs: [], kept: [], had: [] },
  });

/** Why a press on one part came to nothing, or null. `does`: `start`, whatever it waits for, or again; `cut`; `over`,
 *  done with no PR the board could see merged. */
export async function pressPart(goal, part, does) {
  const lost = part.st === 'on' && !!moveOf(goal, part).lost;

  if (does === 'start') {
    if (part.st === 'on' && !lost) return 'it is at work already';
    if (!part.brief) return 'there is no brief to begin it with: it was a chat of yours';
    if (lost) letGo(part);
    part.st = 'wait';
    return startPart(goal, part, lost ? 'you started it again' : 'you started it');
  }

  if (does === 'cut') {
    if (part.st === 'on' && !lost) return 'a chat has it: end that one instead';
    if (lost) letGo(part);
    cutPart(goal, part);
  } else if (does === 'over') {
    if (part.st !== 'on') return 'it has not begun';
    land(goal, part);
    part.byYou = true;
  } else return 'start, cut or over';

  changed(goal);
  return null;
}

export function setWidth(goal, width) {
  goal.width = Math.min(WIDTH_MAX, Math.max(1, Math.round(Number(width)) || 1));
  changed(goal);
  void goalTick();
}

/** You look at the sheet: `since` is when you last did, and stays while you do. */
export function lookedAt(goal, now = Date.now()) {
  if (now - msOf(goal.lookedAt) > LOOK_MS) goal.since = goal.lookedAt;
  goal.lookedAt = iso(now);
  changed(goal);
}

/** A decision told to the parts at work that began before it, each as your own words. Whom it did not reach, and why. */
export async function tellDecision(goal, decision) {
  const failed = [];

  for (const part of notTold(goal, decision)) {
    const session = sessions.get(part.chat);

    const error = !session
      ? 'its chat is gone'
      : cannotSay(session) || (await sayTo(session, tellText([decision]))).error;

    if (error) failed.push(`${part.title}: ${error}`);
    else decision.toldTo.push(part.n);
  }

  changed(goal);
  return failed;
}

/** A chat there is, made a part: it keeps its past, and is told once it runs here. */
export async function takeChat(goal, session, title) {
  if (goalOf(session.id)) return 'it is in a goal already';
  const at = iso();
  const over = session.prs.filter(pr => pr.state && !isOpen(pr)).map(pr => pr.url); // behind it: none lands this part

  /** @type {Part} */
  const part = {
    n: goal.parts.reduce((most, one) => Math.max(most, one.n), 0) + 1,
    ...{ title: title.slice(0, 80), folder: homeOf(session) || '', branch: '', brief: '', doneWhen: '', after: [] },
    ...{ st: 'on', chat: session.id, at, why: 'taken in', told: '', was: 'work', had: over },
  };

  part.prs = prsOf(session, part).map(pr => pr.url);

  goal.parts.push(part);
  noted(goal, part, `${part.title} was taken in`);
  changed(goal);
  return drawerOf(session) ? tellTaken(goal, part) : null;
}

const BEGIN =
  'make this a goal: lay out what is still open here in parts with goal_plan. Leave out what is done, and what only reads. I read the plan before anything starts';

/** Those words typed into a chat, at your press. Why they were not, or null. */
export async function beginGoal(session) {
  const no = goalsWhyNot();
  const term = drawerOf(session);

  if (no) return no;
  if (goalOf(session.id)) return 'it is in a goal already';
  if (term && !term.modHeard) return 'its Claude was started without the board’s tools: end it, and resume it here';
  if (statusOf(session) !== 'idle' && term) return 'it is at work, or asks you something';
  return (await sayTo(session, BEGIN, { lands: true })).error || null;
}

/** What a chat taken in is told, at your press. Why it was not, or null. */
export async function tellTaken(goal, part) {
  const session = sessions.get(part.chat);
  const why = !session ? 'its chat is gone' : cannotSay(session) || (await sayTo(session, takenText(goal, part))).error;

  if (!why) part.told = iso();
  changed(goal);
  return why || null;
}

export function endGoal(goal, by = 'you') {
  goal.over = { at: iso(), by };
  changed(goal);
  goals.delete(goal.id);
}

// ---- the clock's turn --------------------------------------------------------------------------------------------------------

function land(goal, part) {
  part.landed = iso();
  part.stuck = null;
  part.prs = prsOf(sessions.get(part.chat), part).map(pr => pr.url);
  if (goal.parts.every(one => one.st === 'cut' || one.landed)) owe(goal, 'all', 0);
}

/** Whether you ticked a part's chat done since it became one. Not a chat you deleted, nor one that went on in another, which
 *  the board ticks. */
const ticked = ({ id }, part) =>
  isDone(sessions.get(id)) &&
  doneMarks[id] > (part.at || '') &&
  doneMarks[id] !== removedMarks[id] &&
  !linksOf(id)?.some(({ k: kind, dir }) => dir === 'out' && (kind === 'continued' || kind === 'fold'));

const SAID = {
  ask: ({ title }) => `${title} asks you`,
  others: ({ title }, { prs }) => `${title}: ${prs[0]?.label || 'its PR'} is with its reviewers`,
  over: ({ title }, { prs, said }) => `${title} is ${said}${prs?.[0] ? `, ${prs[0].label}` : ''}`,
};

/** One part looked at: whether it landed, whether it stopped for nothing, and what moved since the last look. */
function tend(goal, part, now) {
  if (part.st !== 'on') return false;
  const session = sessions.get(part.chat);

  if (!session) return false;
  const had = JSON.stringify([part.landed, part.stuck, part.was, part.prs]);
  const prs = prsOf(session, part);

  // a merge something waits for is looked for by the minute; the others as every chat's are
  const waited = goal.parts.some(other => other.st === 'wait' && other.after.includes(part.n));

  for (const pr of prs) if (!prStatus.has(pr.url) || (waited && isOpen(pr))) queuePr(pr.url, GOAL_PR_MS);
  const urls = prs.map(pr => pr.url);
  const idle = !['working', 'needs-input'].includes(statusOf(session)) && !leftAsking(session);
  const read = prs.every(pr => pr.state); // after a restart the merged ones are known first
  const merged = read && prs.some(pr => pr.state === 'merged') && !prs.some(isOpen);
  const shut = read && prs.length && prs.every(pr => pr.state === 'closed');

  // over, and there is an open PR of its own after all: it is that one's now; not where you said it is done
  if (part.landed && !part.byYou && prs.some(isOpen)) part.landed = null;

  // a report with no PR ends it a moment late: GitHub may not have answered yet for the one it just opened. Where another
  // waits for it that is yours to say: what begins by itself begins on a merge
  const bare = part.report?.finished && !prs.length && !waitedFor(goal, part) && now - msOf(part.report.at) > SETTLE_MS;

  // merged as it was at work, it is over all the same: what waits for it needs its code, not its last words
  if (!part.landed && (merged || (bare && idle))) land(goal, part);

  // your ✓ on its chat is your word that it is done, once it can be taken back no more; with a PR open that one says it
  const yours = ticked(session, part);

  if (yours && !part.landed && read && !prs.some(isOpen) && !inHold(session.id)) {
    land(goal, part);
    part.byYou = true;
  }

  const trust = asksTrust(session, part);

  if (trust) part.asked = now; // its brief reaches it at your answer, and its time counts from there

  // one taken in and told nothing owes nobody a report; one just told, or cleared, has its time from then. One whose turn
  // stopped short is yours to tell to go on: its alert called you, and the main chat has nothing to think about
  const from = Math.max(msOf(part.at), msOf(part.told), part.fresh || 0, part.asked || 0);
  const over = Math.max(msOf(session.lastReplyAt), from);

  const owes = idle && !!part.told && !part.report && !prs.length && !part.landed;
  const quiet = owes && !yours && !trust && !stopOf(session, part);

  const halted =
    (idle && shut && !part.landed && 'its PR was closed, not merged') ||
    (quiet && now - over > STUCK_MS && `its ${session.alive ? 'turn' : 'claude'} ended with no report`);

  if (halted) {
    if (!part.stuck) owe(goal, 'stuck', part.n);
    part.stuck ||= halted;
  } else if (!quiet) part.stuck = null;

  const move = moveOf(goal, part);
  const opened = urls.find(url => !(part.prs || []).includes(url));

  if (opened && !part.landed) {
    const pr = prs.find(one => one.url === opened);

    noted(goal, part, `${part.title} opened ${pr.label}`);
  }

  part.prs = urls;
  if (move.k !== part.was && SAID[move.k]) noted(goal, part, SAID[move.k](part, move));
  if (move.k === 'ask' && part.was !== 'ask' && (!idle || trust) && mainOf(goal)) endSnooze(mainOf(goal)); // as one of its own would
  part.was = move.k;
  return JSON.stringify([part.landed, part.stuck, part.was, part.prs]) !== had;
}

/** A goal is reached once every part of it is over, and said so then, to you: a chat of one at work again does not undo
 *  it, a part that is not over any more does. Whether that changed. */
function reach(goal, now) {
  const parts = goal.parts.filter(part => part.st !== 'cut');
  const main = mainOf(goal);

  if (goal.reached) {
    if (parts.length && parts.every(part => part.landed)) return false;
    goal.reached = null;
    return true;
  }

  if (!main || !parts.length || !parts.every(part => moveOf(goal, part).k === 'over')) return false;
  const last = Math.max(...parts.map(part => msOf(part.landed)));

  Object.assign(goal, { reached: iso(now), seen: now - last > NEWS_MS });
  if (!goal.seen) goalNotify(main, goal.aim, parts.length);
  console.log(`[peixairada] goal ${goal.id}: reached, ${parts.length} parts`);
  return true;
}

/** Its chat open in front of you, and it reached: seen. */
export function reachSeen(goal) {
  if (!goal.reached || goal.seen) return;
  goal.seen = true;
  changed(goal);
}

/** The main chat told what there is to think about, once, when it can take it. */
async function wake(goal, now) {
  const main = mainOf(goal);

  if (!main || !goal.owed.length || (goal.again || 0) > now) return;

  if (now - msOf(goal.owed.at(-1).at) < SETTLE_MS || statusOf(main) === 'working' || statusOf(main) === 'needs-input') {
    return;
  }

  if (holdOf(GOALS, now) || limitOf(goal, now) || cannotSay(main)) return;
  const owed = goal.owed.filter(({ k, n }) => k !== 'stuck' || partOf(goal, n)?.stuck); // it went on since

  if (!owed.length) {
    goal.owed = [];
    return void changed(goal);
  }

  const { words, why } = newsText(goal, owed, seenOf);

  goal.owed = [];
  const { error } = await sayTo(main, lookText(words, why));

  if (error) {
    goal.owed = [...owed, ...goal.owed];
    goal.again = Date.now() + AGAIN_MS; // a draft of yours in it, a question up: said again later
  }

  changed(goal);
}

/** A chat begun anew by a /clear, told what it holds: before a word of yours, or not at all. */
async function freshen(goal, holds, chat, text) {
  const session = sessions.get(chat);

  if (!holds.fresh || !session) return;
  const late = Date.now() - holds.fresh > FRESH_MS;

  if (late || session.lastUserAt || session.typed) {
    holds.fresh = null;
    return void changed(goal);
  }

  if (!drawerOf(session)) return;
  const { error } = await sayTo(session, typedText(text(), 'this chat was cleared, and its goal goes on'));

  if (!error) {
    holds.fresh = null;
    if (holds !== goal) holds.told = iso(); // the decisions so far were in it
  }

  changed(goal);
}

let ticking = false;
let again = false;

/** Every open goal looked at, one look at a time. */
export async function goalTick(now = Date.now()) {
  if (indexing || !openGoals().length) return;

  if (ticking) {
    again = true;
    return;
  }

  ticking = true;

  try {
    for (const goal of openGoals()) {
      try {
        const moved = goal.parts.map(part => tend(goal, part, now)).includes(true);

        if (reach(goal, now) || moved) saveGoal(goal);
        await freshen(goal, goal, goal.chat, () => freshText(sheetText(goal, part => moveOf(goal, part))));

        for (const part of goal.parts) {
          if (part.fresh) {
            await freshen(goal, part, part.chat, () => goesOnText(goal, part));
          }
        }

        await startDue(goal);
        await wake(goal, now);
      } catch (error) {
        console.error(`[peixairada] goal ${goal.id}: ${error.message}`);
      }
    }

    tell();
  } finally {
    ticking = false;
  }

  if (again) {
    again = false;
    soon();
  }
}

let timer = null;

function soon() {
  clearTimeout(timer);
  timer = setTimeout(goalTick, 250);
  timer.unref();
}

/** A chat of a goal moved: looked at now, not at the clock's next turn. */
export function goalsBoot() {
  overhear.add((event, data) => {
    if (event === 'session' && goals.size && goalOf(data.id)) soon();

    if (event === 'trials') {
      tell();
      soon();
    }
  });

  void goalTick();
}

/** A chat went on under a new id (a /clear): its goal, or its part, goes with it. */
export function carryGoal(from, to) {
  const at = goalOf(from);

  if (!at || goalOf(to)) return;
  const holds = at.part || at.goal;

  // its PRs are its own still; a part that is over is told nothing, or it would begin again
  if (at.part) at.part.kept = prsOf(sessions.get(from), at.part).map(({ url, label }) => ({ url, label }));
  holds.chat = to;
  holds.fresh = at.part?.landed ? null : Date.now();
  // its card is the whole goal's: it goes on under the name it had, not under the board's own words to it
  titles[to] = at.part?.title || (sessions.has(from) && nameOf(sessions.get(from))) || at.goal.aim;
  changed(at.goal);
  soon();
}
