// The day of a chat longer than what the boot reads of it (2026-12-31, server/transcript/day.mjs): read back to midnight
// beside the chat the board holds. What this checks: every turn and question of today is in, once, the turn it is in from
// where it began; nothing of the day before; a chat the boot has whole for today is not read; and Home's first ask after a
// restart says the same as before it.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { makeFixture, replyLines, toolLines } from '../scripts/fixture.mjs';

process.env.TAIL_BYTES = '4096';
const { dayOf, indexFile, readDay } = await import('../server.mjs');

const T0 = Date.parse('2026-12-31T00:00:00Z');
const at = min => new Date(T0 + min * 60_000).toISOString();
const dir = tmpDir('peix-day-');
const PAD = 'x'.repeat(1500);

const user = (min, content) => ({ type: 'user', timestamp: at(min), message: { role: 'user', content } });

const claude = (min, block, stop) => ({
  type: 'assistant',
  timestamp: at(min),
  message: { role: 'assistant', content: [block], stop_reason: stop },
});

const reply = min => claude(min, { type: 'text', text: PAD }, 'end_turn');
const tool = (min, id, name = 'Bash') => claude(min, { type: 'tool_use', id, name, input: {} }, 'tool_use');
const result = (min, id) => user(min, [{ type: 'tool_result', tool_use_id: id, content: PAD }]);

/** The chat as the boot reads it. */
function chat(lines) {
  const file = join(dir, `${randomUUID()}.jsonl`);

  writeFileSync(file, lines.map(line => `${JSON.stringify(line)}\n`).join(''));
  return indexFile(file);
}

const daySpans = session => (session.day || []).map(({ k, from, to }) => [k, from, to]);

test('the turns and the questions before the tail are there, once, and none of the day before', async () => {
  const turns = Array.from({ length: 8 }, (_, index) => index * 20);

  const session = chat([
    ...[user(-60, PAD), reply(-50)],
    ...[user(-5, 'late'), tool(5, 'q1', 'AskUserQuestion'), result(8, 'q1'), reply(10)],
    ...turns.flatMap(min => [user(20 + min, 'go'), reply(30 + min)]),
  ]);

  assert.ok(daySpans(session).length < 5, 'the boot has the last of them');
  await readDay(session, T0);

  const { chats, totals } = dayOf([session], T0, T0 + 600 * 60_000);

  assert.equal(
    chats[0].worked,
    (10 - 3 + 80) * 60_000,
    'eight turns, and the late one since midnight less its question',
  );

  assert.deepEqual([totals.questions, totals.median], [1, 3 * 60_000]);
  assert.equal(chats[0].spans.length, 10);
  const had = daySpans(session);

  await readDay(session, T0);
  assert.deepEqual(daySpans(session), had, 'read again, nothing twice');
});

test('the turn it is in counts from where it began, and what is said meanwhile stays', async () => {
  const session = chat([
    user(0, 'go'),
    ...[1, 2, 3, 4, 5].flatMap(min => [tool(min, `b${min}`), result(min, `b${min}`)]),
  ]);

  session.alive = true;
  session.live = { status: 'busy' };
  session.turnStart = at(3); // as of a turn longer than the boot looks back for its first word

  const reading = readDay(session, T0);

  session.day = [{ k: 'm', from: at(5), to: at(6) }];
  await reading;
  assert.equal(dayOf([session], T0, T0 + 9 * 60_000).chats[0].worked, 9 * 60_000);
  assert.deepEqual(daySpans(session).at(-1), ['m', at(5), at(6)]);
});

test('a chat with nothing of today before its tail is as it was', async () => {
  const session = chat([user(-60, PAD), reply(-50), user(-40, PAD), reply(-30), user(1, 'go'), reply(2)]);
  const had = session.day;

  await readDay(session, T0);
  assert.equal(session.day, had);
});

test('Home’s day is the same after a restart', { timeout: 60_000 }, async () => {
  // where it is noon now, so that all of it is of today
  const now = Date.now();
  const east = 12 - new Date(now).getUTCHours();
  const TZ = `Etc/GMT${east > 0 ? '-' : '+'}${Math.abs(east)}`;
  const midnight = Math.floor((now + east * 3600_000) / 86_400_000) * 86_400_000 - east * 3600_000;
  const cwd = '/Users/test/widgets';

  const fx = makeFixture(tmpDir('peix-fx-'), [
    { cwd, title: 'Long', prompt: 'go', reply: 'done', at: new Date(now - 100 * 60_000) },
  ]);

  const [{ id, file }] = fx.chats;

  for (let back = 90; back > 0; back -= 10) {
    const lines = [
      ...toolLines({ id, cwd, name: 'Bash', input: { command: PAD }, at: new Date(now - back * 60_000) }),
      ...replyLines({ id, cwd, text: PAD, at: new Date(now - (back - 5) * 60_000) }),
    ];

    appendFileSync(file, lines.map(line => `${JSON.stringify(line)}\n`).join(''));
  }

  const srv = await startTestServer({ claudeDir: fx.dir, env: { TAIL_BYTES: '4096', TZ } });

  try {
    const { totals } = (await srv.api(`api/today?since=${midnight}`)).body;

    assert.equal(Math.round(totals.worked / 60_000), 46, 'the first turn’s minute, and nine of five');
  } finally {
    await srv.stop();
  }
});
