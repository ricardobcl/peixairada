// The goal loops' clock (2026-12-14): each look finds what is new, each thing found is worked on in rounds, and a round
// ends in a question to you, a wait on someone else, or done. loopsTick calls goalTick for every loop with a goal.
//
// A kind (kindOf) is four answers: `look`, what its clock or its watch finds; `round`, what a round is told and may do;
// `land`, where a round's answer leaves the thing it worked on; `answer`, what the board does once you say. Looks at
// GitHub and git are the board's and free. Looks at Slack are a small claude's, and leave no chat.
//
// At most AT_ONCE rounds at a time, over every loop; the holds of every loop stand (the usage line, the quiet hours,
// the day's cap) — but what your own answer starts is yours, and runs.
import { randomUUID } from 'node:crypto';
import { SCRATCH_DIR } from '../../env.mjs';
import { mkdirSync } from 'node:fs';
import { saveState, sessions, titles } from '../../state.mjs';
import { alertLoop, everyLoop, holdOf, newRunId, sayLoops } from '../engine.mjs';
import { nextDue, whenWords } from '../model.mjs';
import { alwaysFor, intoOutbox, noteYes, sendsOf } from '../outbox.mjs';
import { addRun, allRuns, forgetLoop, markOf, patchRun, runsOf, saveStore, store } from '../store.mjs';
import { chase } from './chase.mjs';
import { deskAlert, deskFix, deskReview } from './desk.mjs';
import { noBox } from './box.mjs';
import { envs } from './envs.mjs';
import { errors } from './errors.mjs';
import { addDrops, addNotes, clearWork, goalOf, itemOf, patchItem, pruneItems, queueRound } from './items.mjs';
import { endsItself, goalFacts, goalSentence, prParts, TEMPLATES } from './kinds.mjs';
import { mine } from './mine.mjs';
import { prNow } from './prs.mjs';
import { rebased } from './rebase.mjs';
import { onePr, repoPrsKind, slackPrs } from './reviews.mjs';
import { adoptRound, runRound, stopRound } from './round.mjs';
import { sentMeanwhile } from './slack.mjs';
import { threads } from './threads.mjs';

export const AT_ONCE = Number(process.env.LOOP_AT_ONCE || 2);
const LIST_MS = Number(process.env.LOOP_LIST_MS || 5 * 60_000); // a repo's open PRs, listed this often

export const AGAIN_MS = Number(process.env.LOOP_AGAIN_MS || 10 * 60_000); // what could not be done, tried again
const AGAIN_MOST = 3; // a look on a clock that failed, before its next time
const ENDED_MS = 3 * 86_400_000; // a loop that ended by itself stays this long
const TRY_MS = 3600_000; // Try one round waits this long for something to work on

/** @typedef {import('../model.mjs').Loop} Loop */
/** @typedef {import('./items.mjs').Item} Item */
/** @typedef {import('./items.mjs').Goal} Goal */
/** @typedef {{ cwd: string, tell: string, note: string, may: import('./round.mjs').May, schema: object, model?: string,
 *    effort?: string, saw?: object, session?: string | null }} Plan a round as its kind says it */
/**
 * @typedef {object} Kind
 * @property {(loop: Loop, goal: Goal, now: number) => void} [watch] every tick: free, and quick
 * @property {(loop: Loop, goal: Goal) => Promise<string | void>} [look] on its clock: what it found, in words
 * @property {(loop: Loop, goal: Goal, item: Item) => Promise<Plan>} round
 * @property {(loop: Loop, goal: Goal, item: Item, answer: Record<string, any>,
 *    run: import('../store.mjs').Run) => void | Promise<void>} land
 * @property {(loop: Loop, goal: Goal, item: Item, said: Answer) => Promise<void>} answer
 */
/** @typedef {{ choice: string, words: string, points: { id: string, text?: string, drop?: boolean }[],
 *    body: string | null, event?: string | null, alone?: boolean }} Answer */

/** A loop's kind. Asked each time, never kept at load: the kinds and this module know each other.
 *  @returns {Kind & { again?: (item: any) => string }} */
const kindOf = loop =>
  ({
    pr: onePr,
    repo: repoPrsKind,
    slack: slackPrs,
    env: envs,
    errors,
    chase,
    mine,
    rebase: rebased,
    threads,
    deskreview: deskReview,
    deskfix: deskFix,
  })[loop.goal];

const working = new Map(); // item id → its run
const looking = new Map(); // loop id → since when
const acting = new Set(); // an item whose answer is being carried out

const oneLine = text =>
  String(text || '')
    .replace(/\s+/g, ' ')
    .trim();

// ---- looks ------------------------------------------------------------------------------------------------------------

/** A loop's look, now: one at a time, its failure said on its page and tried again at the next. */
export function lookNow(loop) {
  const kind = kindOf(loop);
  const goal = goalOf(loop.id);

  if (looking.has(loop.id) || noBox()) return;
  kind.watch?.(loop, goal, Date.now());
  if (!kind.look) return;
  const began = Date.now();

  looking.set(loop.id, began);
  goal.readTo ??= goal.lookedAt || goal.since;
  sayLoops();

  kind
    .look(loop, goal)
    .then(
      said => {
        goal.readTo = new Date(began).toISOString(); // a look that failed read nothing: the next begins where it did
        goal.lookSaid = oneLine(said) || 'Nothing new.';
        goal.lookError = null;
        markOf(loop.id).again = undefined;
      },
      error => {
        const mark = markOf(loop.id);
        const count = (mark.again?.count || 0) + 1;

        goal.lookError = oneLine(error.message).slice(0, 200);
        if (loop.when.cron) mark.again = { count, at: count > AGAIN_MOST ? null : Date.now() + AGAIN_MS };
        console.error(`[peixairada] loop ${loop.id}: its look failed — ${goal.lookError}`);
      },
    )
    .finally(() => {
      goal.lookedAt = new Date().toISOString();
      looking.delete(loop.id);
      saveStore();
      sayLoops();
      if (!tickNow(loop.id)) forgetLoop(loop.id); // deleted while it looked: what it found with it
    });
}

/** The clock's turn of a loop as it is by now: it may have been switched off, edited or deleted while something of it was
 *  at work. False when it is no more. */
function tickNow(loopId) {
  const loop = everyLoop().find(one => one.id === loopId);

  if (loop) goalTick(loop);
  return !!loop;
}

/** Whether a loop's look is due: its cron's time, or every LIST_MS where GitHub is asked for a list. */
function lookDue(loop, goal, mark, now) {
  if (!kindOf(loop).look || looking.has(loop.id)) return false;
  if (!loop.when.cron) return !goal.lookedAt || now - Date.parse(goal.lookedAt) >= LIST_MS;
  const due = nextDue(loop, mark.dueFrom);

  if (due <= now) return true;

  // one that failed is not left to the next day; where its next time is close, that is soon enough
  return !!mark.again?.at && mark.again.at <= now && due - now > AGAIN_MOST * AGAIN_MS;
}

// ---- the clock's turn of one loop -------------------------------------------------------------------------------------

/** Whether a loop kept off is being tried (`tryOne`): from the press until it acts on something, or finds nothing to. */
const tried = (loop, now = Date.now()) => !loop.on && now - (markOf(loop.id).tryOne || 0) < TRY_MS;

/** A tried loop's look is over and nothing it found needs anything: every PR read, none with news that settles. */
const nothingToTry = (loop, goal) =>
  !looking.has(loop.id) &&
  goal.items.every(item =>
    item.state === 'work'
      ? item.run || item.hold === 'open'
      : item.state !== 'wait' || (!item.news && (!prParts(item.url || '') || prNow(item.url))),
  );

/** Whether a loop may act on a thing it found: one that is on; one being tried, on this one and no other. */
export function takesTurn(loop) {
  if (loop.on) return true;
  const trying = tried(loop);

  markOf(loop.id).tryOne = undefined;
  saveStore();
  return trying;
}

export function goalTick(loop, now = Date.now()) {
  if (noBox()) return; // one the setup has, from a Mac say: kept, and still (loopsSummary says why)
  const goal = goalOf(loop.id);
  const mark = markOf(loop.id);

  if (mark.dueFrom == null) mark.dueFrom = now; // new to the board: its clock starts now; a list is looked at at once (lookDue)

  if ((loop.on || tried(loop, now)) && !goal.ended) kindOf(loop).watch?.(loop, goal, now);

  if (loop.on && !goal.ended) {
    if (lookDue(loop, goal, mark, now)) {
      const hold = holdOf(loop, now);

      if (hold?.why === 'paused' || hold?.why === 'failures') mark.dueFrom = now;
      else if (!hold) {
        if (nextDue(loop, mark.dueFrom) <= now) mark.again = undefined; // its own time: a new count
        mark.dueFrom = now;
        lookNow(loop);
      }

      mark.holding = hold && hold.why !== 'paused' && hold.why !== 'failures' ? hold : null;
    } else if (!goal.items.some(item => item.state === 'work' && !item.run)) mark.holding = null;
  }

  startWaiting(loop, goal, now);
  if (mark.tryOne && (!tried(loop, now) || nothingToTry(loop, goal))) mark.tryOne = undefined;
  if (endsItself(loop)) endIfDone(loop, goal, now);
  pruneItems(loop.id, now);
}

/** A loop that ends by itself has, once nothing of it is left to do. */
function endIfDone(loop, goal, now) {
  const over =
    goal.items.length > 0 && goal.items.every(item => item.state === 'done' || (item.state === 'off' && item.left));

  if (over && !goal.ended) {
    goal.ended = new Date(now).toISOString();
    for (const item of goal.items) clearWork(item);
    saveStore();
    sayLoops();
  } else if (!over && goal.ended) {
    delete goal.ended;
    saveStore();
  }
}

/** The loops that ended a while ago, let go. */
export function cleanOver(now = Date.now()) {
  const over = store.once.filter(loop => now - Date.parse(store.goals[loop.id]?.ended || '') > ENDED_MS);

  for (const loop of over) forgetLoop(loop.id);
  return over.length > 0;
}

// ---- rounds -----------------------------------------------------------------------------------------------------------

const BY_HAND = new Set(['answer', 'hand']);
const PRESSED = new Set([...BY_HAND, 'pile']); // yours too, but many at once: they wait in line (goals/desk.mjs)

/** The rounds that are next in line, started: yours first, then in the order they came. */
function startWaiting(loop, goal, now) {
  const line = goal.items
    .filter(item => item.state === 'work' && item.next && !item.run && !working.has(item.id))
    .sort(
      (left, right) =>
        Number(BY_HAND.has(right.next.why)) - Number(BY_HAND.has(left.next.why)) || left.at.localeCompare(right.at),
    );

  for (const item of line) {
    const yours = BY_HAND.has(item.next.why);

    const pressed = PRESSED.has(item.next.why);
    const trying = !pressed && tried(loop, now);
    const early = item.next.why === 'early'; // the PRs place's, which has no switch of its own (prs/early.mjs)

    if (!pressed && !trying && !early && (!loop.on || goal.ended)) continue;

    if (!pressed && !trying) {
      const hold = holdOf(loop, now);
      const mark = markOf(loop.id);

      // said again when it changes, and let go once it lifts (a cap raised, the quiet hours over), not when the line is
      if ((mark.holding?.said ?? null) !== (hold?.said ?? null)) {
        mark.holding = hold;
        sayLoops();
      }

      if (hold) return;
    }

    if (working.size >= AT_ONCE && !yours) return;
    const open = item.session && sessions.get(item.session)?.alive;

    // its chat is open, in a drawer or a terminal of yours: two claudes on one transcript mangle it
    if (open) {
      if (item.hold !== 'open') patchItem(loop.id, item, { hold: 'open' });
      continue;
    }

    if (trying) takesTurn(loop); // Try one round: this one, and the loop stays off
    startRound(loop, goal, item);
  }
}

/** A round begun on an item: its plan asked of its kind, its run kept, its claude started. */
function startRound(loop, goal, item) {
  const kind = kindOf(loop);
  const { why, tell } = item.next;

  const run = addRun({
    id: newRunId(),
    loop: loop.id,
    name: loop.name,
    do: 'goal',
    at: new Date().toISOString(),
    why,
    item: item.id,
    round: item.round + 1,
    tell,
  });

  working.set(item.id, run);
  item.round++;
  patchItem(loop.id, item, { run: run.id, hold: null, shown: false });
  sayLoops();

  kind
    .round(loop, goal, item)
    .then(plan => {
      const had = plan.session !== undefined ? plan.session : item.data?.begun ? item.session : null;
      const session = had || randomUUID();

      if (plan.cwd === SCRATCH_DIR) mkdirSync(SCRATCH_DIR, { recursive: true });
      if (!had) item.data = { ...item.data, begun: false };
      patchItem(loop.id, item, { session, cwd: plan.cwd, ...(plan.saw && { saw: plan.saw }) });
      patchRun(run, { session, cwd: plan.cwd });
      titles[session] = item.title; // its chat by what it works on, as one you titled
      saveState();

      return runRound(run.id, { ...plan, session, resume: !!had }, (pid, procStart) => {
        patchRun(run, { pid, procStart });
        saveStore(true); // at once: a restart finds it by this
      });
    })
    .catch(error => ({ answer: null, error: error.message }))
    .then(ended => landRound(loop.id, item.id, run, ended));
}

/** A round's end: its answer taken by its kind; none, and you are asked whether to try again. */
async function landRound(loopId, itemId, run, ended) {
  const loop = everyLoop().find(one => one.id === loopId);
  const goal = goalOf(loopId);
  const item = itemOf(loopId, itemId);
  const { answer } = ended;
  const said = oneLine(answer?.said).slice(0, 300) || ended.error || '';

  patchRun(run, {
    end: new Date().toISOString(),
    ok: !!answer,
    found: !!answer,
    said,
    ...(ended.error && { error: ended.error }),
    ...(ended.conflicts?.length && { conflicts: ended.conflicts }),
  });

  if (!loop || !item) {
    working.delete(itemId);
    return sayLoops(); // let go meanwhile
  }

  item.run = undefined;

  if (answer) {
    item.data = { ...item.data, begun: true };
    if (answer.notes?.length) addNotes(loopId, answer.notes);

    try {
      await kindOf(loop).land(loop, goal, item, answer, run);
    } catch (error) {
      failed(loop, item, error.message);
    }
  } else failed(loop, item, ended.error);

  working.delete(itemId); // only now: while its answer is taken, the clock would find it next in line and begin it again
  patchRun(run, { landed: item.state, ...(item.state === 'ask' && sendsOf(item) && { sends: sendsOf(item) }) });
  if (item.state === 'ask' && !intoOutbox(loop, item)) alertAsk(loop, goal, item, run);
  saveStore();
  sayLoops();
  tickNow(loopId);
}

/** Something went wrong with it: said, and yours to try again or leave. */
export function failed(loop, item, error) {
  patchItem(loop.id, item, {
    state: 'ask',
    said: `Round ${item.round} failed.`,
    ask: {
      kind: 'failed',
      q: `${oneLine(error).replace(/\.?$/, '.')} Try again?`,
      choices: [
        { k: 'again', t: 'Try again', main: true },
        { k: 'leave', t: 'Leave it' },
      ],
    },
  });
}

/** The rounds a server before this one began: their answers taken as they end, one cut short gone on with. */
export function adoptRounds() {
  sentMeanwhile();

  for (const run of allRuns().filter(one => one.item && !one.end)) {
    const item = itemOf(run.loop, run.item);

    if (item) working.set(item.id, run);

    adoptRound(run).then(ended => {
      const loop = everyLoop().find(one => one.id === run.loop);

      if (!ended.cut || !loop || !item) return landRound(run.loop, run.item, run, ended);

      working.delete(item.id);
      patchRun(run, { end: new Date().toISOString(), ok: false, found: false, said: 'Cut short.', error: ended.error });
      item.round = Math.max(0, item.round - 1); // the same round again
      item.run = undefined;

      // its chat goes on if it has one; a round cut before its first word begins anew
      if (item.session && sessions.get(item.session)?.file) item.data = { ...item.data, begun: true };

      queueRound(
        loop.id,
        item,
        run.why,
        item.data?.begun
          ? `Your last round was cut short. Go on from where you were. It was told:\n\n${run.tell}`
          : run.tell,
      );

      sayLoops();
      tickNow(loop.id);
    });
  }
}

// ---- your word --------------------------------------------------------------------------------------------------------

/** One notification for a loop that begins to ask; more questions of it meanwhile are the same row. */
export function alertAsk(loop, goal, item, run = null) {
  // each one you pressed for; of a pile, the last to be ready, for them all
  if (loop.desk) {
    const more = goal.items.some(other => other !== item && other.state === 'work' && other.next?.why === 'pile');
    const pile = run?.why === 'pile' && item.ask?.kind !== 'failed' && item.ask?.kind !== 'plain';

    return run?.why === 'early' || (pile && more) ? undefined : alertLoop(deskAlert(loop, item, pile));
  }

  if (goal.items.some(other => other !== item && other.state === 'ask' && !other.out)) return;

  alertLoop({
    kind: 'loop',
    sessionId: '',
    heading: `${loop.name} · asks you`,
    title: item.ask?.q || item.said,
    snippet: item.title === loop.name ? item.said : `${item.title}${item.sub ? ` — ${item.sub}` : ''}`,
    loop: loop.id,
    run: '',
    item: item.id,
    ts: new Date().toISOString(),
  });
}

/** Whether an alert held through the night still has its question. */
export const stillAsks = evt => !!evt.item && itemOf(evt.loop, evt.item)?.state === 'ask';

/**
 * Your answer to an item's question, or a word of yours to it: carried out at once — what is posted, sent or pushed is
 * done when this resolves — or the next round's beginning. `alone`: the outbox's, whose time came.
 */
export async function answerItem(loop, item, body, { alone = false } = {}) {
  const goal = goalOf(loop.id);
  const choice = String(body.choice || '');
  const words = oneLine(body.words).slice(0, 4000);

  const points = (Array.isArray(body.points) ? body.points : [])
    .filter(point => point && typeof point.id === 'string')
    .map(point => ({
      id: point.id,
      ...(typeof point.text === 'string' && { text: point.text.slice(0, 20_000) }),
      ...(point.drop === true && { drop: true }),
    }));

  if (acting.has(item.id)) throw new Error('already at it');
  acting.add(item.id);

  try {
    if (choice === 'leave') {
      return void patchItem(loop.id, item, { state: 'off', left: true, said: 'Left alone by you.' });
    }

    if (choice === 'back') {
      // left alone, or done: taken up again
      item.left = false;
      const why = 'The user asks you to look at it again.';

      return void queueRound(
        loop.id,
        item,
        'hand',
        item.data?.begun ? why : kindOf(loop).again?.(item) || why,
        'Next in line.',
      );
    }

    if (choice === 'stop') {
      const run = working.get(item.id);

      if (!run || !stopRound(run.id)) throw new Error('that round is not one this server can stop');
      return;
    }

    if (item.state === 'work') throw new Error('a round is at work on it');

    if (choice === 'say') {
      if (!words) throw new Error('say something');
      addDropWords(loop.id, item, words);
      return void queueRound(loop.id, item, 'answer', `The user says: ${words}`, 'Your words went in.');
    }

    if (item.state !== 'ask') throw new Error('it asks nothing now');

    if (choice === 'again') {
      const last = runsOf(loop.id).findLast(run => run.item === item.id);

      return void queueRound(loop.id, item, 'hand', last?.tell || 'Go on from where you were.', 'Next in line.');
    }

    // an answer of the round's own words: the next round's first
    if (item.ask.kind === 'plain') {
      const picked = item.ask.choices.find(one => one.k === choice);

      if (!picked) throw new Error('not one of its answers');
      return void queueRound(
        loop.id,
        item,
        'answer',
        `The user answered “${item.ask.q}”: ${picked.t}`,
        `You said: ${picked.t}`,
      );
    }

    if (!alone) {
      noteYes(item, { choice, points, body: typeof body.body === 'string' ? body.body : null, event: body.event });
    }

    await kindOf(loop).answer(loop, goal, item, {
      alone,
      choice,
      words,
      points,
      body: typeof body.body === 'string' ? body.body.slice(0, 20_000) : null,
      event: /^(?:APPROVE|COMMENT|REQUEST_CHANGES)$/.test(body.event) ? body.event : null, // your own verdict, over the round's
    });
  } finally {
    acting.delete(item.id);
    saveStore();
    sayLoops();
    tickNow(loop.id);
  }
}

/** A word of yours about a question is worth a later round's reading too. */
function addDropWords(loopId, item, words) {
  if (item.ask) addDrops(loopId, [`${item.title}: asked “${item.ask.q}”, the user said: ${words}`]);
}

/** Try one round: a loop kept off, that looks once and works on the first thing it finds. */
export function tryOne(loop) {
  markOf(loop.id).tryOne = Date.now();
  lookNow(loop);
  goalTick(loop);
}

// ---- what the page is told --------------------------------------------------------------------------------------------

/** One thing a loop works on, as the pages get it. @param {any} thing */
export function itemSaid(loop, thing) {
  const { data, saw, next, news, run, out, ...item } = thing;

  return {
    ...item,
    ...(out && item.state === 'ask' && { state: 'out', goes: new Date(out.goes).toISOString() }),
    ...(item.state === 'ask' && !out && { always: alwaysFor(item) }),
    running: working.has(item.id),
    line: item.state === 'work' && !working.has(item.id), // next in line
    news: !!news,
    since: working.get(item.id)?.at || null,
    rounds: runsOf(loop.id).filter(one => one.item === item.id).length,
  };
}

/** A goal loop as the page lists it: what it says of itself, what it works on, what it was told. */
export function goalSaid(loop) {
  const goal = goalOf(loop.id);
  const when = whenWords(loop);

  return {
    say: loop.say || goalSentence(loop, when),
    means: goalSentence(loop, when),
    facts: goalFacts(loop, loop.when.cron ? when : ''),
    items: goal.items.map(item => itemSaid(loop, item)),
    notes: goal.notes,
    lookedAt: goal.lookedAt || null,
    lookSaid: goal.lookSaid || null,
    lookError: goal.lookError || null,
    looking: looking.has(loop.id),
    ended: goal.ended || null,
  };
}

/** The rounds of a loop that goes, stopped with it. */
export function stopLoop(loop) {
  for (const item of goalOf(loop.id).items) {
    const run = working.get(item.id);

    if (run) stopRound(run.id);
  }
}

/** A thing's rounds, newest first: when, why, and how each ended. */
export const roundsOf = (loopId, itemId) =>
  runsOf(loopId)
    .filter(run => run.item === itemId)
    .map(({ id, at, end, why, round, ok, said, error, landed }) => ({
      id,
      at,
      end,
      why,
      round,
      ok,
      said,
      error,
      landed,
    }))
    .reverse();

export const templates = TEMPLATES;
