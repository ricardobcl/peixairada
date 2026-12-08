// ---- the theme maker (2026-11-28) -----------------------------------------------------------------------------------
// A theme of your own, made in the board: one dialog, three ways in — From colours (a ground and two accents, every
// other colour worked out, both halves at once), From a theme (one of the board's, or yours, copied and changed colour
// by colour in OKLCH) and Import (a terminal's theme pasted or opened) — and a fourth, Paint on the board (a surface
// clicked, its colour changed there). The board behind wears the draft as it changes (draftWorn, in the half shown);
// Save writes it into `themes.custom` (server/setup.mjs's cleanTheme), so the app and every browser have it, and
// wears it. The small inks are the board's to fit (themeInks): the maker says where one moves, and never refuses it.

/** @type {[string, [string, string][]][]} each group's title, and its rows: a key and its label */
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

/** @type {[string, string, (index: number) => string][]} each list, its title, and a colour's name by its index */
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

// what a half of the board's has that the setup does not keep (2026-12-03): the colours set by hand, the projects' kept as
// set, the title bar painted
const TM_WHOLE = ['tok', 'codeInk', 'you', 'asSet', 'titlebar'];

/** A half as the maker holds it: every colour of it, copied — the board's own's from OWN_FULL, a terminal's sixteen
 *  from the board's when it has none (Softened). `whole`, with TM_WHOLE too: an edit of one of the board's, which is
 *  worn over it, keeps them; a theme of yours cannot (server/setup.mjs's cleanHalf), so its draft wears none. */
function fullOf(skin, whole = false) {
  const base = SKINS[skin] || shippedHalf(skin);

  if (!base) return null;

  return {
    ...Object.fromEntries(TM_KEYS.map(key => [key, base[key]])),
    hl: [...base.hl],
    proj: [...base.proj],
    ansi: [...(base.ansi || (base.dark ? SKINS.black.ansi : SKINS.flashbang.ansi))],
    ...(whole && Object.fromEntries(TM_WHOLE.filter(key => key in base).map(key => [key, structuredClone(base[key])]))),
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

/** JSONC's comments taken out wherever they are, a string's `//` (a URL) kept (2026-12-03: only a line's whole). */
const jsoncBare = text =>
  text.replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (whole, string) => string ?? '');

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

  const bare = jsoncBare(src).trim(); // VS Code's comments, `//` or `/* */`
  const json = bare.startsWith('{') || (bare.startsWith('[') && !/^\[[\w.\s"'-]+\]\s*$/.test(bare.split('\n')[0])); // not a TOML section

  if (json) {
    let root;

    try {
      root = JSON.parse(bare.replace(/,(\s*[}\]])/g, '$1')); // and its trailing commas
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
        Number(new RegExp(`<key>${channel} Component</key>\\s*<(real|integer)>([^<]+)</\\1>`, 'i').exec(body)?.[2]); // 0, 1: <integer>

      const rgb = ['Red', 'Green', 'Blue'].map(part);

      if (rgb.every(Number.isFinite)) put(slotOf(key), hexOf(rgb.map(channel => channel * 255)));
    }
  } else {
    // a line a setting: `key = value`, `key: value`, `key value`; a TOML section names the keys under it
    const flatArrays = src.replace(/\[([^\]]*)\]/g, (whole, inside) =>
      inside.includes('\n') ? `[${inside.replace(/\s+/g, ' ')}]` : whole,
    );

    let section = '';
    const macros = {}; // base16-xresources' `#define base00 #181818`, its keys naming them (2026-12-02)

    for (const raw of flatArrays.split('\n')) {
      const line = raw.trim();

      if (!line) continue;
      const define = /^#define\s+(\S+)\s+(.+)$/.exec(line);

      if (define) {
        macros[define[1]] = define[2].trim();
        continue;
      }

      if (/^(#|!|\/\/|;)/.test(line) && !/^#[0-9a-f]{6}\b/i.test(line)) {
        const words = line.replace(/^(#|!|\/\/|;)+/, '').trim();
        const said = /^name\s*:\s*(.+)$/i.exec(words); // kitty's `## name: Tokyo Night` (2026-12-03)

        if (said) name = said[1];
        else if (!name && words && words.length <= 32 && words.split(/\s+/).length <= 4 && !/[=:]/.test(words)) {
          name = words;
        }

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
      const said = pair[2].replace(/\s+#.*$/, '').trim();
      const value = macros[said] ?? said;

      // a colour there only if marked as one: a name of six hex letters (Facade) is a name (2026-12-03)
      if (/^(name|scheme|theme)$/i.test(key) && !/^["']?(#|0x|rgb:)/i.test(value)) {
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
    name: name.trim().slice(0, THEME_NAME_MAX),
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
    // the black: a light half's ink, a dark half's own grey — its ink there is near white, and black and white were one
    // (2026-12-02)
    ansi: half.ansi.map((hex, index) =>
      index === 0 && dark
        ? other.ink
        : index === 0 || index === 7 || index === 15
          ? other.ansi[index]
          : fit(hex, [rgbOf(other.code)]),
    ),
  };
}

// ---- the maker's state ----
// A half's own import (2026-11-29): the file as pasted, as read, and the half made of it
const tmImpNone = () => ({ text: '', read: null, made: null });

const maker = {
  id: null, // the theme of yours being changed, null for a new one
  built: null, // a theme of the board's being changed (2026-11-28): saved as your edit of it, only what differs
  name: '',
  tab: 'colours',
  half: 'dark', // the half shown, and changed
  seed: { ...TM_PRESETS[0], contrast: 'balanced' },
  seeded: false, // made from the seed: Save keeps it, to open on again
  base: 'own', // From a theme's start
  halves: { dark: null, light: null }, // each a full half: one left to the board's own is its colours, copied
  from: { dark: null, light: null }, // what each colour started as, for *back to* and the count of changes
  fromName: '',
  sel: null, // the colour open in the editor: a key, or `hl:3`
  lch: null, // the editor's lightness, chroma and hue, held while the sliders move
  undo: [],
  took: { key: '', at: 0 },
  imp: { dark: tmImpNone(), light: tmImpNone(), said: '' }, // each half its own file; one without, the other mirrored
  painting: false,
  saved: false,
  kept: null, // a theme closed unsaved, given back by the next New theme
};

const tmHalf = () => maker.halves[maker.half];
/** A half's small inks as the board fits them — in its own appearance: a half holds no `dark` of its own. */
const tmInks = half => themeInks({ ...half, dark: maker.half === 'dark' });
const tmDraftKey = half => `draft-${half}`;

// where the colours started too (2026-12-02): a start changed and undone left Back to, the count and Revert at the new one;
// and the half shown (2026-12-03): a change undone from the other half was undone out of sight
function tmSnapshot() {
  const { halves, half, seed, seeded, base, from, fromName, imp } = maker;

  return JSON.stringify({ halves, half, seed, seeded, base, from, fromName, imp });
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
  if (maker.sel && !(tmHalf() && tmGet(tmHalf(), maker.sel))) maker.sel = null; // a hue undone, its editor closed
  maker.lch = maker.sel ? degOf(tmGet(tmHalf(), maker.sel)) : null;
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

/** A draft half's CSS (2026-12-03): one of the board's being changed is worn over it as its saved edit will be
 *  (overCss); a theme of yours is a theme of its own. `dark`: a light half's frame, the draft's dark half. */
const tmDraftCss = (half, theme, dark) =>
  maker.built
    ? overCss(maker.built, half, tmDraftKey(half), theme, dark)
    : skinCss(tmDraftKey(half), theme, half === 'light' ? dark : undefined);

/** One of the board's being changed: the half it is worn over, its projects' colours as set unless its hues moved. */
const tmOver = half => {
  const over = FAMILY_HALVES[maker.built][half];
  const moved = maker.halves[half].proj.join() !== maker.from[half]?.proj.join();

  return { over, asSet: !moved && !!shippedHalf(over)?.asSet };
};

/** The draft worn: its halves as themes (draft-dark, draft-light), the half shown on the board. */
function makerWear() {
  if (makerWear.frame) return;

  makerWear.frame = requestAnimationFrame(() => {
    makerWear.frame = 0;
    if (!maker.on) return;
    const { dark, light } = maker.halves;
    const name = maker.name.trim() || 'New theme';

    for (const half of ['dark', 'light']) delete SKINS[tmDraftKey(half)];
    if (dark) SKINS['draft-dark'] = { ...dark, name: `${name} dark`, dark: true, ...(maker.built && tmOver('dark')) };

    if (light) {
      SKINS['draft-light'] = { ...light, name: `${name} light`, dark: false, ...(maker.built && tmOver('light')) };
    }

    $('#draftSkin').textContent = [
      dark && tmDraftCss('dark', SKINS['draft-dark'], null),
      light && tmDraftCss('light', SKINS['draft-light'], SKINS['draft-dark'] || null),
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
    imp: { dark: tmImpNone(), light: tmImpNone(), said: '' },
  });

  if (mine) {
    Object.assign(maker, {
      id: edit,
      name: mine.name,
      tab: 'theme',
      base: MADE + edit,
      // a half saved as the board's own opens as its colours, and is saved so again if left as they are (makerSave)
      halves: { dark: copyHalf(mine.dark) || fullOf('own-dark'), light: copyHalf(mine.light) || fullOf('own-light') },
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
      halves: { dark: fullOf(fam.dark, true), light: fullOf(fam.light, true) },
      from: { dark: fullOf(shipped.dark, true), light: fullOf(shipped.light, true) },
      fromName: `${fam.name} as the board has it`,
    });
  } else if (from && FAMILIES[from]) {
    Object.assign(maker, { name: `My ${FAMILIES[from].name}`, tab: 'theme', seeded: false });
    tmBase(from, false);
  } else if (maker.kept) {
    Object.assign(maker, JSON.parse(maker.kept));
    maker.kept = null;

    for (const half of ['dark', 'light']) {
      maker.halves[half] ||= fullOf(`own-${half}`);
      maker.from[half] ||= copyHalf(maker.halves[half]);
    }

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
  maker.seeded = false;
  tmFrom(family, `${fam.name}’s`);
}

/** Where each colour starts, for its *Back to* and the count of changes: `said` names it there. One of the board's starts
 *  where it ships, whatever a tab made of it (2026-11-29): its save is what differs from that. */
function tmFrom(family, said) {
  if (maker.built) return;
  maker.from = { dark: copyHalf(maker.halves.dark), light: copyHalf(maker.halves.light) };
  maker.fromName = said;
  maker.base = family;
}

/** From colours: both halves made again from the seed. */
function tmSeed(take = true) {
  if (take) tmTake();
  const made = seedHalves(maker.seed);

  maker.halves = { dark: made.dark, light: made.light };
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

/** Import, for the half shown (2026-11-29): its own file — pasted or opened —, what was read of it, and what the other
 *  half is: its own file's, or this one mirrored till it has one (one of the board's: as the board has it). */
function tmImportHtml() {
  const half = maker.half;
  const other = half === 'dark' ? 'light' : 'dark';
  const own = maker.imp[half];
  const theirs = maker.imp[other];
  const read = own.read;
  const pills = { taken: 'From the file', made: 'Made', fitted: 'Fitted to 4.5:1' };

  const table = own.made
    ? `<p class="tmread">Read as <b>${esc(read.format)}</b>: ${read.found} colour${read.found === 1 ? '' : 's'}${read.name ? ` · <i>${esc(read.name)}</i>` : ''}. The ${half} half:</p>
      <div class="tmmap">${own.made.rows
        .map(
          row =>
            `<div class="tmm"><i style="background:${row.out}"></i><span>${esc(TM_LABEL[row.key])}</span><small>${esc(row.from)}${row.how === 'fitted' ? `, ${row.hex} → ${row.out}` : ''}</small><em class="${row.how}">${pills[row.how]}</em></div>`,
        )
        .join('')}</div>`
    : read?.error
      ? `<p class="tmread serr">${esc(read.error)} — ${TM_FORMATS} reads.</p>`
      : '';

  const said = maker.imp.said ? `<p class="tmread serr">${esc(maker.imp.said)}</p>` : '';
  const Other = other[0].toUpperCase() + other.slice(1);

  const stays = maker.built ? `stays as ${esc(FAMILIES[maker.built].name)} has it` : 'is this one mirrored';

  const otherSay = theirs.made
    ? `The ${other} half is its own file’s${theirs.read.name ? `, <i>${esc(theirs.read.name)}</i>` : ''}.`
    : own.made
      ? `The ${other} half ${stays} till it has a file of its own — <i>${Other} half</i> above.`
      : '';

  return `<p class="tmhint">The ${half} half from a terminal’s theme pasted — ${TM_FORMATS} — or <button type="button" class="slink" id="tmFile">opened from a file…</button></p>
    <textarea id="tmPaste" rows="6" spellcheck="false" aria-label="The ${half} half’s theme" placeholder="background = 101820&#10;foreground = c9d1d9&#10;cursor-color = f2a65a&#10;palette = 0=#1b2733&#10;palette = 1=#e5676b&#10;…">${esc(own.text)}</textarea>
    ${said}${table}${otherSay ? `<p class="tmhint tmother">${otherSay}</p>` : ''}`;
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
  const imported = maker.imp[maker.half].read?.name || maker.imp.dark.read?.name || maker.imp.light.read?.name;

  $('#tmName').placeholder = maker.tab === 'import' && imported ? imported : 'Its name';
  $('#tmTitle').textContent = maker.id || maker.built ? `Change ${maker.name}` : 'New theme';
  $('#tmName').readOnly = !!maker.built; // one of the board's keeps its name; what a tab makes is your edit of it (tmFrom)

  const body =
    maker.tab === 'colours'
      ? tmColoursHtml()
      : maker.tab === 'import'
        ? tmImportHtml()
        : half
          ? tmThemeHtml(half, tmInks(half))
          : '';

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
    maker.imp.said = '';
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
    maker.name = target.value.slice(0, THEME_NAME_MAX);
    maker.named = !!maker.name.trim(); // typed: no start renames it after
    $('#tmTitle').textContent = maker.id || maker.built ? `Change ${maker.name}` : 'New theme';
    return;
  }

  if (target.dataset.seed) {
    const hex = target.type === 'color' ? target.value : colourIn(target.value);
    // typed, only a whole #rrggbb, as the colour editor's box (2026-12-02): #1a2 on the way made both halves of #11aa22
    const whole = target.type === 'color' || /^#?[0-9a-f]{6}$/i.test(target.value.trim());

    if (!hex || !whole || maker.seed[target.dataset.seed] === hex) return;
    tmTake(`seed:${target.dataset.seed}`);
    maker.seed[target.dataset.seed] = hex;
    const made = seedHalves(maker.seed);

    maker.halves = { dark: made.dark, light: made.light };
    maker.moved = made.moved;
    maker.seeded = true;
    tmFrom('draft', 'the colours’');
    if (target.dataset.seed === 'ground') maker.half = isDarkGround(hex) ? 'dark' : 'light';

    for (const twin of /** @type {NodeListOf<HTMLInputElement>} */ (
      document.querySelectorAll(`#tmaker [data-seed="${target.dataset.seed}"]`)
    )) {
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

  if (target.id === 'tmPaste') {
    maker.imp[maker.half].text = target.value;
    clearTimeout(tmImport.timer);
    tmImport.timer = setTimeout(tmImport, 250);
  }
});

// the paste box left ends its import's step too (2026-12-02): every import after the first was one with it
const tmStepEnd = event => {
  if (event.target.closest('.tmed, .tmseed, #tmPaste')) maker.took = { key: '', at: 0 };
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

  if (target.id === 'tmFileIn' && target.files?.[0]) {
    const file = target.files[0];

    if (file.size > 512 * 1024) return note($('#tmFile'), 'Too large for a theme', true);

    file.text().then(text => {
      maker.imp[maker.half].text = text;
      if (!maker.named) maker.name = file.name.replace(/\.[^.]+$/, '').slice(0, THEME_NAME_MAX);
      maker.took = { key: '', at: 0 }; // a file a step of its own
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

/** Import (2026-11-29): the half shown read from its own file — one whose ground is the other half's goes there, unless
 *  that half has its own already —; each half its file's, one without mirrored from the other's — over one of the board's,
 *  that half as the board has it, your edit included. */
function tmImport() {
  const imp = maker.imp;
  const half = maker.half;
  const read = readTheme(imp[half].text);

  imp.said = '';
  imp[half].read = read;
  imp[half].made = null;

  if (read.format) {
    const made = importHalf(read);
    const ground = made.dark ? 'dark' : 'light';

    if (ground === half) imp[half].made = made;
    else if (imp[ground].made) {
      imp.said = `That one is ${ground}, and the ${ground} half has its own file — this box is the ${half} half’s`;
    } else {
      // a dark file under the light half is the dark half's: it goes there, the box with it
      imp[ground] = { text: imp[half].text, read, made };
      imp[half] = tmImpNone();
      maker.half = ground;
    }
  }

  const [dark, light] = [imp.dark.made, imp.light.made];

  if (dark || light) {
    tmTake('import');

    const kept = (other, isDark) =>
      maker.built ? fullOf(FAMILIES[maker.built][isDark ? 'dark' : 'light'], true) : mirrorHalf(other.half, !isDark);

    maker.halves = { dark: dark ? dark.half : kept(light, true), light: light ? light.half : kept(dark, false) };

    maker.seeded = false;
    const name = (dark && imp.dark.read.name) || (light && imp.light.read.name) || '';

    tmFrom('draft', name ? `${name}’s` : 'the file’s');
    if (name && !maker.named) maker.name = name;
  }

  const paste = $('#tmPaste');
  const caret = paste && document.activeElement === paste ? [paste.selectionStart, paste.selectionEnd] : null;

  makerDraw();

  if (caret && $('#tmPaste')) {
    $('#tmPaste').focus();
    $('#tmPaste').setSelectionRange(...caret);
  }

  makerWear();
}

/** Why a save is refused (2026-12-03): a half whose ground is the other appearance's — a dark half's light — has its small
 *  text fitted the wrong way, away from the ground, and none of it can hold 4.5:1 there. Null when every half is right. */
function tmGroundWrong() {
  const half = ['dark', 'light'].find(
    which => maker.halves[which] && isDarkGround(maker.halves[which].bg) !== (which === 'dark'),
  );

  if (!half) return null;
  const [is, other] = half === 'dark' ? ['light', 'Darken'] : ['dark', 'Lighten'];

  return `The ${half} half’s chat ground is ${is}: its small text cannot hold 4.5:1 there — ${other} it`;
}

/** One of the board's saved as your edit of it (2026-11-28): only the colours that differ from what it ships with — a
 *  list whole —, nothing changed the edit dropped; worn. */
async function makerSaveBuilt() {
  const button = $('#tmSave');
  const edit = {};

  if (tmGroundWrong()) return note(button, tmGroundWrong(), true);

  for (const half of ['dark', 'light']) {
    const [now, was] = [maker.halves[half], maker.from[half]];

    if (!now || !was) continue;
    const changed = Object.fromEntries(TM_KEYS.filter(key => now[key] !== was[key]).map(key => [key, now[key]]));

    for (const list of ['hl', 'proj', 'ansi']) {
      if (now[list].join() !== was[list].join()) changed[list] = [...now[list]];
    }

    if (Object.keys(changed).length) edit[half] = changed;
  }

  button.disabled = true;
  const ok = await putThemes({ edits: { [maker.built]: Object.keys(edit).length ? edit : null } }, button);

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

  if (tmGroundWrong()) return note(button, tmGroundWrong(), true);
  const name = maker.name.trim() || $('#tmName').placeholder.replace(/^Its name$/, '') || 'My theme';

  const themes = { ...(state.config.themes?.custom || {}) };
  let id = maker.id;

  if (!id) {
    const slug = slugOf(name);

    id = slug;
    for (let count = 2; themes[id]; count++) id = `${slug}-${count}`;
  }

  if (!maker.id && Object.keys(themes).length >= THEMES_MAX) {
    return note(button, `${THEMES_MAX} themes is the most — delete one first`, true);
  }

  // a half that is the board's own colours as they stand is saved as the board's own, so it follows the board (2026-11-29)
  const asOwn = half => JSON.stringify(maker.halves[half]) === JSON.stringify(fullOf(`own-${half}`));
  const [darkOwn, lightOwn] = [asOwn('dark'), asOwn('light')];

  themes[id] = {
    name,
    dark: darkOwn && !lightOwn ? null : maker.halves.dark,
    light: lightOwn && !darkOwn ? null : maker.halves.light,
    ...(maker.seeded && { seed: maker.seed }),
  };

  button.disabled = true;
  const ok = await putThemes({ custom: { [id]: themes[id] } }, button);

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

let paintCanvas = null; // made at its first use (2026-12-03): every page made one at load, for a mode seldom used

/** A computed colour as [r, g, b, alpha] — color-mix, oklch and the rest, as the canvas paints them. */
function paintRgba(colour) {
  paintCanvas ||= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
    willReadFrequently: true,
  });

  paintCanvas.clearRect(0, 0, 1, 1);
  paintCanvas.fillStyle = '#000';
  paintCanvas.fillStyle = colour;
  paintCanvas.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = paintCanvas.getImageData(0, 0, 1, 1).data;

  return [red, green, blue, alpha / 255];
}

const paintIn = node => !!node?.closest?.('#tpaint');

/** What paints a point: the first ground up from it that is not see-through, and its text when it has words. Cheap —
 *  the pointer's edge reads it every frame. */
function paintParts(target) {
  let ground = null;

  for (let node = target; node && node.nodeType === 1; node = node.parentElement) {
    const rgba = paintRgba(getComputedStyle(node).backgroundColor);

    if (rgba[3] >= 0.85) {
      ground = { node, prop: 'backgroundColor', rgb: rgba.slice(0, 3) };
      break;
    }
  }

  ground ||= { node: document.documentElement, prop: 'backgroundColor', rgb: rgbOf(tmHalf()?.crust || '#000000') };
  const words = [...(target.childNodes || [])].some(child => child.nodeType === 3 && child.textContent.trim());

  return {
    ground,
    text: words ? { node: target, prop: 'color', rgb: paintRgba(getComputedStyle(target).color).slice(0, 3) } : null,
  };
}

const paintGap = (one, two) => Math.hypot(...one.map((channel, index) => channel - two[index]));

/** A colour moved for a probe: its lightness a step towards the middle, a chroma of its own, its hue turned — far
 *  enough to read back, near enough in contrast that an ink fitted against it barely moves. */
const paintShift = hex => {
  const [lightness, chroma, hue] = oklchOf(rgbOf(hex));

  return hexOf(fromOklch(lightness + (lightness > 0.5 ? -0.1 : 0.1), 0.1, chroma < 0.03 ? 5.2 : hue + Math.PI * 0.75));
};

// moved one by one; the rest a group at a time, taken apart only when the group moved something
const PAINT_ALONE = [...TM_GROUNDS, 'ink', 'muted', 'accent'];

const paintGroups = theme => [
  ['working', 'idle', 'needs', 'watch', 'spend'],
  ...['hl', 'proj', 'ansi'].map(list => (theme[list] || []).map((hex, index) => `${list}:${index}`)),
];

/** Which of the half's colours each part is made of, and how much (2026-11-29): each colour moved in turn on the board,
 *  transitions held, all within the click, and the parts read again — a share is how far a part moved against how far
 *  its colour did, a mix's part its weight in it. */
function paintSources(parts) {
  const skin = tmDraftKey(maker.half);
  const theme = SKINS[skin];

  if (!theme) return parts.map(() => []);
  const dark = maker.half === 'light' ? SKINS[tmDraftKey('dark')] || null : undefined;

  const hold = Object.assign(document.createElement('style'), {
    textContent: '*, *::before, *::after { transition: none !important; }',
  });

  const probe = document.createElement('style');
  const read = () => parts.map(({ node, prop }) => paintRgba(getComputedStyle(node)[prop]).slice(0, 3));

  document.head.append(hold, probe);
  const base = read();
  const shares = parts.map(() => new Map());

  const move = keys => {
    const moved = { ...theme, hl: [...(theme.hl || [])], proj: [...(theme.proj || [])], ansi: [...(theme.ansi || [])] };
    let far = 0;

    for (const key of keys) {
      const was = tmGet(theme, key);
      const now = paintShift(was);

      tmPut(moved, key, now);
      far = Math.max(far, paintGap(rgbOf(was), rgbOf(now)));
    }

    probe.textContent = tmDraftCss(maker.half, moved, dark);
    return read().map((rgb, index) => (far ? paintGap(rgb, base[index]) / far : 0));
  };

  const note = key => move([key]).forEach((share, index) => share > 0.05 && shares[index].set(key, share));

  try {
    PAINT_ALONE.forEach(note);

    for (const group of paintGroups(theme)) {
      if (group.length && move(group).some(share => share > 0.02)) group.forEach(note);
    }
  } finally {
    probe.remove();
    void document.documentElement.offsetWidth; // back as it was while transitions are still held: nothing eases back
    hold.remove();
  }

  return shares.map(map => [...map].sort((one, two) => two[1] - one[1]));
}

/** Every colour of the half as the board shows it, the inks fitted: the last resort's candidates. */
const paintEvery = half => {
  const inks = tmInks(half);

  return [
    ...TM_GROUNDS.map(key => [key, half[key]]),
    ['ink', half.ink],
    ['muted', inks.muted],
    ['accent', inks.accent],
    ['working', inks['working-ink']],
    ['idle', inks.idle],
    ['needs', inks.needs],
    ['watch', inks.watch],
    ['spend', half.spend],
    ...(half.hl || []).map((hex, index) => [`hl:${index}`, inks[HL_FITS[index]] || hex]),
    ...(half.proj || []).map((hex, index) => [`proj:${index}`, hex]),
    ...(half.ansi || []).map((hex, index) => [`ansi:${index}`, hex]),
  ];
};

/** What a click names (2026-11-29; the nearest colour alone before, so a card — the panel and the frame mixed — read as
 *  the chat's ground): its ground's colours and its text's, each by what it is made of, the largest share first, up to
 *  three. A part no colour of the theme moves is the script's own — a project's hue, the terminal's sixteen —: the
 *  nearest of every colour, then. */
function paintFind(target) {
  const half = tmHalf();

  if (!half) return [];
  const { ground, text } = paintParts(target);
  const parts = text ? [ground, text] : [ground];
  const sources = paintSources(parts);
  const found = [];

  parts.forEach((part, index) => {
    const kind = part === ground ? 'ground' : 'ink';
    let list = sources[index].filter(([, share], at) => at === 0 || share >= 0.15).slice(0, 3);
    let near = false;

    if (!list.length) {
      const [key, off] = paintEvery(half)
        .map(([name, hex]) => [name, paintGap(rgbOf(hex), part.rgb)])
        .sort((one, two) => one[1] - two[1])[0];

      if (kind === 'ink' && off >= 60) return;
      list = [[key, 1]];
      near = off > 4;
    }

    for (const [key, share] of list) {
      found.push({ key, kind, share: Math.min(1, share), near, node: part.node, rgb: part.rgb });
    }
  });

  return found;
}

function paintStart() {
  if (!tmHalf()) return;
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
    paintBox($('#tpHover'), tmHalf() && paintParts(paint.point).ground.node);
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

  paint.sel = Math.max(
    0,
    found.findIndex(pick => pick.kind === 'ink'),
  ); // the words when it has them, as before

  paint.at = { x: event.clientX, y: event.clientY };
  const key = found[paint.sel].key;

  maker.sel = key;
  maker.lch = degOf(tmGet(tmHalf(), key));
  maker.took = { key: '', at: 0 };
  paintDraw();
  paintMark();
}

/** The other places the colour picked paints, dashed: the grounds, or the words, of that colour on screen. Every node
 *  read first, then the marks moved (2026-12-03): a mark added between two reads made the next one a style pass. */
function paintMark() {
  const pick = paint.keys[paint.sel];
  const hits = [];

  if (pick) {
    const want = pick.rgb;
    const prop = pick.kind === 'ground' ? 'backgroundColor' : 'color';
    let looked = 0;

    for (const node of document.querySelectorAll('body *:not(#tpaint, #tpaint *, script, style, svg *)')) {
      if (++looked > 4000 || hits.length >= 400) break;
      const rect = node.getBoundingClientRect();

      if (!rect.width || rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) {
        continue;
      }

      if (
        pick.kind === 'ink' &&
        ![...node.childNodes].some(child => child.nodeType === 3 && child.textContent.trim())
      ) {
        continue;
      }

      const rgba = paintRgba(getComputedStyle(node)[prop]);

      if (rgba[3] < 0.85 || Math.hypot(...rgba.slice(0, 3).map((channel, index) => channel - want[index])) > 3) {
        continue;
      }

      hits.push(node);
    }
  }

  for (const node of paint.marked) node.classList.remove('tpsame');
  for (const node of hits) node.classList.add('tpsame');
  paint.marked = hits;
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
              `<button type="button" role="tab" data-pk="${index}" aria-selected="${index === paint.sel}">${found.kind === 'ground' ? 'Ground' : 'Text'} · ${found.key}${found.share < 0.95 ? ` ${Math.round(found.share * 100)}%` : ''}</button>`,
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

  pop.innerHTML = `${tabs}<div class="tphead"><b>${esc(tmLabel(pick.key))}</b><code>${pick.key}</code><small>${
    pick.near
      ? 'the board makes this part from it — the nearest'
      : pick.share < 0.95
        ? `${Math.round(pick.share * 100)}% of this part, mixed with ${
            paint.keys
              .filter(other => other.kind === pick.kind && other !== pick)
              .map(other => other.key)
              .join(', ') || 'the others'
          }`
        : 'dashed: the other places it paints'
  }</small></div>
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
