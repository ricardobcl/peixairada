// What a worktree holds that its removal would lose, and who works in it (2026-12-26), for whatever removes one: the
// sweep, Stale sweep's button, a loop's empty tree. `git worktree remove` refuses a changed or a new file and says nothing
// of one git ignores: an .env, a local database, a folder of logs went with the folder, and nothing said so. Nor does it
// ask who is in it: the folder went from under a chat that had only moved there.
import { realpathSync } from 'node:fs';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findBin } from './bins.mjs';
import { gitOut } from './changes.mjs';
import { execFileP } from './env.mjs';
import { sessions } from './state.mjs';
import { terms } from './terminals/terms.mjs';

// What git ignores and a command makes again: all in a folder of such a name, or a file of its own.
const MADE_IN = new Set([
  ...['node_modules', 'dist', 'build', 'target', 'coverage', '.nyc_output', '.cache', '.turbo', '.vite', '.next'],
  ...['.nuxt', '.svelte-kit', '.parcel-cache', '.husky', '.gradle', 'DerivedData', 'Pods', '.venv', '__pycache__'],
  ...['.pytest_cache', '.mypy_cache', '.ruff_cache'],
]);

const MADE = [
  /^\.(DS_Store|(eslint|stylelint|prettier)cache)$/,
  /^install-state\.gz$/, // yarn's
  /\.(tsbuildinfo|pyc)$/,
  /[.-]bundle\.js(\.map)?$/,
];

const SAME_MAX = 32e6; // a file this long is not read to tell whether the main tree has it
const NAMED = 3; // files named; one more is "and more"

/** The files under `path`, as git lists what it ignores (a folder ends with a /), that no command makes again. */
async function* ownFiles(tree, path) {
  const folders = path.split('/');
  const file = folders.pop();

  if (folders.some(folder => MADE_IN.has(folder)) || MADE.some(name => name.test(file))) return;

  if (file) {
    yield path;
    return;
  }

  for (const entry of await readdir(join(tree, path), { withFileTypes: true })) {
    yield* ownFiles(tree, `${path}${entry.name}${entry.isDirectory() ? '/' : ''}`);
  }
}

/** Whether a file of the tree's is nowhere else: not a link (what it points at stays), nor the main tree's own, copied. */
async function onlyThere(tree, main, path) {
  const [here, there] = await Promise.all([lstat(join(tree, path)), lstat(join(main, path)).catch(() => null)]);

  if (!here.isFile()) return false;
  if (!there?.isFile() || here.size !== there.size || here.size > SAME_MAX) return true;
  const [mine, theirs] = await Promise.all([readFile(join(tree, path)), readFile(join(main, path))]);

  return !mine.equals(theirs);
}

/** Why a worktree cannot go without losing something of its folder's, null when it can: a change not committed, or a
 *  file git ignores that is nowhere else. Untracked files and submodules are asked for whatever the config says
 *  (2026-10-14): status.showUntrackedFiles=no hid a file never added, and `worktree remove` took it. `linked`: its
 *  node_modules is the board's link. What cannot be read is a throw, never a null. */
export async function treeHolds(tree, main, linked = false) {
  const entries = (
    await gitOut(tree, [
      '--no-optional-locks',
      'status',
      '--porcelain',
      '-z',
      '--untracked-files=normal',
      '--ignored=traditional',
      '--ignore-submodules=none',
    ])
  )
    .split('\0')
    .filter(entry => entry && !(linked && entry === '?? node_modules'));

  if (entries.some(entry => !entry.startsWith('!! '))) return 'changes not committed';
  const own = [];

  for (const entry of entries) {
    for await (const path of ownFiles(tree, entry.slice(3))) {
      if (await onlyThere(tree, main, path)) own.push(path);
      if (own.length > NAMED) return `files git ignores, only there: ${own.slice(0, NAMED).join(', ')} and more`;
    }
  }

  return own.length ? `files git ignores, only there: ${own.join(', ')}` : null;
}

/** Whether a folder is the tree or one in it, as the disk has it. */
function inTree(cwd, tree) {
  let real = cwd;

  try {
    real = cwd && realpathSync(cwd);
  } catch {
    // gone, or not ours to follow: as it is written
  }

  return !!real && (real === tree || real.startsWith(`${tree}/`));
}

/** Whether a chat or a drawer works in a tree: a live chat's folder, the one its claude started in or the one it has
 *  gone to since (its transcript's last), a drawer not ended. */
export const busyIn = tree =>
  [...sessions.values()].some(
    session => session.alive && [session.live?.cwd, session.cwd].some(cwd => inTree(cwd, tree)),
  ) || [...terms.values()].some(term => term.exited === null && inTree(term.cwd, tree));

/** Every process of yours and the folder it is in, by lsof (a second on a busy Mac): `[{pid, name, cwd}]`; a throw when
 *  that cannot be told. The locale is for a name with an accent, which it writes in escapes without. */
export async function processFolders() {
  const bin = findBin('lsof', 'a worktree is never removed');

  if (!bin) throw new Error('no lsof to tell which processes are in it');
  const args = ['-w', '-a', '-d', 'cwd', '-u', String(process.getuid()), '-F', 'pcn'];

  const { stdout } = await execFileP(bin, args, {
    ...{ timeout: 20_000, maxBuffer: 16e6 },
    env: { ...process.env, LC_ALL: 'en_US.UTF-8' },
  }).catch(error => {
    if (error.code === 1 && error.stdout) return error; // 1: one of them it could not read
    throw new Error(`lsof did not tell which processes are in it: ${String(error.message).split('\n')[0]}`);
  });

  const all = [];

  for (const line of stdout.split('\n')) {
    if (line[0] === 'p') all.push({ pid: Number(line.slice(1)), name: '', cwd: '' });
    else if (line[0] === 'c') all.at(-1).name = line.slice(1);
    else if (line[0] === 'n') all.at(-1).cwd = line.slice(1);
  }

  return all;
}

/** The process at work in a tree, whoever started it, in words; null for none. `ask` lists them (processFolders). */
export async function processIn(tree, ask = processFolders) {
  const one = (await ask()).find(({ cwd }) => inTree(cwd, tree));

  return one ? `a process works in it: ${one.name} (${one.pid})` : null;
}
