// Whose move a PR is at, and what that does to a done tick (2026-09-28). prTurn reads what GitHub's GraphQL answers
// for PR_FIELDS; setPrInfo keeps the board's record of when each move became news, and isDone weighs the tick by it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';

const tmp = tmpDir('peix-test-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';

const {
  prTurn,
  prPeople,
  setPrInfo,
  isDone,
  doneMarks,
  forGoodMarks,
  newSession,
  notePr,
  unlinkPr,
  unlinked,
  waiveTurn,
  moveTurn,
  prTurns,
  sessions,
  prStatus,
  prChecks,
  summary,
  duePrs,
} = await import('../server.mjs');

const isoAt = hour => new Date(Date.UTC(2026, 8, 28, hour)).toISOString().replace('.000', ''); // GitHub writes no milliseconds
const user = login => ({ login, __typename: 'User' });

/** A PR as PR_FIELDS brings it back: `me` reviewed `author`'s PR at 10:00 on commit A. */
function pr(overrides = {}) {
  return {
    state: 'OPEN',
    createdAt: isoAt(8),
    headRefOid: 'A',
    author: user('ana'),
    viewerLatestReview: { submittedAt: isoAt(10), commit: { oid: 'A' } },
    reviewRequests: { nodes: [] },
    reviews: { nodes: [{ author: user('me'), state: 'COMMENTED', submittedAt: isoAt(10) }] },
    comments: { nodes: [] },
    pushes: {
      nodes: [
        { __typename: 'PullRequestCommit', commit: { committedDate: isoAt(9), author: { user: { login: 'ana' } } } },
      ],
    },
    asks: { nodes: [] },
    ...overrides,
  };
}

const commit = (hour, login) => ({
  __typename: 'PullRequestCommit',
  commit: { committedDate: isoAt(hour), author: { user: login ? { login } : null } },
});

test("someone else's PR you reviewed: theirs to move until they push, reply, or ask again", () => {
  assert.deepEqual(prTurn(pr(), 'me'), {
    you: false,
    mine: false,
    why: 'waiting on ana',
    at: null,
    last: isoAt(10),
    said: isoAt(10),
    key: 'them',
    r: {},
  });

  const pushed = prTurn(pr({ headRefOid: 'B', pushes: { nodes: [commit(11, 'ana')] } }), 'me');

  assert.equal(pushed.you, true);
  assert.equal(pushed.why, 'pushed since your review');
  assert.equal(pushed.at, isoAt(11));
  // the commit your review was on is what counts, not the clock: committed before your review, pushed after it
  assert.equal(prTurn(pr({ headRefOid: 'B', pushes: { nodes: [commit(9, 'ana')] } }), 'me').you, true);

  const replied = prTurn(
    pr({
      reviews: { nodes: [...pr().reviews.nodes, { author: user('ana'), state: 'COMMENTED', submittedAt: isoAt(12) }] },
      comments: { nodes: [{ author: user('rui'), createdAt: isoAt(13) }] },
    }),
    'me',
  );

  assert.deepEqual([replied.you, replied.why, replied.at], [true, '2 comments from ana, rui', isoAt(13)]);

  const again = prTurn(
    pr({
      reviewRequests: { nodes: [{ requestedReviewer: { login: 'me' } }] },
      asks: { nodes: [{ createdAt: isoAt(14), requestedReviewer: { login: 'me' } }] },
    }),
    'me',
  );

  assert.deepEqual([again.you, again.why, again.at], [true, 'your review asked for again', isoAt(14)]);
});

test('nobody is waiting on you: bots, your own pushes, a push after you approved, words before yours', () => {
  assert.equal(
    prTurn(
      pr({
        comments: {
          nodes: [
            { author: { login: 'codecov', __typename: 'Bot' }, createdAt: isoAt(12) },
            { author: { login: 'ci[bot]', __typename: 'User' }, createdAt: isoAt(12) },
          ],
        },
      }),
      'me',
    ).you,
    false,
  );

  assert.equal(prTurn(pr({ headRefOid: 'B', pushes: { nodes: [commit(11, 'me')] } }), 'me').you, false);
  const approved = { reviews: { nodes: [{ author: user('me'), state: 'APPROVED', submittedAt: isoAt(10) }] } };

  assert.equal(prTurn(pr({ ...approved, headRefOid: 'B', pushes: { nodes: [commit(11, 'ana')] } }), 'me').you, false);
  assert.equal(prTurn(pr({ comments: { nodes: [{ author: user('ana'), createdAt: isoAt(9) }] } }), 'me').you, false);
});

test('no turn at all: merged, closed, or a PR you never touched', () => {
  assert.equal(prTurn(pr({ state: 'MERGED' }), 'me'), null);
  assert.equal(prTurn(pr({ state: 'CLOSED' }), 'me'), null);
  assert.equal(prTurn(pr({ viewerLatestReview: null, reviews: { nodes: [] } }), 'me'), null);
  assert.equal(prTurn(pr(), null), null);
});

test('your own PR: yours to move once someone reviews, comments or pushes after your last word', () => {
  const mine = overrides =>
    pr({
      author: user('me'),
      viewerLatestReview: null,
      reviews: { nodes: [] },
      pushes: { nodes: [commit(9, 'me')] },
      ...overrides,
    });

  assert.deepEqual(prTurn(mine(), 'me'), {
    you: false,
    mine: true,
    why: 'waiting on reviews',
    at: null,
    last: isoAt(9),
    said: isoAt(9),
    key: 'them',
    r: {},
  });

  const reviewed = prTurn(
    mine({
      reviews: {
        nodes: [
          { author: user('rui'), state: 'CHANGES_REQUESTED', submittedAt: isoAt(11) },
          { author: user('ana'), state: 'APPROVED', submittedAt: isoAt(12) },
        ],
      },
    }),
    'me',
  );

  assert.deepEqual([reviewed.you, reviewed.mine, reviewed.why], [true, true, 'changes asked by rui']);
  assert.deepEqual(reviewed.r, { pushed: null, changes: ['rui'], talk: 0, talkBy: [], again: false }, 'for its step');

  // an approval alone waits on no word of yours (2026-12-14): ready to merge, or to fix, is its step's to say
  const approved = prTurn(
    mine({ reviews: { nodes: [{ author: user('ana'), state: 'APPROVED', submittedAt: isoAt(12) }] } }),
    'me',
  );

  assert.deepEqual([approved.you, approved.why, approved.last], [false, 'waiting on reviews', isoAt(12)]);

  // you pushed the fixes after: theirs again
  assert.equal(
    prTurn(
      mine({
        reviews: { nodes: [{ author: user('rui'), state: 'CHANGES_REQUESTED', submittedAt: isoAt(11) }] },
        pushes: { nodes: [commit(13, 'me')] },
      }),
      'me',
    ).you,
    false,
  );

  // a commit GitHub cannot tie to anyone is the author's own
  assert.equal(prTurn(mine({ pushes: { nodes: [commit(13, null)] } }), 'me').you, false);
  const pushed = prTurn(mine({ pushes: { nodes: [commit(9, 'me'), commit(13, 'rui')] } }), 'me');

  assert.deepEqual([pushed.you, pushed.why], [true, 'rui pushed']);
});

test('a move un-ticks the chats that mention the PR, weighed by when the board learnt of it', () => {
  const url = 'https://github.com/acme/r/pull/7';
  const at = (hour, minute = 0) => Date.UTC(2026, 8, 28, hour, minute);

  const session = newSession('tick', '/x/tick.jsonl');

  session.lastActivity = new Date(at(10)).toISOString();
  notePr(session, url, session.lastActivity, 'user');
  sessions.set(session.id, session);

  const them = prTurn(pr(), 'me');
  const comment = hour => prTurn(pr({ comments: { nodes: [{ author: user('ana'), createdAt: isoAt(hour) }] } }), 'me');

  const tick = (hour, minute) => {
    doneMarks[session.id] = new Date(at(hour, minute)).toISOString();
  };

  setPrInfo(url, 'open', 'PR', them, at(11));
  tick(11, 30);
  assert.equal(isDone(session), true, 'waiting on them: the tick holds');
  setPrInfo(url, 'open', 'PR', comment(12), at(13));
  assert.equal(isDone(session), false, 'the reply brings the chat back');
  tick(13, 30);
  assert.equal(isDone(session), true, 'ticked again after seeing it');
  setPrInfo(url, 'open', 'PR', comment(12), at(14));
  assert.equal(isDone(session), true, 'the same move is not news twice');

  // a move is news from when the board saw it, whatever GitHub's clock says of it
  setPrInfo(
    url,
    'open',
    'PR',
    prTurn(
      pr({
        headRefOid: 'B',
        pushes: { nodes: [commit(9, 'ana')] },
        comments: { nodes: [{ author: user('ana'), createdAt: isoAt(12) }] },
      }),
      'me',
    ),
    at(15),
  );

  assert.equal(isDone(session), false, 'a push the board saw at 15 un-ticks a 13:30 tick, though committed at 9');
  assert.equal(session.prs[0].turn.why, 'pushed since your review · 1 comment from ana');
  tick(16);
  setPrInfo(url, 'merged', 'PR', null, at(17));
  assert.equal(session.prs[0].turn, null, 'merged: no turn');
  assert.equal(isDone(session), true);
});

test('done for good: a move un-ticks nothing, ranks nothing and asks nothing — while that tick stands', () => {
  const url = 'https://github.com/acme/r/pull/10';
  const at = (hour, minute = 0) => Date.UTC(2026, 8, 28, hour, minute);

  const session = newSession('good', '/x/good.jsonl');
  const other = newSession('other', '/x/other.jsonl');

  for (const chat of [session, other]) {
    chat.lastActivity = new Date(at(10)).toISOString();
    notePr(chat, url, chat.lastActivity, 'user');
    sessions.set(chat.id, chat);
  }

  setPrInfo(url, 'open', 'PR', prTurn(pr(), 'me'), at(11));
  doneMarks[session.id] = forGoodMarks[session.id] = new Date(at(11, 30)).toISOString();
  ctxIs(true);

  setPrInfo(
    url,
    'open',
    'PR',
    prTurn(pr({ headRefOid: 'B', pushes: { nodes: [commit(9, 'ana'), commit(12, 'ana')] } }), 'me'),
    at(13),
  );

  assert.equal(session.prs[0].turn.you, true, 'the PR is at your move all the same');
  ctxIs(true, 'the push leaves it done');
  assert.deepEqual(duePrs([session], at(14)), [], 'and its PRs are asked about for no one');
  assert.deepEqual(duePrs([session, other], at(14)), [url], '…but for a chat that still counts them, at its pace');
  doneMarks[session.id] = new Date(at(14)).toISOString();
  assert.equal(summary(session).forGood, false, 'a plain tick since is a plain tick');
  doneMarks[session.id] = forGoodMarks[session.id];
  session.lastActivity = new Date(at(15)).toISOString();

  assert.deepEqual(
    [isDone(session), summary(session).forGood],
    [false, false],
    'a word in the chat ends it, as it ends the tick',
  );

  function ctxIs(done, why) {
    assert.deepEqual([isDone(session), summary(session).forGood, summary(session).done], [done, done, done], why);
  }
});

test('a PR taken off a chat stays off — its lines, a re-read, a move on it — until a word of yours names it again', () => {
  const keptUrl = 'https://github.com/acme/r/pull/20';
  const offUrl = 'https://github.com/acme/r/pull/21';
  const at = (hour, minute = 0) => Date.UTC(2026, 8, 28, hour, minute);

  const session = newSession('unlink', '/x/unlink.jsonl');

  sessions.set(session.id, session);
  notePr(session, keptUrl, isoAt(9), 'user');
  notePr(session, offUrl, isoAt(9), 'claude');
  assert.equal(unlinkPr(session, offUrl), true);
  assert.equal(unlinkPr(session, offUrl), false, 'one not on the chat is nothing to take off');

  assert.deepEqual(
    session.prs.map(chatPr => chatPr.url),
    [keptUrl],
  );

  assert.ok(unlinked[session.id][offUrl], "kept in the state file's map");
  unlinked[session.id][offUrl] = isoAt(12); // taken off at noon
  notePr(session, offUrl, isoAt(13), 'claude');
  notePr(session, offUrl, isoAt(13), null);

  assert.deepEqual(
    session.prs.map(chatPr => chatPr.url),
    [keptUrl],
    'Claude naming it again, or a pr-link line, does not bring it back',
  );

  const reread = newSession('unlink', '/x/unlink.jsonl'); // the chat read again from its first line

  for (const [hour, by, url] of [
    [9, 'user', keptUrl],
    [9, 'claude', offUrl],
    [11, 'user', offUrl],
    [13, 'claude', offUrl],
  ]) {
    notePr(reread, url, isoAt(hour), by);
  }

  assert.deepEqual(
    reread.prs.map(chatPr => chatPr.url),
    [keptUrl],
    '…nor your words before you took it off, read again',
  );

  session.lastActivity = isoAt(13);
  doneMarks[session.id] = isoAt(14);

  setPrInfo(
    offUrl,
    'open',
    'PR',
    prTurn(pr({ comments: { nodes: [{ author: user('ana'), createdAt: isoAt(15) }] } }), 'me'),
    at(15),
  );

  assert.equal(isDone(session), true, 'a move on it un-ticks the chat no more');

  assert.deepEqual(
    duePrs([session], at(16)),
    [keptUrl],
    'and it is not asked about for the chat — the other is, at its pace',
  );

  notePr(session, offUrl, isoAt(16), 'user');

  assert.deepEqual(
    session.prs.map(chatPr => chatPr.url),
    [offUrl, keptUrl],
    'a word of yours after brings it back',
  );

  notePr(session, offUrl, isoAt(17), 'claude');
  assert.equal(session.prs[0].count, 2, "…and Claude's count again from there");
});

test('a round let go: not your move until the next one comes, which is news — and an answer of yours ends it', () => {
  const url = 'https://github.com/acme/r/pull/30';
  const at = (hour, minute = 0) => Date.UTC(2026, 8, 28, hour, minute);

  const session = newSession('waive', '/x/waive.jsonl');

  session.lastActivity = new Date(at(9)).toISOString();
  notePr(session, url, session.lastActivity, 'user');
  sessions.set(session.id, session);

  const hers = hour => ({ author: user('ana'), createdAt: isoAt(hour) });

  const said = (...hs) =>
    prTurn(
      pr({
        comments: {
          nodes: hs.map(hourOrMe =>
            hourOrMe === 'me' ? { author: user('me'), createdAt: isoAt(14) } : hers(hourOrMe),
          ),
        },
      }),
      'me',
    );

  setPrInfo(url, 'open', 'PR', prTurn(pr(), 'me'), at(10));
  assert.equal(waiveTurn(url), false, 'nothing at your move to let go');
  setPrInfo(url, 'open', 'PR', said(11), at(11));
  doneMarks[session.id] = new Date(at(11, 30)).toISOString();
  assert.equal(waiveTurn(url), true);

  assert.deepEqual(
    (({ you, waived, why }) => ({ you, waived, why }))(session.prs[0].turn),
    { you: false, waived: true, why: '1 comment from ana' },
    'the reason kept, at your move no more',
  );

  assert.equal(prStatus.get(url).turn.waived, true, "the PR's record too, for a chat that names it next");
  assert.equal(waiveTurn(url), false, 'let go once');
  setPrInfo(url, 'open', 'PR', said(11), at(12));
  assert.equal(session.prs[0].turn.you, false, 'asked again: the same round, still let go');
  assert.equal(isDone(session), true, 'and the tick holds');
  // the next move: news, at the board's time — the chat un-ticked and the alert said (released)
  setPrInfo(url, 'open', 'PR', said(11, 13), at(13));

  assert.deepEqual(
    [session.prs[0].turn.you, session.prs[0].turn.waived, session.prs[0].turn.movedAt],
    [true, undefined, new Date(at(13)).toISOString()],
  );

  assert.equal(isDone(session), false, 'the next move brings the chat back');
  const other = 'https://github.com/acme/r/pull/31';

  prStatus.set(other, { turn: moveTurn(other, said(11), at(11)).turn });
  assert.equal(waiveTurn(other), true);

  assert.deepEqual(
    (({ moved, released }) => ({ moved, released }))(moveTurn(other, said(11, 13), at(13))),
    { moved: true, released: true },
    'a move after a round let go is said, whoever had it before',
  );

  // let go, answered, then hers again is a move as ever, from them
  prStatus.set(other, { turn: moveTurn(other, said(11, 13), at(13)).turn });
  assert.equal(waiveTurn(other), true);

  assert.equal(
    moveTurn(other, said(11, 13, 'me'), at(14)).turn.waived,
    undefined,
    'answered: not let go, not at your move',
  );

  assert.deepEqual((({ moved, from }) => ({ moved, from }))(moveTurn(other, said(11, 13, 'me', 15), at(15))), {
    moved: true,
    from: 'them',
  });

  assert.equal(prTurns[other].waived, undefined, 'the move ends the mark');
});

test('a look that misses the reason is no answer: the reason back is no move, and a round let go stays let go (2026-10-14)', () => {
  const url = 'https://github.com/acme/r/pull/79';
  const at = (hour, minute = 0) => Date.UTC(2026, 8, 28, hour, minute);

  const session = newSession('missed', '/x/missed.jsonl');

  session.lastActivity = new Date(at(9)).toISOString();
  notePr(session, url, session.lastActivity, 'user');
  sessions.set(session.id, session);

  // your own PR, force-pushed by ana a moment after your commits (a stack restacked under it); a look whose timeline
  // GitHub answered as it stood before the push, or one without the comments, reads it as not at your move
  const force = (hour, by = 'ana') => ({
    __typename: 'HeadRefForcePushedEvent',
    createdAt: isoAt(hour),
    actor: user(by),
  });

  const look = (pushes, comments = { nodes: [] }, head = 'B') =>
    prTurn(
      pr({ author: user('me'), viewerLatestReview: null, reviews: { nodes: [] }, headRefOid: head, pushes, comments }),
      'me',
      prTurns[url]?.said,
    );

  const full = { nodes: [commit(11, 'me'), force(12)] };
  const turn = () => (({ you, waived, movedAt }) => ({ you, waived, movedAt }))(session.prs[0].turn);

  setPrInfo(url, 'open', 'PR', look(full), at(13));
  assert.deepEqual(turn(), { you: true, waived: undefined, movedAt: new Date(at(12)).toISOString() });
  doneMarks[session.id] = new Date(at(13, 30)).toISOString();
  setPrInfo(url, 'open', 'PR', look(null), at(14));
  assert.equal(session.prs[0].turn.you, false, 'the push missing: not at your move, that look');
  assert.deepEqual(moveTurn(url, look(full), at(15)).moved, false, 'the push back is no move');
  setPrInfo(url, 'open', 'PR', look(full), at(15));

  assert.deepEqual(
    [isDone(session), turn()],
    [true, { you: true, waived: undefined, movedAt: new Date(at(12)).toISOString() }],
    'the tick holds, the move keeps its time',
  );

  assert.equal(waiveTurn(url), true);

  for (const [missing, hour] of [
    [look(null), 16],
    [look(full), 17],
    [look({ nodes: [] }), 18],
    [look(full), 19],
  ]) {
    setPrInfo(url, 'open', 'PR', missing, at(hour));
  }

  assert.deepEqual(
    turn(),
    { you: false, waived: true, movedAt: new Date(at(12)).toISOString() },
    'let go through every look that missed it',
  );

  // a word of rui's: news; a look without the comments, then with them, is the same word
  const word = { nodes: [{ author: user('rui'), createdAt: isoAt(20) }] };

  setPrInfo(url, 'open', 'PR', look(full, word), at(20, 5));

  assert.deepEqual(
    [isDone(session), turn()],
    [false, { you: true, waived: undefined, movedAt: new Date(at(20, 5)).toISOString() }],
    'news ends the round',
  );

  doneMarks[session.id] = new Date(at(20, 30)).toISOString();
  setPrInfo(url, 'open', 'PR', look(full, null), at(21));
  setPrInfo(url, 'open', 'PR', look(full, word), at(22));

  assert.deepEqual(
    [isDone(session), session.prs[0].turn.movedAt],
    [true, new Date(at(20, 5)).toISOString()],
    'the word missing and back: no move',
  );

  setPrInfo(url, 'open', 'PR', look({ nodes: [commit(11, 'me'), force(12), force(23)] }, word, 'C'), at(23));

  assert.deepEqual(
    [isDone(session), session.prs[0].turn.movedAt],
    [false, new Date(at(23)).toISOString()],
    'a new head is news',
  );
});

test("a PR the board has never looked at moves at GitHub's time for it, and one it cannot see keeps its record", () => {
  const url = 'https://github.com/acme/r/pull/8';
  const at = (hour, minute = 0) => Date.UTC(2026, 8, 28, hour, minute);

  const session = newSession('first', '/x/first.jsonl');

  session.lastActivity = new Date(at(10)).toISOString();
  notePr(session, url, session.lastActivity, 'user');
  sessions.set(session.id, session);
  const reply = prTurn(pr({ comments: { nodes: [{ author: user('ana'), createdAt: isoAt(12) }] } }), 'me');

  doneMarks[session.id] = new Date(at(13)).toISOString();
  setPrInfo(url, 'open', 'PR', reply, at(20));
  assert.equal(session.prs[0].turn.movedAt, new Date(at(12)).toISOString());
  assert.equal(isDone(session), true, 'a reply at 12 was there before the 13:00 tick');
  doneMarks[session.id] = new Date(at(11)).toISOString();
  assert.equal(isDone(session), false, '…and after an 11:00 one');
  setPrInfo(url, null, null, undefined, at(21));
  assert.equal(session.prs[0].turn, null, 'out of sight: no chip mark');
  setPrInfo(url, 'open', 'PR', reply, at(22));

  assert.equal(
    session.prs[0].turn.movedAt,
    new Date(at(12)).toISOString(),
    'back in sight: the same move, the same time',
  );
});

test('a word of yours answers everything before it, and an answer is no move', () => {
  const pushed = { headRefOid: 'B', pushes: { nodes: [commit(11, 'ana')] } };

  const asked = {
    reviewRequests: { nodes: [{ requestedReviewer: { login: 'me' } }] },
    asks: { nodes: [{ createdAt: isoAt(11), requestedReviewer: { login: 'me' } }] },
  };

  const mine = hour => ({ comments: { nodes: [{ author: user('me'), createdAt: isoAt(hour) }] } });

  assert.equal(prTurn(pr({ ...pushed, ...asked }), 'me').you, true);

  assert.equal(
    prTurn(pr({ ...pushed, ...asked, ...mine(12) }), 'me').you,
    false,
    'a comment after the push and the request',
  );

  assert.equal(
    prTurn(pr({ ...pushed, ...mine(10) }), 'me').you,
    true,
    'a comment with the review, before the push, answers nothing',
  );

  const later = prTurn(
    pr({ headRefOid: 'C', pushes: { nodes: [commit(11, 'ana'), commit(13, 'ana')] }, ...mine(12) }),
    'me',
  );

  assert.deepEqual(
    [later.you, later.why],
    [true, 'pushed since your review'],
    'a push after the comment is news again',
  );

  const url = 'https://github.com/acme/r/pull/9';
  const at = (hour, minute = 0) => Date.UTC(2026, 8, 28, hour, minute);

  const session = newSession('answer', '/x/answer.jsonl');

  session.lastActivity = new Date(at(9)).toISOString();
  notePr(session, url, session.lastActivity, 'user');
  sessions.set(session.id, session);

  // asked again at a time the timeline no longer shows, and a comment from ana
  const still = { reviewRequests: { nodes: [{ requestedReviewer: { login: 'me' } }] } };
  const hers = { author: user('ana'), createdAt: isoAt(11) };

  setPrInfo(url, 'open', 'PR', prTurn(pr(), 'me'), at(10));
  setPrInfo(url, 'open', 'PR', prTurn(pr({ ...still, comments: { nodes: [hers] } }), 'me'), at(12));
  const moved = session.prs[0].turn.movedAt;

  assert.equal(moved, new Date(at(12)).toISOString());

  // you answer her: the request stands (its time unknown), the comment is answered — one reason fewer is no move
  setPrInfo(
    url,
    'open',
    'PR',
    prTurn(pr({ ...still, comments: { nodes: [hers, { author: user('me'), createdAt: isoAt(13) }] } }), 'me'),
    at(14),
  );

  assert.deepEqual(
    [session.prs[0].turn.you, session.prs[0].turn.why, session.prs[0].turn.movedAt],
    [true, 'your review asked for again', moved],
  );
});

test('the faces on a PR: who else had a hand in it, each once, the newest first — you and the bots left out', () => {
  const face = login => ({ ...user(login), avatarUrl: `https://avatars.example/${login}` });

  const people = prPeople(
    pr({
      author: face('ana'),
      reviews: {
        nodes: [
          { author: face('me'), state: 'COMMENTED', submittedAt: isoAt(10) },
          { author: face('rui'), state: 'APPROVED', submittedAt: isoAt(12) },
          { author: face('rui'), state: 'PENDING', submittedAt: isoAt(15) },
        ],
      },
      comments: {
        nodes: [
          { author: face('ana'), createdAt: isoAt(13) },
          { author: { login: 'ci', __typename: 'Bot' }, createdAt: isoAt(14) },
          { author: face('dependabot[bot]'), createdAt: isoAt(14) },
        ],
      },
      pushes: {
        nodes: [
          commit(11, 'ana'),
          commit(16, null),
          { __typename: 'HeadRefForcePushedEvent', createdAt: isoAt(17), actor: face('eva') },
        ],
      },
    }),
    'me',
  );

  assert.deepEqual(
    people.map(person => [person.login, person.at, person.did.join(', ')]),
    [
      ['eva', isoAt(17), 'pushed'],
      ['ana', isoAt(13), 'opened it, commented, pushed'],
      ['rui', isoAt(12), 'approved'],
    ],
    "a pending review is not had yet; an unlinked commit is nobody's",
  );

  assert.equal(people[1].avatar, 'https://avatars.example/ana');
  assert.deepEqual(prPeople(null, 'me'), []);
});

test('a PR the board could not see keeps the faces it had — and its state and title', () => {
  const url = 'https://github.com/acme/faces/pull/7';

  setPrInfo(url, 'open', 'Faces', null, Date.parse(isoAt(10)), [
    { login: 'ana', avatar: null, at: isoAt(9), did: ['opened it'] },
  ]);

  setPrInfo(url, null, null, undefined, Date.parse(isoAt(11)), undefined, true);

  assert.deepEqual(
    prStatus.get(url).people.map(person => person.login),
    ['ana'],
  );

  assert.deepEqual(
    [prStatus.get(url).state, prStatus.get(url).title, prStatus.get(url).missing],
    ['open', 'Faces', true],
    'what was known stands, marked missing',
  );
});

test("on someone else's PR a comment of yours is no review: their pushes after it are not your move", () => {
  const commented = {
    viewerLatestReview: null,
    reviews: { nodes: [] },
    comments: { nodes: [{ author: user('me'), createdAt: isoAt(10) }] },
  };

  assert.equal(prTurn(pr({ ...commented, headRefOid: 'B', pushes: { nodes: [commit(11, 'ana')] } }), 'me').you, false);

  assert.equal(
    prTurn(
      pr({
        ...commented,
        comments: { nodes: [...commented.comments.nodes, { author: user('ana'), createdAt: isoAt(12) }] },
      }),
      'me',
    ).you,
    true,
    'a reply still is',
  );
});

test("a force-push by a bot is nobody's move", () => {
  const mine = overrides =>
    pr({
      author: user('me'),
      viewerLatestReview: null,
      reviews: { nodes: [] },
      pushes: { nodes: [commit(9, 'me')] },
      ...overrides,
    });

  const force = actor => ({ __typename: 'HeadRefForcePushedEvent', createdAt: isoAt(12), actor });

  assert.equal(
    prTurn(mine({ pushes: { nodes: [commit(9, 'me'), force({ login: 'renovate', __typename: 'Bot' })] } }), 'me').you,
    false,
  );

  assert.equal(
    prTurn(mine({ pushes: { nodes: [commit(9, 'me'), force(user('ana'))] } }), 'me').why,
    'ana pushed',
    "a person's still is",
  );
});

test('one PR whatever the case of its owner and repo', () => {
  const session = newSession('cased', '/x/cased.jsonl');

  notePr(session, 'https://github.com/Acme/Widgets/pull/12', isoAt(9), 'user');
  notePr(session, 'https://github.com/acme/widgets/pull/12', isoAt(10), 'claude');
  assert.equal(session.prs.length, 1);
  assert.equal(session.prs[0].count, 2);
  assert.equal(session.prs[0].label, 'Widgets#12', 'the case first seen');
  notePr(session, 'javascript:alert(1)', isoAt(11), null);
  assert.equal(session.prs.length, 1, 'a pr-link that is no web address is not kept');
});

test("prChecks: the head commit's rollup as the header says it (2026-10-09)", () => {
  const at = state => ({ commits: { nodes: [{ commit: { statusCheckRollup: state ? { state } : null } }] } });

  assert.deepEqual(
    ['SUCCESS', 'FAILURE', 'ERROR', 'PENDING', 'EXPECTED', null].map(state => prChecks(at(state))),
    ['pass', 'fail', 'fail', 'pending', 'pending', null],
  );

  assert.equal(prChecks({}), null, 'a PR asked without the field');
  assert.equal(prChecks(null), null);
});

test('a request for your review whose event falls out of the timeline asked for is the same request, no move (2026-10-14)', () => {
  const url = 'https://github.com/acme/r/pull/77';
  const at = (hour, minute = 0) => Date.UTC(2026, 8, 28, hour, minute);

  const session = newSession('asks', '/x/asks.jsonl');

  session.lastActivity = new Date(at(9)).toISOString();
  notePr(session, url, session.lastActivity, 'user');
  sessions.set(session.id, session);

  const still = { reviewRequests: { nodes: [{ requestedReviewer: { login: 'me' } }] } };
  const ask = (hour, login = 'me') => ({ createdAt: isoAt(hour), requestedReviewer: { login } });

  setPrInfo(url, 'open', 'PR', prTurn(pr({ ...still, asks: { nodes: [ask(14)] } }), 'me'), at(15));
  doneMarks[session.id] = new Date(at(16)).toISOString();
  assert.equal(isDone(session), true);
  const others = Array.from({ length: 10 }, (_, index) => ask(17, `r${index}`));

  setPrInfo(url, 'open', 'PR', prTurn(pr({ ...still, asks: { nodes: others } }), 'me'), at(18));

  assert.deepEqual(
    [isDone(session), session.prs[0].turn.you, session.prs[0].turn.movedAt],
    [true, true, new Date(at(14)).toISOString()],
    'ten requests to others: still the 14:00 one, the tick holds',
  );

  assert.equal(waiveTurn(url), true);
  setPrInfo(url, 'open', 'PR', prTurn(pr({ ...still, asks: { nodes: others } }), 'me'), at(19));
  assert.equal(session.prs[0].turn.waived, true, 'a round let go stays let go');
  setPrInfo(url, 'open', 'PR', prTurn(pr({ ...still, asks: { nodes: [...others.slice(1), ask(20)] } }), 'me'), at(20));

  assert.deepEqual(
    [isDone(session), session.prs[0].turn.waived, session.prs[0].turn.movedAt],
    [false, undefined, new Date(at(20)).toISOString()],
    'asked again after: news',
  );
});

test('a comment of yours out of the window asked for is still your last word — the PR at its busiest stays yours to answer (2026-10-14)', () => {
  const url = 'https://github.com/acme/r/pull/78';
  const at = (hour, minute = 0) => Date.UTC(2026, 8, 28, hour, minute);

  const session = newSession('busy', '/x/busy.jsonl');

  session.lastActivity = new Date(at(9)).toISOString();
  notePr(session, url, session.lastActivity, 'user');
  sessions.set(session.id, session);

  const noReview = { viewerLatestReview: null, reviews: { nodes: [] } };
  const mine = { author: user('me'), createdAt: isoAt(10) };

  const theirs = count =>
    Array.from({ length: count }, (_, index) => ({
      author: user('rui'),
      createdAt: new Date(at(11, index)).toISOString().replace('.000', ''),
    }));

  const poll = (comments, hour) =>
    setPrInfo(
      url,
      'open',
      'PR',
      prTurn(pr({ ...noReview, comments: { nodes: comments } }), 'me', prTurns[url]?.said),
      at(hour),
    ); // as drainPrQueue asks

  poll([mine], 10);
  assert.equal(session.prs[0].turn.you, false, 'your comment, nothing after it');
  poll([mine, ...theirs(19)], 12);
  assert.deepEqual([session.prs[0].turn.you, session.prs[0].turn.why], [true, '19 comments from rui']);
  const moved = session.prs[0].turn.movedAt;

  doneMarks[session.id] = new Date(at(12, 30)).toISOString();
  poll(theirs(20), 13);

  assert.deepEqual(
    [session.prs[0].turn?.you, session.prs[0].turn?.why],
    [true, '20 comments from rui'],
    'twenty after it: yours out of the window, the turn kept',
  );

  assert.equal(isDone(session), false, 'and the twentieth is news');
  assert.ok(session.prs[0].turn.movedAt > moved);
  assert.equal(session.prs[0].turn.said, undefined, "your last word stays the server's");
  assert.equal(prTurns[url].said, isoAt(10), "kept in the PR's record, so a restart keeps it");

  assert.equal(
    prTurn(pr({ ...noReview, comments: { nodes: theirs(20) } }), 'me'),
    null,
    'never seen your word: none to go by',
  );
});
