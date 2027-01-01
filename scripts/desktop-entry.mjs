#!/usr/bin/env node
// The board among a Linux desktop's programs: a launcher, which opens it in the browser with its key, and its icon. GNOME
// also reads a notification's name and icon off it, and lists the board in Settings › Notifications by it.
//   node scripts/desktop-entry.mjs install | uninstall | print      (scripts/systemd.sh runs it)
//   node scripts/desktop-entry.mjs icon      another was picked (server/linux/launcher.mjs)
// The entry is https://specifications.freedesktop.org/desktop-entry-spec/latest/; the icon, the one the setup picks.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SIZES = [128, 256]; // what a launcher draws; the .ico has them as PNG

/** One word of an Exec line: quoted for the line, then escaped as every value of the file is. Pure. */
export function execWord(word) {
  if (/[\n\r]/.test(word)) throw new Error('a newline in a path cannot go in a launcher');
  const quoted = `"${word.replace(/["`$\\]/g, '\\$&')}"`;

  return quoted.replace(/\\/g, '\\\\').replace(/%/g, '%%');
}

/** The entry for the board in `root` on `port`. Pure. */
export const entry = (root, port) =>
  [
    '[Desktop Entry]',
    'Type=Application',
    'Name=peixAIrada',
    'Comment=One board for every Claude Code chat',
    `Exec=env PORT=${port} ${execWord(join(root, 'scripts', 'systemd.sh'))} open`,
    'Icon=peixairada',
    'Terminal=false',
    'StartupNotify=true',
    'Categories=Development;',
    'Keywords=claude;chats;agents;',
    '',
  ].join('\n');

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

/** Where they go: XDG's data folder. It says a relative one is to be ignored. */
function places(env = process.env) {
  const data = env.XDG_DATA_HOME?.startsWith('/') ? env.XDG_DATA_HOME : join(homedir(), '.local', 'share');

  return {
    launcher: join(data, 'applications', 'peixairada.desktop'),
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
  const { launcher, theme, icon } = at;
  const text = entry(ROOT, Number(process.env.PORT) || 7331);
  const what = process.argv[2];

  if (what === 'install') {
    dress(at);
    put(launcher, text); // last: it names the icon
    console.log(`installed ${launcher}`);
  } else if (what === 'icon') {
    // only a launcher of this checkout's, on this port: not another's, and none is made
    if (existsSync(launcher) && readFileSync(launcher, 'utf8') === text) dress(at);
  } else if (what === 'uninstall') {
    for (const file of [launcher, ...SIZES.map(icon)]) rmSync(file, { force: true });
    themeChanged(theme);
  } else if (what === 'print') process.stdout.write(text);
  else {
    console.error('node scripts/desktop-entry.mjs install | icon | uninstall | print');
    process.exitCode = 1;
  }
}
