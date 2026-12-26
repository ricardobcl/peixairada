// Stale sweep (2026-12-14): what could go, a button each — nothing goes on its own. The board alone, with git.
import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import { gitOr, gitOut, worktreesFor } from '../changes.mjs';
import { prStatus } from '../prs/status.mjs';
import { boardCwds, tildePath } from '../setup.mjs';
import { saveState, worktreesMade } from '../state.mjs';
import { killTerm } from '../terminals/spawn.mjs';
import { terms } from '../terminals/terms.mjs';
import { busyIn, processFolders, processIn, treeHolds } from '../tree-holds.mjs';
import { removeTree, unpushed } from '../worktrees.mjs';

const DAY_MS = 86_400_000;
const BRANCH_DAYS = 14; // a branch nobody committed to for this long
const SHELL_DAYS = 2; // a zsh up this long with no page on it
const REPOS_MAX = 40;

const plain = text => text.replace(/[\\`*_~<>[\]]/g, '\\$&'); // names as they are, in a report's Markdown

/** Whether `ref` is in origin's default branch as this checkout last heard it. */
const landedIn = async (main, ref, dflt) => {
  const base = (await gitOr(main, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${dflt}`]))
    ? `refs/remotes/origin/${dflt}`
    : `refs/heads/${dflt}`;

  return (await gitOr(main, ['merge-base', '--is-ancestor', `refs/heads/${ref}`, base], false)) !== false;
};

/** The PR GitHub says has this branch as its head, merged or closed. */
const prDone = (repo, branch) => {
  for (const [url, info] of prStatus) {
    if (info.refs?.head === branch && (!repo || url.toLowerCase().includes(`/${repo.toLowerCase()}/pull/`))) {
      if (info.state === 'merged' || info.state === 'closed') return { url, state: info.state };
    }
  }

  return null;
};

/** Why a tree whose work is done stays, null when nothing holds it: what is only there, commits its PR never had, a
 *  process in it. */
const treeHeld = async ({ path, main, pr }, processes = processFolders) =>
  (await treeHolds(path, main)) ||
  (pr && (await unpushed(path, pr)) ? 'commits not pushed' : null) ||
  processIn(path, processes);

/**
 * Every repo the board knows: its worktrees whose branch landed or whose PR is done, with no chat at work in them and
 * nothing in them alone (treeHolds; the others are named in the report, with why); its branches merged and untouched for
 * BRANCH_DAYS (those not merged only counted); and every zsh up for SHELL_DAYS with no page on it.
 */
export async function staleSweep(now = Date.now()) {
  const mains = new Map();

  for (const cwd of boardCwds()) {
    if (mains.size >= REPOS_MAX) break;
    if (!existsSync(cwd)) continue;
    const trees = /** @type {any} */ (await worktreesFor(cwd).catch(() => ({ error: 'unread' })));

    if (!trees.error && !mains.has(trees.main)) mains.set(trees.main, trees);
  }

  const items = [];
  const kept = []; // trees whose work is done, that hold a file nowhere else: named with it, no button
  let unmerged = 0;
  let asked = null;
  const processes = () => (asked ??= processFolders()); // listed once, and only for a tree that could go

  for (const [main, trees] of mains) {
    const repo = trees.repo?.split('/')[1] || basename(main);
    const out = new Set(trees.worktrees.map(tree => tree.branch).filter(Boolean));

    for (const tree of trees.worktrees) {
      if (tree.path === main || tree.detached || !tree.branch || busyIn(tree.path)) continue;
      const pr = prDone(trees.repo?.split('/')[1], tree.branch);
      const landed = !pr && (await landedIn(main, tree.branch, trees.dflt));

      if (!pr && !landed) continue;

      const holds = await treeHeld({ path: tree.path, main, pr: pr?.url }, processes).catch(
        error => `could not be told: ${error.message.split('\n')[0]}`,
      );

      if (holds) {
        kept.push(`- ${plain(`${tildePath(tree.path)} · ${tree.branch}`)}: ${plain(holds)}`);
        continue;
      }

      items.push({
        kind: 'tree',
        repo,
        main,
        path: tree.path,
        pr: pr?.url,
        branch: tree.branch,
        why: pr ? `its PR is ${pr.state}` : `its commits are on ${trees.dflt}`,
        said: `${tildePath(tree.path)} · ${tree.branch}`,
      });
    }

    const refs = await gitOr(
      main,
      ['for-each-ref', '--format=%(refname:short)%09%(committerdate:unix)', 'refs/heads'],
      '',
    );

    for (const line of (refs || '').split('\n').filter(Boolean)) {
      const [name, unix] = line.split('\t');
      const days = Math.floor((now - Number(unix) * 1000) / DAY_MS);

      if (!name || name === trees.dflt || out.has(name) || !(days >= BRANCH_DAYS)) continue;

      if (await landedIn(main, name, trees.dflt)) {
        items.push({
          kind: 'branch',
          repo,
          main,
          name,
          days,
          said: `${repo} · ${name}`,
          why: `merged, untouched ${days} days`,
        });
      } else unmerged++;
    }
  }

  for (const term of terms.values()) {
    if (!term.shell || term.exited !== null || term.clients?.size) continue;
    const days = Math.floor((now - Date.parse(term.startedAt)) / DAY_MS);

    if (days >= SHELL_DAYS) {
      items.push({
        kind: 'shell',
        term: term.id,
        said: `zsh in ${tildePath(term.cwd || '~')}`,
        why: `up ${days} days, no page on it`,
      });
    }
  }

  const count = kind => items.filter(item => item.kind === kind).length;

  const bits = [
    count('tree') ? `${count('tree')} worktree${count('tree') === 1 ? '' : 's'} can go` : '',
    count('branch') ? `${count('branch')} merged branch${count('branch') === 1 ? '' : 'es'}` : '',
    count('shell') ? `${count('shell')} idle shell${count('shell') === 1 ? '' : 's'}` : '',
  ].filter(Boolean);

  return {
    ok: true,
    found: items.length > 0,
    said: bits.length
      ? `${bits.join(', ')}.${unmerged ? ` ${unmerged} older branch${unmerged === 1 ? '' : 'es'} not merged, kept.` : ''}`
      : `Nothing to sweep.${unmerged ? ` ${unmerged} older branch${unmerged === 1 ? '' : 'es'} not merged, kept.` : ''}`,
    items,
    ...(kept.length && { report: `Worktrees whose work is done, kept:\n\n${kept.join('\n')}` }),
  };
}

/** One of a sweep's items done, by your hand: git's own checks stand — never --force, never -D. */
export async function sweepAct(item) {
  if (item.kind === 'tree') {
    if (busyIn(item.path)) throw new Error('a chat is at work in it now');
    const holds = await treeHeld(item);

    if (holds) throw new Error(`kept: ${holds}`);
    await removeTree(item.main, item.path);

    if (worktreesMade[item.path]) {
      delete worktreesMade[item.path];
      saveState();
    }

    return 'removed';
  }

  if (item.kind === 'branch') {
    await gitOut(item.main, ['branch', '-d', '--', item.name]);
    return 'deleted';
  }

  if (item.kind === 'shell') {
    const term = terms.get(item.term);

    if (!term || term.exited !== null) return 'gone already';
    if (term.clients?.size) throw new Error('a page has it open now');
    killTerm(term);
    return 'ended';
  }

  throw new Error('not an item of a sweep');
}
