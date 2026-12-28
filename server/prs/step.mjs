// What a PR needs from you next (2026-12-14): one step, read from one look at GitHub.

// ---- one next step per PR (2026-12-14) ------------------------------------------------------------------------------
// A PR had a colour (open, draft, merged, closed), a word for its checks and a turn: your move or theirs. So a PR
// approved, green and ready to merge read as "your move", the same as one where changes were asked, and one whose
// checks failed read as nothing at all. Every PR inbox sorts by what there is to do — GitHub's own dashboard,
// Graphite's, GitLab's, Reviewable's —, and so does the board now: one step, the first of these that holds.
//   reply  — someone wrote after your last word (a comment, changes asked), pushed to your PR, or a review thread
//            waits on you. An approval alone is no reply: it is what merge and fix are read from.
//   fix    — your PR, no draft: its checks fail, it conflicts with its base, or it is behind a base that must be current.
//   review — someone else's: your review is asked, or it was pushed since you reviewed it.
//   merge  — your PR, no draft: approved (or no review asked of anyone), its checks not failing or running, GitHub
//            has it mergeable, no thread waiting on you. Only your second press in PRs merges it.
//   wait   — open and none of the above: in review, in the merge queue, set to merge itself, its checks running.
//   draft  — a draft nobody wrote on.
//   done   — merged or closed.
// A round let go (waiveTurn) is no reply and no review until something new comes; what GitHub says of the PR itself —
// its checks, a conflict, an approval — still stands. `prFacts` is what a look says that the step is read from, kept
// with the PR's status (never sent: the page gets the step, the review, the merge state and the stack); `prStep` is
// pure over it, so a round let go, or the threads' second look, reads the step again without asking GitHub.
export const STEPS = ['reply', 'fix', 'review', 'merge', 'wait', 'draft', 'done'];

const CHECKS = { SUCCESS: 'pass', FAILURE: 'fail', ERROR: 'fail', PENDING: 'pending', EXPECTED: 'pending' };
const DECISIONS = { APPROVED: 'approved', CHANGES_REQUESTED: 'changes', REVIEW_REQUIRED: 'required' };

// GitHub's mergeStateStatus, in the board's words: what stands between the PR and its merge
const MERGE = {
  CLEAN: 'clean',
  HAS_HOOKS: 'clean',
  UNSTABLE: 'unstable',
  BLOCKED: 'blocked',
  BEHIND: 'behind',
  DIRTY: 'dirty',
  DRAFT: 'draft',
};

const isBot = actor => !actor?.login || actor.__typename === 'Bot' || /\[bot\]$/.test(actor.login);
const uniq = list => [...new Set(list.filter(Boolean))];

const newest = (nodes, key) =>
  nodes.reduce((latest, node) => (node[key] > (latest || '') ? node[key] : latest), null) || null;

/** Each reviewer's standing verdict in the window a look reads — their newest approval, request for changes or
 *  dismissal — as `{ login: 'APPROVED' | 'CHANGES_REQUESTED' | 'DISMISSED' }`. */
function verdicts(pr) {
  const out = new Map();

  for (const review of pr.reviews?.nodes || []) {
    if (!review?.submittedAt || isBot(review.author)) continue;
    if (!/^(APPROVED|CHANGES_REQUESTED|DISMISSED)$/.test(review.state)) continue;
    const was = out.get(review.author.login);

    if (!was || review.submittedAt > was.at) {
      out.set(review.author.login, { state: review.state, at: review.submittedAt });
    }
  }

  return out;
}

/**
 * What one look says of a PR that its step is read from (pure; PR_FIELDS' answer, `me` the viewer, `found` prTurn's
 * answer for it): its state, whose it is, what its turn's reasons were (`r`), its checks, where its review stands and
 * who said so, its threads, whether GitHub would merge it, its place in a stack. Null for no answer.
 */
export function prFacts(pr, me, found = null) {
  if (!pr) return null;

  const mine = !!me && pr.author?.login === me;
  const asks = (pr.reviewRequests?.nodes || []).map(request => request?.requestedReviewer).filter(Boolean);
  const seen = verdicts(pr);
  const said = state => [...seen].filter(([, verdict]) => verdict.state === state).map(([login]) => login);
  const approvers = said('APPROVED');
  const changers = said('CHANGES_REQUESTED');

  // GitHub's decision; where a repo asks for no review it gives none, and the reviews themselves say
  const decision = DECISIONS[pr.reviewDecision] ?? (changers.length ? 'changes' : approvers.length ? 'approved' : null);
  const threads = (pr.reviewThreads?.nodes || []).filter(Boolean);
  const state = MERGE[pr.mergeStateStatus] ?? null;

  return {
    state: pr.state === 'MERGED' ? 'merged' : pr.state === 'CLOSED' ? 'closed' : pr.isDraft ? 'draft' : 'open',
    mine,
    author: pr.author?.login || null,
    bot: isBot(pr.author),
    yours: mine || !!found || asks.some(reviewer => reviewer.login === me),
    asked: !!me && asks.some(reviewer => reviewer.login === me),
    askedAt: newest(
      (pr.asks?.nodes || []).filter(ask => me && ask?.requestedReviewer?.login === me),
      'createdAt',
    ),
    reviewed: pr.viewerLatestReview?.submittedAt
      ? {
          at: pr.viewerLatestReview.submittedAt,
          oid: pr.viewerLatestReview.commit?.oid || null,
          state: pr.viewerLatestReview.state || null,
        }
      : null, // your last review and the commit it was on: a comment of yours is none
    requested: uniq(asks.map(reviewer => reviewer.login || reviewer.slug)).filter(login => login !== me),
    askedN: asks.length,
    you: !!found?.you,
    r: found?.r || null,
    checks: CHECKS[pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state] ?? null,
    decision,
    by: (decision === 'changes' ? changers : decision === 'approved' ? approvers : []).map(login =>
      login === me ? 'you' : login,
    ), // whose standing verdict it is — yours said so
    threads: {
      open: threads.filter(thread => !thread.isResolved).length,
      resolved: threads.filter(thread => thread.isResolved).length,
      outdated: threads.filter(thread => !thread.isResolved && thread.isOutdated).length,
    },
    merge: {
      s: state,
      conflict: pr.mergeable === 'CONFLICTING' || state === 'dirty',
      behind: state === 'behind',
      queued: !!pr.isInMergeQueue,
      auto: !!pr.autoMergeRequest,
    },
    stack:
      pr.stack?.number != null && pr.stackEntry?.position
        ? { n: pr.stack.number, size: pr.stack.size || 0, at: pr.stackEntry.position }
        : null,
    base: pr.baseRefName || null,
  };
}

/**
 * The review threads a second look read (pure): of those not resolved and whose code has not moved, how many wait on
 * you — the last word someone else's, on your PR any thread, on another's the ones you began — and how many you
 * answered last; `by`, whose words they are, the longest there first. `nodes`: `{ isResolved, isOutdated, first, last }`,
 * each end a comment's author.
 */
export function threadsFor(nodes, me, mine) {
  const who = end => end?.nodes?.[0]?.author?.login || null;
  const by = new Set();
  let wait = 0;
  let answered = 0;

  for (const thread of nodes || []) {
    if (!thread || thread.isResolved || thread.isOutdated) continue;
    const last = who(thread.last);

    if (!mine && who(thread.first) !== me) continue; // another reviewer's thread: theirs and the author's

    if (last && last !== me) {
      wait++;
      by.add(last);
    } else if (last === me) answered++;
  }

  return { wait, answered, by: [...by] };
}

/** Where a PR's review stands, for the page (pure; 2026-11-23, more since 2026-12-14): GitHub's decision (approved ·
 *  changes · required) and whose standing verdict it is, the threads not resolved — how many of them wait on you and
 *  how many you answered, once the threads' own look has said (null before) —, those resolved, those whose code has
 *  moved, the reviews asked and not given and of whom. */
export const reviewOf = (facts, threads = null) =>
  facts
    ? {
        decision: facts.decision,
        by: facts.by,
        open: facts.threads.open,
        resolved: facts.threads.resolved,
        outdated: facts.threads.outdated,
        wait: threads ? threads.wait : facts.threads.open - facts.threads.outdated > 0 ? null : 0,
        answered: threads ? threads.answered : facts.threads.open - facts.threads.outdated > 0 ? null : 0,
        asked: facts.askedN,
        askedOf: facts.requested,
      }
    : null;

const names = list => list.join(', ');
const count = (number, one) => `${number} ${one}${number === 1 ? '' : 's'}`;

/**
 * A PR's next step (pure): `{ k, why, yours }` — `k` one of STEPS, `why` its reason in a few words, `yours` whether
 * the PR is one you wrote, reviewed or are asked to review (what a list of your PRs holds). `waived`: its round was let
 * go; `threads`: the second look's `{ wait, answered }`, when there was one.
 */
export function prStep(facts, { waived = false, threads = null } = {}) {
  if (!facts) return null;
  const { mine, yours, merge, checks, decision } = facts;
  const step = (kind, why) => ({ k: kind, why, yours });

  if (facts.state === 'merged' || facts.state === 'closed') return step('done', facts.state);

  const reasons = facts.r || {};
  const waiting = threads?.wait || 0;

  // ---- reply: a word of theirs, or a thread, waits on yours
  if (!waived) {
    const why = [];

    if (reasons.changes?.length) why.push(`changes asked by ${names(reasons.changes)}`);
    if (reasons.talk) why.push(`${count(reasons.talk, 'comment')} from ${names(reasons.talkBy || [])}`);
    if (mine && reasons.pushed) why.push(`${reasons.pushed} pushed`);
    if (waiting) why.push(`${count(waiting, 'thread')} wait${waiting === 1 ? 's' : ''} on you`);
    if (why.length) return step('reply', why.join(' · '));
  }

  const draft = facts.state === 'draft';

  // ---- fix: your PR cannot land as it is
  if (mine && !draft) {
    const why = [];

    if (checks === 'fail') why.push('checks failing');
    if (merge.conflict) why.push(`conflicts with ${facts.base || 'its base'}`);
    else if (merge.behind) why.push(`behind ${facts.base || 'its base'}`);
    if (why.length) return step('fix', why.join(' · '));
  }

  // ---- review: someone else's waits on yours
  if (!mine && !waived) {
    if (reasons.pushed) return step('review', 'pushed since your review');
    if (reasons.again) return step('review', 'your review asked for again');
    // a first review, asked and not given: a comment of yours is not one, and leaves the request standing
    if (facts.asked && !facts.reviewed) return step('review', `${facts.author || 'its author'} asked for your review`);
  }

  if (draft) return step('draft', checks === 'pending' ? 'draft · checks running' : 'draft');
  if (merge.queued) return step('wait', 'in the merge queue');
  if (merge.auto) return step('wait', 'set to merge itself');

  // ---- merge: nothing stands between your PR and its merge
  if (mine) {
    const green = checks !== 'fail' && checks !== 'pending';
    const approved = decision === 'approved';
    const free = decision == null && !facts.askedN; // no review asked, of anyone

    const ready =
      merge.s == null
        ? approved && !merge.conflict // GitHub did not say (still working it out, an older server): the review alone
        : (merge.s === 'clean' || merge.s === 'unstable') && (approved || free);

    if (ready && green) {
      return step(
        'merge',
        [
          approved ? `approved by ${names(facts.by) || 'a reviewer'}` : 'no review asked',
          checks === 'pass' ? 'checks passed' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
    }
  }

  // ---- wait: nobody waits on you
  if (checks === 'pending') return step('wait', 'checks running');
  if (!mine) return step('wait', yours ? `waiting on ${facts.author || 'its author'}` : '');
  if (decision === 'changes') return step('wait', `waiting on ${names(facts.by) || 'the reviewer'}`);

  if (decision === 'approved') {
    return step('wait', merge.s === 'blocked' ? 'approved · blocked by a rule of the repo' : 'approved');
  }

  return step('wait', facts.requested.length ? `waiting on ${names(facts.requested)}` : 'waiting on reviews');
}
