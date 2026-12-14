// Delete from the board (2026-11-04): any chat, whatever it is doing. Its claude ends, its transcript stays where it is, and it
// is off the list and every count until a word in it, a claude started on it, a resume or {undo}.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture } from '../scripts/fixture.mjs';

const chatOf = async (srv, id) => (await srv.api('api/sessions')).body.sessions.find(session => session.id === id);

const start = pid =>
  execFileSync('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], {
    encoding: 'utf8',
    env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' },
  }).trim();

/** A claude live outside the board, as far as the registry says. */
function elsewhere(fx, chat, more = {}) {
  const claude = spawn('sleep', ['60'], { stdio: 'ignore' });

  writeFileSync(
    join(fx.dir, 'sessions', `${claude.pid}.json`),
    JSON.stringify({
      pid: claude.pid,
      sessionId: chat.id,
      cwd: chat.cwd,
      startedAt: Date.now(),
      procStart: start(claude.pid),
      kind: 'interactive',
      entrypoint: 'cli',
      status: 'idle',
      statusUpdatedAt: Date.now(),
      ...more,
    }),
  );

  return claude;
}

const word = (chat, text = 'and one more thing') =>
  appendFileSync(
    chat.file,
    `${JSON.stringify({
      parentUuid: null,
      isSidechain: false,
      type: 'user',
      uuid: randomUUID(),
      timestamp: new Date(Date.now() + 1000).toISOString(),
      cwd: chat.cwd,
      sessionId: chat.id,
      message: { role: 'user', content: text },
    })}\n`,
  );

test(
  'deleted: off the board for good across a restart, its transcript untouched, in no count; {undo} puts it back',
  { timeout: 40_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });

    const chat = fx.chats[1];
    const was = readFileSync(chat.file, 'utf8');

    const srv = await startTestServer({ claudeDir: fx.dir, fake: true });

    try {
      const response = await srv.post(`api/sessions/${chat.id}/remove`, {});

      assert.equal(response.status, 200, JSON.stringify(response.body));
      const session = await chatOf(srv, chat.id);

      assert.deepEqual(
        [session.removed, session.done, session.forGood],
        [true, true, true],
        'a tick for good, and off the list',
      );

      assert.equal(readFileSync(chat.file, 'utf8'), was, 'nothing under the transcripts is touched');
      assert.ok(existsSync(chat.file));
      const today = (await srv.api(`api/today?since=${Date.now() - 7 * 86_400_000}`)).body;

      assert.ok(!JSON.stringify(today).includes(chat.id), 'nor is it in the day');
      await srv.restart();
      assert.equal((await chatOf(srv, chat.id)).removed, true, 'a restart keeps it off');

      assert.deepEqual((await srv.post(`api/sessions/${chat.id}/remove`, { undo: true })).body, {
        ok: true,
        removed: false,
      });

      const back = await chatOf(srv, chat.id);

      assert.deepEqual(
        [back.removed, back.done, back.forGood],
        [false, false, false],
        'put back as a chat with no tick',
      );

      assert.equal((await srv.post('api/sessions/nope/remove', {})).status, 404);
    } finally {
      await srv.stop();
    }
  },
);

test(
  'whatever it is doing: its drawer and a claude elsewhere end, its question or turn with them, and what they write does not bring it back',
  { timeout: 40_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const [first, second] = fx.chats;
    const srv = await startTestServer({ claudeDir: fx.dir, fake: true });
    let asker;

    try {
      // a drawer's claude, and its zsh
      const drawer = await srv.post(`api/sessions/${second.id}/terminal`, { cols: 90, rows: 24 });

      assert.equal(drawer.status, 201);
      await waitFor(async () => (await chatOf(srv, second.id))?.alive, { what: 'the drawer up' });
      const zsh = await srv.post(`api/sessions/${second.id}/shell`, { cols: 90, rows: 24 });
      const pid = (await chatOf(srv, second.id)).live.pid;
      const response = await srv.post(`api/sessions/${second.id}/remove`, {});

      assert.equal(response.status, 200, JSON.stringify(response.body));
      assert.equal(response.body.removed, true);

      await waitFor(
        async () => {
          const session = await chatOf(srv, second.id);

          return !session.alive && session.terminal?.exited != null && session.removed;
        },
        { what: 'its claude ended, the chat still off' },
      );

      assert.throws(() => process.kill(pid, 0), 'its claude is gone');

      if (zsh.status < 300) {
        await waitFor(
          async () =>
            (await srv.api('api/terminals')).body.terminals.find(term => term.id === zsh.body.terminal.id)?.exited !=
              null || !(await srv.api('api/terminals')).body.terminals.some(term => term.id === zsh.body.terminal.id),
          { what: 'its zsh ended' },
        );
      }

      // a claude elsewhere, asking
      asker = elsewhere(fx, first, { status: 'waiting', waitingFor: 'input needed' });
      await waitFor(async () => (await chatOf(srv, first.id))?.status === 'needs-input', { what: 'the chat asking' });
      const askerResponse = await srv.post(`api/sessions/${first.id}/remove`, {});

      assert.equal(askerResponse.status, 200, JSON.stringify(askerResponse.body));
      await waitFor(() => asker.exitCode !== null || asker.signalCode, { what: 'the claude elsewhere ended' });
      assert.equal((await chatOf(srv, first.id)).removed, true);
    } finally {
      try {
        asker?.kill();
      } catch {
        // cleanup: never over the test's own failure
      }

      await srv.stop();
    }
  },
);

test('a word in it, a claude started on it or a resume brings it back', { timeout: 40_000 }, async () => {
  const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
  const [first, second] = fx.chats;
  const srv = await startTestServer({ claudeDir: fx.dir, fake: true });
  let later;

  try {
    await srv.post(`api/sessions/${first.id}/remove`, {});
    await srv.post(`api/sessions/${second.id}/remove`, {});
    word(first);

    await waitFor(
      async () => {
        const session = await chatOf(srv, first.id);

        return !session.removed && !session.done;
      },
      { what: 'a word bringing it back' },
    );

    later = elsewhere(fx, second);

    await waitFor(
      async () => {
        const session = await chatOf(srv, second.id);

        return session.alive && !session.removed && !session.done;
      },
      { what: 'a claude started on it bringing it back' },
    );

    later.kill();
    await waitFor(async () => !(await chatOf(srv, second.id)).alive, { what: 'that claude gone' });
    await srv.post(`api/sessions/${second.id}/remove`, {});
    assert.equal((await chatOf(srv, second.id)).removed, true);
    const drawer = await srv.post(`api/sessions/${second.id}/terminal`, { cols: 90, rows: 24 });

    assert.equal(drawer.status, 201, JSON.stringify(drawer.body));
    assert.equal((await chatOf(srv, second.id)).removed, false, 'a resume is the plainest way of asking for it back');
  } finally {
    try {
      later?.kill();
    } catch {
      // cleanup: never over the test's own failure
    }

    await srv.stop();
  }
});

test('vim with unsaved work is not killed over them: the chat stays, and says why', { timeout: 40_000 }, async () => {
  const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
  const chat = fx.chats[1];
  const srv = await startTestServer({ claudeDir: fx.dir, fake: true, env: { FAKE_VIM_DIRTY: '1' } });

  try {
    const vim = await srv.post(`api/sessions/${chat.id}/shell`, { cols: 90, rows: 24, vim: true, dir: chat.cwd });

    assert.ok(vim.status < 300, JSON.stringify(vim.body));
    const response = await srv.post(`api/sessions/${chat.id}/remove`, {});

    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.match(response.body.error, /vim has unsaved work/);
    const session = await chatOf(srv, chat.id);

    assert.deepEqual([session.removed, session.done], [false, false], 'back on the board');

    assert.ok(
      (await srv.api('api/terminals')).body.terminals.some(
        term => term.id === vim.body.terminal.id && term.exited === null,
      ),
      'vim still up',
    );
  } finally {
    await srv.stop();
  }
});

test(
  "a registry file whose pid is not its own name's is no claude (2026-11-27): the chat is not live, and deleting it signals no one",
  { timeout: 40_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const [first] = fx.chats;

    const host = spawn('sleep', ['60'], { stdio: 'ignore' });
    const other = spawn('sleep', ['60'], { stdio: 'ignore' });

    // <host>.json naming another process, its start as ps gives it: what endClaude checks, so only the name can tell.
    // -1 the same way (every process of yours), which is not run here: it is the same check
    writeFileSync(
      join(fx.dir, 'sessions', `${host.pid}.json`),
      JSON.stringify({
        pid: other.pid,
        sessionId: first.id,
        cwd: first.cwd,
        startedAt: Date.now(),
        procStart: start(other.pid),
        kind: 'interactive',
        entrypoint: 'cli',
        status: 'idle',
        statusUpdatedAt: Date.now(),
      }),
    );

    const srv = await startTestServer({ claudeDir: fx.dir, fake: true });

    try {
      await new Promise(resolve => setTimeout(resolve, 3000)); // two registry polls
      assert.equal((await chatOf(srv, first.id)).alive, false, 'no claude of the chat');
      const response = await srv.post(`api/sessions/${first.id}/remove`, {});

      assert.equal(response.status, 200, JSON.stringify(response.body));
      await new Promise(res => setTimeout(res, 1000));
      assert.equal(other.exitCode ?? other.signalCode, null, 'the process it named lives on');
    } finally {
      host.kill();
      other.kill();
      await srv.stop();
    }
  },
);

test(
  'held, a delete can be taken back: nothing in it ends till the hold is over, and {undo} gives back the chat as it was',
  { timeout: 60_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const [first, second] = fx.chats;
    const srv = await startTestServer({ claudeDir: fx.dir, fake: true });
    const remove = (chat, body) => srv.post(`api/sessions/${chat.id}/remove`, body);
    const past = ms => new Promise(resolve => setTimeout(resolve, ms));

    const marks = async chat =>
      (({ removed, done, forGood, alive }) => ({ removed, done, forGood, alive }))(await chatOf(srv, chat.id));

    try {
      // a chat with its drawer up: off the board at once, its claude running on; taken back, it was never ended
      assert.equal((await srv.post(`api/sessions/${second.id}/terminal`, { cols: 90, rows: 24 })).status, 201);
      await waitFor(async () => (await chatOf(srv, second.id))?.alive, { what: 'the drawer up' });
      const { pid } = (await chatOf(srv, second.id)).live;

      assert.deepEqual((await remove(second, { hold: 1500 })).body, { ok: true, removed: true });
      assert.deepEqual(await marks(second), { removed: true, done: true, forGood: true, alive: true });
      await remove(second, { undo: true });
      assert.deepEqual(await marks(second), { removed: false, done: false, forGood: false, alive: true });
      await past(2500);
      assert.ok(process.kill(pid, 0), 'its claude never ended');
      assert.equal((await chatOf(srv, second.id)).removed, false);

      // what its claude writes in the hold does not bring it back; once over, the claude ends
      await remove(second, { hold: 1500 });

      appendFileSync(
        second.file,
        `${JSON.stringify({
          parentUuid: null,
          isSidechain: false,
          type: 'assistant',
          uuid: randomUUID(),
          timestamp: new Date(Date.now() + 500).toISOString(),
          cwd: second.cwd,
          sessionId: second.id,
          message: { role: 'assistant', content: [{ type: 'text', text: 'still at it' }], stop_reason: 'end_turn' },
        })}\n`,
      );

      await waitFor(async () => (await chatOf(srv, second.id)).lastReply?.includes('still at it'), {
        what: 'its last words read',
      });

      assert.equal((await chatOf(srv, second.id)).removed, true, 'still off the board');
      await waitFor(async () => !(await chatOf(srv, second.id)).alive, { what: 'its claude ended, the hold over' });
      assert.equal((await chatOf(srv, second.id)).removed, true);
      assert.throws(() => process.kill(pid, 0), 'gone');

      // a done chat taken back is done still; past the hold, put back with no tick as ever
      await srv.post(`api/sessions/${first.id}/done`, { done: true });
      await remove(first, { hold: 5000 });
      await remove(first, { undo: true });
      assert.deepEqual(await marks(first), { removed: false, done: true, forGood: false, alive: false });
      await remove(first, { undo: true });
      assert.equal((await chatOf(srv, first.id)).done, true, 'taken back twice, the same');

      // a word in it before the hold is over: back, as any word brings it
      await remove(first, { hold: 1500 });
      word(first);
      await waitFor(async () => !(await chatOf(srv, first.id)).removed, { what: 'a word bringing it back' });

      // resumed within the hold: back at once, and the claude it started is left alone when the hold would have ended
      await remove(first, { hold: 1500 });
      assert.equal((await srv.post(`api/sessions/${first.id}/terminal`, { cols: 90, rows: 24 })).status, 201);
      assert.equal((await chatOf(srv, first.id)).removed, false);
      await waitFor(async () => (await chatOf(srv, first.id)).alive, { what: 'resumed' });
      await past(2000);
      assert.equal((await chatOf(srv, first.id)).alive, true, 'left running');
    } finally {
      await srv.stop();
    }
  },
);

test(
  'held, then vim has unsaved work: the chat is back once the hold is over, and the pages are told why',
  { timeout: 40_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const chat = fx.chats[1];
    const srv = await startTestServer({ claudeDir: fx.dir, fake: true, env: { FAKE_VIM_DIRTY: '1' } });
    const stream = new AbortController();
    let said = '';

    try {
      const vim = await srv.post(`api/sessions/${chat.id}/shell`, { cols: 90, rows: 24, vim: true, dir: chat.cwd });

      assert.ok(vim.status < 300, JSON.stringify(vim.body));
      const events = await fetch(`${srv.url}events?key=${srv.key}`, { signal: stream.signal });

      (async () => {
        for await (const chunk of events.body) said += Buffer.from(chunk).toString();
      })().catch(() => {}); // aborted below

      assert.equal((await srv.post(`api/sessions/${chat.id}/remove`, { hold: 300 })).status, 200);
      await waitFor(() => /event: removefail\ndata: .*vim has unsaved work/.test(said), { what: 'the pages told' });
      assert.equal((await chatOf(srv, chat.id)).removed, false, 'back on the board');
    } finally {
      stream.abort();
      await srv.stop();
    }
  },
);
