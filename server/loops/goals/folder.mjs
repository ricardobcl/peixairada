// Where a PR's repo is on this Mac (2026-12-14): the first of the board's folders that is a checkout of it,
// else one under its roots.
import { checkoutOf, rootFolders } from '../../folders.mjs';
import { ghRepoOf } from '../../repos.mjs';
import { boardCwds } from '../../setup.mjs';

/** Every checkout under the board's roots, by its folder's name. */
export const checkouts = () => new Map(rootFolders().map(folder => [folder.cwd.split('/').at(-1), folder.cwd]));

/** The checkout of `{ owner, name }` here, or null. A worktree's own folder is its repo's, never the tree's. */
export function checkoutHere({ owner, name }) {
  const alike = (left, right) => left?.toLowerCase() === right?.toLowerCase(); // GitHub's names ignore case
  const named = rootFolders().filter(folder => alike(folder.cwd.split('/').at(-1), name)); // no chat in it yet

  for (const cwd of [...boardCwds(), ...named.map(folder => folder.cwd)]) {
    if (cwd.includes('/.claude/worktrees/')) continue;
    const repo = ghRepoOf(cwd);

    if (alike(repo?.owner, owner) && alike(repo.name, name)) return checkoutOf(cwd) || cwd;
  }

  return null;
}
