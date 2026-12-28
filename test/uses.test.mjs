// What you open and press, counted (server/uses.mjs): nothing while its switch is off; on, a count a day for each name of
// the board's own, and nothing else a page may say — a path, an address, a query, a place it does not know; off again,
// all of it deleted, off the disk too.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture, replyLines } from '../scripts/fixture.mjs';

test('off, nothing; on, the board’s own names alone; off again, deleted', async () => {
  const dir = tmpDir('peix-uses-');
  const srv = await startTestServer({ claudeDir: tmpDir('peix-uses-claude-'), dir, keep: true });

  const send = (method, path, body) =>
    srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const say = uses => send('POST', 'api/uses', { uses });
  const file = { what: 'open:file', place: 'terminal', times: 3, failed: 1 };
  const kept = async () => (await srv.api('api/tracking')).body.kept.uses;

  const onDisk = word =>
    readdirSync(join(dir, 'db')).some(name => readFileSync(join(dir, 'db', name)).includes(Buffer.from(word)));

  try {
    assert.equal((await say([file])).body.kept, 0, 'off at first');
    assert.equal(await kept(), 0);

    await send('PUT', 'api/tracking', { uses: true });
    assert.equal((await say([file, { ...file, times: 2, failed: 0 }])).body.kept, 2);

    const refused = [
      { ...file, what: 'open:/Users/me/secret-plan.md' },
      { ...file, what: 'press:select secret from t' },
      { ...file, what: 'https://secret.example/' },
      { ...file, place: 'secret' },
      { place: 'key' },
      null,
    ];

    assert.equal((await say(refused)).body.kept, 0, 'no name of the board’s');
    assert.equal((await say('secret')).body.kept, 0);

    assert.equal(
      (await say([{ ...file, what: 'key:altcmd:KeyD', place: 'key', times: -4, failed: 'x' }])).body.kept,
      1,
    );

    const { uses } = (await srv.api('api/uses')).body;

    assert.deepEqual(uses, [
      { what: 'open:file', times: 5, failed: 1 },
      { what: 'key:altcmd:KeyD', times: 0, failed: 0 },
    ]);

    const words = readFileSync(new URL('../public/js/uses.js', import.meta.url), 'utf8');

    const fish = [...words.matchAll(/'((?:yes|fish):[a-z]+)':/g)].map(([, what]) => ({
      what,
      place: 'else',
      times: 0,
    }));

    assert.ok(fish.length > 10);

    assert.equal(
      (await say(fish)).body.kept,
      fish.length,
      'each yes and each of the fish’s that the page has words for',
    );

    // a plugin's place, from each way in, and its tab beside a chat: by its name, never by what it opened on
    const from = ['rail', 'menu', 'launcher', 'banner', 'plugin'];
    const place = { what: 'place:devices-list', times: 0, failed: 0 };

    assert.equal((await say(from.map(way => ({ ...place, place: way })))).body.kept, from.length);
    assert.equal((await say([{ ...place, what: 'tab:devices-screen', place: 'bar' }])).body.kept, 1);
    assert.equal((await say([{ ...place, what: 'place:devices-list:secret', place: 'rail' }])).body.kept, 0);

    assert.equal(await kept(), 5);
    assert.equal(onDisk('secret'), false);
    assert.equal(onDisk('open:file'), true);

    await send('PUT', 'api/tracking', { uses: false });
    assert.equal(await kept(), 0, 'off deletes it');
    assert.equal(onDisk('open:file'), false, 'off the disk too');
    assert.deepEqual((await srv.api('api/uses')).body.uses, []);
  } finally {
    await srv.stop();
  }
});

test('the server’s own: where a yes came from, and how many chats ask, work and are ready', async () => {
  const dir = tmpDir('peix-uses-own-');
  const cwd = tmpDir('peix-uses-cwd-');
  const claudeDir = join(dir, 'claude');

  const {
    chats: [chat, , old],
  } = makeFixture(claudeDir, [
    { cwd, title: 'Refunds', prompt: 'look', reply: 'On it.' },
    { cwd, title: 'Ledger', prompt: 'look', reply: 'Done.', at: new Date(Date.now() - 3_600_000) },
    { cwd, title: 'Fees', prompt: 'look', reply: 'Done.', at: new Date(Date.now() - 3 * 86_400_000) },
  ]);

  assert.ok(old);
  const srv = await startTestServer({ claudeDir, fake: true, env: { COUNT_NOW_MS: '200', REGISTRY_POLL_MS: '300' } });

  const uses = async () =>
    Object.fromEntries((await srv.api('api/uses')).body.uses.map(({ what, times }) => [what, times]));

  const summary = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);
  const until = (what, holds) => waitFor(async () => (one => holds(one) && one)(await summary()), { what });

  const asks = async () => {
    const lines = replyLines({ id: chat.id, cwd, text: 'It is ready.\n\nShould I open the PR?', at: new Date() });

    appendFileSync(chat.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
    return until('it asks', session => session.closing);
  };

  const answered = () => until('answered', session => !session.closing && session.status === 'idle');

  try {
    const { body } = await srv.post(`api/sessions/${chat.id}/terminal`, {});

    await until('its claude', session => session.alive);
    await asks();
    await sleep(500);
    assert.deepEqual(await uses(), {}, 'off: nothing');

    await srv.api('api/tracking', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uses: true }),
    });

    const now = await waitFor(async () => (one => one['now:samples'] >= 3 && one)(await uses()), {
      what: 'three looks',
    });

    assert.equal(now['now:asking'], now['now:samples'], 'the one that asks');
    assert.equal(now['now:ready'], now['now:samples'], 'one ready, and not the one of days ago');
    assert.equal(now['now:clauding'], undefined);

    const { lastReplyAt: at } = await summary();

    assert.equal((await srv.post(`api/sessions/${chat.id}/say`, { text: 'yes', at, by: 'foot' })).status, 200);
    await answered();
    assert.equal((await uses())['yes:foot'], 1);

    await asks();
    const { lastReplyAt: second } = await summary();

    assert.equal((await srv.post(`api/sessions/${chat.id}/say`, { text: 'yes', at: second, by: 'fish' })).status, 200);
    await answered();
    assert.equal((await uses())['yes:fish'], 1);

    await asks();
    const ws = new WebSocket(srv.ws(`api/terminals/${body.terminal.id}/ws`));

    await new Promise(done => ws.addEventListener('open', done, { once: true }));
    ws.send(JSON.stringify({ t: 'in', d: 'yes\r' }));
    await answered();
    ws.close();

    await asks();
    const { lastReplyAt } = await summary();

    await srv.post(`api/sessions/${chat.id}/say`, { text: 'not yet', at: lastReplyAt, by: 'secret' });
    await answered();
    const { 'yes:foot': foot, 'yes:fish': fish, 'yes:typed': typed, ...rest } = await uses();

    assert.deepEqual([foot, fish, typed], [1, 1, 1], 'no yes, none counted');
    assert.ok(!Object.keys(rest).some(what => !what.startsWith('now:')), 'and nothing else');
    assert.equal((await srv.api('api/tracking')).body.kept.uses, 3, 'the looks are not presses');
  } finally {
    await srv.stop();
  }
});

test('a yes that cannot be counted is in the chat all the same', async () => {
  const dir = tmpDir('peix-uses-lock-');
  const cwd = tmpDir('peix-uses-cwd-');
  const claudeDir = join(dir, 'claude');
  const { chats } = makeFixture(claudeDir, [{ cwd, title: 'Refunds', prompt: 'look', reply: 'Should I open the PR?' }]);
  const [{ id, file }] = chats;
  const srv = await startTestServer({ dir, keep: true, claudeDir, env: { COUNT_NOW_MS: '600000' } });
  const other = new DatabaseSync(join(dir, 'db', 'board.db'));

  try {
    await srv.api('api/tracking', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uses: true }),
    });

    other.exec('BEGIN IMMEDIATE'); // no other may write
    const line = { type: 'user', uuid: randomUUID(), sessionId: id, cwd, timestamp: new Date().toISOString() };

    appendFileSync(file, `${JSON.stringify({ ...line, message: { role: 'user', content: 'yes' } })}\n`);
    await waitFor(() => /not counted|could not be folded/.test(srv.logText()), { what: 'the count refused' });
    const { sessions } = (await srv.api('api/sessions')).body;

    assert.equal(sessions.find(session => session.id === id).lastPrompt, 'yes');
    assert.match(srv.logText(), /a use not counted — database is locked/);
  } finally {
    other.close();
    await srv.stop();
  }
});
