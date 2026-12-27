// The page as a Linux serves it (2026-12-24): the board's own page, its root saying the system (data-os) and what it says
// of its keys and of the Mac put as they are here. The page's source is a Mac's, and stays one text: nothing in it is
// written twice, and an upstream change to it needs nothing here but a phrase below when it says something only a Mac has.
// The keys go by the table in public/js/linux-keys.js, which hears them; test/page-linux.test.mjs holds the two together,
// every phrase below to the page, and the whole to a script that still compiles. Only the board's own page goes through it:
// no chat's words, nor a plugin's page.
const WORDS = {
  // ⌘ and a key that is Ctrl's on Linux, or another key altogether
  '⏎': 'Ctrl+⏎',
  S: 'Ctrl+S',
  R: 'Ctrl+R',
  C: 'Ctrl+C',
  V: 'Ctrl+V',
  Z: 'Ctrl+Z',
  T: 'Ctrl+Alt+Shift+T',
  W: 'Ctrl+Alt+W',
  '+': 'Ctrl+Shift++',
  '←': 'Home',
  '→': 'End',
  '⌫': 'Ctrl+U',
  '⌦': 'Ctrl+K',
};

/** A Mac's key as Linux has it: `mods` its glyphs, `key` what follows them, or ''. Pure. */
export function keyWord(mods, key = '') {
  const [cmd, alt, shift, ctrl] = [...'⌘⌥⇧⌃'].map(glyph => mods.includes(glyph));
  const arrows = /^[←→↑↓]/.test(key);
  const join = (...names) => names.join('+') + (key ? `+${key}` : '');

  if (cmd && ctrl) return alt ? 'Ctrl+Alt+Shift+⏎' : arrows ? 'Ctrl+Alt+[ ]' : 'F11';
  if (cmd && alt && arrows) return join(shift ? 'Ctrl' : 'Alt', 'Shift');
  if (cmd && alt && shift && key === 'T') return 'Ctrl+Alt+Shift+H'; // with T it is ⌘T's
  if (cmd && alt) return shift ? join('Ctrl', 'Alt', 'Shift') : join('Ctrl', 'Alt');
  if (cmd && shift) return /^[RZ]$/.test(key) ? join('Ctrl', 'Shift') : join('Alt', 'Shift');
  if (cmd) return key ? (WORDS[key] ?? join('Ctrl', 'Shift')) : 'Ctrl';
  return join(...[ctrl && 'Ctrl', alt && 'Alt', shift && 'Shift'].filter(Boolean));
}

/** What only a Mac has, and what is said instead. In order; each is in the page (the test). */
export const PHRASES = [
  // a key in the fish's words: the glyphs of a pattern would be put as words, whose letters it then finds everywhere
  [
    '/[⌃⌥⇧⌘]+(?:[A-Z0-9,.⏎←→↑↓]|Space)?/g',
    String.raw`/\b(?:Ctrl|Alt|Shift)(?:\+(?:Ctrl|Alt|Shift))*(?:\+(?:Space|Home|End|\[ \]|[A-Z0-9,.+⏎←→↑↓]))?(?![a-z])|\bF11\b/g`,
  ],
  ['No sleep at all (pmset disablesleep): Touch ID or your password each time; mind', 'It stays on in a bag too: mind'],
  [' (System Settings › Battery › Options; Energy on a desktop)', ' (Settings › Power)'],
  ["hint: 'Touch ID or your password'", "hint: 'the lid’s switch held off'"],
  ["'Touch ID…'", "'asking…'"],
  // Claude Code's login is a file of its own here
  [
    'which it reads from your keychain: macOS asks you first, and the login',
    'which it reads from its file, and the login',
  ],
  ['from your keychain: macOS asks you first. Settings › Usage', 'from its file. Settings › Usage'],
  [" too, once macOS\\'s own shortcut for the Dock is off", ' too'],
  [
    'is not installed: brew install gh, then gh auth login',
    'is not installed: install it (cli.github.com), then gh auth login',
  ],
  ['a token in your keychain', 'a token in your keyring'],
  ['Kept in your keychain', 'Kept in your keyring'],
  ['⌃⌘Space, or 🌐E, opens the Mac’s emoji here', 'Type or paste an emoji here'],
  [', and there is no Homebrew to install it with', ''],
  [
    'macOS keeps ⌃ and a digit to itself where System Settings › Keyboard › Shortcuts › Mission Control has Switch to Desktop on',
    'the tab in front must be the board’s',
  ],
  ['full screen, in the app — up to the notch, or in a Space of its own', 'full screen, the browser’s own'],
  [
    'Settings › General picks which · the green button too · up to the notch, ⌥-click zooms, and the lights come down with the menu bar after a hold at the top edge · remembered across launches',
    'again, and it is a window',
  ],
  ['`macOS: ${', '`system: ${'],
  ['The browser tab’s; the app is not installed here', 'The launcher’s, and the browser tab’s'],
  ['<b>Option as Meta</b>', '<b>Alt as Meta</b>'],
  ['Show it in the Finder', 'Show it in its folder'],
  ['Show in Finder', 'Show in its folder'],
  ['~/Library/Logs/peixairada.log', 'journalctl --user -u peixairada'],
  ['⌥⌘ and the arrows', 'Alt+Shift and the arrows'],
];

/** The rows of KEYS with no key here: ⌥⌘W, since Ctrl+Alt+W is ⌘W's (linux-keys.js). */
export const NO_KEY = [/^ *\['⌥⌘W', .*\n/m];

const NAMES = [
  [/(?<=[.>`'"] ?|^)The Mac\b/gmu, 'This computer'],
  [/\b([Tt])his Mac\b/gu, '$1his computer'],
  [/\bthe Mac\b/gu, 'this computer'],
  [/\bThe Mac\b/gu, 'This computer'],
  [/\bmacOS(?=['’]s|[\s,.`'])/gu, 'the system'],
];

/** `html`, the board's page, for Linux. Pure. */
export function linuxPage(html) {
  let out = html.replace(/<html(?=[\s>])/, '<html data-os="linux"');

  for (const row of NO_KEY) out = out.replace(row, '');
  for (const [mac, here] of PHRASES) out = out.replaceAll(mac, here);
  for (const [mac, here] of NAMES) out = out.replace(mac, here);
  // a glyph before a `${…}` is a key put in as the page draws it
  return out.replace(
    /([⌃⌥⇧⌘]+)([←→↑↓]+|[⏎⌫⌦A-Z0-9,+−]|(?=\$\{))?/gu,
    (all, mods, key, at) => keyWord(mods, key) + (!key && out.startsWith('${', at + all.length) ? '+' : ''),
  );
}
