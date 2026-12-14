// A zsh closed from its tab (2026-12-14): its end held UNDO_CLOSE_MS for the tab's Undo, hidden from the chat meanwhile
// (`closing`), brought back by …/keep, ended when the time is up — and then too late to keep. ⌥⌘T meanwhile is never
// answered with the closing one; a plain DELETE ends a zsh at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture } from '../scripts/fixture.mjs';

test(
  'a zsh closed from its tab is held for its Undo, kept by keep, ended when the time is up',
  { timeout: 40_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const chat = fx.chats[1];
    const srv = await startTestServer({ claudeDir: fx.dir, fake: true, env: { UNDO_CLOSE_MS: '1500' } });

    try {
      const shell = async fresh =>
        (await srv.post(`api/sessions/${chat.id}/shell`, { cols: 80, rows: 24, fresh })).body.terminal;

      const shells = async () =>
        (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id).shells;

      const of = async id => (await shells()).find(term => term.id === id);
      const one = await shell(false);

      const closed = await srv.api(`api/terminals/${one.id}?undo=1`, { method: 'DELETE' });

      assert.equal(closed.status, 200);
      assert.ok(closed.body.closing > Date.now(), `held, saying when it ends: ${JSON.stringify(closed.body)}`);
      const held = await of(one.id);

      assert.ok(held.closing && held.exited === null, 'hidden from the chat, still running');
      const other = await shell(false);

      assert.notEqual(other.id, one.id, '⌥⌘T meanwhile: a zsh of its own, never the closing one');

      const kept = await srv.post(`api/terminals/${one.id}/keep`, {});

      assert.equal(kept.status, 200);
      assert.equal(kept.body.terminal.closing, null, 'kept: up again');
      await sleep(2000);
      assert.equal((await of(one.id)).exited, null, 'still running past the hold');

      // closed again and left: it ends when the time is up, and keep is too late then
      await srv.api(`api/terminals/${one.id}?undo=1`, { method: 'DELETE' });
      await waitFor(async () => (await of(one.id))?.exited != null, { what: 'the held zsh ending' });
      assert.equal((await srv.post(`api/terminals/${one.id}/keep`, {})).status, 409, 'too late to keep');

      // a plain DELETE, at once
      await srv.api(`api/terminals/${other.id}`, { method: 'DELETE' });

      await waitFor(async () => (await of(other.id))?.exited != null, {
        what: 'the other ending at once',
        timeout: 1200,
      });
    } finally {
      await srv.stop();
    }
  },
);
