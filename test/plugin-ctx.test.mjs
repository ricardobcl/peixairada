// What a plugin's server part is handed beyond its words and routes (API 4, lib/pluginhost.mjs): a folder of its own in
// the board's state folder, made the first time it is read, this user's alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';

const SERVER = `import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
export function start(ctx) {
  ctx.route(({ path }) => {
    if (path !== '/keep') return null;
    const file = join(ctx.dataDir, 'kept.txt');
    writeFileSync(file, 'acme');
    return { body: { file } };
  });
}
`;

test('plugins: a folder of its own for its server part, made on first use', { timeout: 30_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const folder = join(plugs, 'acme-data');

  mkdirSync(folder, { recursive: true, mode: 0o755 });
  writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-data', api: 4, server: 'server.mjs' }));
  writeFileSync(join(folder, 'server.mjs'), SERVER);

  const dir = realpathSync(tmpDir('peix-'));

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  const srv = await startTestServer({ dir });

  try {
    const data = join(dir, 'plugin-data', 'acme-data');

    assert.throws(() => statSync(data), /ENOENT/, 'not made before it is wanted');
    const { status, body } = await srv.api('api/x/acme-data/keep');

    assert.equal(status, 200);
    assert.equal(body.file, join(data, 'kept.txt'), 'under the board’s state folder');
    assert.equal(readFileSync(body.file, 'utf8'), 'acme');
    assert.equal(statSync(data).mode & 0o777, 0o700, 'its own alone');
    assert.equal(statSync(join(dir, 'plugin-data')).mode & 0o777, 0o700, 'and the folder it is in');
  } finally {
    await srv.stop();
  }
});
