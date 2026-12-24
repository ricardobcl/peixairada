// A picture of a page, kept for its chat's Claude (PUT /api/pictures, server/pictures.mjs): beside the state file, this
// user's alone; a PNG and nothing else; gone after a day, and nothing else in that folder with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { startTestServer } from '../lib/testserver.mjs';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('a picture')]);

test('a picture is kept for a day, for this user alone', { timeout: 60_000 }, async context => {
  const srv = await startTestServer();

  context.after(() => srv.stop());

  const put = async (body, keyed = true) => {
    const answer = await fetch(new URL('/api/pictures', srv.url), {
      ...{ method: 'PUT', body },
      headers: keyed ? { 'x-peix-key': srv.key } : {},
    });

    return { status: answer.status, body: await answer.json() };
  };

  assert.equal((await put(PNG, false)).status, 401, 'keyed');
  const words = await put(Buffer.from('<svg onload="x">'));

  assert.equal(words.status, 400);
  assert.match(words.body.error, /not a picture/);

  const { status, body } = await put(PNG);

  assert.equal(status, 200);
  assert.deepEqual(readFileSync(body.path), PNG);
  assert.match(body.path, /\/pictures\/page-[\d-]+-[0-9a-f]{8}\.png$/);
  assert.equal(statSync(body.path).mode & 0o777, 0o600);
  assert.equal(statSync(dirname(body.path)).mode & 0o777, 0o700);

  // a day on: the next one kept takes it away, and nothing that is not its own
  const dir = dirname(body.path);
  const before = new Date(Date.now() - 25 * 3600_000);

  writeFileSync(join(dir, 'notes.png'), 'mine');
  for (const name of readdirSync(dir)) utimesSync(join(dir, name), before, before);
  const next = await put(PNG);

  assert.equal(existsSync(body.path), false);
  assert.ok(existsSync(next.body.path));
  assert.ok(existsSync(join(dir, 'notes.png')));
});
