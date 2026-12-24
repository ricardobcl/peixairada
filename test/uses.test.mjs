// What you open and press, counted (server/uses.mjs): nothing while its switch is off; on, a count a day for each name of
// the board's own, and nothing else a page may say — a path, an address, a query, a place it does not know; off again,
// all of it deleted, off the disk too.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';

test('off, nothing; on, the board’s own names alone; off again, deleted', async () => {
  const dir = tmpDir('peix-uses-');
  const srv = await startTestServer({ claudeDir: tmpDir('peix-uses-claude-'), dir, keep: true });

  const send = (method, path, body) =>
    srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const say = uses => send('POST', 'api/uses', { uses });
  const file = { what: 'open:file', place: 'terminal', times: 3, failed: 1 };
  const kept = async () => (await srv.api('api/tracking')).body.kept.uses;

  const onDisk = word =>
    readdirSync(join(dir, 'db')).some(name => readFileSync(join(dir, 'db', name)).includes(Buffer.from(word)));

  try {
    assert.equal((await say([file])).body.kept, 0, 'off at first');
    assert.equal(await kept(), 0);

    await send('PUT', 'api/tracking', { uses: true });
    assert.equal((await say([file, { ...file, times: 2, failed: 0 }])).body.kept, 2);

    const refused = [
      { ...file, what: 'open:/Users/me/secret-plan.md' },
      { ...file, what: 'press:select secret from t' },
      { ...file, what: 'https://secret.example/' },
      { ...file, place: 'secret' },
      { place: 'key' },
      null,
    ];

    assert.equal((await say(refused)).body.kept, 0, 'no name of the board’s');
    assert.equal((await say('secret')).body.kept, 0);

    assert.equal(
      (await say([{ ...file, what: 'key:altcmd:KeyD', place: 'key', times: -4, failed: 'x' }])).body.kept,
      1,
    );

    const { uses } = (await srv.api('api/uses')).body;

    assert.deepEqual(uses, [
      { what: 'open:file', times: 5, failed: 1 },
      { what: 'key:altcmd:KeyD', times: 0, failed: 0 },
    ]);

    assert.equal(await kept(), 5);
    assert.equal(onDisk('secret'), false);
    assert.equal(onDisk('open:file'), true);

    await send('PUT', 'api/tracking', { uses: false });
    assert.equal(await kept(), 0, 'off deletes it');
    assert.equal(onDisk('open:file'), false, 'off the disk too');
    assert.deepEqual((await srv.api('api/uses')).body.uses, []);
  } finally {
    await srv.stop();
  }
});
