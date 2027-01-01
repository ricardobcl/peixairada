// Whether a registry's process is still the one that wrote it is asked of ps. A ps that gives no answer is no word that a
// claude ended: the chat stays live, nothing is signalled, and it is asked again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { alive, ON_MAC, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture } from '../scripts/fixture.mjs';

test('ps gives no answer: a chat is live by its pid, till it does', { ...ON_MAC, timeout: 60_000 }, async () => {
  const dir = tmpDir('peix-ps-');
  const down = join(dir, 'down');
  const ps = join(dir, 'ps');
  const claudes = [spawn('/bin/sleep', ['60']), spawn('/bin/sleep', ['60'])];

  writeFileSync(ps, `#!/bin/sh\n[ -e '${down}' ] && kill -9 $$\nexec /bin/ps "$@"\n`);
  chmodSync(ps, 0o755);
  writeFileSync(down, '');

  const {
    chats: [live, gone],
  } = makeFixture(join(dir, 'claude'), [
    { cwd: dir, title: 'Live', prompt: 'a', reply: 'b', live: { pid: claudes[0].pid } },
    {
      cwd: dir,
      title: 'Gone',
      prompt: 'a',
      reply: 'b',
      live: { pid: claudes[1].pid, procStart: 'Mon Jan  1 00:00:00 2001' },
    },
  ]);

  const srv = await startTestServer({ claudeDir: join(dir, 'claude'), env: { PS_BIN: ps, REGISTRY_POLL_MS: '500' } });

  try {
    const lives = async () => {
      const { sessions } = (await srv.api('api/sessions')).body;

      return [live, gone].map(chat => sessions.find(session => session.id === chat.id).alive);
    };

    assert.deepEqual(await lives(), [true, true], 'each at its pid');
    assert.match(srv.logText(), /ps did not answer \(SIGKILL\)/);

    const took = await srv.post(`api/sessions/${live.id}/takeover`, { cols: 90, rows: 24 });

    assert.equal(took.status, 409);
    assert.match(took.body.error, /did not say/);
    assert.ok(alive(claudes[0].pid), 'and nothing is signalled on a guess');

    rmSync(down);
    await waitFor(async () => !(await lives())[1], { what: 'the pid that is another’s, told once ps answers' });
    assert.deepEqual(await lives(), [true, false]);
  } finally {
    for (const claude of claudes) claude.kill();
    await srv.stop();
  }
});
