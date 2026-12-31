// Which chat a PR lives on (2026-12-14, server/prs/ties.mjs): each chat's hold on a PR is a tie — owns, works, named,
// mentioned —, the strongest is its home, and only the home is called by the PR's move. What is checked: the tie each
// signal gives (a pr-link line, the chat's branch, a push, a checkout, your word, Claude's); `named` is `works` until
// another chat owns the PR; the home between equals is the one that touched it last, never a chat done for good, yours
// by hand over all; a move un-ticks the home alone and its alert is the home's; a sole mention is still a home; a
// strong tie is kept in the database through a restart's shorter read; and a reply of Claude's naming three PRs the
// chat never touched is a listing, heard only. Then a server on a fixture: the ties as the transcripts give them — a
// pr-link line, a push to the PR's branch, your word, a report — in each chat's summary, and a home made by hand
// (PUT /api/sessions/:id/pr-home), taken back, refused for a chat that does not hold the PR. And which PR titles a
// chat: its own, while it has fewer than three.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import './env.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { chatLines, makeFixture, prLinkLine, replyLines, toolLines } from '../scripts/fixture.mjs';

const {
  prTitle,
  dropTies,
  doneMarks,
  forGoodMarks,
  forgetRef,
  initPrStore,
  isDone,
  newSession,
  noteHeld,
  notePr,
  notePrs,
  openDb,
  prActs,
  prAlertChat,
  prHomes,
  prTurn,
  sessions,
  setPrInfo,
  settleTie,
  settleTies,
  summary,
  unlinkPr,
} = await import('../server.mjs');

await openDb(':memory:');
initPrStore();

const isoAt = (hour, minute = 0) => new Date(Date.UTC(2026, 11, 14, hour, minute)).toISOString().replace('.000', '');
const user = login => ({ login, __typename: 'User' });
const pull = number => `https://github.com/acme/ledger/pull/${number}`;
const REPO = { owner: 'acme', name: 'ledger' };
const repoOf = () => REPO;

let seq = 0;

/** A chat the board holds, in the ledger's checkout. */
function chat(name) {
  const session = newSession(`ties-${++seq}-${name}`, null);

  session.cwd = '/Users/test/ledger';
  session.lastActivity = isoAt(9);
  sessions.set(session.id, session);
  return session;
}

const tieOf = (session, url) => {
  const pr = session.prs.find(entry => entry.url === url);

  return pr ? [pr.tie, pr.home] : null;
};

/** Your own PR as GitHub answers it, `who` having commented at `hour`. */
const mine = (hour = null, who = 'ana') => ({
  state: 'OPEN',
  createdAt: isoAt(8),
  headRefOid: 'A',
  author: user('me'),
  viewerLatestReview: null,
  reviewRequests: { nodes: [] },
  reviews: { nodes: [] },
  comments: { nodes: hour == null ? [] : [{ author: user(who), createdAt: isoAt(hour) }] },
  pushes: { nodes: [] },
  asks: { nodes: [] },
});

const look = (url, hour, pr = mine(hour)) =>
  setPrInfo(url, 'open', 'A PR', prTurn(pr, 'me'), Date.parse(isoAt(hour ?? 9, 30)));

test('a tie by what the chat did, and one home', () => {
  const url = pull(1);
  const opened = chat('opened');
  const named = chat('named');
  const said = chat('said');

  notePr(opened, url, isoAt(9), null); // its pr-link line
  notePr(named, url, isoAt(10), 'user');
  notePr(said, url, isoAt(11), 'claude');
  settleTies();

  assert.deepEqual(tieOf(opened, url), ['owns', true], 'the chat that opened it owns it, and is its home');
  assert.deepEqual(tieOf(named, url), ['named', false], 'named by you where another chat owns it: named, no home');
  assert.deepEqual(tieOf(said, url), ['mentioned', false], 'said by Claude: mentioned');
  assert.deepEqual([summary(opened).prs[0].tie, summary(opened).prs[0].home], ['owns', true], 'in the summary too');

  // a move: the home alone is un-ticked
  look(url, null);
  for (const session of [opened, named, said]) doneMarks[session.id] = isoAt(11, 30);
  look(url, 12);
  assert.equal(opened.prs[0].turn.you, true, 'the PR came round to you');

  assert.deepEqual(
    [opened, named, said].map(isDone),
    [false, true, true],
    'its home is back; the mentions stay ticked',
  );

  assert.equal(
    prAlertChat([opened, named, said], url),
    opened,
    'and the alert is the home’s, whoever was touched last',
  );
});

test('named with no owner works on it; a sole mention is still a home', () => {
  const lone = chat('lone');

  notePr(lone, pull(2), isoAt(9), 'user');
  notePr(lone, pull(3), isoAt(9), 'claude');
  settleTies();
  assert.deepEqual(tieOf(lone, pull(2)), ['works', true], 'yours to work on: no other chat owns it');
  assert.deepEqual(tieOf(lone, pull(3)), ['mentioned', true], 'the one chat that holds it is where its move is said');
});

test('a push, a review, a checkout: works — and between two that work, the last to touch it', () => {
  const url = pull(4);
  const author = chat('author');
  const reviewer = chat('reviewer');

  for (const session of [author, reviewer]) notePr(session, url, isoAt(9), 'claude');
  author.prActs.push({ x: 'push', url, at: isoAt(10), id: 'a' });
  reviewer.prActs.push({ x: 'review', url, at: isoAt(11), id: 'b' });
  settleTies();
  assert.deepEqual(tieOf(author, url), ['works', false]);
  assert.deepEqual(tieOf(reviewer, url), ['works', true], 'the one that acted last is the home');
  author.prActs.push({ x: 'checkout', url, at: isoAt(12), id: 'c' });
  settleTies();
  assert.deepEqual([tieOf(author, url)[1], tieOf(reviewer, url)[1]], [true, false], 'a checkout is a hand on it too');

  assert.deepEqual(
    prActs('gh pr checkout 91 && git switch ledger-3; git checkout -- src/a.ts; git checkout -b new'),
    [
      { x: 'checkout', num: 91, repo: null },
      { x: 'checkout', branch: 'ledger-3' },
    ],
    'gh pr checkout and a switch to a branch are read; a file checked out and a branch made are not',
  );
});

test('the chat on the PR’s branch owns it, in its own repo', () => {
  const url = pull(5);
  const here = chat('on-branch');
  const there = chat('elsewhere');

  for (const session of [here, there]) notePr(session, url, isoAt(9), 'claude');
  here.branches.push({ name: 'ledger-5', at: isoAt(9) });
  there.branches.push({ name: 'main', at: isoAt(9) });
  const refs = { head: 'ledger-5', base: 'main', fork: false };

  settleTie(url, refs, repoOf);
  assert.deepEqual(tieOf(here, url), ['owns', true], 'one of its branches is the PR’s head');
  assert.deepEqual(tieOf(there, url), ['mentioned', false]);
  dropTies(here.id, url);
  settleTie(url, { ...refs, fork: true }, repoOf);
  assert.equal(tieOf(here, url)[0], 'mentioned', 'a fork’s branch name means nothing here');
  settleTie(url, refs, () => ({ owner: 'acme', name: 'other' }));
  assert.equal(tieOf(here, url)[0], 'mentioned', 'nor a branch of that name in another repo');
});

test('all of them settled in one pass over the chats, each as it is settled by itself', () => {
  const others = [...sessions];

  sessions.clear();
  const reads = { count: 0 };

  const chats = Array.from({ length: 40 }, (_, index) => {
    const session = chat(`many-${index}`);

    // two of its own, one the chat before it has too, one everybody names
    notePr(session, pull(9000 + index), isoAt(9, index), null);
    notePr(session, pull(9100 + index), isoAt(9, index), 'claude');
    if (index) notePr(session, pull(9000 + index - 1), isoAt(10, index), 'user');
    notePr(session, pull(9999), isoAt(11, index % 7), index % 2 ? 'user' : 'claude');
    const { prs } = session;

    Object.defineProperty(session, 'prs', { get: () => (reads.count++, prs), configurable: true });
    return session;
  });

  settleTies();
  assert.ok(reads.count <= 3 * chats.length, `${reads.count} looks at the PRs of ${chats.length} chats`);
  const held = () => chats.map(session => session.prs.map(pr => [pr.url, pr.tie, pr.home]));
  const together = held();

  for (const session of chats) for (const pr of session.prs) Object.assign(pr, { tie: null, home: null });
  for (const url of new Set(chats.flatMap(session => session.prs.map(pr => pr.url)))) settleTie(url);
  assert.deepEqual(held(), together);
  assert.deepEqual(tieOf(chats[3], pull(9002)), ['named', false], 'the one before it opened it');
  assert.equal(chats.filter(session => tieOf(session, pull(9999))[1]).length, 1, 'one home');

  for (const { id } of chats) dropTies(id);
  sessions.clear();
  for (const [id, session] of others) sessions.set(id, session);
});

test('a chat done for good is no home; yours by hand is, over all', () => {
  const url = pull(6);
  const first = chat('first');
  const second = chat('second');

  notePr(first, url, isoAt(9), null);
  notePr(second, url, isoAt(10), 'user');
  settleTies();
  assert.deepEqual([tieOf(first, url)[1], tieOf(second, url)[1]], [true, false]);

  doneMarks[first.id] = forGoodMarks[first.id] = isoAt(12);
  settleTies();

  assert.deepEqual(
    [tieOf(first, url)[1], tieOf(second, url)[1]],
    [false, true],
    'done for good: the next chat is the home',
  );

  delete doneMarks[first.id];
  delete forGoodMarks[first.id];
  settleTies();
  assert.deepEqual([tieOf(first, url)[1], tieOf(second, url)[1]], [true, false], 'back on the board, it is again');

  prHomes[url] = second.id;
  settleTies();
  assert.deepEqual(tieOf(second, url), ['owns', true], 'made its home by hand');
  assert.equal(tieOf(first, url)[1], false);
  assert.equal(unlinkPr(second, url), true);
  settleTies();
  assert.deepEqual(tieOf(first, url), ['owns', true], 'taken off that chat, the PR goes home');
  assert.equal(prHomes[url], undefined, 'and the hand-made home is forgotten');
});

test('a strong tie holds through a shorter read', () => {
  const url = pull(7);
  const long = chat('long');
  const other = chat('other');

  notePr(long, url, isoAt(9), null);
  notePr(other, url, isoAt(10), 'user');
  settleTies();
  assert.deepEqual(tieOf(long, url), ['owns', true]);

  // the board restarts and reads the chat's tail alone: Claude's word, no pr-link line
  const again = newSession(long.id, null);

  again.cwd = long.cwd;
  again.lastActivity = long.lastActivity;
  sessions.set(again.id, again);
  notePr(again, url, isoAt(9), 'claude');
  settleTies();
  assert.deepEqual(tieOf(again, url), ['owns', true], 'what it did before is kept');
  assert.equal(unlinkPr(again, url), true);
  assert.equal(unlinkPr(other, url), true);
  notePr(again, url, new Date(Date.now() + 60_000).toISOString(), 'user'); // named again, after it was taken off
  settleTies();
  assert.deepEqual(tieOf(again, url), ['works', true], 'taken off the chat, the kept tie went with it');
});

test('what a chat made its own, and by what name, is kept with its ties', () => {
  const [first, last, short] = [51, 52, 53].map(pull);
  const long = chat('own');

  notePr(long, first, isoAt(9), null);
  notePr(long, last, isoAt(10), null);
  notePr(long, first, isoAt(11), 'claude'); // the first it opened is the last it spoke of
  notePr(long, short, isoAt(12), 'user', 'repo'); // widgets#53, as you wrote it
  settleTies();

  // the boot, its two ends naming none
  const again = newSession(long.id, null);

  again.cwd = long.cwd;
  again.lastActivity = long.lastActivity;
  noteHeld(again);
  sessions.set(again.id, again);
  settleTies();

  const order = mark =>
    again.prs
      .filter(pr => pr[mark] != null)
      .sort((one, two) => one[mark] - two[mark])
      .map(pr => pr.url);

  assert.deepEqual(order('linked'), [first, last], 'the two it opened, in that order');
  assert.deepEqual(order('named'), [short], 'the one you named');
  assert.equal(again.prs.find(pr => pr.url === short).ref, 'repo', 'still a short name, no PR until GitHub says so');
  assert.equal(summary(again).prs.length, 2);

  forgetRef(short); // GitHub has none there
  const third = newSession(long.id, null);

  noteHeld(third);
  assert.deepEqual(third.prs.map(pr => pr.url).sort(), [first, last], 'let go for good');
});

test('a PR taken off, then named by you again, is on its chat after a restart, and still its home by your hand', () => {
  const url = pull(54);
  const long = chat('back');

  notePr(long, url, isoAt(9), 'claude');
  assert.equal(unlinkPr(long, url), true);
  notePr(long, url, new Date(Date.now() + 60_000).toISOString(), 'user');
  prHomes[url] = long.id;
  settleTies();
  assert.deepEqual(tieOf(long, url), ['owns', true]);

  // the boot, its two ends naming it nowhere
  const again = newSession(long.id, null);

  again.cwd = long.cwd;
  again.lastActivity = long.lastActivity;
  noteHeld(again);
  sessions.set(again.id, again);
  settleTies();
  assert.deepEqual(tieOf(again, url), ['owns', true]);
  assert.equal(prHomes[url], long.id);
});

test('a chat being read settles no ties until it is read', async () => {
  const { setIndexing } = await import('../server/state.mjs');
  const { takeActs } = await import('../server/prs/acts.mjs');
  const { noteBranch } = await import('../server/drift.mjs');
  const url = pull(55);
  const long = chat('reading');

  setPrInfo(url, 'merged', 'Merged'); // nothing of it to ask GitHub
  setIndexing(false);

  /** Whether the ties are settled a moment after `change`. */
  const settles = async change => {
    long.prs = [];
    change();
    if (!long.prs.length) long.prs.push({ url, tie: null });
    await new Promise(resolve => setTimeout(resolve, 20));
    return !!long.prs[0].tie;
  };

  const act = () => {
    long.prs = [{ url, ref: null }];
    long.prActs = [{ x: 'checkout', num: 55, repo: 'acme/ledger', id: 'a', at: isoAt(9) }];
    takeActs(long);
  };

  const changes = [
    () => notePr(long, url, isoAt(9), 'claude'),
    act,
    () => noteBranch(long, { gitBranch: `ledger-${++seq}`, cwd: long.cwd }, isoAt(9)),
  ];

  try {
    for (const [index, change] of changes.entries()) {
      long.reading = true;
      assert.equal(await settles(change), false, `reading: ${index}`);
      long.reading = false;
      assert.equal(await settles(change), true, `read: ${index}`);
    }
  } finally {
    setIndexing(true);
  }
});

test('three PRs the chat never touched, in one reply of Claude’s, are a listing', () => {
  const report = chat('report');
  const own = pull(20);
  const list = [21, 22, 23].map(pull);

  notePr(report, own, isoAt(9), null);
  notePrs(report, `Open: ${own}, ${list.join(', ')}`, isoAt(10), 'claude');

  assert.deepEqual(
    report.prs.map(pr => pr.url),
    [own],
    'heard only: none of the three is on the chat',
  );

  notePrs(report, `Still open: ${list.join(' and ')}`, isoAt(11), 'claude');

  assert.deepEqual(
    report.prs.map(pr => pr.url),
    [own],
    'nor the second time they are listed',
  );

  notePrs(report, `Compare ${list[0]} with ${list[1]}`, isoAt(12), 'claude');
  assert.deepEqual(report.prs.map(pr => pr.url).sort(), [own, list[0], list[1]].sort(), 'two are a mention');
  notePrs(report, `${pull(24)} ${pull(25)} ${pull(26)}`, isoAt(13), 'user');
  assert.equal(report.prs.length, 6, 'and a list you paste is yours');
});

test('a chat with three PRs of its own keeps its own title', () => {
  const stack = chat('stack');
  const title = (url, text) => setPrInfo(url, 'open', text, undefined, Date.parse(isoAt(9)));

  notePr(stack, pull(41), isoAt(9), null);
  notePr(stack, pull(42), isoAt(10), null);
  settleTies();
  title(pull(41), 'The first layer');
  title(pull(42), 'The second layer');
  assert.equal(prTitle(stack), 'The first layer', 'two PRs: the first it opened names it');
  notePr(stack, pull(43), isoAt(11), 'claude');
  settleTies();
  assert.equal(prTitle(stack), 'The first layer', 'one Claude only mentioned is none of its own');
  notePr(stack, pull(44), isoAt(12), 'user');
  settleTies();
  assert.equal(prTitle(stack), null, 'a third of its own: the chat’s own title says what the work is');
  assert.equal(summary(stack).prTitle, null);
});

test('from the transcripts: a home per PR in the summaries, and one made by hand', { timeout: 40_000 }, async () => {
  const dir = tmpDir('peix-ties-');
  const cwd = join(dir, 'ledger');
  const at = new Date(Date.now() - 3600_000);
  const one = pull(31);
  const two = pull(32);

  // a checkout of acme/ledger, as the board reads one: its origin in a git config
  mkdirSync(join(cwd, '.git'), { recursive: true });
  writeFileSync(join(cwd, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/acme/ledger.git\n');

  const [opened, named, report] = makeFixture(dir, [
    {
      cwd,
      title: 'Opened it',
      prompt: 'open the PR',
      reply: `Opened ${one}.`,
      at,
      lines: id => [prLinkLine({ id, url: one, at })],
    },
    {
      cwd,
      title: 'Named it',
      prompt: `rebase on ${one} once it lands, and review ${two}`,
      reply: 'Will do.',
      at,
      lines: id => [
        ...toolLines({
          id,
          cwd,
          name: 'Bash',
          input: { command: `gh pr review ${two} --approve` },
          result: 'Approved',
          at,
        }),
        ...replyLines({ id, cwd, text: 'Approved it.', at }),
      ],
    },
    {
      cwd,
      title: 'Listed them',
      prompt: 'what is open?',
      reply: `Open: ${one}, ${two} and ${pull(33)}.`,
      at,
    },
  ]).chats;

  const srv = await startTestServer({ claudeDir: dir });

  try {
    const prsOf = async id =>
      Object.fromEntries(
        ((await srv.api('api/sessions')).body.sessions.find(session => session.id === id)?.prs || []).map(pr => [
          pr.url,
          [pr.tie, pr.home],
        ]),
      );

    await waitFor(async () => (await prsOf(named.id))[two]?.[1] === true, { what: 'the ties settled' });
    assert.deepEqual(await prsOf(opened.id), { [one]: ['owns', true] }, 'its pr-link line: the chat owns it');

    assert.deepEqual(
      await prsOf(named.id),
      { [one]: ['named', false], [two]: ['works', true] },
      'named where another owns it; reviewed from here, it works on the other',
    );

    assert.deepEqual(await prsOf(report.id), {}, 'a listing of three puts none on its chat');

    const home = (id, body) =>
      srv.api(`api/sessions/${id}/pr-home`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    assert.equal((await home(report.id, { url: one })).status, 404, 'no home for a PR the chat does not hold');

    assert.deepEqual((await home(named.id, { url: one })).body, { ok: true, home: named.id });
    assert.deepEqual((await prsOf(named.id))[one], ['owns', true], 'yours by hand');
    assert.deepEqual((await prsOf(opened.id))[one], ['owns', false]);
    assert.deepEqual((await home(named.id, { url: one, clear: true })).body, { ok: true, home: opened.id });
    assert.deepEqual((await prsOf(named.id))[one], ['named', false], 'taken back: what the chats did says again');
  } finally {
    await srv.stop();
  }
});

test('a PR named between the two ends of a long chat is on it after a restart', { timeout: 60_000 }, async () => {
  const dir = tmpDir('peix-ties-long-');
  const cwd = join(dir, 'ledger');
  const at = new Date(Date.now() - 3600_000);
  const [worked, picked, heard] = [41, 42, 43].map(pull);
  const filler = id => Array.from({ length: 40 }, () => replyLines({ id, cwd, text: 'Adding them up.', at })).flat();

  const [long, other] = makeFixture(dir, [
    {
      cwd,
      title: 'The long one',
      prompt: 'tidy the ledger',
      reply: 'On it.',
      at,
      lines: id => [
        ...filler(id),
        ...toolLines({
          id,
          cwd,
          name: 'Bash',
          input: { command: `gh pr review ${worked} --approve` },
          result: 'Approved',
          at,
        }),
        ...replyLines({ id, cwd, text: `Approved ${worked}.`, at }),
        ...replyLines({ id, cwd, text: `It follows ${picked}.`, at }),
        ...replyLines({ id, cwd, text: `And ${heard} is alike.`, at }),
        ...filler(id),
      ],
    },
    { cwd, title: 'Another', prompt: `look at ${picked}`, reply: 'Looked.', at },
  ]).chats;

  const srv = await startTestServer({ claudeDir: dir, env: { TAIL_BYTES: '4096', HEAD_BYTES: '2048' } });

  try {
    const chat = async id => (await srv.api('api/sessions')).body.sessions.find(session => session.id === id);
    const homes = async id => (await chat(id)).prs.filter(pr => pr.home).map(pr => pr.url);

    assert.deepEqual((await chat(long.id)).prs, [], 'its two ends name none');
    await srv.api(`api/sessions/${long.id}/messages`); // opened: read whole
    await waitFor(async () => (await chat(long.id)).prs.length === 3, { what: 'the three of them' });

    const home = await srv.api(`api/sessions/${long.id}/pr-home`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: picked }),
    });

    assert.equal(home.status, 200);
    const snooze = await srv.post(`api/sessions/${long.id}/snooze`, { on: 'pr', pr: worked });

    assert.equal(snooze.status, 200);
    await srv.restart();
    await waitFor(async () => (await chat(long.id))?.prs.length, { what: 'the PRs back on it' });
    const after = await chat(long.id);

    assert.deepEqual(after.prs.map(pr => pr.url).sort(), [worked, picked], 'not the one it only heard of');
    assert.deepEqual((await homes(long.id)).sort(), [worked, picked], 'yours by hand still its home');
    assert.deepEqual(await homes(other.id), []);
    assert.equal(after.snooze?.pr, worked, 'still snoozed: its PR did not leave it');
    assert.equal(after.wokeWhy ?? null, null);
  } finally {
    await srv.stop();
  }
});

test('a long chat is titled the same after a restart', { timeout: 60_000 }, async () => {
  const dir = tmpDir('peix-ties-title-');
  const cwd = join(dir, 'ledger');
  const at = new Date(Date.now() - 3600_000);
  const minutes = count => new Date(at.getTime() + count * 60_000);
  const filler = id => Array.from({ length: 40 }, () => replyLines({ id, cwd, text: 'Adding them up.', at })).flat();
  const says = (id, text, when) => replyLines({ id, cwd, text, at: when });

  const opens = (id, number, when) => [
    prLinkLine({ id, url: pull(number), at: when }),
    ...says(id, `Opened ${pull(number)}.`, when),
  ];

  const asks = (id, prompt, when) =>
    chatLines({ id, cwd, prompt, reply: 'Looking at it.', at: when }).filter(
      line => line.type === 'user' || line.type === 'assistant',
    );

  const middle = lines => id => [
    ...filler(id),
    ...lines(id),
    ...filler(id),
    { type: 'ai-title', sessionId: id, aiTitle: 'Its own title' },
  ];

  const prs = join(dir, 'prs.json');
  const numbers = [61, 62, 63, 64, 65, 66, 67];

  writeFileSync(
    prs,
    JSON.stringify(
      Object.fromEntries(numbers.map(number => [`acme/ledger#${number}`, { state: 'OPEN', title: `PR ${number}` }])),
    ),
  );

  const chats = makeFixture(dir, [
    // it opened two, and spoke of the first last
    {
      cwd,
      prompt: 'tidy the ledger',
      reply: 'On it.',
      at,
      lines: middle(id => [
        ...opens(id, 61, minutes(1)),
        ...opens(id, 62, minutes(2)),
        ...says(id, `Back to ${pull(61)}.`, minutes(3)),
      ]),
    },
    // it opened three: its own title
    {
      cwd,
      prompt: 'tidy the books',
      reply: 'On it.',
      at,
      lines: middle(id => [63, 64, 65].flatMap((number, index) => opens(id, number, minutes(index)))),
    },
    // you named one, and nothing was done to it
    { cwd, prompt: 'tidy', reply: 'On it.', at, lines: middle(id => asks(id, `now check ${pull(66)}`, minutes(1))) },
    // you named one, and Claude reviewed it
    {
      cwd,
      prompt: 'tidy up',
      reply: 'On it.',
      at,
      lines: middle(id => [
        ...asks(id, `review ${pull(67)}`, minutes(1)),
        ...toolLines({
          id,
          cwd,
          name: 'Bash',
          input: { command: `gh pr review ${pull(67)} --approve` },
          result: 'Approved',
          at: minutes(2),
        }),
      ]),
    },
  ]).chats;

  const srv = await startTestServer({
    claudeDir: dir,
    env: { TAIL_BYTES: '4096', HEAD_BYTES: '2048', FAKEGH_PRS: prs },
  });

  try {
    const now = async () => {
      const { sessions: all } = (await srv.api('api/sessions')).body;

      return chats.map(({ id }) => {
        const session = all.find(entry => entry.id === id);

        return [session.title, session.prs.filter(pr => pr.home && pr.title).length];
      });
    };

    const want = [
      ['PR 61', 2],
      ['Its own title', 3],
      ['PR 66', 1],
      ['PR 67', 1],
    ];

    const same = async () => JSON.stringify(await now()) === JSON.stringify(want);

    for (const { id } of chats) await srv.api(`api/sessions/${id}/messages`); // opened: read whole
    await waitFor(same, { what: 'their titles, read whole' });
    await srv.restart();
    await waitFor(async () => (await now()).every(([, count]) => count), { what: 'their PRs back on them' });
    await waitFor(same, { what: 'the same titles' }).catch(async () => assert.deepEqual(await now(), want));
  } finally {
    await srv.stop();
  }
});
