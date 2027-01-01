#!/usr/bin/env node
// The board among a Linux desktop's programs: a launcher, which opens it in its window (linux/app), or in the browser
// where the window cannot be, and its icon. The desktop knows the window, the dock its count and GNOME a notification's
// name by the launcher's own name, so it is the window's ID.
//   node scripts/desktop-entry.mjs install | uninstall | print      (scripts/systemd.sh runs it)
//   node scripts/desktop-entry.mjs icon      another was picked (server/linux/launcher.mjs)
// The entry is https://specifications.freedesktop.org/desktop-entry-spec/latest/; the icon, the one the setup picks.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atLogin, loginEntry } from '../linux/app/rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export const ID = 'net.peixairada.Board'; // linux/app/app.mjs's
const SIZES = [128, 256]; // what a launcher draws; the .ico has them as PNG

/** One word of an Exec line: quoted for the line, then escaped as every value of the file is. Pure. */
export function execWord(word) {
  if (/[\n\r]/.test(word)) throw new Error('a newline in a path cannot go in a launcher');
  const quoted = `"${word.replace(/["`$\\]/g, '\\$&')}"`;

  return quoted.replace(/\\/g, '\\\\').replace(/%/g, '%%');
}

/** The entry for the board in `root` on `port`. Pure. */
export function entry(root, port) {
  const run = `env PORT=${port} ${execWord(join(root, 'scripts', 'systemd.sh'))}`;

  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=peixAIrada',
    'Comment=One board for every Claude Code chat',
    `Exec=${run} app`,
    'Icon=peixairada',
    'Terminal=false',
    'StartupNotify=true',
    'Categories=Development;',
    'Keywords=claude;chats;agents;',
    'X-GNOME-UsesNotifications=true',
    'Actions=browser;',
    '',
    '[Desktop Action browser]',
    'Name=Open in the Browser',
    `Exec=${run} open`,
    '',
  ].join('\n');
}

/** The PNGs of an .ico, by size. Pure. */
export function icoImages(ico) {
  const images = new Map();

  for (let index = 0; index < ico.readUInt16LE(4); index++) {
    const at = 6 + 16 * index;
    const from = ico.readUInt32LE(at + 12);

    images.set(ico[at] || 256, ico.subarray(from, from + ico.readUInt32LE(at + 8)));
  }

  return images;
}

/** Where they go: XDG's data folder, and its config folder. It says a relative one is to be ignored. */
function places(env = process.env) {
  const config = env.XDG_CONFIG_HOME?.startsWith('/') ? env.XDG_CONFIG_HOME : join(homedir(), '.config');
  const data = env.XDG_DATA_HOME?.startsWith('/') ? env.XDG_DATA_HOME : join(homedir(), '.local', 'share');

  return {
    launcher: join(data, 'applications', `${ID}.desktop`),
    login: join(config, 'autostart', `${ID}.desktop`), // the window's own switch puts it there (linux/app/login.mjs)
    theme: join(data, 'icons', 'hicolor'),
    icon: size => join(data, 'icons', 'hicolor', `${size}x${size}`, 'apps', 'peixairada.png'),
  };
}

function put(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.new`, data);
  renameSync(`${file}.new`, file); // the desktop watches the folder: never half a file
}

/**
 * The theme's folder said to have changed. A desktop believes the icon-theme.cache another program left there while it is
 * no older than the folder, and an icon put deeper down moves no date of the folder's own: it would never be seen.
 */
function themeChanged(theme) {
  if (existsSync(theme)) utimesSync(theme, new Date(), new Date());
}

/** The icon the setup picks, put where the desktop looks for it. */
function dress({ theme, icon }) {
  const picked = String(execFileSync(process.execPath, [join(ROOT, 'lib', 'app-icon.mjs')])).trim();
  const images = icoImages(readFileSync(join(ROOT, 'public', 'icon', `${picked}.ico`)));

  for (const size of SIZES) put(icon(size), images.get(size));
  themeChanged(theme);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = places();
  const { launcher, login, theme, icon } = at;
  const text = entry(ROOT, Number(process.env.PORT) || 7331);
  const what = process.argv[2];

  if (what === 'install') {
    dress(at);
    put(launcher, text); // last: it names the icon
    // started at login already: from this checkout, on this port
    if (existsSync(login) && atLogin(readFileSync(login, 'utf8'))) put(login, loginEntry(text));
    console.log(`installed ${launcher}`);
  } else if (what === 'icon') {
    // only a launcher of this checkout's, on this port: not another's, and none is made
    if (existsSync(launcher) && readFileSync(launcher, 'utf8') === text) dress(at);
  } else if (what === 'uninstall') {
    for (const file of [launcher, login, ...SIZES.map(icon)]) rmSync(file, { force: true });
    themeChanged(theme);
  } else if (what === 'print') process.stdout.write(text);
  else {
    console.error('node scripts/desktop-entry.mjs install | icon | uninstall | print');
    process.exitCode = 1;
  }
}
