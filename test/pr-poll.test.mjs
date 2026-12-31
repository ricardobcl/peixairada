// Which PRs the registry poll asks GitHub about: by how recently their chat was touched — a word in it, or a page
// opening it — every minute, five, thirty, then not at all; never twice once merged or closed. Pure: duePrs. And gh
// failing as a whole, through a throwaway server: nothing changes, and the polls pause. The fake gh reads a file its test
// is writing once it is written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture } from '../scripts/fixture.mjs';

const tmp = tmpDir('peix-test-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';
const { newSession, notePr, notePrs, duePrs, prStatus } = await import('../server.mjs');
const { binCache } = await import('../server/bins.mjs');
const github = await import('../server/prs/status.mjs'); // `prBlind` read as it stands

const NOW = Date.UTC(2026, 8, 28, 12);

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const url = number => `https://github.com/acme/r/pull/${number}`;

function chat(id, touched, ...prs) {
  const session = newSession(id, `/x/${id}.jsonl`);

  session.lastActivity = new Date(NOW - touched).toISOString();
  for (const number of prs) notePr(session, url(number), session.lastActivity, 'user');
  return session;
}

const checked = (number, ago, state = 'open') =>
  prStatus.set(url(number), { state, title: `PR ${number}`, checkedAt: NOW - ago });

const due = list => duePrs(list, NOW).map(prUrl => Number(prUrl.split('/').pop()));

test("never asked about is due whatever the chat's age, the most recently touched chat's first", () => {
  prStatus.clear();
  assert.deepEqual(due([chat('a', 10 * DAY, 1), chat('b', 2 * MIN, 2), chat('c', 2 * DAY, 3)]), [2, 3, 1]);
});

test('the older the chat, the less often: a minute, five minutes, half an hour, then never', () => {
  prStatus.clear();
  const list = [chat('h', 10 * MIN, 1), chat('d', 5 * HOUR, 2), chat('w', 2 * DAY, 3), chat('o', 4 * DAY, 4)];

  for (const number of [1, 2, 3, 4]) checked(number, 90_000);
  assert.deepEqual(due(list), [1]);
  for (const number of [1, 2, 3, 4]) checked(number, 6 * MIN);
  assert.deepEqual(due(list), [1, 2]);
  for (const number of [1, 2, 3, 4]) checked(number, 31 * MIN);
  assert.deepEqual(due(list), [1, 2, 3]);
  for (const number of [1, 2, 3, 4]) checked(number, 30 * DAY);
  assert.deepEqual(due(list), [1, 2, 3]); // four days old: asked once at boot, then left alone
});

test('opening a chat makes its PRs recent again', () => {
  prStatus.clear();
  const session = chat('o', 5 * DAY, 1);

  checked(1, 2 * MIN);
  assert.deepEqual(due([session]), []);
  session.openedAt = NOW - 30 * MIN;
  assert.deepEqual(due([session]), [1]);
});

test('a PR in two chats goes by the more recent one', () => {
  prStatus.clear();
  checked(1, 2 * MIN);
  assert.deepEqual(due([chat('old', 5 * DAY, 1)]), []);
  assert.deepEqual(due([chat('old', 5 * DAY, 1), chat('new', 5 * MIN, 1)]), [1]);
});

test('merged and closed are never asked twice; one we cannot see backs off an hour', () => {
  prStatus.clear();
  const session = chat('h', MIN, 1, 2, 3);

  checked(1, DAY, 'merged');
  checked(2, DAY, 'closed');
  checked(3, 30 * MIN, null);
  assert.deepEqual(due([session]), []);
  checked(3, 61 * MIN, null);
  assert.deepEqual(due([session]), [3]);
});

test('a PR you wrote or reviewed is watched by its own last event, whatever its chat', () => {
  prStatus.clear();
  const session = chat('o', 20 * DAY, 1, 2, 3, 4);

  const watched = (number, last, ago) =>
    prStatus.set(url(number), {
      state: 'open',
      title: `PR ${number}`,
      turn: { you: false, last: new Date(NOW - last).toISOString() },
      checkedAt: NOW - ago,
    });

  watched(1, HOUR, 3 * MIN);
  watched(2, 5 * DAY, 3 * MIN);
  watched(3, 5 * DAY, 11 * MIN);
  watched(4, 20 * DAY, 11 * MIN);
  assert.deepEqual(due([session]).sort(), [1, 3]); // two minutes within two days of its last event, ten within two weeks, then the chat's pace
});

test("a PR's number is one GraphQL takes: none with a leading zero, none past 2^31−1 (2026-10-14)", () => {
  const session = newSession('nums', '/x/nums.jsonl');

  notePrs(
    session,
    'https://github.com/acme/widgets/pull/012 and https://github.com/acme/widgets/pull/12, https://github.com/acme/widgets/pull/99999999999, https://github.com/acme/widgets/pull/2147483647 and https://github.com/acme/widgets/pull/2147483648',
    NOW,
    'user',
  );

  assert.deepEqual(
    session.prs.map(pr => pr.label),
    ['widgets#2147483647', 'widgets#12'],
    '012 is no second #12, and the rest no PR at all',
  );
});

test(
  'a batch GitHub refuses as a whole is asked again in halves: the rest answered, the one it will not take let be (2026-10-14)',
  { timeout: 60_000 },
  async () => {
    const dir = tmpDir('peix-gh-');
    const prs = join(dir, 'prs.json');
    const gh = join(dir, 'gh.mjs');
    const calls = join(dir, 'calls');

    writeFileSync(
      prs,
      JSON.stringify({
        'acme/widgets#1': { state: 'OPEN', title: 'One' },
        'acme/widgets#2': { state: 'MERGED', title: 'Two' },
        'acme/widgets#3': { state: 'OPEN', title: 'Three' },
      }),
    );

    // GitHub's answer to a query it cannot run — a parse error points into it — whenever the batch holds acme/refused
    writeFileSync(
      gh,
      `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
const q = process.argv.find(a => a.startsWith('query=')) || '';
appendFileSync(${JSON.stringify(calls)}, (q.match(/ p\\d+: /g) || []).length + '\\n');
if (q.includes('name: "refused"')) { console.log(JSON.stringify({ errors: [{ message: 'Parse error on "4" (INT) at [1, 99]', locations: [{ line: 1, column: 99 }] }] })); console.error('gh: Parse error'); process.exit(1); }
await import(${JSON.stringify(fileURLToPath(new URL('../scripts/fakes/fakegh.mjs', import.meta.url)))});
`,
      { mode: 0o755 },
    );

    const pull = (repo, number) => `https://github.com/acme/${repo}/pull/${number}`;

    const fx = makeFixture(tmpDir('peix-fx-'), [
      {
        cwd: '/Users/test/widgets',
        prompt: `Look at ${pull('widgets', 1)}, ${pull('refused', 4)}, ${pull('widgets', 2)} and ${pull('widgets', 3)}`,
        reply: 'ok',
      },
    ]);

    const srv = await startTestServer({ claudeDir: fx.dir, env: { GH_BIN: gh, FAKEGH_PRS: prs } });

    try {
      const states = async () =>
        Object.fromEntries((await srv.api('api/sessions')).body.sessions[0].prs.map(pr => [pr.label, pr.state]));

      await waitFor(async () => (await states())['widgets#1'] === 'open', {
        timeout: 45_000,
        what: 'the PRs beside the refused one answered',
      });

      assert.deepEqual(await states(), {
        'widgets#3': 'open',
        'widgets#2': 'merged',
        'refused#4': null,
        'widgets#1': 'open',
      });

      const asked = readFileSync(calls, 'utf8').trim().split('\n').map(Number);

      assert.deepEqual(
        asked.slice(0, 5),
        [4, 2, 2, 1, 1],
        'all four, then in halves down to the one it refused — each asked once',
      );

      assert.match(srv.logText(), /GitHub refused the query for https:\/\/github\.com\/acme\/refused\/pull\/4/);
    } finally {
      await srv.stop();
    }
  },
);

test(
  "a merged PR is asked about once, ever: kept in the board's database, it is known at the next boot and not asked again; a closed one is (2026-12-07)",
  { timeout: 90_000 },
  async () => {
    const dir = tmpDir('peix-merged-');
    const prs = join(dir, 'prs.json');
    const gh = join(dir, 'gh.mjs');
    const calls = join(dir, 'calls');

    writeFileSync(
      prs,
      JSON.stringify({
        'acme/widgets#1': { state: 'MERGED', title: 'Merged one', updatedAt: '2026-12-01T10:00:00Z' },
        'acme/widgets#2': { state: 'OPEN', title: 'Open one' },
        'acme/widgets#3': { state: 'CLOSED', title: 'Closed one' },
      }),
    );

    // each PR asked about, by its number, a line a call — under the run the server's env names
    writeFileSync(
      gh,
      `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
const q = process.argv.find(a => a.startsWith('query=')) || '';
const asked = [...q.matchAll(/pullRequest\\(number: (\\d+)\\)/g)].map(m => m[1]);
if (asked.length) appendFileSync(${JSON.stringify(calls)}, process.env.PEIX_RUN + ':' + asked.join(',') + '\\n');
await import(${JSON.stringify(fileURLToPath(new URL('../scripts/fakes/fakegh.mjs', import.meta.url)))});
`,
      { mode: 0o755 },
    );

    const pull = number => `https://github.com/acme/widgets/pull/${number}`;

    const fx = makeFixture(tmpDir('peix-fx-'), [
      { cwd: '/Users/test/widgets', prompt: `Look at ${pull(1)}, ${pull(2)} and ${pull(3)}`, reply: 'ok' },
    ]);

    const state = join(dir, 'srv');

    const asked = run =>
      readFileSync(calls, 'utf8')
        .trim()
        .split('\n')
        .filter(line => line.startsWith(`${run}:`))
        .flatMap(line => line.slice(run.length + 1).split(','))
        .map(Number)
        .sort();

    const seen = async srv =>
      Object.fromEntries(
        (await srv.api('api/sessions')).body.sessions[0].prs.map(pr => [pr.number, [pr.state, pr.title, pr.updated]]),
      );

    let srv = await startTestServer({
      claudeDir: fx.dir,
      dir: state,
      keep: true,
      env: { GH_BIN: gh, FAKEGH_PRS: prs, PEIX_RUN: 'one' },
    });

    try {
      await waitFor(async () => Object.values(await seen(srv)).every(([prState]) => prState), {
        what: 'the three PRs answered',
      });

      assert.deepEqual(asked('one'), [1, 2, 3]);
      await srv.stop();

      srv = await startTestServer({
        claudeDir: fx.dir,
        dir: state,
        env: { GH_BIN: gh, FAKEGH_PRS: prs, PEIX_RUN: 'two' },
      });

      assert.deepEqual(
        (await seen(srv))[1],
        ['merged', 'Merged one', '2026-12-01T10:00:00Z'],
        'the merged one known from the first word, before GitHub is asked anything',
      );

      await waitFor(async () => (await seen(srv))[3]?.[0] === 'closed' && (await seen(srv))[2]?.[0] === 'open', {
        what: 'the open and the closed ones answered again',
      });

      await sleep(2500); // two registry polls more: nothing asks about #1
      assert.deepEqual(asked('two'), [2, 3], 'the merged one not asked again; the closed one is, it can be reopened');
    } finally {
      await srv.stop();
      rmSync(state, { recursive: true, force: true });
    }
  },
);

// …and GitHub's updatedAt comes with the rest (2026-11-01: the card's matrix numbers the PR updated last)
test(
  'gh failing as a whole changes nothing, and the polls pause until an answer comes (2026-10-14)',
  { timeout: 90_000 },
  async () => {
    const dir = tmpDir('peix-ghfail-');
    const prs = join(dir, 'prs.json');
    const fail = join(dir, 'fail');

    const pr = (state, title, updatedAt) =>
      writeFileSync(prs, JSON.stringify({ 'acme/widgets#7': { state, title, updatedAt } }));

    pr('OPEN', 'First title', '2026-10-30T10:00:00Z');
    writeFileSync(fail, 'HTTP 502: Bad Gateway (https://api.github.com/graphql)');

    const fx = makeFixture(join(dir, 'claude'), [
      { cwd: '/Users/test/widgets', prompt: 'Look at https://github.com/acme/widgets/pull/7', reply: 'Looked.' },
    ]);

    const id = fx.chats[0].id;

    // PR_TTL_MS at 1 ms: opening the chat always asks, the way to put a call through a pause
    const srv = await startTestServer({
      claudeDir: fx.dir,
      env: { FAKEGH_PRS: prs, FAKEGH_FAIL: fail, PR_TTL_MS: '1' },
    });

    const failed = () => (srv.logText().match(/\] pr status: gh: HTTP 502/g) || []).length;

    const seen = async () => {
      const chatPr = (await srv.api('api/sessions')).body.sessions.find(session => session.id === id).prs[0];

      return { state: chatPr.state, title: chatPr.title, updated: chatPr.updated };
    };

    const open = () => srv.api(`api/sessions/${id}/messages`);

    try {
      await waitFor(() => failed() === 1, { what: "the boot's ask, failed" });
      await sleep(4000); // three registry polls, each of which would ask again for a PR never answered
      assert.equal(failed(), 1, 'paused: no poll asks again');
      assert.deepEqual(await seen(), { state: null, title: null, updated: null });
      rmSync(fail);
      await sleep(2500);

      assert.deepEqual(
        await seen(),
        { state: null, title: null, updated: null },
        'gh would answer now, and the polls still wait',
      );

      await open();

      assert.deepEqual(
        await waitFor(async () => (await seen()).state && seen(), { what: 'the PR, asked on opening the chat' }),
        { state: 'open', title: 'First title', updated: '2026-10-30T10:00:00Z' },
      );

      pr('MERGED', 'Renamed', '2026-10-31T10:00:00Z');
      writeFileSync(fail, 'HTTP 502: Bad Gateway (https://api.github.com/graphql)');

      const turns = () => JSON.stringify(JSON.parse(readFileSync(join(srv.dir, 'state.json'), 'utf8')).prTurns);
      const before = turns();

      await open();
      await waitFor(() => failed() === 2, { what: 'the second ask, failed' });
      await sleep(500);

      assert.deepEqual(
        await seen(),
        { state: 'open', title: 'First title', updated: '2026-10-30T10:00:00Z' },
        'what the card showed stands',
      );

      assert.equal(turns(), before, 'nor what the state file keeps of it');
      rmSync(fail);
      await open();

      assert.deepEqual(
        await waitFor(async () => (await seen()).state === 'merged' && seen(), { what: 'the PR merged' }),
        { state: 'merged', title: 'Renamed', updated: '2026-10-31T10:00:00Z' },
      );
    } finally {
      await srv.stop();
    }
  },
);

test(
  'an answer with nothing for a PR leaves its turn and its round let go as they were (2026-12-26)',
  { timeout: 60_000 },
  async () => {
    const dir = tmpDir('peix-odd-');
    const prs = join(dir, 'prs.json');
    const gh = join(dir, 'gh.mjs');
    const odd = join(dir, 'odd');
    const pull = number => `https://github.com/acme/widgets/pull/${number}`;
    const ago = hours => new Date(Date.now() - hours * HOUR).toISOString().replace(/\.\d+/, '');
    const [me, mara] = ['me', 'mara'].map(login => ({ login, __typename: 'User' }));

    writeFileSync(
      prs,
      JSON.stringify({
        'acme/widgets#1': {
          state: 'OPEN',
          title: 'Let go',
          createdAt: ago(9),
          author: me,
          reviews: { nodes: [{ author: mara, state: 'CHANGES_REQUESTED', submittedAt: ago(1) }] },
        },
        'acme/widgets#2': {
          state: 'OPEN',
          title: 'Pushed since',
          createdAt: ago(9),
          author: mara,
          headRefOid: 'B',
          viewerLatestReview: { submittedAt: ago(5), state: 'COMMENTED', commit: { oid: 'A' } },
          reviews: { nodes: [{ author: me, state: 'COMMENTED', submittedAt: ago(5) }] },
          pushes: { nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: ago(1), actor: mara }] },
        },
      }),
    );

    // while `odd` is there GitHub answers, with nothing for either PR and the error it names: its type
    writeFileSync(
      gh,
      `#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
const asked = [...(process.argv.find(arg => arg.startsWith('query=')) || '').matchAll(/ (p\\d+): /g)].map(match => match[1]);
if (existsSync(${JSON.stringify(odd)})) {
  const type = readFileSync(${JSON.stringify(odd)}, 'utf8');
  console.log(JSON.stringify({ data: { viewer: { login: 'me' }, ...Object.fromEntries(asked.map(name => [name, { pullRequest: null }])) }, errors: asked.map(name => ({ type, path: [name, 'pullRequest'], message: 'Resource protected by organization SAML enforcement.' })) }));
  process.exit(1);
}
await import(${JSON.stringify(fileURLToPath(new URL('../scripts/fakes/fakegh.mjs', import.meta.url)))});
`,
      { mode: 0o755 },
    );

    const fx = makeFixture(join(dir, 'claude'), [
      { cwd: '/Users/test/widgets', prompt: `Look at ${pull(1)} and ${pull(2)}`, reply: 'ok' },
    ]);

    const srv = await startTestServer({ claudeDir: fx.dir, env: { GH_BIN: gh, FAKEGH_PRS: prs, PR_TTL_MS: '1' } });
    const [{ id }] = fx.chats;

    const seen = async () =>
      (await srv.api('api/sessions')).body.sessions[0].prs
        .map(pr => [pr.number, pr.title, pr.step?.k, !!pr.turn?.you, !!pr.turn?.waived])
        .sort(([one], [two]) => one - two);

    const open = () => srv.api(`api/sessions/${id}/messages`); // it asks

    try {
      await waitFor(async () => (await seen()).every(([, title]) => title), { what: 'both answered' });
      await srv.post(`api/sessions/${id}/waive`, { url: pull(1) });
      const before = await seen();

      assert.deepEqual(before, [
        [1, 'Let go', 'wait', false, true],
        [2, 'Pushed since', 'review', true, false],
      ]);

      writeFileSync(odd, 'FORBIDDEN');
      await open();

      await waitFor(() => /gave nothing for .* and 1 more: Resource protected/.test(srv.logText()), {
        what: 'it said',
      });

      assert.deepEqual(await seen(), before);

      // asked again at the next look, not in an hour
      const moved = JSON.parse(readFileSync(prs, 'utf8'));

      moved['acme/widgets#2'].title = 'Renamed';
      writeFileSync(prs, JSON.stringify(moved));
      rmSync(odd);
      await open();
      await waitFor(async () => (await seen())[1][1] === 'Renamed', { what: 'the answer after it' });

      // GitHub says there is none: an hour's rest, and what it was stays with it
      const last = await seen();

      writeFileSync(odd, 'NOT_FOUND');
      await open();
      await sleep(1500);
      assert.deepEqual(await seen(), last);
    } finally {
      await srv.stop();
    }
  },
);

test('one PR GitHub always gives up on holds back no other (2026-12-26)', { timeout: 60_000 }, async () => {
  const dir = tmpDir('peix-heavy-');
  const prs = join(dir, 'prs.json');
  const numbers = Array.from({ length: 28 }, (_, index) => index + 1);
  const pull = number => `https://github.com/acme/widgets/pull/${number}`;
  const few = [31, 32, 33];

  writeFileSync(
    prs,
    JSON.stringify(
      Object.fromEntries(
        [...numbers, ...few].map(number => [`acme/widgets#${number}`, { state: 'OPEN', title: `PR ${number}` }]),
      ),
    ),
  );

  const at = new Date();

  const fx = makeFixture(join(dir, 'claude'), [
    { cwd: '/Users/test/widgets', prompt: `Look at ${numbers.map(pull).join(' ')}`, reply: 'Looked.', at },
  ]);

  // three of a chat's own, the bad one in the first half: nothing else to say whose trouble it is
  const own = makeFixture(join(dir, 'few'), [
    { cwd: '/Users/test/widgets', prompt: `Look at ${few.map(pull).join(' ')}`, reply: 'Looked.', at },
  ]);

  const check = async (claudeDir, all, bad) => {
    const srv = await startTestServer({
      claudeDir,
      env: { FAKEGH_PRS: prs, FAKEGH_HEAVY: bad.map(number => `acme/widgets#${number}`).join(',') },
    });

    try {
      const known = async () =>
        (await srv.api('api/sessions')).body.sessions[0].prs.filter(pr => pr.state).map(pr => pr.number);

      const good = all.filter(number => !bad.includes(number));

      await waitFor(async () => (await known()).length === good.length, { what: 'every other PR', timeout: 15_000 });
      await waitFor(() => /GitHub gives up on/.test(srv.logText()), { what: 'the one it gives up on said' });

      assert.deepEqual(
        (await known()).sort((one, two) => one - two),
        good,
      );

      assert.doesNotMatch(srv.logText(), /pr status: gh: HTTP 502/, 'nothing paused');
    } finally {
      await srv.stop();
    }
  };

  await check(fx.dir, numbers, [24]); // 28 first, by when it was named
  await check(own.dir, few, [33]);
});

// A PR's step, and what blocks its merge (2026-12-14): the look asks GitHub for the merge state, the queue and its own
// stack with the rest; who wrote last in each open thread is a second look, for a PR of yours with threads open
test(
  'a look brings the step, the review, the merge state and the stack; the threads that wait on you come with a second one',
  { timeout: 60_000 },
  async () => {
    const dir = tmpDir('peix-step-');
    const prs = join(dir, 'prs.json');
    const gh = join(dir, 'gh.mjs');
    const calls = join(dir, 'calls');
    const me = { login: 'me', __typename: 'User' };
    const mara = { login: 'mara', __typename: 'User' };
    const at = hour => new Date(Date.UTC(2026, 11, 14, hour)).toISOString().replace('.000', '');

    const mine = fields => ({
      state: 'OPEN',
      author: me,
      createdAt: at(8),
      updatedAt: at(12),
      headRefOid: 'A',
      baseRefName: 'main',
      ...fields,
    });

    writeFileSync(
      prs,
      JSON.stringify({
        'acme/widgets#1': mine({
          title: 'Changes asked',
          reviewDecision: 'CHANGES_REQUESTED',
          mergeable: 'MERGEABLE',
          mergeStateStatus: 'BLOCKED',
          stack: { number: 9, size: 2 },
          stackEntry: { position: 1 },
          reviews: { nodes: [{ author: mara, state: 'CHANGES_REQUESTED', submittedAt: at(11) }] },
          threads: [
            { first: 'mara' },
            { first: 'mara', last: 'me' },
            { first: 'mara', resolved: true },
            { first: 'mara', outdated: true },
          ],
        }),
        'acme/widgets#2': mine({
          title: 'Ready',
          reviewDecision: 'APPROVED',
          mergeable: 'MERGEABLE',
          mergeStateStatus: 'CLEAN',
          reviews: { nodes: [{ author: mara, state: 'APPROVED', submittedAt: at(11) }] },
          commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
        }),
        'acme/widgets#3': mine({ title: 'Conflicts', mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' }),
        'acme/widgets#4': mine({
          title: 'Queued',
          reviewDecision: 'APPROVED',
          mergeStateStatus: 'CLEAN',
          isInMergeQueue: true,
        }),
      }),
    );

    // which looks were made: a line a call, `full` for the one that asks the title, `threads` for the narrow one
    writeFileSync(
      gh,
      `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
const q = process.argv.find(a => a.startsWith('query=')) || '';
const asked = [...q.matchAll(/pullRequest\\(number: (\\d+)\\)/g)].map(m => m[1]);
if (asked.length) appendFileSync(${JSON.stringify(calls)}, (/ title /.test(q) ? 'full' : 'threads') + ':' + asked.join(',') + '\\n');
await import(${JSON.stringify(fileURLToPath(new URL('../scripts/fakes/fakegh.mjs', import.meta.url)))});
`,
      { mode: 0o755 },
    );

    const pull = number => `https://github.com/acme/widgets/pull/${number}`;

    const fx = makeFixture(tmpDir('peix-fx-'), [
      { cwd: '/Users/test/widgets', prompt: `Look at ${[1, 2, 3, 4].map(pull).join(', ')}`, reply: 'ok' },
    ]);

    const srv = await startTestServer({ claudeDir: fx.dir, env: { GH_BIN: gh, FAKEGH_PRS: prs, FAKEGH_VIEWER: 'me' } });

    try {
      const seen = async () =>
        Object.fromEntries((await srv.api('api/sessions')).body.sessions[0].prs.map(pr => [pr.number, pr]));

      await waitFor(async () => (await seen())[1]?.review?.wait === 1, { what: 'the threads’ second look' });
      const got = await seen();

      assert.deepEqual(got[1].step, { k: 'reply', why: 'changes asked by mara · 1 thread waits on you', yours: true });

      assert.deepEqual(
        got[1].review,
        {
          decision: 'changes',
          by: ['mara'],
          open: 3,
          resolved: 1,
          outdated: 1,
          wait: 1,
          answered: 1,
          asked: 0,
          askedOf: [],
        },
        'where its review stands, and whose threads wait',
      );

      assert.deepEqual(got[1].merge, { s: 'blocked', conflict: false, behind: false, queued: false, auto: false });
      assert.deepEqual(got[1].stack, { n: 9, size: 2, at: 1 }, 'GitHub’s own stack');
      assert.deepEqual(got[2].step, { k: 'merge', why: 'approved by mara · checks passed', yours: true });
      assert.equal(got[2].turn.you, false, 'an approval is no move');
      assert.deepEqual([got[2].review.wait, got[2].stack], [0, null], 'no thread open: none waits, and no second look');
      assert.deepEqual(got[3].step, { k: 'fix', why: 'conflicts with main', yours: true });
      assert.deepEqual(got[4].step, { k: 'wait', why: 'in the merge queue', yours: true });

      const looks = readFileSync(calls, 'utf8').trim().split('\n');

      assert.deepEqual(
        looks.filter(line => line.startsWith('threads:')),
        ['threads:1'],
        'one narrow look, for the one PR with threads open',
      );

      // a round let go is no reply; the conflict next door is still a fix
      assert.equal((await srv.post(`api/sessions/${fx.chats[0].id}/waive`, { url: pull(1) })).status, 200);

      assert.deepEqual(
        (await seen())[1].step,
        { k: 'wait', why: 'waiting on mara', yours: true },
        'let go: its step waits',
      );

      assert.equal((await srv.post(`api/sessions/${fx.chats[0].id}/waive`, { url: pull(1), undo: true })).status, 200);
      assert.equal((await seen())[1].step.k, 'reply', 'taken back: a reply again');
    } finally {
      await srv.stop();
    }
  },
);

test(
  'a GitHub that has not got the merge state or the stack is asked without them, and the steps go by the review and the checks',
  { timeout: 60_000 },
  async () => {
    const dir = tmpDir('peix-old-');
    const prs = join(dir, 'prs.json');
    const me = { login: 'me', __typename: 'User' };

    writeFileSync(
      prs,
      JSON.stringify({
        'acme/widgets#1': {
          state: 'OPEN',
          title: 'Ready',
          author: me,
          createdAt: '2026-12-14T08:00:00Z',
          reviewDecision: 'APPROVED',
          reviews: {
            nodes: [
              { author: { login: 'mara', __typename: 'User' }, state: 'APPROVED', submittedAt: '2026-12-14T09:00:00Z' },
            ],
          },
        },
        'acme/widgets#2': {
          state: 'OPEN',
          title: 'In review',
          author: me,
          createdAt: '2026-12-14T08:00:00Z',
          reviewDecision: 'REVIEW_REQUIRED',
        },
      }),
    );

    const pull = number => `https://github.com/acme/widgets/pull/${number}`;

    const fx = makeFixture(tmpDir('peix-fx-'), [
      { cwd: '/Users/test/widgets', prompt: `Look at ${pull(1)} and ${pull(2)}`, reply: 'ok' },
    ]);

    const srv = await startTestServer({
      claudeDir: fx.dir,
      env: {
        GH_BIN: fileURLToPath(new URL('../scripts/fakes/fakegh.mjs', import.meta.url)),
        FAKEGH_PRS: prs,
        FAKEGH_VIEWER: 'me',
        FAKEGH_NO_FIELDS: 'stack,stackEntry',
      },
    });

    try {
      const seen = async () =>
        Object.fromEntries((await srv.api('api/sessions')).body.sessions[0].prs.map(pr => [pr.number, pr]));

      await waitFor(async () => (await seen())[1]?.step && (await seen())[2]?.step, {
        timeout: 30_000,
        what: 'both PRs answered, without what this GitHub has not got',
      });

      const got = await seen();

      assert.deepEqual(
        [got[1].state, got[1].title, got[1].step.k],
        ['open', 'Ready', 'merge'],
        'approved: ready, by the review alone',
      );

      assert.deepEqual([got[2].step.k, got[2].merge.s], ['wait', null]);
      assert.match(srv.logText(), /asking without the merge state and the stack/, 'said once, in the log');
    } finally {
      await srv.stop();
    }
  },
);

test('the fake gh waits for a file being written, and says no PR of one that is not there (2026-12-25)', async () => {
  const prs = join(tmpDir('peix-fakegh-'), 'prs.json');
  const fake = fileURLToPath(new URL('../scripts/fakes/fakegh.mjs', import.meta.url));

  const diff = () =>
    promisify(execFile)(process.execPath, [fake, 'pr', 'diff', url(7)], { env: { ...process.env, FAKEGH_PRS: prs } });

  await assert.rejects(diff(), /no|not/i);
  writeFileSync(prs, '{ "acme/r#7": { "di'); // as far as the write has come
  const answer = diff();

  await sleep(400);
  writeFileSync(prs, JSON.stringify({ 'acme/r#7': { diff: 'its patch' } }));
  assert.equal((await answer).stdout, 'its patch');
});

/** What the pages are told of GitHub not being read, off a snapshot of the stream. */
async function blindOf(srv) {
  const reader = (await fetch(`${srv.url}events?key=${srv.key}`)).body.getReader();
  const dec = new TextDecoder();
  let said = '';

  while (!said.includes('\n\n')) said += dec.decode((await reader.read()).value, { stream: true });
  await reader.cancel();
  return JSON.parse(/^event: snapshot\ndata: (.*)$/m.exec(said)[1]).github;
}

test('GitHub not read is told to the pages, with why and since when', { timeout: 60_000 }, async () => {
  const dir = tmpDir('peix-blind-');
  const prs = join(dir, 'prs.json');
  const fail = join(dir, 'fail');

  writeFileSync(prs, JSON.stringify({ 'acme/widgets#7': { state: 'OPEN', title: 'First' } }));
  writeFileSync(fail, 'HTTP 502: Bad Gateway (https://api.github.com/graphql)');

  const fx = makeFixture(join(dir, 'claude'), [
    { cwd: '/Users/test/widgets', prompt: 'Look at https://github.com/acme/widgets/pull/7', reply: 'Looked.' },
  ]);

  const srv = await startTestServer({ claudeDir: fx.dir, env: { FAKEGH_PRS: prs, FAKEGH_FAIL: fail, PR_TTL_MS: '1' } });
  const failed = () => (srv.logText().match(/\] pr status: /g) || []).length;
  const open = () => srv.api(`api/sessions/${fx.chats[0].id}/messages`); // asks through a pause
  const blind = () => blindOf(srv);

  try {
    await waitFor(() => failed() === 1, { what: "the boot's ask, failed" });
    assert.equal(await blind(), null, 'one failure is no news');
    await open();
    await waitFor(() => failed() === 2, { what: 'a second' });
    assert.deepEqual({ ...(await blind()), why: '' }, { kind: '', why: '', since: 0 });

    rmSync(fail);
    assert.equal((await srv.post('api/prs/again', {})).status, 200);
    await waitFor(async () => !(await blind()), { what: 'GitHub read, at a press' });

    // the login gone, which no wait mends: said at once, and since when what is shown stands
    writeFileSync(fail, 'HTTP 401: Bad credentials (https://api.github.com/graphql)');
    await open();
    const lost = await waitFor(blind, { what: 'the login gone' });

    assert.equal(lost.kind, 'login');
    assert.ok(Date.now() - lost.since < 30_000, `read moments ago: ${lost.since}`);
  } finally {
    await srv.stop();
  }
});

test('with no gh at all, that is what is told', async () => {
  const had = binCache.get('gh');

  binCache.set('gh', { path: null, at: Date.now() });

  try {
    github.queuePr('https://github.com/acme/widgets/pull/7001');
    await waitFor(() => github.prBlind, { what: 'the word of it' });
    assert.equal(github.prBlind.kind, 'gh');
  } finally {
    if (had) binCache.set('gh', had);
    else binCache.delete('gh');
  }
});
