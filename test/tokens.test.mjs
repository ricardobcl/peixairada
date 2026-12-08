// A chat's tokens (2026-11-29; in the board's database 2026-12-01): GET /api/tokens?since= — each chat's input, cache
// writes, cache reads and output since a time, exact sums of its replies' usage: a reply written as several lines
// counted once, its helper agents' replies into it, an API error's synthetic line and a reply from before `since` not
// at all; what is appended later, once the folder's watch tells of it; and across a restart, the counts kept and what
// was written while the server was down read at its boot. Per chat and project (2026-12-01): each chat's folder,
// project folder and title kept beside its counts — still there once its transcript is gone —, and GET
// /api/tokens/days, each chat's counts a day in the asker's zone. Beside them, for each chat on the board, its counts in
// all (2026-12-08), whatever `since` is. GET /api/usage/history answers from the database too.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const CHAT = '5f0c2a8e-1b2d-4c3e-9f4a-0a1b2c3d4e5f';
const now = Date.now();
const ago = minutes => new Date(now - minutes * 60_000).toISOString();

const reply = (minutes, id, usage, extra = {}) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: ago(minutes),
    cwd: '/tmp/a',
    sessionId: CHAT,
    message: { id, role: 'assistant', model: 'claude-opus-5', content: [{ type: 'text', text: 'ok' }], usage },
    ...extra,
  });

const usage = (input, write, read, output) => ({
  input_tokens: input,
  cache_creation_input_tokens: write,
  cache_read_input_tokens: read,
  output_tokens: output,
});

test('four exact counts a chat, its agents into it, from a time on; what is appended comes in', async () => {
  const claudeDir = tmpDir('peix-tokens-');
  const slug = join(claudeDir, 'projects', '-tmp-a');
  const main = join(slug, `${CHAT}.jsonl`);

  mkdirSync(join(slug, CHAT, 'subagents'), { recursive: true });

  writeFileSync(
    main,
    [
      JSON.stringify({ type: 'user', timestamp: ago(130), message: { role: 'user', content: 'go' } }),
      reply(125, 'm-early', usage(5, 50, 500, 5)), // before `since`
      reply(60, 'm1', usage(2, 100, 1000, 40)),
      reply(60, 'm1', usage(2, 100, 1000, 40)), // the same reply's next content block: once
      reply(59, 'm-err', usage(0, 0, 0, 0), {
        isApiErrorMessage: true,
        message: { id: 'm-err', model: '<synthetic>', usage: usage(9, 9, 9, 9) },
      }),
      reply(58, 'm2', usage(1, 20, 2000, 60)),
      '',
    ].join('\n'),
  );

  const agentFile = join(slug, CHAT, 'subagents', 'agent-a1.jsonl');

  writeFileSync(agentFile, `${reply(57, 'm-agent', usage(3, 30, 300, 7))}\n`);

  const dir = tmpDir('peix-tokens-state-');
  let srv = await startTestServer({ claudeDir, dir, keep: true });

  try {
    // every kind on (2026-12-01: each is off until asked for — tracking.test.mjs); kept in the state file across restarts
    await srv.api('api/tracking', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ usage: true, tokens: true, names: true, projects: true, model: true }),
    });

    const since = now - 120 * 60_000;
    const ask = async () => (await srv.api(`api/tokens?since=${since}`)).body;

    const first = await waitFor(
      async () => {
        const body = await ask();

        return body.ready && body;
      },
      { what: 'the first read' },
    );

    assert.equal(first.since, new Date(since).toISOString());
    assert.deepEqual(first.chats, { [CHAT]: [2 + 1 + 3, 100 + 20 + 30, 1000 + 2000 + 300, 40 + 60 + 7] });

    // in all, for its card: the reply from before `since` too
    assert.deepEqual(first.total, { [CHAT]: [11, 200, 3800, 112] });

    // a reply appended: the watch and the poll bring it in
    appendFileSync(main, `${reply(1, 'm3', usage(4, 40, 4000, 400))}\n`);

    const later = await waitFor(
      async () => {
        const body = await ask();

        return body.chats[CHAT]?.[3] === 107 + 400 && body;
      },
      { what: 'the appended reply' },
    );

    assert.deepEqual(later.chats[CHAT], [10, 190, 7300, 507]);
    assert.deepEqual(later.total[CHAT], [15, 240, 7800, 512]);

    // nothing since: not in the span's counts, its total still there
    const none = (await srv.api(`api/tokens?since=${Date.now()}`)).body;

    assert.deepEqual([none.chats, none.total], [{}, { [CHAT]: [15, 240, 7800, 512] }]);

    // no `since`: the last seven days
    assert.deepEqual((await srv.api('api/tokens')).body.chats[CHAT], [15, 240, 7800, 512], 'the early reply too');

    // the chat as the board shows it, kept beside its counts: its folder, its project folder, its title
    const about = (await srv.api('api/tokens')).body.about[CHAT];

    assert.equal(about.cwd, '/tmp/a');
    assert.equal(about.dir, '/tmp/a');
    // no title but its prompt, *go*: no name kept — the board shows the prompt, the database never keeps it (2026-12-01)
    assert.equal(about.title, null, `a prompt is not a name: ${JSON.stringify(about)}`);

    // a day each, in the asker's zone: the same replies, split where that zone's midnight falls
    /** @type {[number, number[]][]} */
    const replies = [
      [125, [5, 50, 500, 5]],
      [60, [2, 100, 1000, 40]],
      [58, [1, 20, 2000, 60]],
      [57, [3, 30, 300, 7]],
      [1, [4, 40, 4000, 400]],
    ];

    for (const tz of [0, 600, -480]) {
      const expected = {};

      for (const [minutes, counts] of replies) {
        const day = new Date(now - minutes * 60_000 + tz * 60_000).toISOString().slice(0, 10);

        expected[day] = (expected[day] || [0, 0, 0, 0]).map((sum, index) => sum + counts[index]);
      }

      const days = (await srv.api(`api/tokens/days?since=${now - 200 * 60_000}&tz=${tz}`)).body;

      assert.equal(days.tz, tz);

      assert.deepEqual(
        Object.fromEntries(days.days.map(row => [row.day, row.counts])),
        expected,
        `in UTC${tz >= 0 ? '+' : ''}${tz / 60}`,
      );

      assert.ok(days.days.every(row => row.chat === CHAT) && days.about[CHAT].dir === '/tmp/a');
    }

    // the past windows of a key: none kept yet under USAGE=off, and a key is wanted
    assert.deepEqual((await srv.api('api/usage/history?key=five_hour')).body, { windows: [] });
    assert.equal((await srv.api('api/usage/history')).status, 400);

    // a restart: the counts kept — the agent's transcript gone meanwhile, its replies only in the database — and a
    // reply written while the server was down read at its boot
    await srv.stop();
    unlinkSync(agentFile);
    appendFileSync(main, `${reply(0.5, 'm4', usage(1, 1, 1, 1000))}\n`);
    srv = await startTestServer({ claudeDir, dir, keep: true });

    const after = await waitFor(
      async () => {
        const body = await ask();

        return body.ready && body;
      },
      { what: 'the boot read' },
    );

    assert.deepEqual(
      after.chats[CHAT],
      [11, 191, 7301, 1507],
      'the agent’s 3 · 30 · 300 · 7 still in, from the database',
    );

    // the chat gone from the disk and so from the board: its counts and its project still there
    await srv.stop();
    unlinkSync(main);
    srv = await startTestServer({ claudeDir, dir, keep: true });

    const gone = await waitFor(
      async () => {
        const body = await ask();

        return body.ready && body;
      },
      { what: 'the boot read' },
    );

    assert.deepEqual(gone.chats[CHAT], [11, 191, 7301, 1507]);
    assert.equal(gone.about[CHAT].dir, '/tmp/a', 'its project, as the board last showed it');
    assert.deepEqual(gone.total, {}, 'no card, no total');
  } finally {
    await srv.stop();
  }
});

test('a workflow’s agents are their chat’s: from a board that never read them, as they write, once each', async () => {
  const claudeDir = tmpDir('peix-tokens-');
  const slug = join(claudeDir, 'projects', '-tmp-a');
  const run = join(slug, CHAT, 'subagents', 'workflows', 'wf_1');
  const agent = join(run, 'agent-w1.jsonl');
  const dir = tmpDir('peix-tokens-state-');

  mkdirSync(run, { recursive: true });
  writeFileSync(join(slug, `${CHAT}.jsonl`), `${reply(60, 'm1', usage(1, 0, 0, 10))}\n`);
  writeFileSync(join(slug, CHAT, 'subagents', 'agent-a1.jsonl'), `${reply(59, 'm-agent', usage(1, 0, 0, 100))}\n`);
  writeFileSync(join(run, 'journal.jsonl'), `${JSON.stringify({ type: 'result', agentId: 'w1', result: 'done' })}\n`);

  let srv = await startTestServer({ claudeDir, dir, keep: true });

  const counts = async (output, what) => {
    const asked = async () => {
      const { ready, chats } = (await srv.api('api/tokens')).body;

      return ready && chats[CHAT]?.[3] === output && chats[CHAT];
    };

    return waitFor(asked, { what });
  };

  try {
    await srv.api('api/tracking', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tokens: true }),
    });

    await counts(110, 'the chat and its plain agent');

    // the chat and its agent read already, the workflow's file not: as a database from before finds it
    await srv.stop();
    writeFileSync(agent, `${reply(58, 'm-flow', usage(1, 0, 0, 1000))}\n`);
    srv = await startTestServer({ claudeDir, dir, keep: true });
    assert.deepEqual(await counts(1110, 'the workflow’s agent, read at the boot'), [3, 0, 0, 1110]);

    appendFileSync(agent, `${reply(1, 'm-flow-2', usage(1, 0, 0, 5000))}\n`);
    assert.deepEqual(await counts(6110, 'what it wrote since'), [4, 0, 0, 6110]);

    await srv.stop();
    srv = await startTestServer({ claudeDir, dir, keep: true });
    assert.deepEqual(await counts(6110, 'the same after a restart'), [4, 0, 0, 6110]);
  } finally {
    await srv.stop();
  }
});
