// What a worktree holds that its removal would lose (2026-12-26), for whatever removes one: the sweep, Stale sweep's
// button, a loop's empty tree. `git worktree remove` refuses a changed or a new file and says nothing of one git ignores:
// an .env, a local database, a folder of logs went with the folder, and nothing said so.
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gitOut } from './changes.mjs';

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
