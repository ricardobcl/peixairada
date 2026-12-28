// A PR's next step (2026-12-14, server/prs/step.mjs): reply · fix · review · merge · wait · draft · done, the first that
// holds, read from one look at GitHub (prFacts) and pure over it (prStep). What is checked: each step from the facts
// that give it, in their order; an approval is no reply — approved and green it is merge, red it is fix; a draft is
// never fix or merge; someone else's PR is review when pushed since yours, asked again, or asked a first time; the
// merge queue and auto-merge wait; where GitHub gives no merge state the review alone says; a round let go is no reply
// but still a fix; the threads' second look (threadsFor) makes a reply of a thread that waits on you, not of one that
// is resolved, outdated or another reviewer's; and what a look hands the page beside the step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './env.mjs';

const { prFacts, prStep, prTurn, threadsFor } = await import('../server.mjs');

const isoAt = (hour, minute = 0) => new Date(Date.UTC(2026, 11, 14, hour, minute)).toISOString().replace('.000', '');
const user = login => ({ login, __typename: 'User' });
const ci = state => ({ commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } });
const review = (who, state, hour) => ({ author: user(who), state, submittedAt: isoAt(hour) });
const comment = (who, hour) => ({ author: user(who), createdAt: isoAt(hour) });

/** Your own PR as PR_FIELDS brings it back, opened at 08:00. */
const mine = (fields = {}) => ({
  state: 'OPEN',
  isDraft: false,
  createdAt: isoAt(8),
  headRefOid: 'A',
  baseRefName: 'main',
  author: user('me'),
  viewerLatestReview: null,
  reviewRequests: { nodes: [] },
  reviews: { nodes: [] },
  comments: { nodes: [] },
  pushes: { nodes: [] },
  asks: { nodes: [] },
  reviewThreads: { nodes: [] },
  ...fields,
});

/** Someone else's, which you reviewed at 10:00 on commit A. */
const theirs = (fields = {}) =>
  mine({
    author: user('kenji'),
    viewerLatestReview: { submittedAt: isoAt(10), commit: { oid: 'A' } },
    reviews: { nodes: [review('me', 'COMMENTED', 10)] },
    ...fields,
  });

const step = (pr, more) => {
  const { k, why } = prStep(prFacts(pr, 'me', prTurn(pr, 'me')), more);

  return [k, why];
};

test('reply: a word of theirs after yours, whoever approved', () => {
  assert.deepEqual(step(mine({ comments: { nodes: [comment('joel', 11)] } })), ['reply', '1 comment from joel']);

  assert.deepEqual(
    step(mine({ reviewDecision: 'CHANGES_REQUESTED', reviews: { nodes: [review('mara', 'CHANGES_REQUESTED', 11)] } })),
    ['reply', 'changes asked by mara'],
  );

  assert.deepEqual(
    step(
      mine({
        reviewDecision: 'APPROVED',
        ...ci('SUCCESS'),
        reviews: { nodes: [review('mara', 'APPROVED', 11)] },
        comments: { nodes: [comment('joel', 12), comment('joel', 13)] },
      }),
    ),
    ['reply', '2 comments from joel'],
    'approved and green, but joel wrote: reply first',
  );

  assert.deepEqual(step(theirs({ comments: { nodes: [comment('kenji', 11)] } })), ['reply', '1 comment from kenji']);
});

test('an approval is no reply: merge when green, fix when red', () => {
  const approved = fields =>
    mine({ reviewDecision: 'APPROVED', reviews: { nodes: [review('mara', 'APPROVED', 11)] }, ...fields });

  assert.equal(prTurn(approved(), 'me').you, false, 'no move of yours: nothing un-ticks, nothing alerts');

  assert.deepEqual(step(approved({ ...ci('SUCCESS'), mergeStateStatus: 'CLEAN' })), [
    'merge',
    'approved by mara · checks passed',
  ]);

  assert.deepEqual(step(approved({ ...ci('FAILURE'), mergeStateStatus: 'UNSTABLE' })), ['fix', 'checks failing']);
  assert.deepEqual(step(approved({ ...ci('PENDING'), mergeStateStatus: 'UNSTABLE' })), ['wait', 'checks running']);

  assert.deepEqual(
    step(approved({ ...ci('SUCCESS') })),
    ['merge', 'approved by mara · checks passed'],
    'no merge state: the review says',
  );

  assert.deepEqual(
    step(approved({ ...ci('SUCCESS'), mergeStateStatus: 'BLOCKED' })),
    ['wait', 'approved · blocked by a rule of the repo'],
    'approved, and GitHub will not merge it yet',
  );

  assert.deepEqual(
    step(mine({ ...ci('SUCCESS'), mergeStateStatus: 'CLEAN' })),
    ['merge', 'no review asked · checks passed'],
    'a repo that asks for no review: clean is ready',
  );

  assert.deepEqual(
    step(
      mine({
        ...ci('SUCCESS'),
        mergeStateStatus: 'CLEAN',
        reviewRequests: { nodes: [{ requestedReviewer: { login: 'priya' } }] },
      }),
    ),
    ['wait', 'waiting on priya'],
    'clean, but priya was asked',
  );
});

test('fix: checks, a conflict, behind — yours, and no draft', () => {
  assert.deepEqual(step(mine({ ...ci('FAILURE') })), ['fix', 'checks failing']);
  assert.deepEqual(step(mine({ mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' })), ['fix', 'conflicts with main']);
  assert.deepEqual(step(mine({ mergeStateStatus: 'BEHIND' })), ['fix', 'behind main']);

  assert.deepEqual(
    step(mine({ ...ci('ERROR'), mergeable: 'CONFLICTING' })),
    ['fix', 'checks failing · conflicts with main'],
    'both said',
  );

  assert.deepEqual(step(mine({ isDraft: true, ...ci('FAILURE') })), ['draft', 'draft'], 'a draft is at work');
  assert.deepEqual(step(mine({ isDraft: true, ...ci('PENDING') })), ['draft', 'draft · checks running']);
  assert.equal(step(theirs({ ...ci('FAILURE') }))[0], 'wait', 'someone else’s checks are theirs');
});

test('review: pushed since yours, asked again, asked a first time', () => {
  const pushed = {
    pushes: {
      nodes: [
        { __typename: 'PullRequestCommit', commit: { committedDate: isoAt(11), author: { user: { login: 'kenji' } } } },
      ],
    },
  };

  assert.deepEqual(step(theirs({ headRefOid: 'B', ...pushed })), ['review', 'pushed since your review']);

  assert.deepEqual(
    step(
      theirs({
        reviewRequests: { nodes: [{ requestedReviewer: { login: 'me' } }] },
        asks: { nodes: [{ createdAt: isoAt(11), requestedReviewer: { __typename: 'User', login: 'me' } }] },
      }),
    ),
    ['review', 'your review asked for again'],
  );

  const first = mine({ author: user('kenji'), reviewRequests: { nodes: [{ requestedReviewer: { login: 'me' } }] } });

  assert.equal(prTurn(first, 'me'), null, 'never touched: no turn of yours');
  assert.deepEqual(step(first), ['review', 'kenji asked for your review']);
  assert.equal(prFacts(first, 'me', null).yours, true, 'and it is one of yours to see');

  const said = { ...first, comments: { nodes: [comment('me', 11)] } };

  assert.equal(prTurn(said, 'me').you, false, 'a comment of yours: their move, by the words alone');
  assert.deepEqual(step(said), ['review', 'kenji asked for your review'], 'a comment is no review: it is still asked');

  assert.deepEqual(
    step({ ...said, comments: { nodes: [comment('me', 11), comment('kenji', 12)] } }),
    ['reply', '1 comment from kenji'],
    'an answer to it comes first',
  );

  assert.deepEqual(
    step(theirs({ reviews: { nodes: [review('me', 'COMMENTED', 10), review('priya', 'APPROVED', 11)] } })),
    ['wait', 'waiting on kenji'],
    'another reviewer approving is no step of yours',
  );
});

test('wait, draft, done', () => {
  assert.deepEqual(step(mine({ reviewDecision: 'REVIEW_REQUIRED' })), ['wait', 'waiting on reviews']);

  assert.deepEqual(
    step(mine({ reviewDecision: 'APPROVED', ...ci('SUCCESS'), mergeStateStatus: 'CLEAN', isInMergeQueue: true })),
    ['wait', 'in the merge queue'],
  );

  assert.deepEqual(step(mine({ reviewDecision: 'REVIEW_REQUIRED', autoMergeRequest: { enabledAt: isoAt(9) } })), [
    'wait',
    'set to merge itself',
  ]);

  assert.deepEqual(step(mine({ state: 'MERGED' })), ['done', 'merged']);
  assert.deepEqual(step(mine({ state: 'CLOSED', ...ci('FAILURE') })), ['done', 'closed']);

  const stranger = mine({ author: user('lena') });

  assert.deepEqual(prStep(prFacts(stranger, 'me', prTurn(stranger, 'me'))), { k: 'wait', why: '', yours: false });
  assert.equal(prStep(null), null, 'no answer, no step');
});

test('a round let go is no reply, and still a fix', () => {
  const pr = mine({ ...ci('FAILURE'), comments: { nodes: [comment('joel', 11)] } });

  assert.equal(step(pr)[0], 'reply');
  assert.deepEqual(step(pr, { waived: true }), ['fix', 'checks failing']);

  assert.deepEqual(step(mine({ comments: { nodes: [comment('joel', 11)] } }), { waived: true }), [
    'wait',
    'waiting on reviews',
  ]);
});

test('threads: the ones that wait on you', () => {
  const by = login => ({ nodes: [{ author: { login } }] });

  const nodes = [
    { isResolved: false, isOutdated: false, first: by('mara'), last: by('mara') }, // waits on you
    { isResolved: false, isOutdated: false, first: by('mara'), last: by('me') }, // you answered
    { isResolved: true, isOutdated: false, first: by('mara'), last: by('mara') },
    { isResolved: false, isOutdated: true, first: by('mara'), last: by('mara') }, // its code moved
    { isResolved: false, isOutdated: false, first: by('me'), last: by('joel') },
  ];

  assert.deepEqual(
    threadsFor(nodes, 'me', true),
    { wait: 2, answered: 1, by: ['mara', 'joel'] },
    'on your PR, any thread',
  );

  assert.deepEqual(
    threadsFor(nodes, 'me', false),
    { wait: 1, answered: 0, by: ['joel'] },
    'on another’s, the ones you began',
  );

  assert.deepEqual(threadsFor(null, 'me', true), { wait: 0, answered: 0, by: [] });

  const pr = mine({
    reviewDecision: 'APPROVED',
    ...ci('SUCCESS'),
    reviews: { nodes: [review('mara', 'APPROVED', 11)] },
  });

  assert.equal(step(pr)[0], 'merge');

  assert.deepEqual(
    step(pr, { threads: { wait: 2, answered: 1 } }),
    ['reply', '2 threads wait on you'],
    'approved and green, with threads waiting: reply',
  );

  assert.deepEqual(step(pr, { threads: { wait: 1, answered: 0 } }), ['reply', '1 thread waits on you']);
});

test('what a look hands the page beside the step', () => {
  const facts = prFacts(
    mine({
      reviewDecision: 'CHANGES_REQUESTED',
      mergeable: 'MERGEABLE',
      mergeStateStatus: 'BLOCKED',
      stack: { number: 7, size: 4 },
      stackEntry: { position: 2 },
      reviewRequests: {
        nodes: [{ requestedReviewer: { login: 'priya' } }, { requestedReviewer: { slug: 'platform' } }],
      },
      reviews: {
        nodes: [review('mara', 'APPROVED', 9), review('mara', 'CHANGES_REQUESTED', 11), review('joel', 'APPROVED', 10)],
      },
      reviewThreads: {
        nodes: [
          { isResolved: true },
          { isResolved: false, isOutdated: true },
          { isResolved: false, isOutdated: false },
        ],
      },
    }),
    'me',
  );

  assert.deepEqual([facts.decision, facts.by], ['changes', ['mara']], 'the decision, and whose standing verdict it is');
  assert.deepEqual(facts.requested, ['priya', 'platform']);
  assert.deepEqual(facts.threads, { open: 2, resolved: 1, outdated: 1 });
  assert.deepEqual(facts.merge, { s: 'blocked', conflict: false, behind: false, queued: false, auto: false });
  assert.deepEqual(facts.stack, { n: 7, size: 4, at: 2 }, 'GitHub’s own stack');
  assert.equal(prFacts(mine(), 'me').stack, null);
  assert.equal(prFacts(null, 'me'), null);
});
