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
