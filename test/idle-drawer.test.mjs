// A drawer whose claude sits idle with no page on it is ended after DRAWER_IDLE_MS (2026-09-27: a week of chats had
// left 72 of them at 13 GB); one with a page attached stays, its window from when the page leaves, and so does one whose
// chat set itself to wake, or whose prompt holds words not sent. Fake claudes on a throwaway server with the window at 3 s and the registry poll at 1.2 s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { alive, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture, replyLines, toolLines } from '../scripts/fixture.mjs';

/** A page on a drawer. */
async function pageOn(srv, id) {
  const ws = new WebSocket(srv.ws(`api/terminals/${id}/ws`));

  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });

  return ws;
}

test(
  'an idle drawer with no page on it is ended after DRAWER_IDLE_MS; one with a page attached is not',
  { timeout: 40_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const srv = await startTestServer({ claudeDir: fx.dir, fake: true, env: { DRAWER_IDLE_MS: '3000' } });

    try {
      // A page on each until both are tied to their chats — a drawer not yet tied is judged by its own start, and a slow
      // shell had drawerA's ended before its fake registered (2026-10-03) — then drawerA's page leaves. Each page goes on as soon as
      // its drawer is there (2026-10-13: waiting for both, drawerA's sat alone while drawerB's holder was still starting — slow with
      // every test file spawning at once — and was ended before it was looked at).
      const start = async () => {
        const started = await srv.post('api/terminals', { cwd: process.cwd(), cols: 90, rows: 24 });

        assert.equal(started.status, 201, JSON.stringify(started.body));
        return /** @type {const} */ ([started, await pageOn(srv, started.body.terminal.id)]);
      };

      const [[drawerA, wa], [drawerB, ws]] = await Promise.all([start(), start()]);

      await waitFor(async () => (await srv.terminals()).filter(term => term.sessionId).length === 2, {
        what: 'both fakes registered and tied to their drawers',
      });

      wa.close();

      await waitFor(
        async () => (await srv.terminals()).find(term => term.id === drawerA.body.terminal.id)?.exited != null,
        {
          what: 'the drawer nobody looks at to be ended',
        },
      );

      assert.match(srv.logText(), /idle 0 h with no page on it — ending it \(chat /);
      const tb = (await srv.terminals()).find(term => term.id === drawerB.body.terminal.id);

      assert.equal(tb.exited, null, 'the one with a page attached runs on');
      assert.ok(alive(tb.pid));

      // its last word is older than the window by now: the window runs from the page leaving
      const left = Date.now();

      ws.close();

      await waitFor(
        async () => (await srv.terminals()).find(term => term.id === drawerB.body.terminal.id)?.exited != null,
        { what: 'the one the page left to be ended' },
      );

      assert.ok(Date.now() - left > 2900, `ended ${Date.now() - left} ms after its page left`);
    } finally {
      await srv.stop();
    }
  },
);

test('a chat that set itself to wake keeps its drawer', { timeout: 40_000 }, async () => {
  const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
  const srv = await startTestServer({ claudeDir: fx.dir, fake: true, env: { DRAWER_IDLE_MS: '3000' } });

  try {
    const start = async () => {
      const { id } = (await srv.post('api/terminals', { cwd: process.cwd(), cols: 90, rows: 24 })).body.terminal;
      const ws = await pageOn(srv, id);
      const now = async () => (await srv.terminals()).find(term => term.id === id);

      return { ws, now, chat: await waitFor(async () => (await now()).sessionId, { what: 'its chat' }) };
    };

    const [waking, plain] = await Promise.all([start(), start()]);
    const projects = join(fx.dir, 'projects');

    waking.ws.send(JSON.stringify({ t: 'in', d: 'check the release in two days' }));
    await new Promise(done => setTimeout(done, 200));
    waking.ws.send(JSON.stringify({ t: 'in', d: '\r' }));

    const file = await waitFor(
      () => readdirSync(projects, { recursive: true }).find(name => String(name).endsWith(`${waking.chat}.jsonl`)),
      { what: 'its transcript' },
    );

    const when = new Date(Date.now() + 49 * 3600_000);
    const cron = `${when.getMinutes()} ${when.getHours()} ${when.getDate()} ${when.getMonth() + 1} *`;
    const of = { id: waking.chat, cwd: process.cwd() };

    const lines = [
      ...toolLines({
        ...of,
        name: 'CronCreate',
        input: { cron, prompt: 'check the release', recurring: false },
        result: `Scheduled one-shot task ab12cd34 (${cron})`,
        toolUseResult: { id: 'ab12cd34', recurring: false },
      }),
      ...replyLines({ ...of, text: 'I will look again then.' }),
    ];

    appendFileSync(join(projects, String(file)), `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);

    await waitFor(
      async () =>
        (await srv.api('api/sessions')).body.sessions.find(session => session.id === waking.chat)?.wake?.kind ===
        'cron',
      { what: 'its wake-up' },
    );

    waking.ws.close();
    await new Promise(done => setTimeout(done, 1500));
    plain.ws.close();
    await waitFor(async () => (await plain.now())?.exited != null, { what: 'the other, left later, to be ended' });
    await new Promise(done => setTimeout(done, 1500)); // a look more
    assert.equal((await waking.now()).exited, null, 'the one that will wake runs on');
  } finally {
    await srv.stop();
  }
});

test('words typed and not sent keep a drawer, and go with none', { timeout: 40_000 }, async () => {
  const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
  const srv = await startTestServer({ claudeDir: fx.dir, fake: true, env: { DRAWER_IDLE_MS: '3000' } });

  try {
    const start = async () => {
      const { id } = (await srv.post('api/terminals', { cwd: process.cwd(), cols: 90, rows: 24 })).body.terminal;
      const ws = await pageOn(srv, id);
      const now = async () => (await srv.terminals()).find(term => term.id === id);

      await waitFor(async () => (await now()).sessionId, { what: 'its chat' });
      return { ws, now };
    };

    const [drafted, cleared] = await Promise.all([start(), start()]);

    const type = async (ws, keys) => {
      ws.send(JSON.stringify({ t: 'in', d: keys }));
      await new Promise(done => setTimeout(done, 200));
    };

    await Promise.all([type(drafted.ws, 'and then the two of'), type(cleared.ws, 'ab')]);
    await type(cleared.ws, '\x7f\x7f');
    drafted.ws.close();
    await new Promise(done => setTimeout(done, 1500));
    cleared.ws.close();

    await waitFor(async () => (await cleared.now())?.exited != null, {
      what: 'the one with nothing left in its prompt, left later, to be ended',
    });

    assert.equal((await drafted.now()).exited, null, 'the one with words in it runs on');
    await new Promise(done => setTimeout(done, 4000)); // a window more
    assert.equal((await drafted.now()).exited, null);

    const back = await pageOn(srv, (await drafted.now()).id);

    await type(back, '\r');
    back.close();
    await waitFor(async () => (await drafted.now())?.exited != null, { what: 'sent and answered, it is ended too' });
  } finally {
    await srv.stop();
  }
});
