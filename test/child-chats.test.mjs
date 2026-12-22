// The chats under a chat: one its Claude started (`claude --bg`, told by its transcript's head), whose replies call nobody
// while its questions still do; and one made from an agent that has ended, its first prompt what the agent was asked and
// what it reported. Each tied to the chat it came from.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { agentFiles, makeFixture, replyLines, yesterday } from '../scripts/fixture.mjs';
import { agentText } from '../server.mjs';

const chatOf = async (srv, id) => (await srv.api('api/sessions')).body.sessions.find(session => session.id === id);
const linksOf = async (srv, id) => ((await chatOf(srv, id))?.links || []).map(link => [link.k, link.dir, link.id]);

const derived = (id, from, { via = 'launch', started = id } = {}) => ({
  type: 'derived-from',
  v: 1,
  sessionId: id,
  sessions: [{ type: 'claude_code_session', id: from, via, started }],
});

/** The stream's `alert` events as they come, once its snapshot is in. */
async function alerts(srv) {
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
  })().catch(() => {}); // the stream cut by stop()

  await snapshot;
  return { got, stop: () => reader.cancel().catch(() => {}) };
}

test('a chat made from an agent: what it was asked and what it reported, quoted, and where to read more', () => {
  const text = agentText({
    title: 'Split the upload service',
    asked: 'Price the gateways',
    prompt: 'Price the NAT gateways.\nBy zone.',
    report: '## Three gateways\n\nOne per zone would do.',
    file: '~/.claude/projects/x/subagents/agent-a1.jsonl',
  });

  assert.match(
    text,
    /^Price the gateways — taken on from an agent of another chat of mine, “Split the upload service”\./,
  );

  assert.match(text, /It was asked:\n> Price the NAT gateways\.\n> By zone\./);
  assert.match(text, /It reported:\n> ## Three gateways\n>\n> One per zone would do\./);
  assert.match(text, /to read for more: ~\/\.claude\/projects\/x\/subagents\/agent-a1\.jsonl/);
  assert.match(text, /then wait for what I ask next\.$/);

  const long = agentText({ title: 'x', asked: '', prompt: 'p'.repeat(50_000), report: null, file: null });

  assert.ok(long.length < 21_000, `cut: ${long.length}`);
  assert.match(long, /It ended without a report\./);
});

test(
  'a chat another chat’s Claude started is tied to it, and its reply calls nobody',
  { timeout: 30_000 },
  async () => {
    const dir = tmpDir('peix-fx-');
    const cwd = tmpdir();
    const at = yesterday();

    const { chats } = makeFixture(dir, [
      { cwd, at, title: 'The one that starts them', prompt: 'split it', reply: 'Started two.' },
    ]);

    const [lead] = chats;

    const { chats: kids } = makeFixture(dir, [
      { cwd, at, title: 'Its child', prompt: 'the queue', reply: 'On it.', lines: id => [derived(id, lead.id)] },
      {
        cwd,
        at,
        title: 'A copy of the child',
        prompt: 'the queue, again',
        reply: 'On it.',
        lines: id => [derived(id, lead.id, { started: 'another-chat' })],
      },
      {
        cwd,
        at,
        title: 'Cleared from it',
        prompt: 'something else',
        reply: 'Yes.',
        lines: id => [derived(id, lead.id, { via: 'clear' })],
      },
    ]);

    const [child, copy, cleared] = kids;
    const srv = await startTestServer({ claudeDir: dir });
    const feed = await alerts(srv);

    try {
      await waitFor(async () => (await linksOf(srv, child.id)).length, { what: 'the tie' });
      assert.deepEqual(await linksOf(srv, child.id), [['launch', 'in', lead.id]]);
      assert.deepEqual(await linksOf(srv, lead.id), [['launch', 'out', child.id]]);
      assert.deepEqual(await linksOf(srv, copy.id), [], 'its head names another chat as the one started');
      assert.deepEqual(await linksOf(srv, cleared.id), [], 'a /clear is no child');

      for (const chat of [child, lead]) {
        appendFileSync(
          chat.file,
          `${replyLines({ id: chat.id, cwd, text: 'Done.' })
            .map(line => JSON.stringify(line))
            .join('\n')}\n`,
        );
      }

      await waitFor(() => feed.got.length === 2, { what: 'both replies said' });
      const quiet = Object.fromEntries(feed.got.map(alert => [alert.sessionId, [alert.kind, alert.quiet]]));

      assert.deepEqual(quiet, { [child.id]: ['reply', true], [lead.id]: ['reply', false] });
    } finally {
      feed.stop();
      await srv.stop();
    }
  },
);

test('an agent that has ended is made a chat, tied to its own', { timeout: 40_000 }, async () => {
  const dir = tmpDir('peix-fx-');

  const { chats } = makeFixture(dir, [
    { cwd: process.cwd(), at: yesterday(), title: 'Split the upload service', prompt: 'split it', reply: 'Sent.' },
  ]);

  const [lead] = chats;

  agentFiles({
    dir,
    lead,
    agents: [
      {
        id: 'cost',
        asked: 'Price the gateways',
        prompt: 'Price them by zone.',
        ago: 60_000,
        quiet: 30_000,
        report: 'One per zone.',
      },
    ],
  });

  const srv = await startTestServer({ claudeDir: dir, fake: true });

  try {
    assert.equal((await srv.post(`api/sessions/${lead.id}/agents/nobody/chat`, {})).status, 404);

    const made = await srv.post(`api/sessions/${lead.id}/agents/cost/chat`, {
      asked: 'Price the gateways',
      cols: 90,
      rows: 24,
    });

    assert.equal(made.status, 201, JSON.stringify(made.body));
    const id = made.body.sessionId;

    assert.deepEqual(await linksOf(srv, id), [['agent', 'in', lead.id]]);

    const chat = await waitFor(
      async () => {
        const session = await chatOf(srv, id);

        return session?.alive && session.lastPrompt?.startsWith('Price the gateways — taken on') && session;
      },
      { what: 'the new chat alive, the agent’s work its first prompt' },
    );

    const said = readFileSync(chat.file, 'utf8');

    assert.match(said, /> Price them by zone\./);
    assert.match(said, /> One per zone\./);
    assert.ok(!srv.logText().includes('One per zone'), 'none of it in the log');
    await srv.api(`api/terminals/${made.body.terminal.id}`, { method: 'DELETE' });
  } finally {
    await srv.stop();
  }
});
