// A plugin's run (runInTab; lib/termhold.mjs RUN_SH): its command in a tab of its own, in the shell's environment and
// never its argv. Its end is said (`ran`): ended well, the shell ends with it; failed, a shell stays on its output. The
// same run asked again while it runs is the one shown, never a second; a run is never the chat's zsh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { makeFixture } from '../scripts/fixture.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

test('a run: in a tab of its own, its end said', { timeout: 90_000 }, async () => {
  const cwd = realpathSync(tmpDir('peix-run-'));

  const {
    chats: [chat],
    dir: claudeDir,
  } = makeFixture(tmpDir('peix-runfx-'), [{ cwd, prompt: 'hi', reply: 'Hi.' }]);

  const srv = await startTestServer({ claudeDir });

  const run = (command, title) =>
    srv.post(`api/sessions/${chat.id}/shell`, { cols: 90, rows: 24, run: command, title });

  const terminal = async id =>
    (await srv.api('api/terminals')).body.terminals.find(candidate => candidate.id === id) || null;

  try {
    assert.equal((await run('  \u0007 ', 'Nothing')).status, 400, 'no command, no run');

    const fine = await run('echo acme-$((40 + 2))', 'Acme\nfine');

    assert.equal(fine.status, 201, JSON.stringify(fine.body));
    assert.equal(fine.body.terminal.run, 'Acme fine', 'its title, on one line');
    assert.equal(fine.body.terminal.shell, true);

    const ended = await waitFor(
      async () => {
        const now = await terminal(fine.body.terminal.id);

        return now?.exited != null ? now : null;
      },
      { what: 'the fine run ended' },
    );

    assert.equal(ended.ran, 0, 'its end said');
    assert.equal(ended.exited, 0, 'its shell ended with it');

    const held = await run('sleep 30 # acme-held', 'Held');

    assert.equal(held.status, 201);
    const again = await run('sleep 30 # acme-held', 'Held');

    assert.equal(again.status, 200, 'the same run, while it runs: shown again');
    assert.equal(again.body.terminal.id, held.body.terminal.id);
    const pid = (await waitFor(async () => (await terminal(held.body.terminal.id))?.pid || null)).toString();
    const argv = execFileSync('ps', ['-o', 'args=', '-p', pid], { encoding: 'utf8' });

    assert.ok(!argv.includes('acme-held'), `the command is no argument of its shell: ${argv}`);

    const zsh = await srv.post(`api/sessions/${chat.id}/shell`, { cols: 90, rows: 24 });

    assert.equal(zsh.status, 201, 'a run is never the chat’s zsh: one started beside it');
    assert.notEqual(zsh.body.terminal.id, held.body.terminal.id);

    const failed = await run('echo acme-failing; (exit 3)', 'Failing');
    const ws = new WebSocket(srv.ws(`api/terminals/${failed.body.terminal.id}/ws`));
    let screen = '';

    ws.binaryType = 'arraybuffer';

    ws.addEventListener('message', event => {
      if (typeof event.data !== 'string') screen += Buffer.from(event.data).toString('utf8');
    });

    const said = await waitFor(
      async () => {
        const now = await terminal(failed.body.terminal.id);

        return now?.ran != null ? now : null;
      },
      { what: 'the failed run said' },
    );

    assert.equal(said.ran, 3, 'its code');
    assert.equal(said.exited, null, 'a shell stays on its output');

    await waitFor(() => (/acme-failing/.test(screen) && /exit 3/.test(screen)) || null, {
      what: 'its output and code',
    });

    ws.close();
  } finally {
    await srv.stop();
  }
});
