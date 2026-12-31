// A chat's wake-ups past the claude that set them (2026-12-27). They live in that claude alone, and one that ended — idle,
// quit, the Mac restarted — took them with it in silence: a reminder for a day in January went with its drawer a day on.
//
// While a claude runs, the state file has what it is set to wake for (`wakesKept`), read back before a long chat's tail
// is: a call further back than that was lost with a restart of the board. Once none has run for WAKE_OFF_MS the board has
// them (`told`), the card with their day (`wakeKept`), and at its time each is typed into the chat, a claude resumed for it
// (sendDue): once, however late, where the Mac slept or the board was down. A resume before that sets them again in its
// claude. A /loop's own pace comes back with nothing, so it goes on by the board in a chat that keeps going, and is said to
// have ended in any other. A chat you ticked done is told nothing.
//
// One set before the board first kept them (`wakesFrom`), in a chat whose claude ended since, had ended with it: none runs by
// itself (2026-12-31). The chat's foot asks once whether the board is to have it (answerOld).
//
// A /clear leaves the claude running, and what it is set for goes off in the chat it went on in; a /resume into another
// chat drops it, and a resume brings a cron back in the chat that set it alone (each tried on Claude Code 2.1.358). So the wake-ups go along (carryWakes), each with
// its `home`, and once that claude is gone it is the home that is told, ticked done by the /clear or not (`went`).
import { keepOn } from './keep/keeps.mjs';
import { onlyPrs } from './keep/words.mjs';
import { namedTitle } from './looks.mjs';
import { holdOf } from './loops/engine.mjs';
import { hiddenRun } from './loops/store.mjs';
import { alertProject, headed, hushOf, nativeNotify } from './notify.mjs';
import { summary } from './sessions.mjs';
import { broadcast } from './sse.mjs';
import { isDone, isRemoved, saveState, sessions, wakesFrom, wakesKept } from './state.mjs';
import { sayTo } from './terminals/say.mjs';
import { typedText } from './transcript/text.mjs';
import { cronNext, hasWake, pruneWakes } from './wakes.mjs';

const WAKE_OFF_MS = Number(process.env.WAKE_OFF_MS || 60_000); // a claude moved to a drawer, or started again, is none lost

/** @typedef {{ key: string, kind: string, at: number, recurring: boolean, what: string, from: number, cron?: string,
 *    ends?: number, prompt?: string, delay?: number, home?: string, went?: boolean }} Job
 *  @typedef {{ jobs: Job[], told?: string, old?: 'asked' | 'left' }} Kept */

/** What the state file has of a chat, as its wake-ups: before its lines are read, which move them on. */
export function keptWakes(id) {
  const jobs = wakesKept[id]?.jobs;

  return jobs?.length ? new Map(jobs.map(({ key, ...wake }) => [key, wake])) : null;
}

const jobsOf = (session, holds) =>
  [...(session.wakes || [])].filter(([, wake]) => holds(wake)).map(([key, wake]) => ({ key, ...wake }));

/** What tells one keeping from the next: a time that only moves on with each round is no news to the file. */
const signOf = kept =>
  JSON.stringify([
    kept?.told || '',
    kept?.old || '',
    (kept?.jobs || []).map(job => [job.key, job.recurring || job.kind === 'loop' || job.at]),
  ]);

/** Kept, or let go with none. True when the file has something new. @param {Kept['old']} [old] */
function keep(id, jobs, told = '', old = undefined) {
  const kept = jobs.length ? { jobs, ...(told && { told }), ...(old && { old }) } : null;

  if (signOf(kept) === signOf(wakesKept[id])) return false;
  if (kept) wakesKept[id] = kept;
  else delete wakesKept[id];
  saveState();
  return true;
}

/** `Mon 4 Jan, 09:07` */
const dayTime = ms => {
  const date = new Date(ms);
  const day = date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');

  return `${day}, ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

const soonest = jobs => [...jobs].sort((left, right) => left.at - right.at)[0];

function alertWake(session, jobs, words, snippet) {
  if (isDone(session) && !jobs.some(job => job.went)) return;
  const sum = summary(session);
  const heading = headed(words, alertProject(sum));

  const evt = {
    kind: 'wake',
    sessionId: session.id,
    project: alertProject(sum),
    title: namedTitle(sum),
    heading,
    name: session.live?.name || null,
    cwd: session.cwd,
    snippet,
    ts: new Date().toISOString(),
    ...hushOf(session),
  };

  console.log(`[peixairada] chat ${session.id}: ${words}`);
  broadcast('alert', evt);
  if (!evt.quiet) nativeNotify(heading, namedTitle(sum), snippet);
}

const loopOver = (session, jobs) =>
  alertWake(
    session,
    jobs,
    'Its /loop has ended',
    'It went with its Claude, and a resume does not bring it back: ask for it again in the chat',
  );

/** The same claude went on in another chat by a /clear (tickCleared): what it is set to wake for goes off there now. */
export function carryWakes(from, to) {
  const born = Number((from.live || to.live)?.startedAt) || 0;
  const jobs = jobsOf(from, wake => hasWake(wake, born));

  if (!jobs.length) return;
  to.wakes ||= new Map();

  for (const { key, home = from.id, ...wake } of jobs) {
    to.wakes.set(key, home === to.id ? wake : { ...wake, home });
  }

  keep(
    to.id,
    jobsOf(to, () => true),
  );

  keep(from.id, []);
}

/** Those a /clear took along, back with the chat that set them: it says that nothing runs them. The rest of them. */
function handHome(jobs) {
  const homes = Map.groupBy(
    jobs.filter(job => job.kind === 'cron' && sessions.has(job.home)),
    job => job.home,
  );

  for (const [id, back] of homes) {
    const session = sessions.get(id);

    if (session.alive) continue; // resumed already, and they with it

    keep(
      id,
      back.map(({ home, ...job }) => ({ ...job, went: true })),
    );

    session.wakesGoneAt = -Infinity;
  }

  return jobs.filter(job => !homes.has(job.home));
}

/** Whether the board goes on with a /loop's own pace: one the chat keeps going by, and that it does not look for itself. */
const goesOn = (session, job) => {
  const loop = job.kind === 'loop' && keepOn(session);

  return !!loop && !!job.prompt && !job.prompt.startsWith('<<') && !(loop.over && onlyPrs(job.prompt));
};

/** When the board tells it: a recurring one's first time since no claude had it. */
const tellAt = (job, since) => (job.recurring ? cronNext(job.cron, since) : job.at);

/** What the board types for a time a chat was set to wake at, marked as such (the fold and the gate know it by these). */
export const wakeText = (words, at, late = '') =>
  typedText(words, `this chat was set to wake on ${dayTime(at)}${late}`);

const LATE_MS = 5 * 60_000;
const telling = new Set(); // the chats whose reminder is on its way

/** What came due, typed into the chat: one turn for all of it. Let go of first, so a restart tells nothing twice. */
async function sendDue(session, due, since, now) {
  const at = tellAt(soonest(due), since);
  const late = now - at > LATE_MS ? ', late: no Claude and no board was awake for it' : '';

  const words = due.map(job =>
    job.kind === 'loop' && !/^\/loop\b/.test(job.prompt) ? `/loop ${job.prompt}` : job.prompt || job.what,
  );

  telling.add(session.id);
  console.log(`[peixairada] chat ${session.id}: told what it set itself to do at ${dayTime(at)}${late && ', late'}`);
  let error;

  try {
    ({ error } = await sayTo(session, wakeText(words.join('\n\n'), at, late)));
  } catch (failed) {
    error = failed.message;
  } finally {
    telling.delete(session.id);
  }

  if (error) alertWake(session, due, 'Missed its wake-up', `${dayTime(at)}: ${soonest(due).what}. Not told: ${error}`);
}

/** No claude has run it for long enough: the board has its wake-ups, and tells those whose time has come.
 *  @param {Kept} kept */
function holdWakes(session, kept, now) {
  if (telling.has(session.id)) return false;

  if (kept.old) {
    const ahead = kept.jobs.filter(job => (job.recurring ? job.ends : job.at) > now);

    return keep(session.id, ahead, kept.told || new Date(now).toISOString(), kept.old);
  }

  const gone = Number.isFinite(session.wakesGoneAt) ? session.wakesGoneAt : now;
  const since = Date.parse(kept.told || '') || gone;
  const mine = handHome(kept.jobs).filter(job => !isDone(session) || job.went);

  const held = mine.filter(job =>
    job.kind === 'cron' ? !(job.recurring && tellAt(job, since) > job.ends) : goesOn(session, job),
  );

  if (!kept.told && !held.length && mine.some(job => job.kind === 'loop') && !keepOn(session)) loopOver(session, mine);
  const due = held.filter(job => tellAt(job, since) <= now);
  const no = due.length && holdOf({ id: 'wakes', do: 'wake' }, now);

  if (!due.length || (no && no.why !== 'quiet')) return keep(session.id, held, new Date(since).toISOString());

  // a recurring one goes on in the claude opened for this, and by the board after it
  const left = held.filter(job => job.recurring || !due.includes(job));

  keep(session.id, left, new Date(now).toISOString());
  void sendDue(session, due, since, now);
  return true;
}

/** The poll's look at a chat's wake-ups: pruned, kept, and said when nothing runs them. True when its card changed. */
export function tendWakes(session, now = Date.now()) {
  const kept = wakesKept[session.id];

  if (!session.wakes?.size && !kept) return false;

  if (isRemoved(session) || hiddenRun(session.id)) {
    return [pruneWakes(session, now), keep(session.id, [])].includes(true);
  }

  if (session.alive) {
    const born = Number(session.live?.startedAt) || 0;
    // another claude has it before the last one's end was said: its own crons are back, a /loop is not
    const lost = kept?.told ? [] : (kept?.jobs || []).filter(job => !hasWake(job, born));

    session.wakesGoneAt = null;
    if (handHome(lost).some(job => job.kind === 'loop') && !hasLoop(session, born)) loopOver(session, lost);
    const moved = pruneWakes(session, now);
    const jobs = jobsOf(session, wake => hasWake(wake, born)).map(({ went, ...job }) => job);

    return [keep(session.id, jobs), moved].includes(true);
  }

  if (!session.wakesGoneAt) {
    // the lines' last word, before the prune: all of it where a claude was known to have it, else what a resume would
    // bring back — not a branch's copied past, which is its first chat's
    session.wakesGoneAt = now;
    if (kept?.told) return pruneWakes(session, now);

    const jobs = jobsOf(session, wake =>
      kept
        ? true
        : wake.kind === 'cron' &&
          (wake.recurring ? wake.ends : wake.at) > now &&
          !(session.forkAt && wake.from < Date.parse(session.forkAt)),
    ).filter(job => !goesOffElsewhere(session.id, job.key));

    const old = !kept && jobs.every(job => job.from < Date.parse(wakesFrom || '')) ? 'asked' : undefined;

    return [pruneWakes(session, now), keep(session.id, jobs, '', old)].includes(true);
  }

  const moved = pruneWakes(session, now);

  if (!kept || now - session.wakesGoneAt < WAKE_OFF_MS) return moved;
  return holdWakes(session, kept, now) || moved;
}

const hasLoop = (session, born) => (session.wakes?.get('loop')?.from ?? -1) >= born;

/** Whether the chat its claude went on in has it. */
const goesOffElsewhere = (id, key) =>
  Object.values(wakesKept).some(kept => kept.jobs.some(job => job.home === id && job.key === key));

/** Your answer on one from before the board kept them: the board's from now on, or let go. Whether there was one. */
export function answerOld(session, yes) {
  const kept = wakesKept[session.id];

  if (kept?.old !== 'asked' || session.alive) return false;
  keep(session.id, kept.jobs, yes ? new Date().toISOString() : kept.told, yes ? undefined : 'left');
  return true;
}

/** The next one the board has, claude or none: what a chat keeps going by (keep/keeps.mjs). @returns {Job | null} */
export function heldWake(session) {
  const jobs =
    session.alive || wakesKept[session.id]?.old
      ? []
      : (wakesKept[session.id]?.jobs || []).filter(job => job.kind === 'cron' || goesOn(session, job));

  return jobs.length ? soonest(jobs) : null;
}

/** What the board will tell it, for the summary, once no claude has it — reads only. */
export function wakeKept(session) {
  const kept = session.alive ? null : wakesKept[session.id];

  if (!kept?.told || !kept.jobs.length || kept.old === 'left' || (kept.old && isDone(session))) return null;
  const since = Date.parse(kept.told);
  const next = kept.jobs.map(job => ({ ...job, at: tellAt(job, since) })).sort((left, right) => left.at - right.at)[0];
  const no = holdOf({ id: 'wakes', do: 'wake' }, Date.now());

  return {
    at: new Date(next.at).toISOString(),
    recurring: next.recurring,
    what: next.what,
    ...(next.cron && { cron: next.cron }),
    ...(kept.old && { old: true }),
    ...(no?.why === 'paused' && { hold: no.said }),
  };
}
