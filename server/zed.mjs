// Zed (2026-10-13): the other editor, found, and installed when it is picked.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { execFile } from 'node:child_process';
import { firstThere, IS_LINUX } from '../lib/platform.mjs';
import { canRun, findBin } from './bins.mjs';
import { broadcast } from './sse.mjs';
import { termEnv } from './terminals/terms.mjs';

// ---- Zed: the other editor, found and installed when it is picked (2026-10-13) ----------------------------------------
// The page opens a file or a folder in Zed by its URL (zed://file…), as it does VS Code; the server only says whether
// Zed is on this Mac — its app in one of APP_DIRS (/Applications, ~/Applications; a test's folder of its own), Zed
// Preview too — and installs it when asked: picking Zed in the settings without it does. Homebrew's cask (`brew install
// --cask zed`: the app into /Applications and the zed CLI beside brew, no password; Zed updates itself after), one
// install at a time, brew's newest `==>` line going out as an `editor` event — the settings' line under the pick. With
// no brew the page points at zed.dev's download. The app is then registered with Launch Services (`lsregister -f`), so
// a zed:// link works before Zed was ever opened.
const APP_DIRS = (process.env.APP_DIRS || `/Applications:${join(homedir(), 'Applications')}`)
  .split(':')
  .filter(Boolean);

const ZED_APPS = ['Zed.app', 'Zed Preview.app'];
const ZED_INSTALL_MS = 15 * 60_000;

// On Linux Zed is a program — zed.dev's own installer puts it in ~/.local/bin, a distribution's package may call it
// zeditor — or a flatpak; APP_DIRS names a test's folder. The board installs none of them (no cask there): the page points at zed.dev.
const LINUX_ZEDS = process.env.APP_DIRS
  ? APP_DIRS.flatMap(dir => [join(dir, 'zed'), join(dir, 'zeditor')])
  : [
      join(homedir(), '.local', 'bin', 'zed'),
      '/usr/bin/zed',
      '/usr/bin/zeditor',
      '/usr/local/bin/zed',
      '/var/lib/flatpak/exports/bin/dev.zed.Zed',
      join(homedir(), '.local', 'share', 'flatpak', 'exports', 'bin', 'dev.zed.Zed'),
    ];

const zedOnLinux = () => {
  const file = firstThere(LINUX_ZEDS);

  return file && canRun(file) ? file : null;
};

const zedApp = () =>
  IS_LINUX
    ? zedOnLinux()
    : APP_DIRS.flatMap(dir => ZED_APPS.map(name => join(dir, name))).find(bundle =>
        existsSync(join(bundle, 'Contents', 'Info.plist')),
      ) || null;

function brewBin() {
  return IS_LINUX ? null : findBin('brew', 'Zed cannot be installed from the board');
}

let zedInstall = null; // { line, at, child } while brew runs; { error } once it failed, until the next try

export function editorState() {
  const install = zedInstall;

  return {
    zed: {
      app: zedApp(),
      brew: !!brewBin(),
      installing: !!install?.child,
      line: install?.child ? install.line : null,
      error: install?.error || null,
    },
  };
}

/** Zed's install, started — or the one under way, or none needed: the editors' state, else { code, error }. */
export function installZed() {
  if (zedApp() || zedInstall?.child) return editorState();
  const brew = brewBin();

  if (!brew) return { code: 503, error: 'Homebrew not found — get Zed from zed.dev/download' };
  /** @type {{ line: string, at: number, child: import('node:child_process').ChildProcess | null, error?: string }} */
  const install = (zedInstall = { line: 'brew install --cask zed', at: 0, child: null });

  console.log('[peixairada] Zed: brew install --cask zed');

  const done = (err, _out, stderr) => {
    install.child = null;
    const app = zedApp();

    if (app) {
      zedInstall = null;
      console.log(`[peixairada] Zed: installed, ${app}`);
      const ls = findBin('lsregister', 'a zed:// link may wait for Zed to be opened once');

      if (ls) {
        execFile(ls, ['-f', app], { timeout: 30_000 }, error => {
          if (error) console.error(`[peixairada] Zed: lsregister ${error.message}`);
        });
      }
    } else {
      // brew says why on stderr (Error: …); one that ended well with no app to show is said as that
      const lines = String(stderr || '')
        .split(/[\r\n]+/)
        .map(line => line.trim())
        .filter(Boolean);

      install.error =
        lines.filter(line => /^Error:/.test(line)).pop() ||
        (err ? lines.pop() || err.message : `brew is done, and there is no Zed.app in ${APP_DIRS.join(' or ')}`);

      console.error(`[peixairada] Zed: ${install.error}`);
    }

    broadcast('editor', editorState());
  };

  try {
    install.child = execFile(
      brew,
      ['install', '--cask', 'zed'],
      { env: termEnv(), timeout: ZED_INSTALL_MS, maxBuffer: 16e6 },
      done,
    );
  } catch (error) {
    zedInstall = { error: error.message };
    return { code: 500, error: error.message };
  }

  const said = chunk => {
    const latest = chunk
      .split(/[\r\n]+/)
      .map(line => line.trim())
      .filter(line => line.startsWith('==> '))
      .pop();

    if (!latest) return;
    install.line = latest.slice(4);

    if (Date.now() - install.at >= 150) {
      install.at = Date.now();
      broadcast('editor', editorState());
    }
  };

  for (const st of [install.child.stdout, install.child.stderr]) st?.on('data', said);
  broadcast('editor', editorState());
  return editorState();
}
