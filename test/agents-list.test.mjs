// Every agent of a chat, for its Sub-agents tab: the team apart, the rest by rounds, one another started under it, each
// with the PR it opened and the files it wrote; past the 40 the summary carries; through a throwaway server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { agentFiles, makeFixture, teamFiles } from '../scripts/fixture.mjs';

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
const listOf = (srv, id, query = '') =>
  waitFor(
    async () => {
      const { body } = await srv.api(`api/sessions/${id}/agents${query}`);

      return body.agents?.length && body.reading === 0 && body;
    },
    { what: 'the list, read' },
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
