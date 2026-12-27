// The loops' clock (2026-12-14): every LOOPS_TICK_MS, each loop that is due runs — unless a limit holds it —, and what
// it found lands where the loop says. The board's own, so it runs while no chat does and is there when you are back.
//
// Due: a loop's cron says a time after where its clock last looked (`dueFrom`). One missed while the Mac slept or the
// board was down runs once, late, and says so — never once per time missed. Held: paused (nothing owed), two failures
// in a row (nothing owed till you resume it), a Mac that woke with nobody there, the quiet hours, its cap of runs a day,
// or — for a loop that runs a claude — the week's plan past the usage line; a held run is owed, and runs late once the
// hold lifts. One run per loop and per folder at a time.
import { autoOf, KEEPS_ID, LOOKS_ID, LOOKS_LINE } from '../auto.mjs';
import { openGoals } from '../goal/store.mjs';
import { alertProject, headed, hushOf, nativeNotify } from '../notify.mjs';
import { deskSoon } from '../prs/desk.mjs';
import { statusOf, summary } from '../sessions.mjs';
import { configUnread, setup } from '../setup.mjs';
import { broadcast, schedulePush } from '../sse.mjs';
import { isRemoved, keeps, notificationsOn, saveState, sessions, titles, trialOn } from '../state.mjs';
import { planUsage } from '../usage.mjs';
import { away, wokeAlone } from './away.mjs';
import { morningBrief } from './brief.mjs';
import { briefWords, chatHold, runInChat } from './chat.mjs';
import { autoSaid, didOf } from './did.mjs';
import { habitSaid, habitsTick } from './habits.mjs';
import {
  BOARD_DO,
  CLAUDE_DO,
  dayOf,
  DEFAULT_LOOPS,
  DEFAULT_RULES,
  inQuiet,
  nextDue,
  quietEnd,
  RECIPES,
  spends,
  whenWords,
} from './model.mjs';
import { outboxSaid, outboxTick } from './outbox.mjs';
import { pastesSaid } from '../paste.mjs';
import { standingsSaid } from '../standing.mjs';
import { noBox } from './goals/box.mjs';
import { cleanOver, goalSaid, goalTick, stillAsks, templates } from './goals/engine.mjs';
import { deskAsks, deskLoops } from './goals/desk.mjs';
import { handTick } from './goals/handover.mjs';
import {
  addRun,
  allRuns,
  dropRun,
  hiddenRun,
  loadStore,
  markOf,
  patchRun,
  runsOf,
  saveStore,
  store,
} from './store.mjs';
import { staleSweep } from './sweep.mjs';
import { runClaude, runCommand } from './work.mjs';

export const LOOPS_TICK_MS = Number(process.env.LOOPS_TICK_MS || 30_000);
const LATE_MS = 5 * 60_000; // a run started this long after its time ran late
const STRIKES = 2; // failures in a row that hold a loop
const USAGE_LOOK_MS = 5 * 60_000;
const TRY = '__try'; // the composer's Run it once: runs of no loop
const STRIP = 14; // the runs a loop's row shows

/** The setup's loops, or the recipes' for a setup that never named any. */
export const setupLoops = () => setup.loops ?? DEFAULT_LOOPS;
/** Every loop: the setup's, and those that end by themselves, the board's to keep. */
export const boardLoops = () => [...setupLoops(), ...store.once];
/** …less those with a goal while they are off (Settings › Experimental): in the setup still, neither run nor shown. */
export const liveLoops = () => boardLoops().filter(loop => loop.do !== 'goal' || trialOn('kinds'));
/** …and the PRs place's own two (goals/desk.mjs), which the clock runs and nothing lists: never the setup's to save. */
export const everyLoop = () => [...liveLoops(), ...deskLoops()];
/** The limits, the setup's over the defaults. Every loop paused while the setup never read (2026-12-31): whether you had
 *  paused them is in it. */
export const loopRules = () => ({
  ...DEFAULT_RULES,
  ...(setup.loopRules || {}),
  ...(configUnread && { paused: true }),
});

const pausedSaid = () => (configUnread ? 'the setup file does not read' : 'every loop is paused');

export const loopById = id => boardLoops().find(loop => loop.id === id) || null;

const running = new Map(); // loop id → its run
const folderBusy = new Map(); // a folder → the run in it
const usage = { at: 0, week: null, asking: false };
const heldAlerts = []; // alerts the quiet hours hold

/** The week's plan as last asked — asked again USAGE_LOOK_MS on, only while something here runs a claude by itself. */
function usageWeek(now) {
  const wanted =
    autoOf(setup).looks.on ||
    openGoals().length ||
    liveLoops().some(loop => loop.on && spends(loop)) ||
    Object.values(keeps).some(keep => keep.on);

  if (!usage.asking && now - usage.at > USAGE_LOOK_MS && wanted) {
    usage.asking = true;
    usage.at = now;

    planUsage()
      .then(({ code, body }) => {
        const week = code === 200 ? body.windows?.find(win => win.key === 'seven_day') : null;

        usage.week = week ? { percent: week.percent, resetsAt: week.resetsAt || null } : null;
        sayLoops();
      })
      .catch(() => {})
      .finally(() => {
        usage.asking = false;
      });
  }

  return usage.week;
}

/** The usage guard: the week's plan past your line holds every loop that runs a claude till the window resets. The chats
 *  that look again go on to a line of their own (LOOKS_LINE), or yours where it is higher. */
export function pastLine(week, usageLine, looks = false) {
  if (!week || usageLine == null) return null;
  const line = looks ? Math.max(usageLine, LOOKS_LINE) : usageLine;

  return week.percent >= line
    ? {
        why: 'usage',
        until: week.resetsAt,
        said: `the week’s plan at ${week.percent}%, past ${line === usageLine ? 'your' : 'the looks’'} ${line}% line`,
      }
    : null;
}

const usageHold = (rules, now, looks = false) =>
  rules.usageLine == null ? null : pastLine(usageWeek(now), rules.usageLine, looks);

const nextMidnight = now => {
  const day = new Date(now);

  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).toISOString();
};

const YOURS = new Set(['answer', 'hand', 'pile']);

/** A loop's runs started today that did work. Not the composer's tries, nor a reminder's, nor a goal loop's rounds
 *  that your own word began. */
const runsToday = (now, loopId) => {
  const today = dayOf(now);

  return runsOf(loopId).filter(
    run =>
      run.loop !== TRY &&
      run.do !== 'asker' &&
      !(run.item && YOURS.has(run.why)) &&
      dayOf(Date.parse(run.at)) === today,
  ).length;
};

/** What holds a loop now, or null. */
export function holdOf(loop, now, rules = loopRules()) {
  if (rules.paused) return { why: 'paused', said: pausedSaid() };
  if (markOf(loop.id).held) return { why: 'failures', said: 'held after two failures in a row' };

  if (wokeAlone()) {
    return { why: 'asleep', said: 'the Mac woke by itself, and goes back to sleep: it runs once you are here' };
  }

  if (inQuiet(rules, now) && !loop.night) {
    return { why: 'quiet', until: new Date(quietEnd(rules, now)).toISOString(), said: 'quiet hours' };
  }

  // the cap is each loop's (2026-12-16): its own, else Settings' — one busy loop no longer holds the others
  const cap = loop.perDay || rules.perDay;

  if (cap != null && runsToday(now, loop.id) >= cap) {
    return {
      why: 'cap',
      until: nextMidnight(now),
      said: `${cap} run${cap === 1 ? '' : 's'} today, ${loop.perDay ? 'its own cap' : 'the cap for each loop'}`,
    };
  }

  return spends(loop) ? usageHold(rules, now, loop.id === LOOKS_ID || loop.id === KEEPS_ID) : null;
}

export const newRunId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A run of `loop` started now, for `why` (clock, late, event, hand, try). `from` is what its clock counted from: a run
 *  its chat takes no words of (a draft of yours in it) is owed still, and tried again at the next tick. */
export function startRun(loop, why, from = null) {
  const run = addRun({
    id: newRunId(),
    loop: why === 'try' ? TRY : loop.id,
    name: loop.name,
    do: loop.do,
    at: new Date().toISOString(),
    why,
    ...(why === 'try' && { draft: loop }),
  });

  running.set(run.loop === TRY ? run.id : loop.id, run);
  if (loop.cwd) folderBusy.set(loop.cwd, run.id);
  sayLoops();

  work(loop, run)
    .then(
      result => (result.later && from != null ? owe(loop, run, from, result.later) : land(loop, run, result)),
      error => land(loop, run, { ok: false, found: false, error: error.message }),
    )
    .finally(() => {
      running.delete(run.loop === TRY ? run.id : loop.id);
      if (loop.cwd && folderBusy.get(loop.cwd) === run.id) folderBusy.delete(loop.cwd);
      sayLoops();
    });

  return run;
}

function owe(loop, run, from, said) {
  dropRun(run);
  Object.assign(markOf(loop.id), { dueFrom: from, holding: { why: 'chat', said } });
  saveStore();
}

/** The run's own work. A result says whether it went well: one that does not is filed as failed (land).
 *  @returns {Promise<{ ok: boolean, found: boolean, said?: string, error?: string, report?: string, brief?: object,
 *    items?: object[], diff?: object, out?: boolean, chat?: string, later?: string }>} */
function work(loop, run) {
  const chatty = loop.land === 'chat' && run.loop !== TRY; // tried, it is only shown

  if (chatty && loop.do === 'read') return runInChat(loop, loop.prompt);

  if (loop.do === 'brief') {
    const last = runsOf(loop.id).findLast(past => past.ok && past.id !== run.id);
    const brief = morningBrief(last ? Date.parse(last.at) : undefined);

    /** @returns {Promise<any>} */
    const said = async () => {
      const now = await brief;

      return chatty && now.found ? runInChat(loop, briefWords(now.brief)) : now;
    };

    return said();
  }

  if (loop.do === 'sweep') return staleSweep();
  if (loop.do === 'shell') return runCommand(loop, run);
  if (CLAUDE_DO.has(loop.do)) return runClaude(loop, run, patch => patchRun(run, patch));
  return Promise.resolve({ ok: false, found: false, error: `${loop.do} is not run by hand` });
}

/** Where a finished run's result goes: nothing found, or failed, its history alone; else where the loop says. */
function land(loop, run, result) {
  const ok = !!result.ok;
  const found = ok && !!result.found;
  const tried = run.loop === TRY;
  let landed = tried ? 'try' : !ok ? 'failed' : !found ? 'nothing' : loop.land;

  if (landed === 'card' && !run.session) landed = 'home'; // nothing to put on the list: Home has it

  patchRun(run, {
    end: new Date().toISOString(),
    ok,
    found,
    said: result.said || result.error || '',
    ...(result.error && { error: result.error }),
    ...(result.chat && { chat: result.chat }),
    ...(result.report && { report: result.report }),
    ...(result.brief && { brief: result.brief }),
    ...(result.items && { items: result.items }),
    ...(result.diff && { diff: result.diff }),
    ...(result.out && { out: true }),
    landed,
    home: landed === 'home',
    waits: landed === 'ask',
    shown: !!run.session && (landed === 'card' || landed === 'ask'),
  });

  if (!tried) {
    const mark = markOf(loop.id);

    if (!ok) {
      mark.strikes = (mark.strikes || 0) + 1;

      if (mark.strikes >= STRIKES && !mark.held) {
        mark.held = 'failures';
        alertHeld(loop, run);
      }
    } else mark.strikes = 0;
  }

  if (landed === 'chat') {
    // what it left on Home or asked before it had a chat is said there now
    for (const past of runsOf(loop.id)) if (past.home || past.waits) patchRun(past, { home: false, waits: false });
  }

  if (run.session) {
    titles[run.session] = loop.name; // its chat named for its loop, as one you titled: its prompt is no title
    saveState();
  }

  const session = run.session && sessions.get(run.session);

  if (session) schedulePush(session); // on the list now, or kept off it
  if (landed === 'ask') alertWaits(loop, run);
  saveStore();
  sayLoops();
}

function sendAlert(evt) {
  broadcast('alert', evt);
  if (!evt.quiet) nativeNotify(evt.heading, evt.title, evt.snippet, evt.sessionId);
}

/** An alert now, or once the quiet hours end. */
export function alertLoop(evt) {
  if (inQuiet(loopRules(), Date.now())) heldAlerts.push(evt);
  else sendAlert({ ...evt, quiet: !notificationsOn });
}

/** A run waits on you: one notification, the run's chat to open when it has one. */
function alertWaits(loop, run) {
  alertLoop({
    kind: 'loop',
    sessionId: run.session || '',
    heading: `${loop.name} · waits on you`,
    title: run.said || 'It found something',
    snippet: run.session ? 'Its chat has what it did' : 'On Home',
    loop: loop.id,
    run: run.id,
    ts: new Date().toISOString(),
  });
}

/** Two failures in a row: said once, and the loop holds till you resume it. */
function alertHeld(loop, run) {
  alertLoop({
    kind: 'loop',
    sessionId: '',
    heading: `${loop.name} · held`,
    title: 'It failed twice in a row, and holds till you resume it',
    snippet: run.error || '',
    stopped: true,
    loop: loop.id,
    run: run.id,
    ts: new Date().toISOString(),
  });
}

/** When a chat began waiting on you, as the page's askedAt reads it. */
const askedAt = session =>
  (session.live?.status === 'waiting' && session.live.statusAt) || Date.parse(session.statusSince || '') || NaN;

/** Asking while you're out: a chat that has waited `asking` minutes on you while you are away gets one more
 *  notification, once per question. */
function askerTick(loop, rules, now) {
  const mark = markOf(loop.id);

  if (rules.paused || mark.held || inQuiet(rules, now) || !away(now)) return;
  const told = (mark.told ||= {});

  for (const session of sessions.values()) {
    if (!session.alive || isRemoved(session) || hiddenRun(session.id) || statusOf(session) !== 'needs-input') continue;
    const hush = hushOf(session);
    const since = askedAt(session);

    if (hush.muted || hush.snoozed || !(since <= now - loop.when.asking * 60_000) || told[session.id] === since) {
      continue;
    }

    told[session.id] = since;

    const sum = summary(session);
    const minutes = Math.round((now - since) / 60_000);

    const run = addRun({
      id: newRunId(),
      loop: loop.id,
      name: loop.name,
      do: loop.do,
      at: new Date(now).toISOString(),
      end: new Date(now).toISOString(),
      why: 'event',
      ok: true,
      found: true,
      chat: session.id,
      said: `${sum.title || 'A chat'} has asked for ${minutes} min`,
      landed: 'told',
    });

    sendAlert({
      kind: 'needs-input',
      sessionId: session.id,
      heading: headed(`Still asking you, ${minutes} min`, alertProject(sum)),
      project: alertProject(sum),
      title: sum.title || '',
      snippet: sum.ask?.text || 'Waiting for your answer',
      ts: run.at,
      ...hush,
    });
  }

  for (const id of Object.keys(told)) {
    if (!sessions.get(id) || statusOf(sessions.get(id)) !== 'needs-input') delete told[id];
  }
}

/** The clock's look: every loop due runs, the held alerts go once the quiet hours are over. */
export function loopsTick(now = Date.now()) {
  if (!store.loaded) loadStore();
  const rules = loopRules();
  let changed = false;

  wokeAlone(); // the time between two ticks, whether or not a loop is due

  if (heldAlerts.length && !inQuiet(rules, now)) {
    for (const evt of heldAlerts.splice(0)) {
      const run = allRuns().find(one => one.id === evt.run);

      if (evt.stopped || run?.waits || stillAsks(evt)) sendAlert({ ...evt, quiet: !notificationsOn });
    }
  }

  void outboxTick();
  habitsTick(now);
  changed = cleanOver(now) || changed;
  handTick();

  for (const loop of everyLoop()) {
    if (loop.do === 'goal') {
      goalTick(loop, now);
      continue;
    }

    const mark = markOf(loop.id);

    if (mark.dueFrom == null) {
      mark.dueFrom = now; // a loop new to the board: its clock starts now
      changed = true;
      continue;
    }

    if (!loop.on) continue;

    if (loop.do === 'asker') {
      askerTick(loop, rules, now);
      continue;
    }

    const due = nextDue(loop, mark.dueFrom);

    if (!(due <= now) || running.has(loop.id)) continue;
    const hold = holdOf(loop, now, rules) || chatHold(loop);

    if (hold) {
      if (hold.why === 'paused' || hold.why === 'failures') mark.dueFrom = now; // nothing is owed for these
      if (mark.holding?.said !== hold.said) changed = true;
      mark.holding = hold.why === 'paused' || hold.why === 'failures' ? null : hold;
      continue;
    }

    if (loop.cwd && folderBusy.has(loop.cwd)) continue; // its folder's run first

    const from = mark.dueFrom;

    mark.dueFrom = now;
    mark.holding = null;
    startRun(loop, now - due > LATE_MS ? 'late' : 'clock', from);
    changed = true;
  }

  if (changed) {
    saveStore();
    sayLoops();
  }
}

/** A loop turned on, made or resumed: nothing it missed is owed. */
export function loopFresh(loopId, now = Date.now()) {
  const mark = markOf(loopId);

  mark.dueFrom = now;
  mark.holding = null;
  mark.strikes = 0;
  mark.held = null;
  mark.tryOne = mark.again = undefined;
  saveStore();
}

/** What a run says on the page: the run less what only the server needs. */
export const runSaid = run => {
  const { draft, ...said } = run;

  return said;
};

/** Every loop as the page lists it, the runs waiting on you or on Home, the holds and the limits. */
export function loopsSummary(now = Date.now()) {
  if (!store.loaded) loadStore();
  const rules = loopRules();
  const usageNow = usageHold(rules, now);

  const loops = liveLoops().map(loop => {
    const mark = markOf(loop.id);
    const runs = runsOf(loop.id);
    const run = running.get(loop.id);
    const next = loop.when.cron && loop.on ? nextDue(loop, Math.max(mark.dueFrom || now, now - 60_000)) : NaN;

    return {
      ...loop,
      words: whenWords(loop),
      board: BOARD_DO.has(loop.do),
      next: next > 0 ? new Date(next).toISOString() : null,
      running: run ? run.id : null,
      held: mark.held || null,
      strikes: mark.strikes || 0,
      holding: !loop.on
        ? null
        : loop.do === 'goal' && noBox()
          ? { why: 'box', said: noBox() }
          : rules.paused
            ? { why: 'paused', said: pausedSaid() }
            : mark.holding || (spends(loop) ? usageNow : null),
      last: runs.at(-1) ? runSaid(runs.at(-1)) : null,
      strip: runs.slice(-STRIP).map(past => ({
        id: past.id,
        at: past.at,
        ok: past.end ? !!past.ok : null,
        found: !!past.found,
        late: !!past.late,
      })),
      count: runs.length,
      did: didOf(loop, now), // its last seven days, in a line
      ...(loop.do === 'goal' && { goal: loop.goal, work: goalSaid(loop) }),
    };
  });

  const out = allRuns().filter(run => run.waits || run.home);
  const dayAgo = new Date(now - 86_400_000).toISOString();

  for (const [id, offer] of Object.entries(store.offers)) if (offer.at < dayAgo) delete store.offers[id]; // a day, then gone

  return {
    loops,
    rules,
    usage: usage.week,
    recipes: RECIPES,
    auto: autoSaid(now), // the board's own habits and your standing yeses, as sentences
    outbox: [...pastesSaid(), ...standingsSaid(), ...outboxSaid()],
    desk: deskAsks(), // the PRs place's own questions, for the sitting
    templates,
    open: out.map(runSaid),
    tries: (store.runs[TRY] || []).slice(-5).map(runSaid),
    offers: Object.entries(store.offers).map(([id, offer]) => ({ id, ...offer })),
    habit: habitSaid(), // what you repeat, offered: one a day (habits.mjs)
    handing: Object.keys(store.handing), // the chats a loop takes as their turn ends
    at: new Date(now).toISOString(),
  };
}

let sayTimer = null;

/** Every page told, a moment on: a burst of changes is one event. */
export function sayLoops() {
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => broadcast('loops', loopsSummary()), 150);
  deskSoon(); // a review or a fix is its PR's next step (server/prs/desk.mjs)
}
