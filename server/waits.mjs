// A chat that waits on somebody looks again by itself (2026-12-23). When a turn ends and what is left is somebody
// else's — a review, a push, CI — the chat's foot says on whom. Once one of its PRs moves, the board types your words
// (the setup's `auto.looks.words`, or the chat's own) into it, and the chat comes back to you only if there is
// something to decide.
//   · Which PRs: those that live on the chat (`pr.home`) and that it works on, open, their step nobody's of yours. All
//     of them are one wait: however many moved, one look, told which.
//   · What moves one: a push, a word or a verdict of somebody else's, a draft put up for review, your review asked
//     again; on your own PR its checks gone red, a conflict, or nothing left between it and its merge.
//   · When: SETTLE_MS after the last of it, and not while a pushed head's checks still run (CHECKS_MS at most).
//   · A chat with a watch of its own on PRs is woken by that: the board looks only where it has not, OWN_MS on.
//   · What it obeys: the limits every loop does (holdOf: paused, the quiet hours, the week's plan, `looks.perDay`), and
//     CHAT_A_DAY a chat. Never into a claude that is not this board's, nor over a draft of yours (terminals/say.mjs).
//   · A question of its own to you does not stop it (2026-12-27): it stands at the chat's foot till you answer, and what
//     is typed under it says so.
//   · A chat that keeps going (keep/keeps.mjs) looks for as long as it does, at whole repos too, a PR new there included:
//     each PR against what it was when the chat was last told of it, whatever turns went by.
//   · Nothing new stays quiet: a reply that begins so is no reply of the chat's (the fold: `session.looked`), and its
//     PR's round is let go (waiveTurn), so a tick stands and no card moves.
// Until the look has answered, the PR's move is held off the chat (`pr.held`: callsChat, notifyPr), and given back to it
// as it was when no look can be had.
import { autoOf, KEEPS_ID, LOOKS_ID, wordsOf } from './auto.mjs';
import { isNew, keeperOf, keepOn, keepPrs, keepStopped, keepText, noteKnown } from './keep/keeps.mjs';
import { watchesPrs } from './keep/words.mjs';
import { holdOf, newRunId, sayLoops } from './loops/engine.mjs';
import { addRun, hiddenRun, patchRun, runById, store } from './loops/store.mjs';
import { notifyPr } from './prs/acts.mjs';
import { shownPr } from './prs/refs.mjs';
import { prStatus, queuePr } from './prs/status.mjs';
import { homeChat } from './prs/ties.mjs';
import { waiveTurn } from './prs/turn.mjs';
import { statusOf } from './sessions.mjs';
import { setup } from './setup.mjs';
import { schedulePush } from './sse.mjs';
import {
  forgotten,
  indexing,
  isDone,
  isRemoved,
  priority,
  prLogs,
  saveState,
  sessions,
  snoozed,
  waits,
  waitsFrom,
} from './state.mjs';
import { naps } from './offline.mjs';
import { runningTasks } from './tasks.mjs';
import { cannotSay, drawerOf, sayTo } from './terminals/say.mjs';
import { killTerm } from './terminals/spawn.mjs';
import { lookText } from './transcript/text.mjs';

export const WAITS_TICK_MS = Number(process.env.WAITS_TICK_MS || 10_000);
const SETTLE_MS = Number(process.env.WAIT_SETTLE_MS || 2 * 60_000);
const AGAIN_MS = SETTLE_MS / 2; // after words that could not be typed
const OWN_MS = Number(process.env.WAIT_OWN_MS || 10 * 60_000);
const CHECKS_MS = 30 * 60_000;
const TAKEN_MS = Number(process.env.WAIT_TAKEN_MS || 3 * 60_000); // words typed that never became a turn
const KEEP_MS = 14 * 86_400_000; // a chat quiet this long looks no more, unless you switch it on
const CHAT_A_DAY = 8;
const AT_ONCE = 2;

/** @typedef {{ head: string | null, word: string, checks: string | null, state: string, conflict: boolean, step: string,
 *    asked: string }} Seen what a PR was like as the wait began, or as the chat was last told of it; `new` for one it never was */
/** @typedef {{ off?: boolean, on?: boolean, words?: string, end?: string, saw?: Record<string, Seen>, due?: { at: number,
 *    last: number, key: string, urls: string[], gave?: boolean, again?: number } | null, asked?: { at: string, urls: string[], run: string, term?: string,
 *    mine?: boolean } | null, hold?: string | null, day?: string, count?: number }} Wait */

const iso = ms => new Date(ms).toISOString();
const msOf = time => Date.parse(time || '') || 0;
const looks = () => autoOf(setup).looks;

/** The chat's last word of a turn: Claude's reply, or a look's that found nothing. */
const endOf = session =>
  [session.lastReplyAt, session.looked?.at].reduce((latest, time) => ((time || '') > latest ? time : latest), '');

// ---- what it waits on --------------------------------------------------------------------------------------------------

/** Whether a PR waits on somebody else, by its step. */
const theirs = known => {
  const step = known?.step?.k;

  return step === 'wait' || !!known?.turn?.waived || (step === 'draft' && !known.facts?.mine); // waived: nothing there needs you
};

/** The chat's PRs this is about: they live here, it works on them, and GitHub showed them. */
const worked = session =>
  session.prs.filter(
    pr =>
      pr.home && (pr.tie === 'owns' || pr.tie === 'works') && shownPr(pr) && ['open', 'draft'].includes(pr.state || ''),
  );

/** Whom a PR waits on, by name, or what. */
export function whom(known) {
  const { facts, step } = known;

  if (!facts) return ['somebody'];
  if (facts.merge?.queued) return ['the merge queue'];
  if (step?.why === 'checks running') return ['CI'];
  if (!facts.mine) return [facts.author || 'its author'];
  if (facts.decision === 'changes' && facts.by.length) return facts.by;
  return facts.requested.length ? facts.requested : ['a review'];
}

const listed = names => (names.length < 3 ? names.join(' and ') : `${names[0]} and ${names.length - 1} others`);

/** @typedef {{ end: string, prs: { url: string, label: string }[], on: string[], whole?: boolean,
 *    keep?: import('./keep/keeps.mjs').Keep }} Waiting */

/** A chat's wait, or null: the PRs that wait on somebody else, and on whom. Reads only. @returns {Waiting | null} */
function waitOf(session) {
  if (!session.file || isRemoved(session) || forgotten(session) || hiddenRun(session.id) || snoozed[session.id]) {
    return null;
  }

  const end = endOf(session);

  const keep = keepOn(session);

  if (keep) return { end, ...keepPrs(session, keep), on: [], keep };
  if (!end) return null;
  const saw = waits[session.id]?.saw || {};

  const prs = worked(session).filter(
    pr => (theirs(prStatus.get(pr.url)) || saw[pr.url]) && !keeperOf(pr.url), // …nor one a chat that keeps going has
  );

  const waiting = prs.filter(pr => theirs(prStatus.get(pr.url)));

  if (!prs.length) return null;

  return {
    end,
    prs,
    on: [...new Set((waiting.length ? waiting : prs).flatMap(pr => whom(prStatus.get(pr.url) || {})))],
  };
}

/** Whether the chat looks by itself: its own switch, else Settings', for a turn ended since the board first kept this and
 *  not long ago. */
function lookOn(session, end, now = Date.now()) {
  const rec = waits[session.id];

  if (keepOn(session)) return true;
  if (rec?.off || (keepStopped(session) && !rec?.on)) return false;
  if (looks().only === 'pinned' && !priority.includes(session.id)) return !!rec?.on;
  return !!rec?.on || (looks().on && end >= (waitsFrom || '') && now - msOf(end) < KEEP_MS);
}

// ---- what moved --------------------------------------------------------------------------------------------------------

const wordsIn = url =>
  (prLogs[url]?.ev || []).filter(entry => entry.w && (entry.k === 'review' || entry.k === 'comment'));

const newest = events => events.reduce((latest, entry) => (entry.a > latest ? entry.a : latest), '');

/** @type {Seen} */
const NEVER = { head: null, word: '', checks: null, state: 'new', conflict: false, step: '', asked: '' };

/** A PR as it is now, for the next look to be told what changed. @returns {Seen} */
function seenNow(url) {
  const known = prStatus.get(url);

  return {
    head: known.refs?.headOid || null,
    word: newest(wordsIn(url)),
    checks: known.checks || null,
    state: known.state,
    conflict: !!known.facts?.merge?.conflict,
    step: known.step?.k || '',
    asked: (known.facts?.asked && known.facts.askedAt) || '',
  };
}

const SAID = { APPROVED: 'approved it', CHANGES_REQUESTED: 'asked for changes', COMMENTED: 'reviewed it' };

/** What somebody else did to a PR since `was`, in words; none for what you did yourself. @param {Seen} was */
function newsOf(url, was) {
  const known = prStatus.get(url);
  const now = seenNow(url);
  const { facts } = known;
  const events = prLogs[url]?.ev || [];
  const out = [];

  if (was.state === 'new') return [`new, by ${facts?.author || 'somebody'}`];
  if (now.state === 'open' && was.state === 'draft') out.push('it’s up for review');

  if (now.head && was.head && now.head !== was.head) {
    const push = events.filter(entry => entry.k === 'push').at(-1);

    if (push?.w !== '') out.push(`${push?.w || facts?.author || 'its author'} ${push?.f ? 'force-pushed' : 'pushed'}`);
  }

  const said = new Map(); // who → the last thing they said

  for (const entry of wordsIn(url)) if (entry.a > was.word) said.set(entry.w, SAID[entry.s] || 'commented');
  for (const [who, what] of said) out.push(`${who} ${what}`);
  if (now.asked && now.asked > was.asked) out.push('your review is asked for again');

  if (facts?.mine) {
    if (now.checks === 'fail' && was.checks !== 'fail') out.push('CI went red');
    if (now.conflict && !was.conflict) out.push(`it conflicts with ${facts.base || 'its base'}`);
    if (now.step === 'merge' && was.step !== 'merge' && !said.size) out.push('nothing is left before its merge');
  } else if (was.checks === 'pending' && ['pass', 'fail'].includes(now.checks) && now.head === was.head) {
    out.push(now.checks === 'pass' ? 'CI passed' : 'CI went red');
  }

  return out;
}

/** Whether the chat has a watch of its own on PRs: a monitor, or a script left running. */
const ownWatch = session => runningTasks(session).some(task => task.watch && watchesPrs(task.what));

/** Whether a word or a push of yours on GitHub came after the move: you are on it already. */
const youWere = (url, since) => (prLogs[url]?.ev || []).some(entry => entry.w === '' && msOf(entry.a) > since);

/** Whether your own last word on a PR, which is the chat's too, is on it as it stands. */
function answered(url, was) {
  const { facts } = prStatus.get(url);
  const now = seenNow(url);

  if (was.state === 'new') return facts?.reviewed?.oid === now.head;
  if (now.head === was.head && now.word === was.word) return false;
  if (!facts?.mine) return facts?.reviewed?.oid === now.head && facts.reviewed.at >= now.word;
  return newest((prLogs[url]?.ev || []).filter(entry => entry.w === '')) > now.word && now.head === was.head;
}

/** What a look is told: the PR and what happened to it, or how many of how many moved and each. */
export function movedSaid(moved, total) {
  const each = moved.map(({ label, news }) => `${label}: ${news.join(', ')}`);

  return total === 1 ? each[0] : `${moved.length} of ${total} PRs moved. ${each.join('; ')}`;
}

// ---- the look ----------------------------------------------------------------------------------------------------------

const labelOf = (wait, url) => wait.prs.find(pr => pr.url === url)?.label || url;

/** What is typed under a question of the chat's that you did not answer yet. */
const askedStill = session =>
  session.closing && !isDone(session)
    ? `This chat keeps going by itself while your question stands: “${session.closing}”. If you say more than “Nothing new”, end with it again.`
    : '';

/** The PRs' moves kept off the chats they would call while this one looks, or given back to them. */
function hold(session, urls, held) {
  for (const chat of sessions.values()) {
    let changed = false;

    for (const pr of chat.prs) {
      const now = held && urls.includes(pr.url) && (chat === session || pr.home);

      if (pr.held && pr.held !== session.id) continue; // another chat's look has it
      if (!!pr.held === now) continue;
      if (now) pr.held = session.id;
      else delete pr.held;
      changed = true;
    }

    if (changed) schedulePush(chat);
  }
}

/** The PRs whose moves this chat's look keeps, on whichever chat they live. */
const heldBy = session =>
  [...sessions.values()].flatMap(chat => chat.prs.filter(pr => pr.held === session.id).map(pr => pr.url));

/** No look can be had: what came round is yours again, as on a chat that never looks. */
function giveBack(session, rec) {
  const told = [...sessions.values()].flatMap(chat =>
    chat.prs.filter(pr => pr.held === session.id && pr.turn?.you).map(pr => ({ chat, pr })),
  );

  if (rec.due) rec.due.gave = true; // once: what moves next is held again

  hold(session, [], false);
  for (const { chat, pr } of told) notifyPr(pr.url, pr.turn, [chat]);
}

const asking = new Set(); // chats whose words are on their way

async function look(session, rec, wait, now) {
  const { urls } = rec.due;
  const total = wait.prs.length;
  const moved = urls.map(url => ({ label: labelOf(wait, url), news: newsOf(url, rec.saw[url]) }));
  const why = [nap.said(now), movedSaid(moved, total)].filter(Boolean).join('. '); // slept through: one look for it all
  const fresh = urls.filter(url => rec.saw[url].state === 'new');
  const seen = Object.fromEntries(urls.map(url => [url, seenNow(url)]));

  const id = newRunId();

  rec.asked = { at: iso(now), urls, run: id };
  asking.add(session.id);
  let failed;

  try {
    const said = await sayTo(
      session,
      lookText(
        rec.words || looks().words,
        why,
        total - urls.length,
        wait.keep ? keepText(session, wait.keep, fresh) : askedStill(session),
      ),
    );

    failed = said.error;
    if (said.term) Object.assign(rec.asked, { term: said.term, mine: true });
  } catch (error) {
    failed = error.message;
  } finally {
    asking.delete(session.id);
  }

  if (failed) {
    // yours meanwhile, and tried again in a while: a draft is sent, a question answered
    if (rec.hold !== failed) console.error(`[peixairada] chat ${session.id}: it could not look again — ${failed}`);
    Object.assign(rec, { asked: null, hold: failed });
    if (rec.due) rec.due.again = Date.now() + AGAIN_MS;
    giveBack(session, rec);
  } else {
    const day = iso(now).slice(0, 10);

    rec.count = rec.day === day ? (rec.count || 0) + 1 : 1;
    rec.day = day;
    rec.hold = null;

    if (wait.keep) {
      Object.assign(rec.saw, seen);
      for (const url of urls) noteKnown(wait.keep, url);
    }

    addRun({
      id,
      loop: wait.keep ? KEEPS_ID : LOOKS_ID,
      name: wait.keep ? 'A chat that keeps going' : 'A chat that waits',
      do: 'look',
      at: iso(now),
      why: 'event',
      chat: session.id,
      said: why,
    });

    console.log(`[peixairada] chat ${session.id}: looks again — ${why}`);
  }

  saveState();
  sayLoops();
  schedulePush(session);
}

/** A look answered, or came to nothing. */
function settle(session, rec, now) {
  const { asked } = rec;
  const looked = session.looked?.at > asked.at ? session.looked : null;
  const over = looked || (session.lastReplyAt || '') > asked.at || (session.lastUserAt || '') > asked.at;

  if (!over && (statusOf(session) === 'working' || statusOf(session) === 'needs-input')) return;
  if (!over && now - msOf(asked.at) < TAKEN_MS) return;
  const run = runById(asked.run);

  if (looked?.quiet) {
    for (const url of asked.urls) waiveTurn(url);
    const term = asked.mine && drawerOf(session);

    if (term && term.id === asked.term && !term.clients.size) killTerm(term); // resumed for this alone
  }

  if (run) {
    patchRun(run, {
      end: iso(now),
      ok: !!over,
      found: !looked?.quiet,
      landed: !over ? 'failed' : looked?.quiet ? 'nothing' : 'told',
      ...(!over && { error: 'it never answered' }),
    });
  }

  hold(session, [], false);
  Object.assign(rec, { asked: null, due: null, hold: over ? null : 'it never answered', end: '' });
  saveState();
  sayLoops();
  schedulePush(session);
}

/** A look's turn is over (the fold): settled at once, not at the next tick. */
export function lookEnded(session) {
  setImmediate(() => {
    const rec = waits[session.id];

    if (rec?.asked && !asking.has(session.id)) settle(session, rec, Date.now());
  });
}

/** A wait's PRs as they stood when it began: each once GitHub was asked after the turn's end. True when any came in. */
function begin(rec, wait) {
  let changed = false;

  if (rec.end !== wait.end) {
    Object.assign(rec, { end: wait.end, saw: {}, due: null, hold: null });
    changed = true;
  }

  for (const { url } of wait.prs) {
    if (rec.saw[url]) continue;

    if ((prStatus.get(url)?.checkedAt || 0) > msOf(wait.end)) {
      rec.saw[url] = seenNow(url);
      changed = true;
    } else queuePr(url, 0);
  }

  return changed;
}

/** The same of a chat that keeps going: each PR as it was when the chat was last told of it, not when its last turn ended,
 *  but for a turn its own watch or clock began, which had it all before it. */
function beginKeep(session, rec, wait) {
  const { keep, end, prs, whole } = wait;
  const last = session.rounds.at(-1);
  let changed = !rec.saw;

  rec.saw ||= {};

  if (rec.end !== end) {
    if (rec.end !== undefined && last?.end === end && last.by !== 'look') {
      for (const { url } of prs) noteKnown(keep, url);
      Object.assign(rec, { saw: {}, due: null });
    }

    Object.assign(rec, { end, hold: null });
    changed = true;
  }

  for (const { url } of prs) {
    const known = prStatus.get(url);

    if (!known?.state || !['open', 'draft'].includes(known.state)) {
      if (!known) queuePr(url, 0);
      continue;
    }

    const was = rec.saw[url];

    if (was && !answered(url, was)) continue;
    const news = !was && isNew(keep, url) && (known.state === 'open' || keep.drafts);

    rec.saw[url] = news ? NEVER : seenNow(url);
    if (!news) noteKnown(keep, url);
    changed = true;
  }

  // merged or closed since: gone from its PRs, once each of its repos was listed
  if (whole) for (const url of Object.keys(rec.saw)) if (!prs.some(pr => pr.url === url)) delete rec.saw[url];
  return changed;
}

/** What moved of a wait since it began, noted. True when it has settled and a look is due. */
function due(rec, wait, now, settles = SETTLE_MS) {
  // …of those GitHub has said: after a restart a repo is listed before each of its PRs is asked after
  const urls = wait.prs.map(pr => pr.url).filter(url => rec.saw[url] && prStatus.has(url));

  // you wrote or pushed there yourself since: it is as you left it
  if (!wait.keep) for (const url of urls) if (rec.due && youWere(url, rec.due.at)) rec.saw[url] = seenNow(url);
  const moved = urls.filter(url => newsOf(url, rec.saw[url]).length);

  if (!moved.length) {
    rec.due = null;
    return false;
  }

  const key = JSON.stringify(moved.map(url => [url, newsOf(url, rec.saw[url])]));

  if (rec.due?.key !== key) rec.due = { at: rec.due?.at || now, last: now, key, urls: moved };

  const checking =
    now - rec.due.at < CHECKS_MS &&
    moved.some(url => prStatus.get(url).checks === 'pending' && seenNow(url).head !== rec.saw[url].head);

  return now - rec.due.last >= settles && !checking;
}

/** What the limits are asked of: Settings' looks a day, or for the chats that keep going each loop's. */
const limitsOf = keep => (keep ? { id: KEEPS_ID, do: 'goal' } : { id: LOOKS_ID, do: 'goal', perDay: looks().perDay });

let dirty = false; // a wait begun or moved, for the state file at the tick's end

/** The clock's turn of one chat. */
function tick(session, now) {
  const rec = waits[session.id];

  if (rec?.asked) return void (asking.has(session.id) || settle(session, rec, now));
  const status = statusOf(session);
  const at = status === 'working' || status === 'needs-input';

  if (at && !keepOn(session)) return; // a turn: what it waits on is read as it ends
  if (session.prs.some(pr => pr.home && !prStatus.has(pr.url))) return; // the boot: GitHub has not said yet
  const wait = waitOf(session);

  if (!wait || !lookOn(session, wait.end, now)) {
    if (rec?.due || (rec?.saw && !keepStopped(session))) {
      giveBack(session, rec);
      // one you stopped is told, once it goes on, what moved since
      Object.assign(rec, { end: '', due: null, ...(!keepStopped(session) && { saw: undefined }) });
      dirty = true;
      schedulePush(session);
    }

    return;
  }

  const kept = (waits[session.id] ||= {});
  const was = JSON.stringify([kept.hold, !!kept.due]);

  if (wait.keep ? beginKeep(session, kept, wait) : begin(kept, wait)) {
    dirty = true;
    schedulePush(session);
  }

  if (at) return; // at work: what moves meanwhile is noted, and told once it is over

  const settled = due(kept, wait, now, ownWatch(session) ? OWN_MS : SETTLE_MS);
  const day = iso(now).slice(0, 10);

  const no =
    kept.due &&
    (cannotSay(session) ||
      holdOf(limitsOf(wait.keep), now)?.said ||
      (!wait.keep && kept.day === day && kept.count >= CHAT_A_DAY ? `it has looked ${CHAT_A_DAY} times today` : null));

  if (no) {
    // at once, not when it has settled: the PR called you as it moved (looksFirst), and would again (2026-12-31)
    kept.hold = no;
    giveBack(session, kept);
  } else if (settled) {
    if (now >= (kept.due.again || 0) && Object.values(waits).filter(one => one.asked).length < AT_ONCE) {
      look(session, kept, wait, now);
    }
  } else kept.hold = kept.due?.again ? kept.hold : cannotSay(session);

  if (kept.due && !kept.due.gave && !kept.hold) hold(session, kept.due.urls, true);
  else if (!kept.due && heldBy(session).length) giveBack(session, kept); // a move there is no news in: yours

  if (JSON.stringify([kept.hold, !!kept.due]) !== was) {
    dirty = true;
    schedulePush(session);
  }
}

const nap = naps();

export function waitsTick(now = Date.now()) {
  nap.beat(now);
  if (indexing || !store.loaded) return;

  for (const session of sessions.values()) {
    try {
      if (session.prs.length || waits[session.id]?.asked || keepOn(session)) tick(session, now);
    } catch (error) {
      console.error(`[peixairada] chat ${session.id}: its wait — ${error.message}`);
    }
  }

  if (dirty) saveState();
  dirty = false;
}

/** A PR come round to you whose chat is going to look at it first: held off the chat, and true — nobody is called yet. */
export function looksFirst(url) {
  const session = keeperOf(url) || homeChat(url);
  const rec = session && waits[session.id];

  if (!rec?.saw?.[url] || !lookOn(session, rec.end) || cannotSay(session)) return false;
  if (holdOf(limitsOf(keepOn(session)), Date.now())) return false;
  hold(session, [...heldBy(session), url], true);
  return true;
}

// ---- what the page is told, and your word ------------------------------------------------------------------------------

/** A chat's wait for the page: on whom, over which PRs, its switch, and what stands in the way of a look. */
export function waitSaid(session) {
  if (indexing || !session.prs.length || keepOn(session)) return null;
  const status = statusOf(session);
  const looking = !!session.look;
  const busy = !looking && (status === 'working' || status === 'needs-input');
  const wait = waitOf(session);

  if (!wait) return null;
  const rec = waits[session.id] || {};
  const on = lookOn(session, wait.end);
  const first = wait.prs[0];

  return {
    on: listed(wait.on),
    of: wait.prs.length,
    pr: first.label,
    sw: on,
    words: rec.words || '',
    looking,
    busy,
    due: !!rec.due && !looking && !rec.hold,
    own: ownWatch(session),
    hold: on ? rec.hold || cannotSay(session) : null,
    asks: !!session.closing && !isDone(session),
    looked: session.looked?.quiet ? { at: session.looked.at, why: session.looked.why } : null,
  };
}

/** What a chat that keeps going is at: looking now, about to, or what stands in the way of it (keepSaid). */
export function keepNow(session) {
  const rec = waits[session.id] || {};

  return {
    ...(session.look && { looking: session.look.why }),
    ...(rec.due && !session.look && !rec.hold && { due: rec.due.urls.length }),
    ...(cannotSay(session) && { hold: cannotSay(session) }),
    ...(rec.hold && { hold: rec.hold }),
  };
}

/** Its switch, or its words. */
export function setWait(session, body) {
  const rec = (waits[session.id] ||= {});

  if (typeof body.on === 'boolean') {
    delete rec.off;
    delete rec.on;
    if (!body.on) rec.off = true;
    else if (!lookOn(session, endOf(session))) rec.on = true; // the board's own no: too long ago, or off in Settings

    if (rec.off) {
      giveBack(session, rec);
      Object.assign(rec, { saw: undefined, due: null, hold: null, end: '' });
    }
  }

  if (typeof body.words === 'string') {
    const words = wordsOf(body.words);

    if (words && words !== looks().words) rec.words = words;
    else delete rec.words;
  }

  saveState();
  schedulePush(session);
  return waitSaid(session);
}
