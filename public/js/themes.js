// ---- the look: Graphite's two halves, Appearance picks one (2026-12-13) ----------------------------------------------
// One look, Graphite, in a dark half and a light one; Settings › Appearance (Auto · Dark · Light) picks the half, and
// the board wears it whatever macOS shows (2026-10-12; the dark rules read the root's data-theme). Every surface at
// once — the cards, the transcript, the code, the drawer's sixteen colours, the header and the frame — from one block
// of tokens per half. The chat lies in a frame (2026-11-01, round XVII's C1): the window's ground, the list, the rail
// and the status bar its `crust`, the chat a sheet in it. Families of themes, the ⌥⌘Y grid, your own themes and edits
// of the board's (2026-10-10 to 2026-12-13) are gone: Graphite is the board's look.
const SKINS = {
  // Graphite (2026-12-11): a look after Linear's 2026 release — four near-black grounds a step apart, hairlines, one
  // accent, a project's colour kept as set; its light half near-white on a pale frame. In the board's own warm grey
  // and terracotta (2026-12-12; Linear's cool grey and indigo the day before). The rest of the look — rows for cards,
  // pills, the weights, the rail, the properties — is public/css/graphite.css and public/js/graphite.js.
  graphite: {
    dark: true,
    bg: '#121110',
    panel: '#181715',
    raise: '#201f1c',
    crust: '#0b0a09',
    ink: '#f4f2ec',
    muted: '#98948b',
    line: '#262521',
    accent: '#e08a68',
    working: '#d9a82a',
    idle: '#2f9e5b',
    needs: '#f36464',
    watch: '#45c8c8',
    spend: '#f28a3c',
    code: '#181715',
    hl: ['#7c7c74', '#c678dd', '#98c379', '#d19a66', '#61afef', '#e5c07b', '#e06c75', '#8fa6c4'],
    codeInk: '#d9d5ca',
    ansi: [
      '#1e1d1a',
      '#ef6060',
      '#5fb86a',
      '#d9a82a',
      '#5b8def',
      '#b07ce8',
      '#45c8c8',
      '#d9d5ca',
      '#69665f',
      '#ff7b7b',
      '#7fd18a',
      '#f0c24a',
      '#7fa8ff',
      '#c99bf5',
      '#6fe0e0',
      '#f4f2ec',
    ],
  },
  'graphite-light': {
    dark: false,
    bg: '#fbfaf7',
    panel: '#f6f5f1',
    raise: '#eceae4',
    crust: '#f1f0ec',
    ink: '#21211e',
    muted: '#5c5b54',
    line: '#e2e0d9',
    accent: '#ad5030',
    working: '#d9a82a',
    idle: '#116e3d',
    needs: '#a61e22',
    watch: '#066b6b',
    spend: '#e8782a',
    code: '#f4f3ee',
    hl: ['#5f5e57', '#9c27a0', '#3c7832', '#82560f', '#2560be', '#8a6310', '#b83c2e', '#6b7f9e'],
    codeInk: '#42413b',
  },
};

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

// Inks fitted (2026-11-01, round XV): a theme's small-text colours hold 4.5:1 on the grounds they are set on — each
// moved in OKLCH lightness, its hue and chroma kept (chroma cut only where sRGB ends), away from its grounds until it
// holds INK_MIN, a margin for grounds composited. The board's own are fitted in the CSS (the same rule, run once); a
// theme's here, as its block is written: its own inks, and for what it has none of — the PR and ticket states, VS
// Code's blue — the board's of its appearance, before their fit. A ground is a colour, or the ink itself at a tint
// over one (a chip's wash, the asking red's). → test/inks.test.mjs
const INK_MIN = 4.6;

const INK_BASE = {
  light: {
    'pr-open': '#1a6c3b',
    'pr-merged': '#6634c0',
    'pr-closed': '#b42e2e',
    'pr-draft': '#5c5c56',
    'tk-todo': '#4f5b6c',
    'tk-doing': '#1556ad',
    'tk-done': '#156b48',
    vscode: '#0066b8',
  },
  dark: {
    'pr-open': '#3fb950',
    'pr-merged': '#a371f7',
    'pr-closed': '#f85149',
    'pr-draft': '#8b8b85',
    'tk-todo': '#8c9bab',
    'tk-doing': '#579dff',
    'tk-done': '#4bce97',
    vscode: '#4aa5f0',
  },
};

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
  const lumA = lumOf(rgbA);
  const lumB = lumOf(rgbB);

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

function fitInk(hex, grounds, dark) {
  let rgb = rgbOf(hex);

  if (worstOn(rgb, grounds) >= INK_MIN) return hex;
  const [L0, chroma, hue] = oklchOf(rgb);

  for (let lightness = L0, step = 0; step < 160 && worstOn(rgb, grounds) < INK_MIN; step++) {
    lightness = Math.min(1, Math.max(0, lightness + (dark ? 0.004 : -0.004)));
    rgb = rgbOf(hexOf(fromOklch(lightness, chroma, hue)));
  }

  return hexOf(rgb);
}

/** A theme's inks, each fitted to where it is set as small text: the chat, the header, the sidebar's grey and the status
 *  bar (flat); muted on a bubble and a tool row too; the accent on the chat and the header; inline code on its tint;
 *  a PR's or a ticket's state on its chip's wash, the asking red on its own; syntax on the code block. */
function themeInks(theme) {
  const toRgb = hex => rgbOf(hex);
  const mix = (hexA, hexB, weight) => mixOf(toRgb(hexA), toRgb(hexB), weight);
  const ink = toRgb(theme.ink);

  const bg = toRgb(theme.bg);
  const panel = toRgb(theme.panel);
  const raise = toRgb(theme.raise);
  const side = toRgb(theme.crust);
  const bar = toRgb(theme.crust);

  const tool = theme.tok?.['--tool-bg'] ? toRgb(theme.tok['--tool-bg']) : mix(theme.raise, theme.panel, 0.6);
  const flat = [bg, panel, side, bar];
  const chips = [bg, panel, side];

  const [com, key, str, num, fn, cls, vr, meta] = theme.hl;

  const base = {
    muted: theme.muted,
    accent: theme.accent,
    'code-ink': theme.codeInk || num,
    needs: theme.needs,
    watch: theme.watch,
    idle: theme.idle,
    you: theme.you || theme.watch,
    'working-ink': theme.working,
    ...INK_BASE[theme.dark ? 'dark' : 'light'],
    'hl-com': com,
    'hl-key': key,
    'hl-str': str,
    'hl-num': num,
    'hl-fn': fn,
    'hl-cls': cls,
    'hl-var': vr,
    'hl-meta': meta,
  };

  // a row in the list under the pointer or asking (Graphite's, 2026-12-13): the side washed in the ink or the red, as
  // the red is fitted below
  const red = toRgb(fitInk(theme.needs, [...flat, ...chips.map(over => ({ tint: 0.09, over }))], theme.dark));
  const rows = [mixOf(ink, side, 0.06), mixOf(red, side, 0.09)];

  const on = token =>
    token === 'muted'
      ? [...flat, raise, tool, ...rows]
      : token === 'accent'
        ? [bg, panel, side]
        : token === 'code-ink'
          ? [bg, panel, raise].map(ground => mixOf(ink, ground, 0.08))
          : token.startsWith('hl-')
            ? [toRgb(theme.code)]
            : /^(pr|tk)-/.test(token)
              ? [...chips, ...chips.map(over => ({ tint: 0.12, over }))]
              : token === 'needs'
                ? [...flat, ...chips.map(over => ({ tint: 0.09, over }))]
                : flat;

  return Object.fromEntries(Object.entries(base).map(([token, hex]) => [token, fitInk(hex, on(token), theme.dark)]));
}

// Each theme a block of tokens under its own data-skin, set only beside its own appearance's data-theme (applySkin).
// Three classes deep, so it wins over :root and the dark block's two.
const skinTokens = theme => {
  const inks = themeInks(theme);

  return `--bg: ${theme.bg}; --panel: ${theme.panel}; --ink: ${theme.ink}; --muted: ${inks.muted}; --line: ${theme.line}; --accent: ${inks.accent}; --unread: ${theme.accent}; --ended: color-mix(in srgb, ${theme.muted} 70%, ${theme.bg});
    --user-bg: ${theme.raise}; --tool-bg: color-mix(in srgb, ${theme.raise} 60%, ${theme.panel}); --code-bg: ${theme.code}; --code-line: ${theme.line}; --inline-bg: color-mix(in srgb, ${theme.ink} 8%, transparent);
    --snip-claude: color-mix(in srgb, ${theme.ink} 82%, ${theme.panel}); --nocolor: ${theme.muted}; --term-bg: ${theme.code}; --term-sel: rgba(${rgbOf(theme.accent).join(', ')}, .3);   /* as xterm reads a colour: it parses no color-mix(), and drew no selection (2026-11-24) */
    --crust: ${theme.crust}; --bar: ${theme.crust}; --frame: ${theme.crust}; --hd-ink: ${theme.ink}; --hd-muted: ${inks.muted}; --hd-line: ${theme.line}; --hd-panel: ${theme.panel}; --hd-inline: color-mix(in srgb, ${theme.ink} 8%, transparent);
    --working: ${theme.working}; --idle: ${inks.idle}; --spend: ${theme.spend}; ${Object.entries(inks)
      .filter(([token]) => !['muted', 'accent', 'idle'].includes(token))
      .map(([token, value]) => `--${token}: ${value};`)
      .join(' ')}
    ${Object.entries(theme.tok || {})
      .map(([property, value]) => `${property}: ${value};`)
      .join(' ')}`; // a theme's own where the rule above would guess (Softened's)
};

// A light half under Settings › Appearance › Dark frame (2026-11-01, round XVII's D1): the frame its family's dark half
// — the window's ground that half's own, and what sits on it, the list and the status bar, in its tokens (the CSS's
// Ink block sets the grounds that read them). A family whose dark half is the board's own (Softened) has the CSS's.
// A card on a dark frame (2026-11-03, round XXII): their ground is the frame's a step towards the ink, the CSS's --step, so what
// is fitted to the frame alone is fitted again there. A light frame's step lies between two grounds already held.
const raisedInks = (theme, side) => {
  const inks = themeInks(theme);
  const step = mixOf(rgbOf(theme.ink), side, 0.06);
  const wash = (token, tint) => [step, { tint, over: step }];

  return Object.entries(inks)
    .filter(
      ([token]) => ['muted', 'needs', 'watch', 'idle', 'you', 'working-ink'].includes(token) || /^(pr|tk)-/.test(token),
    )
    .map(([token, ink]) => [
      token,
      fitInk(ink, /^(pr|tk)-/.test(token) ? wash(token, 0.12) : token === 'needs' ? wash(token, 0.09) : [step], true),
      ink,
    ])
    .filter(([, fitted, original]) => fitted !== original)
    .map(([token, ink]) => `--${token}: ${ink};`)
    .join(' ');
};

// `darkTheme`: the light half's dark frame, the dark half. Each rule [what follows the half's selector, its
// declarations].
const skinRules = (theme, darkTheme) => [
  ['', skinTokens(theme)],
  ...(theme.dark
    ? [[' #sessions', raisedInks(theme, rgbOf(theme.crust))]]
    : darkTheme
      ? [
          ['[data-frame="dark"]', `--frame: ${darkTheme.bg};`],
          [
            '[data-frame="dark"] :is(#sessions, #sbar, #rail)',
            `color-scheme: dark; ${skinTokens(darkTheme)} --side: var(--bg); --bar: var(--bg);`,
          ],
          ['[data-frame="dark"] #sessions', raisedInks(darkTheme, rgbOf(darkTheme.bg))],
        ]
      : [['[data-frame="dark"]', '--frame: #1e1e1c;']]),
];

const skinCss = (skin, theme, darkTheme = !theme.dark && SKINS.graphite) =>
  skinRules(theme, darkTheme)
    .map(([part, body]) => `:root:root[data-skin="${skin}"]${part} { ${body} }`)
    .join('\n');

document.head.append(
  Object.assign(document.createElement('style'), {
    id: 'skins',
    textContent: Object.entries(SKINS)
      .map(([skin, theme]) => skinCss(skin, theme))
      .join('\n'),
  }),
);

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
/** The half worn now. */
const skinOn = () => (darkNow() ? 'graphite' : 'graphite-light');
/** The appearance picked: auto (following macOS), dark or light. */
const lookMode = () => (prefs.skinFollow ? 'auto' : prefs.look === 'dark' ? 'dark' : 'light');

// The frame (2026-11-01, round XV): the chat laid in a frame of its own appearance's shades (T3) — or, in light,
// Settings › Appearance › Dark frame (prefs.darkFrame; Frame › Ink, T5, until round XVII's D1, and Stage, T6, a paper
// frame round a dark chat, gone) the dark half's. <html data-frame> is the frame's appearance, as data-theme is the
// chat's: what sits on the frame — the list, the rail, the status bar — reads it (the CSS's frame blocks, skinCss's),
// the rest data-theme.
/** The half and its appearance on the root, and what it is in the settings. The terminals and the board's colours
 *  follow (reskin). The app's window wears the appearance picked — its pages, its find bar, its ground — or macOS's
 *  while the board follows it, so the board's own media query still says macOS's then. */
let lookPosted;

function applySkin() {
  const skin = skinOn();
  const root = document.documentElement;
  const look = SKINS[skin].dark ? 'dark' : 'light';

  root.dataset.theme = look;
  root.dataset.skin = skin;
  root.dataset.frame = look === 'light' && prefs.darkFrame ? 'dark' : look;

  if (skin !== applySkin.worn) {
    const first = applySkin.worn === undefined;

    applySkin.worn = skin;
    if (!first) emit('skin:changed', skin); // not the load's own: nothing is drawn yet (2026-12-12)
  }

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
}

applySkin();

const reskin = () => {
  applySkin();
  for (const tm of [...terms, ...sp.minis.values()]) if (tm.xt) tm.xt.options.theme = xtTheme();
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
