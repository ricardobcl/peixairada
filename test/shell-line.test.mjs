// A command the board types into a zsh goes only onto a line of its own (2026-12-20; lib/termhold.mjs lineBusy,
// server/terminals/socket.mjs typeInto): the holder cannot read zsh's line editor, but it saw every key since the last
// ⏎ or ⌃C, and knows what holds the PTY's foreground. A second command typed after one left unrun is refused, as is one
// typed while a program runs there. The page then opens a fresh zsh (typeInShell; plugin-hooks.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { makeFixture } from '../scripts/fixture.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

test('typing into a zsh: only onto a line of its own', { timeout: 60_000 }, async () => {
  const cwd = realpathSync(tmpDir('peix-line-'));

  const {
    chats: [chat],
    dir: claudeDir,
  } = makeFixture(tmpDir('peix-linefx-'), [{ cwd, prompt: 'hi', reply: 'Hi.' }]);

  const srv = await startTestServer({ claudeDir });

  try {
    // wide enough for any machine's prompt (2026-12-21): after a long name in it what is typed wraps, and a command cut in
    // two by the shell's own line break is not found on the screen
    const started = await srv.post(`api/sessions/${chat.id}/shell`, { cols: 220, rows: 24 });

    assert.equal(started.status, 201, JSON.stringify(started.body));
    const ws = new WebSocket(srv.ws(`api/terminals/${started.body.terminal.id}/ws`));
    const answers = new Map();
    let screen = '';

    ws.binaryType = 'arraybuffer';

    ws.addEventListener('message', event => {
      if (typeof event.data !== 'string') return (screen += Buffer.from(event.data).toString('utf8'));
      const message = JSON.parse(event.data);

      if (message.t === 'typed') answers.set(message.n, message.why);
    });

    await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
    let serial = 0;

    const type = async text => {
      const number = ++serial;

      ws.send(JSON.stringify({ t: 'type', d: text, n: number }));
      return (await waitFor(() => (answers.has(number) ? { why: answers.get(number) } : null), { what: `${number}` }))
        .why;
    };

    const keys = text => ws.send(JSON.stringify({ t: 'in', d: text }));

    await waitFor(async () => (await type('echo acme-one')) === null, { what: 'the first, once its rc is done' });
    assert.match(await type('echo acme-two'), /typed on its line, unrun/, 'never joined onto one unrun');
    keys('\r');
    await waitFor(() => /acme-one\r?\n(?!.*acme-two)/s.test(screen) || null, { what: 'the first run alone' });
    assert.equal(await type('sleep 5'), null, 'after ⏎, a line of its own again');
    keys('\r');
    await waitFor(() => /sleep 5[^\n]*\n/.test(screen) || null, { what: 'the sleep run' });
    await waitFor(async () => /sleep is running/.test((await type('echo acme-three')) || ''), { what: 'refused' });
    keys('\x03'); // ⌃C: the sleep ended, the line a new one
    await waitFor(async () => (await type('echo acme-four')) === null, { what: 'free again' });
    assert.ok(!screen.includes('acme-two'), 'nothing refused reached the zsh');
    ws.close();
  } finally {
    await srv.stop();
  }
});
