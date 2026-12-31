// A chat that keeps going (2026-12-27): it looks at its PRs again and again till you stop it, in the chat itself. There
// is nothing to fill in. It begins with your words ("keep reviewing…", /loop, "add this to the loop"), or as its Claude
// sets a clock or a watch on PRs, and ends with your "stop", its Stop button, ✓ Done, or once nothing is left open.
//   · What it keeps at: whole repos your words name, else the chat's own PRs.
//   · What it may do alone, `may`: it asks before it posts (`ask`), posts but asks before it approves (`post`), or both
//     by itself (`all`). Your words say it, else what the chat did alone so far, else it asks. Never a merge: the gate
//     (gate.mjs) refuses it, the rest where nobody of yours began the turn.
//   · What wakes it: the board (waits.mjs), which looks at each of them for nothing in between. A clock of its own on PRs
//     is not set again (`over`); one on something else goes on, and the chat with it.
//   · Its rounds: the turns no word of yours began, off the transcript (fold.mjs), each `did`, `quiet` or `ask`.
import { offline, OFFLINE_MS } from '../offline.mjs';
import { ghRepoOf } from '../repos.mjs';
import { schedulePush } from '../sse.mjs';
import { forgotten, indexing, inHold, isDone, isRemoved, keeps, prLogs, saveState, sessions } from '../state.mjs';
import { runningTasks } from '../tasks.mjs';
import { prParts } from '../loops/goals/kinds.mjs';
import { repoPrs } from '../loops/goals/prs.mjs';
import { loopById } from '../loops/engine.mjs';
import { nextDue } from '../loops/model.mjs';
import { hiddenRun, markOf } from '../loops/store.mjs';
import { switchLoop } from '../routes/loops.mjs';
import { shownPr } from '../prs/refs.mjs';
import { prStatus, queuePr } from '../prs/status.mjs';
import { statusOf } from '../sessions.mjs';
import { cannotSay, drawerOf, sayTo } from '../terminals/say.mjs';
import { typedText } from '../transcript/text.mjs';
import { nextWake } from '../wakes.mjs';
import { heldWake } from '../wakes-kept.mjs';
import { writeGate } from './gate.mjs';
import { keepSaid as saidIn, LEVELS, mayIn, onlyPrs, scopeIn, watchesPrs } from './words.mjs';

/** @typedef {{ at: string, end: string, by: string, out: string, why?: string, did?: { approved: string[], changes: string[], said: number } }} Round
 *  @typedef {{ on: boolean, at: string, by: string, repos: string[], drafts: boolean, may: string, over: boolean,
 *    known: Record<string, string[]>, rounds: Round[], off?: { at: string, by: string } | null,
 *    upTo?: string, loop?: string }} Keep `upTo`: your last word or press it took (heardKeep); `loop`: the board's,
 *    whose clock wakes it (loops/chat.mjs) */

const REPO_MS = Number(process.env.KEEP_REPO_MS || 2 * 60_000); // between two looks at a repo's open PRs
const GRACE_MS = Number(process.env.KEEP_GRACE_MS || 10 * 60_000); // before one with nothing open is over: its PRs are still to come
const STOPPED_MS = 3 * 86_400_000; // how long a stopped one says so at its foot
const ROUNDS_MAX = 60;
const COPIED_MS = 60_000; // a word this much older than its file was copied into it: a branch's (a new chat's first is seconds older)
const DID_MS = 10 * 60_000; // GitHub shows what a round did a while after it

const iso = ms => new Date(ms).toISOString();
const msOf = time => Date.parse(time || '') || 0;
const later = (one, other) => (msOf(other) > msOf(one) ? other : one);

/** The chat's keep while it goes on, or null. @returns {Keep | null} */
export const keepOn = session => (keeps[session?.id]?.on ? keeps[session.id] : null);

/** Whether you stopped it: it looks at nothing by itself, Look again neither. */
export const keepStopped = session => ['words', 'button'].includes(keeps[session.id]?.off?.by || '');

const tellGate = () =>
  writeGate(
    Object.fromEntries(
      Object.entries(keeps)
        .filter(([, keep]) => keep.on)
        .map(([id, { may, over }]) => [id, { may, over }]),
    ),
  );

function kept(session) {
  tellGate();
  saveState();
  schedulePush(session);
}

/** The gate's file as the state has it: at boot, before a drawer is started, and the file alone. A chat the state still
 *  names may be gone, its transcript deleted, and there is nothing of it to push. */
export function keepsBoot() {
  for (const keep of Object.values(keeps)) keep.upTo ??= iso(Date.now()); // from before `upTo`: this boot's words were old

  try {
    tellGate();
  } catch (error) {
    // the file from before stands, and the board comes up
    console.error(`[peixairada] what the chats that keep going may do alone is not written: ${error.message}`);
  }
}

// ---- what it keeps at --------------------------------------------------------------------------------------------------
const repoOf = url => {
  const pr = prParts(url);

  return pr && `${pr.owner}/${pr.name}`;
};

/** Every repo the board has heard of, by its PRs and its chats' folders, and the one this chat's folder is of. */
function reposKnown(session) {
  const known = new Set();
  const here = ghRepoOf(session.startedIn || session.cwd);

  for (const one of sessions.values()) {
    for (const pr of one.prs) known.add(repoOf(pr.url));
    const repo = ghRepoOf(one.cwd);

    if (repo) known.add(`${repo.owner}/${repo.name}`);
  }

  known.delete(null);
  return { known: [...known], here: here && `${here.owner}/${here.name}` };
}

/** The PRs that live on the chat and that it works on, still open. */
const ownPrs = session =>
  session.prs.filter(
    pr =>
      pr.home && (pr.tie === 'owns' || pr.tie === 'works') && shownPr(pr) && ['open', 'draft'].includes(pr.state || ''),
  );

/** @type {Map<string, { at: number, next: number, busy?: boolean, error?: string, prs: { url: string, isDraft: boolean, updatedAt: string }[] | null }>} */
const listings = new Map(); // a repo's open PRs of others, as last listed

/** The PRs a chat keeps at: its own, and every open one of its repos. `whole` once each repo was listed. */
export function keepPrs(session, keep) {
  const prs = ownPrs(session).map(pr => ({ url: pr.url, label: pr.label }));
  const had = new Set(prs.map(pr => pr.url));
  let whole = true;

  for (const repo of keep.repos) {
    const list = listings.get(repo)?.prs;

    if (!list) whole = false;
    for (const { url } of list || []) if (!had.has(url)) prs.push({ url, label: prParts(url)?.label || url });
  }

  return { prs, whole };
}

/** The chat that keeps at a PR by its repo: its own look comes before that of the chat the PR lives on. */
export function keeperOf(url) {
  const repo = repoOf(url);

  for (const [id, keep] of Object.entries(keeps)) {
    if (keep.on && keep.repos.includes(repo) && !prStatus.get(url)?.facts?.mine) return sessions.get(id) || null;
  }

  return null;
}

async function listRepo(repo, now) {
  const was = listings.get(repo);

  if (was?.busy || now < (was?.next || 0)) return;
  const entry = { at: was?.at || 0, next: now + REPO_MS, busy: true, prs: was?.prs || null };

  listings.set(repo, entry);

  try {
    entry.prs = await repoPrs(repo);
    entry.at = now;
    delete entry.error;

    for (const { url, updatedAt } of entry.prs) {
      const known = prStatus.get(url);

      if (!known || msOf(updatedAt) > msOf(known.updated) || known.checks === 'pending') queuePr(url, REPO_MS / 2);
    }
  } catch (error) {
    if (entry.error !== error.message) {
      console.error(`[peixairada] the open PRs of a repo not listed: ${error.message}`);
    }

    entry.error = error.message;
    entry.next = now + (offline(error.message) ? OFFLINE_MS : REPO_MS * 3);
  } finally {
    entry.busy = false;
  }
}

/** Whether a PR came up after the chat began to keep at its repo, and it was not told of it yet. */
export function isNew(keep, url) {
  const repo = repoOf(url);

  return !!keep.known[repo] && !keep.known[repo].includes(url);
}

/** Each repo's open PRs as they stood when the chat began: what comes after is new. */
function baseline(keep) {
  let changed = false;

  for (const repo of keep.repos) {
    const list = listings.get(repo)?.prs;

    if (keep.known[repo] || !list) continue;
    keep.known[repo] = list.map(pr => pr.url);
    changed = true;
  }

  return changed;
}

/** Told, or let go of: no longer new. */
export function noteKnown(keep, url) {
  const repo = repoOf(url);

  if (isNew(keep, url)) keep.known[repo] = [...keep.known[repo], url].slice(-400);
}

const ALONE_SAID = {
  ask: 'Post, push and approve nothing: end with what you would post, whole, and ask.',
  post: 'Post your reviews and replies without asking. Before an approval, end with what you would approve, and ask.',
  all: 'Post your reviews and replies, and approve what is ready, without asking.',
};

/** What a look says to a chat that keeps going: what it may do alone, the PRs that are new to it, the question of its
 *  that nobody answered yet, and that its own schedule is not needed. */
export function keepText(session, keep, fresh) {
  const { clock, prompt } = ownRun(session);
  const cron = clock?.cron && keep.over && onlyPrs(prompt);

  return [
    'This chat keeps going by itself, and nobody is here now.',
    ALONE_SAID[keep.may],
    'Merging is mine, always.',
    fresh.length && `New to you, to be reviewed as the others were: ${fresh.join(' ')}.`,
    session.closing &&
      `Your question still stands: “${session.closing}”. Go on without it, and if you say more than “Nothing new”, end with it again.`,
    cron && 'The board wakes you when a PR moves: delete your own schedule for this.',
  ]
    .filter(Boolean)
    .join(' ');
}

// ---- begun and stopped -------------------------------------------------------------------------------------------------
const ALL_OF_MINE = /\bmy\s+(?:own\s+|open\s+)*PRs?\b/i;

/** Whether the board can watch what the words are about: a repo it knows, or the chat's own PRs. */
const canWatch = (text, scope) =>
  !!scope || !(ALL_OF_MINE.test(text) || /\b(?:all|every|each|any)\b[^.\n]{0,50}\bPRs?\b/i.test(text));

/** Your last word on what it may do alone, from the last days', the newest first. */
const mayBefore = session =>
  session.said
    .toReversed()
    .map(({ text }) => saidIn(text) === 'starts' && mayIn(text))
    .find(Boolean);

/** What the chat posted in turns no word of yours began, so far. */
const mayDone = session => (session.didAlone?.approved ? 'all' : session.didAlone?.posted ? 'post' : null);

/** A chat keeps going from now on. @param {{ by: string, text?: string, at?: string, may?: string | null }} how */
export function startKeep(session, how) {
  const { by, text = '', at = iso(Date.now()), may = null } = how;
  const was = keeps[session.id];
  const heard = [text, ...session.said.toReversed().map(said => said.text)].filter(one => saidIn(one) === 'starts');
  const repos = reposKnown(session);
  const scope = scopeIn(text, repos) || heard.map(one => scopeIn(one, repos)).find(Boolean) || null;

  keeps[session.id] = {
    on: true,
    at,
    by,
    repos: [...new Set([...(was?.repos || []), ...(scope?.repos || [])])],
    drafts: scope ? scope.drafts || !!was?.drafts : !!was?.drafts,
    may: may || mayIn(text) || was?.may || mayBefore(session) || mayDone(session) || 'ask',
    over: canWatch(text, scope) && (was?.over ?? true),
    known: was?.known || {},
    rounds: was?.rounds || [],
    off: null,
    upTo: later(at, was?.upTo),
    ...(was?.loop && { loop: was.loop }),
  };

  if (was?.loop) switchLoop(was.loop, true);

  console.log(
    `[peixairada] chat ${session.id}: keeps going, by ${by}${keeps[session.id].repos.length ? `, at ${keeps[session.id].repos.length} whole repo(s)` : ''}`,
  );

  kept(session);
}

/** It keeps going no more. `by`: words, button, done, over (nothing left open), clock (its own is gone). `said`: when,
 *  if by your word, which may be from before the server was up: the word after it is still to be heard. */
export function stopKeep(session, by, said = iso(Date.now())) {
  const keep = keepOn(session);

  if (!keep) return;
  const { clock, watch } = ownRun(session);
  const now = indexing ? msOf(said) : Date.now();
  const at = Math.max(now, msOf(clock?.from), msOf(watch?.at)); // what runs now does not begin it again
  const yours = by === 'words' || by === 'button';

  Object.assign(keep, { on: false, off: { at: iso(at), by }, ...(yours && { upTo: later(said, keep.upTo) }) });
  if (keep.loop && yours) switchLoop(keep.loop, false);
  console.log(`[peixairada] chat ${session.id}: keeps going no more, by ${by}`);
  kept(session);
}

/** A loop's chat (loops/chat.mjs): it keeps going by that loop's clock, till one of them is stopped. */
export function keepLoop(session, loop) {
  const was = keeps[session.id];

  if (was?.on && was.loop === loop.id) return;

  keeps[session.id] = {
    ...{ at: iso(Date.now()), by: 'clock', repos: [], drafts: false, may: 'ask', over: false, known: {}, rounds: [] },
    upTo: iso(Date.now()),
    ...was,
    on: true,
    off: null,
    loop: loop.id,
  };

  kept(session);
}

const STANDING = /\b(?:from now on|always|by yourself|without asking|automatically|every time|each time)\b/i;

/** Your words, as they come into the chat (the fold): begun, gone on with, stopped, or its limits changed. A boot folds
 *  every chat's again: one no later than what it took last (`upTo`) is old, whatever you pressed since, and one said
 *  while the server was down is not. A chat that never kept going begins by no word of a boot's, nor by one it was copied
 *  with: that is the word of the chat it is a branch of. */
export function heardKeep(session, text, at) {
  const keep = keeps[session.id];
  const copied = msOf(at) < (session.bornAt || 0) - COPIED_MS;

  if (keep?.upTo ? msOf(at) <= msOf(keep.upTo) : indexing || copied) return;

  const said = /^\/loop\b/.test(text)
    ? /^\/loop\s+(?:stop|cancel|end)\b/.test(text)
      ? 'stops'
      : 'loops'
    : saidIn(text);

  if (said === 'stops') return void (keep?.on && stopKeep(session, 'words', at));

  if (said === 'goes on') {
    const other = (session.said.at(-2)?.at || 0) > msOf(keep?.off?.at) + 1000; // …of something you said since

    if (keep && !keep.on && keep.off?.by !== 'over' && !other) startKeep(session, { by: 'words', at });
    return;
  }

  if (said === 'loops' || said === 'starts') {
    // a loop of something else has no PR to look at: its own clock says it, once it is set (tendKeep)
    if (onlyPrs(text) || (said === 'starts' && (keep || session.prs.length))) {
      startKeep(session, { by: said === 'loops' ? 'loop' : 'words', text, at });
    }

    return;
  }

  const may = keep?.on && STANDING.test(text) ? mayIn(text) : null;

  if (may && may !== keep.may) {
    Object.assign(keep, { may, upTo: at });
    kept(session);
  }
}

/** Its own watch on PRs, or a clock it set to come back by itself, running now. */
export function ownRun(session) {
  const held = heldWake(session); // one the board has, its claude gone
  const wake = held ? { ...held, at: iso(held.at), from: iso(held.from) } : nextWake(session);
  const clock = wake && (wake.kind === 'loop' || wake.recurring) ? wake : null;
  const watch = runningTasks(session).find(task => task.watch && watchesPrs(task.what)) || null;

  return { clock, watch, prompt: held?.prompt || (clock ? promptOf(session, clock) : '') };
}

const promptOf = (session, wake) =>
  [...(session.wakes?.values() || [])].find(one => one.kind === wake.kind && iso(one.from) === wake.from)?.prompt || '';

/** One with no word of yours: its Claude set a clock or a watch by itself, after you last stopped it. */
function startsItself(session) {
  const keep = keeps[session.id];
  const { clock, watch, prompt } = ownRun(session);
  const since = watch?.at || clock?.from;

  if (!since || msOf(since) <= msOf(keep?.off?.at) || isDone(session)) return;
  const text = watch ? watch.what : prompt || clock.what;

  startKeep(session, { by: watch ? watch.kind : clock.kind, text, at: since });
}

/** Whether nothing is left for it: every PR of its own merged or closed, no repo, no clock or watch of its own. */
function isOver(session, keep, now) {
  if (keep.repos.length || now - msOf(keep.at) < GRACE_MS || statusOf(session) === 'working') return false;
  const { clock, watch } = ownRun(session);

  if (clock || watch) return false;
  return !session.prs.some(pr => pr.home && (!pr.state || ['open', 'draft'].includes(pr.state)));
}

// ---- its rounds --------------------------------------------------------------------------------------------------------
/** A turn no word of yours began, ended (the fold, a re-read's too). @param {Round} round */
export function noteRound(session, round) {
  session.rounds.push(round);
  if (session.rounds.length > ROUNDS_MAX) session.rounds.shift();
}

/** The round a word of yours on GitHub is of: the one it was said in, by GitHub's clock, else the one just over. */
const roundOf = (rounds, time) =>
  rounds.find(round => time >= msOf(round.at) - 5000 && time <= msOf(round.end) + 5000) ||
  rounds.findLast(round => time > msOf(round.end) && time <= msOf(round.end) + 60_000);

/** What a round did to the PRs, by GitHub's own record of you while it ran. */
function didIn(round, urls, rounds) {
  const did = { approved: [], changes: [], said: 0 };

  for (const url of urls) {
    const label = prParts(url)?.label || url;

    for (const { w: who, k: kind, s: state, a: at } of prLogs[url]?.ev || []) {
      if (who !== '' || roundOf(rounds, msOf(at)) !== round) continue;
      if (kind === 'review' && state === 'APPROVED') did.approved.push(label);
      else if (kind === 'review' && state === 'CHANGES_REQUESTED') did.changes.push(label);
      else if (kind === 'review' || kind === 'comment') did.said++;
    }
  }

  return { ...did, approved: [...new Set(did.approved)], changes: [...new Set(did.changes)] };
}

/** The rounds the transcript has, into those kept: a chat read from its tail alone has the last of them. */
function takeRounds(session, keep, now) {
  const had = new Map(keep.rounds.map(round => [round.end, round]));
  let changed = false;

  const urls = [...new Set([...session.prs.map(pr => pr.url), ...keepPrs(session, keep).prs.map(pr => pr.url)])];

  for (const round of session.rounds) {
    const was = had.get(round.end);

    if (was && now - msOf(round.end) > DID_MS) continue;
    const did = didIn(round, urls, session.rounds);
    const some = did.approved.length || did.changes.length || did.said;
    const next = some ? { ...round, did, ...(round.out === 'quiet' && { out: 'did' }) } : was || round;

    if (was && JSON.stringify(next) === JSON.stringify(was)) continue;
    had.set(round.end, next);
    changed = true;
  }

  if (!changed) return false;

  keep.rounds = [...had.values()].sort((left, right) => left.end.localeCompare(right.end)).slice(-ROUNDS_MAX);

  return true;
}

// ---- the clock's turn --------------------------------------------------------------------------------------------------
function tendKeep(session, now) {
  if (inHold(session.id)) return; // a tick or a delete that can be taken back still
  if (isRemoved(session) || forgotten(session) || hiddenRun(session.id)) return stopKeep(session, 'done');
  if (!keepOn(session)) startsItself(session);
  const keep = keepOn(session);

  if (!keep) return;

  if (keep.loop) {
    // ticked done till its loop's next time; over with the loop, or once that has another chat
    const loop = loopById(keep.loop);

    if (!loop?.on || markOf(keep.loop).chat !== session.id) stopKeep(session, 'over');
    else if (takeRounds(session, keep, now)) kept(session);
    return;
  }

  if (isDone(session)) return stopKeep(session, 'done');
  if (isOver(session, keep, now)) return stopKeep(session, 'over');
  for (const repo of keep.repos) void listRepo(repo, now);
  if ([baseline(keep), takeRounds(session, keep, now)].includes(true)) kept(session);
}

export function keepsTick(now = Date.now()) {
  if (indexing) return;

  for (const session of sessions.values()) {
    if (!keeps[session.id] && !session.alive) continue;

    try {
      tendKeep(session, now);
    } catch (error) {
      console.error(`[peixairada] chat ${session.id}: what keeps it going — ${error.message}`);
    }
  }
}

// ---- what the page is told, and your word ------------------------------------------------------------------------------
const listed = names =>
  names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** What it keeps at, in words. */
function whatOf(session, keep) {
  if (keep.loop) return loopById(keep.loop)?.name || 'a loop that is gone';

  if (keep.repos.length) {
    return `every open${keep.drafts ? ' or draft' : ''} PR in ${listed(keep.repos.map(repo => repo.split('/')[1]))}`;
  }

  const own = ownPrs(session);

  if (own.length) return own.length < 3 ? listed(own.map(pr => pr.label)) : `its ${own.length} PRs`;
  const { clock, watch } = ownRun(session);

  return clock?.what || watch?.what || 'its PRs';
}

/** When a loop of the board's is next due. */
const loopAt = id => {
  const loop = loopById(id);
  const at = loop?.on ? nextDue(loop, Date.now()) : NaN;

  return at > 0 ? iso(at) : null;
};

/** For the page: null for a chat that does not, and did not lately. @param {{ looking: any, due: any, hold: any }} wait */
export function keepSaid(session, wait) {
  const keep = keeps[session.id];

  if (
    !keep ||
    isDone(session) ||
    (!keep.on && !(Date.now() - msOf(keep.off?.at) < STOPPED_MS && keep.off.by !== 'over'))
  ) {
    return null;
  }

  const { clock, watch, prompt } = keep.on ? ownRun(session) : { clock: null, watch: null, prompt: '' };
  const term = drawerOf(session);

  return {
    on: keep.on,
    at: keep.at,
    ...(keep.off && { off: keep.off.at }),
    what: whatOf(session, keep),
    ...(keep.loop && { loop: keep.loop, clock: loopAt(keep.loop) }),
    whole: !!keep.repos.length,
    may: keep.may,
    of: keepPrs(session, keep).prs.length,
    ...(clock && !(keep.over && onlyPrs(prompt)) && { clock: clock.at }),
    ...(watch && { watch: true }),
    ...wait,
    ungated: !!session.alive && !term?.gate, // a claude started before this, or elsewhere: merging is only asked of it
    rounds: keep.rounds.slice(-40),
  };
}

/** Your word at its foot, or in its menu: on or off, what it may do alone, or fewer whole repos (`repos`, of those it has).
 *  Answers why its own watch was not told. */
export async function setKeep(session, body) {
  const mine = keeps[session.id];
  const upTo = iso(Date.now()); // over any word before it

  if (Array.isArray(body.repos) && mine) {
    Object.assign(mine, { repos: mine.repos.filter(repo => body.repos.includes(repo)), upTo });
    kept(session);
  }

  if (LEVELS.includes(body.may) && mine) {
    Object.assign(mine, { may: body.may, upTo });
    kept(session);
  }

  if (body.on === true && !keepOn(session)) startKeep(session, { by: 'button', may: body.may });
  if (body.on !== false || !keepOn(session)) return null;
  const { clock, watch } = ownRun(session);

  stopKeep(session, 'button');
  if (!clock && !watch) return null;

  // what its Claude set would wake it all the same: told once, a turn of its own
  return (
    cannotSay(session) ||
    (
      await sayTo(
        session,
        typedText(
          'stop the loop: end the watches and schedules you set for it, and wait for me',
          'Stop was pressed at the chat’s foot',
        ),
      )
    )?.error ||
    null
  );
}
