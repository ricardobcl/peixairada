// The board's colours (2026-12-13): an accent and a ground over Graphite's, Settings › Appearance's, in the setup as
// `colors` — the app and every browser wear the same. Checked here: none to begin with; a PUT keeps each as #rrggbb,
// lowercased, and refuses what is not a colour or not one of the two; either alone stands; null is none; they are in
// the file and read back after a restart; a key of the file's the board does not know (an older board's `themes`)
// stays as written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer } from '../lib/testserver.mjs';

const put = (srv, body) =>
  srv.api('api/config', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('the colours: none at first, a PUT checked and kept, null for none, in the file across a restart', async () => {
  const srv = await startTestServer();
  const file = join(srv.dir, 'config.json');

  try {
    assert.equal((await srv.api('api/config')).body.colors, null, 'none to begin with');

    for (const [colors, why] of [
      [{ accent: 'orange' }, 'a colour by its name'],
      [{ ground: '#12345' }, 'a hex too short'],
      [{ accent: '#e08a68', tint: '#000000' }, 'a key that is neither'],
      ['#e08a68', 'a colour where the two go'],
    ]) {
      assert.equal((await put(srv, { colors })).status, 400, `refused: ${why}`);
    }

    // a key of another board's in the file — the themes of 0.3 — is kept by every save
    writeFileSync(file, `${JSON.stringify({ themes: { custom: { harbour: { name: 'Harbour' } } } }, null, 2)}\n`);
    await srv.api('api/config');
    const set = await put(srv, { colors: { accent: '#E08A68', ground: ' #3060c0 ' } });

    assert.equal(set.status, 200);
    assert.deepEqual(set.body.config.colors, { accent: '#e08a68', ground: '#3060c0' }, 'lowercased, trimmed');

    assert.deepEqual(
      JSON.parse(readFileSync(file, 'utf8')),
      {
        themes: { custom: { harbour: { name: 'Harbour' } } },
        colors: { accent: '#e08a68', ground: '#3060c0' },
      },
      'in the file, beside what the board does not read',
    );

    assert.deepEqual((await put(srv, { colors: { ground: '#3060c0' } })).body.config.colors, { ground: '#3060c0' });
    await srv.restart();
    assert.deepEqual((await srv.api('api/config')).body.colors, { ground: '#3060c0' }, 'read back after a restart');
    assert.equal((await put(srv, { colors: null })).body.config.colors, null, 'null: none');
    assert.equal((await put(srv, { colors: {} })).body.config.colors, null, 'and nothing given is none too');
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).colors, null, 'none in the file');
  } finally {
    await srv.stop();
  }
});
