// The files behind a font family (2026-12-12; server/fonts.mjs, GET /api/font): found in the fonts' folders by the names
// in the files themselves, whatever the file is called; the four faces a terminal writes in, the nearest weights there
// are; a face out of a collection as a file of its own; and nothing else in those folders ever read out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer } from '../lib/testserver.mjs';
import { fakeCollection, fakeFont } from '../scripts/fakes/fakefont.mjs';

const family = name => `api/font?family=${encodeURIComponent(name)}`;

test("a family's faces, by the names in its files", async ctx => {
  const srv = await startTestServer();

  ctx.after(() => srv.stop());
  const fonts = join(srv.dir, 'fonts');
  const put = (file, bytes) => writeFileSync(join(fonts, file), bytes);
  const faces = async name => (await srv.api(family(name))).body.faces;

  const bytes = async (name, face) => {
    const response = await fetch(`${srv.url}${family(name)}&face=${face}`, { headers: { 'x-peix-key': srv.key } });

    assert.equal(response.status, 200, `face ${face} of ${name}`);
    return Buffer.from(await response.arrayBuffer());
  };

  mkdirSync(join(fonts, 'acme'));

  const styles = {
    'a.ttf': [{ 1: 'Acme Mono Thin', 16: 'Acme Mono', 6: 'AcmeMono-Thin' }, { weight: 100 }],
    'b.ttf': [{ 1: 'Acme Mono', 6: 'AcmeMono-Regular' }, {}],
    'c.ttf': [{ 1: 'Acme Mono', 6: 'AcmeMono-Bold' }, { weight: 700 }],
    'd.OTF': [{ 1: 'Acme Mono', 6: 'AcmeMono-Italic' }, { italic: true }],
    'e.ttf': [{ 1: 'Acme Mono', 6: 'AcmeMono-Condensed' }, { width: 3 }],
  };

  for (const [file, [names, opts]] of Object.entries(styles)) put(join('acme', file), fakeFont(names, opts));

  assert.deepEqual(
    await faces('acme  MONO'),
    [
      { weight: '400', style: 'normal' },
      { weight: '700', style: 'normal' },
      { weight: '400', style: 'italic' },
    ],
    'regular, bold and italic, not the thin nor the condensed; no bold italic, none sent',
  );

  assert.deepEqual(await bytes('Acme Mono', 1), fakeFont(...styles['c.ttf']), 'the bold is its file');
  assert.deepEqual(await faces('AcmeMono-Thin'), [{ weight: '100', style: 'normal' }], 'a face by its own name, alone');

  // a family with no bold: the regular alone, though a medium is nearer bold
  put('medium.ttf', fakeFont({ 1: 'Plain Mono' }, { weight: 500 }));
  put('plain.ttf', fakeFont({ 1: 'Plain Mono' }, { mac: true }));
  assert.deepEqual(await faces('Plain Mono'), [{ weight: '400', style: 'normal' }]);

  // a variable one is every weight of its axis, once
  put('variable.ttf', fakeFont({ 1: 'Vary Mono' }, { axis: [200, 800] }));
  assert.deepEqual(await faces('Vary Mono'), [{ weight: '200 800', style: 'normal' }]);

  // out of a collection, a file of its own
  const two = fakeFont({ 1: 'Second Mono' }, { weight: 700 });

  put('both.ttc', fakeCollection([fakeFont({ 1: 'First Mono' }), two]));
  assert.deepEqual(await faces('Second Mono'), [{ weight: '700', style: 'normal' }]);
  assert.deepEqual(await bytes('Second Mono', 0), two);

  // what is no font, whatever it is called, is no family's
  put('notes.ttf', 'Secret Mono, in words');
  put('cut.ttf', fakeFont({ 1: 'Cut Mono' }).subarray(0, 60));
  put('Named Mono.txt', fakeFont({ 1: 'Named Mono' }));

  for (const name of ['Secret Mono', 'Cut Mono', 'Named Mono', '../state', '', 'Nope']) {
    assert.deepEqual(await faces(name), [], `${name || 'no name'}: none`);
  }

  assert.equal((await srv.api(`${family('Acme Mono')}&face=9`)).status, 404, 'a face past the last');
  assert.equal((await srv.api(`${family('Acme Mono')}&face=../b.ttf`)).status, 404, 'no path is one');
  assert.equal((await fetch(srv.url + family('Acme Mono'))).status, 401, "and it wants the board's key");
});
