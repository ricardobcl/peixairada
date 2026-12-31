// Whether a PR is open, merged or closed: GitHub asked in batches, each PR polled by how recently its chat
// was touched (2026-09-28).
import { execFile } from 'node:child_process';
import { binCache, ghBin } from '../bins.mjs';
import { dbOpen, migrate, stmt } from '../db.mjs';
import { notifyPr, takeActs } from './acts.mjs';
import { deskSoon } from './desk.mjs';
import { failedWith } from './gh.mjs';
import { ciEvent, logEvents, loggedOf, noteRounds, prEvents, roundsOf } from './ledger.mjs';
import { prMatch } from './mentions.mjs';
import { forgetRef } from './refs.mjs';
import { prFacts, prStep, reviewOf, threadsFor } from './step.mjs';
import { loadOpinions, OPINIONS_STEP } from './opinion.mjs';
import { loadTies, settleTie, TIES_OWN_STEP, TIES_STEP } from './ties.mjs';
import {
  moveTurn,
  PR_FIELDS,
  PR_MORE,
  prChecks,
  prPeople,
  prRefs,
  prTurn,
  pruneTurns,
  setTurnsDirty,
  THREAD_FIELDS,
  turnsDirty,
} from './turn.mjs';
import { offline, OFFLINE_MS, slept } from '../offline.mjs';
import { broadcast, schedulePush } from '../sse.mjs';
import { forgotten, isDone, prLogs, prTurns, saveState, sessions } from '../state.mjs';
import { keeperOf } from '../keep/keeps.mjs';
import { looksFirst } from '../waits.mjs';

// ---- …and whether they are open, merged or closed --------------------------------------------
// The transcript never says, so the colour comes from GitHub through `gh` — the user's own
// authenticated CLI, which reads its token from its config and so works from the app's bare
// launchd environment too. One GraphQL call covers a whole batch. Every PR is asked about once per
// run — titles head every card — and then **polled by how recently its chat was touched** (2026-09-28;
// nothing polled before, so a PR merged on GitHub stayed open on the card until its chat was opened):
// touched is a word in the chat, or a page opening it. A chat past the last row of PR_POLL is not
// polled at all; opening it asks at once and makes it recent again. A PR said again live, or on the
// chat being opened, is asked about unless it was within PR_TTL_MS.
const PR_POLL = [
  // [touched within, asked every]
  [60 * 60_000, 60_000], // the last hour: every minute
  [24 * 60 * 60_000, 5 * 60_000], // the last day: every five minutes
  [3 * 24 * 60 * 60_000, 30 * 60_000], // the last three days: every half hour
];

// A PR you wrote or reviewed is also watched by its own clock (2026-09-28): a chat goes quiet exactly while you wait on
// someone, and the push or the reply that answers you is the news. By the newest thing on the PR (prTurn's `last`).
const PR_WATCH_MS = Number(process.env.PR_WATCH_MS || 2 * 60_000);

const PR_WATCH = [
  // [the PR's last event within, asked every]
  [2 * 24 * 60 * 60_000, PR_WATCH_MS], // the last two days: every two minutes
  [14 * 24 * 60 * 60_000, 5 * PR_WATCH_MS], // the last two weeks: every ten
];

const PR_TTL_MS = Number(process.env.PR_TTL_MS || 30_000);
const PR_TTL_ERROR_MS = 60 * 60_000; // a PR we cannot see (private, deleted, no access): back off
// Twenty a call (2026-10-14): in a call of forty, GitHub answered a PR's timeline asked by type from hours before —
// the force-pushes since gone, no error said — and a call of twenty of the same PRs did not.
const PR_BATCH = 20;
const PR_SMALL = 5; // a batch of these that GitHub gives up on is no longer too much at once

export const prStatus = new Map(); // url -> { state, title, turn, step, review, merge, stack, people, checkedAt, … }
const prQueue = new Set();

let prTimer = null;
let prBusy = false;

let prAsking = new Set(); // the batch gh is being asked about now: a sweep or a mention meanwhile waits for it
let prSplit = []; // halves of a batch GitHub refused as a whole, asked before the queue (2026-10-14)

// A small batch GitHub gave up on, till another's answer says whose trouble it was (2026-12-26): one PR it always gives up
// on held back every PR asked with it or after it, sweep after sweep. `prHeavy`: the PRs of one that was the batch's own.
let prAside = null;
const prHeavy = new Set();

let prPause = 0;
let prPauseUntil = 0; // gh failing as a whole (rate-limited, away): the polls back off, 1 min doubling to 30; offline, 1 min
let prOffline = false; // the last call found no network: said once in the log
const prOdd = new Set(); // the PRs GitHub's last answer gave nothing for, with no word of there being none: said once too
let prSweptAt = 0;

// Why GitHub is not read, and when it last was (0: never), told to the pages (2026-12-31): every PR on the board stands as
// it was then, and nothing said so. A login or a missing gh is said at once, any other no once it says it twice, and no
// network after an hour of it, since a Mac wakes before its Wi-Fi does.
export let prBlind = null; // { kind, why, since }
const PR_NO_NET_MS = 60 * 60_000;
const NO_LOGIN = /gh auth login|\bHTTP 401\b|bad credentials/i;
let prHeardAt = 0;
let prLostAt = 0; // the first failure since
let prLost = null; // a PR it was asked about: asked again whatever its own clock says, or a board at rest stays blind

function blindBy(kind, why, url) {
  prLost = url;
  if (prBlind?.kind === kind && prBlind.why === why) return;
  prBlind = { kind, why, since: prHeardAt };
  broadcast('github', { blind: prBlind });
}

function heardPrs() {
  prHeardAt = Date.now();
  prLostAt = 0;
  prLost = null;
  if (!prBlind) return;
  prBlind = null;
  broadcast('github', { blind: null });
}

/** Asked again now, at your press: a gh installed meanwhile is looked for too. */
export function askPrsAgain() {
  if (!binCache.get('gh')?.path) binCache.delete('gh');
  prPause = prPauseUntil = 0;
  sweepPrs();
}

let prMore = true; // PR_MORE asked for, until a GitHub that has not got its fields refuses a PR for it (2026-12-14)
const thQueue = new Set(); // the PRs whose threads' second look is due (threadsDue)
let thBusy = false;
let thPauseUntil = 0; // that look failing as a whole: none for a while
const TH_BATCH = 10;
const TH_PAUSE_MS = 10 * 60_000;

// ---- a merged PR's last answer, kept through a restart (2026-12-07) ----------------------------------------------------
// prStatus is memory alone, so every boot asked GitHub again about every PR of every chat — two in three of them merged,
// an answer that can no longer change. What GitHub said of a PR once it merged is kept in the board's database and is
// prStatus's at the boot, before the transcripts are read: a merged PR is asked about once, ever. A closed one is not
// kept (it can be reopened), nor one GitHub would not show us. A row KEEP_MERGED_MS old goes at the boot: a chat still
// naming its PR asks once more, and keeps it again.
const MERGED_STEPS = [
  'CREATE TABLE merged_prs (url TEXT PRIMARY KEY, info TEXT NOT NULL, at INTEGER NOT NULL)',
  TIES_STEP, // which chat a PR lives on, as its transcript once said (2026-12-14, ties.mjs)
  OPINIONS_STEP, // what a reader said of a chat and a PR the rules could not place (2026-12-14, opinion.mjs)
  TIES_OWN_STEP, // …and which of its PRs the chat made its own, in what order (2026-12-26, ties.mjs)
];

const KEEP_MERGED_MS = 180 * 24 * 60 * 60_000;

/** The table, and what it keeps into prStatus: from the boot once the database is open, before the transcripts. */
export function initPrStore(now = Date.now()) {
  if (!migrate('prs', MERGED_STEPS)) return;
  loadTies();
  loadOpinions();
  const since = now - KEEP_MERGED_MS;

  for (const row of stmt('SELECT url, info, at FROM merged_prs WHERE at >= ?').all(since)) {
    let info = null;

    try {
      info = JSON.parse(row.info);
    } catch {
      // a row that does not read: its PR is asked about again, and kept anew
    }

    if (info?.state === 'merged') prStatus.set(row.url, { ...info, checkedAt: row.at, missing: false });
  }

  stmt('DELETE FROM merged_prs WHERE at < ?').run(since); // last: a database that takes no write now is read all the same
}

/** One look's answer for a merged PR, kept — never at the poll's cost: a failure is logged. */
function keepMerged(url, info) {
  if (!dbOpen() || info.state !== 'merged' || info.missing) return;
  const { checkedAt, missing, facts, threads, ...kept } = info; // the step it kept says done: the facts under it go

  try {
    stmt(
      'INSERT INTO merged_prs (url, info, at) VALUES (?, ?, ?) ON CONFLICT (url) DO UPDATE SET info = excluded.info, at = excluded.at',
    ).run(url, JSON.stringify(kept), checkedAt);
  } catch (error) {
    console.error(`[peixairada] a merged PR not kept — ${error.message}`);
  }
}

/** Asked about within `ttl`. Merged and closed are terminal — never asked about twice; merged, not across a restart either. */
function prFresh(url, ttl = PR_TTL_MS, now = Date.now()) {
  const known = prStatus.get(url);

  if (!known) return false;
  if (!known.missing && (known.state === 'merged' || known.state === 'closed')) return true;
  return now - known.checkedAt < (known.state && !known.missing ? ttl : Math.max(ttl, PR_TTL_ERROR_MS));
}

export const touchedAt = session => Math.max(Date.parse(session.lastActivity) || 0, session.openedAt || 0);

/** How often a chat's PRs are polled, by how long ago it was touched; Infinity past PR_POLL's last row. */
export function prEvery(session, now = Date.now()) {
  const age = now - touchedAt(session);

  return PR_POLL.find(([within]) => age < within)?.[1] ?? Infinity;
}

/** How often a PR with a turn is polled for its own sake, by its newest event; Infinity without one, or past PR_WATCH. */
function prWatch(url, now = Date.now()) {
  const last = Date.parse(prStatus.get(url)?.turn?.last);

  return last ? (PR_WATCH.find(([within]) => now - last < within)?.[1] ?? Infinity) : Infinity;
}

/**
 * The PRs due a look, the most recently touched chat's first: never asked about, or not since the most
 * eager chat mentioning it — or the PR's own watch — asks for. At boot that is every PR, the chats in play first.
 */
export function duePrs(list, now = Date.now()) {
  const every = new Map(); // url -> the shortest interval a chat mentioning it asks for

  for (const session of [...list]
    .filter(chat => !forgotten(chat))
    .sort((left, right) => touchedAt(right) - touchedAt(left))) {
    // a chat done for good asks nothing
    const ms = prEvery(session, now);

    for (const pr of session.prs) if (!(every.get(pr.url) <= ms)) every.set(pr.url, ms);
  }

  return [...every].filter(([url, ms]) => !prFresh(url, Math.min(ms, prWatch(url, now)), now)).map(([url]) => url);
}

/** On the registry poll, and once at boot. */
export function sweepPrs() {
  const now = Date.now();

  if (slept(prSweptAt, now)) prPause = prPauseUntil = 0;
  prSweptAt = now;
  if (now < prPauseUntil) return;
  if (prLost) queuePr(prLost, 0);
  for (const url of duePrs(sessions.values())) queuePr(url, 0); // 0: duePrs has judged it already
}

export function queuePr(url, ttl = PR_TTL_MS) {
  if (prAsked(url) || prFresh(url, ttl)) return;
  prQueue.add(url);

  prTimer ??= setTimeout(() => {
    prTimer = null;
    drainPrQueue();
  }, 250);
}

/** Whether a look at this PR is asked for and not answered yet. */
export const prAsked = url =>
  prQueue.has(url) || prAsking.has(url) || !!prAside?.includes(url) || prSplit.some(half => half.includes(url));

/** Whatever a chat's header and card will show, refreshed if it has aged out. */
export function queueSessionPrs(session) {
  for (const pr of session.prs) queuePr(pr.url);
}

/** What GitHub said of one PR: `found` is prTurn's answer, undefined for a PR it would not show us — `missing`, whose
 *  state and title are what was known before (2026-10-03: they were wiped, and the card's title fell back to Claude's
 *  over an SSO prompt or one field GitHub would not resolve), asked again an hour later. `facts`: what the look said
 *  that the PR's step is read from (prFacts, 2026-12-14) — its review, its merge state and its stack go to the page
 *  with the step; a look with none keeps what was known. */
export function setPrInfo(
  url,
  state,
  title,
  found,
  now = Date.now(),
  people,
  missing = false,
  created = null,
  checks = null,
  refs = null,
  updated = null,
  review = null,
  facts = null,
) {
  const chats = [...sessions.values()].filter(session => session.prs.some(pr => pr.url === url));

  settleTie(url, refs ?? undefined); // its home as it stands, with the branches this look brought: the move below is the home's
  const ticked = chats.filter(isDone);
  const { turn: came, moved, from, released } = moveTurn(url, found, now);

  if (chats.length || prLogs[url]) noteRounds(url, found, moved, now, state); // merged or closed, its round ends there and its history stays (2026-10-17; it went with it)
  const known = prStatus.get(url);
  const turn = missing ? (known?.turn ?? null) : came;

  if (people === undefined) people = known?.people ?? null; // a PR we could not see: who we knew of stands

  if (missing) {
    state = known?.state ?? null;
    title = known?.title ?? null;
    checks = known?.checks ?? null;
  }

  refs ??= known?.refs ?? null; // a PR we could not see keeps the branches we knew
  updated ??= known?.updated ?? null; // GitHub's updatedAt (2026-11-01): the card's matrix numbers the PR updated last
  if (missing || !facts) facts = known?.facts ?? null;

  // the threads' own look, while it is of the PR as it stands (2026-12-14): none left open needs none
  const threads = !facts ? null : facts.threads.open - facts.threads.outdated > 0 ? (known?.threads ?? null) : null;

  // where its review stands (2026-11-23), kept through a look that could not see it; a caller's own word for it stands
  review = facts ? reviewOf(facts, threads) : missing || !review ? (known?.review ?? null) : review;
  const step = facts ? prStep(facts, { waived: !!turn?.waived, threads }) : (known?.step ?? null);
  const open = facts && (facts.state === 'open' || facts.state === 'draft');
  const merge = open ? facts.merge : null;
  const stack = facts ? facts.stack : (known?.stack ?? null);

  prStatus.set(url, {
    state,
    title,
    turn,
    step,
    people,
    checks,
    refs,
    updated,
    review,
    merge,
    stack,
    facts,
    threads,
    checkedAt: now,
    missing,
    created: created ?? known?.created ?? null,
  }); // created: shownPr's

  keepMerged(url, prStatus.get(url));
  deskSoon(); // the PRs place's row of it (desk.mjs)

  const rounds = roundsOf(url);
  const logged = loggedOf(url);
  const said = JSON.stringify(review);
  const stepped = JSON.stringify([step, merge, stack]);
  const same = JSON.stringify(turn);
  const faces = JSON.stringify(people);
  const branches = JSON.stringify(refs);
  const rs = JSON.stringify(rounds);

  for (const session of chats) {
    const pr = session.prs.find(entry => entry.url === url);

    if (
      pr.state !== state ||
      pr.title !== title ||
      pr.checks !== checks ||
      pr.logged !== logged ||
      (pr.updated ?? null) !== updated ||
      JSON.stringify(pr.turn ?? null) !== same ||
      JSON.stringify(pr.people ?? null) !== faces ||
      JSON.stringify(pr.refs ?? null) !== branches ||
      JSON.stringify(pr.rounds ?? null) !== rs ||
      JSON.stringify(pr.review ?? null) !== said ||
      JSON.stringify([pr.step ?? null, pr.merge ?? null, pr.stack ?? null]) !== stepped
    ) {
      pr.review = review;
      pr.step = step;
      pr.merge = merge;
      pr.stack = stack;
      pr.state = state;
      pr.title = title;
      pr.turn = turn;
      pr.people = people;
      pr.checks = checks;
      pr.refs = refs;
      pr.updated = updated;
      pr.rounds = rounds;
      pr.logged = logged;
      schedulePush(session);
    }
  }

  for (const session of chats) if (session.prActs.some(act => !act.url)) takeActs(session); // a push to its branch, now that GitHub has named the branch

  // Said once, as the ball comes back to you — or when a chat you had ticked comes back with it, or the next move after
  // a round let go; never on a chat done for good, and not at all when every chat that mentions it is.
  // A chat that waits on it looks for itself first, and calls you only for what it finds (2026-12-23, waits.mjs).
  if (moved && !looksFirst(url) && (from === 'them' || released || ticked.some(session => !isDone(session)))) {
    notifyPr(
      url,
      turn,
      chats.filter(session => !forgotten(session)),
    );
  }
}

const inChat = url => [...sessions.values()].some(session => session.prs.some(pr => pr.url === url));

/** One PR's answer to a look, taken: its state, turn, step and history, for its chats and the PRs place. `threads` when
 *  the look read who wrote in each too (look.mjs), so none of its own is due. */
export function tookLook(url, pr, me, threads = null) {
  const state = !pr
    ? null
    : pr.state === 'MERGED'
      ? 'merged'
      : pr.state === 'CLOSED'
        ? 'closed'
        : pr.isDraft
          ? 'draft'
          : 'open';

  const turn = pr && me ? prTurn(pr, me, prTurns[url]?.said) : undefined;

  if (pr && me && (prLogs[url] || inChat(url) || keeperOf(url))) {
    // what this look saw, into its ledger — every PR a chat shows (2026-10-17; one you had a turn on before), not one
    // that only the PRs place reads
    const evs = prEvents(pr, me, url);
    const ci = ciEvent(prStatus.get(url), prChecks(pr), pr.headRefOid);

    logEvents(url, ci ? [...evs, ci] : evs);
  }

  if (threads) prStatus.set(url, { ...prStatus.get(url), threads });

  setPrInfo(
    url,
    state,
    pr?.title || null,
    turn,
    Date.now(),
    pr ? prPeople(pr, me) : undefined,
    !pr,
    pr?.createdAt,
    prChecks(pr),
    prRefs(pr),
    pr?.updatedAt || null,
    null,
    pr && me ? prFacts(pr, me, turn) : null,
  );

  if (pr && me) threadsDue(url);
}

/** The state file written, when a look moved a turn in it. */
export function keepTurns() {
  if (!turnsDirty) return;
  setTurnsDirty(false);
  pruneTurns();
  saveState();
}

/** GitHub answers others: the batch set aside is asked again in halves, down to the PR it gives up on — let be as one it
 *  would not show, and asked an hour later. */
function splitAside() {
  const batch = prAside;

  prAside = null;
  if (!batch) return;

  if (batch.length > 1 || !prHeavy.has(batch[0])) {
    for (const url of batch) prHeavy.add(url);
    prSplit.push(...[batch.slice(0, batch.length >> 1), batch.slice(batch.length >> 1)].filter(half => half.length));
    return;
  }

  console.error(`[peixairada] pr status: GitHub gives up on ${batch[0]} — asked again in an hour`);
  setPrInfo(batch[0], null, null, undefined, Date.now(), undefined, true);
}

function drainPrQueue() {
  if (prBusy) return;
  if (!prQueue.size && !prSplit.length) return void prHeavy.clear();
  const bin = ghBin();

  if (!bin) {
    const [url] = prQueue;

    prQueue.clear();
    prSplit = [];
    if (url) blindBy('gh', 'gh, GitHub’s command line, is not installed here', url);
    return;
  } // no gh (yet: findBin looks again in a minute)

  const take = prSplit.shift() || [...prQueue].slice(0, PR_BATCH);

  const batch = [];
  const parts = [];

  for (const url of take) {
    prQueue.delete(url);
    const match = prMatch(url);

    if (!match) continue;

    // owner/repo/number came out of PR_RE, so they cannot break out of the query string
    parts.push(
      `p${batch.length}: repository(owner: "${match[1]}", name: "${match[2]}") { pullRequest(number: ${match[3]}) { ${PR_FIELDS}${prMore ? PR_MORE : ''} } }`,
    );

    batch.push(url);
  }

  if (!batch.length) return drainPrQueue();
  prBusy = true;
  prAsking = new Set(batch);

  execFile(
    bin,
    ['api', 'graphql', '-f', `query={viewer { login } ${parts.join(' ')}}`],
    { timeout: 30_000, maxBuffer: 8e6 },
    (err, stdout, stderr) => {
      prBusy = false;
      prAsking = new Set();

      // A PR we cannot resolve fails its own alias only: gh exits non-zero but still prints the rest. NOT_FOUND is
      // GitHub having nothing there for us (no such PR — an issue's number —, no such repo, or none we may see).
      let data = null;
      let errs = [];
      let none = new Set();
      let refused = false;

      try {
        const body = JSON.parse(stdout || '{}');

        errs = body.errors || [];
        data = body.data;
        none = new Set(errs.filter(error => error.type === 'NOT_FOUND').map(error => error.path?.[0]));
        refused = !data && errs.some(error => error?.locations) && !errs.some(error => error?.type === 'RATE_LIMITED'); // a parse or validation error points into the query
      } catch {
        // not JSON: gh failed before GitHub answered, said below as no data
      }

      if (refused) {
        // GitHub would not run the query as written (2026-10-14): something in one PR of it — asked again in halves, down
        // to that one, let be as a PR it would not show (asked an hour later). It answered: nothing pauses.
        console.error(
          '[peixairada] pr status: GitHub refused the query for',
          batch.length === 1 ? batch[0] : `${batch.length} PRs — asking in halves`,
        );

        if (batch.length > 1) prSplit.unshift(batch.slice(0, batch.length >> 1), batch.slice(batch.length >> 1));
        else if (prMore) {
          // down to one PR and still refused: a GitHub that has not got what PR_MORE asks (an older server) — asked
          // again without it, and so is every PR from here on (2026-12-14); its steps go by the review and the checks
          console.error('[peixairada] pr status: asking without the merge state and the stack from here on');
          prMore = false;
          prSplit.unshift(batch);
        } else setPrInfo(batch[0], null, null, undefined, Date.now(), undefined, true);

        return drainPrQueue();
      }

      if (!data && batch.length > PR_SMALL && /\bHTTP 50[024]\b/.test(stderr)) {
        // GitHub gave up on it at ten seconds: too much at once, not a GitHub that is away. In halves, down to a few.
        prSplit.unshift(batch.slice(0, batch.length >> 1), batch.slice(batch.length >> 1));
        return drainPrQueue();
      }

      if (!data && !prAside && /\bHTTP 50[024]\b/.test(stderr)) {
        // a few, and still: one of them, or GitHub away? The next batch says, or its own halves where none is left
        const others = prQueue.size || prSplit.length;

        if (others || batch.length > 1 || prHeavy.has(batch[0])) {
          prAside = batch;
          if (!others) splitAside();
          return drainPrQueue();
        }
      }

      if (!data) {
        // Nothing learned — offline, rate-limited, a timeout. What the cards show stands (until 2026-09-28 every PR in
        // the batch lost its state and title), the rest of the queue is dropped, and the polls back off.
        const why = failedWith(err, stderr);
        const noNet = offline(why);

        if (!noNet || !prOffline) console.error('[peixairada] pr status:', why);
        prOffline = noNet;
        prQueue.clear();
        prSplit = [];
        prAside = null;
        prHeavy.clear();
        const again = !noNet && !!prPause; // the second no in a row

        if (!noNet) prPause = Math.min(prPause ? prPause * 2 : 60_000, 30 * 60_000);
        prPauseUntil = Date.now() + (noNet ? OFFLINE_MS : prPause);
        prLostAt ||= Date.now();
        if (NO_LOGIN.test(why)) blindBy('login', why, batch[0]);
        else if (again) blindBy(/rate limit/i.test(why) ? 'limit' : '', why, batch[0]);
        else if (noNet && Date.now() - prLostAt > PR_NO_NET_MS) blindBy('net', why, batch[0]);
        return;
      }

      prOffline = false;
      prPause = 0;
      heardPrs();
      prPauseUntil = 0; // back: the sweeps poll again at once, not when a pause of up to 30 min would have run out
      const me = data.viewer?.login || null;
      const odd = [];

      batch.forEach((url, index) => {
        const pr = data?.[`p${index}`]?.pullRequest;
        const known = prStatus.get(url);

        if (!pr && !none.has(`p${index}`) && known?.state) {
          // nothing for it, and not that there is none (an SSO prompt, a hiccup): what is known stands, and it is asked
          // again in its turn. Taken for a PR we may not see, it was let be for an hour (2026-12-26)
          prStatus.set(url, { ...known, checkedAt: Date.now() });
          if (!prOdd.has(url)) odd.push({ url, why: errs.find(error => error.path?.[0] === `p${index}`)?.message });
          prOdd.add(url);
          return;
        }

        prOdd.delete(url);
        if (!pr && none.has(`p${index}`)) forgetRef(url);
        tookLook(url, pr, me);
      });

      if (odd.length) {
        console.error(
          `[peixairada] pr status: GitHub gave nothing for ${odd[0].url}${odd.length > 1 ? ` and ${odd.length - 1} more` : ''}: ${String(odd[0].why || 'no reason said').slice(0, 200)}`,
        );
      }

      splitAside();
      keepTurns();
      drainPrQueue();
    },
  );
}

// ---- …and which review threads wait on you (2026-12-14) -----------------------------------------------------------------
// The look above says how many threads are open; whether one waits on you is who wrote in it last, a connection a
// thread — ten points for twenty PRs where the rest costs one. So it is a look of its own (THREAD_FIELDS), and only
// for an open PR you wrote, reviewed or are asked to review, with a thread neither resolved nor outdated, that GitHub
// updated since the last such look (`threads.at`). What it answers is the step's too: a thread that waits on you is
// a reply. A look that fails changes nothing, and is asked again when the PR next moves or is looked at.
function threadsDue(url) {
  const known = prStatus.get(url);
  const facts = known?.facts;

  if (!facts?.yours || known.missing || (facts.state !== 'open' && facts.state !== 'draft')) return;
  if (facts.threads.open - facts.threads.outdated <= 0 || known.threads?.at === (known.updated || '')) return;
  thQueue.add(url);
  setTimeout(drainThreads, 0);
}

function drainThreads() {
  if (thBusy || !thQueue.size) return;
  if (Date.now() < thPauseUntil) return void thQueue.clear();
  const bin = ghBin();

  if (!bin) return void thQueue.clear();

  const batch = [...thQueue].slice(0, TH_BATCH).filter(url => prMatch(url));

  for (const url of [...thQueue].slice(0, TH_BATCH)) thQueue.delete(url);
  if (!batch.length) return drainThreads();

  // each PR's updatedAt as it stands now: the look is of that PR, and one that moved meanwhile is due another
  const at = new Map(batch.map(url => [url, prStatus.get(url)?.updated || '']));

  const parts = batch.map((url, index) => {
    const match = prMatch(url);

    return `p${index}: repository(owner: "${match[1]}", name: "${match[2]}") { pullRequest(number: ${match[3]}) { ${THREAD_FIELDS} } }`;
  });

  thBusy = true;

  execFile(
    bin,
    ['api', 'graphql', '-f', `query={viewer { login } ${parts.join(' ')}}`],
    { timeout: 30_000, maxBuffer: 8e6 },
    (err, stdout, stderr) => {
      thBusy = false;
      let data = null;

      try {
        data = JSON.parse(stdout || '{}').data;
      } catch {
        // not JSON: gh failed before GitHub answered — nothing learned
      }

      const me = data?.viewer?.login;

      if (!me) {
        console.error(`[peixairada] pr threads: ${failedWith(err, stderr)}`);

        thPauseUntil = Date.now() + TH_PAUSE_MS;
        thQueue.clear();
        return;
      }

      batch.forEach((url, index) => {
        const pr = data?.[`p${index}`]?.pullRequest;
        const known = prStatus.get(url);

        if (!pr || !me || !known?.facts) return;

        const threads = { at: at.get(url), ...threadsFor(pr.reviewThreads?.nodes, me, pr.author?.login === me) };

        if (JSON.stringify(known.threads ?? null) === JSON.stringify(threads)) return;

        const step = prStep(known.facts, { waived: !!known.turn?.waived, threads });
        const review = reviewOf(known.facts, threads);

        prStatus.set(url, { ...known, threads, step, review });
        deskSoon();

        for (const session of sessions.values()) {
          const mine = session.prs.find(entry => entry.url === url);

          if (mine) {
            mine.step = step;
            mine.review = review;
            schedulePush(session);
          }
        }
      });

      if (thQueue.size) drainThreads();
    },
  );
}
