// What the window decides, apart from GTK: no import here, so Node's tests read it as gjs does (test/linux-app.test.mjs).
// An address comes parsed — {scheme, host, port, path} —, by GLib in the window and by URL in a test. The rules are the
// Mac app's (mac/Sources/{main,Pane,Keys}.swift), which says why of each.

const HAND_ON = new Set(['http', 'https', 'mailto', 'vscode', 'vscode-insiders', 'zed', 'x-github-client']);
const EDITORS = new Set(['vscode', 'vscode-insiders', 'zed']);

export const isWeb = at => at?.scheme === 'http' || at?.scheme === 'https';

/** The board's own page: its origin, and no other name for this computer. */
export const isBoard = (at, port) => at?.scheme === 'http' && at.host === '127.0.0.1' && at.port === port;

/** Whether an address may be opened outside the window. The board's page opens an editor only at a file. */
export function mayHandOn(at, { board = false } = {}) {
  if (!HAND_ON.has(at?.scheme)) return false;
  return !board || (at.scheme !== 'x-github-client' && (!EDITORS.has(at.scheme) || at.host === 'file'));
}

/** What a page beside a chat may hand to another program, once asked: a click there, and none of the web's. */
export const mayAskOut = at => mayHandOn(at) && !isWeb(at);

/** A page of this computer's own: a dev server, a report. A cookie has no port, so these keep a store of their own. */
export function isLocal(at) {
  const host = (at?.host || '').toLowerCase().replace(/^[[.]+|[\].]+$/g, '');

  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('127.') ||
    host.startsWith('::ffff:127.') ||
    host.startsWith('::ffff:7f')
  );
}

/** The address a tab's key names: past its first colon (`gh:`, `ghk:`, `ide:`). */
export const addressOf = key => String(key).slice(String(key).indexOf(':') + 1);
export const isEditor = key => key.startsWith('ide:');
/** A page opened logged in: a store of its own, in memory. */
export const isLogged = key => /^ghk\d*:/.test(key);

/** Whether a page's view is about to take a page of this computer's into the store the web's logins are in. */
export function isStray(key, at, { framed = false } = {}, page = null) {
  if (!isLocal(at) || isLogged(key)) return false;
  if (!isEditor(key)) return !isLocal(page);
  return !framed && (at.host !== page?.host || at.port !== page?.port);
}

/** Pages let go of until the rest fit: `order` the least recently shown first, `kept` the open chat's. */
export function letGo(order, { shown, kept, sparing = null, room = 16 }) {
  const weight = key => (isEditor(key) ? 4 : 1);
  const spare = key => key === sparing || shown.includes(key);
  const left = [...order];
  const gone = [];

  while (left.reduce((sum, key) => sum + weight(key), 0) > room) {
    const old = left.find(key => !spare(key) && !kept.includes(key)) ?? left.find(key => !spare(key) && !isLogged(key));

    if (old === undefined) break;
    left.splice(left.indexOf(old), 1);
    gone.push(old);
  }

  return gone;
}

// ---- a file a page gives --------------------------------------------------------------------------------------------

const PRESS_MS = 5000; // a page's script may fetch a while before it hands over what you pressed for

/** Whether a page beside a chat may save a file: the load it came by followed a press of yours, or you pressed something
 *  on the page just now. Else a page only looked at could fill the disk, or leave a program among your downloads. */
export const maySave = ({ asked = false, pressedAt = 0 }, now) => asked || now - pressedAt < PRESS_MS;

/** Whether an answer is a file to keep, whatever the engine could show of it. */
export const isAttachment = disposition => /^\s*attachment\b/i.test(disposition || '');

/** A page's name for its file, as one in your downloads: no folder, nothing hidden or unseen, no longer than one may be. */
export function fileName(suggested) {
  const plain = String(suggested || '')
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '')
    .replace(/^.*\//, '')
    .replace(/^[.\s]+|\s+$/g, '');

  const [, stem = '', ext = ''] = /^(.+?)((?:\.tar)?\.[^.]{1,16})?$/.exec(plain) || [];
  let short = stem;

  while (new TextEncoder().encode(short).length > 200) short = [...short].slice(0, -1).join('');
  return [short || 'download', ext];
}

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export const COOKIES_MAX = 20;

/** Whether a cookie the page asks for is one the window makes. */
export const cookieOk = cookie =>
  typeof cookie?.name === 'string' &&
  typeof cookie.value === 'string' &&
  typeof cookie.path === 'string' &&
  TOKEN.test(cookie.name) &&
  /^[\x20-\x3a\x3c-\x7e]*$/.test(cookie.value) &&
  cookie.name.length + cookie.value.length <= 4096 &&
  /^\/[\x21-\x3a\x3c-\x7e]*$/.test(cookie.path) &&
  cookie.path.length <= 1024;

/** No secret of an address's in the log. */
export const redacted = text => String(text).replace(/([?&#](?:tkn|key|token|ticket)=)[^&#\s'"]+/gi, '$1…');

// ---- keys -----------------------------------------------------------------------------------------------------------
// A page beside a chat has the keyboard, and the board's page hears nothing: its keys are forwarded. By the key's place on
// the board, as a page's `event.code`, and with Shift by the letter it types (typedAt). The places are Linux's own numbers
// for them (linux/input-event-codes.h), which GTK gives plus 8.
const ROWS = { 2: '1234567890', 16: 'QWERTYUIOP', 30: 'ASDFGHJKL', 44: 'ZXCVBNM' };

const CODES = new Map([
  [1, 'Escape'],
  [12, 'Minus'],
  [13, 'Equal'],
  [26, 'BracketLeft'],
  [27, 'BracketRight'],
  [28, 'Enter'],
  [39, 'Semicolon'],
  [40, 'Quote'],
  [51, 'Comma'],
  [52, 'Period'],
  [53, 'Slash'],
  [63, 'F5'],
  [87, 'F11'],
  [96, 'Enter'],
  [103, 'ArrowUp'],
  [105, 'ArrowLeft'],
  [106, 'ArrowRight'],
  [108, 'ArrowDown'],
]);

for (const [first, keys] of Object.entries(ROWS)) {
  [...keys].forEach((char, index) => CODES.set(+first + index, `${/\d/.test(char) ? 'Digit' : 'Key'}${char}`));
}

/** A hardware key code of GTK's as a page names the key, or null. */
export const codeOf = keycode => CODES.get(keycode - 8) || null;

const letters = text => [...text].map(char => `Key${char}`);
const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

/** What the board answers of each kind (the page's KEYMAPS; the test holds the two together). */
export const FORWARDED = {
  altcmd: [...letters('TEVGCWOPKNBLDARJMXISUZYF'), 'Digit0', 'Digit1', 'Digit2', 'Enter', ...ARROWS],
  cmd: ['Digit0', 'Digit1', 'Digit2', ...letters('DLTW')],
  cmdshift: [...letters('ACDFT'), 'Enter'],
  shift: [...ARROWS, 'KeyT', 'Enter'],
  ctrlcmd: ['ArrowLeft', 'ArrowRight'],
  ctrlalt: ['KeyT'],
};

/** The key a press is by the letter its layout types, `key`, else by its place: linux-keys.js's shiftedOf. */
export const typedAt = ({ key = '', code }) =>
  /^[a-z]$/i.test(key)
    ? `Key${key.toUpperCase()}`
    : key === '<'
      ? 'Comma'
      : /^[!-~]$/.test(key) && code.startsWith('Key')
        ? ''
        : code;

/** The Mac's press a Linux one stands for: public/js/linux-keys.js's linuxKey, for a page that is not the board's. */
export function macKey({ ctrl, alt, shift, meta, key, code: place }) {
  const arrow = place.startsWith('Arrow');
  const code = shift && ctrl !== alt ? typedAt({ key, code: place }) : place;

  if (meta) return null;
  if (alt && shift && !ctrl) return [arrow ? 'altcmd' : 'cmdshift', code];
  if (ctrl && shift && !alt) return arrow ? ['shift', code] : ['KeyT', 'KeyW'].includes(code) ? null : ['cmd', code];
  if (!ctrl || !alt || arrow) return null;
  if (shift && code === 'KeyO') return ['ctrlalt', 'KeyT'];
  if (shift && code === 'KeyT') return ['cmd', 'KeyT'];
  if (shift) return ['shift', code === 'KeyH' ? 'KeyT' : code];
  if (code === 'KeyW') return ['cmd', 'KeyW'];
  if (code === 'BracketLeft') return ['ctrlcmd', 'ArrowLeft'];
  if (code === 'BracketRight') return ['ctrlcmd', 'ArrowRight'];
  return ['altcmd', code];
}

/** The board's key a press on a page is, as peixKey takes it, or null: the page's. `editor`: VS Code Web has the keys;
 *  `tiles`, `arrows`, `choices`: what the board says is live. */
export function forwarded(press, { editor = false, tiles = false, arrows = false, choices = 0 } = {}) {
  const { ctrl, alt, shift, meta, code } = press;

  if (ctrl && !alt && !shift && !meta) {
    const digit = +(/^Digit([1-9])$/.exec(code)?.[1] ?? 0);

    return digit && digit <= choices ? [code, 'ctrlonly'] : null;
  }

  const [mods, key] = macKey(press) || [];

  if (!mods || !FORWARDED[mods].includes(key)) return null;
  if (mods === 'ctrlalt' && !tiles) return null;
  if (mods === 'shift' && /Left|Right/.test(key) && !arrows) return null;
  if (editor && (mods === 'cmdshift' || (mods === 'cmd' && !alt && key.startsWith('Key')))) return null;
  if (editor && /^(altcmd|shift)$/.test(mods) && key === 'Enter') return null;
  return [key, mods];
}

// ---- at login -------------------------------------------------------------------------------------------------------

/** The launcher's entry (scripts/desktop-entry.mjs) as the one for login: the window begins in the tray. '' when it is
 *  not a launcher that opens the window. */
export function loginEntry(launcher) {
  const [main] = launcher.split(/^\[Desktop Action /m);

  if (!/^Exec=env PORT=\d+ .* app$/m.test(main)) return '';

  return main
    .replace(/^Exec=env /m, 'Exec=env PEIX_START=tray ')
    .replace(/^StartupNotify=true$/m, 'StartupNotify=false')
    .replace(/^Actions=.*\n/m, '')
    .replace(/\n+$/, '\n');
}

/** Whether an autostart entry starts anything: a desktop's own settings may have turned it off where it is. */
export const atLogin = text => !!text && !/^(?:Hidden=true|X-GNOME-Autostart-enabled=false)\s*$/m.test(text);

// ---- words ----------------------------------------------------------------------------------------------------------

/** How long a chat has asked, in the tray's menu. */
export function waited(since, now) {
  const minutes = Math.floor((now - Number(since)) / 60_000);

  if (!(Number(since) > 0)) return '';
  return minutes < 1 ? 'just now' : minutes < 60 ? `waited ${minutes} min` : `waited ${Math.floor(minutes / 60)} h`;
}

/** What wants you, in the tray's tip. */
export function wantsSaid(asks, replies, down = false) {
  if (down) return 'the server isn’t answering';

  const said = [asks && `${asks} asking you`, replies && `${replies} new ${replies === 1 ? 'reply' : 'replies'}`];

  return said.filter(Boolean).join(', ') || 'nothing wants you';
}

export const cut = (text, most) => ([...text].length > most ? `${[...text].slice(0, most - 1).join('')}…` : text);

/** Words as a desktop that reads markup shows them: KDE makes a link of an `<a>` in an alert, a picture of an `<img>`. */
export const asMarkup = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** What an alert's button did not do, said in its place: the board was not there to do it. */
export const notDone = what =>
  ({
    yes: 'Reply not sent',
    done: 'Not marked done',
    snooze: 'Not snoozed',
    mute: 'Not muted',
    'lunch-going': 'Lunch not told',
    'lunch-snooze': 'Lunch not put off',
  })[what] || 'Not done';

/** Whether an alert still up is over: a reply once it is read, or its chat asks (its buttons would answer the question);
 *  a question once it is answered. The rest — a PR at your move, a branch that moved — say what is still so. */
export const alertOver = (kind, { read = false, answered = false }) =>
  kind === 'reply' || kind === 'back' ? read : kind === 'needs-input' && answered;

/** An alert's buttons, three at most as a desktop shows them: [title, what]. */
export function alertButtons({ kind, sessionId = '', yes = false, actions = [] }) {
  if (kind === 'plugin') {
    return (Array.isArray(actions) ? actions : [])
      .filter(act => act?.id && act?.title)
      .slice(0, 3)
      .map(act => [String(act.title), `act:${act.id}`]);
  }

  if (kind === 'lunch') {
    return [
      ['Menus', 'lunch-menus'],
      ['Going', 'lunch-going'],
      ['In 15 minutes', 'lunch-snooze'],
    ];
  }

  if (!sessionId || kind === 'loop' || kind === 'unsent') return []; // the alert itself is what there is to press
  if (kind === 'needs-input') return [['Mute this chat', 'mute']];

  const hour = ['In an hour', 'snooze'];

  if (kind !== 'reply' && kind !== 'back') return [hour, ['Mute this chat', 'mute']];
  return [...(yes ? [['Yes', 'yes']] : []), ['Done', 'done'], hour];
}
