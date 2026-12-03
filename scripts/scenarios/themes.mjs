// Themes (2026-10-10), in families (2026-11-01, round XVII): a theme is a dark half and a light half, and Settings ›
// Appearance (Auto · Dark · Light) picks the half. A project painted blue in the setup and a chat in it. What this
// checks: ⌥⌘Y opens the grid of families on the one worn (the board's own); typing finds Black — the board's own on
// true black, its projects' colours as set till its hues are edited (2026-12-02) —, an arrow previews the next, Tokyo Night — the root wears its data-skin,
// the tokens follow, the card's blue moves to the theme's own blue, the frame round the chat is the theme's darkest
// (every theme framed, round XVII's C1) — and Esc puts the board's own back. ⏎ wears a family in the appearance picked
// (2026-10-12): Dark stays dark when the system turns light, Light is light in a dark system, a reload keeps it, and
// the first paint is it (the head's script). Following macOS (Auto, the default) wears each appearance's half; a
// family typed for by its light half's name is found; a family with one half wears the board's own for the other.
// Settings names the theme worn, a click on it the grid in its place, and Settings back once the grid closes
// (2026-11-28). A tile clicked is an arrow's move, previewed with the grid still up, and only ⏎ wears it (2026-11-28),
// or a double-click on it (2026-11-29); another theme shown, by a click or an arrow, spreads in a circle from its tile,
// and wearing it is at once (2026-12-01);
// a look picked in Settings spreads from where it was. A board saved with the two slots, a frame or a theme gone comes
// over to a family.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-themes-');
const cwd = join(dir, 'blue-repo');

const BLUE = '#3b7ddd';

mkdirSync(cwd, { recursive: true });

export const meta = { server: true, fixture: 'auto', prefs: { skinFollow: false, look: 'dark' } }; // the board's own, dark: the harness follows the system

export default async function (ctx) {
  const out = {};
  const now = Date.now();
  const projects = { 'blue-repo': { color: BLUE } };

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projects }),
  });

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'A blue chat',
      prompt: 'paint it',
      reply: 'Painted.\n\n```js\nconst blue = 1;\n```',
      at: new Date(now - 60_000),
    },
  ]);

  const [chat] = chats;

  const media = dark =>
    ctx.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }],
    });

  const root = property =>
    ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(property)}).trim()`);

  const skin = () => ctx.evaluate(`document.documentElement.dataset.skin || null`);

  const repo = () =>
    ctx.evaluate(
      `document.querySelector('#slist > .card[data-id="${chat.id}"]')?.style.getPropertyValue('--repo') || null`,
    );

  const keyIn = key =>
    ctx.evaluate(
      `document.querySelector('#themeq').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true }))`,
    );

  const escape = () =>
    ctx.evaluate(
      `document.querySelector('#themeq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))`,
    );

  const look = () => ctx.evaluate(`document.documentElement.dataset.theme`);

  const prefs = async (...keys) => {
    const stored = await ctx.peix('prefs()');

    return Object.fromEntries(keys.map(key => [key, stored[key] ?? null]));
  };

  const pick = async (query, skinKey) => {
    await ctx.key('KeyY');
    await ctx.waitFor(`document.querySelector('#themes').open`, { what: `the grid, for ${query}` });
    await ctx.fill('#themeq', query);

    await ctx.waitFor(`(document.documentElement.dataset.skin || null) === ${JSON.stringify(skinKey)}`, {
      what: `${query} previewed`,
    });
  };

  const appearance = async mode => {
    await ctx.evaluate(`document.querySelector('#lookPick [data-look="${mode}"]').click()`);

    await ctx.waitFor(
      `window.peix.prefs().skinFollow === ${mode === 'auto'}${mode === 'auto' ? '' : ` && window.peix.prefs().look === '${mode}'`}`,
      { what: `Appearance › ${mode}` },
    );
  };

  /** Settings › Appearance as it reads: the appearance, the family picked and what its line says. */
  const pane = () =>
    ctx
      .evaluate(
        `JSON.stringify({ mode: document.querySelector('#lookPick [aria-checked="true"]')?.dataset.look,
    theme: document.querySelector('#themeBtn').dataset.fam, name: document.querySelector('#themeBtn span').textContent, say: document.querySelector('#themeSay').textContent })`,
      )
      .then(JSON.parse);

  // a real press, the mouse's and the keyboard's, so the focus is the page's
  const press = async el => {
    const at = await ctx.evaluate(
      `(b => (r => ({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }))(b.getBoundingClientRect()))(${el})`,
    );

    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', {
        type,
        x: at.x,
        y: at.y,
        button: 'left',
        buttons: type === 'mousePressed' ? 1 : 0,
        clickCount: 1,
      });
    }
  };

  const hit = async (key, code, vk) => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk });
    }
  };

  const grounds = () =>
    ctx.evaluate(
      `['body', '#sessions', '#sbar', '#chat'].map(s => getComputedStyle(document.querySelector(s)).backgroundColor).concat(getComputedStyle(document.querySelector('#chat')).marginTop)`,
    );

  await media(true);

  await ctx.waitFor(
    `document.querySelector('#slist > .card[data-id="${chat.id}"]')?.style.getPropertyValue('--repo') === '${BLUE}'`,
    { what: "the project's blue", timeout: 10000 },
  );

  await ctx.openChat(chat.id);
  ctx.assert.deepEqual([await skin(), await look()], [null, 'dark'], 'the board’s own, dark, to begin with');
  out.ownBg = await root('--bg');

  // ⌥⌘Y: a tile a family, on the board's own; typed, Black (2026-10-30), the board's own on true black, its projects'
  // colours as set; then Tokyo Night, the board behind wearing its dark half
  await ctx.key('KeyY');

  await ctx.waitFor(
    `document.querySelector('#themes').open && document.querySelectorAll('#themegrid .tt[data-i]:not(.new)').length === 13`,
    { what: 'the grid of families' },
  );

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#themegrid .tt.sel .nm').textContent`),
    /^peixAIrada.*worn.*dark$/,
    'the board’s own, worn, is selected',
  );

  await keyIn('ArrowRight');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'tokyo-night'`, { what: 'the preview' });
  ctx.assert.equal(await root('--bg'), '#1a1b26', "Tokyo Night's ground");

  ctx.assert.equal(
    await root('--term-sel'),
    'rgba(122, 162, 247, .3)',
    'the drawer’s selection the accent at 30 %, written as xterm reads one: it parses no color-mix(), and drew none',
  );

  ctx.assert.equal(await repo(), '#7aa2f7', 'the blue project in the theme’s blue');

  ctx.assert.deepEqual(
    await grounds(),
    ['rgb(22, 22, 30)', 'rgb(22, 22, 30)', 'rgb(22, 22, 30)', 'rgb(26, 27, 38)', '8px'],
    'the frame its crust — the window, the list, the status bar —, the chat a sheet in it',
  );

  await ctx.settle();
  await ctx.shot('preview');
  await ctx.fill('#themeq', 'black');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'black'`, { what: 'Black previewed' });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#themegrid .tt[data-i]').length`),
    2,
    'Black and Matte Black',
  );

  ctx.assert.deepEqual(
    [await root('--bg'), await root('--term-bg'), await repo()],
    ['#000000', '#000000', BLUE],
    'Black: the ground and the terminal black, the blue project its own blue',
  );

  ctx.assert.equal(
    await ctx.evaluate(`getComputedStyle(document.querySelector('#chat')).backgroundColor`),
    'rgb(0, 0, 0)',
    'the chat’s panel black',
  );

  ctx.assert.equal(
    await ctx.evaluate(`getComputedStyle(document.querySelector('#log')).backgroundImage`),
    'none',
    'no wash over the transcript',
  );

  await ctx.settle();
  await ctx.shot('black');
  await escape();

  await ctx.waitFor(`!document.querySelector('#themes').open && !document.documentElement.dataset.skin`, {
    what: 'Esc puts the board’s own back',
  });

  ctx.assert.equal(await repo(), BLUE, 'the blue back as set');

  // ⏎ wears Gruvbox, its dark half under Dark
  await pick('gruv', 'gruvbox');
  await keyIn('Enter');

  await ctx.waitFor(`!document.querySelector('#themes').open && document.documentElement.dataset.skin === 'gruvbox'`, {
    what: 'Gruvbox kept',
  });

  ctx.assert.deepEqual(await prefs('theme', 'look', 'skinFollow', 'skin', 'skinDark'), {
    theme: 'gruvbox',
    look: 'dark',
    skinFollow: false,
    skin: null,
    skinDark: null,
  });

  ctx.assert.deepEqual(
    await ctx.evaluate(`['#sbar', '#sessions'].map(s => getComputedStyle(document.querySelector(s)).backgroundColor)`),
    ['rgb(29, 32, 33)', 'rgb(29, 32, 33)'],
    'the list and the status bar on the frame, Gruvbox’s crust',
  );

  ctx.assert.deepEqual(
    await pane(),
    { mode: 'dark', theme: 'gruvbox', name: 'Gruvbox', say: 'Its dark half' },
    'Settings: Dark, Gruvbox',
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#slTheme b').textContent`),
    'Themes',
    'the row named for the grid it opens (2026-11-29)',
  );

  await ctx.waitFor(
    `document.querySelector('#slist > .card[data-id="${chat.id}"]')?.style.getPropertyValue('--repo') === '#83a598'`,
    { what: "the blue in Gruvbox's blue" },
  );

  await ctx.settle();
  out.shot = await ctx.shot('gruvbox');

  // the system turns light: the board stays in Gruvbox, dark
  await media(false);
  await ctx.sleep(300);

  ctx.assert.deepEqual(
    [await skin(), await look(), await root('--bg')],
    ['gruvbox', 'dark', '#282828'],
    'Gruvbox, dark, in a light system',
  );

  // the system dark again, Light picked: the family's light half in a dark system — its tokens and its native controls
  await media(true);
  await appearance('light');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'gruvbox-light'`, { what: 'Gruvbox Light' });

  ctx.assert.deepEqual(
    [await look(), await root('--bg'), await ctx.evaluate(`getComputedStyle(document.documentElement).colorScheme`)],
    ['light', '#fbf1c7', 'light'],
    "Gruvbox Light's ground, light, in a dark system",
  );

  ctx.assert.deepEqual(
    await pane(),
    { mode: 'light', theme: 'gruvbox', name: 'Gruvbox', say: 'Its light half' },
    'Settings: Light, the same family',
  );

  await ctx.settle();
  await ctx.shot('gruvbox-light');

  // a reload keeps it; the head's script paints the first frame in it — or in the system's, following it or with no prefs
  await ctx.reload();

  await ctx.waitFor(`document.documentElement.dataset.skin === 'gruvbox-light'`, {
    what: 'Gruvbox Light after a reload',
  });

  ctx.assert.equal(await look(), 'light', 'light after a reload, in a dark system');

  out.head = JSON.parse(
    await ctx.evaluate(`JSON.stringify((src => [[{ look: 'light' }, true], [{ look: 'light', skinFollow: true }, true], [{ look: 'dark' }, false], [null, false], ['{', true]].map(([p, dark]) => {
    const doc = { documentElement: { dataset: {} } };
    new Function('localStorage', 'matchMedia', 'document', src)({ getItem: () => p === null ? null : typeof p === 'string' ? p : JSON.stringify(p) }, () => ({ matches: dark }), doc);
    return doc.documentElement.dataset.theme;
  }))(document.head.querySelector('script').textContent))`),
  );

  ctx.assert.deepEqual(
    out.head,
    ['light', 'dark', 'dark', 'light', 'dark'],
    'the first paint: the appearance picked, else the system',
  );

  // following macOS: each appearance its half
  await appearance('auto');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'gruvbox'`, { what: 'the dark half in a dark system' });

  ctx.assert.deepEqual(await pane(), {
    mode: 'auto',
    theme: 'gruvbox',
    name: 'Gruvbox',
    say: 'Its dark half now; its light half when macOS turns light',
  });

  await media(false);

  await ctx.waitFor(
    `document.documentElement.dataset.skin === 'gruvbox-light' && document.documentElement.dataset.theme === 'light'`,
    { what: 'the light half in a light system' },
  );

  // a family found by its light half's name, previewed in the light, worn day and night
  await pick('latte', 'catppuccin-latte');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#themenote').textContent`),
    'Catppuccin — ⏎ or a double-click wears it',
  );

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#themegrid .tt.sel .nm').textContent`),
    /^Catppuccin.*Latte$/,
    'the tile names the half it shows',
  );

  await keyIn('Enter');

  await ctx.waitFor(
    `!document.querySelector('#themes').open && document.documentElement.dataset.skin === 'catppuccin-latte'`,
    { what: 'Latte kept in the light' },
  );

  await media(true);

  await ctx.waitFor(`document.documentElement.dataset.skin === 'catppuccin'`, {
    what: 'Catppuccin’s dark half in the dark',
  });

  // Settings' theme (2026-11-28; a swatch a family before): the one worn, a click opens the grid on it in Settings'
  // place, and the grid closed — ⏎ or Esc — brings Settings back, the row naming what is worn
  const settingsUp = async () => {
    await ctx.cmd('Comma');
    await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'Settings' });
    await ctx.evaluate(`document.querySelector('.stabs [data-tab="look"]').click()`);
    await ctx.waitFor(`!document.querySelector('#spLook').hidden`, { what: 'Appearance' });
    await ctx.settle();
  };

  const toGrid = async on => {
    await press(`document.querySelector('#themeBtn')`);

    await ctx.waitFor(
      `document.querySelector('#themes').open && !document.querySelector('#settings').open && document.querySelector('#themegrid .tt.sel .nmt')?.textContent === ${JSON.stringify(on)}`,
      { what: `the grid in Settings' place, on ${on}` },
    );
  };

  const backIn = async what =>
    ctx.waitFor(`!document.querySelector('#themes').open && document.querySelector('#settings').open`, {
      what: `Settings back: ${what}`,
    });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#spLook [data-fam]').length`),
    1,
    'one theme in Settings, not a swatch a family',
  );

  await settingsUp();
  ctx.assert.equal((await pane()).name, 'Catppuccin', 'the row names the theme worn');
  await toGrid('Catppuccin');
  await ctx.fill('#themeq', 'rose');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'rose-pine'`, { what: 'Rosé Pine shown' });
  const spreads = () => ctx.evaluate(`window.peix.motion().filter(m => m.kind === 'look').length`);
  const beforeWorn = await spreads();

  /** The circle a theme spreads in, while it runs: its centre. */
  const circle = async () => {
    await ctx.waitFor(`document.getAnimations().some(a => a.id === 'reveal-look')`, {
      what: 'the circle',
      timeout: 3000,
    });

    return ctx.evaluate(
      `(a => /at ([\\d.]+)px ([\\d.]+)px/.exec(a.effect.getKeyframes()[0].clipPath).slice(1).map(Number))(document.getAnimations().find(a => a.id === 'reveal-look'))`,
    );
  };

  const near = (one, two) => Math.hypot(one[0] - two[0], one[1] - two[1]) < 1;

  await hit('Enter', 'Enter', 13);
  await backIn('Rosé Pine worn');

  // worn at once: the circle is a theme's switch, not its wearing (2026-12-01) — typing showed it at once too
  await ctx.settle();
  ctx.assert.equal(await spreads(), beforeWorn, 'worn from Settings at once, no circle');

  await ctx.waitFor(`document.documentElement.dataset.skin === 'rose-pine'`, { what: 'Rosé Pine on the board' });
  ctx.assert.equal((await prefs('theme')).theme, 'rose-pine', 'kept');
  ctx.assert.equal((await pane()).name, 'Rosé Pine', 'the row names it');

  ctx.assert.equal(
    (await pane()).say,
    'Its dark half now; Dawn when macOS turns light',
    'the line under it says which half when, not the name again (2026-11-28)',
  );

  ctx.assert.equal(await ctx.evaluate(`document.activeElement?.id`), 'sq', 'the keys in Settings’ search, as opened');
  await ctx.settle();
  await ctx.shot('settings-theme');
  await media(false);

  await ctx.waitFor(`document.documentElement.dataset.skin === 'rose-pine-dawn'`, {
    what: 'Rosé Pine Dawn in the light',
  });

  // Esc in the grid: what was worn, and Settings back
  await toGrid('Rosé Pine');
  await hit('ArrowRight', 'ArrowRight', 39);
  await ctx.waitFor(`document.documentElement.dataset.skin !== 'rose-pine-dawn'`, { what: 'the next shown' });
  await hit('Escape', 'Escape', 27);
  await backIn('Esc');
  await ctx.waitFor(`document.documentElement.dataset.skin === 'rose-pine-dawn'`, { what: 'Rosé Pine Dawn put back' });
  ctx.assert.equal((await prefs('theme')).theme, 'rose-pine', 'nothing kept');

  // a family of one half: Black's light is the board's own
  await toGrid('Rosé Pine');
  await ctx.fill('#themeq', 'black');

  await ctx.waitFor(`document.querySelector('#themegrid .tt.sel .nmt').textContent === 'Black'`, {
    what: 'Black first',
  });

  await hit('Enter', 'Enter', 13);
  await backIn('Black worn');

  await ctx.waitFor(`window.peix.prefs().theme === 'black' && !document.documentElement.dataset.skin`, {
    what: 'Black, in the light the board’s own',
  });

  ctx.assert.deepEqual(await pane(), {
    mode: 'auto',
    theme: 'black',
    name: 'Black',
    say: 'peixAIrada light now; its dark half when macOS turns dark',
  });

  await escape();
  await ctx.waitFor(`!document.querySelector('#settings').open`, { what: 'Settings closed' });

  await media(true);
  await ctx.waitFor(`document.documentElement.dataset.skin === 'black'`, { what: 'Black in the dark' });

  // Black keeps a project's colour as set (asSet) — till its hues are changed (2026-12-02): then they are worn
  const setThemes = async edits => {
    const themes = (await ctx.server.api('api/config')).body.themes;

    const put = await ctx.server.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ themes: { ...themes, edits } }),
    });

    ctx.assert.equal(put.status, 200);
  };

  ctx.assert.equal(await repo(), BLUE, 'Black: the blue project its own blue');
  await setThemes({ black: { dark: { proj: ['#e0442a'] } } });

  // worn over Black as it ships (2026-12-03), so its rules hold
  await ctx.waitFor(
    `document.documentElement.dataset.edit === 'ed-black-dark' && document.documentElement.dataset.skin === 'black'`,
    { what: 'Black as edited' },
  );

  await ctx.waitFor(
    `document.querySelector('#slist > .card[data-id="${chat.id}"]')?.style.getPropertyValue('--repo') === '#e0442a'`,
    { what: 'the edited hue on the card' },
  );

  await setThemes({});

  await ctx.waitFor(`document.documentElement.dataset.skin === 'black' && !document.documentElement.dataset.edit`, {
    what: 'Black as it ships',
  });

  ctx.assert.equal(await repo(), BLUE, 'the edit gone: its own blue again');

  // a tile clicked is the arrows' move (2026-11-28): selected and shown behind, the grid still up, the keys back in the
  // box — an arrow walks on from it, ⏎ wears it. Another tile's theme spreads in a circle from that tile's centre, by a
  // click or an arrow — a key held aside —, a click while one grows reaches its tile, and ⏎ wears at once (2026-12-01).
  // A real press, the mouse's and the keyboard's, so the focus is the page's.
  const looks = () => ctx.evaluate(`window.peix.motion().filter(m => m.kind === 'look').length`);

  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#themes').open`, { what: 'the grid, to click in' });
  await ctx.settle();

  const tile = name =>
    `[...document.querySelectorAll('#themegrid .tt[data-i]')].find(b => /^${name}/.test(b.textContent.trim()))`;

  const selName = () => ctx.evaluate(`document.querySelector('#themegrid .tt.sel .nmt').textContent`);

  const centreOf = el =>
    ctx.evaluate(`(r => [r.left + r.width / 2, r.top + r.height / 2])((${el}).getBoundingClientRect())`);

  const tokyoAt = await centreOf(tile('Tokyo Night'));

  await press(tile('Tokyo Night'));
  const fromTokyo = await circle();

  ctx.assert.ok(near(fromTokyo, tokyoAt), `a click's circle from its tile's centre: ${fromTokyo} for ${tokyoAt}`);

  await ctx.waitFor(`document.documentElement.dataset.skin === 'tokyo-night'`, {
    what: 'Tokyo Night shown behind the grid',
  });

  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#themes').open`), true, 'the grid still up');
  ctx.assert.equal(await selName(), 'Tokyo Night', 'the tile clicked selected');
  ctx.assert.equal((await prefs('theme')).theme, 'black', 'not worn yet');
  ctx.assert.equal(await ctx.evaluate(`document.activeElement?.id`), 'themeq', 'the keys still in the box');
  await ctx.settle();
  await ctx.shot('clicked');

  // another click, another preview: still nothing kept — and a click while its circle grows reaches its tile, not the
  // transition's root
  await press(tile('Gruvbox'));
  await ctx.waitFor(`document.documentElement.dataset.skin === 'gruvbox'`, { what: 'Gruvbox shown instead' });
  ctx.assert.equal((await prefs('theme')).theme, 'black', 'still not worn');
  await press(tile('Everforest'));

  await ctx.waitFor(`document.querySelector('#themegrid .tt.sel .nmt').textContent === 'Everforest'`, {
    what: 'Everforest, clicked while Gruvbox spread',
  });

  await ctx.settle();

  // the arrows walk on from the tile clicked, spreading from the tile they reach
  const [after, afterAt] = await ctx.evaluate(
    `(b => [b.querySelector('.nmt').textContent, (r => [r.left + r.width / 2, r.top + r.height / 2])(b.getBoundingClientRect())])(document.querySelector('#themegrid .tt[data-i="' + (+document.querySelector('#themegrid .tt.sel').dataset.i - 1) + '"]'))`,
  );

  await hit('ArrowLeft', 'ArrowLeft', 37);
  const fromArrow = await circle();

  ctx.assert.ok(near(fromArrow, afterAt), `an arrow's circle from the tile it reaches: ${fromArrow} for ${afterAt}`);

  await ctx.waitFor(`document.querySelector('#themegrid .tt.sel .nmt').textContent === ${JSON.stringify(after)}`, {
    what: `← from Everforest to ${after}`,
  });

  // a key held: its repeats move at once
  await ctx.settle();
  const held = await looks();

  for (const type of ['rawKeyDown', 'keyUp']) {
    await ctx.send('Input.dispatchKeyEvent', {
      type,
      key: 'ArrowRight',
      code: 'ArrowRight',
      windowsVirtualKeyCode: 39,
      autoRepeat: type === 'rawKeyDown',
    });
  }

  await ctx.waitFor(`document.querySelector('#themegrid .tt.sel .nmt').textContent === 'Everforest'`, {
    what: '→ held, back to Everforest',
  });

  await ctx.settle();
  ctx.assert.equal(await looks(), held, 'a key held moves at once, no circle');

  await press(tile('Tokyo Night'));
  await ctx.waitFor(`document.documentElement.dataset.skin === 'tokyo-night'`, { what: 'Tokyo Night again' });
  await ctx.settle();
  const shown = await looks();

  await hit('Enter', 'Enter', 13);

  await ctx.waitFor(
    `!document.querySelector('#themes').open && document.documentElement.dataset.skin === 'tokyo-night'`,
    { what: 'Tokyo Night worn by ⏎' },
  );

  ctx.assert.equal((await prefs('theme')).theme, 'tokyo-night', 'kept');
  await ctx.settle();
  ctx.assert.equal(await looks(), shown, '⏎ wears at once, no circle');

  // a tile double-clicked is ⏎ on it (2026-11-29): the real mouse's two presses, the second a double click — its first
  // starts a circle, its second wears the theme and ends it with the grid
  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#themes').open`, { what: 'the grid, to double-click in' });
  await ctx.settle();

  const gruvbox = await ctx.evaluate(
    `(b => (r => ({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }))(b.getBoundingClientRect()))(${tile('Gruvbox')})`,
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...gruvbox });

  for (const clickCount of [1, 2]) {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', {
        type,
        ...gruvbox,
        button: 'left',
        buttons: type === 'mousePressed' ? 1 : 0,
        clickCount,
      });
    }
  }

  await ctx.waitFor(`!document.querySelector('#themes').open && document.documentElement.dataset.skin === 'gruvbox'`, {
    what: 'Gruvbox worn by a double-click, the grid gone',
  });

  ctx.assert.equal((await prefs('theme')).theme, 'gruvbox', 'kept by the double-click');

  // nothing left of the circle round the grid gone: no transition takes the pointer (it hit-tests the root while one runs)
  // — once the grid's own fade is over (2026-12-02): its ::backdrop eases out 140 ms after the close and takes the
  // pointer meanwhile, as every dialog's; a circle not ended runs 460 ms, past it
  await ctx.waitFor(
    `!document.getAnimations().some(anim => anim.effect?.pseudoElement === '::backdrop' && anim.playState === 'running')`,
    { what: "the grid's backdrop faded out" },
  );

  ctx.assert.equal(
    await ctx.evaluate(
      `(r => document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#sbar') ? 'the bar' : document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.tagName)(document.querySelector('#sbar').getBoundingClientRect())`,
    ),
    'the bar',
    'no circle left growing round the grid gone',
  );

  // a look picked in Settings spreads in a circle from where it was (2026-10-11): a view transition
  await ctx.settle();
  const beforeLook = await looks();

  await settingsUp();
  await press(`document.querySelector('#lookPick [data-look="light"]')`);
  await ctx.waitFor(`document.documentElement.dataset.theme === 'light'`, { what: 'Light from its button' });

  await ctx.waitFor(`window.peix.motion().filter(m => m.kind === 'look').length > ${beforeLook}`, {
    what: 'spread from the button (the transition is ready a frame after its change)',
    timeout: 3000,
  });

  await ctx.settle(); // the circle's transition takes the pointer till it ends
  await press(`document.querySelector('#lookPick [data-look="auto"]')`);
  await ctx.waitFor(`window.peix.prefs().skinFollow === true`, { what: 'Auto again' });
  await escape();
  await ctx.waitFor(`!document.querySelector('#settings').open`, { what: 'Settings closed' });

  // a board from before the families: the family of what it wore, the slots and Frame gone; a theme gone is the board's own
  const saved = async oldPrefs => {
    await ctx.evaluate(
      `(p => { const k = 'peixairada-prefs', o = JSON.parse(localStorage.getItem(k) || '{}'); delete o.theme; delete o.darkFrame; localStorage.setItem(k, JSON.stringify({ ...o, ...p })); })(${JSON.stringify(oldPrefs)})`,
    );

    await ctx.reload();
    return prefs('theme', 'look', 'skinFollow', 'darkFrame', 'skin', 'skinDark', 'skinLight', 'frame');
  };

  const gone = { skin: null, skinDark: null, skinLight: null, frame: null };

  out.moved = [
    await saved({ skinFollow: true, skin: 'own-dark', skinDark: 'nord', skinLight: null, look: 'dark', frame: 'ink' }),
    await saved({
      skinFollow: false,
      skin: 'catppuccin-latte',
      skinDark: 'gruvbox',
      skinLight: 'catppuccin-latte',
      look: 'light',
      frame: 'stage',
    }),
    await saved({ skinFollow: false, skin: 'osaka-jade', skinDark: 'osaka-jade', look: 'dark' }),
  ];

  ctx.assert.deepEqual(
    out.moved,
    [
      { theme: 'nord', look: 'dark', skinFollow: true, darkFrame: true, ...gone },
      { theme: 'catppuccin', look: 'light', skinFollow: false, darkFrame: false, ...gone },
      { theme: 'own', look: 'dark', skinFollow: false, darkFrame: false, ...gone },
    ],
    'Auto with a dark slot: its family; Latte picked: Catppuccin, light; Osaka Jade: the board’s own',
  );

  ctx.assert.equal(
    await ctx.evaluate(`'skinDark' in JSON.parse(localStorage.getItem('peixairada-prefs'))`),
    false,
    'saved without the slots',
  );

  return out;
}
