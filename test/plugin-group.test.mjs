// What a plugin's server part starts ends with it (lib/pluginhost.mjs, endHost): its process leads a group of its own,
// and every end signals the group — a thread held past its beats (SIGKILL), Start again (the channel's end), a throw
// nobody caught —, never a process the plugin put in a session of its own, which outlives a restart on purpose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const SERVER = `import { spawn } from 'node:child_process';
export function start(ctx) {
  const plain = spawn('/bin/sleep', ['600'], { stdio: 'ignore' });
  const kept = spawn('/bin/sleep', ['601'], { stdio: 'ignore', detached: true });
  const stubborn = spawn('/bin/sh', ['-c', 'trap "" TERM; exec /bin/sleep 602'], { stdio: 'ignore' });
  kept.unref();
  ctx.route(({ path }) => {
    if (path === '/hold') setTimeout(() => { for (;;); }, 50);
    if (path === '/throw') setTimeout(() => { throw new Error('acme'); }, 50);
    return { body: { host: process.pid, plain: plain.pid, kept: kept.pid, stubborn: stubborn.pid } };
  });
}
`;

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
    return false;
  }
}

test('plugins: what a server part started ends with it, but for what it detached', { timeout: 60_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const folder = join(plugs, 'acme-tunnels');

  mkdirSync(folder);
  writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-tunnels', api: 7, server: 'server.mjs' }));
  writeFileSync(join(folder, 'server.mjs'), SERVER);
  const dir = realpathSync(tmpDir('peix-'));

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  const srv = await startTestServer({ dir, env: { PLUGIN_BEAT_MS: '300' } });
  const kept = [];

  try {
    const pids = async (path = '/pids') => {
      const { body } = await srv.api(`api/x/acme-tunnels${path}`);

      kept.push(body.kept, body.stubborn);
      return body;
    };

    const ends = async (what, first) => {
      await waitFor(() => !alive(first.plain) && !alive(first.host) && !alive(first.stubborn), {
        what: `${what}: its children with it, one deaf to SIGTERM too`,
      });

      assert.ok(alive(first.kept), `${what}: the detached one lives on`);
    };

    await ends('a thread held', await pids('/hold'));
    await srv.post('api/plugins/restart', { dir: folder });
    const restarted = await pids();

    await srv.post('api/plugins/restart', { dir: folder });
    await ends('started again', restarted);
    await ends('a throw nobody caught', await pids('/throw'));
  } finally {
    await srv.stop();
    for (const pid of kept) if (pid && alive(pid)) process.kill(pid, 'SIGTERM'); // the test's own sleeps
  }
});
