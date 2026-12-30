// Claude's side of the PRs place (2026-12-22, server/loops/goals/desk.mjs), against the fakes: a review only when you press,
// kept as its PR's next step and on no list of loops; edited, its verdict yours, posted on the commit it was read on; the
// next one in the same chat, told what moved; a fix of your own PR made in its worktree, pushed and its answers sent on one
// press; nothing of either begun by itself, nor posted. And what changed on a PR since a commit you read, off git.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { deskRepo, git, prDesk, prUrl } from '../scripts/pr-desk.mjs';

const FAKE = join(import.meta.dirname, '..', 'scripts', 'fakes', 'fakeloop.mjs');
const val = (args, flag) => args[args.indexOf(flag) + 1];

/** The made-up GitHub, a claude that answers by `plan`, and what a test says to each. */
async function board(plan, env = {}, config = {}) {
  const desk = prDesk();
  const file = join(desk.root, 'plan.json');
  const log = join(desk.root, 'loop.log');
  const dir = tmpDir('peix-prc-');

  writeFileSync(file, JSON.stringify(plan));
  if (Object.keys(config).length) writeFileSync(join(dir, 'config.json'), JSON.stringify(config));

  const srv = await startTestServer({
    dir,
    env: {
      ...desk.env,
      LOOP_BIN: FAKE,
      FAKELOOP_PLAN: file,
      FAKELOOP_LOG: log,
      LOOPS_TICK_MS: '150',
      LOOP_PR_MS: '200',
      ...env,
    },
  });

  const ask = async (what, key) => (await srv.api(`api/prs/${what}?url=${encodeURIComponent(prUrl(key))}`)).body;

  await srv.api('api/prs/desk?read=open');

  await waitFor(
    async () =>
      (await srv.api('api/prs/desk')).body.rows.every(row => row.looked || row.group === 'draft') &&
      (await srv.api('api/prs/desk')).body.rows.length,
    {
      what: 'the list',
    },
  );

  return {
    ...desk,
    srv,
    plan: next => writeFileSync(file, JSON.stringify(next)),
    act: (what, key, more = {}) => srv.post(`api/prs/${what}`, { url: prUrl(key), head: desk.head(key), ...more }),
    row: async key => (await srv.api('api/prs/desk')).body.rows.find(row => row.url === prUrl(key)),
    claude: async key => (await ask('claude', key)).claude,
    look: key => ask('look', key),

    inState: (key, state) =>
      waitFor(
        async () => {
          const { claude } = await ask('claude', key);

          return claude?.state === state && claude;
        },
        { what: `${key}: ${state}`, timeout: 15_000 },
      ),

    rounds: () =>
      existsSync(log)
        ? readFileSync(log, 'utf8')
            .trim()
            .split('\n')
            .map(line => JSON.parse(line))
        : [],
  };
}

/** What the board alerts, as a page hears it. */
async function alertsOf(srv) {
  const res = await fetch(`${srv.url}events?key=${srv.key}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const got = [];
  const { promise: snapshot, resolve } = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers());

  (async () => {
    let buf = '';

    for (;;) {
      const { value, done } = await reader.read();

      if (done) break;
      buf += dec.decode(value, { stream: true });
      let index;

      while ((index = buf.indexOf('\n\n')) >= 0) {
        const match = /^event: (\w+)\ndata: (.*)$/s.exec(buf.slice(0, index));

        buf = buf.slice(index + 2);
        if (match?.[1] === 'snapshot') resolve();
        if (match?.[1] === 'alert') got.push(JSON.parse(match[2]));
      }
    }
  })().catch(() => {});

  await snapshot;
  return { got, stop: () => reader.cancel().catch(() => {}) };
}

const KEY = 'acme/widgets#72';

const review = (commit, more = {}) => ({
  commit_id: commit,
  event: 'REQUEST_CHANGES',
  body: 'Two things.',
  comments: [
    { path: 'src/pages.js', line: 23, side: 'RIGHT', body: 'A size of 0 gives no page at all.' },
    { path: 'test/retry.test.js', line: 9, side: 'RIGHT', body: 'Rename this.' },
  ],
  ...more,
});

test('a review pressed for: the PR’s next step, edited and posted as yours, then the next of what changed', async () => {
  const bd = await board([]);

  try {
    const head = bd.head(KEY);

    bd.plan([
      {
        match: '^Review https',
        ms: 500,
        review: review(head),
        answer: { state: 'post', said: 'Two things to fix.', dropped: ['The name is fine'] },
      },
      {
        match: 'What is new: the author pushed',
        review: review(bd.oid('72b'), { event: 'APPROVE', body: '', comments: [] }),
        answer: { state: 'post', said: 'Both are fixed.' },
      },
    ]);

    assert.equal(bd.rounds().length, 0, 'nothing runs before a press');
    assert.equal((await bd.act('review', KEY)).status, 200);
    assert.equal((await bd.act('review', KEY)).status, 502, 'one at a time');
    await bd.inState(KEY, 'work');
    const { loops } = (await bd.srv.api('api/loops')).body;

    assert.equal(
      loops.some(loop => loop.id.startsWith('prs-')),
      false,
      'on no list of loops',
    );

    const ready = await bd.inState(KEY, 'ready');

    assert.equal(ready.ask.event, 'REQUEST_CHANGES');

    assert.deepEqual(
      ready.ask.points.map(point => point.where),
      ['src/pages.js:23', 'test/retry.test.js:9'],
    );

    assert.match(ready.ask.points[0].code, /\+ {4}if \(size < 1\) break;$/, 'the lines it is on');
    assert.deepEqual(ready.ask.dropped, ['The name is fine']);
    const row = await bd.row(KEY);

    assert.deepEqual([row.tab, row.group, row.why], ['yours', 'review', 'Claude read it: 2 points']);
    const [first] = bd.rounds();

    assert.doesNotMatch(val(first, '--append-system-prompt'), /pr-review/, 'no skill of anyone’s unless you name one');
    assert.match(val(first, '--append-system-prompt'), /Never thank anyone/);
    assert.deepEqual(bd.posted(), [], 'and nothing is posted');

    // one dropped, one reworded, as comments
    const sent = await bd.act('post', KEY, {
      event: 'COMMENT',
      body: 'One thing.',
      points: [
        {
          id: 'c0',
          text: 'A size of 0 gives no page: is that meant?\n\n🤖 Generated with [Claude Code](https://claude.com)',
        },
        { id: 'c1', drop: true },
      ],
    });

    assert.equal(sent.status, 200, JSON.stringify(sent.body));

    assert.deepEqual(
      bd.posted().map(call => call.body),
      [
        {
          commit_id: head,
          event: 'COMMENT',
          body: 'One thing.',
          comments: [
            { path: 'src/pages.js', line: 23, side: 'RIGHT', body: 'A size of 0 gives no page: is that meant?' },
          ],
        },
      ],
    );

    assert.equal(await bd.claude(KEY), null, 'nothing of it left to do');

    // a real round takes minutes; this one may end before the board has seen its chat's file, and would begin a new one
    await waitFor(async () => (await bd.srv.api(`api/sessions/${ready.session}/messages`)).status === 200, {
      what: 'its chat',
    });

    // the author pushes: back to you, and no claude begins
    bd.write(prs =>
      Object.assign(prs[KEY], {
        headRefOid: bd.oid('72b'),
        updatedAt: bd.iso(0),
        pushes: { nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: bd.iso(-1), actor: { login: 'joel' } }] },
      }),
    );

    await bd.look(KEY);
    const back = await bd.row(KEY);

    assert.deepEqual([back.tab, back.group, back.why], ['yours', 'review', 'changed since your review']);
    assert.equal(bd.rounds().length, 1);
    await bd.act('review', KEY);
    const again = await bd.inState(KEY, 'ready');

    assert.equal(again.ask.event, 'APPROVE');
    assert.equal(val(bd.rounds()[1], '--resume'), val(first, '--session-id'), 'the same chat');

    // it moves while you read what Claude wrote: refused
    const seen = bd.head(KEY);

    bd.write(prs => Object.assign(prs[KEY], { headRefOid: bd.oid('72c') }));
    const moved = await bd.act('post', KEY, { head: seen, event: 'APPROVE', points: [] });

    assert.deepEqual([moved.status, moved.body.moved], [409, true]);
    const stale = await bd.act('post', KEY, { event: 'APPROVE', points: [] });

    assert.match(stale.body.error, /changed after Claude read it/);
    assert.equal(bd.posted().length, 1);
  } finally {
    await bd.srv.stop();
  }
});

test('the review’s skill is the setting’s; a round that fails, one with nothing to say, one stopped', async () => {
  const bd = await board([{ match: '^Review https', fail: true }], {}, { prs: { review: 'tidy' } });

  try {
    await bd.act('review', KEY);
    const failed = await bd.inState(KEY, 'failed');

    assert.match(failed.ask.q, /fake failure/);
    assert.match(val(bd.rounds()[0], '--append-system-prompt'), /Use the `tidy` skill/);
    bd.plan([{ match: '', answer: { state: 'wait', said: 'Nothing worth saying.' } }]);
    await bd.act('say', KEY, { choice: 'again' });
    const nothing = await bd.inState(KEY, 'ready');

    assert.deepEqual([nothing.ask.event, nothing.ask.points], ['', []]);
    assert.equal((await bd.act('approve', KEY)).status, 200);
    assert.equal(await bd.claude(KEY), null, 'approved by you: what it had is over');
    bd.plan([{ match: '', ms: 8000, answer: { state: 'wait', said: 'Late.' } }]);
    await bd.act('review', 'acme/bravo#18');
    await bd.inState('acme/bravo#18', 'work');
    await waitFor(async () => (await bd.act('stop', 'acme/bravo#18')).status === 200, { what: 'stopped' });
    assert.match((await bd.inState('acme/bravo#18', 'failed')).ask.q, /stopped by you/);
  } finally {
    await bd.srv.stop();
  }
});

test('a fix pressed for: made in the PR’s worktree, told each comment that waits and none you answered, pushed and answered on one press', async () => {
  const { root, cwd, commit, tip } = deskRepo();

  git(cwd, 'checkout', '-q', '-b', 'retry-export');
  commit({ 'retry.txt': 'limit 6\n' }, 'Retry');
  git(cwd, 'push', '-q', 'origin', 'retry-export');
  git(cwd, 'checkout', '-q', 'main');
  const before = tip('retry-export');
  const MINE = 'acme/widgets#61';

  const bd = await board(
    [
      { match: 'delete the retry log', fail: true }, // you said no to it since
      {
        match: 'number 7001, mara on src/retry.js:11',
        sh: 'echo limit 5 > retry.txt && git add . && git commit -qm "Try five times, not six"; git push origin HEAD',
        answer: {
          state: 'fixed',
          said: 'It tries five times now.',
          answers: [
            { to: 7001, body: 'Right: it is `<` now.' },
            { to: 7002, body: 'The message alone, from now on.' },
            { to: 99, body: 'Nobody asked.' },
          ],
        },
      },
    ],
    { ORG_DIR: root },
  );

  try {
    bd.write(prs => {
      prs[MINE].headRefOid = before;

      prs[MINE].look.talk = [
        { id: 1, by: 'joel', at: bd.iso(900), body: 'Please delete the retry log.' },
        { id: 2, by: 'me', at: bd.iso(800), body: 'No, the log stays.' },
      ];
    });

    assert.equal((await bd.act('fix', MINE)).status, 200);
    const ready = await bd.inState(MINE, 'ready');

    assert.deepEqual([ready.kind, ready.ask.kind], ['fix', 'push']);

    assert.deepEqual(
      ready.ask.points.map(point => point.text),
      ['Try five times, not six'],
    );

    assert.deepEqual(
      ready.ask.answers.map(one => [one.to, one.by]),
      [
        [7001, 'mara'],
        [7002, 'mara'],
      ],
      'each under a comment it was given',
    );

    assert.equal(tip('retry-export'), before, 'the round’s own push went nowhere');
    assert.deepEqual((await bd.row(MINE)).why, 'Claude’s fix is ready');

    assert.match(
      (await bd.srv.api(`api/prs/fixed?url=${encodeURIComponent(prUrl(MINE))}`)).body.patch,
      /-limit 6\n\+limit 5/,
    );

    const answers = [
      { id: 'a0', text: 'Right, five now.' },
      { id: 'a1', drop: true },
    ];

    const pushed = await bd.act('push', MINE, { answers });

    assert.deepEqual([pushed.status, pushed.body], [200, { ok: true, pushed: true, sent: 1 }]);
    assert.notEqual(tip('retry-export'), before);

    assert.deepEqual(
      bd.posted().map(call => [call.path, call.body.body]),
      [['repos/acme/widgets/pulls/61/comments/7001/replies', 'Right, five now.']],
    );
  } finally {
    await bd.srv.stop();
  }
});

test('a fix is for a PR of yours: on another’s none is made, and one made before is not pushed', async () => {
  const { root, cwd, commit, tip } = deskRepo();

  git(cwd, 'checkout', '-q', '-b', 'joels-branch');
  commit({ 'pages.js': 'const size = 0;\n' }, 'Pages');
  git(cwd, 'push', '-q', 'origin', 'joels-branch');
  git(cwd, 'checkout', '-q', 'main');
  const before = tip('joels-branch');
  const THEIRS = 'acme/widgets#58';

  const bd = await board(
    [
      {
        match: 'cannot go on as it is',
        sh: 'echo more >> pages.js && git add . && git commit -qm "More"',
        answer: { state: 'fixed', said: 'Fixed.', answers: [] },
      },
    ],
    { ORG_DIR: root },
  );

  const author = login =>
    bd.write(prs => {
      Object.assign(prs[THEIRS], { headRefName: 'joels-branch', headRefOid: before });
      prs[THEIRS].author = { login, __typename: 'User' };
    });

  try {
    author('joel');
    const no = await bd.act('fix', THEIRS);

    assert.equal(no.status, 409);
    assert.match(no.body.error, /^This PR is joel’s: Claude fixes yours alone\./);
    assert.deepEqual(bd.rounds(), []);

    // made while the board let one be: the push is refused all the same
    author('me');
    assert.equal((await bd.act('fix', THEIRS)).status, 200);
    await bd.inState(THEIRS, 'ready');
    author('joel');
    await bd.look(THEIRS); // …and GitHub read again
    const push = await bd.act('push', THEIRS, { answers: [] });

    assert.equal(push.status, 409);
    assert.match(push.body.error, /^This PR is joel’s/);
    assert.equal(tip('joels-branch'), before);
  } finally {
    await bd.srv.stop();
  }
});

test('since a commit you read: what the author did, not what their base did', async () => {
  const { root, bare, cwd, commit, tip } = deskRepo();

  git(cwd, 'checkout', '-q', '-b', 'pages');
  const picture = (name, byte) => writeFileSync(join(cwd, name), Buffer.from([0, 1, 2, byte]));

  picture('logo.png', 1);
  picture('same.png', 1);
  const read = commit({ 'own.txt': 'one\n', 'same.txt': 'same\n' }, 'Pages');

  // the base moves under a file the PR does not touch, the PR is rebased on it and changes one of its two files, and one
  // of its two pictures
  git(cwd, 'checkout', '-q', 'main');
  commit({ 'base.txt': 'two\n' }, 'main moves');
  git(cwd, 'push', '-q', 'origin', 'main', `${read}:refs/pull/72/head`);
  git(cwd, 'checkout', '-q', 'pages');
  git(cwd, 'rebase', '-q', 'main');
  picture('logo.png', 2);
  const head = commit({ 'own.txt': 'two\n' }, 'Pages, again');

  git(cwd, 'push', '-q', '-f', 'origin', `${head}:refs/pull/72/head`);
  git(cwd, 'checkout', '-q', 'main');
  assert.equal(execFileSync('git', ['-C', bare, 'rev-parse', 'refs/pull/72/head']).toString().trim(), head);
  assert.ok(tip('main'));
  const bd = await board([], { ORG_DIR: root });

  try {
    bd.write(prs => (prs[KEY].headRefOid = head));
    const { diff } = (await bd.srv.api(`api/prs/diff?url=${encodeURIComponent(prUrl(KEY))}&since=${read}`)).body;

    assert.deepEqual(
      diff.files.map(file => file.path),
      ['logo.png', 'own.txt'],
    );

    assert.match(diff.patch, /-one\n\+two/);
    assert.equal(diff.rebased, true);

    // no checkout of this one here, and its author amended it: GitHub gives each side whole
    const file = (filename, line, sha = 'a') => ({
      filename,
      sha,
      status: 'modified',
      additions: 1,
      deletions: 0,
      ...(line && { patch: `@@ -5 +5,2 @@\n });\n+${line}` }),
    });

    const since = bd.oid('01d18');
    const kept = [file('src/kept.js', 'as it was'), file('kept.png', '')];

    bd.write(prs => {
      const pr = prs['acme/bravo#18'];
      const now = [file('src/cache.js', 'new'), file('logo.png', '', 'b'), ...kept];

      pr.diff = now
        .map(({ filename, patch = 'Binary files differ' }) => {
          return `diff --git a/${filename} b/${filename}\n--- a/${filename}\n+++ b/${filename}\n${patch}\n`;
        })
        .join('');

      pr.look.compare = {
        [since]: { status: 'diverged', files: now },
        [pr.headRefOid]: {
          status: 'diverged',
          files: [file('src/cache.js', 'old'), file('logo.png', ''), ...kept],
        },
      };
    });

    const url = encodeURIComponent(prUrl('acme/bravo#18'));
    const { diff: amended } = (await bd.srv.api(`api/prs/diff?url=${url}&since=${since}`)).body;

    assert.deepEqual(
      amended.files.map(one => one.path),
      ['src/cache.js', 'logo.png'],
    );
  } finally {
    await bd.srv.stop();
  }
});

test('read before you open it: only what is asked since the switch, once, with no word of it, at its own effort', async () => {
  const bd = await board([], { DESK_MS: '250', EARLY_SETTLE_MS: '0' }, { loopRules: { quiet: null } });

  const asks = () => ({
    nodes: [
      {
        createdAt: new Date().toISOString(),
        actor: { login: 'joel', __typename: 'User' },
        requestedReviewer: { __typename: 'User', login: 'me' },
      },
    ],
  });

  const put = early =>
    bd.srv.api('api/auto', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ early }),
    });

  try {
    bd.plan([{ match: '^Review https', review: review(bd.head(KEY)), answer: { state: 'post', said: 'Two things.' } }]);
    assert.equal((await put({ on: true, since: '2020-01-01', effort: 'high' })).status, 200);
    const { since } = JSON.parse(readFileSync(join(bd.srv.dir, 'config.json'), 'utf8')).auto.early;

    assert.ok(Date.now() - Date.parse(since) < 60_000, 'from now on, whatever was sent');
    await sleep(1200);
    assert.equal(bd.rounds().length, 0, 'what was asked before is left alone');

    bd.write(prs => Object.assign(prs[KEY], { updatedAt: new Date().toISOString(), asks: asks() }));
    await bd.srv.api('api/prs/desk?read=now');
    const ready = await bd.inState(KEY, 'ready');

    assert.equal(ready.ask.points.length, 2);
    assert.equal(bd.rounds().length, 1);
    assert.equal(val(bd.rounds()[0], '--effort'), 'high');
    assert.equal((await bd.row(KEY)).why, 'Claude read it: 2 points');
    assert.deepEqual(bd.posted(), [], 'and nothing is posted');

    // stopped or let go, the same request is not read again
    assert.equal((await bd.act('approve', KEY)).status, 200);
    await sleep(800);
    assert.equal(bd.rounds().length, 1);
  } finally {
    await bd.srv.stop();
  }
});

test('one person’s PRs at once: each review told of the others by the same author, two at a time, one word at the end', async () => {
  const bd = await board([], { LOOP_AT_ONCE: '2' }, { loopRules: { quiet: null } });
  const MORE = ['acme/widgets#73', 'acme/widgets#74'];
  const alerts = await alertsOf(bd.srv);

  try {
    bd.write(prs => {
      for (const key of MORE) prs[key] = { ...structuredClone(prs[KEY]), title: key };
    });

    const all = async () => {
      await bd.srv.api('api/prs/desk?read=now'); // a press just after a read is that read's
      return (await Promise.all(MORE.map(bd.row))).every(row => row?.looked);
    };

    await waitFor(all, { what: 'joel’s other two' });

    bd.plan(
      [KEY, ...MORE].map(key => ({
        match: `^Review ${prUrl(key)} once`,
        ms: 700,
        review: review(bd.head(KEY), { event: 'COMMENT', body: 'Read.', comments: [] }),
        answer: { state: 'post', said: 'Read.' },
      })),
    );

    const beside = [...[KEY, ...MORE].map(prUrl), prUrl('acme/bravo#18'), 'https://example.com/pull/1'];

    for (const key of [KEY, ...MORE]) assert.equal((await bd.act('review', key, { beside })).status, 200);
    await waitFor(() => bd.rounds().length === 2, { what: 'two begun' });
    assert.equal((await bd.claude(MORE[1])).state, 'line', 'the third in line');
    for (const key of [KEY, ...MORE]) await bd.inState(key, 'ready');

    await waitFor(() => alerts.got.length, { what: 'the word that they are read' });
    await sleep(300);

    assert.deepEqual(
      alerts.got.map(alert => [alert.heading, alert.title]),
      [['Claude has read all 3', 'joel’s 3 PRs']],
      'once, for them all',
    );

    const { runs } = JSON.parse(readFileSync(join(bd.srv.dir, 'loops.json'), 'utf8'));
    const tells = runs['prs-review'].map(run => [run.why, run.tell]);

    assert.equal(tells.length, 3);

    for (const [why, tell] of tells) {
      assert.equal(why, 'pile');
      assert.match(tell, /^Review (\S+) once.*\n\nThe same author has 2 other PRs waiting on the user: /s);
      const [, own, others] = /^Review (\S+) once.*on the user: ([^.]*\.com[^ ]*, \S+)\. Take/s.exec(tell);

      assert.deepEqual([own, ...others.split(', ')].sort(), [KEY, ...MORE].map(prUrl).sort(), 'nobody else’s');
    }
  } finally {
    void alerts.stop();
    await bd.srv.stop();
  }
});
