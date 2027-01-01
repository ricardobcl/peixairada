// The Linux desktop, for what a Mac does with osascript, `open` and ioreg: a tab opened with a secret in its address, a
// question asked outside the page, how long you have been away; a notification is notify.mjs's. Freedesktop's own ways
// where there is one (xdg-open, logind), so another desktop than GNOME has them too. Each tool is looked for as every CLI
// is (findBin), and one not installed is said, never worked round.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { STATE_FILE } from '../env.mjs';
import { findBin } from '../bins.mjs';

const DISPLAY_NAMES = ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_CURRENT_DESKTOP', 'XDG_SESSION_TYPE'];

/** Whether there is a display. A service that started before the desktop did has none in its environment (Xfce, i3: no
 *  graphical-session.target to wait for, scripts/systemd.sh): the session gives it to systemd once it is up, and it is
 *  taken from there, for all the server starts from then on. */
export function findDisplay() {
  const there = () => !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);

  if (there()) return true;
  const bin = findBin('systemctl', 'the desktop’s display is not looked for');

  if (!bin) return false;

  try {
    const out = execFileSync(bin, ['--user', 'show-environment'], { encoding: 'utf8', timeout: 2000, stdio: 'pipe' });

    for (const line of out.split('\n')) {
      const [, name, value] = /^(\w+)=([\w./:@+-]+)$/.exec(line) || []; // one it had to quote is none of these

      if (DISPLAY_NAMES.includes(name)) process.env[name] ||= value;
    }
  } catch (error) {
    console.error(
      `[peixairada] systemd's environment not read: ${String(error.stderr || error.message).split('\n')[0]}`,
    );
  }

  return there();
}

/** Run and let go: the server neither waits for it nor ends it — a browser xdg-open started may live for days. */
function letLoose(bin, args, what, token = '') {
  findDisplay();

  const child = spawn(bin, args, {
    detached: true,
    stdio: 'ignore',
    ...(/^[\w./:+-]{1,300}$/.test(token) && { env: { ...process.env, XDG_ACTIVATION_TOKEN: token } }),
  });

  child.on('error', error => console.error(`[peixairada] ${what}: ${error.message}`));

  child.on('exit', code => {
    if (code) console.error(`[peixairada] ${what}: it exited ${code}`);
  });

  child.unref();
}

// ---- a tab with the key's ticket ------------------------------------------------------------------------------------
// A program's arguments are every account's to read (/proc/<pid>/cmdline), so an address with a ticket in it is no
// argument: another account could trade the ticket for the key first. What xdg-open is handed is a page of this user's
// alone, in the state folder (0700; the file 0600), that goes on to the address; it is gone once the ticket is.
const OPEN_FILE = /^open-[0-9a-f]{16}\.html$/;
const OPEN_FILE_MS = 60_000; // a ticket's life (newTicket)

const atHtml = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The pages left by a server that ended before their minute did. */
export function sweepOpenPages(dir = dirname(STATE_FILE)) {
  for (const name of readdirSync(dir)) if (OPEN_FILE.test(name)) rmSync(join(dir, name), { force: true });
}

/** `url`, which holds a secret, opened in the default browser. A throw says why not. `token`, as openUrl's. */
export function openSecretUrl(url, token = '') {
  const bin = findBin('xdg-open', 'a tab with the key cannot be opened');

  if (!bin) throw new Error('xdg-open is not installed (the package xdg-utils)');
  const dir = dirname(STATE_FILE);

  sweepOpenPages(dir);
  const file = join(dir, `open-${randomBytes(8).toString('hex')}.html`);

  writeFileSync(
    file,
    `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>peixAIrada</title><meta http-equiv="refresh" content="0;url=${atHtml(url)}">\n`,
    { mode: 0o600, flag: 'wx' },
  );

  setTimeout(() => rmSync(file, { force: true }), OPEN_FILE_MS).unref();
  letLoose(bin, [file], 'open a tab with the key', token);
}

/** An address with nothing secret in it, in whatever the desktop opens it with. `token` is the desktop's leave to raise
 *  a window for a press: without it Wayland leaves the browser behind. */
export function openUrl(url, token = '') {
  const bin = findBin('xdg-open', 'a link cannot be opened');

  if (!bin) throw new Error('xdg-open is not installed (the package xdg-utils)');
  letLoose(bin, [url], 'open a link', token);
}

// ---- a file in its folder --------------------------------------------------------------------------------------------
const FILES = ['org.freedesktop.FileManager1', '/org/freedesktop/FileManager1', 'org.freedesktop.FileManager1'];

/** What busctl is run with to have the desktop's file manager (GNOME's, KDE's, any with the interface) select `file` in
 *  its folder's window. Not xdg-open, which would open the file. */
export const showArgs = file => ['--user', 'call', ...FILES, 'ShowItems', 'ass', '1', pathToFileURL(file).href, ''];

// ---- a question outside the page --------------------------------------------------------------------------------------
/** A line of a dialog as it reads: no control character, and none that turns the text's direction round, since the
 *  words can be a stranger's (a commit's subject). */
const asLine = text =>
  String(text)
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');

export const dialogArgs = (lines, ok, seconds) => [
  '--question',
  '--title=peixAIrada',
  '--icon-name=dialog-warning', // zenity 3 knows no --icon, 4 takes both
  '--no-markup',
  '--default-cancel',
  '--cancel-label=Cancel',
  `--ok-label=${asLine(ok)}`,
  `--timeout=${seconds}`,
  '--width=480',
  `--text=${lines.map(asLine).join('\n')}`,
];

/** The dialog's `ok` pressed: true. Cancel, Esc, nobody there for `seconds`: false. No dialog program, no display to show
 *  it on, or one that failed is a throw — what it asks about is never done unasked. */
export async function askDesktop(lines, ok, seconds) {
  const bin = findBin('zenity', 'a plugin cannot be installed from Settings');

  if (!bin) throw new Error('zenity is not installed, and it is what asks you outside the page');
  if (!findDisplay()) throw new Error('there is no desktop to ask you on'); // zenity 3 ends as for a Cancel

  return new Promise((done, fail) => {
    execFile(bin, dialogArgs(lines, ok, seconds), { timeout: (seconds + 30) * 1000 }, (error, out, said) => {
      if (!error) return done(true);
      if (error.code === 1 || error.code === 5 || error.killed) return done(false); // Cancel or Esc, its timeout, ours
      const why = String(said).trim().split('\n').pop() || error.message; // it asked nothing

      console.error(`[peixairada] zenity could not ask: ${why}`);
      fail(new Error(`zenity could not ask: ${why}`));
    });
  });
}

// ---- away -------------------------------------------------------------------------------------------------------------
const run = (bin, args) =>
  new Promise(done => {
    execFile(bin, args, { timeout: 5000 }, (error, out) => done(error ? null : String(out)));
  });

const MUTTER = ['org.gnome.Mutter.IdleMonitor', '/org/gnome/Mutter/IdleMonitor/Core', 'org.gnome.Mutter.IdleMonitor'];
const LOGIND = ['org.freedesktop.login1', '/org/freedesktop/login1/user/self', 'org.freedesktop.login1.User'];

/** How long since a key or the pointer, in ms: GNOME's own count, else logind's idle hint, which any desktop sets once its
 *  screen blanks — less fine, never more than you were away. NaN when neither answers. */
export async function readIdle(now = Date.now()) {
  const busctl = findBin('busctl', 'whether you are away goes unknown');

  if (!busctl) return NaN;
  const mutter = await run(busctl, ['--user', 'call', ...MUTTER, 'GetIdletime']);
  const ms = /^t (\d+)/.exec(mutter || '')?.[1];

  if (ms) return Number(ms);
  const hint = await run(busctl, ['get-property', ...LOGIND, 'IdleHint', 'IdleSinceHint']);
  const [, idle, since] = /^b (true|false)\s+t (\d+)/.exec(hint || '') || [];

  if (!idle) return NaN;
  return idle === 'true' ? Math.max(0, now - Number(since) / 1000) : 0;
}
