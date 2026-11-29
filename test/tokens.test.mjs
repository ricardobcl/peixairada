// A chat's tokens (2026-11-29): GET /api/tokens?since= — each chat's input, cache writes, cache reads and output since a
// time, exact sums of its replies' usage: a reply written as several lines counted once, its helper agents' replies
// into it, an API error's synthetic line and a reply from before `since` not at all; and what is appended later, once
// the folder's watch tells of it.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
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

  writeFileSync(join(slug, CHAT, 'subagents', 'agent-a1.jsonl'), `${reply(57, 'm-agent', usage(3, 30, 300, 7))}\n`);

  const srv = await startTestServer({ claudeDir });

  try {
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

    // no `since`, or one past what is kept: from the start of what is kept
    assert.ok((await srv.api('api/tokens')).body.chats[CHAT][3] >= 507 + 5, 'the early reply is within what is kept');
  } finally {
    await srv.stop();
  }
});
