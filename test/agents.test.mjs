// A sub-agent's transcript (<session>/subagents/agent-*.jsonl) counts as running until its last line is an end_turn —
// and not at all once it has gone quiet for a while (a killed agent never writes its end_turn). And the agents of the
// chats at rest, read a chat at a time, the server answering between two.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { agentFiles, makeFixture, replyLines } from '../scripts/fixture.mjs';
import { agentRunning, newSession, pastSweep, sessions } from '../server.mjs';

test('a sub-agent file is running until its last line is an end_turn, never once it went quiet', () => {
  const file = join(tmpDir('peix-agents-'), 'agent-1.jsonl');
  const line = fields => `${JSON.stringify({ isSidechain: true, agentId: '1', ...fields })}\n`;
  const user = line({ type: 'user', message: { role: 'user', content: 'go' } });

  writeFileSync(file, user);
  assert.equal(agentRunning(file), true, 'a prompt with no reply yet');

  writeFileSync(
    file,
    user + line({ type: 'assistant', message: { role: 'assistant', stop_reason: 'tool_use', content: [] } }),
  );

  assert.equal(agentRunning(file), true, 'mid tool call');

  writeFileSync(
    file,
    user + line({ type: 'assistant', message: { role: 'assistant', stop_reason: 'end_turn', content: [] } }),
  );

  assert.equal(agentRunning(file), false, 'done');
  writeFileSync(file, `${user}{"type":"assistant","mess`);
  assert.equal(agentRunning(file), true, 'a line still being written');

  writeFileSync(
    file,
    user + line({ type: 'assistant', message: { role: 'assistant', stop_reason: 'tool_use', content: [] } }),
  );

  const old = new Date(Date.now() - 3600e3);

  utimesSync(file, old, old);
  assert.equal(agentRunning(file), false, 'quiet for an hour: not counted');
  writeFileSync(file, '');
  assert.equal(agentRunning(file), false, 'empty');
  assert.equal(agentRunning(`${file}.missing`), false, 'gone');
});

test('an agent that handed its report back is done — no end_turn ever follows the handback — and so is one interrupted', () => {
  const file = join(tmpDir('peix-agents-'), 'agent-2.jsonl');
  const line = fields => `${JSON.stringify({ isSidechain: true, agentId: '2', ...fields })}\n`;
  const user = line({ type: 'user', message: { role: 'user', content: 'review it' } });

  const handback = line({
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [{ type: 'tool_use', id: 'toolu_1', name: 'SubagentHandback', input: { report: '…' } }],
    },
  });

  const delivered = line({
    type: 'user',
    message: {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: [{ type: 'text', text: 'Report delivered' }] }],
    },
  });

  const other = line({
    type: 'user',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_9', content: 'file contents' }] },
  });

  writeFileSync(file, user + handback);
  assert.equal(agentRunning(file), true, 'the handback asked for, not yet answered');
  writeFileSync(file, user + handback + delivered);
  assert.equal(agentRunning(file), false, 'its result in: done');
  writeFileSync(file, user + handback + other);
  assert.equal(agentRunning(file), true, 'a tool result for another call is an agent at work');
  writeFileSync(file, user + line({ type: 'attachment', attachment: { type: 'total_tokens_reminder' } }));
  assert.equal(agentRunning(file), true, 'a token reminder is an agent mid-way');

  writeFileSync(
    file,
    user +
      line({
        type: 'user',
        message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] },
      }),
  );

  assert.equal(agentRunning(file), false, 'interrupted');
});

test("an agent last written before the chat's claude started died with the one before; its turn ends as a chat's does (2026-10-14)", () => {
  const file = join(tmpDir('peix-agents-'), 'agent-3.jsonl');
  const line = fields => `${JSON.stringify({ isSidechain: true, agentId: '3', ...fields })}\n`;
  const user = line({ type: 'user', message: { role: 'user', content: 'go' } });

  /** @param {object[]} [content] the reply's blocks */
  const said = (stop_reason, content = [{ type: 'text', text: 'partial' }]) =>
    user + line({ type: 'assistant', message: { role: 'assistant', stop_reason, content } });

  writeFileSync(file, said('tool_use'));
  const written = Date.now() - 60_000;

  utimesSync(file, new Date(written), new Date(written));
  assert.equal(agentRunning(file, Date.now(), written - 1000), true, 'the claude that started it runs on');

  assert.equal(
    agentRunning(file, Date.now(), written + 1000),
    false,
    'a claude started since — a take-over, a resume: not its agent',
  );

  writeFileSync(file, said('max_tokens'));
  assert.equal(agentRunning(file), false, 'out of tokens: done');
  writeFileSync(file, said('refusal'));
  assert.equal(agentRunning(file), false, 'refused: done');
  writeFileSync(file, said('max_tokens', [{ type: 'tool_use', id: 'x', name: 'Write', input: {} }]));
  assert.equal(agentRunning(file), true, 'a tool call cut short goes on');
});

test('the agents of the chats at rest are read a chat at a time, the newest first', async () => {
  const dir = tmpDir('peix-agents-');
  const minutesAgo = minutes => new Date(Date.now() - minutes * 60_000);

  const { chats } = makeFixture(
    dir,
    [30, 10, 20].map(minutes => ({
      cwd: '/tmp/acme/infra',
      title: `${minutes}`,
      prompt: 'look',
      reply: 'Looked.',
      at: minutesAgo(minutes),
    })),
  );

  [30, 10, 20].forEach((minutes, index) => {
    const { id, file } = chats[index];

    agentFiles({ dir, lead: chats[index], agents: [{ id: `of${minutes}`, asked: 'Its look', said: 'Fine.' }] });
    sessions.set(id, Object.assign(newSession(id, file), { lastActivity: minutesAgo(minutes).toISOString() }));
  });

  const read = () => chats.flatMap(({ id }) => sessions.get(id)?.agentAll?.map(row => row.id) || []);
  const sweep = pastSweep();

  assert.deepEqual(read(), ['of10'], 'one, and whoever waits is answered');
  await pastSweep(); // the next poll's, this one still at it: nothing of its own
  assert.deepEqual(read(), ['of10']);
  sessions.delete(chats[2].id); // removed meanwhile
  await sweep;
  assert.deepEqual(read(), ['of30', 'of10']);
});

test('an answer to you calls you while its agents work, and what it asks stands; one of its own waits for them', async () => {
  const dir = tmpDir('peix-fx-');
  const cwd = tmpDir('peix-agents-cwd-');
  const claude = spawn('sleep', ['60'], { stdio: 'ignore' });

  const {
    chats: [chat],
  } = makeFixture(dir, [{ cwd, title: 'Agents', prompt: 'look into it', reply: 'On it.', live: { pid: claude.pid } }]);

  const { files } = agentFiles({
    dir,
    lead: chat,
    agents: [{ id: 'aaaa1111', asked: 'Read the code', steps: ['Reading'], ago: 2000 }],
  });

  const srv = await startTestServer({ claudeDir: dir });
  const reader = (await fetch(`${srv.url}events?key=${srv.key}`)).body.getReader();
  const got = [];

  void (async () => {
    const dec = new TextDecoder();
    let buf = '';

    for (;;) {
      const { value, done } = await reader.read();

      if (done) return;
      const parts = (buf + dec.decode(value, { stream: true })).split('\n\n');

      buf = parts.pop();

      got.push(
        ...parts.flatMap(part => /^event: alert\ndata: (.*)$/s.exec(part)?.[1] || []).map(data => JSON.parse(data)),
      );
    }
  })().catch(() => {}); // the stream's end, as the test's

  const write = lines => appendFileSync(chat.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
  const now = async () => (await srv.api('api/sessions')).body.sessions.find(({ id }) => id === chat.id);

  const hears = content => {
    const at = new Date().toISOString();

    write([
      { type: 'user', timestamp: at, uuid: randomUUID(), sessionId: chat.id, cwd, message: { role: 'user', content } },
    ]);
  };

  const says = async text => {
    write(replyLines({ id: chat.id, cwd, text, at: new Date() }));
    await waitFor(async () => (await now()).lastReply?.startsWith(text.slice(0, 9)), { what: text });
    await sleep(700); // an alert waits 400 ms for the rest of a reply
  };

  try {
    await waitFor(async () => (await now()).agents === 1, { what: 'the agent at work' });
    hears('which of the two should we take?');
    await waitFor(async () => (await now()).rawStatus === 'working', { what: 'your word in' });
    assert.equal((await now()).closing, '', 'nothing asked in the middle of its turn');

    await says('The first is simpler.\n\nShall I go with the first?');
    assert.deepEqual([(await now()).status, (await now()).closing], ['working', 'Shall I go with the first?']);

    assert.deepEqual(
      got.map(({ kind, snippet, quiet }) => [kind, snippet, !!quiet]),
      [['reply', 'The first is simpler. Shall I go with the first?', false]],
    );

    // another of its agents came back and woke it, this one still at work: said once the last of them is over
    hears('<task-notification>\n<task-id>bbbb2222</task-id>\n<status>completed</status>\n</task-notification>');
    await says('One of two is back.');
    assert.equal(got.length, 1, 'no reply of its own calls you while an agent works');

    const end = { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'done' }] };

    appendFileSync(
      files.aaaa1111,
      `${JSON.stringify({ isSidechain: true, agentId: 'aaaa1111', type: 'assistant', timestamp: new Date().toISOString(), message: end })}\n`,
    );

    await waitFor(async () => !(await now()).agents, { what: 'the agent over' });
    await says('Both are back.');
    assert.equal(got.length, 2);
  } finally {
    await reader.cancel().catch(() => {}); // its server may be gone first
    await srv.stop();
    claude.kill();
  }
});
