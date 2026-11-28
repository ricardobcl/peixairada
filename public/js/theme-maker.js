// ---- the theme maker (2026-11-28) -----------------------------------------------------------------------------------
// A theme of your own, made in the board: one dialog, three ways in — From colours (a ground and two accents, every
// other colour worked out, both halves at once), From a theme (one of the board's, or yours, copied and changed colour
// by colour in OKLCH) and Import (a terminal's theme pasted or opened) — and a fourth, Paint on the board (a surface
// clicked, its colour changed there). The board behind wears the draft as it changes (draftWorn, in the half shown);
// Save writes it into `themes.custom` (server/setup.mjs's cleanTheme), so the app and every browser have it, and
// wears it. The small inks are the board's to fit (themeInks): the maker says where one moves, and never refuses it.

const TM_ROWS = [
  [
    'Grounds',
    [
      ['bg', 'Chat ground'],
      ['panel', 'Cards and the header'],
      ['raise', 'Your bubble, raised rows'],
      ['crust', 'The frame: window, list, bar'],
      ['line', 'Lines'],
      ['code', 'Code and the terminal'],
    ],
  ],
  [
    'Inks',
    [
      ['ink', 'Text'],
      ['muted', 'Quiet text'],
      ['accent', 'Accent'],
    ],
  ],
  [
    'Signals',
    [
      ['working', 'Clauding'],
      ['idle', 'Ready'],
      ['needs', 'Asking you'],
      ['watch', 'Watching'],
      ['spend', 'Money spent'],
    ],
  ],
];

const TM_LABEL = Object.fromEntries(TM_ROWS.flatMap(([, rows]) => rows));
const TM_GROUNDS = ['bg', 'panel', 'raise', 'crust', 'line', 'code'];
const TM_HL = ['Comments', 'Keywords', 'Strings', 'Numbers', 'Functions', 'Classes', 'Variables', 'Meta'];

const TM_STRIPS = [
  ['hl', 'Syntax', index => TM_HL[index]],
  ['ansi', 'Terminal', index => ANSI[index].replace(/([A-Z])/g, ' $1').toLowerCase()],
  ['proj', 'Project hues', index => `Hue ${index + 1}`],
];

// the small ink themeInks fits a key to, and the grounds the maker measures it on
const TM_FITS = {
  muted: 'muted',
  accent: 'accent',
  needs: 'needs',
  watch: 'watch',
  idle: 'idle',
  working: 'working-ink',
};

const HL_FITS = ['hl-com', 'hl-key', 'hl-str', 'hl-num', 'hl-fn', 'hl-cls', 'hl-var', 'hl-meta'];

const TM_KEYS = TM_ROWS.flatMap(([, rows]) => rows.map(([key]) => key));

/** A half as the maker holds it: every colour of it, copied — the board's own's from OWN_FULL, a terminal's sixteen
 *  from the board's when it has none (Softened). */
function fullOf(skin) {
  const base = SKINS[skin] || OWN_FULL[skin];

  if (!base) return null;
  const dark = SKINS[skin] ? SKINS[skin].dark : skin === 'own-dark';

  return {
    ...Object.fromEntries(TM_KEYS.map(key => [key, base[key]])),
    hl: [...base.hl],
    proj: [...base.proj],
    ansi: [...(base.ansi || (dark ? SKINS.black.ansi : SKINS.flashbang.ansi))],
  };
}

const copyHalf = half => (half ? JSON.parse(JSON.stringify(half)) : null);
const tint = (from, to, amount) => hexOf(mixOf(rgbOf(to), rgbOf(from), amount)); // `from` moved `amount` of the way to `to`
const ratioOf = (hexA, hexB) => contrastOf(rgbOf(hexA), rgbOf(hexB));
const isDarkGround = hex => lumOf(rgbOf(hex)) < 0.18;

const degOf = hex =>
  [...oklchOf(rgbOf(hex))].map((value, index) => (index === 2 ? ((value * 180) / Math.PI + 360) % 360 : value));

const fromDeg = (lightness, chroma, hue) => hexOf(fromOklch(lightness, chroma, (hue * Math.PI) / 180));

const tmGet = (half, key) => {
  const [list, index] = key.split(':');

  return index === undefined ? half?.[key] : half?.[list]?.[+index];
};

const tmPut = (half, key, hex) => {
  const [list, index] = key.split(':');

  if (index === undefined) half[key] = hex;
  else half[list][+index] = hex;
};

const tmLabel = key => {
  const [list, index] = key.split(':');

  return index === undefined ? TM_LABEL[key] : TM_STRIPS.find(([name]) => name === list)[2](+index);
};

// ---- From colours: a ground and two accents, both halves (the design's Seed) ----
const TM_PRESETS = [
  { name: 'Deep sea', ground: '#0f1a24', accent: '#4fb3c8', accent2: '#e6a15a' },
  { name: 'Moss', ground: '#1a1f17', accent: '#a3c76b', accent2: '#d98e5a' },
  { name: 'Plum', ground: '#1f1824', accent: '#d08bd8', accent2: '#7fb6e6' },
  { name: 'Ember', ground: '#1e1714', accent: '#f08a4b', accent2: '#8fb8d8' },
  { name: 'Paper', ground: '#f3efe6', accent: '#b0532c', accent2: '#2f6db0' },
];

// how far each ground stands from the chat's: a dark half's lighter cards and darker frame, a light half's the other way
const TM_STEPS = {
  soft: { panel: 0.03, raise: 0.07, crust: 0.2, line: 0.09, code: 0.16 },
  balanced: { panel: 0.05, raise: 0.1, crust: 0.3, line: 0.13, code: 0.24 },
  crisp: { panel: 0.07, raise: 0.15, crust: 0.42, line: 0.18, code: 0.34 },
};

// the signals a seed has none of: the board's own hues, fitted to the grounds made
const TM_SIGNALS = {
  dark: { working: '#e2b342', idle: '#55c27a', needs: '#f06a6a', watch: '#4fc9c9', spend: '#f2913f', blue: '#7aa7f0' },
  light: { working: '#a8740c', idle: '#18773f', needs: '#b3302e', watch: '#0b716f', spend: '#b8560f', blue: '#2a5fb5' },
};

/** A ground's five neighbours, `steps` apart. */
function groundsOf(ground, dark, steps) {
  return {
    bg: ground,
    panel: dark ? tint(ground, '#ffffff', steps.panel) : tint(ground, '#ffffff', 0.5),
    raise: dark ? tint(ground, '#ffffff', steps.raise) : tint(ground, '#000000', steps.raise * 0.5),
    crust: dark ? tint(ground, '#000000', steps.crust) : tint(ground, '#000000', steps.crust * 0.25),
    line: dark ? tint(ground, '#ffffff', steps.line) : tint(ground, '#000000', steps.line * 0.8),
    code: dark ? tint(ground, '#000000', steps.code) : tint(ground, '#000000', 0.04),
  };
}

/** One half from a ground and two accents; `moved` counts the colours fitted to hold 4.5:1. */
function seedHalf(ground, dark, accent, accent2, steps, moved) {
  const grounds = groundsOf(ground, dark, steps);
  const { bg, panel, raise, crust, code } = grounds;
  const ink = dark ? tint('#f3f1ea', ground, 0.06) : tint('#1a1a17', ground, 0.08);
  const flat = [bg, panel, crust];

  const fit = (hex, on) => {
    const out = fitInk(hex, on.map(rgbOf), dark);

    if (out !== hex) moved.n++;
    return out;
  };

  const base = TM_SIGNALS[dark ? 'dark' : 'light'];
  const sig = Object.fromEntries(Object.entries(base).map(([name, hex]) => [name, fit(hex, flat)]));
  const second = fit(accent2, [code]);

  const hl = [
    tint(ink, code, 0.45),
    second,
    base.idle,
    accent,
    base.blue,
    base.working,
    base.needs,
    tint(ink, accent2, 0.5),
  ].map(hex => fit(hex, [code]));

  const ansiBase = [
    dark ? tint(ground, '#ffffff', 0.15) : ink,
    sig.needs,
    sig.idle,
    sig.working,
    sig.blue,
    second,
    sig.watch,
    dark ? tint(ink, ground, 0.15) : tint(ground, '#000000', 0.15),
  ];

  const toward = dark ? '#ffffff' : '#000000';

  return {
    ...grounds,
    ink,
    muted: fit(tint(ink, ground, 0.45), [...flat, raise]),
    accent: fit(accent, [bg, panel]),
    working: sig.working,
    idle: sig.idle,
    needs: sig.needs,
    watch: sig.watch,
    spend: sig.spend,
    hl,
    proj: [accent, accent2, base.watch, base.blue, base.idle].map(hex => fit(hex, [bg])),
    ansi: [
      ...ansiBase,
      ...ansiBase.map((hex, index) =>
        index === 0
          ? tint(ink, ground, 0.45)
          : index === 7
            ? dark
              ? ink
              : tint(ground, '#000000', 0.05)
            : tint(hex, toward, 0.2),
      ),
    ],
  };
}

/** Both halves from a seed: the ground's own appearance as given, the other mirrored — a dark ground lifted to a
 *  paper of its hue, a light one sunk to a night of it. */
function seedHalves(seed) {
  const steps = TM_STEPS[seed.contrast] || TM_STEPS.balanced;
  const dark = isDarkGround(seed.ground);
  const moved = { n: 0 };
  const darkGround = dark ? seed.ground : tint(seed.ground, '#0e0e0d', 0.9);
  const lightGround = dark ? tint(seed.ground, '#ffffff', 0.93) : seed.ground;

  return {
    dark: seedHalf(darkGround, true, seed.accent, seed.accent2, steps, moved),
    light: seedHalf(lightGround, false, seed.accent, seed.accent2, steps, moved),
    moved: moved.n,
  };
}

// ---- Import: a terminal's theme, read ----
// Ghostty, kitty, iTerm2 (.itermcolors), Alacritty (TOML or YAML), WezTerm, Windows Terminal, VS Code, Xresources and
// base16: each a background, a foreground, a cursor and the sixteen, by whatever name the file gives them.
const TM_FORMATS = 'Ghostty, kitty, iTerm2, Alacritty, WezTerm, Windows Terminal, VS Code, Xresources or base16';
const ANSI_NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

function colourIn(value) {
  const text = String(value).trim();
  const xres = /rgb:([0-9a-f]{2})[0-9a-f]*\/([0-9a-f]{2})[0-9a-f]*\/([0-9a-f]{2})/i.exec(text);

  if (xres) return `#${xres.slice(1).join('')}`.toLowerCase();
  const long = /(?:^|[^0-9a-z])(?:#|0x)?([0-9a-f]{6})(?:[0-9a-f]{2})?(?![0-9a-z])/i.exec(text);

  if (long) return `#${long[1]}`.toLowerCase();
  const short = /#([0-9a-f])([0-9a-f])([0-9a-f])(?![0-9a-z])/i.exec(text);

  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase() : null;
}

/** Where a key's colour goes — `bg`, `fg`, `cursor`, `selection`, an index of the sixteen — and how sure (`rank`). */
function slotOf(key) {
  const norm = String(key)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/^(urxvt|xterm|rxvt|xft)/, ''); // Xresources' URxvt*background

  const numbered = /(?:color|colour|ansi|palette)(\d{1,2})(?:color)?$/.exec(norm);

  if (numbered && +numbered[1] < 16) return { slot: +numbered[1], rank: 3 };
  if (/guide|badge|link|bold|tab|text|border|accent|inactive|underline/.test(norm) && !/ansi/.test(norm)) return null;

  const named = /(bright)?(black|red|green|yellow|blue|magenta|purple|cyan|white)$/.exec(norm);

  if (named) {
    const slot = ANSI_NAMES.indexOf(named[2] === 'purple' ? 'magenta' : named[2]) + (/bright/.test(norm) ? 8 : 0);

    const sure =
      /ansi|terminal/.test(norm) ||
      /^(colors)?(normal|bright)?(black|red|green|yellow|blue|magenta|purple|cyan|white)$/.test(norm);

    return { slot, rank: sure ? 3 : 1 };
  }

  if (/selection/.test(norm)) {
    return /(background|bg|selection|selectioncolor)$/.test(norm) ? { slot: 'selection', rank: 2 } : null;
  }

  if (/cursor/.test(norm)) {
    return /(fg|background)$/.test(norm) ? null : { slot: 'cursor', rank: /terminal|^cursor/.test(norm) ? 3 : 2 };
  }

  const ground = /^(colors|colorsprimary|primary|terminal|colorsterminal)?(background|bg|backgroundcolor)$/.test(norm)
    ? 3
    : /editorbackground$/.test(norm)
      ? 2
      : 0;

  if (ground) return { slot: 'bg', rank: ground };

  const text = /^(colors|colorsprimary|primary|terminal|colorsterminal)?(foreground|fg|foregroundcolor)$/.test(norm)
    ? 3
    : /editorforeground$/.test(norm)
      ? 2
      : 0;

  return text ? { slot: 'fg', rank: text } : null;
}

/** A theme file read: `{format, name, bg, fg, cursor, selection, ansi, found}`, or `{error}`. */
function readTheme(text) {
  const src = String(text || '').trim();

  if (!src) return { error: '' };
  const slots = {};
  const ansi = Array(16).fill(null);
  const base16 = {};
  let name = '';
  let format = '';

  const put = (found, hex) => {
    if (!found || !hex) return;
    const at = typeof found.slot === 'number' ? `a${found.slot}` : found.slot;

    if ((slots[at]?.rank ?? -1) >= found.rank) return;
    slots[at] = { hex, rank: found.rank };
  };

  const bare = src.replace(/^(?:\s*\/\/[^\n]*\n)+/, '').trim(); // VS Code's comments first
  const json = bare.startsWith('{') || (bare.startsWith('[') && !/^\[[\w.\s"'-]+\]\s*$/.test(bare.split('\n')[0])); // not a TOML section

  if (json) {
    let root;

    try {
      root = JSON.parse(bare.replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1')); // and its commas
    } catch {
      return { error: 'It looks like JSON, but it does not parse' };
    }

    const flat = (node, path = '', out = {}) => {
      for (const [key, value] of Object.entries(node || {})) {
        if (value && typeof value === 'object' && !Array.isArray(value)) flat(value, `${path}${key}.`, out);
        else if (typeof value === 'string') out[path + key] = value;
      }

      return out;
    };

    const candidates = [];

    const walk = node => {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node && typeof node === 'object') {
        candidates.push(node);
        Object.values(node).forEach(value => Array.isArray(value) && value.forEach(walk));
      }
    };

    walk(root);

    const scored = candidates.map(node => {
      const keys = flat(node);
      const hits = Object.keys(keys).filter(key => slotOf(key) && colourIn(keys[key])).length;

      return { node, keys, hits };
    });

    const best = scored.sort((first, second) => second.hits - first.hits)[0];

    if (!best?.hits) return { error: 'No colours in it' };
    for (const [key, value] of Object.entries(best.keys)) put(slotOf(key), colourIn(value));
    name = typeof best.node.name === 'string' ? best.node.name : typeof root.name === 'string' ? root.name : '';

    format = Object.keys(best.keys).some(key => /terminal\.ansi/i.test(key))
      ? 'VS Code'
      : Object.keys(best.keys).some(key => /^brightBlack$/i.test(key))
        ? 'Windows Terminal'
        : 'JSON';
  } else if (/<plist|<dict>/i.test(src)) {
    format = 'iTerm2';

    for (const [, key, body] of src.matchAll(/<key>([^<]+)<\/key>\s*<dict>([\s\S]*?)<\/dict>/gi)) {
      const part = channel =>
        Number(new RegExp(`<key>${channel} Component</key>\\s*<real>([^<]+)</real>`, 'i').exec(body)?.[1]);

      const rgb = ['Red', 'Green', 'Blue'].map(part);

      if (rgb.every(Number.isFinite)) put(slotOf(key), hexOf(rgb.map(channel => channel * 255)));
    }
  } else {
    // a line a setting: `key = value`, `key: value`, `key value`; a TOML section names the keys under it
    const flatArrays = src.replace(/\[([^\]]*)\]/g, (whole, inside) =>
      inside.includes('\n') ? `[${inside.replace(/\s+/g, ' ')}]` : whole,
    );

    let section = '';

    for (const raw of flatArrays.split('\n')) {
      const line = raw.trim();

      if (!line) continue;

      if (/^(#|!|\/\/|;)/.test(line) && !/^#[0-9a-f]{6}\b/i.test(line)) {
        const words = line.replace(/^(#|!|\/\/|;)+/, '').trim();

        if (!name && words && words.length <= 32 && words.split(/\s+/).length <= 4 && !/[=:]/.test(words)) name = words;

        continue;
      }

      const head = /^\[([^\]]+)\]$/.exec(line);

      if (head) {
        section = head[1];
        continue;
      }

      const yamlHead = /^([a-z_]+):\s*$/i.exec(line);

      if (yamlHead) {
        section = raw.startsWith(' ') ? `${section.split('.')[0]}.${yamlHead[1]}` : yamlHead[1];
        continue;
      }

      const palette = /^palette\s*=\s*(\d{1,2})\s*=\s*(.+)$/i.exec(line);

      if (palette) {
        format ||= 'Ghostty';
        put({ slot: +palette[1], rank: 3 }, colourIn(palette[2]));
        continue;
      }

      const list = /^(ansi|brights)\s*=\s*\[(.*)\]/i.exec(line);

      if (list) {
        format ||= 'WezTerm';
        const hexes = [...list[2].matchAll(/["']([^"']+)["']/g)].map(match => colourIn(match[1]));

        hexes
          .slice(0, 8)
          .forEach((hex, index) => put({ slot: index + (/brights/i.test(list[1]) ? 8 : 0), rank: 3 }, hex));

        continue;
      }

      const pair = /^([*.\w\s-]+?)\s*(?:[:=]|\s)\s*(.+)$/.exec(line);

      if (!pair) continue;
      const key = pair[1].trim();
      const value = pair[2].replace(/\s+#.*$/, '').trim();

      if (/^(name|scheme|theme)$/i.test(key) && !colourIn(value)) {
        name ||= value.replace(/^["']|["']$/g, '');
        continue;
      }

      const b16 = /^base0([0-9a-f])$/i.exec(key);

      if (b16) {
        base16[parseInt(b16[1], 16)] = colourIn(value);
        continue;
      }

      put(slotOf(section && !/^colors?$/i.test(key) ? `${section}.${key}` : key), colourIn(value));
    }

    format ||= /^\s*color\d+\s+#/im.test(src)
      ? 'kitty'
      : /\[colors\.|^\s*(primary|normal|bright):\s*$/im.test(src)
        ? 'Alacritty'
        : /^\s*[*.\w-]*color\d+\s*:/im.test(src)
          ? 'Xresources'
          : '';
  }

  if (Object.keys(base16).length >= 8) {
    // base16: the scheme's sixteen to the terminal's, as base16-shell lays them out
    format = 'base16';
    const map = [0, 8, 11, 10, 13, 14, 12, 5, 3, 8, 11, 10, 13, 14, 12, 7];

    map.forEach((from, index) => put({ slot: index, rank: 3 }, base16[from]));
    put({ slot: 'bg', rank: 3 }, base16[0]);
    put({ slot: 'fg', rank: 3 }, base16[5]);
    put({ slot: 'cursor', rank: 3 }, base16[13]);
    put({ slot: 'selection', rank: 3 }, base16[2]);
  }

  for (let index = 0; index < 16; index++) ansi[index] = slots[`a${index}`]?.hex || null;
  const found = Object.keys(slots).length;

  if (!slots.bg) return { error: found ? 'No background colour in it' : 'No colours in it' };
  const dark = isDarkGround(slots.bg.hex);
  const fallback = dark ? SKINS.black.ansi : SKINS.flashbang.ansi;

  for (let index = 0; index < 16; index++) ansi[index] ||= ansi[(index + 8) % 16] || fallback[index]; // a bright one missing is its normal one

  return {
    format: format || 'a theme file',
    name: name.trim().slice(0, 40),
    bg: slots.bg.hex,
    fg: slots.fg?.hex || (dark ? ansi[15] : ansi[0]),
    cursor: slots.cursor?.hex || null,
    selection: slots.selection?.hex || null,
    ansi,
    found,
    given: { fg: !!slots.fg, cursor: !!slots.cursor, ansi: Object.keys(slots).filter(key => /^a\d/.test(key)).length },
  };
}

/** A file read, as a half of its own appearance — and the table of where each colour came from. */
function importHalf(read) {
  const dark = isDarkGround(read.bg);
  const steps = TM_STEPS.balanced;
  const grounds = groundsOf(read.bg, dark, steps);
  const { bg, panel, raise, crust, code } = grounds;
  const flat = [bg, panel, crust];
  const rows = [];

  const take = (key, from, hex, on) => {
    const out = on ? fitInk(hex, on.map(rgbOf), dark) : hex;

    rows.push({ key, from, hex, out, how: out !== hex ? 'fitted' : 'taken' });
    return out;
  };

  const made = (key, from, hex) => {
    rows.push({ key, from, hex, out: hex, how: 'made' });
    return hex;
  };

  const chroma = hex => hex && hueOf(hex) !== null;
  const accentFrom = chroma(read.cursor) ? ['cursor', read.cursor] : ['blue', read.ansi[4]];
  const ink = take('ink', read.given.fg ? 'foreground' : 'its white', read.fg, [bg, panel, raise]);

  const half = {
    bg: take('bg', 'background', bg),
    panel: made('panel', `the ground, ${dark ? 'lighter' : 'lighter still'}`, panel),
    raise: made('raise', 'the ground, a step on', raise),
    crust: made('crust', 'the ground, darker', crust),
    line: made('line', 'the ground, a line', grounds.line),
    code: made('code', 'the ground, darker', code),
    ink,
    muted: take('muted', 'bright black', read.ansi[8], [...flat, raise]),
    accent: take('accent', accentFrom[0], accentFrom[1], [bg, panel]),
    working: take('working', 'yellow', read.ansi[3], flat),
    idle: take('idle', 'green', read.ansi[2], flat),
    needs: take('needs', 'red', read.ansi[1], flat),
    watch: take('watch', 'cyan', read.ansi[6], flat),
    spend: made('spend', 'red and yellow, halfway', tint(read.ansi[1], read.ansi[3], 0.5)),
    hl: [8, 5, 2, 3, 4, 11, 1, 6].map(index => fitInk(read.ansi[index], [rgbOf(code)], dark)),
    proj: [
      ...new Set([accentFrom[1], read.ansi[4], read.ansi[5], read.ansi[6], read.ansi[2], read.ansi[3], read.ansi[1]]),
    ].slice(0, 8),
    ansi: [...read.ansi],
  };

  return { half, dark, rows };
}

/** The other appearance's half from one made: its seed's grounds mirrored, its own colours fitted to them. */
function mirrorHalf(half, dark) {
  const seed = { ground: half.bg, accent: half.accent, accent2: half.hl[1], contrast: 'balanced' };
  const other = seedHalves(seed)[dark ? 'light' : 'dark'];
  const flat = [other.bg, other.panel, other.crust].map(rgbOf);
  const fit = (hex, on = flat) => fitInk(hex, on, !dark);

  return {
    ...other,
    accent: fit(half.accent, [other.bg, other.panel].map(rgbOf)),
    working: fit(half.working),
    idle: fit(half.idle),
    needs: fit(half.needs),
    watch: fit(half.watch),
    spend: half.spend,
    hl: half.hl.map(hex => fit(hex, [rgbOf(other.code)])),
    proj: [...half.proj],
    ansi: half.ansi.map((hex, index) =>
      index === 0 ? other.ink : index === 7 || index === 15 ? other.ansi[index] : fit(hex, [rgbOf(other.code)]),
    ),
  };
}

// ---- the maker's state ----
const maker = {
  id: null, // the theme of yours being changed, null for a new one
  built: null, // a theme of the board's being changed (2026-11-28): saved as your edit of it, only what differs
  name: '',
  tab: 'colours',
  half: 'dark', // the half shown, and changed
  seed: { ...TM_PRESETS[0], contrast: 'balanced' },
  seeded: false, // made from the seed: Save keeps it, to open on again
  base: 'own', // From a theme's start
  halves: { dark: null, light: null },
  parked: { dark: null, light: null }, // a half handed back to the board's own, to take again
  from: { dark: null, light: null }, // what each colour started as, for *back to* and the count of changes
  fromName: '',
  sel: null, // the colour open in the editor: a key, or `hl:3`
  lch: null, // the editor's lightness, chroma and hue, held while the sliders move
  undo: [],
  took: { key: '', at: 0 },
  imp: { text: '', text2: '', other: 'mirror', read: null, read2: null, rows: [] },
  painting: false,
  saved: false,
  kept: null, // a theme closed unsaved, given back by the next New theme
};

const tmHalf = () => maker.halves[maker.half];
/** A half's small inks as the board fits them — in its own appearance: a half holds no `dark` of its own. */
const tmInks = half => themeInks({ ...half, dark: maker.half === 'dark' });
const tmDraftKey = half => `draft-${half}`;

function tmSnapshot() {
  return JSON.stringify({ halves: maker.halves, parked: maker.parked, seed: maker.seed, seeded: maker.seeded });
}

/** Before a change: what was, for Undo — one step a drag, or a run of typing, on one colour: its `change` (the slider
 *  let go, the box left) ends the step (tmStepEnd). */
function tmTake(key = '') {
  if (key && key === maker.took.key) return;
  maker.took = { key, at: Date.now() };
  maker.touched = true;
  maker.undo.push(tmSnapshot());
  if (maker.undo.length > 100) maker.undo.shift();
}

function tmUndo() {
  const was = maker.undo.pop();

  if (!was) return;
  Object.assign(maker, JSON.parse(was));
  maker.took = { key: '', at: 0 };
  maker.lch = maker.sel && tmHalf() ? degOf(tmGet(tmHalf(), maker.sel) || '#808080') : null;
  makerDraw();
  makerWear();
  if (maker.painting) paintDraw();
}

/** A colour of the half shown, changed: the board follows a frame later. */
function tmSet(key, hex, { lch = null } = {}) {
  const half = tmHalf();

  if (!half || !/^#[0-9a-f]{6}$/.test(hex)) return;

  if (tmGet(half, key) === hex) {
    if (lch) maker.lch = lch;
    return;
  }

  tmTake(key);
  tmPut(half, key, hex);
  maker.lch = lch || degOf(hex);
  tmLive();
  makerWear();
  if (maker.painting) paintLive();
}

/** The draft worn: its halves as themes of their own (draft-dark, draft-light), the half shown on the board. */
function makerWear() {
  if (makerWear.frame) return;

  makerWear.frame = requestAnimationFrame(() => {
    makerWear.frame = 0;
    if (!maker.on) return;
    const { dark, light } = maker.halves;
    const name = maker.name.trim() || 'New theme';

    for (const half of ['dark', 'light']) delete SKINS[tmDraftKey(half)];
    if (dark) SKINS['draft-dark'] = { ...dark, name: `${name} dark`, dark: true };
    if (light) SKINS['draft-light'] = { ...light, name: `${name} light`, dark: false };

    $('#draftSkin').textContent = [
      dark && skinCss('draft-dark', SKINS['draft-dark']),
      light && skinCss('draft-light', SKINS['draft-light'], SKINS['draft-dark'] || null),
    ]
      .filter(Boolean)
      .join('\n');

    draftWorn = maker.halves[maker.half] ? tmDraftKey(maker.half) : `own-${maker.half}`;
    reskin();
  });
}

function makerLetGo() {
  maker.on = false;
  cancelAnimationFrame(makerWear.frame);
  makerWear.frame = 0;
  for (const half of ['dark', 'light']) delete SKINS[tmDraftKey(half)];
  $('#draftSkin').textContent = '';
  draftWorn = null;
  reskin();
}

const slugOf = name =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'mine';

/** The maker up: a theme of yours to change (`edit`), one of the board's to change (`built`: as you changed it, against
 *  what it ships with) or to start from (`from`), else a new one — the one closed unsaved, if there is one, else Deep
 *  sea's colours. */
function makerOpen({ edit = null, built = null, from = null } = {}) {
  const dlg = $('#tmaker');

  if (dlg.open || maker.painting) return;
  if (inApp) post({ type: 'focus' });
  const mine = edit && state.config.themes?.custom?.[edit];

  Object.assign(maker, {
    id: null,
    built: null,
    sel: null,
    lch: null,
    undo: [],
    took: { key: '', at: 0 },
    saved: false,
    named: !!mine,
    touched: false,
    restored: false,
    parked: { dark: null, light: null },
    imp: { text: '', text2: '', other: 'mirror', read: null, read2: null, rows: [] },
  });

  if (mine) {
    Object.assign(maker, {
      id: edit,
      name: mine.name,
      tab: 'theme',
      base: MADE + edit,
      halves: { dark: copyHalf(mine.dark), light: copyHalf(mine.light) },
      seed: mine.seed ? { ...mine.seed } : { ...TM_PRESETS[0], contrast: 'balanced' },
      seeded: !!mine.seed,
    });

    tmFrom(MADE + edit, 'as it was saved');
  } else if (built && FAMILY_HALVES[built]) {
    const fam = FAMILIES[built];
    const shipped = FAMILY_HALVES[built];

    Object.assign(maker, {
      built,
      name: fam.name,
      named: true,
      tab: 'theme',
      base: built,
      seeded: false,
      halves: { dark: fullOf(fam.dark), light: fullOf(fam.light) },
      from: { dark: fullOf(shipped.dark), light: fullOf(shipped.light) },
      fromName: `${fam.name} as the board has it`,
    });
  } else if (from && FAMILIES[from]) {
    Object.assign(maker, { name: `My ${FAMILIES[from].name}`, tab: 'theme', seeded: false });
    tmBase(from, false);
  } else if (maker.kept) {
    Object.assign(maker, JSON.parse(maker.kept));
    maker.kept = null;
    maker.restored = true;
    maker.touched = true;
  } else {
    Object.assign(maker, { name: '', tab: 'colours', seed: { ...TM_PRESETS[0], contrast: 'balanced' } });
    tmSeed(false);
  }

  const want = darkNow() ? 'dark' : 'light';

  maker.half = maker.halves[want] ? want : maker.halves.dark ? 'dark' : maker.halves.light ? 'light' : want;
  maker.on = true;
  $('#tmName').value = maker.name; // before showModal: the box has the focus after, and makerDraw leaves a box in use alone
  dlg.showModal();
  repostPane();
  makerDraw();
  makerWear();
  $(maker.built ? '#tmBody button' : mine || from ? '#tmName' : '.tmtab[aria-selected="true"]')?.focus();
}

/** From a theme: its halves copied, each colour's start its own. */
function tmBase(family, take = true) {
  const fam = FAMILIES[family];

  if (!fam) return;
  if (take) tmTake();
  maker.base = family;
  maker.halves = { dark: fullOf(fam.dark), light: fullOf(fam.light) };
  maker.parked = { dark: null, light: null };
  maker.seeded = false;
  tmFrom(family, `${fam.name}’s`);
}

/** Where each colour starts, for its *Back to* and the count of changes: `said` names it there. */
function tmFrom(family, said) {
  maker.from = { dark: copyHalf(maker.halves.dark), light: copyHalf(maker.halves.light) };
  maker.fromName = said;
  maker.base = family;
}

/** From colours: both halves made again from the seed. */
function tmSeed(take = true) {
  if (take) tmTake();
  const made = seedHalves(maker.seed);

  maker.halves = { dark: made.dark, light: made.light };
  maker.parked = { dark: null, light: null };
  maker.moved = made.moved;
  maker.seeded = true;
  tmFrom('draft', 'the colours’');
}

/** How many colours differ from where they started, in both halves. */
function tmChanged() {
  let count = 0;

  for (const half of ['dark', 'light']) {
    const now = maker.halves[half];
    const was = maker.from[half];

    if (!now || !was) {
      count += now !== was ? 1 : 0;
      continue;
    }

    for (const key of TM_KEYS) count += now[key] !== was[key] ? 1 : 0;

    for (const list of ['hl', 'ansi', 'proj']) {
      count +=
        now[list].filter((hex, index) => hex !== was[list][index]).length +
        Math.abs(now[list].length - was[list].length);
    }
  }

  return count;
}

// ---- drawing ----
/** What the board shows a key as, against what it was given: `{ratio, shown, moved}` on its ground. */
function tmInkOf(half, key, inks = tmInks(half)) {
  const [list, index] = key.split(':');
  const fitted = list === 'hl' ? inks[HL_FITS[+index]] : TM_FITS[key] ? inks[TM_FITS[key]] : null;
  const hex = tmGet(half, key);

  // the grounds themeInks fits it to, the washes aside: code's for syntax, the bubble too for quiet text
  const on =
    list === 'hl'
      ? [half.code]
      : key === 'ink' || key === 'accent'
        ? [half.bg, half.panel]
        : key === 'muted'
          ? [half.bg, half.panel, half.crust, half.raise]
          : [half.bg, half.panel, half.crust];

  if (TM_GROUNDS.includes(key) || list === 'proj' || list === 'ansi' || key === 'spend') return null;
  const worst = shown => Math.min(...on.map(ground => ratioOf(shown, ground)));

  return { ratio: worst(hex), shown: fitted || hex, after: worst(fitted || hex), moved: !!fitted && fitted !== hex };
}

const ratioSay = value => `${value.toFixed(1)}:1`;

function tmChip(half, key, inks) {
  const ink = tmInkOf(half, key, inks);

  if (!ink) return '';

  if (ink.moved) {
    return `<span class="tmchip moved" title="The board shows it at ${ink.shown}, to hold 4.5:1">${ratioSay(ink.ratio)} → ${ratioSay(ink.after)}</span>`;
  }

  return `<span class="tmchip${ink.ratio < 4.5 ? ' low' : ''}"${ink.ratio < 4.5 ? ' title="Under 4.5:1 — large text only"' : ''}>${ratioSay(ink.ratio)}</span>`;
}

function tmEditor(key) {
  const was = tmGet(maker.from[maker.half], key);

  const slider = (axis, label, max, step) =>
    `<label class="tmsl"><span>${label}</span><input type="range" data-axis="${axis}" min="0" max="${max}" step="${step}" aria-label="${label}"><output></output></label>`;

  return `<div class="tmed" data-ed="${key}">
    <div class="tmedtop"><input type="color" class="tmpick" aria-label="${esc(tmLabel(key))}, picked"><input type="text" class="tmhex" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${esc(tmLabel(key))}, as #rrggbb"><span class="tmedchip"></span>${was ? `<button type="button" class="btn tmback" title="${esc(was)}">Back to ${esc(maker.fromName)}</button>` : ''}</div>
    ${slider(0, 'Lightness', 1, 0.005)}${slider(1, 'Chroma', 0.37, 0.002)}${slider(2, 'Hue', 360, 1)}
  </div>`;
}

function tmRowsHtml(half, inks) {
  return TM_ROWS.map(
    ([title, rows]) =>
      `<h6 class="tmgh">${title}</h6><div class="tmrows">${rows
        .map(
          ([key, label]) =>
            `<button type="button" class="tmr${maker.sel === key ? ' open' : ''}" data-k="${key}" aria-expanded="${maker.sel === key}"><i class="tmsw"></i><span class="tml">${label}<small>${key}</small></span>${tmChip(half, key, inks)}<span class="tmhx"></span></button>${maker.sel === key ? tmEditor(key) : ''}`,
        )
        .join('')}</div>`,
  ).join('');
}

function tmStripsHtml(half) {
  return TM_STRIPS.map(([list, title, nameOf]) => {
    const open = maker.sel?.startsWith(`${list}:`) ? maker.sel : null;

    const chips = half[list]
      .map((hex, index) => {
        const key = `${list}:${index}`;

        return `<button type="button" class="tmc${open === key ? ' open' : ''}" data-k="${key}" title="${esc(nameOf(index))}" aria-label="${esc(nameOf(index))}" aria-pressed="${open === key}"></button>`;
      })
      .join('');

    const more =
      list === 'proj'
        ? `<button type="button" class="tmc tmadd" data-proj="add" title="Another hue" aria-label="Another hue"${half.proj.length >= 12 ? ' disabled' : ''}>+</button>${half.proj.length > 1 && open ? '<button type="button" class="btn tmdrop" data-proj="drop">Remove this hue</button>' : ''}`
        : '';

    return `<h6 class="tmgh">${title}${list === 'proj' ? '<small> — a project’s colour moves to the nearest</small>' : ''}</h6><div class="tmstrip${list === 'ansi' ? ' sixteen' : ''}">${chips}${more}</div>${open ? tmEditor(open) : ''}`;
  }).join('');
}

function tmChecksHtml(half) {
  const inks = tmInks(half);

  const checks = [
    ['Text on the chat', half.ink, half.ink, half.bg],
    ['Quiet text on the frame', half.muted, inks.muted, half.crust],
    ['The accent on the cards', half.accent, inks.accent, half.panel],
    ['Asking red on the chat', half.needs, inks.needs, half.bg],
  ];

  return checks
    .map(([label, given, shown, ground]) => {
      const raw = ratioOf(given, ground);
      const after = ratioOf(shown, ground);

      return `<li><i style="background:${shown};box-shadow:0 0 0 3px ${ground}"></i><span>${label}</span><b class="${after < 4.5 ? 'low' : ''}">${given === shown ? ratioSay(raw) : `${ratioSay(raw)} → ${ratioSay(after)}`}</b></li>`;
    })
    .join('');
}

const tmSeedSay = () =>
  `Both halves, every colour, from these three${maker.moved ? ` — ${maker.moved} moved to hold 4.5:1` : ''}; From a theme changes any of them.`;

function tmColoursHtml() {
  const seed = maker.seed;

  const field = (key, label, hint) =>
    `<label class="tmseed"><input type="color" data-seed="${key}" value="${seed[key]}" aria-label="${label}"><span><b>${label}</b><small>${hint}</small></span><input type="text" class="tmhex" data-seed="${key}" value="${seed[key]}" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${label}, as #rrggbb"></label>`;

  const steps = ['soft', 'balanced', 'crisp']
    .map(
      step =>
        `<button type="button" role="radio" data-steps="${step}" aria-checked="${seed.contrast === step}">${step[0].toUpperCase()}${step.slice(1)}</button>`,
    )
    .join('');

  const changed = maker.seeded ? tmChanged() : 0;

  return `<div class="tmpre" role="group" aria-label="To begin with">${TM_PRESETS.map(
    (preset, index) =>
      `<button type="button" class="tmp" data-preset="${index}" style="--g:${preset.ground};--a:${preset.accent};--b:${preset.accent2}"><i></i>${preset.name}</button>`,
  ).join('')}</div>
    <div class="tmseeds">${field('ground', 'Ground', 'The chat’s: dark or light, the other half mirrors it')}${field('accent', 'Accent', 'Links, the selection, a project’s first hue')}${field('accent2', 'Second accent', 'Keywords in code, a second hue')}</div>
    <div class="tmline"><span id="tmSteps">Steps between the grounds</span><span class="tmseg" role="radiogroup" aria-labelledby="tmSteps">${steps}</span></div>
    <p class="tmnote" id="tmSeedSay">${!maker.seeded ? 'A change here makes both halves again from these three, in place of what you have.' : changed ? `${changed} colour${changed === 1 ? '' : 's'} changed by hand since — a change here makes both halves again.` : tmSeedSay()}</p>
    <h6 class="tmgh" id="tmHalfHead">The ${maker.half} half</h6><ul class="tmchecks" id="tmChecks"></ul>`;
}

function tmThemeHtml(half, inks) {
  if (maker.built) {
    return `<div class="tmline"><span class="tmbase">Over ${esc(FAMILIES[maker.built].name)} as the board has it</span><span class="tmcount" id="tmCount"></span></div>${tmRowsHtml(half, inks)}${tmStripsHtml(half)}`;
  } // one of the board's: its colours, changed one by one, and Revert all its start

  const options = Object.entries(FAMILIES)
    .map(
      ([family, fam]) =>
        `<option value="${family}"${family === maker.base ? ' selected' : ''}>${esc(fam.name)}${fam.made ? ' · yours' : ''}</option>`,
    )
    .join('');

  const base = FAMILIES[maker.base]
    ? ''
    : `<option value="" selected>${esc(maker.fromName.replace(/’s?$/, '') || 'these colours')}</option>`;

  return `<div class="tmline"><label class="tmbase">Start from <select id="tmBase">${base}${options}</select></label><span class="tmcount" id="tmCount"></span></div>${tmRowsHtml(half, inks)}${tmStripsHtml(half)}`;
}

function tmImportHtml() {
  const imp = maker.imp;
  const read = imp.read;
  const pills = { taken: 'From the file', made: 'Made', fitted: 'Fitted to 4.5:1' };

  const table = read?.format
    ? `<p class="tmread">Read as <b>${esc(read.format)}</b>: ${read.found} colour${read.found === 1 ? '' : 's'}${read.name ? ` · <i>${esc(read.name)}</i>` : ''}. Its ${isDarkGround(read.bg) ? 'dark' : 'light'} half:</p>
      <div class="tmmap">${imp.rows
        .map(
          row =>
            `<div class="tmm"><i style="background:${row.out}"></i><span>${esc(TM_LABEL[row.key])}</span><small>${esc(row.from)}${row.how === 'fitted' ? `, ${row.hex} → ${row.out}` : ''}</small><em class="${row.how}">${pills[row.how]}</em></div>`,
        )
        .join('')}</div>`
    : read?.error
      ? `<p class="tmread serr">${esc(read.error)} — ${TM_FORMATS} reads.</p>`
      : '';

  const other = [
    ['mirror', 'Mirror this one'],
    ['second', 'A second file'],
    ['own', 'The board’s own'],
  ]
    .map(
      ([key, label]) =>
        `<button type="button" role="radio" data-other="${key}" aria-checked="${imp.other === key}">${label}</button>`,
    )
    .join('');

  const otherHalf = read?.format ? (isDarkGround(read.bg) ? 'light' : 'dark') : 'other';

  return `<p class="tmhint">A terminal’s theme pasted — ${TM_FORMATS} — or <button type="button" class="slink" id="tmFile">opened from a file…</button></p>
    <textarea id="tmPaste" rows="6" spellcheck="false" aria-label="A terminal’s theme" placeholder="background = 101820&#10;foreground = c9d1d9&#10;cursor-color = f2a65a&#10;palette = 0=#1b2733&#10;palette = 1=#e5676b&#10;…">${esc(imp.text)}</textarea>
    ${table}
    ${read?.format ? `<div class="tmline"><span id="tmOther">The ${otherHalf} half</span><span class="tmseg" role="radiogroup" aria-labelledby="tmOther">${other}</span></div>` : ''}
    ${read?.format && imp.other === 'second' ? `<textarea id="tmPaste2" rows="4" spellcheck="false" aria-label="The ${otherHalf} half’s file" placeholder="Its ${otherHalf} theme, pasted">${esc(imp.text2)}</textarea>${imp.read2?.error ? `<p class="tmread serr">${esc(imp.read2.error)}</p>` : imp.read2 && isDarkGround(imp.read2.bg) === isDarkGround(read.bg) ? `<p class="tmread serr">That one is ${isDarkGround(read.bg) ? 'dark' : 'light'} too — the ${otherHalf} half is mirrored meanwhile.</p>` : ''}` : ''}`;
}

// the sliders' tracks, each the colour along its own axis, the other two held
const tmTrack = (editor, [lightness, chroma, hue]) => {
  editor.style.setProperty('--l', lightness.toFixed(3));
  editor.style.setProperty('--c', chroma.toFixed(3));
  editor.style.setProperty('--h', hue.toFixed(1));
};

/** The dialog drawn for its tab and the half shown; tmLive fills in the colours. */
function makerDraw() {
  if (!maker.on) return;
  const half = tmHalf();

  for (const tab of document.querySelectorAll('#tmaker .tmtab')) {
    tab.setAttribute('aria-selected', String(tab.dataset.tab === maker.tab));
    tab.tabIndex = tab.dataset.tab === maker.tab ? 0 : -1;
  }

  for (const button of document.querySelectorAll('#tmHalf [data-half]')) {
    button.setAttribute('aria-checked', String(button.dataset.half === maker.half));
  }

  if ($('#tmName') !== document.activeElement) $('#tmName').value = maker.name;
  $('#tmName').placeholder = maker.tab === 'import' && maker.imp.read?.name ? maker.imp.read.name : 'Its name';
  $('#tmTitle').textContent = maker.id || maker.built ? `Change ${maker.name}` : 'New theme';
  $('#tmName').readOnly = !!maker.built; // one of the board's keeps its name
  $('#tmaker .tmtabs').hidden = !!maker.built; // …and is changed colour by colour, not made again
  $('#tmaker .tmown').hidden = !!maker.built;
  $('#tmOwn').checked = !half;
  $('#tmOwn').disabled = !half && !maker.parked[maker.half] && !maker.halves[maker.half === 'dark' ? 'light' : 'dark'];

  const body =
    maker.tab === 'colours'
      ? tmColoursHtml()
      : maker.tab === 'import'
        ? tmImportHtml()
        : half
          ? tmThemeHtml(half, tmInks(half))
          : `<p class="tmnote">The ${maker.half} half is the board’s own. Untick <i>The board’s own</i> above to make one.</p>`;

  const focused = document.activeElement?.id;
  const box = $('#tmBody');
  const scroll = box.scrollTop;

  box.innerHTML = body;
  box.scrollTop = scroll;
  if (focused && box.querySelector(`#${focused}`)) box.querySelector(`#${focused}`).focus();
  $('#tmUndo').disabled = !maker.undo.length;
  tmLive();
}

/** The colours put in where they show — the swatches, hexes, ratios and sliders — with nothing redrawn, so a slider
 *  held keeps its drag and a box its caret. */
function tmLive() {
  if (!maker.on) return;
  const half = tmHalf();
  const box = $('#tmaker');

  $('#tmUndo').disabled = !maker.undo.length;
  const changed = tmChanged();

  $('#tmSay').innerHTML = maker.restored
    ? 'Your unsaved theme, as you left it · <button type="button" class="slink" id="tmAnew">Start over</button>'
    : !maker.halves.dark && !maker.halves.light
      ? 'Both halves are the board’s own — make one to save it.'
      : '';

  if (!half) return;
  const inks = tmInks(half);

  for (const row of box.querySelectorAll('[data-k]')) {
    const hex = tmGet(half, row.dataset.k);
    const was = tmGet(maker.from[maker.half], row.dataset.k);

    if (!hex) continue;
    (row.querySelector('.tmsw') || row).style.background = hex;
    row.classList.toggle('chg', !!was && was !== hex);
    const code = row.querySelector('.tmhx');

    if (code) code.textContent = hex;
    if (row.classList.contains('tmc')) row.title = `${tmLabel(row.dataset.k)} ${hex}`;

    const chip = row.querySelector('.tmchip');

    if (chip) chip.outerHTML = tmChip(half, row.dataset.k, inks) || '<span></span>';
  }

  const editor = box.querySelector('.tmed');

  if (editor) {
    const key = editor.dataset.ed;
    const hex = tmGet(half, key);
    const lch = maker.lch || degOf(hex);

    editor.querySelector('.tmpick').value = hex;
    const hexBox = editor.querySelector('.tmhex');

    if (hexBox !== document.activeElement) hexBox.value = hex;

    for (const slider of editor.querySelectorAll('input[type=range]')) {
      const axis = +slider.dataset.axis;

      if (slider !== document.activeElement || !slider.matches(':active')) slider.value = lch[axis];
      slider.nextElementSibling.textContent = axis === 2 ? `${Math.round(lch[2])}°` : lch[axis].toFixed(axis ? 3 : 2);
    }

    tmTrack(editor, lch);
    editor.querySelector('.tmedchip').innerHTML = tmChip(half, key, inks);
    const back = editor.querySelector('.tmback');

    if (back) back.disabled = tmGet(maker.from[maker.half], key) === hex;
  }

  const checks = $('#tmChecks');

  if (checks) checks.innerHTML = tmChecksHtml(half);
  const count = $('#tmCount');

  if (count) {
    count.innerHTML = changed
      ? `${changed} colour${changed === 1 ? '' : 's'} changed <button type="button" class="slink" id="tmRevert">Revert all</button>`
      : 'Nothing changed yet';
  }
}

// ---- the dialog's events ----
$('#tmaker').addEventListener('close', () => {
  if (maker.painting) return; // closed to paint: paintEnd opens it again
  if (!maker.saved && !maker.id && !maker.built && maker.touched) maker.kept = tmSnapshotAll();

  maker.restored = false;
  makerLetGo();
});

function tmSnapshotAll() {
  return JSON.stringify({
    name: maker.name,
    named: maker.named,
    tab: maker.tab,
    half: maker.half,
    seed: maker.seed,
    seeded: maker.seeded,
    base: maker.base,
    halves: maker.halves,
    parked: maker.parked,
    from: maker.from,
    fromName: maker.fromName,
    imp: maker.imp,
  });
}

$('#tmaker').addEventListener('click', event => {
  const target = event.target;
  const tab = target.closest('.tmtab');

  if (!target.closest('#tmAnew, #tmSay')) maker.restored = false;

  if (tab) {
    maker.tab = tab.dataset.tab;
    maker.sel = null;
    return makerDraw();
  }

  const halfButton = target.closest('#tmHalf [data-half]');

  if (halfButton) {
    maker.half = halfButton.dataset.half;
    maker.lch = maker.sel && tmHalf() ? degOf(tmGet(tmHalf(), maker.sel)) : null;
    makerDraw();
    return makerWear();
  }

  const preset = target.closest('[data-preset]');

  if (preset) {
    const pick = TM_PRESETS[+preset.dataset.preset];

    maker.seed = { ...maker.seed, ground: pick.ground, accent: pick.accent, accent2: pick.accent2 };
    if (!maker.named) maker.name = pick.name;
    tmSeed();
    maker.half = isDarkGround(pick.ground) ? 'dark' : 'light';
    makerDraw();
    return makerWear();
  }

  const steps = target.closest('[data-steps]');

  if (steps) {
    maker.seed.contrast = steps.dataset.steps;
    tmSeed();
    makerDraw();
    return makerWear();
  }

  const row = target.closest('.tmr, .tmc[data-k]');

  if (row) {
    maker.sel = maker.sel === row.dataset.k ? null : row.dataset.k;
    maker.lch = maker.sel ? degOf(tmGet(tmHalf(), maker.sel)) : null;
    maker.took = { key: '', at: 0 };
    makerDraw();
    return $(`#tmaker [data-k="${maker.sel}"]`)?.focus();
  }

  if (target.closest('.tmback')) {
    const was = tmGet(maker.from[maker.half], maker.sel);

    maker.took = { key: '', at: 0 };
    return was && tmSet(maker.sel, was);
  }

  if (target.closest('#tmRevert')) {
    tmTake();
    maker.halves = { dark: copyHalf(maker.from.dark), light: copyHalf(maker.from.light) };
    maker.lch = maker.sel && tmHalf() ? degOf(tmGet(tmHalf(), maker.sel)) : null;
    makerDraw();
    return makerWear();
  }

  const proj = target.closest('[data-proj]');

  if (proj && tmHalf()) {
    tmTake();
    const list = tmHalf().proj;

    if (proj.dataset.proj === 'add' && list.length < 12) {
      const [lightness, chroma, hue] = degOf(list.at(-1));

      list.push(fromDeg(lightness, Math.max(chroma, 0.1), (hue + 137.5) % 360)); // the golden angle on: far from the rest
      maker.sel = `proj:${list.length - 1}`;
    } else if (proj.dataset.proj === 'drop' && list.length > 1 && maker.sel?.startsWith('proj:')) {
      list.splice(+maker.sel.split(':')[1], 1);
      maker.sel = null;
    }

    maker.lch = maker.sel ? degOf(tmGet(tmHalf(), maker.sel)) : null;
    makerDraw();
    return makerWear();
  }

  const other = target.closest('[data-other]');

  if (other) {
    maker.imp.other = other.dataset.other;
    tmImport();
    return;
  }

  if (target.closest('#tmAnew')) {
    Object.assign(maker, {
      name: '',
      named: false,
      tab: 'colours',
      seed: { ...TM_PRESETS[0], contrast: 'balanced' },
      undo: [],
      touched: false,
      sel: null,
    });

    tmSeed(false);
    makerDraw();
    return makerWear();
  }

  if (target.closest('#tmFile')) return $('#tmFileIn').click();
  if (target.closest('#tmClose, #tmCancel')) return $('#tmaker').close();
  if (target.closest('#tmUndo')) return tmUndo();
  if (target.closest('#tmSave')) return makerSave();
  if (target.closest('#tmCode')) return makerCode(target.closest('#tmCode'));
  if (target.closest('#tmPaint')) return paintStart();
});

$('#tmaker').addEventListener('input', event => {
  const target = event.target;

  maker.restored = false;

  if (target.id === 'tmName') {
    maker.name = target.value.slice(0, 40);
    maker.named = !!maker.name.trim(); // typed: no start renames it after
    $('#tmTitle').textContent = maker.id || maker.built ? `Change ${maker.name}` : 'New theme';
    return;
  }

  if (target.dataset.seed) {
    const hex = target.type === 'color' ? target.value : colourIn(target.value);

    if (!hex || !/^#[0-9a-f]{6}$/.test(hex) || maker.seed[target.dataset.seed] === hex) return;
    tmTake(`seed:${target.dataset.seed}`);
    maker.seed[target.dataset.seed] = hex;
    const made = seedHalves(maker.seed);

    maker.halves = { dark: made.dark, light: made.light };
    maker.moved = made.moved;
    maker.seeded = true;
    tmFrom('draft', 'the colours’');
    if (target.dataset.seed === 'ground') maker.half = isDarkGround(hex) ? 'dark' : 'light';

    for (const twin of document.querySelectorAll(`#tmaker [data-seed="${target.dataset.seed}"]`)) {
      if (twin !== target) twin.value = hex;
    }

    for (const button of document.querySelectorAll('#tmHalf [data-half]')) {
      button.setAttribute('aria-checked', String(button.dataset.half === maker.half));
    }

    $('#tmSeedSay').textContent = tmSeedSay();
    $('#tmHalfHead').textContent = `The ${maker.half} half`;
    tmLive();
    return makerWear();
  }

  const editor = target.closest('.tmed');

  if (editor) {
    const key = editor.dataset.ed;

    if (target.type === 'range') {
      const lch = [...(maker.lch || degOf(tmGet(tmHalf(), key)))];

      lch[+target.dataset.axis] = +target.value;
      return tmSet(key, fromDeg(...lch), { lch });
    }

    const hex = target.type === 'color' ? target.value : colourIn(target.value);

    if (hex && (target.type === 'color' || /^#?[0-9a-f]{6}$/i.test(target.value.trim()))) tmSet(key, hex);
    return;
  }

  if (target.id === 'tmPaste' || target.id === 'tmPaste2') {
    maker.imp[target.id === 'tmPaste' ? 'text' : 'text2'] = target.value;
    clearTimeout(tmImport.timer);
    tmImport.timer = setTimeout(tmImport, 250);
  }
});

const tmStepEnd = event => {
  if (event.target.closest('.tmed, .tmseed')) maker.took = { key: '', at: 0 };
};

$('#tpaint').addEventListener('change', tmStepEnd);

$('#tmaker').addEventListener('change', event => {
  const target = event.target;

  tmStepEnd(event);

  if (target.id === 'tmBase' && target.value) {
    tmBase(target.value);
    maker.sel = null;
    if (!maker.named) maker.name = `My ${FAMILIES[target.value].name}`;
    makerDraw();
    return makerWear();
  }

  if (target.id === 'tmOwn') {
    tmTake();
    const half = maker.half;

    if (target.checked) {
      maker.parked[half] = maker.halves[half];
      maker.halves[half] = null;
    } else {
      const otherHalf = maker.halves[half === 'dark' ? 'light' : 'dark'];

      maker.halves[half] = maker.parked[half] || (otherHalf && mirrorHalf(otherHalf, half === 'light'));
      maker.parked[half] = null;
      maker.from[half] ||= copyHalf(maker.halves[half]);
    }

    makerDraw();
    return makerWear();
  }

  if (target.id === 'tmFileIn' && target.files?.[0]) {
    const file = target.files[0];

    if (file.size > 512 * 1024) return note($('#tmFile'), 'Too large for a theme', true);

    file.text().then(text => {
      maker.imp.text = text;
      if (!maker.named) maker.name = file.name.replace(/\.[^.]+$/, '').slice(0, 40);
      tmImport();
    });

    target.value = '';
  }
});

$('#tmaker').addEventListener('keydown', event => {
  if (
    event.key === 'z' &&
    (event.metaKey || event.ctrlKey) &&
    !event.shiftKey &&
    !event.target.matches('input[type=text], textarea')
  ) {
    event.preventDefault();
    return tmUndo();
  }

  const tab = event.target.closest('.tmtab');
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];

  if (tab && step) {
    const tabs = [...document.querySelectorAll('#tmaker .tmtab')];
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];

    event.preventDefault();
    maker.tab = next.dataset.tab;
    maker.sel = null;
    makerDraw();
    next.focus();
  }
});

/** Import: the file read, its half made, the other half as asked — mirrored, a second file's, or the board's own. */
function tmImport() {
  const imp = maker.imp;
  const read = readTheme(imp.text);

  imp.read = read;
  imp.rows = [];

  if (read.format) {
    const made = importHalf(read);
    const mine = made.dark ? 'dark' : 'light';
    const theirs = made.dark ? 'light' : 'dark';

    imp.rows = made.rows;
    imp.read2 = imp.other === 'second' ? readTheme(imp.text2) : null;
    const second = imp.read2?.format && isDarkGround(imp.read2.bg) !== made.dark ? importHalf(imp.read2).half : null;

    tmTake('import');

    maker.halves = {
      [mine]: made.half,
      [theirs]: imp.other === 'own' ? null : second || mirrorHalf(made.half, made.dark),
    };

    maker.parked = { dark: null, light: null };
    maker.seeded = false;
    tmFrom('draft', read.name ? `${read.name}’s` : 'the file’s');
    maker.half = mine;
    if (read.name && !maker.named) maker.name = read.name;
  }

  const paste = $('#tmPaste');
  const caret = paste && document.activeElement === paste ? [paste.selectionStart, paste.selectionEnd] : null;
  const paste2 = $('#tmPaste2');
  const caret2 = paste2 && document.activeElement === paste2 ? [paste2.selectionStart, paste2.selectionEnd] : null;

  makerDraw();

  if (caret && $('#tmPaste')) {
    $('#tmPaste').focus();
    $('#tmPaste').setSelectionRange(...caret);
  }

  if (caret2 && $('#tmPaste2')) {
    $('#tmPaste2').focus();
    $('#tmPaste2').setSelectionRange(...caret2);
  }

  makerWear();
}

/** One of the board's saved as your edit of it (2026-11-28): only the colours that differ from what it ships with — a
 *  list whole —, nothing changed the edit dropped; worn. */
async function makerSaveBuilt() {
  const button = $('#tmSave');
  const edit = {};

  for (const half of ['dark', 'light']) {
    const [now, was] = [maker.halves[half], maker.from[half]];

    if (!now || !was) continue;
    const changed = Object.fromEntries(TM_KEYS.filter(key => now[key] !== was[key]).map(key => [key, now[key]]));

    for (const list of ['hl', 'proj', 'ansi']) {
      if (now[list].join() !== was[list].join()) changed[list] = [...now[list]];
    }

    if (Object.keys(changed).length) edit[half] = changed;
  }

  const edits = { ...(state.config.themes?.edits || {}) };

  if (Object.keys(edit).length) edits[maker.built] = edit;
  else delete edits[maker.built];
  button.disabled = true;
  const ok = await putConfig({ themes: { ...state.config.themes, edits } }, button);

  button.disabled = false;
  if (!ok) return;
  maker.saved = true;
  prefs.theme = maker.built;
  savePrefs();
  $('#tmaker').close();
}

/** Saved into the setup's themes and worn: a new one under an id of its name's, one of yours under its own. */
async function makerSave() {
  if (maker.built) return makerSaveBuilt();
  const button = $('#tmSave');
  const name = maker.name.trim() || $('#tmName').placeholder.replace(/^Its name$/, '') || 'My theme';

  if (!maker.halves.dark && !maker.halves.light) {
    return note(button, 'Both halves are the board’s own — make one first', true);
  }

  const themes = { ...(state.config.themes?.custom || {}) };
  let id = maker.id;

  if (!id) {
    const slug = slugOf(name);

    id = slug;
    for (let count = 2; themes[id]; count++) id = `${slug}-${count}`;
  }

  if (!maker.id && Object.keys(themes).length >= 40) {
    return note(button, 'Forty themes is the most — delete one first', true);
  }

  themes[id] = {
    name,
    dark: maker.halves.dark,
    light: maker.halves.light,
    ...(maker.seeded && { seed: maker.seed }),
  };

  button.disabled = true;
  const ok = await putConfig({ themes: { ...state.config.themes, custom: themes } }, button);

  button.disabled = false;
  if (!ok) return;
  maker.saved = true;
  maker.kept = null;
  prefs.theme = MADE + id;
  savePrefs();
  $('#tmaker').close();
}

/** As code: the theme as public/js/themes.js's SKINS and FAMILIES would have it, for one to ship with the board. */
function makerCode(button) {
  const name = maker.name.trim() || 'My theme';
  const slug = slugOf(name);
  const halves = Object.entries(maker.halves).filter(([, half]) => half);
  const key = half => (halves.length === 2 && half === 'light' ? `${slug}-light` : slug);
  const list = hexes => `[${hexes.map(hex => `'${hex}'`).join(', ')}]`;

  const skins = halves
    .map(
      ([half, palette]) =>
        `  '${key(half)}': {\n    name: '${name.replace(/'/g, '’')}${halves.length === 2 ? (half === 'dark' ? '' : ' Light') : ''}',\n    dark: ${half === 'dark'},\n${TM_KEYS.map(token => `    ${token}: '${palette[token]}',`).join('\n')}\n    hl: ${list(palette.hl)},\n    proj: ${list(palette.proj)},\n    ansi: ${list(palette.ansi)},\n  },`,
    )
    .join('\n');

  const family = `  '${slug}': { name: '${name.replace(/'/g, '’')}', dark: '${maker.halves.dark ? key('dark') : 'own-dark'}', light: '${maker.halves.light ? key('light') : 'own-light'}' },`;

  copyText(`// SKINS\n${skins}\n// FAMILIES\n${family}\n`).then(ok =>
    note(
      button,
      ok ? 'Copied: two SKINS entries and a FAMILIES row, for public/js/themes.js' : 'Could not copy it',
      !ok,
    ),
  );
}

$('#themeMake').addEventListener('click', () => {
  settingsOpen(false);
  makerOpen();
});

// ---- Paint on the board ----
// The maker put away, the board under the pointer: what is pointed at shows its edge, a click on it names its colour
// — its ground's, and its text's when it has words of its own — and opens that colour beside it, the places it paints
// besides dashed. Nothing on the board answers a click meanwhile; a wheel still scrolls. Done, or Esc, brings the maker
// back with every change.
const paint = { at: null, keys: [], sel: null, frame: 0, point: null, marked: [] };

const paintCanvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
  willReadFrequently: true,
});

/** A computed colour as [r, g, b, alpha] — color-mix, oklch and the rest, as the canvas paints them. */
function paintRgba(colour) {
  paintCanvas.clearRect(0, 0, 1, 1);
  paintCanvas.fillStyle = '#000';
  paintCanvas.fillStyle = colour;
  paintCanvas.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = paintCanvas.getImageData(0, 0, 1, 1).data;

  return [red, green, blue, alpha / 255];
}

const paintIn = node => !!node?.closest?.('#tpaint');

/** What paints a point: the first ground up from it that is not see-through, and its text when it has words. */
function paintFind(target) {
  const half = tmHalf();

  if (!half) return [];
  const inks = tmInks(half);
  const found = [];

  const nearest = (rgb, keys) =>
    keys
      .map(([key, hex]) => [key, Math.hypot(...rgbOf(hex).map((channel, index) => channel - rgb[index]))])
      .sort((first, second) => first[1] - second[1])[0];

  let ground = null;

  for (let node = target; node && node.nodeType === 1; node = node.parentElement) {
    const rgba = paintRgba(getComputedStyle(node).backgroundColor);

    if (rgba[3] >= 0.85) {
      ground = { node, rgb: rgba.slice(0, 3) };
      break;
    }
  }

  ground ||= { node: document.documentElement, rgb: rgbOf(half.crust) };
  const groundKeys = TM_GROUNDS.map(key => [key, half[key]]);
  const [groundKey, groundOff] = nearest(ground.rgb, groundKeys);

  found.push({ key: groundKey, kind: 'ground', near: groundOff > 4, node: ground.node, rgb: ground.rgb });

  const words = [...(target.childNodes || [])].some(child => child.nodeType === 3 && child.textContent.trim());

  if (words) {
    const rgb = paintRgba(getComputedStyle(target).color).slice(0, 3);

    const inkKeys = [
      ['ink', half.ink],
      ['muted', inks.muted],
      ['accent', inks.accent],
      ['working', inks['working-ink']],
      ['idle', inks.idle],
      ['needs', inks.needs],
      ['watch', inks.watch],
      ['spend', half.spend],
    ];

    const [inkKey, inkOff] = nearest(rgb, inkKeys);

    if (inkOff < 60) found.push({ key: inkKey, kind: 'ink', near: inkOff > 4, node: target, rgb });
  }

  return found;
}

function paintStart() {
  if (!tmHalf()) return note($('#tmPaint'), `The ${maker.half} half is the board’s own — untick it to paint`, true);
  maker.painting = true;
  $('#tmaker').close();
  Object.assign(paint, { at: null, keys: [], sel: null, point: null });
  const bar = $('#tpaint');

  bar.show();
  document.documentElement.dataset.painting = '';
  repostPane();
  paintDraw();
  for (const type of PAINT_EVENTS) window.addEventListener(type, paintSwallow, true);
  window.addEventListener('pointermove', paintHover, true);
}

const PAINT_EVENTS = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
];

function paintSwallow(event) {
  if (paintIn(event.target)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.type === 'click' && event.button === 0) paintPick(event);
}

function paintHover(event) {
  if (paintIn(event.target)) return;
  paint.point = event.target;
  if (paint.frame) return;

  paint.frame = requestAnimationFrame(() => {
    paint.frame = 0;
    const [found] = paintFind(paint.point);

    paintBox($('#tpHover'), found?.node);
  });
}

function paintBox(box, node) {
  const rect = node?.getBoundingClientRect();

  if (!rect || !rect.width) {
    box.hidden = true;
    return;
  }

  box.hidden = false;

  Object.assign(box.style, {
    left: `${Math.max(0, rect.left)}px`,
    top: `${Math.max(0, rect.top)}px`,
    width: `${Math.min(innerWidth, rect.right) - Math.max(0, rect.left)}px`,
    height: `${Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top)}px`,
  });
}

function paintPick(event) {
  const found = paintFind(event.target);

  if (!found.length) return;
  paint.keys = found;
  paint.sel = found.length > 1 ? 1 : 0;
  paint.at = { x: event.clientX, y: event.clientY };
  const key = found[paint.sel].key;

  maker.sel = key;
  maker.lch = degOf(tmGet(tmHalf(), key));
  maker.took = { key: '', at: 0 };
  paintDraw();
  paintMark();
}

/** The other places the colour picked paints, dashed: the grounds, or the words, of that colour on screen. */
function paintMark() {
  for (const node of paint.marked) node.classList.remove('tpsame');
  paint.marked = [];
  const pick = paint.keys[paint.sel];

  if (!pick) return;
  const want = pick.rgb;
  const prop = pick.kind === 'ground' ? 'backgroundColor' : 'color';
  let looked = 0;

  for (const node of document.querySelectorAll('body *:not(#tpaint, #tpaint *, script, style, svg *)')) {
    if (++looked > 4000 || paint.marked.length >= 400) break;
    const rect = node.getBoundingClientRect();

    if (!rect.width || rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) continue;

    if (pick.kind === 'ink' && ![...node.childNodes].some(child => child.nodeType === 3 && child.textContent.trim())) {
      continue;
    }

    const rgba = paintRgba(getComputedStyle(node)[prop]);

    if (rgba[3] < 0.85 || Math.hypot(...rgba.slice(0, 3).map((channel, index) => channel - want[index])) > 3) continue;
    node.classList.add('tpsame');
    paint.marked.push(node);
  }
}

function paintDraw() {
  const half = tmHalf();
  const name = maker.name.trim() || 'New theme';

  $('#tpSay').innerHTML = `<b>Painting ${esc(name)}</b>, its ${maker.half} half · click anything to change its colour`;
  $('#tpUndo').disabled = !maker.undo.length;
  const pop = $('#tpPop');
  const pick = paint.keys[paint.sel];

  if (!pick || !half) {
    pop.hidden = true;
    return;
  }

  const tabs =
    paint.keys.length > 1
      ? `<div class="tptabs" role="tablist">${paint.keys
          .map(
            (found, index) =>
              `<button type="button" role="tab" data-pk="${index}" aria-selected="${index === paint.sel}">${found.kind === 'ground' ? 'Its ground' : 'Its text'}</button>`,
          )
          .join('')}</div>`
      : '';

  const swatches =
    pick.kind === 'ground'
      ? `<span class="tpsub">Steps from the chat’s ground</span><div class="tpsw">${[0.02, 0.05, 0.08, 0.11, 0.15, 0.2]
          .map(amount => tint(half.bg, half.ink, amount))
          .map(
            hex =>
              `<button type="button" class="tmc" data-hex="${hex}" title="${hex}" aria-label="${hex}" style="background:${hex}"></button>`,
          )
          .join('')}</div>
        <span class="tpsub">Touched by the accent</span><div class="tpsw">${[0.06, 0.12, 0.18, 0.26]
          .map(amount => tint(tint(half.bg, half.ink, 0.05), half.accent, amount))
          .map(
            hex =>
              `<button type="button" class="tmc" data-hex="${hex}" title="${hex}" aria-label="${hex}" style="background:${hex}"></button>`,
          )
          .join('')}</div>`
      : '';

  pop.innerHTML = `${tabs}<div class="tphead"><b>${esc(TM_LABEL[pick.key])}</b><code>${pick.key}</code>${pick.near ? '<small>this part mixes it with another — the nearest</small>' : '<small>dashed: the other places it paints</small>'}</div>
    ${tmEditor(pick.key)}${swatches}<ul class="tmchecks" id="tpChecks"></ul>`;

  pop.hidden = false;
  paintLive(); // the checks in before it is measured
  const room = pop.getBoundingClientRect();
  const left = paint.at.x + 18 + room.width > innerWidth ? paint.at.x - 18 - room.width : paint.at.x + 18;

  pop.style.left = `${Math.max(8, left)}px`;
  pop.style.top = `${Math.max(56, Math.min(innerHeight - room.height - 12, paint.at.y - 40))}px`;
}

function paintLive() {
  const half = tmHalf();
  const pop = $('#tpPop');
  const pick = paint.keys[paint.sel];

  $('#tpUndo').disabled = !maker.undo.length;
  if (!half || !pick || pop.hidden) return;
  const editor = pop.querySelector('.tmed');
  const hex = tmGet(half, pick.key);
  const lch = maker.lch || degOf(hex);

  editor.querySelector('.tmpick').value = hex;
  if (editor.querySelector('.tmhex') !== document.activeElement) editor.querySelector('.tmhex').value = hex;

  for (const slider of editor.querySelectorAll('input[type=range]')) {
    const axis = +slider.dataset.axis;

    if (slider !== document.activeElement) slider.value = lch[axis];
    slider.nextElementSibling.textContent = axis === 2 ? `${Math.round(lch[2])}°` : lch[axis].toFixed(axis ? 3 : 2);
  }

  tmTrack(editor, lch);
  editor.querySelector('.tmedchip').innerHTML = tmChip(half, pick.key, tmInks(half));
  const back = editor.querySelector('.tmback');

  if (back) back.disabled = tmGet(maker.from[maker.half], pick.key) === hex;
  for (const swatch of pop.querySelectorAll('.tpsw .tmc')) swatch.classList.toggle('open', swatch.dataset.hex === hex);
  const inks = tmInks(half);

  const checks =
    pick.kind === 'ground'
      ? [
          ['Text', half.ink],
          ['Quiet text', inks.muted],
          ['Asking red', inks.needs],
        ]
      : [
          ['the chat', half.bg],
          ['the cards', half.panel],
          ['the frame', half.crust],
        ];

  const shown =
    {
      muted: inks.muted,
      accent: inks.accent,
      needs: inks.needs,
      idle: inks.idle,
      watch: inks.watch,
      working: inks['working-ink'],
    }[pick.key] || hex;

  $('#tpChecks').innerHTML = checks
    .map(([label, other]) => {
      const ratio = pick.kind === 'ground' ? ratioOf(other, hex) : ratioOf(shown, other);

      return `<li><i style="background:${pick.kind === 'ground' ? other : shown};box-shadow:0 0 0 3px ${pick.kind === 'ground' ? hex : other}"></i><span>${pick.kind === 'ground' ? `${label} on it` : `On ${label}`}</span><b class="${ratio < 4.5 ? 'low' : ''}">${ratioSay(ratio)}</b></li>`;
    })
    .join('');
}

$('#tpaint').addEventListener('click', event => {
  const target = event.target;

  if (target.closest('#tpDone')) return $('#tpaint').close();
  if (target.closest('#tpUndo')) return tmUndo();
  const tab = target.closest('[data-pk]');

  if (tab) {
    paint.sel = +tab.dataset.pk;
    maker.sel = paint.keys[paint.sel].key;
    maker.lch = degOf(tmGet(tmHalf(), maker.sel));
    paintDraw();
    return paintMark();
  }

  const swatch = target.closest('[data-hex]');

  if (swatch) {
    maker.took = { key: '', at: 0 };
    return tmSet(paint.keys[paint.sel].key, swatch.dataset.hex);
  }

  if (target.closest('.tmback')) {
    const key = paint.keys[paint.sel].key;

    maker.took = { key: '', at: 0 };
    tmSet(key, tmGet(maker.from[maker.half], key));
  }
});

$('#tpaint').addEventListener('input', event => {
  const editor = event.target.closest('.tmed');

  if (!editor) return;
  const key = editor.dataset.ed;
  const target = event.target;

  if (target.type === 'range') {
    const lch = [...(maker.lch || degOf(tmGet(tmHalf(), key)))];

    lch[+target.dataset.axis] = +target.value;
    return tmSet(key, fromDeg(...lch), { lch });
  }

  const hex = target.type === 'color' ? target.value : colourIn(target.value);

  if (hex && (target.type === 'color' || /^#?[0-9a-f]{6}$/i.test(target.value.trim()))) tmSet(key, hex);
});

/** Esc while painting: the colour open put away first, then the painting. */
function paintEscape() {
  if ($('#tpPop').hidden) return false;
  paint.keys = [];
  paint.sel = null;
  for (const node of paint.marked) node.classList.remove('tpsame');
  paint.marked = [];
  paintDraw();
  return true;
}

$('#tpaint').addEventListener('close', () => {
  for (const type of PAINT_EVENTS) window.removeEventListener(type, paintSwallow, true);
  window.removeEventListener('pointermove', paintHover, true);
  cancelAnimationFrame(paint.frame);
  paint.frame = 0;
  for (const node of paint.marked) node.classList.remove('tpsame');
  paint.marked = [];
  $('#tpHover').hidden = true;
  $('#tpPop').hidden = true;
  delete document.documentElement.dataset.painting;
  maker.painting = false;
  maker.tab = maker.tab === 'colours' ? 'theme' : maker.tab; // what was painted is in From a theme's rows
  $('#tmaker').showModal();
  repostPane();
  makerDraw();
});
