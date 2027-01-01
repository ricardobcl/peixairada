// The keys on Linux (2026-12-24): the board's are a Mac's, by ⌘, which a Linux keyboard's desktop keeps for itself (Super).
// The server says which system it is on the page's root (data-os; lib/page-linux.mjs, which rewrites what the page says of
// its keys by the same table), and here a press becomes the Mac's it stands for — [mods, code] as runHotkey takes them:
//   Ctrl+Alt          ⌥⌘        the chat, the places
//   Ctrl+Alt+Shift    ⌥⌘⇧       but T is ⌘T's, whose own a browser keeps, H ⌥⌘⇧T's and O ⌃⌥⌘T's: the tab out into a pane
//   Ctrl+Shift        ⌘         but T and W, a browser's: Ctrl+Alt+W closes a tab
//   Alt+Shift         ⇧⌘
//   Alt+Shift+arrows  ⌥⌘ arrows, and Ctrl+Shift+arrows ⌥⌘⇧'s: GNOME moves between workspaces by Ctrl+Alt and those
//   Ctrl+Alt+[ ]      ⌃⌘←→
// Ctrl and a digit alone is ⌃'s, as it is. AltGr is no Alt here: a layout that composes with it types as ever.
const onLinux = document.documentElement.dataset.os === 'linux';

/** ⌘ held, for a box's own ⌘⏎ or a ⌘-click: Ctrl on Linux. */
const cmdHeld = event => event.metaKey || (onLinux && event.ctrlKey);

const LINUX_NOT = ['KeyT', 'KeyW'];

const LINUX_CTRLALT = {
  KeyW: ['cmd', 'KeyW'], // ⌘W's, which closes what ⌥⌘W does and the pane too: ⌥⌘W has no key here
  BracketLeft: ['ctrlcmd', 'ArrowLeft'],
  BracketRight: ['ctrlcmd', 'ArrowRight'],
};

const LINUX_CTRLALTSHIFT = { KeyO: ['ctrlalt', 'KeyT'], KeyT: ['cmd', 'KeyT'], KeyH: ['shift', 'KeyT'] };

/** keyOf's, with Shift held as ⌘'s keys have it here: a letter is the one the layout types, and < its comma. What else
 *  Shift types ('+' for =) says less than the key's place, but at a letter's place it is no letter. */
const shiftedOf = ({ key = '', code }) =>
  /^[a-z]$/i.test(key)
    ? `Key${key.toUpperCase()}`
    : key === '<'
      ? 'Comma'
      : /^[!-~]$/.test(key) && code.startsWith('Key')
        ? ''
        : code;

/** The Mac's press a Linux one stands for, or null: none of the board's. */
function linuxKey(event) {
  const { ctrlKey: ctrl, altKey: alt, shiftKey: shift, code: place } = event;
  const arrow = place.startsWith('Arrow');
  const code = shift && ctrl !== alt ? shiftedOf(event) : place; // Ctrl+Alt by its place, as ⌥⌘

  if (event.metaKey) return null;
  if (alt && shift && !ctrl) return [arrow ? 'altcmd' : 'cmdshift', code];

  if (ctrl && shift && !alt) {
    if (!arrow) return LINUX_NOT.includes(code) ? null : ['cmd', code];
    // a box selects by words with these
    return event.target?.closest?.('input, textarea, select, [contenteditable]') && !event.target.closest('.xterm')
      ? null
      : ['shift', code];
  }

  if (!ctrl || !alt || arrow) return null;
  if (shift) return LINUX_CTRLALTSHIFT[code] || ['shift', code];
  return LINUX_CTRLALT[code] || ['altcmd', code];
}
