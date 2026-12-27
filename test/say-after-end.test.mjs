// What is said to a chat whose drawer has just ended: the registry is a poll behind, and still calls it alive.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFixture } from '../scripts/fixture.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

test('said as its drawer ends, or just after, it resumes the chat', async () => {
  const claudeDir = join(tmpDir('peix-say-end-'), 'claude');
  const cwd = tmpDir('peix-say-end-cwd-');

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [{ cwd, title: 'Refunds', prompt: 'look at refunds', reply: 'Shall I go on?' }]);

  const srv = await startTestServer({ claudeDir, fake: true, env: { REGISTRY_POLL_MS: '2000' } });
  const summary = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);

  const said = words =>
    readFileSync(chat.file, 'utf8')
      .split('\n')
      .filter(line => line.includes(words)).length;

  try {
    for (const [words, ended] of [
      ['go on then', false],
      ['and once more', true],
    ]) {
      const { body } = await srv.post(`api/sessions/${chat.id}/terminal`, {});
      const { id } = body.terminal;
      const of = async () => (await srv.terminals()).find(term => term.id === id);

      await waitFor(async () => (await summary()).alive && (await summary()).status === 'idle', { what: 'its claude' });
      const at = (await summary()).lastReplyAt;

      await srv.api(`api/terminals/${id}`, { method: 'DELETE' });

      // the registry, looked at every two seconds, calls it alive still, but for the odd look that falls in between
      if (ended) await waitFor(async () => (await of())?.exited !== null, { what: 'its end', every: 10 });

      const { status, body: answer } = await srv.post(`api/sessions/${chat.id}/say`, { text: words, at });

      assert.equal(status, 200, answer.error);
      await waitFor(() => said(words) > 0, { what: `“${words}” in the chat` });
      await waitFor(async () => (await summary()).lastReplyAt > at, { what: 'its answer' });

      for (const term of await srv.terminals()) await srv.api(`api/terminals/${term.id}`, { method: 'DELETE' });
      await waitFor(async () => !(await summary()).alive, { what: 'all ended' });
    }
  } finally {
    await srv.stop();
  }
});

test('a background session runs on when its drawer ends: nothing said meanwhile starts a second claude', async () => {
  const claudeDir = join(tmpDir('peix-say-bg-'), 'claude');
  const cwd = tmpDir('peix-say-bg-cwd-');

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [{ cwd, title: 'Refunds', prompt: 'look at refunds', reply: 'Shall I go on?' }]);

  const worker = spawn('sleep', ['60'], { stdio: 'ignore' });

  writeFileSync(
    join(claudeDir, 'sessions', `${worker.pid}.json`),
    JSON.stringify({
      pid: worker.pid,
      sessionId: chat.id,
      cwd,
      startedAt: Date.now(),
      kind: 'bg',
      jobId: 'abcd1234',
      entrypoint: 'cli',
      status: 'idle',
      statusUpdatedAt: Date.now(),
    }),
  );

  const srv = await startTestServer({ claudeDir, fake: true });
  const summary = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);

  try {
    await waitFor(async () => (await summary())?.alive, { what: 'the chat live in the background' });
    const { status: made, body } = await srv.post(`api/sessions/${chat.id}/terminal`, {});

    assert.equal(made, 201, JSON.stringify(body));
    const at = (await summary()).lastReplyAt;

    await srv.api(`api/terminals/${body.terminal.id}`, { method: 'DELETE' });
    const { status, body: answer } = await srv.post(`api/sessions/${chat.id}/say`, { text: 'go on then', at });

    assert.deepEqual([status, answer.error], [409, 'not sent: it runs outside the board']);
    assert.equal(worker.exitCode ?? worker.signalCode, null, 'it runs on');

    assert.deepEqual(
      (await srv.terminals()).filter(term => term.id !== body.terminal.id),
      [],
      'and no drawer was opened beside it',
    );
  } finally {
    worker.kill();
    await srv.stop();
  }
});
