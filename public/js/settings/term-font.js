// ---- the drawers' font (2026-11-28): Settings › Terminal › Font ----------------------------------------------------
// The drawer's stack is the Mac's — SF Mono, Menlo — and anywhere else the browser's monospace (Consolas on Windows), none
// of which has the Powerline glyphs a prompt draws its segments with (U+E0A0–E0D7, the private-use area): boxes. A
// font picked here goes first and the stack stays behind it, for what it lacks. The list is what this computer has of
// the monospace fonts people use — a page cannot list them, so each is looked for (fontsHere) — and, where the browser
// lets a page ask (Chrome's queryLocalFonts, a prompt the first time), every family it has; else a name typed. Under the
// row a few lines of a terminal — a prompt, a diff, the cursor — in the font and the theme's terminal colours show it as
// a drawer would (2026-11-29: a Powerline prompt before); its line names no glyphs (2026-11-29). Every drawer and tile
// takes a change at once, refitted.
const TERM_STACK = 'ui-monospace, SFMono-Regular, Menlo, monospace';

// The usual suspects: the Nerd Fonts' and the Powerline-patched first (they carry the glyphs), then the plain ones.
const TERM_FONTS = [
  'CaskaydiaCove Nerd Font Mono',
  'CaskaydiaCove Nerd Font',
  'CaskaydiaMono Nerd Font Mono',
  'CaskaydiaMono Nerd Font',
  'Cascadia Code PL',
  'Cascadia Mono PL',
  'MesloLGS NF',
  'MesloLGS Nerd Font Mono',
  'MesloLGM Nerd Font Mono',
  'JetBrainsMono Nerd Font Mono',
  'JetBrainsMono Nerd Font',
  'FiraCode Nerd Font Mono',
  'FiraCode Nerd Font',
  'Hack Nerd Font Mono',
  'Hack Nerd Font',
  'SauceCodePro Nerd Font Mono',
  'Iosevka Nerd Font Mono',
  'UbuntuMono Nerd Font Mono',
  'DejaVuSansM Nerd Font Mono',
  'GeistMono Nerd Font Mono',
  'Monaco Nerd Font Mono',
  'Monaco Nerd Font',
  'Meslo LG S for Powerline',
  'Source Code Pro for Powerline',
  'DejaVu Sans Mono for Powerline',
  'Fira Mono for Powerline',
  'Cascadia Code',
  'Cascadia Mono',
  'JetBrains Mono',
  'Fira Code',
  'Fira Mono',
  'Source Code Pro',
  'IBM Plex Mono',
  'Iosevka',
  'Hack',
  'Monaspace Neon',
  'Geist Mono',
  'Roboto Mono',
  'Ubuntu Mono',
  'Adwaita Mono',
  'DejaVu Sans Mono',
  'Liberation Mono',
  'Noto Sans Mono',
  'SF Mono',
  'Menlo',
  'Monaco',
  'Consolas',
  'Lucida Console',
  'Courier New',
];

const tf = { found: null, all: null };

// xterm's own colours, which the drawer wears under a theme with no sixteen of its own (the board's own)
const XT_OWN = {
  red: '#cd3131',
  green: '#0dbc79',
  yellow: '#e5e510',
  blue: '#2472c8',
  cyan: '#11a8cd',
  brightBlack: '#666666',
};

/** A family's name as it may stand in a stack: letters, digits, spaces and the few marks names carry, nothing that
 *  would end its quotes. */
const fontName = name =>
  String(name || '')
    .replace(/[^\p{L}\p{N} ._()+&'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);

function termFontFamily() {
  const name = fontName(prefs.termFont);

  return name ? `"${name}", ${TERM_STACK}` : TERM_STACK;
}

/** Which of these families this computer has: text in one lays out unlike the same text in each generic family it
 *  would otherwise fall back to — two, so a font the browser's monospace already is still counts. By layout, not a
 *  canvas: WebKit's canvas resolves the system's fonts alone, its layout every installed one, and the drawer is laid
 *  out (2026-12-03). Every probe is written before any is read: one layout for the whole list. */
function fontsHere(names) {
  const bases = ['monospace', 'serif', 'sans-serif'];
  const box = document.createElement('div');

  const probe = family => {
    const span = document.createElement('span');

    span.style.fontFamily = family;
    span.textContent = 'mmmmmmmmmmlli1WW@#{}';
    box.append(span);
    return span;
  };

  box.style.cssText =
    'position: absolute; left: -10000px; top: 0; visibility: hidden; white-space: pre; font-size: 40px; contain: layout style';

  const bare = bases.map(probe);
  const named = names.map(name => bases.map(base => probe(`"${fontName(name)}", ${base}`)));

  document.body.append(box);
  const widths = bare.map(span => span.getBoundingClientRect().width);

  const found = new Set(
    names.filter((name, index) => named[index].some((span, at) => span.getBoundingClientRect().width !== widths[at])),
  );

  box.remove();
  return found;
}

const fontHere = name => fontsHere([name]).has(name);

/** The list: Default, what was found of TERM_FONTS (or every family, once asked), the one worn though not found, then
 *  the ways to more. Found once, when the pane first shows or the box is reached. */
function termFontFill(look = true) {
  if (look && !tf.found) {
    const here = fontsHere(TERM_FONTS);

    tf.found = TERM_FONTS.filter(name => here.has(name));
  }

  const worn = fontName(prefs.termFont);
  const listed = tf.all || tf.found || [];
  const option = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`;

  const rest =
    worn && !listed.includes(worn)
      ? option(worn, (tf.found || tf.all) && !fontHere(worn) ? `${worn} — not found` : worn)
      : '';

  $('#termFont').innerHTML =
    option('', 'Default') +
    (listed.length || rest
      ? `<optgroup label="${tf.all ? 'Every font here' : 'On this computer'}">${listed.map(name => option(name, name)).join('')}${rest}</optgroup>`
      : '') +
    (window.queryLocalFonts && !tf.all ? option('*more', 'More fonts on this computer…') : '') +
    option('*other', 'Other…');

  $('#termFont').value = worn;
}

/** The line under Font, and the terminal under its row: a prompt, a diff and the cursor, in the font, the drawer's
 *  size and the theme's terminal colours. The line names no glyphs (2026-11-29). */
function termFontSay() {
  const worn = fontName(prefs.termFont);
  const stack = termFontFamily();

  $('#termFontSay').textContent = !worn
    ? 'SF Mono or Menlo, else the browser’s monospace'
    : fontHere(worn)
      ? ''
      : `${worn} is not on this computer — the drawer wears its default`;

  // the theme's own sixteen, else xterm's (the board's own themes leave them to it)
  const theme = { ...XT_OWN, ...xtTheme() };
  const ink = (colour, text) => `<span style="color:${colour}">${esc(text)}</span>`;
  const prompt = `${ink(theme.blue, '~/peixairada')} $ `;
  const box = $('#termFontPrev');

  box.style.fontFamily = stack;
  box.style.fontSize = `${termFontSize()}px`;
  box.style.color = theme.foreground;
  box.style.background = theme.background;

  box.innerHTML = [
    `${prompt}${ink(theme.yellow, 'git')} diff ${ink(theme.brightBlack, '-w')}`,
    ink(theme.cyan, '@@ -1 +1 @@'),
    ink(theme.red, '-  let foobar = 10;'),
    ink(theme.green, '+  const foobar = 10;'),
    `${prompt}<span style="background:${theme.cursor}"> </span>`,
  ].join('\n');
}

/** Every drawer and tile in the font now — refitted, its cells another size — once the browser has it. */
function applyTermFont() {
  const family = termFontFamily();
  const name = fontName(prefs.termFont);

  (name ? document.fonts.load(`12px "${name}"`) : Promise.resolve())
    .catch(() => null)
    .then(() => {
      for (const tm of terms) {
        if (tm.xt) {
          tm.xt.options.fontFamily = family;
          fitTerm(tm);
        }
      }

      for (const mini of [...ov.minis.values(), ...sp.minis.values()]) {
        if (!mini.xt) continue;
        mini.xt.options.fontFamily = family;
        cropSoon(mini);
      }
    });
}

/** The name box under Font: a dependent row, greyed with its reason until Other… is picked — never hidden (2026-12-03). */
function termFontOther(on) {
  const row = $('#termFontOtherRow');
  const say = row.querySelector('small');

  row.classList.toggle('off', !on);
  $('#termFontOther').disabled = !on;
  say.textContent = on ? say.dataset.d : say.dataset.off;
}

function wearTermFont(name) {
  prefs.termFont = fontName(name) || null;
  savePrefs();
  termFontFill(false);
  termFontSay();
  applyTermFont();
}

$('#termFont').addEventListener('focus', () => {
  if (!tf.found) termFontFill();
});

$('#termFont').addEventListener('change', async event => {
  const value = event.target.value;

  termFontOther(value === '*other');

  if (value === '*other') {
    $('#termFontOther').value = fontName(prefs.termFont);
    $('#termFontOther').focus();
    return;
  }

  if (value === '*more') {
    try {
      const fonts = await window.queryLocalFonts();

      tf.all = [...new Set(fonts.map(font => font.family))].sort((one, two) => one.localeCompare(two));
    } catch (error) {
      note($('#termFont'), `The browser did not list its fonts: ${error.message}`, true);
    }

    termFontFill(false);
    return;
  }

  wearTermFont(value);
});

$('#termFontOther').addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  wearTermFont(event.target.value);
  termFontOther(false);
});

queueMicrotask(() => {
  termFontFill(false);
  termFontSay();
  termFontOther(false);
}); // xtTheme and the theme's colours are declared further down
