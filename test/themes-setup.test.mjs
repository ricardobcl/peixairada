// Your own themes (2026-11-28): the setup's `themes.custom`, made in the board's maker — each a name and two halves of
// every colour a theme of the board's has, either half null (the board's own), and the seed it was made from. Checked
// here: cleanSetup keeps a whole theme and says what is wrong with one that is not (a PUT), drops it (the file's), and a
// theme saved is the setup's — in the file, after a restart. The board's changed (2026-11-28, `themes.edits`): only the
// colours changed, a list whole, kept; a half with none, or an edit with none, gone; one of yours, or a stray key, refused.
// Over the cap a PUT is refused; a theme in the file that does not read is kept there by a save of anything (2026-12-02);
// a save writes over what the board holds alone — one past the cap, a key it does not know, at any level, kept — and the
// page saves a theme as a patch of the ids it gives, so two pages and a hand edit keep each other's (2026-12-03).
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { startTestServer } from '../lib/testserver.mjs';

const { cleanSetup } = await import('../server.mjs');

const half = (ground = '#101820') => ({
  bg: ground,
  panel: '#1B2530',
  raise: '#26313b',
  crust: '#0b1117',
  ink: '#c9d1d9',
  muted: '#8a99a9',
  line: '#2e3840',
  accent: '#f2a65a',
  working: '#e8c06a',
  idle: '#7cc47f',
  needs: '#e5676b',
  watch: '#5fc8c4',
  spend: '#e79362',
  code: '#0c1218',
  hl: ['#8a99a9', '#c391e6', '#7cc47f', '#e8c06a', '#6aa6e8', '#f2d38a', '#e5676b', '#5fc8c4'],
  proj: ['#f2a65a', '#6aa6e8'],
  ansi: Array.from({ length: 16 }, (_, index) => `#${index.toString(16).repeat(6)}`),
  tok: { '--bg': 'red' }, // nothing but the colours is kept
});

test('cleanSetup: a theme of yours whole, or refused saying why (2026-11-28)', () => {
  const kept = cleanSetup(
    {
      themes: {
        custom: {
          harbour: {
            name: '  Harbour ',
            dark: half(),
            light: null,
            seed: { ground: '#101820', accent: '#F2A65A', contrast: 'loud' },
          },
        },
      },
    },
    true,
  );

  assert.equal(kept.error, undefined);
  const theme = kept.setup.themes.custom.harbour;

  assert.equal(theme.name, 'Harbour', 'the name trimmed');
  assert.equal(theme.dark.panel, '#1b2530', 'a colour lowercased');
  assert.equal(theme.dark.tok, undefined, 'nothing but the colours');
  assert.equal(theme.light, null, 'a half not made: the board’s own');

  assert.deepEqual(
    theme.seed,
    { ground: '#101820', accent: '#f2a65a', accent2: '#f2a65a', contrast: 'balanced' },
    'the seed shaped: a second accent the first, a contrast it knows',
  );

  const refused = (themes, why, message) =>
    assert.match(cleanSetup({ themes: { custom: themes } }, true).error || '', why, message);

  refused({ 'Not An Id': { name: 'x', dark: half() } }, /not a theme's id/, 'an id is a-z, 0-9 and -');
  refused({ nameless: { name: ' ', dark: half() } }, /needs a name/, 'a name');
  refused({ red: { name: 'Red', dark: { ...half(), bg: 'red' } } }, /red\.dark\.bg: a colour is #rrggbb/, 'a colour');

  refused(
    { few: { name: 'Few', dark: { ...half(), hl: ['#000000'] } } },
    /few\.dark\.hl: 8 colours/,
    'eight for syntax',
  );

  refused({ ansi: { name: 'A', light: { ...half('#f0f0f0'), ansi: [] } } }, /ansi\.light\.ansi: 16 colours/, 'sixteen');
  refused({ none: { name: 'None', dark: null, light: null } }, /a dark half, a light one or both/, 'one half at least');
  refused([], /expected \{id/, 'an object of themes');

  assert.match(
    cleanSetup({ themes: { harbour: { name: 'Harbour', dark: half() } } }, true).error || '',
    /themes\.harbour: not one of themes' keys/,
    'a theme straight under themes, not custom',
  );

  assert.deepEqual(cleanSetup({ themes: null }, true).setup.themes, { custom: {}, edits: {} }, 'null is none');

  const many = Object.fromEntries(
    Array.from({ length: 41 }, (_, index) => [`t${index}`, { name: `T${index}`, dark: half() }]),
  );

  refused(many, /40 themes at most/, 'over the cap a PUT is refused, not cut short (2026-12-02)');

  assert.equal(
    Object.keys(cleanSetup({ themes: { custom: many } }).setup.themes.custom).length,
    40,
    'the file’s: 40 read',
  );

  assert.deepEqual(
    Object.keys(
      cleanSetup({ themes: { custom: { good: { name: 'Good', dark: half() }, bad: { name: 'Bad' } } } }).setup.themes
        .custom,
    ),
    ['good'],
    'the file’s: a theme not whole left out, the rest kept',
  );
});

test('cleanSetup: a theme of the board’s as changed, only what changed (2026-11-28)', () => {
  const kept = cleanSetup(
    {
      themes: {
        edits: {
          'tokyo-night': { dark: { accent: '#FF8800', proj: ['#112233'] }, light: {} },
          own: { light: { bg: '#fafafa' } },
          flexoki: { dark: {}, light: null },
        },
      },
    },
    true,
  );

  assert.deepEqual(
    kept.setup.themes.edits,
    { 'tokyo-night': { dark: { accent: '#ff8800', proj: ['#112233'] } }, own: { light: { bg: '#fafafa' } } },
    'the colours changed, lower case; a half with none and an edit with none gone',
  );

  const refused = (edits, why, message) =>
    assert.match(cleanSetup({ themes: { edits } }, true).error || '', why, message);

  refused({ 'my-harbour': { dark: { bg: '#000000' } } }, /not a theme of the board's/, 'yours are edited as yours');
  refused({ nord: { dark: { bg: 'blue' } } }, /nord\.dark\.bg: a colour is #rrggbb/, 'a colour');
  refused({ nord: { dark: { hl: ['#000000'] } } }, /nord\.dark\.hl: 8 colours/, 'a list whole');
  refused({ nord: { dark: { tok: {} } } }, /nord\.dark\.tok: not one of a theme's colours/, 'colours alone');
  refused({ nord: [] }, /nord: expected \{dark, light\}/, 'its halves');
  assert.deepEqual(cleanSetup({ themes: { edits: null } }, true).setup.themes.edits, {}, 'null is none');
});

test('a theme saved is the setup’s: in the file, after a restart', { timeout: 60_000 }, async () => {
  const srv = await startTestServer();

  try {
    assert.deepEqual((await srv.api('api/config')).body.themes.custom, {}, 'none to begin with');
    assert.deepEqual((await srv.api('api/config')).body.themes.edits, {}, 'no edit either');

    const put = await srv.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        themes: {
          custom: { harbour: { name: 'Harbour', dark: half(), light: half('#eeeeee') } },
          edits: { nord: { dark: { accent: '#ff8800' } } },
        },
      }),
    });

    assert.equal(put.status, 200);
    assert.equal(put.body.config.themes.custom.harbour.light.bg, '#eeeeee');
    const file = JSON.parse(readFileSync(put.body.config.file, 'utf8'));

    assert.equal(file.themes.custom.harbour.dark.bg, '#101820', 'in the setup file');
    await srv.restart();
    assert.equal((await srv.api('api/config')).body.themes.custom.harbour.name, 'Harbour', 'and it lasts');

    assert.deepEqual(
      (await srv.api('api/config')).body.themes.edits,
      { nord: { dark: { accent: '#ff8800' } } },
      'an edit too',
    );

    // a hand edit the board cannot read (2026-12-02): not shown, and not deleted by the next save of anything else
    const broken = { name: 'Broken', dark: { ...half(), proj: [] } };
    const nordBad = { dark: { accent: 'orange' } };

    writeFileSync(
      put.body.config.file,
      JSON.stringify({ ...file, themes: { custom: { ...file.themes.custom, broken }, edits: { nord: nordBad } } }),
    );

    await srv.restart();
    assert.deepEqual(Object.keys((await srv.api('api/config')).body.themes.custom), ['harbour'], 'not shown');

    const other = await srv.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projects: { 'blue-repo': { color: '#3b7ddd' } } }),
    });

    assert.equal(other.status, 200);
    const after = JSON.parse(readFileSync(put.body.config.file, 'utf8'));

    assert.deepEqual(after.themes.custom.broken, broken, 'a theme that does not read, kept in the file');
    assert.deepEqual(after.themes.edits.nord, nordBad, 'an edit too');
    assert.equal(after.themes.custom.harbour.name, 'Harbour', 'the rest as they were');

    const dropped = await srv.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ themes: { custom: {}, edits: {} } }),
    });

    assert.equal(dropped.status, 200);

    assert.deepEqual(
      Object.keys(JSON.parse(readFileSync(put.body.config.file, 'utf8')).themes.custom),
      ['broken'],
      'one the board read and you deleted, gone; the unread one kept',
    );
  } finally {
    await srv.stop();
  }
});

test(
  'a save writes over the themes the board holds alone: one past the cap, keys it does not know, kept (2026-12-03)',
  { timeout: 60_000 },
  async () => {
    const srv = await startTestServer();

    const put = body =>
      srv.api('api/config', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    try {
      const forty = Object.fromEntries(
        Array.from({ length: 40 }, (_, index) => [`t${index}`, { name: `T${index}`, dark: half() }]),
      );

      assert.equal((await put({ themes: { custom: forty } })).status, 200);
      const path = (await srv.api('api/config')).body.file;
      const file = JSON.parse(readFileSync(path, 'utf8'));

      // by hand: a forty-first, a note under themes, in a theme and in its half, and in an edit
      file.themes.note = 'by hand';
      file.themes.custom.t0.note = 'mine';
      file.themes.custom.t0.dark.comment = 'the ground I like';
      file.themes.custom.t40 = { name: 'T40', dark: half('#202020') };
      file.themes.edits = { nord: { dark: { accent: '#ff8800' }, why: 'warmer' } };
      writeFileSync(path, JSON.stringify(file));
      await srv.restart();
      const read = (await srv.api('api/config')).body.themes;

      assert.equal(Object.keys(read.custom).length, 40, 'forty read');
      assert.equal(read.custom.t40, undefined, '…the forty-first not');
      assert.deepEqual(read.edits, { nord: { dark: { accent: '#ff8800' } } }, 'the edit’s colours');

      const kept = (after, why) => {
        assert.deepEqual(after.themes.custom.t40, file.themes.custom.t40, `${why}: the forty-first kept`);
        assert.equal(after.themes.note, 'by hand', `${why}: a key under themes`);
        assert.equal(after.themes.custom.t0.note, 'mine', `${why}: a key in a theme`);
        assert.equal(after.themes.custom.t0.dark.comment, 'the ground I like', `${why}: a key in a half`);
        assert.equal(after.themes.edits.nord.why, 'warmer', `${why}: a key in an edit`);
      };

      assert.equal((await put({ projects: { 'blue-repo': { color: '#3b7ddd' } } })).status, 200);
      kept(JSON.parse(readFileSync(path, 'utf8')), 'a save of something else');

      // the themes saved whole: one deleted, one renamed, the edit changed — the rest as written
      const { t1, ...rest } = read.custom;

      assert.ok(t1);

      const saved = await put({
        themes: {
          custom: { ...rest, t2: { ...rest.t2, name: 'Two' } },
          edits: { nord: { dark: { accent: '#00ff88' } } },
        },
      });

      assert.equal(saved.status, 200);
      const after = JSON.parse(readFileSync(path, 'utf8'));

      assert.equal(after.themes.custom.t1, undefined, 'one the board held and deleted, gone');
      assert.equal(after.themes.custom.t2.name, 'Two', 'one changed, changed');
      assert.equal(after.themes.edits.nord.dark.accent, '#00ff88', 'the edit changed');
      kept(after, 'a save of the themes');
    } finally {
      await srv.stop();
    }
  },
);

test(
  'a theme saved is a patch, the ids given alone: two pages and a hand edit keep each other’s (2026-12-03)',
  { timeout: 60_000 },
  async () => {
    const srv = await startTestServer();

    const patch = body =>
      srv.api('api/config/themes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    const themes = async () => (await srv.api('api/config')).body.themes;

    try {
      assert.equal((await patch({ custom: { alpha: { name: 'Alpha', dark: half() } } })).status, 200);

      // a second page, which never heard of alpha: its save adds its own and leaves alpha be
      const second = await patch({ custom: { beta: { name: 'Beta', dark: half('#202020') } } });

      assert.equal(second.status, 200);
      assert.deepEqual(Object.keys(second.body.config.themes.custom).sort(), ['alpha', 'beta'], 'both');

      // a hand edit, then a page deletes alpha: the hand's gamma stays
      const path = (await srv.api('api/config')).body.file;
      const file = JSON.parse(readFileSync(path, 'utf8'));

      file.themes.custom.gamma = { name: 'Gamma', light: half('#f0f0f0') };
      writeFileSync(path, JSON.stringify(file));
      assert.equal((await patch({ custom: { alpha: null } })).status, 200);
      assert.deepEqual(Object.keys((await themes()).custom).sort(), ['beta', 'gamma'], 'alpha deleted, gamma kept');

      assert.deepEqual(
        Object.keys(JSON.parse(readFileSync(path, 'utf8')).themes.custom).sort(),
        ['beta', 'gamma'],
        '…in the file too',
      );

      // edits likewise; one with nothing changed, or null, gone
      await patch({ edits: { nord: { dark: { accent: '#ff8800' } } } });
      await patch({ edits: { gruvbox: { light: { bg: '#fbf1c8' } } } });
      assert.deepEqual(Object.keys((await themes()).edits).sort(), ['gruvbox', 'nord'], 'two edits, one at a time');
      await patch({ edits: { nord: null, gruvbox: { light: {} } } });
      assert.deepEqual((await themes()).edits, {}, 'null and nothing changed: gone');

      // refused, saying why, and nothing changed
      const refused = async (body, why, message) => {
        const answer = await patch(body);

        assert.equal(answer.status, 400, message);
        assert.match(answer.body.error, why, message);
      };

      await refused({ custom: { Bad: { name: 'Bad', dark: half() } } }, /not a theme's id/, 'an id');

      await refused(
        { custom: { red: { name: 'Red', dark: { ...half(), bg: 'red' } } } },
        /a colour is #rrggbb/,
        'a colour',
      );

      await refused({ themes: {} }, /themes: not one of themes' keys/, 'a stray key');

      await refused(
        { edits: { 'my-beta': { dark: { bg: '#000000' } } } },
        /not a theme of the board's/,
        'yours, as an edit',
      );

      const many = Object.fromEntries(
        Array.from({ length: 39 }, (_, index) => [`t${index}`, { name: `T${index}`, dark: half() }]),
      );

      await refused({ custom: many }, /40 themes at most/, 'past the cap');
      assert.deepEqual(Object.keys((await themes()).custom).sort(), ['beta', 'gamma'], 'nothing changed');
    } finally {
      await srv.stop();
    }
  },
);
