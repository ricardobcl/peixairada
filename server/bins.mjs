// The CLIs the server runs, found on a bare PATH too (findBin): git, gh, claude, code, …
import { accessSync, constants as fsc, realpathSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { homedir } from 'node:os';
import { IS_LINUX } from '../lib/platform.mjs';

// launchd, systemd and the Mac app hand the server almost no PATH, so the CLIs we shell out to are resolved
// the way the app resolves node: PATH first, then the layouts the installers actually use.
const BIN_FALLBACKS = {
  claude: [join(homedir(), '.local', 'bin', 'claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude'],
  gh: ['/opt/homebrew/bin/gh', '/usr/local/bin/gh', join(homedir(), '.local', 'bin', 'gh')],
  // who still holds a background command's output file open — the one honest answer to "is it still running"
  lsof: ['/usr/sbin/lsof', '/usr/bin/lsof'],
  // the Mac's idle time, for whether you are away (loops/away.mjs); a loop's command runs through zsh
  ioreg: ['/usr/sbin/ioreg'],
  open: ['/usr/bin/open'],
  zsh: ['/bin/zsh'],
  // brew's or the Command Line Tools' — /usr/bin/git is only a shim that asks to install them when they are not there
  git: [
    '/opt/homebrew/bin/git',
    '/usr/local/bin/git',
    '/Library/Developer/CommandLineTools/usr/bin/git',
    '/usr/bin/git',
  ],
  // go-task, for the folders whose Taskfile launches claude (see launchersFor): mise's shim first, then brew and go
  task: [
    join(homedir(), '.local', 'share', 'mise', 'shims', 'task'),
    '/opt/homebrew/bin/task',
    '/usr/local/bin/task',
    join(homedir(), 'go', 'bin', 'task'),
  ],
  // Zed, installed when it is picked as the editor (see installZed): Homebrew, and Launch Services' own tool
  brew: ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'],
  lsregister: [
    '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister',
  ],
  // "Shell Command: Install 'code' command in PATH" symlinks /usr/local/bin/code; the last two
  // entries are the binaries inside the app bundles, for when it was never run.
  code: [
    '/usr/local/bin/code',
    '/opt/homebrew/bin/code',
    '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code',
    '/Applications/Cursor.app/Contents/Resources/app/bin/code',
  ],
};

// …and Homebrew's place on Linux, after its own of each
if (IS_LINUX) {
  for (const [name, files] of Object.entries(BIN_FALLBACKS)) {
    files.push(`/usr/bin/${name}`, `/usr/local/bin/${name}`, `/home/linuxbrew/.linuxbrew/bin/${name}`);
  }
}

/** What to do for one that is not there, as the page says it. Not the `<NAME>_BIN` override: the login agent is started
 *  with your PATH as it was at its install, and never a variable of your shell's. */
export const MISSING = {
  claude: `Claude Code was not found. Install it (code.claude.com), or, where claude already runs in your terminal, run scripts/${IS_LINUX ? 'systemd' : 'launchd'}.sh install there, in the board’s folder: the board looks where your PATH pointed when it was set up`,
  code: 'no VS Code was found here: install it (code.visualstudio.com)',
  gh: `gh, GitHub’s command line, is not installed: ${IS_LINUX ? 'install it (cli.github.com), then gh auth login' : 'brew install gh && gh auth login'}`,
  task: `task was not found: ${IS_LINUX ? 'install it (taskfile.dev)' : 'brew install go-task'}`,
};

export const binCache = new Map();

/** What names another program for `name` in the environment: CLAUDE_BIN, XDG_OPEN_BIN. */
export const binKnob = name => `${name.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_BIN`;

/** `<NAME>_BIN` in the environment (CLAUDE_BIN, GH_BIN) overrides the search. A file that can be run, not just a path
 *  that exists (a directory, a file without the bit: a spawn of it is an 'error' event); and none found is asked again
 *  a minute later rather than never — a gh installed while the board runs is found (2026-10-03). One found is held to
 *  it as well: a claude moved by another installer is looked for again (2026-12-31). */
const BIN_RETRY_MS = 60_000;

export const canRun = file => {
  try {
    accessSync(file, fsc.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

/** @param {string} name @param {string} missingNote @param {string} [morePath] a PATH searched after the board's own:
 *  your login shell's, for a plugin (plugins.mjs), kept apart in the cache so the board's own finds are unchanged */
export function findBin(name, missingNote, morePath = '') {
  const key = morePath ? `login:${name}` : name;
  const hit = binCache.get(key);

  if (hit?.path ? canRun(hit.path) : hit && Date.now() - hit.at < BIN_RETRY_MS) return hit.path;
  const env = process.env[binKnob(name)];

  const path =
    [
      ...(env ? [env] : []),
      ...`${process.env.PATH || ''}:${morePath}`
        .split(':')
        .filter(Boolean)
        .map(dir => join(dir, name)),
      ...(BIN_FALLBACKS[name] || []),
    ].find(canRun) || null;

  if (!path && !hit) console.error(`[peixairada] ${name} not found — ${missingNote}`);
  if (path || !hit?.path) binCache.set(key, { path, at: Date.now() }); // gone a moment, as an update swaps it: no minute's wait
  return path;
}

/** What to do once the Node this server runs on went from the disk, as an upgrade leaves it (2026-12-31): nothing starts
 *  by it any more. Null while it is there. The login agent starts again by the path in its plist (`argv0`), only if a
 *  Node is there; `agent`: whether this server is the agent's. */
export function nodeGone(agent, argv0 = process.argv0) {
  if (canRun(process.execPath)) return null;

  const script = `scripts/${IS_LINUX ? 'systemd' : 'launchd'}.sh`;

  const how = !agent
    ? 'start the server again'
    : canRun(argv0)
      ? `run ${script} restart in the board's folder, and the chats in drawers stay`
      : `run ${script} install in the board's folder, from a terminal outside the board`;

  return `the Node this server runs on is gone, upgraded or removed: ${how}`;
}

/** A shim, by its real path: another program (mise's shims are links to mise), a `shims` folder's (asdf's are scripts),
 *  or a loop round's own gh and git. Run in a round's place, it found the round's gh on the PATH and ran it again. */
const isShim = file => {
  try {
    const real = realpathSync(file);

    return basename(real) !== basename(file) || [file, real].some(one => /\/shims\/|\/lib\/loopgate\//.test(one));
  } catch {
    return true; // gone since canRun saw it
  }
};

/** The program itself, past every shim (2026-12-15): what a loop's round runs for the real gh and git. Asked anew each
 *  time, no cache: a round begins seldom. */
export function realBin(name, path = process.env.PATH || '') {
  const env = process.env[binKnob(name)];

  return (
    [
      ...(env ? [env] : []),
      ...path
        .split(':')
        .filter(Boolean)
        .map(dir => join(dir, name)),
      ...(BIN_FALLBACKS[name] || []),
    ].find(file => canRun(file) && !isShim(file)) || null
  );
}

// Declarations, not arrows: the PR-status code above calls ghBin().
export function claudeBin() {
  return findBin('claude', 'replies to stale chats are disabled');
}

export function ghBin() {
  return findBin('gh', 'PR status colours are disabled');
}

export function codeBin() {
  return findBin('code', 'VS Code Web is disabled');
}
