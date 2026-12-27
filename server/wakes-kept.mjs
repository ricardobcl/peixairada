// A chat's wake-ups past the claude that set them (2026-12-27). They live in that claude alone, and one that ended — idle,
// quit, the Mac restarted — took them with it in silence: a reminder for a day in January went with its drawer a day on.
//
// While a claude runs, the state file has what it is set to wake for (`wakesKept`), read back before a long chat's tail
// is: a call further back than that was lost with a restart of the board. Once none has run for WAKE_OFF_MS, the chat says so
// in one alert, and its card carries what a resume brings back (`wakeOff`) till one does or its time comes, which is said too:
// the reminder is late, not lost. A /loop's own pace comes back with nothing. A chat you ticked done says nothing.
//
// A /clear leaves the claude running, and what it is set for goes off in the chat it went on in; a /resume into another
// chat drops it, and a resume brings a cron back in the chat that set it alone (each tried on Claude Code 2.1.358). So the wake-ups go along (carryWakes), each with
// its `home`, and once that claude is gone it is the home that says so, ticked done by the /clear or not (`went`).
import { namedTitle } from './looks.mjs';
import { hiddenRun } from './loops/store.mjs';
import { alertProject, headed, hushOf, nativeNotify } from './notify.mjs';
import { summary } from './sessions.mjs';
import { broadcast } from './sse.mjs';
import { isDone, isRemoved, saveState, sessions, wakesKept } from './state.mjs';
import { hasWake, pruneWakes, WAKE_GRACE_MS } from './wakes.mjs';

const WAKE_OFF_MS = Number(process.env.WAKE_OFF_MS || 60_000); // a claude moved to a drawer, or started again, is none lost

/** @typedef {{ key: string, kind: string, at: number, recurring: boolean, what: string, from: number, cron?: string,
 *    ends?: number, prompt?: string, delay?: number, home?: string, went?: boolean }} Job */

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
    (kept?.jobs || []).map(job => [job.key, job.recurring || job.kind === 'loop' || job.at]),
  ]);

/** Kept, or let go with none. True when the file has something new. */
function keep(id, jobs, told = '') {
  const kept = jobs.length ? { jobs, ...(told && { told }) } : null;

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
const more = jobs => (jobs.length > 1 ? ` (and ${jobs.length - 1} more)` : '');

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

/** No claude has run it for long enough: what is off said once, a one-shot's time gone by when it does.
 *  @param {{ jobs: Job[], told?: string }} kept */
function tellOff(session, kept, now) {
  const { jobs, told } = kept;
  const mine = handHome(jobs);
  const past = job => job.kind === 'cron' && (job.recurring ? job.ends <= now : job.at + WAKE_GRACE_MS < now);
  const missed = mine.filter(job => past(job) && !job.recurring);
  const ahead = mine.filter(job => job.kind === 'cron' && !past(job));
  const next = soonest(ahead);

  for (const job of missed) alertWake(session, [job], 'Missed its wake-up', `${dayTime(job.at)}: ${job.what}`);

  if (!told && next) {
    alertWake(
      session,
      ahead,
      'Won’t wake by itself',
      `${next.recurring ? `Its schedule (${next.cron})` : `Its wake-up on ${dayTime(next.at)}`}${more(ahead)} went with its Claude. Resume the chat and it is set again`,
    );
  } else if (!told && !missed.length && mine.some(job => job.kind === 'loop')) {
    loopOver(session, mine);
  }

  return keep(session.id, ahead, told || new Date(now).toISOString());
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

    return [pruneWakes(session, now), keep(session.id, jobs)].includes(true);
  }

  const moved = pruneWakes(session, now);

  if (!kept || now - session.wakesGoneAt < WAKE_OFF_MS) return moved;
  return tellOff(session, kept, now) || moved;
}

const hasLoop = (session, born) => (session.wakes?.get('loop')?.from ?? -1) >= born;

/** Whether the chat its claude went on in has it. */
const goesOffElsewhere = (id, key) =>
  Object.values(wakesKept).some(kept => kept.jobs.some(job => job.home === id && job.key === key));

/** What a resume would bring back, for the summary, once it was said — reads only. */
export function wakeOff(session) {
  const kept = session.alive ? null : wakesKept[session.id];

  if (!kept?.told) return null;
  const next = soonest(kept.jobs);

  return {
    at: new Date(next.at).toISOString(),
    recurring: next.recurring,
    what: next.what,
    ...(next.cron && { cron: next.cron }),
  };
}
