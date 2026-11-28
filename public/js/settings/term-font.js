// ---- the drawers' font (2026-11-28): Settings › Terminal › Font ----------------------------------------------------
// The drawer's stack is the Mac's — SF Mono, Menlo — and anywhere else the browser's monospace (Consolas on Windows), none
// of which has the Powerline glyphs a prompt draws its segments with (U+E0A0–E0D7, the private-use area): boxes. A
// font picked here goes first and the stack stays behind it, for what it lacks. The list is what this computer has of
// the monospace fonts people use — a page cannot list them, so each is looked for (fontHere) — and, where the browser
// lets a page ask (Chrome's queryLocalFonts, a prompt the first time), every family it has; else a name typed. Under the
// row a prompt as a Powerline theme draws one, in the font, says by sight whether its glyphs show (and so does its line,
// glyphsShow). Every drawer and tile takes a change at once, refitted.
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

const tf = { found: null, all: null, canvas: null };

// Powerline's arrow and branch, and a character in their block no font draws (the private-use area, by number: as
// characters they are invisible in the source)
const PL_ARROW = String.fromCodePoint(0xe0b0);
const PL_BRANCH = String.fromCodePoint(0xe0a0);
const PL_NONE = String.fromCodePoint(0xe0fe);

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

const tfPen = () => (tf.canvas ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true }));

/** Whether this computer has a family: text in it measures unlike the same text in each of three generic families
 *  it would otherwise fall back to — two, so a font the browser's monospace already is still counts. */
function fontHere(name) {
  const pen = tfPen();
  const probe = 'mmmmmmmmmmlli1WW@#{}';

  return ['monospace', 'serif', 'sans-serif'].some(base => {
    pen.font = `40px ${base}`;
    const width = pen.measureText(probe).width;

    pen.font = `40px "${name}", ${base}`;
    return pen.measureText(probe).width !== width;
  });
}

/** Whether a Powerline arrow shows in a stack: drawn, against a private-use character no font has (U+E0FE, in the
 *  same block, so a system's missing-glyph box is the same box) — the same pixels are that box twice. What the
 *  system's fallback finds counts: it shows. */
function glyphsShow(stack) {
  const pen = tfPen();

  const draw = char => {
    pen.clearRect(0, 0, 48, 48);
    pen.font = `32px ${stack}`;
    pen.fillStyle = '#000';
    pen.fillText(char, 4, 36);
    return pen.getImageData(0, 0, 48, 48).data;
  };

  pen.canvas.width = pen.canvas.height = 48;
  const arrow = draw(PL_ARROW);
  const none = draw(PL_NONE);

  return arrow.some((value, index) => value !== none[index]);
}

/** The list: Default, what was found of TERM_FONTS (or every family, once asked), the one worn though not found, then
 *  the ways to more. Found once, when the pane first shows or the box is reached. */
function termFontFill(look = true) {
  if (look && !tf.found) tf.found = TERM_FONTS.filter(fontHere);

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

/** The line under Font, and the prompt drawn in it, in the theme's terminal colours. */
function termFontSay() {
  const worn = fontName(prefs.termFont);
  const stack = termFontFamily();
  const shows = glyphsShow(stack);

  $('#termFontSay').textContent =
    worn && !fontHere(worn)
      ? `${worn} is not on this computer — the drawer wears its default`
      : `${worn ? '' : 'SF Mono or Menlo, else the browser’s monospace. '}${
          shows ? 'A prompt’s Powerline glyphs show' : 'A prompt’s Powerline glyphs are boxes: a Nerd Font has them'
        }`;

  // the theme's own three, else xterm's (the board's own themes leave the sixteen to it); dark words on a light one
  const theme = xtTheme();
  const [blue, yellow, green] = [theme.blue || '#2472c8', theme.yellow || '#e5e510', theme.green || '#0dbc79'];
  const light = bg => rgbOf(bg).reduce((sum, value, index) => sum + value * [0.3, 0.59, 0.11][index], 0) > 140;

  const seg = (bg, text) =>
    `<span style="background:${bg};color:${light(bg) ? '#161616' : '#ffffff'}">${esc(text)}</span>`;

  const arrow = (from, to) => `<span style="background:${to};color:${from}">${PL_ARROW}</span>`;

  $('#termFontPrev').style.fontFamily = stack;
  $('#termFontPrev').style.background = theme.background;

  $('#termFontPrev').innerHTML = `${
    seg(blue, ' you@here ') +
    arrow(blue, yellow) +
    seg(yellow, ' ~/Projects/peixairada ') +
    arrow(yellow, green) +
    seg(green, ` ${PL_BRANCH} main `) +
    arrow(green, theme.background)
  }<span style="color:${theme.foreground}"> ❯</span>`;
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

  $('#termFontOtherRow').hidden = value !== '*other';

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
  $('#termFontOtherRow').hidden = true;
});

queueMicrotask(() => {
  termFontFill(false);
  termFontSay();
}); // xtTheme and the theme's colours are declared further down
