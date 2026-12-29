// A long chat opened (transcript/open.mjs): its end answers at once, the whole of it takes the board's place once read,
// and an `entries` event says how the end's numbers stand in it — with what was written meanwhile, and no alert twice.
// What a path in its words is waits for the whole: the files its tools were given further up are part of the answer.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { chatLines, makeFixture, prLinkLine, replyLines, takenInLine, toolLines } from '../scripts/fixture.mjs';

const cwd = '/Users/test/repo-a';
const HOUR = 3_600_000;
const PR = 'https://github.com/acme/widgets/pull/7';
const TURNS = 3000;

/** A chat whose every line is wide: about 12 MB, the PR it is about named in the middle of it alone. */
const turns = (id, wide = 700) =>
  Array.from({ length: TURNS }, (_, turn) => [
    ...chatLines({
      id,
      cwd,
      at: new Date(Date.now() - 40 * HOUR + turn * 30_000),
      prompt: `Question ${turn}`,
      reply: `Reply ${turn}. ${'wide '.repeat(wide)}`,
    }),
    ...(turn === 1000 ? [prLinkLine({ id, url: PR, at: new Date(Date.now() - 40 * HOUR + turn * 30_000) })] : []),
  ]).flat();

const asText = lines => lines.map(line => `${JSON.stringify(line)}\n`).join('');

/** The stream's events as they come, handed back once its snapshot is in. */
async function stream(srv) {
  const res = await fetch(`${srv.url}events?key=${srv.key}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const got = [];
  const { promise, resolve } = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers());

  (async () => {
    for (let buf = ''; ;) {
      const { value, done } = await reader.read();

      if (done) break;
      const parts = (buf + dec.decode(value, { stream: true })).split('\n\n');

      buf = parts.pop();

      for (const part of parts) {
        const match = /^event: (\w+)\ndata: (.*)$/s.exec(part);

        if (match) got.push({ event: match[1], data: JSON.parse(match[2]) });
        if (match?.[1] === 'snapshot') resolve();
      }
    }
  })().catch(() => {}); // cancelled at the test's end

  await promise;
  return { got, of: name => got.filter(one => one.event === name).map(one => one.data), stop: () => reader.cancel() };
}

const longChat = (lines = turns) => {
  const fx = makeFixture(tmpDir('peix-fx-'), [{ cwd, title: 'Long', prompt: 'Start', reply: 'Started.', lines }]);

  return { fx, chat: fx.chats[0] };
};

test('what GitHub says of a PR while its long chat is read is on the chat read whole (2026-12-26)', async () => {
  const { indexFile, sessions, setPrInfo } = await import('../server.mjs');
  const { openChat } = await import('../server/transcript/open.mjs');
  const { chat } = longChat();
  const was = indexFile(chat.file);
  const { rest } = openChat(was);

  // a slice of 1 MB a turn of the loop: past the PR, which is a third of the way in, and well before the end
  for (let slice = 0; slice < 7; slice++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(sessions.get(chat.id), was, 'being read');
  setPrInfo(PR, 'merged', 'Merged meanwhile');
  const whole = await rest;

  assert.equal(sessions.get(chat.id), whole);
  assert.deepEqual([whole.prs[0].state, whole.prs[0].title], ['merged', 'Merged meanwhile']);
});

test('a long chat’s end answers at once, and its numbers are told in the whole', { timeout: 60_000 }, async () => {
  const { fx, chat } = longChat();
  const srv = await startTestServer({ claudeDir: fx.dir, env: { OPEN_BYTES: '200000' } });

  try {
    const base = `api/sessions/${chat.id}`;
    const feed = await stream(srv);
    const first = (await srv.api(`${base}/messages`)).body;

    assert.equal(first.more, true, 'the end alone');
    assert.ok(first.entries.length >= 30 && first.entries.length < 200, `${first.entries.length} entries`);
    assert.equal(first.upto, first.entries.length);
    assert.match(first.entries.at(-1).text, new RegExp(`^Reply ${TURNS - 1}\\.`));

    const told = await waitFor(() => feed.of('entries')[0], { what: 'the whole read' });
    const whole = (await srv.api(`${base}/messages`)).body;

    assert.equal(whole.more, undefined);
    assert.equal(whole.session.loaded, true);
    assert.equal(whole.entries.length, 800);
    assert.deepEqual([told.was, told.gen, told.entries.length], [first.gen, whole.gen, 0]);
    assert.deepEqual([first.upto + told.by, told.from], [whole.upto, whole.upto - 800]);
    assert.deepEqual(whole.entries.slice(-first.entries.length), first.entries, 'the same entries');

    const older = (await srv.api(`${base}/entries?from=${told.from}&to=${whole.upto - first.entries.length}`)).body;

    assert.equal(older.gen, whole.gen);
    assert.deepEqual([...older.entries, ...first.entries], whole.entries, 'the rest goes on top');

    assert.ok(
      whole.session.prs.some(pr => pr.url === PR),
      'and a PR named in the middle of it is the chat’s',
    );

    feed.stop();
  } finally {
    await srv.stop();
  }
});

test('the rest is answered while a long chat is read whole', { timeout: 60_000 }, async () => {
  const { fx, chat } = longChat(id => turns(id, 2500)); // some 40 slices of it
  const srv = await startTestServer({ claudeDir: fx.dir, env: { OPEN_BYTES: '200000' } });

  try {
    const feed = await stream(srv);
    let answers = 0;

    await srv.api(`api/sessions/${chat.id}/messages`);
    for (; !feed.of('entries').length; answers++) await srv.api('api/alive');
    assert.ok(answers >= 5, `${answers} answers meanwhile`);
    feed.stop();
  } finally {
    await srv.stop();
  }
});

test('of long chats opened in a row, the one opened last is read next', { timeout: 90_000 }, async context => {
  const names = ['One', 'Two', 'Three', 'Four'];

  const fx = makeFixture(
    tmpDir('peix-fx-'),
    names.map(title => ({ cwd, title, prompt: 'Start', reply: 'Started.', lines: turns })),
  );

  const srv = await startTestServer({ claudeDir: fx.dir, env: { OPEN_BYTES: '200000' } });

  try {
    const feed = await stream(srv);
    const [one, two, three, four] = fx.chats;

    for (const { id } of [one, two, three, four, three]) await srv.api(`api/sessions/${id}/messages`);

    if (feed.of('entries').length) {
      return context.skip('the first was read before the last was opened: too slow a machine');
    }

    // 12 MB each, and a slow runner took over 15 s for the four: a wait of its own for each
    for (const nth of names.keys()) {
      await waitFor(() => feed.of('entries').length > nth, { what: `${nth + 1} of the four read whole` });
    }

    assert.deepEqual(
      feed.of('entries').map(told => names[fx.chats.findIndex(chat => chat.id === told.sessionId)]),
      ['One', 'Three', 'Four', 'Two'],
      'the one begun, then the last looked at',
    );

    feed.stop();
  } finally {
    await srv.stop();
  }
});

test('how long a turn took is not counted from where a long chat’s end begins', { timeout: 60_000 }, async () => {
  const start = Date.now() - 3 * HOUR;
  const at = minute => new Date(start + minute * 60_000);

  // two hours of calls, a word of yours taken in near their end, and one reply
  const lines = id => [
    ...chatLines({ id, cwd, prompt: 'Now the big one', reply: 'x', at: at(0) }).slice(0, 1),
    ...Array.from({ length: 240 }, (_, call) => [
      ...toolLines({
        id,
        cwd,
        name: 'Bash',
        input: { command: 'npm test', description: `Run ${call}` },
        result: 'wide '.repeat(5000),
        at: at(call / 2),
      }),
      ...(call === 238 ? [takenInLine({ id, cwd, text: 'And the other', at: at(119.1) })] : []),
    ]).flat(),
    ...replyLines({ id, cwd, text: 'All of it done.', at: at(121) }),
  ];

  const fx = makeFixture(tmpDir('peix-fx-'), [{ cwd, title: 'Long turn', prompt: 'Start', reply: 'Started.', lines }]);
  const srv = await startTestServer({ claudeDir: fx.dir, env: { OPEN_BYTES: '200000' } });

  try {
    const base = `api/sessions/${fx.chats[0].id}`;
    const feed = await stream(srv);
    const first = (await srv.api(`${base}/messages`)).body;
    const at = first.entries.findIndex(entry => entry.turnEnd);

    assert.equal(first.more, true);
    assert.ok(first.entries.some(entry => entry.text === 'And the other'));
    assert.equal(first.entries[at].worked, undefined, 'its start is further up: nothing said');
    const told = await waitFor(() => feed.of('entries')[0], { what: 'the whole read' });
    const whole = (await srv.api(`${base}/messages`)).body;

    const { worked } = whole.entries.at(-1);

    assert.ok(worked > 2 * HOUR, `${worked}`);
    assert.deepEqual(told.worked, { at, ms: worked }, 'said once it is known');
    feed.stop();
  } finally {
    await srv.stop();
  }
});

test('what is written while a long chat is read is on the page once', { timeout: 60_000 }, async () => {
  const { fx, chat } = longChat();
  const srv = await startTestServer({ claudeDir: fx.dir, env: { OPEN_BYTES: '200000' } });

  try {
    const base = `api/sessions/${chat.id}`;
    const feed = await stream(srv);
    const opened = srv.api(`${base}/messages`);
    const said = Array.from({ length: 12 }, (_, index) => `Meanwhile ${index}`);

    for (const text of said) {
      appendFileSync(chat.file, asText(replyLines({ id: chat.id, cwd, text })));
      await new Promise(resolve => setTimeout(resolve, 15));
    }

    const first = (await opened).body;

    assert.equal(first.more, true);

    // as the page takes them (mergeEntries): renumbered once, then only what is past what it has
    let { gen, upto } = first;
    const entries = [...first.entries];

    await waitFor(() => feed.of('entries').at(-1)?.entries.at(-1)?.text === said.at(-1), { what: 'the last reply' });

    for (const batch of feed.of('entries')) {
      if (batch.was === gen) [gen, upto] = [batch.gen, upto + batch.by];
      assert.equal(batch.gen, gen, 'no reading unheard of');
      const from = batch.upto - batch.entries.length;

      assert.ok(from <= upto, 'no gap');
      entries.push(...batch.entries.slice(upto - from));
      upto = Math.max(upto, batch.upto);
    }

    const now = (await srv.api(`${base}/messages`)).body;

    assert.deepEqual([gen, upto], [now.gen, now.upto]);
    assert.deepEqual(entries, now.entries.slice(-entries.length));

    assert.deepEqual(
      entries.slice(-12).map(entry => entry.text),
      said,
    );

    feed.stop();
  } finally {
    await srv.stop();
  }
});

test(
  'a file its tools wrote early on is found, and shown, while the chat is still being read',
  { timeout: 60_000 },
  async () => {
    const [folder, away] = [realpathSync(tmpDir('peix-long-')), realpathSync(tmpDir('peix-away-'))];
    const notes = join(away, 'notes.txt');

    writeFileSync(notes, 'the notes\n');

    const { chats, dir } = makeFixture(tmpDir('peix-fx-'), [
      {
        cwd: folder,
        title: 'Long',
        prompt: 'Start',
        reply: 'Started.',
        at: new Date(Date.now() - 41 * HOUR),
        lines: id => [
          ...toolLines({
            id,
            cwd: folder,
            name: 'Write',
            input: { file_path: notes, content: 'the notes' },
            result: 'written',
            at: new Date(Date.now() - 40.5 * HOUR),
          }),
          ...turns(id),
        ],
      },
    ]);

    const srv = await startTestServer({ claudeDir: dir, env: { OPEN_BYTES: '200000' } });

    try {
      const base = `api/sessions/${chats[0].id}`;

      assert.equal((await srv.api(`${base}/messages`)).body.more, true, 'the end alone');

      const [said, file] = await Promise.all([
        srv.post(`${base}/paths`, { words: ['notes.txt'] }),
        srv.api(`${base}/file?path=${encodeURIComponent(notes)}`),
      ]);

      assert.deepEqual(said.body.answers, [{ kind: 'file', path: notes }]);
      assert.equal(file.status, 200, JSON.stringify(file.body));
    } finally {
      await srv.stop();
    }
  },
);

test('a long chat written anew while it is read is asked for again', { timeout: 60_000 }, async () => {
  const { fx, chat } = longChat();
  const srv = await startTestServer({ claudeDir: fx.dir, env: { OPEN_BYTES: '200000' } });

  try {
    const base = `api/sessions/${chat.id}`;
    const feed = await stream(srv);
    const first = (await srv.api(`${base}/messages`)).body;

    writeFileSync(chat.file, asText(chatLines({ id: chat.id, cwd, prompt: 'anew', reply: 'done', at: new Date() })));

    const last = await waitFor(
      async () => {
        const { body } = await srv.api(`${base}/messages`);

        return body.entries.length === 2 && body;
      },
      { what: 'the new file' },
    );

    assert.deepEqual(
      last.entries.map(entry => entry.text),
      ['anew', 'done'],
    );

    assert.ok(last.gen > first.gen, 'another reading: the page’s numbers are no use');
    feed.stop();
  } finally {
    await srv.stop();
  }
});
