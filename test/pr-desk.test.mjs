// The PRs place's server half (2026-12-22): whose turn each PR is and why (rows.mjs), what is read of one (look.mjs), GitHub
// read in few calls and kept (desk.mjs), and what a press does there (write.mjs) — approve, answer, run again, merge —:
// once, on the commit you saw, and never past a rule.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startTestServer, waitFor } from '../lib/testserver.mjs';
import { prDesk, prUrl } from '../scripts/pr-desk.mjs';
import { deskRow, OLD_MS, waits } from '../server/prs/rows.mjs';
import { cleanSetup } from '../server.mjs';
import { failedWith } from '../server/prs/gh.mjs';
import { codeAt, logEnd, mergeWhy, methodOf, readUpTo, signedWhy, talksOf } from '../server/prs/look.mjs';

const NOW = Date.parse('2026-01-05T12:00:00Z');

const light = (more = {}) => ({
  url: 'https://github.com/acme/widgets/pull/1',
  repo: 'acme/widgets',
  number: 1,
  title: 'One',
  author: 'joel',
  avatar: null,
  mine: false,
  asked: true,
  draft: false,
  updated: '2026-01-05T11:00:00Z',
  created: '2026-01-04T11:00:00Z',
  checks: 'pass',
  ...more,
});

const info = (step, facts = {}, more = {}) => ({
  state: 'open',
  step: { k: step, why: 'its own words', yours: true },
  refs: { head: 'one', headOid: 'aaa', base: 'main' },
  updated: '2026-01-05T11:00:00Z',
  facts: { mine: false, author: 'joel', checks: 'pass', merge: {}, base: 'main', by: [], r: {}, ...facts },
  ...more,
});

test('a row: who waits on you, the longest there first, and nobody for what only you can move', () => {
  const people = [{ login: 'mara', avatar: 'data:mara' }];

  const who = (known, more = {}) => {
    const row = deskRow(light({ avatar: 'data:joel', ...more }), known, { now: NOW });

    return row.who && `${row.who.login} ${row.who.avatar}`;
  };

  assert.equal(who(null), 'joel data:joel', 'a search alone: its author');
  assert.equal(who(info('review')), 'joel data:joel');
  const mine = { mine: true, author: 'me' };

  assert.equal(
    who(info('reply', { ...mine, r: { changes: ['mara', 'kenji'], talk: 1, talkBy: ['tomas'] } }, { people })),
    'mara data:mara',
  );

  assert.equal(who(info('reply', { ...mine, r: { talk: 2, talkBy: ['kenji', 'mara'] } }, { people })), 'kenji null');
  assert.equal(who(info('reply', mine, { people, threads: { wait: 1, by: ['mara'] } })), 'mara data:mara');
  assert.equal(who(info('reply', { ...mine, r: { pushed: 'mara' } }, { people })), 'mara data:mara');
  assert.equal(who(info('reply', { r: { talk: 1, talkBy: ['mara'] } }, { people })), 'mara data:mara', 'on joel’s');
  assert.equal(who(info('merge', mine)), null);
  assert.equal(who(info('fix', { ...mine, checks: 'fail' })), null);
  assert.equal(who(info('wait')), null, 'not your turn');
});

test('a row: whose turn it is, which of the four things there is to do, and why in plain words', () => {
  const row = (known, more) => {
    const { tab, group, why } = deskRow(light(), known, { now: NOW, ...more });

    return [tab, group, why];
  };

  assert.deepEqual(row(null), ['yours', 'review', 'joel asked you'], 'a search alone says it, before any look');
  assert.deepEqual(row(info('review', { askedAt: 'x' })), ['yours', 'review', 'joel asked you']);

  assert.deepEqual(row(info('review', { r: { pushed: 'joel' }, reviewed: { state: 'COMMENTED' } })), [
    'yours',
    'review',
    'changed since your review',
  ]);

  assert.deepEqual(row(info('review', { r: { pushed: 'joel' }, reviewed: { state: 'DISMISSED' } })), [
    'yours',
    'review',
    'changed after you approved',
  ]);

  assert.deepEqual(row(info('review', { checks: 'fail' })), [
    'theirs',
    'others',
    'joel asked you, but its checks fail',
  ]);

  assert.deepEqual(row(info('reply', { r: { changes: ['mara'] } })), ['yours', 'reply', 'mara asked for changes']);

  assert.deepEqual(row(info('reply', { r: { talk: 3, talkBy: ['mara', 'joel'] } })), [
    'yours',
    'reply',
    '3 comments from mara and joel',
  ]);

  assert.deepEqual(row(info('fix', { mine: true, checks: 'fail' })), ['yours', 'fix', 'a check fails']);

  assert.deepEqual(row(info('fix', { mine: true, merge: { conflict: true } })), [
    'yours',
    'fix',
    'it conflicts with main',
  ]);

  assert.deepEqual(row(info('merge', { mine: true, by: ['priya'] })), ['yours', 'merge', 'priya approved it']);
  assert.deepEqual(row(info('wait', { mine: true })), ['theirs', 'mine', 'its own words']);

  assert.deepEqual(row(info('wait'), { claude: { kind: 'review', state: 'ready' } }), [
    'yours',
    'review',
    'Claude read it: ready',
  ]);
});

test('a row: how many comments wait on you, by the threads read or the words since yours; none where it is not your turn', () => {
  const talk = known => deskRow(light(), known, { now: NOW }).talk;

  assert.equal(talk(null), 0);
  assert.equal(talk(info('reply', { r: { talk: 3, talkBy: ['mara'] } })), 3);
  assert.equal(talk(info('reply', { r: { changes: ['mara'], talk: 1 } }, { threads: { wait: 2, by: ['mara'] } })), 2);
  assert.equal(talk(info('wait', { r: { talk: 3 } })), 0);
});

test('what waits: not one with no news in two weeks, not one put away till something new, not one Claude is on', () => {
  const old = deskRow(light({ updated: new Date(NOW - OLD_MS - 1).toISOString() }), null, { now: NOW });

  assert.equal(old.old, true);
  assert.equal(waits(old), false);
  const fresh = deskRow(light(), info('review', { askedAt: 'x' }), { now: NOW });

  assert.equal(waits(fresh), true);
  const put = known => deskRow(light(), known, { now: NOW, awayAs: fresh.key });

  assert.equal(put(info('review', { askedAt: 'x' })).away, true);
  assert.equal(put(info('review', { askedAt: 'y' })).away, false, 'asked again');
  assert.equal(put({ ...info('review', { askedAt: 'x' }), refs: { headOid: 'bbb' } }).away, false, 'another commit');
  assert.equal(waits(deskRow(light(), null, { now: NOW, claude: { kind: 'review', state: 'work' } })), false);
});

test('what was said on a PR: a thread waits by who spoke last, a word under it by whether you answered since', () => {
  const by = login => ({ login, __typename: 'User' });

  const said = (id, login, at) => ({
    databaseId: id,
    author: by(login),
    createdAt: at,
    body: `${id}`,
    diffHunk: '@@ -1 +1 @@\n a\n+b',
  });

  const pr = {
    author: by('me'),
    threads: {
      nodes: [
        { path: 'a.js', line: 2, comments: { nodes: [said(1, 'mara', '1'), said(2, 'me', '2')] } },
        { path: 'b.js', line: 3, comments: { nodes: [said(3, 'mara', '3')] } },
        { path: 'c.js', line: 3, isResolved: true, comments: { nodes: [said(4, 'mara', '4')] } },
      ],
    },
    talk: { nodes: [said(5, 'joel', '5'), said(6, 'ci[bot]', '6'), said(7, 'me', '4')] },
    words: { nodes: [{ databaseId: 8, author: by('joel'), submittedAt: '7', state: 'APPROVED', body: 'Good' }] },
  };

  assert.deepEqual(
    talksOf(pr, 'me', '4')
      .filter(talk => talk.waits)
      .map(talk => [talk.id, talk.to, talk.path]),
    [
      ['t3', 3, 'b.js'],
      ['c5', null, null],
    ],
  );

  assert.equal(talksOf(pr, 'me')[0].code, ' a\n+b', 'the lines it is on, not the hunk’s head');

  const theirs = talksOf({ ...pr, author: by('joel') }, 'me', '4').filter(talk => talk.waits && talk.path);

  assert.deepEqual(theirs, [], 'on another’s PR, only a thread you began');

  const words = said =>
    talksOf({ ...pr, author: by('joel') }, 'me', said).flatMap(talk => (talk.path ? [] : [[talk.id, talk.waits]]));

  assert.deepEqual(
    words('4').filter(([, waits]) => waits),
    [['c5', true]],
    'on another’s, a word after your last one',
  );

  assert.deepEqual(
    words('').map(([, waits]) => waits),
    [false, false, false, false],
    'where you never said a word none waits, and all are there to read',
  );
});

test('what you read a PR up to: your last review that read it, not an answer in a thread', () => {
  const review = (at, state, more = {}) => ({
    author: { login: 'me' },
    submittedAt: at,
    state,
    body: '',
    commit: { oid: `on-${at}` },
    comments: { nodes: [] },
    ...more,
  });

  const thread = replyTo => ({ comments: { nodes: [{ replyTo }] } });
  const answer = review('3', 'COMMENTED', thread({ id: 'theirs' }));
  const read = nodes => readUpTo({ reads: { nodes } }, 'me');

  assert.deepEqual(
    read([review('1', 'APPROVED'), review('2', 'COMMENTED', { author: { login: 'mara' }, body: 'Hm' }), answer]),
    { at: '1', oid: 'on-1', state: 'APPROVED' },
    'the approval stands, and the commit it was on',
  );

  assert.equal(read([review('1', 'APPROVED'), review('2', 'COMMENTED', { body: 'Fine so far' })]).at, '2');
  assert.equal(read([review('1', 'APPROVED'), review('2', 'COMMENTED', thread(null))]).at, '2', 'a thread you began');
  assert.equal(read([answer]), null, 'you only ever answered');
});

test('how a PR merges, and what stops it: the repo’s own way, and never past a rule', () => {
  const repo = { rebaseMergeAllowed: true, squashMergeAllowed: true, mergeCommitAllowed: true };
  const pr = { state: 'OPEN', baseRefName: 'main', mergeStateStatus: 'CLEAN', repository: repo };

  assert.equal(methodOf(pr), 'rebase');
  assert.equal(methodOf({ ...pr, canBeRebased: false }), 'squash');
  assert.equal(methodOf({ repository: { mergeCommitAllowed: true } }), 'merge');
  assert.equal(mergeWhy(pr), null);
  assert.match(mergeWhy({ ...pr, mergeStateStatus: 'BLOCKED' }), /rule of the repo/);
  assert.match(mergeWhy({ ...pr, mergeStateStatus: 'BEHIND' }), /behind main/);
  assert.match(mergeWhy({ ...pr, mergeStateStatus: 'UNKNOWN' }), /working out/);
  assert.match(mergeWhy({ ...pr, mergeable: 'CONFLICTING' }), /conflicts with main/);
  const checks = state => ({ commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } });

  assert.match(mergeWhy({ ...pr, mergeStateStatus: 'UNSTABLE', ...checks('FAILURE') }), /check fails/);
  assert.match(mergeWhy({ ...pr, ...checks('PENDING') }), /still running/);
});

test('a branch kept for signed commits: by its list of signers, a rule of the branch’s, or a protection', () => {
  const ref = { branchProtectionRule: null, refUpdateRule: null, rules: { nodes: [{ type: 'NON_FAST_FORWARD' }] } };

  assert.equal(signedWhy({ ref, object: null }, 'main'), null);

  for (const repo of [
    { ref, object: { __typename: 'Blob' } },
    { ref: { ...ref, rules: { nodes: [{ type: 'REQUIRED_SIGNATURES' }] } }, object: null },
    { ref: { ...ref, refUpdateRule: { requiresSignatures: true } }, object: null },
    { ref: { ...ref, branchProtectionRule: { requiresCommitSignatures: true } }, object: null },
  ]) {
    assert.match(
      signedWhy(repo, 'main'),
      /^main takes only signed commits.*Merge it from your (Mac|computer), signed\.$/,
    );
  }
});

test('a log cut to its first error, and the lines a remark is on', () => {
  const log =
    '\uFEFF2026-01-05T10:00:01.0000000Z ##[group]Run\n2026-01-05T10:00:01.1Z \u001b[31mbad\u001b[0m\n2026-01-05T10:00:02.0Z ##[error]Exit 1\n2026-01-05T10:00:03.0Z after';

  assert.equal(logEnd(log), 'bad\nExit 1');

  const patch =
    'diff --git a/x.js b/x.js\n--- a/x.js\n+++ b/x.js\n@@ -4,3 +4,4 @@ f()\n one\n-two\n+TWO\n+three\n four\n';

  assert.equal(codeAt(patch, 'x.js', 6), ' one\n-two\n+TWO\n+three');
  assert.equal(codeAt(patch, 'y.js', 6), '');
});

test('a call of gh’s that failed: its own words, that it was late, or how it ended — never the command', async () => {
  const run = (script, timeout = 0) =>
    new Promise(resolve => {
      execFile(process.execPath, ['-e', script, 'query={viewer}'], { timeout }, (error, _, stderr) =>
        resolve(failedWith(error, stderr)),
      );
    });

  assert.equal(await run('setInterval(() => {}, 1000)', 300), 'GitHub did not answer in time');
  assert.equal(await run('console.error("gh: HTTP 502\\nmore"); process.exit(1)'), 'gh: HTTP 502');
  assert.equal(await run('process.exit(4)'), 'gh ended with 4');
  assert.equal(failedWith(null, ''), 'no data');
});

test('the review skill: a name, as you would type it, or none', () => {
  assert.deepEqual(cleanSetup({ prs: { review: '/tidy:review ' } }, true).setup.prs, {
    opinion: false,
    review: 'tidy:review',
  });

  assert.deepEqual(cleanSetup({ prs: { review: '' } }, true).setup.prs, { opinion: false });
  assert.match(cleanSetup({ prs: { review: '-rf x' } }, true).error, /not a skill/);
});

test('GitHub read in few calls, kept over a failure and a restart; what you put away comes back with its next commit', async () => {
  const board = prDesk();
  let srv = await startTestServer({ env: { ...board.env, FAKEGH_MANY: '5' }, keep: true }); // more in a call: a 502

  const api = async path => (await srv.api(path)).body;
  const desk = async (read = '') => api(`api/prs/desk${read}`);
  const row = async key => (await desk()).rows.find(one => one.url === prUrl(key));

  const settled = () =>
    waitFor(
      async () => {
        const list = await desk();

        return list.at && !list.reading && list.rows.every(one => one.looked || one.group === 'draft') && list; // a draft: the search says it all
      },
      { what: 'every PR looked at' },
    );

  try {
    await desk('?read=open');
    const first = await settled();

    const names = (tab, group) =>
      first.rows.filter(one => one.tab === tab && one.group === group && !one.old).map(one => one.number);

    assert.deepEqual(
      ['reply', 'fix', 'review', 'merge'].map(group => names('yours', group)),
      [[61], [40], [72, 18], [44]],
    );

    assert.deepEqual(
      [names('theirs', 'mine'), names('theirs', 'others').sort(), names('theirs', 'draft')],
      [[65], [21, 58], [47]],
    );

    assert.deepEqual(
      first.rows
        .filter(one => one.old)
        .map(one => one.number)
        .sort(),
      [12, 3],
    );

    assert.equal(first.waits, 5, 'the number is the list’s own');

    assert.equal(
      first.rows.some(one => one.number === 80),
      false,
      'a team’s is nobody’s call',
    );

    assert.equal(board.asked().filter(line => line.startsWith('search')).length, 4, 'four searches');

    // nothing moved: read again, once for two presses at once, and no PR is asked about. The three seconds a press is
    // held for are waited out first: whether the read above was younger than that was the machine's speed to say
    await new Promise(done => setTimeout(done, 3100));
    const before = board.asked().length;

    await Promise.all([api('api/prs/desk?read=now'), api('api/prs/desk?read=now')]);
    const second = await settled();

    assert.equal(board.asked().length, before + 4, 'pressed twice at once: read once, the four searches alone');
    await api('api/prs/desk?read=now'); // `settled` answers as the read ends: well inside the three seconds
    await settled();
    assert.equal(board.asked().length, before + 4, 'and again right after: held');

    // GitHub does not answer: what was read stands, and it is said
    writeFileSync(board.env.FAKEGH_FAIL, 'HTTP 502: Bad Gateway');
    await new Promise(done => setTimeout(done, 3100)); // a press is taken every three seconds
    await desk('?read=now');
    const failed = await waitFor(async () => (await desk()).error && desk(), { what: 'the failure said' });

    assert.match(failed.error, /502/);
    assert.equal(failed.rows.length, first.rows.length);
    assert.equal(failed.at, second.at, 'the time of the last good one');
    rmSync(board.env.FAKEGH_FAIL);

    // your teams'
    const teams = await api('api/prs/teams');

    assert.deepEqual(
      teams.rows.map(one => [one.group, one.number]),
      [
        ['acme/widgets', 80],
        ['acme/widgets', 81],
        ['acme/bravo', 25],
      ],
    );

    // not now, until something new
    const url = prUrl('acme/widgets#72');

    assert.equal((await srv.post('api/prs/away', { url })).status, 200);
    assert.equal((await row('acme/widgets#72')).away, true);
    assert.equal((await desk()).waits, 4);

    // a restart: the list as it was, at once, and what was put away still away
    const asks = board.asked().length;

    await srv.stop();
    srv = await startTestServer({ env: board.env, dir: srv.dir, keep: true });
    const again = await desk();

    assert.equal(again.rows.length, first.rows.length);
    assert.equal((await row('acme/widgets#72')).away, true);
    assert.equal(board.asked().length, asks, 'nothing asked of GitHub for it');

    // …but for one kept from before a look said whether a bot opened it: looked at once more, though nothing of it moved
    await srv.stop();
    const kept = new DatabaseSync(join(srv.dir, 'db', 'board.db'));

    kept.exec("UPDATE desk_prs SET info = json_remove(info, '$.facts.bot') WHERE url LIKE '%/bravo/pull/18'");
    kept.close();

    board.write(prs => {
      prs['acme/bravo#18'].author = 'renovate[bot]';
    });

    srv = await startTestServer({ env: board.env, dir: srv.dir });
    assert.equal((await row('acme/bravo#18')).bot, false);

    board.write(prs => {
      Object.assign(prs['acme/widgets#72'], { headRefOid: board.oid('72b'), updatedAt: board.iso(0) });
    });

    await desk('?read=now');
    await waitFor(async () => !(await row('acme/widgets#72')).away, { what: 'back, with its new commit' });
    await waitFor(async () => (await row('acme/bravo#18')).bot, { what: 'known for a bot’s' });
    await srv.post('api/prs/away', { url });
    assert.equal((await srv.post('api/prs/back', { url })).body.back, true);
    assert.equal((await row('acme/widgets#72')).away, false);
  } finally {
    await srv.stop();
  }
});

test('a press on GitHub: once, on the commit you saw, with GitHub’s own reason for a no', async () => {
  const board = prDesk();
  const srv = await startTestServer({ env: board.env });

  const act = (what, key, more = {}) =>
    srv.post(`api/prs/${what}`, { url: prUrl(key), head: board.head(key), ...more });

  const api = async path => (await srv.api(path)).body;
  const look = async key => api(`api/prs/look?url=${encodeURIComponent(prUrl(key))}`);

  try {
    await api('api/prs/desk?read=open');
    await waitFor(async () => (await api('api/prs/desk')).rows.length > 10, { what: 'the list' });

    // read whole
    const open = await look('acme/widgets#61');

    assert.deepEqual(
      open.talks.filter(talk => talk.waits).map(talk => talk.to),
      [7001, 7002],
    );

    assert.equal(open.merge.method, 'rebase');
    const { log } = await api(`api/prs/log?url=${encodeURIComponent(prUrl('acme/alpha#40'))}&job=511`);

    assert.match(log, /10\.01 == 10\.02/);
    assert.doesNotMatch(log, /2026-01-05|##\[/);

    // the author pushed while you read: refused, nothing sent
    const seen = board.head('acme/widgets#72');

    board.write(prs =>
      Object.assign(prs['acme/widgets#72'], {
        headRefOid: board.oid('72b'),
        pushes: {
          nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: board.iso(0), actor: { login: 'joel' } }],
        },
      }),
    );

    const moved = await act('approve', 'acme/widgets#72', { head: seen });

    assert.equal(moved.status, 409);
    assert.deepEqual([moved.body.moved, moved.body.by], [true, 'joel']);
    assert.deepEqual(board.posted(), []);

    // …and on what you see now it goes, once
    const [one, two] = await Promise.all([act('approve', 'acme/widgets#72'), act('approve', 'acme/widgets#72')]);

    assert.deepEqual([one.status, two.status].sort(), [200, 409], 'two presses, one approval');

    assert.deepEqual(board.posted(), [
      {
        method: 'POST',
        path: 'repos/acme/widgets/pulls/72/reviews',
        body: { commit_id: board.head('acme/widgets#72'), event: 'APPROVE' },
      },
    ]);

    // an answer, under its comment; a line that says what wrote it does not go
    assert.equal((await act('answer', 'acme/widgets#61', { to: 7001, body: ' ' })).status, 409, 'nothing written');

    assert.equal(
      (await act('answer', 'acme/widgets#61', { to: 7001, body: 'Right, `<` it is.\n\nGenerated with Claude Code' }))
        .status,
      200,
    );

    assert.deepEqual(board.posted().at(-1), {
      method: 'POST',
      path: 'repos/acme/widgets/pulls/61/comments/7001/replies',
      body: { body: 'Right, `<` it is.' },
    });

    // the failed job alone
    assert.equal((await act('rerun', 'acme/alpha#40')).status, 200);
    assert.equal(board.posted().at(-1).path, 'repos/acme/alpha/actions/runs/311/rerun-failed-jobs');

    // a merge: the way its button said, on the commit you saw
    const wrong = await act('merge', 'acme/alpha#44', { method: 'squash' });

    assert.equal(wrong.status, 409);
    board.write(prs => (prs['acme/alpha#44'].mergeStateStatus = 'BLOCKED'));

    assert.match(
      (await act('merge', 'acme/alpha#44', { method: 'rebase' })).body.error,
      /rule of the repo/,
      'a rule you could pass as an admin stops it',
    );

    assert.equal(
      board.posted().some(call => call.path.endsWith('/merge')),
      false,
    );

    board.write(prs => (prs['acme/alpha#44'].mergeStateStatus = 'CLEAN'));

    // a repo that takes only signed commits: said before any press, and refused at one
    for (const signed of ['file', 'rule']) {
      board.write(prs => (prs['acme/alpha#44'].look.signed = signed));
      const { merge } = await api(`api/prs/look?url=${encodeURIComponent(prUrl('acme/alpha#44'))}`);

      assert.deepEqual([merge.signed, /signed commits/.test(merge.why)], [true, true], signed);
      const kept = await act('merge', 'acme/alpha#44', { method: 'rebase' });

      assert.deepEqual([kept.status, kept.body.error], [409, merge.why]);
    }

    assert.equal(
      board.posted().some(call => call.path.endsWith('/merge')),
      false,
    );

    board.write(prs => delete prs['acme/alpha#44'].look.signed);

    // GitHub's own no
    writeFileSync(board.env.FAKEGH_POST_FAIL, 'Changes must be made through the merge queue');
    const no = await act('merge', 'acme/alpha#44', { method: 'rebase' });

    assert.deepEqual([no.status, no.body.error], [502, 'Changes must be made through the merge queue']);
    rmSync(board.env.FAKEGH_POST_FAIL);
    assert.deepEqual((await act('merge', 'acme/alpha#44', { method: 'rebase' })).body, { ok: true, base: 'main' });

    assert.deepEqual(board.posted().at(-1), {
      method: 'PUT',
      path: 'repos/acme/alpha/pulls/44/merge',
      body: { sha: board.head('acme/alpha#44'), merge_method: 'rebase' },
    });

    assert.match((await act('merge', 'acme/alpha#44', { method: 'rebase' })).body.error, /merged already/);

    // what the author changed since you approved, alone
    const url = encodeURIComponent(prUrl('acme/bravo#18'));
    const { diff } = await api(`api/prs/diff?url=${url}&since=${board.oid('01d18')}`);

    assert.match(diff.patch, /- {4}if \(size <= 0\) break;/);

    // …and still since then once you answered in a thread, on a later commit
    const answered = { by: 'me', state: 'COMMENTED', at: board.iso(0), oid: board.oid('a45'), answers: true };

    board.write(prs => {
      const pr = prs['acme/bravo#18'];

      pr.look.words.push({ id: 912, body: '', ...answered });
      pr.viewerLatestReview = { submittedAt: answered.at, state: 'COMMENTED', commit: { oid: answered.oid } };
    });

    const { reviewed } = await look('acme/bravo#18');

    assert.deepEqual([reviewed.oid, reviewed.state], [board.oid('01d18'), 'DISMISSED']);
    assert.equal((await srv.post('api/prs/nothing', { url: prUrl('acme/bravo#18') })).status, 404);
    assert.equal((await srv.post('api/prs/approve', { url: 'https://example.com/1' })).status, 502);
  } finally {
    await srv.stop();
  }
});
