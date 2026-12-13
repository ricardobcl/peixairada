// The theme maker (2026-11-28): a theme of your own made in the board — ⌥⌘Y's ＋ New theme, a panel at the right with
// the board beside it wearing the draft. What this checks: From colours makes both halves from a ground and two
// accents (the board wears the dark half, a light ground the light one), the small inks fitted; From a theme copies one
// of the board's and changes a colour by its OKLCH sliders, counted, Undo taking it back; Import reads a terminal's
// theme (Ghostty here; kitty, iTerm2, Alacritty, WezTerm, Windows Terminal, VS Code, Xresources and base16 by the
// reader alone), its light half mirrored till a light file is imported under the Light half (2026-11-29), each half
// its own file, one meant for a half that has its own refused; Paint on the board names the ground clicked and changes it there. Save puts
// it in the setup (the server refuses a half that is not whole), wears it, and a reload's first paint is it; the picker
// shows it in Yours, and its menu (2026-11-28) edits it and deletes it — the board's default worn then, Graphite since
// 2026-12-13 — and makes one of yours from one of the board's (Duplicate as yours), the selection where it was. And
// (2026-12-02): base16-xresources' #defines read, a mirrored dark half's black dark, a seed half typed no seed, Undo
// over a new start puts the start back.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-tmaker-');
const cwd = join(dir, 'blue-repo');

mkdirSync(cwd, { recursive: true });

export const meta = { server: true, fixture: 'auto', prefs: { theme: 'own', skinFollow: false, look: 'dark' } };

// Harbour by day, a light ground: the light half's own file
const HARBOUR_DAY = `# Harbour Day
background = f7f4ec
foreground = 22303c
cursor-color = c8641e
${['#22303c', '#c23b3f', '#3d8a40', '#9a6b12', '#2f6fb5', '#8a4fb0', '#24857f', '#e8e4da', '#5d6b7a', '#d0484c', '#4b9a4e', '#ab7a1c', '#3b7cc4', '#9a5dc0', '#2f948e', '#ffffff'].map((hex, index) => `palette = ${index}=${hex}`).join('\n')}`;

const HARBOUR = `# Harbour
background = 101820
foreground = c9d1d9
cursor-color = f2a65a
selection-background = 25364a
${['#1b2733', '#e5676b', '#7cc47f', '#e8c06a', '#6aa6e8', '#c391e6', '#5fc8c4', '#c9d1d9', '#5d6b7a', '#f08488', '#98d89b', '#f2d38a', '#8cbcf2', '#d3aaf0', '#80dcd8', '#eef2f6'].map((hex, index) => `palette = ${index}=${hex}`).join('\n')}`;

// the same sixteen in the other files the reader knows
const SIXTEEN = [
  '1b2733',
  'e5676b',
  '7cc47f',
  'e8c06a',
  '6aa6e8',
  'c391e6',
  '5fc8c4',
  'c9d1d9',
  '5d6b7a',
  'f08488',
  '98d89b',
  'f2d38a',
  '8cbcf2',
  'd3aaf0',
  '80dcd8',
  'eef2f6',
];

const NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
const comp = hex => [0, 2, 4].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);

const plistColor = (key, hex) =>
  `<key>${key}</key><dict>${['Red', 'Green', 'Blue'].map((channel, index) => `<key>${channel} Component</key><real>${comp(hex)[index]}</real>`).join('')}<key>Alpha Component</key><real>1</real></dict>`;

const FILES = {
  kitty: `background #101820\nforeground #c9d1d9\ncursor #f2a65a\ncursor_text_color #101820\nselection_background #25364a\n${SIXTEEN.map((hex, index) => `color${index} #${hex}`).join('\n')}`,
  iTerm2: `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>${SIXTEEN.map((hex, index) => plistColor(`Ansi ${index} Color`, hex)).join('')}${plistColor('Background Color', '101820')}${plistColor('Foreground Color', 'c9d1d9')}${plistColor('Cursor Color', 'f2a65a')}${plistColor('Cursor Text Color', '101820')}${plistColor('Cursor Guide Color', 'ffffff')}${plistColor('Selection Color', '25364a')}</dict></plist>`,
  Alacritty: `[colors.primary]\nbackground = '#101820'\nforeground = '#c9d1d9'\n[colors.cursor]\ntext = '#101820'\ncursor = '#f2a65a'\n[colors.normal]\n${NAMES.map((name, index) => `${name} = '#${SIXTEEN[index]}'`).join('\n')}\n[colors.bright]\n${NAMES.map((name, index) => `${name} = '#${SIXTEEN[index + 8]}'`).join('\n')}`,
  WezTerm: `[colors]\nforeground = "#c9d1d9"\nbackground = "#101820"\ncursor_bg = "#f2a65a"\ncursor_fg = "#101820"\nselection_bg = "#25364a"\nansi = [\n${SIXTEEN.slice(
    0,
    8,
  )
    .map(hex => `  "#${hex}",`)
    .join('\n')}\n]\nbrights = [${SIXTEEN.slice(8)
    .map(hex => `"#${hex}"`)
    .join(', ')}]\n[metadata]\nname = "Harbour"`,
  'Windows Terminal': JSON.stringify({
    name: 'Harbour',
    background: '#101820',
    foreground: '#C9D1D9',
    cursorColor: '#F2A65A',
    selectionBackground: '#25364A',
    ...Object.fromEntries(NAMES.map((name, index) => [name === 'magenta' ? 'purple' : name, `#${SIXTEEN[index]}`])),
    ...Object.fromEntries(
      NAMES.map((name, index) => [
        `bright${name === 'magenta' ? 'Purple' : name[0].toUpperCase() + name.slice(1)}`,
        `#${SIXTEEN[index + 8]}`,
      ]),
    ),
  }),
  'VS Code': `// a theme\n${JSON.stringify({
    name: 'Harbour',
    colors: {
      'editor.background': '#101820',
      'editor.foreground': '#c9d1d9',
      'editorCursor.foreground': '#f2a65a',
      'charts.red': '#ff0000',
      ...Object.fromEntries(
        NAMES.map((name, index) => [`terminal.ansi${name[0].toUpperCase()}${name.slice(1)}`, `#${SIXTEEN[index]}`]),
      ),
      ...Object.fromEntries(
        NAMES.map((name, index) => [
          `terminal.ansiBright${name[0].toUpperCase()}${name.slice(1)}`,
          `#${SIXTEEN[index + 8]}`,
        ]),
      ),
    },
    tokenColors: [{ scope: 'comment', settings: { foreground: '#5d6b7a' } }],
  })}`,
  Xresources: `! Harbour\n*.background: #101820\nURxvt*foreground: #c9d1d9\n*.cursorColor: #f2a65a\n${SIXTEEN.map((hex, index) => `*.color${index}: #${hex}`).join('\n')}`,
  base16: `scheme: "Harbour"\nauthor: "nobody"\nbase00: "101820"\nbase01: "1b2733"\nbase02: "25364a"\nbase03: "5d6b7a"\nbase04: "8b98a5"\nbase05: "c9d1d9"\nbase06: "e1e6ea"\nbase07: "eef2f6"\nbase08: "e5676b"\nbase09: "f2a65a"\nbase0A: "e8c06a"\nbase0B: "7cc47f"\nbase0C: "5fc8c4"\nbase0D: "6aa6e8"\nbase0E: "c391e6"\nbase0F: "a06a50"`,
};

export default async function (ctx) {
  const out = {};

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projects: { 'blue-repo': { color: '#3b7ddd' } } }),
  });

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'A blue chat',
      prompt: 'paint it',
      reply: 'Painted, with `inline code`.\n\n```js\nconst blue = 1; // a comment\n```',
      at: new Date(Date.now() - 60_000),
    },
  ]);

  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${chats[0].id}"]')`, { what: 'the chat' });
  await ctx.openChat(chats[0].id);

  const root = property =>
    ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(property)}).trim()`);

  const skin = () => ctx.evaluate(`document.documentElement.dataset.skin || null`);
  const click = selector => ctx.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const text = selector => ctx.evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
  const frame = () => ctx.evaluate(`new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`);

  const slide = (axis, value) =>
    ctx.evaluate(
      `(s => { s.value = ${value}; s.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#tmaker .tmed input[data-axis="${axis}"]'))`,
    );

  // the formats, read: the same sixteen whatever the file
  for (const [format, file] of Object.entries(FILES)) {
    const read = await ctx.peix(`themeRead(${JSON.stringify(file)})`);

    ctx.assert.equal(read.format, format, `${format}: known`);
    ctx.assert.equal(read.bg, '#101820', `${format}: the background`);
    ctx.assert.equal(read.fg, '#c9d1d9', `${format}: the foreground`);

    if (format !== 'base16') {
      ctx.assert.equal(read.cursor, '#f2a65a', `${format}: the cursor, not its text nor its guide`);
    }

    ctx.assert.deepEqual(
      read.ansi.slice(format === 'base16' ? 1 : 0, format === 'base16' ? 7 : 16),
      SIXTEEN.slice(format === 'base16' ? 1 : 0, format === 'base16' ? 7 : 16).map(hex => `#${hex}`),
      `${format}: the sixteen (base16's black its ground, as base16-shell lays them out)`,
    );

    if (!['kitty', 'iTerm2', 'Alacritty'].includes(format)) {
      ctx.assert.equal(read.name, 'Harbour', `${format}: its name`);
    }
  }

  ctx.assert.match(
    (await ctx.peix(`themeRead('no colours here')`)).error,
    /No colours/,
    'a file of no colours says so',
  );

  // what a file may hold (2026-12-03): JSONC's comments anywhere, a string's `//` kept; kitty's `## name:`; iTerm2's 0
  // and 1 as <integer>; a name of six hex letters
  const jsonc = await ctx.peix(
    `themeRead(${JSON.stringify(`/* a theme */\n{\n  "name": "Harbour", // its name\n  "colors": {\n    "editor.background": "#101820", /* the ground */\n    "textLink.foreground": "#6aa6e8", "x.url": "https://example.com//a",\n    "terminal.ansiRed": "#e5676b",\n  },\n}`)})`,
  );

  ctx.assert.deepEqual(
    [jsonc.format, jsonc.name, jsonc.bg, jsonc.ansi?.[1]],
    ['VS Code', 'Harbour', '#101820', '#e5676b'],
    'JSONC: comments after a value and in blocks',
  );

  const kittyNamed = await ctx.peix(
    `themeRead(${JSON.stringify(`## name: Harbour Night\n## author: nobody\n## license: MIT\n\n${FILES.kitty}`)})`,
  );

  ctx.assert.deepEqual([kittyNamed.format, kittyNamed.name], ['kitty', 'Harbour Night'], 'kitty: its `## name:`');

  const integers = await ctx.peix(
    `themeRead(${JSON.stringify(FILES.iTerm2.replace(plistColor('Background Color', '101820'), `<key>Background Color</key><dict>${['Red', 'Green', 'Blue'].map((channel, index) => `<key>${channel} Component</key><integer>${index === 2 ? 1 : 0}</integer>`).join('')}</dict>`))})`,
  );

  ctx.assert.equal(integers.bg, '#0000ff', 'iTerm2: a channel of 0 or 1 as <integer>');

  ctx.assert.equal(
    (await ctx.peix(`themeRead(${JSON.stringify(FILES.base16.replace('"Harbour"', '"Facade"'))})`)).name,
    'Facade',
    'a name of six hex letters, a name',
  );

  // base16-xresources (2026-12-02): its keys name `#define`s, none of which is the theme's name
  const xdefs = await ctx.peix(
    `themeRead(${JSON.stringify(`! Base16 Harbour\n${SIXTEEN.map((hex, index) => `#define base${String(index).padStart(2, '0')} #${hex}`).join('\n')}\n*.foreground: base07\n*.background: #101820\n${SIXTEEN.map((hex, index) => `*.color${index}: base${String(index).padStart(2, '0')}`).join('\n')}`)})`,
  );

  ctx.assert.equal(xdefs.format, 'Xresources', 'base16-xresources: read');
  ctx.assert.equal(xdefs.name, 'Base16 Harbour', 'its name its comment’s, not a #define');

  ctx.assert.deepEqual(
    xdefs.ansi,
    SIXTEEN.map(hex => `#${hex}`),
    'the sixteen through their #defines',
  );

  // the mirror's black (2026-12-02): a light file's dark half keeps its black dark, a dark file's light half its ink
  const luma = hex => [1, 3, 5].reduce((sum, at) => sum + parseInt(hex.slice(at, at + 2), 16), 0) / 3;
  const mirroredDark = await ctx.peix(`themeMirror(${JSON.stringify(HARBOUR_DAY)})`);
  const mirroredLight = await ctx.peix(`themeMirror(${JSON.stringify(HARBOUR)})`);

  ctx.assert.ok(luma(mirroredDark.ansi[0]) < luma(mirroredDark.ansi[7]), 'the dark half’s black under its white');
  ctx.assert.ok(luma(mirroredDark.ansi[0]) < 160, `the dark half’s black no light ink (${mirroredDark.ansi[0]})`);
  ctx.assert.equal(mirroredLight.ansi[0], mirroredLight.ink, 'the light half’s black its ink');

  // ⌥⌘Y › ＋ New theme: the maker, From colours on Deep sea's; the board wears its dark half, the dialog no veil
  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#themes').open`, { what: 'the picker' });

  ctx.assert.ok(
    await ctx.evaluate(
      `(tile => !!tile && !tile.closest('.tw') && +tile.dataset.i === document.querySelectorAll('#themegrid .tt[data-i]').length - 1)(document.querySelector('#themegrid .tt.new'))`,
    ),
    'the grid ends with ＋ New theme, no family: the arrows’ last stop (2026-11-29)',
  );

  await click('#themeNewTile');

  await ctx.waitFor(`document.querySelector('#tmaker').open && !document.querySelector('#themes').open`, {
    what: 'the maker',
  });

  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-dark'`, { what: 'the draft worn' });
  ctx.assert.equal(await root('--bg'), '#0f1a24', 'Deep sea’s ground on the board');
  ctx.assert.equal(await text('#tmaker .tmtab[aria-selected="true"]'), 'From colours', 'From colours to begin with');

  ctx.assert.equal(
    await ctx.evaluate(`getComputedStyle(document.querySelector('#tmaker'), '::backdrop').backgroundColor`),
    'rgba(0, 0, 0, 0)',
    'no veil: the board beside it is the preview',
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#tmChecks li').length`),
    4,
    'four checks of the half shown',
  );

  await ctx.settle();
  await ctx.shot('colours');

  // a light ground: the light half worn, the dark one mirrored from it
  await click('#tmaker [data-preset="4"]');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-light'`, { what: 'Paper’s light half' });
  ctx.assert.equal(await root('--bg'), '#f3efe6', 'Paper’s ground');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#tmName').value`), 'Paper', 'the preset names it');
  await click('#tmHalf [data-half="dark"]');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-dark'`, { what: 'the dark half shown' });
  out.paperDark = await root('--bg');

  // the ground typed: both halves made again
  await ctx.fill('#tmaker .tmhex[data-seed="ground"]', '#1a1f17');

  await ctx.waitFor(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() === '#1a1f17'`, {
    what: 'the ground typed',
  });

  // a ground half typed is no ground (2026-12-02): #1a2 on the way to a colour makes nothing
  await ctx.evaluate(
    `(box => { box.value = '#1a2'; box.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#tmaker .tmhex[data-seed="ground"]'))`,
  );

  await frame();
  ctx.assert.equal(await root('--bg'), '#1a1f17', 'three digits typed: the ground as it was');

  // From a theme: Catppuccin, its accent a step lighter, counted; Undo takes it back
  await click('#tmaker .tmtab[data-tab="theme"]');

  await ctx.evaluate(
    `(s => { s.value = 'catppuccin'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#tmBase'))`,
  );

  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-dark'`, { what: 'a draft' });
  await frame();
  ctx.assert.equal(await root('--bg'), '#1e1e2e', 'Catppuccin’s ground');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#tmName').value`), 'My Catppuccin', 'named for it');
  ctx.assert.match(await text('#tmCount'), /Nothing changed/, 'nothing changed yet');
  await click('#tmaker .tmr[data-k="accent"]');
  await ctx.waitFor(`!!document.querySelector('#tmaker .tmed[data-ed="accent"]')`, { what: 'the accent’s editor' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#tmaker .tmed .tmhex').value`), '#cba6f7', 'its hex');
  await slide(2, 30);
  await frame();
  const accent = await ctx.evaluate(`document.querySelector('#tmaker .tmed .tmhex').value`);

  ctx.assert.notEqual(accent, '#cba6f7', 'the hue moved');
  ctx.assert.equal(await root('--accent'), accent, 'the board’s accent follows');
  ctx.assert.match(await text('#tmCount'), /^1 colour changed/, 'one colour changed');
  await slide(0, 0.5);
  await frame();
  ctx.assert.match(await text('#tmCount'), /^1 colour changed/, 'still the one colour');

  ctx.assert.match(
    await text('#tmaker .tmr[data-k="accent"] .tmchip'),
    /→/,
    'a dark accent on a dark ground: its chip says where the board moves it',
  );

  await ctx.settle();
  await ctx.shot('tweak');
  await click('#tmUndo');
  await frame();
  ctx.assert.equal(await root('--accent'), '#cba6f7', 'Undo: the accent as it was — the drag one step');
  ctx.assert.match(await text('#tmCount'), /Nothing changed/, 'and nothing counted');

  // Undo over a new start (2026-12-02): the start back with the colours, its count and its Revert
  await slide(2, 30);
  await frame();
  ctx.assert.match(await text('#tmCount'), /^1 colour changed/, 'one colour changed again');

  await ctx.evaluate(
    `(s => { s.value = 'nord'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#tmBase'))`,
  );

  await frame();
  ctx.assert.equal(await root('--bg'), '#2e3440', 'Nord’s ground');
  await click('#tmUndo');
  await frame();
  ctx.assert.equal(await root('--bg'), '#1e1e2e', 'Undo: Catppuccin’s ground again');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#tmBase').value`), 'catppuccin', 'and its start');
  ctx.assert.match(await text('#tmCount'), /^1 colour changed/, 'counted against Catppuccin');
  await click('#tmUndo');
  await frame();
  ctx.assert.match(await text('#tmCount'), /Nothing changed/, 'one more Undo: nothing changed');

  // Undo from the other half (2026-12-03): the half the change was made in shown again, the change undone there
  const shownHalf = () => ctx.evaluate(`document.querySelector('#tmHalf [aria-checked="true"]')?.dataset.half`);

  await ctx.evaluate(
    `document.querySelector('#tmaker .tmed[data-ed="accent"]') || document.querySelector('#tmaker .tmr[data-k="accent"]').click()`,
  );

  await ctx.waitFor(`!!document.querySelector('#tmaker .tmed[data-ed="accent"]')`, { what: 'the accent’s editor' });
  await slide(2, 30);
  await frame();
  await click('#tmHalf [data-half="light"]');
  await frame();
  ctx.assert.equal(await shownHalf(), 'light', 'the light half shown');
  await click('#tmUndo');
  await frame();
  ctx.assert.equal(await shownHalf(), 'dark', 'Undo: the dark half shown again');
  ctx.assert.equal(await root('--accent'), '#cba6f7', '…its accent as it was');
  ctx.assert.match(await text('#tmCount'), /Nothing changed/, '…nothing changed');

  // a syntax colour by its chip
  await click('#tmaker .tmc[data-k="hl:1"]');
  await ctx.waitFor(`!!document.querySelector('#tmaker .tmed[data-ed="hl:1"]')`, { what: 'the keywords’ editor' });
  await ctx.fill('#tmaker .tmed .tmhex', '#ff8800');
  await frame();
  ctx.assert.equal(await root('--hl-key'), '#ff8800', 'the keywords’ colour on the board');

  // Import: Harbour, as Ghostty writes it; the light half mirrored
  await click('#tmaker .tmtab[data-tab="import"]');
  await ctx.fill('#tmPaste', HARBOUR);

  await ctx.waitFor(`/Read as Ghostty/.test(document.querySelector('#tmaker .tmread')?.textContent || '')`, {
    what: 'the file read',
  });

  await frame();
  ctx.assert.equal(await root('--bg'), '#101820', 'its background, the chat’s ground');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#tmName').value`),
    'Harbour',
    'its name from its first line',
  );

  ctx.assert.ok(
    await ctx.evaluate(`document.querySelectorAll('#tmaker .tmm').length >= 12`),
    'where each colour came from',
  );

  ctx.assert.equal(await root('--accent'), '#f2a65a', 'the accent its cursor');
  await ctx.settle();
  await ctx.shot('import');
  await click('#tmHalf [data-half="light"]');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-light'`, { what: 'the mirrored light half' });
  out.mirroredLight = await root('--bg');
  await ctx.settle();
  await ctx.shot('import-light');

  // the light half its own file (2026-11-29): its box empty under the Light half, a light file pasted, the dark half kept
  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#tmPaste').value`),
    '',
    'the light half’s own box, empty',
  );

  ctx.assert.match(await text('#tmaker .tmother'), /dark half is its own file’s, Harbour/, 'the dark half said');
  await ctx.fill('#tmPaste', HARBOUR_DAY);

  await ctx.waitFor(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() === '#f7f4ec'`, {
    what: 'the light half Harbour Day’s',
  });

  ctx.assert.match(await text('#tmaker .tmread'), /Harbour Day.*The light half/, 'read for the light half');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#tmName').value`),
    'Harbour',
    'the name the first file’s',
  );

  await ctx.settle();
  await ctx.shot('import-both');
  await click('#tmHalf [data-half="dark"]');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-dark'`, { what: 'the dark half again' });
  ctx.assert.equal(await root('--bg'), '#101820', 'the dark half still Harbour’s');

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#tmPaste').value`),
    /^# Harbour\n/,
    'its own box, its file',
  );

  ctx.assert.match(await text('#tmaker .tmother'), /light half is its own file’s, Harbour Day/, 'the light half said');

  // a light file under the dark half, the light half having its own: said, and not taken for the light half
  await ctx.fill('#tmPaste', HARBOUR_DAY);

  await ctx.waitFor(
    `/the light half has its own file/.test(document.querySelector('#tmaker .tmread.serr')?.textContent || '')`,
    {
      what: 'refused, said',
    },
  );

  await click('#tmHalf [data-half="light"]');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-light'`, { what: 'the light half' });
  ctx.assert.equal(await root('--bg'), '#f7f4ec', 'the light half untouched');
  await click('#tmHalf [data-half="dark"]');
  await ctx.fill('#tmPaste', HARBOUR);
  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-dark'`, { what: 'the dark half again' });

  await ctx.waitFor(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() === '#101820'`, {
    what: 'Harbour again',
  });

  // Paint on the board: the maker away, the chat's ground clicked, a step lighter from the popover
  await click('#tmPaint');

  await ctx.waitFor(`document.querySelector('#tpaint').open && !document.querySelector('#tmaker').open`, {
    what: 'painting',
  });

  ctx.assert.equal(
    await ctx.evaluate(`'painting' in document.documentElement.dataset`),
    true,
    'the board marked as painted on',
  );

  const spot = await ctx.evaluate(
    `(r => ({ x: Math.round(r.left + 12), y: Math.round(r.bottom - 60) }))(document.querySelector('#log').getBoundingClientRect())`,
  );

  const before = await ctx.evaluate(`location.hash`);

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: spot.x, y: spot.y });

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: spot.x,
    y: spot.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: spot.x,
    y: spot.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });

  await ctx.waitFor(`!document.querySelector('#tpPop').hidden`, { what: 'the colour clicked' });
  out.painted = await text('#tpPop .tphead code');
  ctx.assert.equal(out.painted, 'bg', 'the transcript’s ground is the chat’s');
  ctx.assert.equal(await ctx.evaluate(`location.hash`), before, 'nothing on the board answered the click');

  ctx.assert.ok(
    await ctx.evaluate(`document.querySelectorAll('.tpsame').length > 0`),
    'the other places it paints, dashed',
  );

  // the popover holds its editor whole (2026-11-29: a long *Back to …* pushed it wider than the popover, clipped and
  // scrolled sideways): with the name of a theme as long as Everforest Light's, nothing past its edge, no sideways scroll
  await ctx.evaluate(`document.querySelector('#tpPop .tmback').textContent = 'Back to Everforest Light’s'`);
  await ctx.settle();

  const fits = JSON.parse(
    await ctx.evaluate(`(pop => {
      const edge = pop.getBoundingClientRect().right - parseFloat(getComputedStyle(pop).paddingRight);
      const out = [...pop.querySelectorAll('.tmed *')].filter(el => el.getBoundingClientRect().right > edge + 0.5);
      return JSON.stringify({ sideways: pop.scrollWidth > pop.clientWidth, past: out.map(el => el.className || el.tagName) });
    })(document.querySelector('#tpPop'))`),
  );

  ctx.assert.deepEqual(fits, { sideways: false, past: [] }, 'the editor inside the popover, no sideways scroll');
  await ctx.shot('paint');
  const step = await ctx.evaluate(`document.querySelectorAll('#tpPop .tpsw .tmc')[2].dataset.hex`);

  await click(`#tpPop .tpsw .tmc[data-hex="${step}"]`);
  await frame();
  ctx.assert.equal(await root('--bg'), step, 'a step from the ground, on the board');

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`document.querySelector('#tpPop').hidden && document.querySelector('#tpaint').open`, {
    what: 'Esc: the colour away',
  });

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`!document.querySelector('#tpaint').open && document.querySelector('#tmaker').open`, {
    what: 'Esc again: the maker back',
  });

  ctx.assert.equal(await ctx.evaluate(`'painting' in document.documentElement.dataset`), false, 'the board let go');
  ctx.assert.equal(await root('--bg'), step, 'the painted ground kept');

  // the server keeps a theme only whole
  const bad = await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ themes: { custom: { bad: { name: 'Bad', dark: { bg: 'red' } } } } }),
  });

  ctx.assert.equal(bad.status, 400, 'a half with a colour not #rrggbb is refused');
  ctx.assert.match(bad.body.error, /bad\.dark\.bg/, 'and says which');

  // Save: into the setup, worn
  await click('#tmSave');
  await ctx.waitFor(`!document.querySelector('#tmaker').open`, { what: 'saved' });
  await ctx.waitFor(`document.documentElement.dataset.skin === 'my-harbour-dark'`, { what: 'Harbour worn' });
  const saved = (await ctx.server.api('api/config')).body.themes.custom;

  ctx.assert.deepEqual(Object.keys(saved), ['harbour'], 'in the setup, under its name');
  ctx.assert.equal(saved.harbour.dark.bg, step, 'the painted ground');
  ctx.assert.ok(saved.harbour.light?.bg, 'and a light half');
  ctx.assert.equal(saved.harbour.dark.ansi.length, 16, 'the terminal’s sixteen');
  ctx.assert.equal((await ctx.peix('prefs()')).theme, 'my-harbour', 'the family worn');
  ctx.assert.equal(await root('--bg'), step, 'worn as made');

  // a light half left to the board's own (null in the setup, as one saved so before 2026-11-29): edited and saved below,
  // it stays so
  const put = await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ themes: { custom: { harbour: { ...saved.harbour, light: null } } } }),
  });

  ctx.assert.equal(put.status, 200, 'Harbour with no light half of its own');
  ctx.assert.equal((await ctx.server.api('api/config')).body.themes.custom.harbour.light, null, '…so in the setup');

  // a reload: the first paint is it, before the snapshot
  await ctx.reload();
  ctx.assert.equal(await skin(), 'my-harbour-dark', 'Harbour after a reload');

  // the picker: Harbour in Yours, first; its menu edits it and deletes it
  // the menu's rows as shown — none while it is put away
  const menuRows = () =>
    ctx
      .evaluate(
        `JSON.stringify(document.querySelector('#thmenu').hidden ? [] : [...document.querySelectorAll('#thmenu button')].map(b => b.textContent))`,
      )
      .then(JSON.parse);

  const row = name =>
    ctx.evaluate(
      `[...document.querySelectorAll('#thmenu button')].find(b => b.textContent.startsWith(${JSON.stringify(name)})).click()`,
    );

  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#themes').open`, { what: 'the picker again' });
  ctx.assert.match(await text('#themegrid .tt.sel .nm'), /^Harbour.*worn/, 'Harbour, worn');
  ctx.assert.match(await text('#themegrid .tsec'), /^Yours/, 'in Yours, first');
  await ctx.settle();
  await ctx.shot('picker');
  await click('#themegrid .tw.sel .tmore');
  await ctx.waitFor(`!document.querySelector('#thmenu').hidden`, { what: 'Harbour’s menu' });
  ctx.assert.deepEqual(await menuRows(), ['Edit…⌘E', 'Duplicate', 'Delete…'], 'one of yours: edit, duplicate, delete');
  await row('Edit…');
  await ctx.waitFor(`document.querySelector('#tmaker').open`, { what: 'the maker on Harbour' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#tmName').value`), 'Harbour', 'its name');
  ctx.assert.equal(await text('#tmaker .tmtab[aria-selected="true"]'), 'From a theme', 'its colours to change');
  // worn a frame after the maker opens (2026-12-03: read at once, one run in eight failed)
  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-dark'`, { what: 'the draft worn' });
  await click('#tmHalf [data-half="light"]');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-light'`, { what: 'its light half, to look at' });
  ctx.assert.match(await text('#tmCount'), /Nothing changed/, 'the board’s own light, as it stands');
  await click('#tmSave');

  await ctx.waitFor(
    `!document.querySelector('#tmaker').open && document.documentElement.dataset.skin === 'my-harbour-dark'`,
    { what: 'saved again' },
  );

  const again = (await ctx.server.api('api/config')).body.themes.custom.harbour;

  ctx.assert.equal(again.light, null, 'its light half still the board’s own, left as it was');
  ctx.assert.equal(again.dark.bg, step, 'its dark half as it was');

  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#themes').open`, { what: 'the picker, to delete' });
  await click('#themegrid .tw.sel .tmore');
  await ctx.waitFor(`!document.querySelector('#thmenu').hidden`, { what: 'the menu' });
  await row('Delete…');
  ctx.assert.match((await menuRows())[0], /^Delete Harbour/, 'asks once');
  await row('Delete Harbour');
  await ctx.waitFor(`!document.querySelector('#themegrid .tt.mine')`, { what: 'Harbour gone' });
  ctx.assert.deepEqual((await ctx.server.api('api/config')).body.themes.custom, {}, 'gone from the setup');
  // the theme worn gone: the board's default worn, Graphite (2026-12-13), not the one worn before it
  ctx.assert.equal((await ctx.peix('prefs()')).theme, 'graphite', 'the board’s default worn');
  await click('#themes');

  await ctx.waitFor(`!document.querySelector('#themes').open && document.documentElement.dataset.skin === 'graphite'`, {
    what: 'Graphite, dark',
  });

  await ctx.settle(); // the grid's close out, its event and fade, before it opens again

  // a theme of the board's made one of yours: Duplicate as yours, in Yours at once, Gruvbox still the one selected
  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#themes').open`, { what: 'the picker' });
  await ctx.fill('#themeq', 'gruv');

  await ctx.waitFor(`document.querySelector('#themegrid .tt.sel .nmt')?.textContent === 'Gruvbox'`, {
    what: 'Gruvbox',
  });

  await click('#themegrid .tw.sel .tmore');
  await ctx.waitFor(`!document.querySelector('#thmenu').hidden`, { what: 'Gruvbox’s menu' });
  ctx.assert.deepEqual(await menuRows(), ['Edit…⌘E', 'Duplicate as yours'], 'one of the board’s, unchanged: no Reset');
  await row('Duplicate as yours');

  await ctx.waitFor(`document.querySelector('#themegrid .tt.mine .nmt')?.textContent === 'Gruvbox copy'`, {
    what: 'Gruvbox copy, in Yours',
  });

  ctx.assert.equal(await text('#themegrid .tt.sel .nmt'), 'Gruvbox', 'Gruvbox still selected');

  const copy = (await ctx.server.api('api/config')).body.themes.custom['gruvbox-copy'];

  ctx.assert.equal(copy?.dark?.bg, '#282828', 'Gruvbox’s dark ground');
  ctx.assert.equal(copy?.light?.bg, '#fbf1c7', 'and its light');
  ctx.assert.equal(await skin(), 'gruvbox', 'the board behind still Gruvbox');

  await ctx.evaluate(
    `document.querySelector('#themeq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`!document.querySelector('#themes').open && document.documentElement.dataset.skin === 'graphite'`, {
    what: 'closed, nothing worn but Graphite',
  });

  return out;
}
