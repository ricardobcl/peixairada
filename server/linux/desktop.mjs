// The Linux desktop, for what a Mac does with osascript and `open`. Freedesktop's own ways where there is one, so another
// desktop than GNOME has them too. Each tool is looked for as every CLI is (findBin), and one not installed is said, never
// worked round.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { STATE_FILE } from '../env.mjs';
import { findBin } from '../bins.mjs';

/** Run and let go: the server neither waits for it nor ends it — a browser xdg-open started may live for days. */
function letLoose(bin, args, what, token = '') {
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

/** `url`, which holds a secret, opened in the default browser. A throw says why not. */
export function openSecretUrl(url) {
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
  letLoose(bin, [file], 'open a tab with the key');
}

/** An address with nothing secret in it, in whatever the desktop opens it with. `token` is the desktop's leave to raise
 *  a window for a press: without it Wayland leaves the browser behind. */
export function openUrl(url, token = '') {
  const bin = findBin('xdg-open', 'a link cannot be opened');

  if (!bin) throw new Error('xdg-open is not installed (the package xdg-utils)');
  letLoose(bin, [url], 'open a link', token);
}
