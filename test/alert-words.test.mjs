// What an alert says of what it asks: a reply with a Yes shows the question that yes answers, however long the reply over
// it, and one that ends on none, its start; a plan and a permission are said in words, not as Claude Code's own data.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture, replyLines, toolLines } from '../scripts/fixture.mjs';

const write = (chat, lines) => appendFileSync(chat.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);

/** Each chat's last alert, off the stream: its kind, its words, whether it has a Yes. */
async function alerts(srv) {
  const got = new Map();
  const reader = (await fetch(`${srv.url}events?key=${srv.key}`)).body.getReader();

  void (async () => {
    const dec = new TextDecoder();
    let buf = '';

    for (;;) {
      const { value, done } = await reader.read();

      if (done) return;
      const parts = (buf + dec.decode(value, { stream: true })).split('\n\n');

      buf = parts.pop();

      for (const part of parts) {
        const match = /^event: alert\ndata: (.*)$/s.exec(part);
        const alert = match && JSON.parse(match[1]);

        if (alert) got.set(alert.sessionId, [alert.kind, alert.snippet, !!alert.yes]);
      }
    }
  })().catch(() => {}); // the stream's end, as the test's

  return {
    of: chat => waitFor(() => got.get(chat.id), { what: `the alert of ${chat.title}` }),
    stop: () => reader.cancel().catch(() => {}), // its server may be gone first
  };
}

test('a reply with a Yes shows its question', { timeout: 30_000 }, async () => {
  const dir = tmpDir('peix-fx-');
  const cwd = tmpDir('peix-alert-');
  const long = 'Nothing reads the old table any more. '.repeat(20);

  const {
    chats: [asks, reports],
  } = makeFixture(
    dir,
    ['It asks', 'It reports'].map(title => ({ cwd, title, prompt: 'go', reply: 'On it.' })),
  );

  const srv = await startTestServer({ claudeDir: dir });
  const said = await alerts(srv);
  const says = (chat, text) => write(chat, replyLines({ id: chat.id, cwd, text, at: new Date() }));

  try {
    says(asks, `${long}\n\nWant me to drop it in production?`);
    assert.deepEqual(await said.of(asks), ['reply', 'Want me to drop it in production?', true]);

    says(reports, long);
    const [kind, snippet, yes] = await said.of(reports);

    assert.match(snippet, /^Nothing reads the old table any more\./);
    assert.deepEqual([kind, yes], ['reply', false]);
  } finally {
    await said.stop();
    await srv.stop();
  }
});

test('a plan and a permission are asked for in words', { timeout: 30_000 }, async () => {
  const dir = tmpDir('peix-fx-');
  const cwd = tmpDir('peix-alert-');
  const claudes = [0, 1].map(() => spawn('sleep', ['60'], { stdio: 'ignore' }));

  const {
    chats: [plans, runs],
  } = makeFixture(
    dir,
    claudes.map(({ pid }, index) => ({
      cwd,
      title: ['It plans', 'It runs'][index],
      prompt: 'go',
      reply: 'On it.',
      live: { pid },
    })),
  );

  const srv = await startTestServer({ claudeDir: dir });
  const said = await alerts(srv);

  try {
    const input = { plan: '# The plan\n\n1. Do it' };

    write(plans, toolLines({ id: plans.id, cwd, name: 'ExitPlanMode', input, at: new Date() }));
    assert.deepEqual(await said.of(plans), ['needs-input', 'Wants its plan approved', false]);

    const file = join(dir, 'sessions', `${runs.pid}.json`);
    const waiting = { status: 'waiting', waitingFor: 'permission prompt', statusUpdatedAt: Date.now() };

    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...waiting }));
    assert.deepEqual(await said.of(runs), ['needs-input', 'Wants your permission', false]);
  } finally {
    await said.stop();
    await srv.stop();
    for (const child of claudes) child.kill();
  }
});

test('a question calls you under a status word the board does not know, and the log has the word once', async () => {
  const dir = tmpDir('peix-fx-');
  const cwd = tmpDir('peix-alert-');
  const claude = spawn('sleep', ['60'], { stdio: 'ignore' });

  const {
    chats: [chat],
  } = makeFixture(dir, [{ cwd, title: 'It runs', prompt: 'go', reply: 'On it.', live: { pid: claude.pid } }]);

  const file = join(dir, 'sessions', `${chat.pid}.json`);

  const is = more =>
    writeFileSync(
      file,
      JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), statusUpdatedAt: Date.now(), ...more }),
    );

  const srv = await startTestServer({ claudeDir: dir });
  const said = await alerts(srv);
  const now = async () => (await srv.api('api/sessions')).body.sessions.find(({ id }) => id === chat.id);

  try {
    is({ status: 'needs-approval', waitingFor: 'permission prompt' });
    assert.deepEqual(await said.of(chat), ['needs-input', 'Wants your permission', false]);
    assert.equal((await now()).ask.waitingFor, 'permission prompt');

    is({ status: 'needs-approval', waitingFor: 'dialog open' }); // a menu you opened there yourself
    await waitFor(async () => (await now()).status === 'idle', { what: 'answered' });
    assert.equal(srv.logText().match(/does not know, "needs-approval", by Claude Code/g)?.length, 1);
  } finally {
    await said.stop();
    await srv.stop();
    claude.kill();
  }
});
