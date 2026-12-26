// What a plugin's server part starts ends with it (lib/pluginhost.mjs, endHost): its process leads a group of its own,
// and every end signals the group — a thread held past its beats (SIGKILL), Start again (the channel's end), a throw
// nobody caught, and an exit or an abort of its own, which leaves the board nothing but the group to signal (2026-12-26)
// —, never a process the plugin put in a session of its own, which outlives a restart on purpose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { endLeft } from '../server/plugins.mjs';

const SERVER = `import { spawn } from 'node:child_process';
export function start(ctx) {
  const plain = spawn('/bin/sleep', ['600'], { stdio: 'ignore' });
  const kept = spawn('/bin/sleep', ['601'], { stdio: 'ignore', detached: true });
  const stubborn = spawn('/bin/sh', ['-c', 'trap "" TERM; exec /bin/sleep 602'], { stdio: 'ignore' });
  kept.unref();
  ctx.route(({ path }) => {
    if (path === '/hold') setTimeout(() => { for (;;); }, 50);
    if (path === '/throw') setTimeout(() => { throw new Error('acme'); }, 50);
    if (path === '/exit') setTimeout(() => process.exit(3), 50);
    if (path === '/abort') setTimeout(() => process.abort(), 50);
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
  writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-tunnels', api: 8, server: 'server.mjs' }));
  writeFileSync(join(folder, 'server.mjs'), SERVER);
  const dir = realpathSync(tmpDir('peix-'));

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  const srv = await startTestServer({ dir, env: { PLUGIN_BEAT_MS: '300' } });
  const kept = [];

  try {
    const pids = async (path = '/pids') => {
      const { body } = await srv.api(`api/x/acme-tunnels${path}`);

      kept.push(body.kept, body.plain, body.stubborn);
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

    for (const how of ['exit', 'abort']) {
      await srv.post('api/plugins/restart', { dir: folder });
      await ends(`an ${how} of its own`, await pids(`/${how}`));
    }

    assert.match(srv.logText(), /plugin acme-tunnels: 2 of its processes ended after it/);
  } finally {
    await srv.stop();
    for (const pid of kept) if (pid && alive(pid)) process.kill(pid, 'SIGTERM'); // the test's own sleeps
  }
});

test('plugins: a group that is another’s by now is never signalled (2026-12-26)', async () => {
  const since = Date.now();
  const leads = spawn('/bin/sh', ['-c', '/bin/sleep 603 & wait'], { stdio: 'ignore', detached: true });

  // …and one whose leader has ended, its child started before the plugin's process was
  const left = spawn('/bin/sh', ['-c', '/bin/sleep 604 & echo $!'], {
    stdio: ['ignore', 'pipe', 'ignore'],
    detached: true,
  });

  const child = Number(await new Promise(resolve => left.stdout.once('data', resolve)));

  try {
    await waitFor(() => !alive(left.pid), { what: 'its leader gone' });
    assert.equal(await endLeft(leads.pid, since), 0, 'a process has the ended one’s pid');
    assert.ok(alive(leads.pid));
    assert.equal(await endLeft(left.pid, Date.now() + 5000), 0, 'older than the plugin’s process');
    assert.ok(alive(child));
    assert.equal(await endLeft(left.pid, since), 1, 'its own: ended');
    await waitFor(() => !alive(child), { what: 'its end' });
    assert.equal(await endLeft(left.pid, since), 0, 'no group any more');
  } finally {
    process.kill(-leads.pid, 'SIGKILL');
    if (alive(child)) process.kill(child, 'SIGKILL');
  }
});
