// ⌘F in a chat longer than the board keeps of it (transcript/whole.mjs): where a word stands before the oldest entry a
// page has, whose it is, and the entries themselves, numbered as the page's are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { chatLines, makeFixture, replyLines, skillLines, toolLines } from '../scripts/fixture.mjs';

const cwd = '/Users/test/repo-a';
const from = Date.now() - 5 * 3_600_000;
const at = minute => new Date(from + minute * 60_000);

const turns = id =>
  Array.from({ length: 30 }, (_, turn) => [
    ...chatLines({
      id,
      cwd,
      at: at(turn * 2),
      prompt: turn === 2 ? 'Does São Paulo **retry** it?' : `Question ${turn}`,
      reply: turn === 4 ? 'With a **Retry** policy, and [a retry](https://example.com/none).' : `Reply ${turn}.`,
    }),
    ...(turn === 6
      ? toolLines({
          id,
          cwd,
          name: 'Bash',
          input: { command: 'grep -rn retry src', description: 'Look for the retry' },
          result: 'src/queue.ts:12: retry(order)',
          at: at(turn * 2 + 1),
        })
      : []),
    ...(turn === 8
      ? skillLines({ id, cwd, skill: 'ship', dir: '/x/ship', typed: true, args: 'the narwhal alone', at: at(17) })
      : []),
  ]).flat();

test('a chat’s older part: found whole, and handed over as the page numbers it', { timeout: 30_000 }, async () => {
  const fx = makeFixture(tmpDir('peix-fx-'), [
    { cwd, title: 'Long', prompt: 'Start', reply: 'Started.', at: new Date(from - 60_000), lines: turns },
  ]);

  const [chat] = fx.chats;
  const srv = await startTestServer({ claudeDir: fx.dir, env: { MAX_ENTRIES: '20' } });

  try {
    const base = `/api/sessions/${chat.id}`;
    const get = async path => (await srv.api(path)).body;
    const page = await get(`${base}/messages`);

    assert.equal(page.entries.length, 20);
    const before = page.upto - page.entries.length;
    const ask = (word, who = 'all') => get(`${base}/find?q=${encodeURIComponent(word)}&who=${who}&before=${before}`);
    const whole = (await get(`${base}/entries?from=0&to=${page.upto}`)).entries;

    assert.equal(whole.length, page.upto, 'every entry of it');
    assert.deepEqual(whole.slice(before), page.entries, 'the page’s own are the last of them');

    const found = await ask('RETRY');

    assert.equal(found.gen, page.gen);
    assert.equal(found.total, 5, 'your question, the reply’s two words and no link’s address, the call and its result');

    assert.deepEqual(
      found.hits.map(([entry, times]) => [whole[entry].kind, times]),
      [
        ['tool_result', 1],
        ['tool_use', 1],
        ['text', 2],
        ['text', 1],
      ],
      'the newest first',
    );

    assert.equal((await ask('with a retry policy')).total, 1, 'a phrase across a bold');
    assert.equal((await ask('sao paulo')).total, 1, 'accents aside');

    assert.deepEqual(
      await Promise.all(['you', 'claude', 'tools'].map(async who => (await ask('retry', who)).total)),
      [1, 2, 2],
    );

    assert.equal((await ask('ship the narwhal', 'you')).total, 1, 'what you typed after a skill’s name');
    assert.equal((await ask('  ')).total, 0);
    assert.equal((await ask('Reply 29')).total, 0, 'what the page has is the page’s to find');

    // the chat grown: read again only when what is asked for goes past it
    appendFileSync(
      chat.file,
      `${replyLines({ id: chat.id, cwd, text: 'One more retry.', at: at(90) })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

    const grown = await waitFor(async () => {
      const now = await get(`${base}/messages`);

      return now.upto > page.upto && now;
    });

    const all = (await get(`${base}/entries?from=0&to=${grown.upto}`)).entries;

    assert.equal(all.length, grown.upto);
    assert.equal(all.at(-1).text, 'One more retry.');
    assert.equal((await srv.api('/api/sessions/nope/find?q=x')).status, 404);
  } finally {
    await srv.stop();
  }
});
