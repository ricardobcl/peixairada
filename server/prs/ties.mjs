// Which chat a PR lives on (2026-12-14): each chat's hold on a PR is a tie, the strongest is the PR's home.
import { dbOpen, stmt } from '../db.mjs';
import { askOpinion, dropOpinions, opinionChats, opinionOf } from './opinion.mjs';
import { shownPr } from './refs.mjs';
import { ghRepoOf } from '../repos.mjs';
import { schedulePush } from '../sse.mjs';
import { forgotten, indexing, prHomes, sessions, snoozed } from '../state.mjs';

// ---- a PR lives on the chat that works on it (2026-12-14) ----------------------------------------------------------
// Any chat whose words held a PR's link had that PR in full — its move, its alert, its un-tick, a row of home —, so a
// PR named in passing in a second chat, or listed in a status report, came round on three cards at once. Each chat's
// hold on a PR is now a tie, read from what the chat did:
//   owns      — it opened it (a pr-link line, a `gh pr create`'s output: `linked`), one of the branches it was on is
//               the PR's head in the chat's own repo, or you made it the PR's home by hand;
//   works     — it pushed to it, reviewed, commented, merged it or checked it out (prActs), or you named it in a
//               prompt and no other chat owns it;
//   named     — you named it in a prompt, and another chat owns it — unless a reader, where you let one be asked, says
//               the chat is to work on it (opinion.mjs): `works` then, marked as its opinion;
//   mentioned — Claude said it, nothing else.
// The strongest tie among the chats not done for good is the PR's **home**, the one that touched it last between
// equals: the home is the chat a move un-ticks, raises, alerts and titles (isDone, wordAt, notifyPr, prTitle), and the
// page calls no other. A PR only ever named or mentioned still has a home — the chat that said it last —, or nothing on
// the board would say its move. `pr.tie` and `pr.home` ride each chat's own PR entry into its summary.
// What a chat did is read from its transcript, and the boot reads only a long one's two ends: the strong ties, once
// seen, are kept in the board's database (`pr_ties`) and hold through a restart, until the PR is taken off the chat —
// the PR put back on a chat whose two ends do not name it (heldPrs, 2026-12-25).
export const TIES = ['mentioned', 'named', 'works', 'owns']; // the weakest first

const strength = tie => TIES.indexOf(tie);
const kept = new Map(); // `${chat}\n${url}` → { tie, at }: the strong ties seen, as the database keeps them
const keyOf = (id, url) => `${id}\n${url}`;

export const TIES_STEP =
  'CREATE TABLE pr_ties (chat TEXT NOT NULL, url TEXT NOT NULL, tie TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (chat, url))';

/** The kept ties into memory: from the boot once the table is there, before the transcripts are read. */
export function loadTies() {
  kept.clear();

  for (const row of stmt('SELECT chat, url, tie, at FROM pr_ties').all()) {
    if (strength(row.tie) >= strength('works')) kept.set(keyOf(row.chat, row.url), { tie: row.tie, at: row.at });
  }
}

/** A strong tie seen: kept if it is stronger than what was — never at a look's cost, a failure is logged. */
function keepTie(id, url, tie, at) {
  const was = kept.get(keyOf(id, url));

  if (strength(tie) < strength('works') || (was && strength(was.tie) >= strength(tie))) return;
  kept.set(keyOf(id, url), { tie, at });
  if (!dbOpen()) return;

  try {
    stmt(
      'INSERT INTO pr_ties (chat, url, tie, at) VALUES (?, ?, ?, ?) ON CONFLICT (chat, url) DO UPDATE SET tie = excluded.tie, at = excluded.at',
    ).run(id, url, tie, at);
  } catch (error) {
    console.error(`[peixairada] a PR's tie not kept — ${error.message}`);
  }
}

/** The PRs the board holds a chat to by its own record, the oldest first: its strong ties, those you made it the home of,
 *  the one its snooze waits on. A long transcript's two ends may name none of them. */
export function heldPrs(id) {
  /** @type {Map<string, string | null>} */
  const held = new Map();

  for (const [url, home] of Object.entries(prHomes)) if (home === id) held.set(url, null);
  if (snoozed[id]?.pr) held.set(snoozed[id].pr, snoozed[id].at);

  for (const [key, { at }] of kept) {
    if (key.startsWith(`${id}\n`)) held.set(key.slice(id.length + 1), new Date(at).toISOString());
  }

  return [...held].sort(([, one], [, two]) => (Date.parse(one) || 0) - (Date.parse(two) || 0));
}

/** A PR taken off a chat, or a chat gone: what was kept of it goes too. `url` null: every PR of the chat's. */
export function dropTies(id, url = null) {
  for (const key of [...kept.keys()]) {
    if (key.startsWith(`${id}\n`) && (!url || key === keyOf(id, url))) kept.delete(key);
  }

  if (!dbOpen()) return;

  try {
    if (url) stmt('DELETE FROM pr_ties WHERE chat = ? AND url = ?').run(id, url);
    else stmt('DELETE FROM pr_ties WHERE chat = ?').run(id);
  } catch (error) {
    console.error(`[peixairada] a PR's kept tie not dropped — ${error.message}`);
  }
}

/** Whether one of the branches the chat was on is the PR's head, in the chat's own repo — no fork's, whose branch
 *  name means nothing here. */
function onBranch(session, pr, refs, repoOf) {
  if (!refs?.head || refs.fork || !session.branches.some(branch => branch.name === refs.head)) return false;
  const repo = repoOf(session.live?.cwd || session.cwd);

  return !!repo && pr.url.startsWith(`https://github.com/${repo.owner}/${repo.name}/pull/`.toLowerCase());
}

/**
 * What a chat did to one of its PRs, by itself (pure but for `repoOf`): owns · works · named · mentioned, before any
 * other chat is weighed — `named` becomes `works` where no other chat owns the PR (settleTie). `refs`: the PR's
 * branches, when a look has them newer than the entry's own.
 */
export function tieEvidence(session, pr, refs = pr.refs, repoOf = ghRepoOf) {
  if (pr.linked != null || onBranch(session, pr, refs, repoOf)) return 'owns';
  if (session.prActs.some(act => act.url === pr.url)) return 'works';
  return pr.named != null ? 'named' : 'mentioned';
}

/** When the chat last had a hand on the PR: its newest act on it, else the last time it was said there. */
const touchedPr = (session, pr) =>
  Math.max(
    Date.parse(pr.lastAt) || 0,
    ...session.prActs.filter(act => act.url === pr.url).map(act => Date.parse(act.at) || 0),
  );

/**
 * One PR's ties and its home, onto every chat that holds it (`refs`: a look's, before it is on the entries): each
 * chat's evidence — what its transcript says now, or the stronger tie kept from before —, `named` made `works` unless
 * another chat owns the PR, then the home: yours by hand (`prHomes`) while that chat still holds it, else the
 * strongest tie's, the last to touch it between equals. A chat done for good is no home, nor one whose short reference
 * GitHub has not found a PR for. True when anything changed; the chats it changed are pushed.
 */
export function settleTie(url, refs = undefined, repoOf = ghRepoOf) {
  const holds = [];

  for (const session of sessions.values()) {
    const pr = session.prs.find(entry => entry.url === url);

    if (!pr) continue;
    let tie = tieEvidence(session, pr, refs ?? pr.refs, repoOf);
    const was = kept.get(keyOf(session.id, url));

    keepTie(session.id, url, tie, touchedPr(session, pr) || Date.now());
    if (was && strength(was.tie) > strength(tie)) tie = was.tie;

    holds.push({
      session,
      pr,
      tie,
      at: Math.max(touchedPr(session, pr), was?.at || 0),
      can: shownPr(pr) && !forgotten(session),
    });
  }

  for (const hold of holds) {
    if (hold.tie !== 'named') continue;
    const owner = holds.find(other => other !== hold && other.tie === 'owns');

    if (!owner) {
      hold.tie = 'works';
      continue;
    }

    // another chat owns it: work, or a reference? A reader's opinion, where one may be asked for — once (opinion.mjs)
    hold.opinion = opinionOf(hold.session.id, url);
    if (hold.opinion?.verdict === 'works' && !hold.opinion.undone) hold.tie = 'works';
    else if (!hold.opinion) askOpinion(hold.session, hold.pr, owner.session, tiesSoon);
  }

  const able = holds.filter(hold => hold.can);

  const home =
    able.find(hold => hold.session.id === prHomes[url]) ||
    able.reduce(
      (best, hold) =>
        !best ||
        strength(hold.tie) > strength(best.tie) ||
        (strength(hold.tie) === strength(best.tie) && hold.at > best.at)
          ? hold
          : best,
      null,
    );

  let changed = false;

  for (const hold of holds) {
    const isHome = hold === home;
    const tie = isHome && hold.session.id === prHomes[url] ? 'owns' : hold.tie;

    // what a reader said of it, for the square's card: its verdict and why, and whether you undid it
    const said = hold.opinion
      ? { verdict: hold.opinion.verdict, why: hold.opinion.why, undone: hold.opinion.undone }
      : null;

    const news = JSON.stringify(hold.pr.opinion ?? null) !== JSON.stringify(said);

    if (hold.pr.tie !== tie || hold.pr.home !== isHome || news) {
      hold.pr.tie = tie;
      hold.pr.home = isHome;
      if (said) hold.pr.opinion = said;
      else delete hold.pr.opinion;
      changed = true;
      schedulePush(hold.session);
    }
  }

  return changed;
}

/** Every PR's, in one pass over the chats: after the boot's read, on the poll, and whenever something that ties a chat
 *  to a PR changed (tiesSoon). */
export function settleTies() {
  const urls = new Set();

  for (const session of sessions.values()) for (const pr of session.prs) urls.add(pr.url);
  for (const url of urls) settleTie(url);

  if (indexing) return; // not every chat is read yet

  for (const url of Object.keys(prHomes)) if (!urls.has(url)) delete prHomes[url]; // a home by hand for a PR no chat holds any more

  for (const id of new Set([...kept.keys()].map(key => key.slice(0, key.indexOf('\n'))))) {
    if (!sessions.has(id)) dropTies(id); // a chat the board no longer has
  }

  for (const id of opinionChats()) if (!sessions.has(id)) dropOpinions(id);
}

let soon = null;

/** …a moment on, once for however many changes: a mention, an act, a branch, a tick for good. Not while the boot reads —
 *  it settles them all when it is done. */
export function tiesSoon() {
  if (indexing || soon) return;

  soon = setTimeout(() => {
    soon = null;
    settleTies();
  }, 0);
}

/** The chat a PR's move is said on: its home. */
export const homeChat = url => {
  for (const session of sessions.values()) if (session.prs.some(pr => pr.url === url && pr.home)) return session;
  return null;
};
