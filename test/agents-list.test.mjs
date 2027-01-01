// Every agent of a chat, for its Sub-agents tab: the team apart, the rest by rounds, one another started under it, each
// with the PR it opened and the files it wrote; past the 40 the summary carries; a workflow's by run and phase; a long
// transcript read a slice at a time, whoever asks meanwhile; through a throwaway server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { agentFiles, makeFixture, runFiles, teamFiles } from '../scripts/fixture.mjs';

const MIN = 60_000;

const setup = agents => {
  const claude = spawn('sleep', ['120'], { stdio: 'ignore' });
  const dir = tmpDir('peix-fx-');

  const fx = makeFixture(dir, [
    {
      cwd: '/tmp/acme/infra',
      title: 'Split the upload service',
      prompt: 'split it',
      reply: 'Sending agents out.',
      at: new Date(Date.now() - 30 * MIN),
      live: { pid: claude.pid, startedAt: Date.now() - 600 * MIN },
    },
  ]);

  const chat = fx.chats[0];

  agentFiles({ dir, lead: chat, agents, at: new Date() });
  return { claude, dir: fx.dir, chat };
};

/** The list once every agent's transcript is read. */
const listOf = (srv, id, query = '', timeout = 15_000) =>
  waitFor(
    async () => {
      const { body } = await srv.api(`api/sessions/${id}/agents${query}`);

      return body.agents?.length && body.reading === 0 && body;
    },
    { what: 'the list, read', timeout },
  );

test(
  'rounds newest first, a nested agent under the one that started it, what each made',
  { timeout: 30_000 },
  async () => {
    const { claude, dir, chat } = setup([
      { id: 'old', asked: 'An early look', ago: 60 * MIN, quiet: 55 * MIN, said: 'Looked.' },
      {
        id: 'maker',
        asked: 'Write the queue',
        ago: 20 * MIN,
        quiet: 5 * MIN,
        calls: [
          { name: 'Write', input: { file_path: '/tmp/acme/infra/queue.ts' }, res: { type: 'create' } },
          { name: 'Edit', input: { file_path: '/tmp/acme/infra/index.ts' }, res: { filePath: 'index.ts' } },
          { name: 'Write', input: { file_path: '/tmp/acme/infra/queue.ts' }, res: { type: 'update' } },
          {
            name: 'Bash',
            input: { command: 'git push && gh pr create --fill' },
            result: 'https://github.com/acme/infra/pull/12',
          },
          { name: 'Bash', input: { command: 'gh pr view' }, result: 'https://github.com/acme/infra/pull/9' },
        ],
        report: '## Written\n\nThe queue is in #12.',
      },
      { id: 'helper', asked: 'Check a name', ago: 15 * MIN, quiet: 14 * MIN, parent: 'maker', said: 'It is free.' },
      { id: 'beside', asked: 'Test the queue', ago: 18 * MIN, steps: ['Run the tests'] },
    ]);

    const srv = await startTestServer({ claudeDir: dir });

    try {
      const { agents, rounds } = await listOf(srv, chat.id);
      const by = id => agents.find(agent => agent.id === id);

      assert.deepEqual(rounds, [['maker', 'beside'], ['old']]);
      assert.equal(by('helper').parent, 'maker');
      assert.deepEqual([by('maker').prs, by('maker').files], [['https://github.com/acme/infra/pull/12'], 2]);
      assert.equal(by('maker').report, undefined, 'its report only when asked for');
      assert.equal(by('beside').st, 'run');

      const whole = (await listOf(srv, chat.id, '?reports')).agents;

      assert.equal(whole.find(agent => agent.id === 'maker').report, '## Written\n\nThe queue is in #12.');
      assert.equal(whole.find(agent => agent.id === 'old').report, 'Looked.', 'no report handed back: its last word');

      const one = (await srv.api(`api/sessions/${chat.id}/agents/maker`)).body;

      assert.deepEqual(one.files, [
        { path: '/tmp/acme/infra/queue.ts', made: true },
        { path: '/tmp/acme/infra/index.ts', made: false },
      ]);

      assert.deepEqual(one.prs, ['https://github.com/acme/infra/pull/12']);
      assert.equal((await srv.api('api/sessions/nobody/agents')).status, 404);
    } finally {
      await srv.stop();
      claude.kill();
    }
  },
);

test('a long transcript is read a slice at a time, and comes to the same', { timeout: 30_000 }, async () => {
  const words = 'instalação ✓ 🐟 '.repeat(600); // no line, and no letter, ends where a slice does

  const { claude, dir, chat } = setup([
    {
      id: 'long',
      asked: 'Read it all',
      ago: 20 * MIN,
      quiet: 5 * MIN,
      calls: Array.from({ length: 300 }, (_, index) => ({
        name: 'Read',
        input: { file_path: `/tmp/acme/infra/${index}.md` },
        result: words,
      })),
      said: `Read. ${words}`.trim(),
    },
  ]);

  const srv = await startTestServer({ claudeDir: dir, env: { AGENT_DIGEST_MS: '1' } });
  const path = `api/sessions/${chat.id}/agents`;

  try {
    const first = (await srv.api(path)).body;

    assert.deepEqual([first.reading, first.agents[0].tools], [1, undefined], 'answered before it is all read');

    // the list and two looks at the agent itself, at once
    const [list, ...looks] = await Promise.all([
      listOf(srv, chat.id, '?reports'),
      ...[0, 0].map(async after => (await srv.api(`${path}/long?after=${after}`)).body),
    ]);

    assert.equal(list.agents[0].tools, 300);
    assert.equal(list.agents[0].report, `Read. ${words}`.trim());

    for (const look of looks) {
      assert.deepEqual([look.tools, look.upto, look.entries.length], [300, 602, 602]);
      assert.equal(look.entries.at(-1).text, `Read. ${words}`.trim());
    }
  } finally {
    await srv.stop();
    claude.kill();
  }
});

test('the rest is answered while a long transcript is read', { timeout: 60_000 }, async () => {
  const { claude, dir, chat } = setup([
    {
      id: 'long',
      asked: 'Read it all',
      ago: 20 * MIN,
      quiet: 5 * MIN,
      calls: Array.from({ length: 1500 }, (_, index) => ({
        name: 'Read',
        input: { file_path: `/tmp/acme/infra/${index}.md` },
        result: 'words of it '.repeat(2000),
      })),
      said: 'Read.',
    },
  ]);

  const srv = await startTestServer({ claudeDir: dir });

  try {
    let read = null;
    let answers = 0;

    srv.api(`api/sessions/${chat.id}/agents/long?after=0`).then(answer => (read = answer));
    for (; !read; answers++) await srv.api('api/alive');
    assert.equal(read.body.tools, 1500);
    assert.ok(answers >= 5, `${answers} answers meanwhile`);
  } finally {
    await srv.stop();
    claude.kill();
  }
});

test('all of them, past the 40 a summary carries', { timeout: 30_000 }, async () => {
  const { claude, dir, chat } = setup(
    Array.from({ length: 45 }, (_, index) => ({
      id: `a${index}`,
      asked: `Job ${index}`,
      ago: (100 - index * 2) * MIN,
      quiet: (99 - index * 2) * MIN,
      said: 'Done.',
    })),
  );

  const srv = await startTestServer({ claudeDir: dir });

  try {
    const { agents, rounds } = await listOf(srv, chat.id);

    assert.equal(agents.length, 45);
    assert.equal(rounds.length, 45);
    assert.deepEqual(rounds[0], ['a44']);
  } finally {
    await srv.stop();
    claude.kill();
  }
});

test('of a run of hundreds all are read, a few an answer', { timeout: 60_000 }, async () => {
  const { claude, dir, chat } = setup(
    Array.from({ length: 450 }, (_, index) => ({
      id: `a${index}`,
      asked: `Job ${index}`,
      ago: (1000 - index) * MIN,
      quiet: (999 - index) * MIN,
      steps: ['Look'],
      said: 'Done.',
    })),
  );

  const srv = await startTestServer({ claudeDir: dir, env: { AGENT_DIGEST_MS: '10' } });

  try {
    // 10 ms of reading an answer: a busy Mac needs many of them
    const { agents } = await listOf(srv, chat.id, '', 45_000);

    assert.deepEqual([agents.length, agents.filter(agent => agent.tools !== 1)], [450, []]);
  } finally {
    await srv.stop();
    claude.kill();
  }
});

test('a team is of no round; what a teammate told the chat', { timeout: 30_000 }, async () => {
  const { claude, dir, chat } = setup([]);

  teamFiles({
    dir,
    lead: chat,
    also: ['scribe'],
    mates: [
      { name: 'sync', summary: 'Drain the queue', told: ['Draining works.', 'Merged it.'], said: 'Waiting.' },
      { name: 'tests', summary: 'Cover it', work: 'Run them' },
    ],
  });

  const srv = await startTestServer({ claudeDir: dir });

  try {
    const { agents, rounds } = await listOf(srv, chat.id, '?reports');
    const by = name => agents.find(agent => agent.name === name);

    assert.deepEqual(rounds, []);

    assert.deepEqual(
      ['scribe', 'sync', 'tests'].map(name => [by(name).st, by(name).team]),
      [
        ['joined', true],
        ['idle', true],
        ['run', true],
      ],
    );

    assert.deepEqual(
      by('sync').told.map(({ text }) => text),
      ['Draining works.', 'Merged it.'],
    );
  } finally {
    await srv.stop();
    claude.kill();
  }
});

test(
  'a workflow’s agents: by run and phase, their ends the journal’s, the chat clauding while one is out',
  { timeout: 30_000 },
  async () => {
    const { claude, dir, chat } = setup([
      { id: 'plain', asked: 'A look', ago: 50 * MIN, quiet: 49 * MIN, said: 'Ok.' },
    ]);

    const over = {
      dir,
      lead: chat,
      id: 'wf_over-1',
      name: 'review-changes',
      said: 'Review then verify',
      phases: ['Review', 'Verify'],
    };

    runFiles({
      ...over,
      status: 'completed',
      agents: [
        {
          id: 'bugs',
          asked: 'review:bugs',
          phase: 'Review',
          ago: 20 * MIN,
          prompt: 'Look for bugs.\nAll of them.',
          said: 'None.',
        },
        { id: 'perf', asked: 'review:perf', phase: 'Review', ago: 20 * MIN, why: 'API Error: 400 made up' },
        { id: 'sure', asked: 'verify', phase: 'Verify', ago: 10 * MIN, said: 'Sure.' },
      ],
    });

    const out = {
      ...over,
      id: 'wf_out-2',
      name: 'port-files',
      agents: [
        { id: 'one', asked: 'port:one', phase: 'Review', ago: 3 * MIN, said: 'Ported.' },
        { id: 'two', asked: 'port:two', phase: 'Review', ago: 3 * MIN, steps: ['Run the tests'] },
      ],
    };

    runFiles(out);
    const srv = await startTestServer({ claudeDir: dir });

    try {
      const { agents, rounds, runs } = await listOf(srv, chat.id, '?reports');
      const by = id => agents.find(agent => agent.id === id);

      assert.deepEqual(rounds, [['plain']], 'in no round');

      assert.deepEqual(
        runs.map(run => [run.id, run.name, run.said, run.st, run.phases]),
        [
          ['wf_over-1', 'review-changes', 'Review then verify', 'done', ['Review', 'Verify']],
          ['wf_out-2', 'port-files', 'Review then verify', 'run', ['Review', 'Verify']],
        ],
      );

      assert.deepEqual(
        ['bugs', 'perf', 'sure', 'one', 'two'].map(id => [by(id).run, by(id).phase, by(id).st, !!by(id).end]),
        [
          ['wf_over-1', 'Review', 'done', true],
          ['wf_over-1', 'Review', 'fail', true],
          ['wf_over-1', 'Verify', 'done', true],
          ['wf_out-2', 'Review', 'done', true],
          ['wf_out-2', 'Review', 'run', false],
        ],
      );

      assert.equal(by('perf').why, 'API Error: 400 made up');
      assert.equal(by('bugs').report, 'None.');

      const summary = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);
      const { agents: working, runs: ran, status } = await summary();

      assert.deepEqual([working, ran, status], [1, 2, 'working'], 'the one out');

      const one = (await srv.api(`api/sessions/${chat.id}/agents/bugs`)).body;

      assert.equal(one.prompt, 'Look for bugs.\nAll of them.', 'the harness’s frame off');

      runFiles({ ...out, status: 'killed' });
      await waitFor(async () => (await summary()).agents === 0, { what: 'none out once the run is over' });
      const later = await listOf(srv, chat.id);

      assert.equal(later.runs[1].st, 'stop');
      assert.equal(later.agents.find(agent => agent.id === 'two').st, 'stop');
    } finally {
      await srv.stop();
      claude.kill();
    }
  },
);
