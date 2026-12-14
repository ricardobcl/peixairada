// Where a PR's repo is on this Mac (2026-12-14): the first of the board's folders that is a checkout of it,
// else one under its roots.
import { checkoutOf, rootFolders } from '../../folders.mjs';
import { ghRepoOf } from '../../repos.mjs';
import { boardCwds } from '../../setup.mjs';

/** The checkout of `{ owner, name }` here, or null. A worktree's own folder is its repo's, never the tree's. */
export function checkoutHere({ owner, name }) {
  const named = rootFolders().filter(folder => folder.cwd.endsWith(`/${name}`)); // no chat in it yet

  for (const cwd of [...boardCwds(), ...named.map(folder => folder.cwd)]) {
    if (cwd.includes('/.claude/worktrees/')) continue;
    const repo = ghRepoOf(cwd);

    if (repo?.owner === owner && repo.name === name) return checkoutOf(cwd) || cwd;
  }

  return null;
}
