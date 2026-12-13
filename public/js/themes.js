// ---- the look: Graphite's two halves, Appearance picks one (2026-12-13) ----------------------------------------------
// One look, Graphite, in a dark half and a light one; Settings › Appearance (Auto · Dark · Light) picks the half, and
// the board wears it whatever macOS shows (2026-10-12; the dark rules read the root's data-theme). Every surface at
// once — the cards, the transcript, the code, the drawer's sixteen colours, the header and the frame — from one block
// of tokens per half, tokens.css's. The chat lies in a frame (2026-11-01, round XVII's C1): the window's ground, the
// list, the rail and the status bar its `--frame`, the chat a sheet in it. Families of themes, the ⌥⌘Y grid, your own
// themes and edits of the board's (2026-10-10 to 2026-12-13) are gone: Graphite is the board's look.

/** The drawer's sixteen colours by xterm's names: tokens.css's --ansi-0 to --ansi-15 (the dark half's; none in light). */
const ANSI = [
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'brightBlack',
  'brightRed',
  'brightGreen',
  'brightYellow',
  'brightBlue',
  'brightMagenta',
  'brightCyan',
  'brightWhite',
];

const sysDark = () => matchMedia('(prefers-color-scheme: dark)').matches; // macOS's, which the board follows only when asked

// A new look spreads from where it was asked for (2026-10-11, Telegram's theme switch): the change made inside a view
// transition, the new page revealed in a circle growing from that point over the old one. No point — a key — or no
// view transitions, or reduced motion: the change at once.
const centreOf = el => {
  const rect = el?.getBoundingClientRect();

  return rect && rect.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
};

function revealFrom(pt, change) {
  if (!pt || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change();
    return null;
  }

  const radius = Math.hypot(Math.max(pt.x, innerWidth - pt.x), Math.max(pt.y, innerHeight - pt.y));
  const vt = document.startViewTransition(change);

  vt.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${pt.x}px ${pt.y}px)`, `circle(${radius}px at ${pt.x}px ${pt.y}px)`] },
        {
          duration: 460,
          easing: 'cubic-bezier(.2, .7, .2, 1)',
          pseudoElement: '::view-transition-new(root)',
          id: 'reveal-look',
        },
      );

      noteMotion(null, 'look');
    })
    .catch(() => {});

  return vt;
}

if (!prefs.skinFollow && prefs.look !== 'dark' && prefs.look !== 'light') prefs.look = sysDark() ? 'dark' : 'light'; // picked, as macOS was
/** The appearance worn: macOS's while following it, else the one picked (prefs.look). */
const darkNow = () => (prefs.skinFollow ? sysDark() : prefs.look === 'dark');
/** The appearance picked: auto (following macOS), dark or light. */
const lookMode = () => (prefs.skinFollow ? 'auto' : prefs.look === 'dark' ? 'dark' : 'light');

// The frame (2026-11-01, round XV): the chat laid in a frame of its own appearance's shades (T3) — or, in light,
// Settings › Appearance › Dark frame (prefs.darkFrame; Frame › Ink, T5, until round XVII's D1, and Stage, T6, a paper
// frame round a dark chat, gone) the dark half's. <html data-frame> is the frame's appearance, as data-theme is the
// chat's: what sits on the frame — the list, the rail, the status bar — reads it (the CSS's frame blocks),
// the rest data-theme.
/** The half on the root, and what it is in the settings. The terminals and the board's colours
 *  follow (reskin). The app's window wears the appearance picked — its pages, its find bar, its ground — or macOS's
 *  while the board follows it, so the board's own media query still says macOS's then. */
let lookPosted;

function applySkin() {
  const root = document.documentElement;
  const look = darkNow() ? 'dark' : 'light';

  root.dataset.theme = look;
  root.dataset.frame = look === 'light' && prefs.darkFrame ? 'dark' : look;

  const want = prefs.skinFollow ? null : prefs.look === 'dark';

  if (want !== lookPosted) {
    lookPosted = want;
    window.webkit?.messageHandlers?.hub?.postMessage({ type: 'appearance', dark: want });
  } // post is declared further down

  showLook();
}

/** Settings › Appearance (2026-10-16; a switch, *follow macOS*, off by default before): Auto — the half of macOS's
 *  appearance — Dark or Light, whatever macOS shows; and the dark frame, off in dark. */
function showLook() {
  const mode = lookMode();

  for (const button of document.querySelectorAll('#lookPick [data-look]')) {
    button.setAttribute('aria-checked', String(button.dataset.look === mode));
  }

  $('#lookSay').textContent = {
    auto: `Follows macOS, ${sysDark() ? 'dark' : 'light'} now`,
    dark: 'Dark, whatever macOS shows',
    light: 'Light, whatever macOS shows',
  }[mode];

  // the dark frame: in light — off, with why, in dark
  const row = $('#frameRow');
  const say = row.querySelector('small');
  const off = darkNow();

  row.classList.toggle('off', off);
  $('#darkFrame').disabled = off;
  $('#darkFrame').checked = !!prefs.darkFrame;
  say.textContent = off ? say.dataset.off : say.dataset.d;
  showColors();
}

// ---- your colours: an accent and a ground over Graphite's (2026-12-13) -------------------------------------------------
// Settings › Appearance has two colours of your own, each with Reset: one accent for both halves, and one ground — a tint
// over both halves' greys: its hue and a share of its chroma, every ground keeping its lightness, so a half stays as
// light or as dark as Graphite made it and reads the same. Then every small ink is fitted again to the grounds it sits
// on (2026-11-01, round XV's rule): moved in OKLCH lightness, its hue and chroma kept (chroma cut only where sRGB ends),
// away from its grounds till it holds INK_MIN, a margin for grounds composited; a ground is a colour, or the ink at a
// tint over one (a chip's wash, the asking red's). So any accent and any ground keep small text at 4.5:1
// (test/inks.test.mjs walks a range of both). The setup's `colors`, so the app and every browser wear the same; kept in
// prefs as heard (prefs.colors), so a reload wears them from its first frame. One sheet, #colors, over tokens.css's.
const INK_MIN = 4.6;
const TINT_SHARE = 0.12; // a ground's chroma: this share of the colour picked's…
const TINT_MAX = 0.024; // …and at most this, in OKLCH

/** What a ground is in each half, and the inks fitted to them; the rows' inks, lifted again (inset.css's). */
const GROUNDS = ['bg', 'panel', 'user-bg', 'frame', 'crust', 'bar', 'line', 'code-bg'];
const STATES = ['pr-open', 'pr-merged', 'pr-closed', 'pr-draft', 'tk-todo', 'tk-doing', 'tk-done'];
const HL = ['hl-com', 'hl-key', 'hl-str', 'hl-num', 'hl-fn', 'hl-cls', 'hl-var', 'hl-meta'];
const RAISED = ['muted', 'needs', 'watch', 'idle', 'you', 'working-ink', ...STATES];
const INKS = [...RAISED, 'accent', 'code-ink', 'vscode', ...HL];

const rgbOf = hex => {
  const packed = parseInt(hex.slice(1), 16);

  return [(packed >> 16) & 255, (packed >> 8) & 255, packed & 255];
};

const hexOf = rgb =>
  `#${rgb
    .map(channel =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

const linOf = channel => ((channel /= 255) <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
const gamOf = channel => 255 * (channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055);
const lumOf = rgb => 0.2126 * linOf(rgb[0]) + 0.7152 * linOf(rgb[1]) + 0.0722 * linOf(rgb[2]);

const contrastOf = (rgbA, rgbB) => {
  const [lumA, lumB] = [lumOf(rgbA), lumOf(rgbB)];

  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
};

const mixOf = (rgbA, rgbB, weight) => rgbA.map((channel, index) => channel * weight + rgbB[index] * (1 - weight));

const oklchOf = rgb => {
  const [red, green, blue] = rgb.map(linOf);
  const coneL = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const coneM = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const coneS = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const axisA = 1.9779984951 * coneL - 2.428592205 * coneM + 0.4505937099 * coneS;
  const axisB = 0.0259040371 * coneL + 0.7827717662 * coneM - 0.808675766 * coneS;

  return [
    0.2104542553 * coneL + 0.793617785 * coneM - 0.0040720468 * coneS,
    Math.hypot(axisA, axisB),
    Math.atan2(axisB, axisA),
  ];
};

/** OKLCH to sRGB, its chroma cut till the colour is in sRGB. */
const fromOklch = (lightness, chroma, hue) => {
  for (let cut = chroma; ; cut -= 0.002) {
    const axisA = Math.max(0, cut) * Math.cos(hue);
    const axisB = Math.max(0, cut) * Math.sin(hue);
    const coneL = (lightness + 0.3963377774 * axisA + 0.2158037573 * axisB) ** 3;
    const coneM = (lightness - 0.1055613458 * axisA - 0.0638541728 * axisB) ** 3;
    const coneS = (lightness - 0.0894841775 * axisA - 1.291485548 * axisB) ** 3;

    const linear = [
      4.0767416621 * coneL - 3.3077115913 * coneM + 0.2309699292 * coneS,
      -1.2684380046 * coneL + 2.6097574011 * coneM - 0.3413193965 * coneS,
      -0.0041960863 * coneL - 0.7034186147 * coneM + 1.707614701 * coneS,
    ];

    if (cut <= 0 || linear.every(channel => channel >= -1e-4 && channel <= 1.0001)) {
      return linear.map(channel => gamOf(Math.min(1, Math.max(0, channel))));
    }
  }
};

const worstOn = (rgb, grounds) =>
  Math.min(
    ...grounds.map(ground => contrastOf(rgb, Array.isArray(ground) ? ground : mixOf(rgb, ground.over, ground.tint))),
  );

/** An ink moved in lightness, away from its grounds, till it holds INK_MIN on each. */
function fitInk(hex, grounds, dark) {
  let rgb = rgbOf(hex);

  if (worstOn(rgb, grounds) >= INK_MIN) return hex;
  const [start, chroma, hue] = oklchOf(rgb);

  for (let lightness = start, step = 0; step < 250 && worstOn(rgb, grounds) < INK_MIN; step++) {
    lightness = Math.min(1, Math.max(0, lightness + (dark ? 0.004 : -0.004)));
    rgb = rgbOf(hexOf(fromOklch(lightness, chroma, hue)));
  }

  return hexOf(rgb);
}

const palettes = {};

/** A half's palette as tokens.css has it, read once off its `.palette-dark` or `.palette-light`. */
function paletteOf(dark) {
  const half = dark ? 'dark' : 'light';

  if (palettes[half]) return palettes[half];

  const probe = document.body.appendChild(
    Object.assign(document.createElement('i'), { className: `palette-${half}`, hidden: true }),
  );

  const style = getComputedStyle(probe);

  palettes[half] = Object.fromEntries(
    [...GROUNDS, 'ink', ...INKS].map(token => [token, style.getPropertyValue(`--${token}`).trim()]),
  );

  probe.remove();
  return palettes[half];
}

/** A half with your colours: its grounds tinted, its own lightness each, the accent yours, every ink fitted again — on
 *  the chat, the header and the list's grey (flat); muted on a bubble, a tool row and a row under the pointer or
 *  asking too; inline code on its wash; a PR's or a ticket's state and the asking red on their chips' wash too; syntax
 *  on the code block. */
function halfWith(colors, dark) {
  const half = { ...paletteOf(dark) };

  if (colors.ground) {
    const [, chroma, hue] = oklchOf(rgbOf(colors.ground));

    for (const token of GROUNDS) {
      half[token] = hexOf(fromOklch(oklchOf(rgbOf(half[token]))[0], Math.min(chroma * TINT_SHARE, TINT_MAX), hue));
    }
  }

  if (colors.accent) half.accent = colors.accent;

  const [bg, panel, raise, side, ink, code] = ['bg', 'panel', 'user-bg', 'frame', 'ink', 'code-bg'].map(token =>
    rgbOf(half[token]),
  );

  const flat = [bg, panel, side];
  const washed = tint => [...flat, ...flat.map(over => ({ tint, over }))];
  const red = rgbOf(fitInk(half.needs, washed(0.09), dark));
  const rows = [mixOf(ink, side, 0.06), mixOf(red, side, 0.09)];

  const on = token =>
    token === 'muted'
      ? [...flat, raise, mixOf(raise, panel, 0.6), ...rows]
      : token === 'code-ink'
        ? [bg, panel, raise].map(ground => mixOf(ink, ground, 0.08))
        : HL.includes(token)
          ? [code]
          : STATES.includes(token)
            ? washed(0.12)
            : token === 'needs'
              ? washed(0.09)
              : flat;

  return { ...half, ...Object.fromEntries(INKS.map(token => [token, fitInk(half[token], on(token), dark)])) };
}

/** A row's inks on a ground a step towards the ink from `side` (sidebar.css's --step in the dark): fitted again. */
const raisedOn = (half, side) => {
  const step = mixOf(rgbOf(half.ink), side, 0.06);

  return Object.fromEntries(
    RAISED.map(token => [
      token,
      fitInk(
        half[token],
        [
          step,
          ...(STATES.includes(token)
            ? [{ tint: 0.12, over: step }]
            : token === 'needs'
              ? [{ tint: 0.09, over: step }]
              : []),
        ],
        true,
      ),
    ]),
  );
};

const declsOf = tokens =>
  Object.entries(tokens)
    .map(([token, value]) => `--${token}: ${value};`)
    .join(' ');

/** The fill white text sits on (graphite.css's --g-primary, Resume's and Commit's: the accent at one depth): its hue
 *  and chroma at that depth, darker still till white on it holds INK_MIN — Graphite's own dark accent there is 4.49:1,
 *  and a yellow, a green or a grey under 4.3. */
const primaryOf = accent => {
  const [, chroma, hue] = oklchOf(rgbOf(accent));

  return fitInk(hexOf(fromOklch(0.58, chroma, hue)), [[255, 255, 255]], false);
};

/** The sheet for your colours: each half's palette over tokens.css's, the dark half on the dark frame too, the rows'
 *  inks lifted; what derives from the palette follows it there (tokens.css). Yours or none, the accent's fill for
 *  white text, fitted. */
function colorsCss(colors) {
  const yours = !!(colors.accent || colors.ground);
  const [dark, light] = [true, false].map(isDark => (yours ? halfWith(colors, isDark) : paletteOf(isDark)));
  const at = (look, part = '') => `:root:root[data-theme="${look}"]${part}`;

  const fills = [dark, light].map(
    (half, index) => `${at(index ? 'light' : 'dark')} { --g-primary: ${primaryOf(half.accent)}; }`,
  );

  if (!yours) return fills.join('\n');
  const framed = '[data-frame="dark"]';
  // as xterm reads a colour: it parses no color-mix()
  const sel = colors.accent ? ` --term-sel: rgba(${rgbOf(colors.accent).join(', ')}, 0.3);` : '';

  const palette = half =>
    `${declsOf(Object.fromEntries([...GROUNDS, ...INKS].map(token => [token, half[token]])))}${sel}`;

  return [
    `${at('dark')} { ${palette(dark)} }`,
    `${at('dark', ' #sessions')} { ${declsOf(raisedOn(dark, rgbOf(dark.frame)))} }`,
    `${at('light')} { ${palette(light)} }`,
    `${at('light', framed)} { --frame: ${dark.bg}; }`,
    `${at('light', `${framed} :is(#sessions, #sbar, #rail)`)} { ${palette(dark)} --side: var(--bg); --bar: var(--bg); }`,
    `${at('light', `${framed} #sessions`)} { ${declsOf(raisedOn(dark, rgbOf(dark.bg)))} }`,
    ...fills,
  ].join('\n');
}

const colorsSheet = document.head.appendChild(Object.assign(document.createElement('style'), { id: 'colors' }));
let colorsHeard = null; // the setup's colours as last heard, JSON; null till the load wears them
let colorsShown = {}; // …and the ones worn, a preview's while the colour panel moves

const isHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value);

/** Colours as the setup holds them: an accent and a ground, each #rrggbb or left out. */
const colorsKept = given =>
  Object.fromEntries(['accent', 'ground'].filter(key => isHex(given?.[key])).map(key => [key, given[key]]));

const colorsHeld = () => JSON.parse(colorsHeard || '{}');

/** Your colours worn — the setup's, or a preview's — and said in Settings. */
function colorsWear(colors) {
  const css = colorsCss(colors);

  colorsShown = colors;
  if (colorsSheet.textContent !== css) colorsSheet.textContent = css;
  showColors();
}

/** The setup's colours heard (the snapshot, a save, a hand edit), or prefs' copy at load (`heard` false); true when
 *  they changed. */
function colorsSync(given, heard = true) {
  const colors = colorsKept(given);
  const json = JSON.stringify(colors);

  if (json === colorsHeard) return false;
  colorsHeard = json;
  colorsWear(colors);
  if (!heard) return true;
  prefs.colors = Object.keys(colors).length ? colors : null;
  savePrefs();
  return true;
}

/** Settings › Appearance's two rows: the accent's swatch in both halves, dark | light, as fitted; the ground's its tint
 *  (Graphite's own, the tint that gives its greys); each its line and its Reset. */
function showColors() {
  const shown = colorsShown.accent || colorsShown.ground;
  const [dark, light] = [true, false].map(isDark => (shown ? halfWith(colorsShown, isDark) : paletteOf(isDark)));
  const tint = colorsShown.ground || colorsStart('ground');
  const held = colorsHeld();

  const rows = /** @type {[string, string[], string, string][]} */ ([
    ['accent', [dark.accent, light.accent], 'Graphite’s terracotta', 'Yours, fitted to read in each half'],
    ['ground', [tint, tint], 'Graphite’s warm greys', 'Your tint over the greys, each as light or as dark as it was'],
  ]);

  for (const [key, halves, own, yours] of rows) {
    $(`#${key}Pick`).style.cssText = `--sd:${halves[0]};--sl:${halves[1]}`;
    $(`#${key}Say`).textContent = held[key] ? yours : own;
    $(`#${key}Reset`).disabled = !held[key];
  }
}

/** Where the colour panel starts: yours, else the worn half's accent, or a ground's tint that gives Graphite's own. */
function colorsStart(key) {
  const held = colorsHeld()[key];

  if (held) return held;
  const half = paletteOf(darkNow());

  if (key === 'accent') return half.accent;
  const [, chroma, hue] = oklchOf(rgbOf(half.bg));

  return hexOf(fromOklch(0.62, Math.min(0.2, chroma / TINT_SHARE), hue));
}

/** The colour panel on a swatch (settings/color-picker.js's one input): it previews as it moves, and saves at rest. */
function colorsPick(key, button) {
  const rect = button.getBoundingClientRect();

  colorInput.style.left = `${rect.left}px`;
  colorInput.style.top = `${rect.bottom}px`;
  colorInput.dataset.look = key;
  delete colorInput.dataset.name;
  delete colorInput.dataset.chat;
  colorInput.value = colorsStart(key);

  try {
    colorInput.showPicker();
  } catch {
    colorInput.click();
  }
}

let colorsFrame = 0;

/** The colour panel moving: the board wears it at the next frame. */
function colorsPreview(key, hex) {
  const next = { ...colorsHeld(), [key]: hex };

  cancelAnimationFrame(colorsFrame);

  colorsFrame = requestAnimationFrame(() => {
    colorsWear(next);
    retheme();
  });
}

let colorsSent = null; // the colours on their way to the setup, JSON: the panel's rest and its close send one save

/** Into the setup; refused, the board wears what the setup holds again. `next` null is none. */
async function colorsSave(next, anchor) {
  const json = JSON.stringify(next || {});

  cancelAnimationFrame(colorsFrame);
  if (json === colorsHeard) return colorsWear(colorsHeld());
  if (json === colorsSent) return;
  colorsSent = json;
  const saved = await putConfig({ colors: next }, anchor);

  colorsSent = null;
  if (saved) return;
  colorsWear(colorsHeld());
  retheme();
}

/** The colour panel at rest on `hex`. */
const colorsPicked = (key, hex) => colorsSave({ ...colorsHeld(), [key]: hex }, $(`#${key}Pick`));

for (const key of ['accent', 'ground']) {
  $(`#${key}Pick`).addEventListener('click', event => colorsPick(key, event.currentTarget));

  $(`#${key}Reset`).addEventListener('click', event => {
    const next = colorsHeld();

    delete next[key];
    colorsSave(Object.keys(next).length ? next : null, event.currentTarget);
  });
}

colorsSync(prefs.colors, false);

applySkin();

/** The terminals in the tokens worn: xterm draws on a canvas, and reads no CSS. */
const retheme = () => {
  for (const tm of [...terms, ...sp.minis.values()]) if (tm.xt) tm.xt.options.theme = xtTheme();
};

const reskin = () => {
  applySkin();
  retheme();
  redrawColors();
};

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', reskin);

// Auto: macOS's appearance picks the half; Dark or Light: that half, worn whatever macOS does next.
function setLook(mode, from = null) {
  if (mode === lookMode()) return;

  revealFrom(from, () => {
    prefs.skinFollow = mode === 'auto';
    if (mode !== 'auto') prefs.look = mode;
    savePrefs();
    reskin();
  });
}

$('#lookPick').addEventListener('click', event => {
  const button = event.target.closest('[data-look]');

  if (button) setLook(button.dataset.look, centreOf(button));
});

$('#darkFrame').addEventListener('change', event => {
  const on = event.target.checked;

  revealFrom(centreOf(event.target), () => {
    prefs.darkFrame = on;
    savePrefs();
    applySkin();
  });
});

// Esc on the page itself: a dialog (the picker, the project editor) or the settings popover closes,
// and the key is *taken* — preventDefault, so WebKit reports it handled. An Esc the page leaves alone climbs to the
// app's window, which in full screen takes it to leave full screen: the picker closed and the window shrank with it
// (2026-09-20). A <dialog>'s own Esc does not
// count as handled, hence closing it here, in the capture phase, before anything else sees the key. With nothing to
// close the key is not touched: the filter boxes and the rename box have their own Esc, and full screen keeps its.
// A countdown to a chat's resume is something to close too (2026-10-07), outside a terminal.
// With the pane up an Esc pressed on one of its pages is the shell's, which calls hotEscape() instead; one pressed here
// reaches the page (2026-10-14: the shell swallowed it too, and claude's drawer beside a page never heard its Esc), and
// outside a terminal or a box — which keep their own — it is hotEscape()'s as well: the chat tab back.
document.addEventListener(
  'keydown',
  event => {
    if (event.key !== 'Escape' || event.metaKey || event.ctrlKey || event.altKey) return;

    if (renderBoard.held) {
      cdEnd(false);
      event.preventDefault();
      event.stopPropagation();
      return;
    } // a card in the hand goes back first (2026-11-02)

    let took = false;
    const dlg = /** @type {HTMLDialogElement} */ (document.querySelector('dialog[open]'));

    if (dlg?.id === 'settings' && event.target === $('#sq') && $('#sq').value) {
      $('#sq').value = '';
      settingsFind();
      took = true;
    } // a search let go first
    else if (dlg?.id === 'room' && chatEscape()) {
      took = true;
    } // the chat's panel: a question, the people first
    else if (dlg?.id === 'pick' && agentEscape()) {
      took = true;
    } // ⌥⌘N's agent list shut, the chats back (2026-11-06)
    else if (dlg) {
      dlg.close();
      took = true;
    } else if (
      skillsOn() &&
      !(/** @type {Element} */ (event.target).closest?.('input, textarea, select, [contenteditable], .tbody'))
    ) {
      if (!skEdEscape()) skClose();
      took = true;
    } // Skills gives the column back (2026-12-12); its box empties first (skills.js), the editor stops first (skill-edit.js)
    else if (
      state.paneVisible &&
      !(/** @type {Element} */ (event.target).closest?.('input, textarea, select, [contenteditable], .tbody'))
    ) {
      took = hotEscape();
    }

    if (!took) return;
    event.preventDefault();
    event.stopPropagation();
  },
  true,
);
