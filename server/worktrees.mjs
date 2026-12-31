// The editor at a branch (2026-10-13): a working tree per branch — found, made, made again, swept once its PR
// is done.
import { appendFileSync, existsSync, lstatSync, realpathSync, unlinkSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { CLAUDE_DIR, inClaudeDir, STATE_FILE } from './env.mjs';
import {
  baseOk,
  branchNameOk,
  GIT_NET,
  gitOr,
  gitOut,
  goneSay,
  originDefault,
  parseWorktrees,
  prAsked,
  worktreesFor,
  WT_ASK_MS,
} from './changes.mjs';
import { gitTopOf, headAt } from './drift.mjs';
import { privateDir } from './key.mjs';
import { prKey } from './prs/mentions.mjs';
import { prStatus, queuePr } from './prs/status.mjs';
import { ghRepoOf } from './repos.mjs';
import { statusOf } from './sessions.mjs';
import { tildePath } from './setup.mjs';
import { saveState, sessions, titles, worktreesMade } from './state.mjs';
import { terms } from './terminals/terms.mjs';
import { busyIn, processIn, treeHolds } from './tree-holds.mjs';

// ---- the editor at a branch: a working tree per branch (2026-10-13) -------------------------------------------------
// A PR's branch on disk without moving the branch under the chats of the folder: the tree that has it already — the
// folder itself, a worktree — else a new one inside the repo, `<repo>/.claude/worktrees/<slug>` (where Claude Code's
// --worktree puts its own: the repo's colour, its named projects and VS Code Web's trust of it reach there). A
// branch of origin's is checked out tracking it; a fork's PR, or one asked for review only, is detached at its head —
// nothing to push to, and never "already checked out". Nothing is installed, and node_modules is no link: Node finds the
// checkout's up the folders, and an npm ci in the tree emptied what a link pointed at (2026-12-31). The trees made here are the state file's `worktrees`; only they are ever removed.
// A fork's PR is a stranger's code, and its tree is made outside the repo (2026-11-06): in the state folder's `reviews`,
// where no trust given to the repo or a folder above it — VS Code Web's, whose workspace runs a folder's tasks and
// settings once trusted — reaches it. Nor does the repo's own hook run on a tree made to be read: it may run a file of
// the tree, which is the PR's there.
export const REVIEWS_DIR = join(dirname(STATE_FILE), 'reviews');

const wtSlug = branch =>
  String(branch)
    .replace(/[^\w.-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80) || 'wt';

// What git has to make a tree or remove one: a checkout, the repo's own hook, or a node_modules of some 20 000 files a
// second to delete. Cut off at gitOut's 20 s, a removal left half a tree, kept for good as changed (2026-12-26).
const TREE_MS = 10 * 60_000;

const NO_HOOKS = ['-c', 'core.hooksPath=/dev/null'];

/** `git worktree add` with `args`, the tree at `path` on `branch` (null: detached). A no of git's is thrown, unless the
 *  tree is there and whole all the same: its post-checkout hook failed or was cut off, and the tree is as good as made. */
async function addTree(main, path, branch, args, config = []) {
  try {
    await gitOut(main, [...config, 'worktree', 'add', '--quiet', ...args], { timeout: TREE_MS });
  } catch (error) {
    const listed = parseWorktrees(await gitOr(main, ['worktree', 'list', '--porcelain'], ''));
    const made = listed.some(tree => tree.path === path && !tree.prunable && tree.branch === branch);
    const st = made && (await gitOr(path, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=no']));

    if (typeof st !== 'string' || /^(?:D|.D)/m.test(st)) throw error; // not there, or half checked out

    console.error(`[peixairada] worktree ${tildePath(path)} made, though git said: ${gitSaid(error)}`);
  }
}

/** `git worktree remove`, never --force: git's own check reads the config, so it is told to see files never added. */
export const removeTree = (repo, path) =>
  gitOut(repo, ['-c', 'status.showUntrackedFiles=normal', 'worktree', 'remove', path], { timeout: TREE_MS });

/** What git said of a failure, its first line. */
const gitSaid = error =>
  String(error.stderr || error.message)
    .trim()
    .split('\n')[0];

/** Where a branch nobody named a base for starts, a full ref: the default branch as this checkout has it, where that is
 *  ahead of origin's (its own commits not pushed yet), else as origin's was last fetched. */
async function defaultStart(repo, dflt) {
  const here = `refs/heads/${dflt}`;
  const there = `refs/remotes/origin/${dflt}`;

  const [hasHere, hasThere] = await Promise.all(
    [here, there].map(ref => gitOr(repo, ['rev-parse', '--verify', '--quiet', ref])),
  );

  if (!hasThere) return hasHere ? here : 'HEAD';
  if (!hasHere || hasHere === hasThere) return there;
  const ahead = (await gitOr(repo, ['merge-base', '--is-ancestor', there, here], false)) !== false;

  return ahead ? here : there;
}

/** What a PR's branch as it is here lacks of the PR's, said for the page, or null: somebody pushed to it since. With
 *  `forward`, a branch out in no tree is brought up to origin's where it is only behind (git refuses any other). One out
 *  in a tree is only told of, and origin asked only when GitHub's last answer is not in it. */
async function prBehind(main, branch, refs, forward = false) {
  const tip = `refs/heads/${branch}`;
  const there = `refs/remotes/origin/${branch}`;
  const known = refs?.headOid;
  const quiet = ['fetch', '--quiet', '--no-tags', '--no-write-fetch-head'];
  const has = async oid => (await gitOr(main, ['merge-base', '--is-ancestor', oid, tip], false)) !== false;

  if (!forward && known && (await has(known))) return null;

  const theirs = await gitOut(main, ['ls-remote', '--heads', 'origin', tip], { ...GIT_NET, timeout: WT_ASK_MS }).then(
    listing =>
      listing
        .split('\n')
        .find(line => line.endsWith(`\t${tip}`))
        ?.split('\t')[0],
    // no answer: GitHub's own, which says something only of a commit that never came here
    async () => ((await gitOr(main, ['cat-file', '-e', `${known}^{commit}`], false)) === false ? known : null),
  );

  if (!theirs || (await has(theirs))) return null;

  try {
    await gitOut(main, [...quiet, 'origin', `+${tip}:${there}`], GIT_NET);
  } catch (error) {
    return `The PR has commits ${branch} here has not, and they could not be fetched: ${gitSaid(error)}`;
  }

  if (forward && (await gitOr(main, [...quiet, '.', `${there}:${tip}`], false)) !== false) return null;
  const [here, away] = (await gitOut(main, ['rev-list', '--left-right', '--count', `${tip}...${there}`])).split('\t');
  const commits = count => `${Number(count)} commit${Number(count) === 1 ? '' : 's'}`;

  if (!Number(away)) return null;
  return Number(here)
    ? `${branch} here and the PR went different ways: ${commits(here)} only here, ${commits(away)} only there`
    : `${branch} here is ${commits(away)} behind the PR: pull to have ${Number(away) === 1 ? 'it' : 'them'}`;
}

const wtAsking = new Map(); // one making per repo and branch at a time: a second ask waits for the first's tree

export async function ensureWorktree({
  cwd,
  pr = null,
  branch = null,
  detach = false,
  fresh = false,
  share = false,
  base = null,
}) {
  const trees = await worktreesFor(cwd);

  if (trees.error) return { code: 409, error: trees.error };

  let want = null;
  let refs = null;

  if (pr) {
    want = prAsked(pr, trees.main);
    if (!want) return { code: 400, error: 'which PR? — its number or URL' };

    if (!want.mine) {
      return { code: 409, error: `that PR is not in this checkout's repo${trees.repo ? ` (${trees.repo})` : ''}` };
    }

    refs = prStatus.get(want.url)?.refs || null;
    if (!refs && !detach) return { code: 409, error: 'its branch is not known yet — GitHub has not answered for it' };
    branch = refs?.head ?? null;
    if (refs?.fork) detach = true; // a fork's branch name means nothing here
  }

  if (!pr && (!branch || detach)) return { code: 400, error: detach ? 'detached at what? — a PR' : 'which branch?' };

  if (branch && !(await branchNameOk(trees.main, branch))) {
    return { code: 400, error: `${branch} is not a branch name the board makes` };
  }

  if (base !== null && !(await baseOk(trees.main, base))) {
    return { code: 400, error: `${base} is not a branch here to start from` };
  }

  if (!detach) {
    const existing = trees.worktrees.find(tree => tree.branch === branch);

    // a new chat's branch (fresh) out in a tree already: that tree is shared only when asked for — the page said so first
    if (existing && fresh && !share) {
      return {
        code: 409,
        error: `${branch} is out in ${tildePath(existing.path)} already — a chat there shares its files`,
        path: existing.path,
        out: true,
      };
    }

    if (existing) {
      const behind = want && (await prBehind(trees.main, branch, refs));

      return {
        path: existing.path,
        branch,
        made: false,
        here: existing.path === trees.here,
        ...(behind && { behind }),
      };
    }

    const gone = goneSay(branch, trees);

    if (gone) return { code: 409, error: gone };
  }

  const key = `${trees.main}\0${detach ? `pr-${want?.n}` : branch}`;

  if (wtAsking.has(key)) return wtAsking.get(key);
  const making = makeWorktree(trees, { want, refs, branch, detach, fresh, base }).finally(() => wtAsking.delete(key));

  wtAsking.set(key, making);
  return making;
}

async function makeWorktree(trees, { want, refs, branch, detach, fresh, base = null }) {
  const main = trees.main;

  const fail = (error, what) => ({
    code: 500,
    error: `${what}: ${gitSaid(error)}`,
  });

  if (inClaudeDir(join(main, '.claude', 'worktrees'))) {
    return {
      code: 409,
      error: `a tree here would be under ${tildePath(CLAUDE_DIR)}, Claude Code's — the board writes nothing there`,
    };
  } // a repo at ~/.claude or ~ (2026-10-14)

  let oid = null;
  let start = [];
  let unasked = false;
  let behind = null;

  if (detach) {
    oid = refs?.headOid;

    if (!oid || (await gitOr(main, ['cat-file', '-e', `${oid}^{commit}`], false)) === false) {
      try {
        // its head into the object store alone, as a PR's diff does
        const ls = await gitOut(main, ['ls-remote', 'origin', `refs/pull/${want.n}/head`], GIT_NET);

        oid = ls.split('\t')[0].trim();
        if (!oid) return { code: 409, error: `origin has no PR #${want.n}` };

        if ((await gitOr(main, ['cat-file', '-e', `${oid}^{commit}`], false)) === false) {
          await gitOut(
            main,
            [
              'fetch',
              '--quiet',
              '--no-tags',
              '--no-write-fetch-head',
              '--refmap=',
              'origin',
              `refs/pull/${want.n}/head`,
            ],
            GIT_NET,
          );
        }
      } catch (error) {
        return fail(error, `could not fetch PR #${want.n}`);
      }
    }

    const existing = trees.worktrees.find(tree => tree.detached && tree.head === oid);

    if (existing) {
      return { path: existing.path, branch: null, made: false, detached: true, here: existing.path === trees.here };
    }

    start = ['--detach', null, oid];
  } else if (await gitOr(main, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])) {
    start = [null, branch]; // a branch of this repo's, checked out nowhere
    if (want) behind = await prBehind(main, branch, refs, true);
  } else {
    // A new chat's branch (2026-11-04): origin is asked only whether it has the name, WT_ASK_MS at most. One that does not
    // answer costs that and no more, and the branch is new, from what is here; one that does keeps its minute for a fetch.
    const there =
      !fresh ||
      ((await gitOr(main, ['remote', 'get-url', 'origin'], false)) &&
        (await gitOut(main, ['ls-remote', '--heads', 'origin', `refs/heads/${branch}`], {
          ...GIT_NET,
          timeout: WT_ASK_MS,
        }).then(
          listing => listing.split('\n').some(line => line.endsWith(`\trefs/heads/${branch}`)),
          () => null,
        )));

    unasked = there === null;

    if (there) {
      try {
        await gitOut(
          main,
          [
            'fetch',
            '--quiet',
            '--no-tags',
            '--no-write-fetch-head',
            'origin',
            `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
          ],
          GIT_NET,
        );

        start = ['--track', '-b', branch, null, `refs/remotes/origin/${branch}`];
      } catch (error) {
        if (!fresh) return fail(error, `no branch ${branch} here, nor on origin`);
      }
    }

    if (!start.length) {
      // a new branch (a new chat on one): from the base asked for (2026-10-28; origin's as origin has it now), else from the
      // default branch, this checkout's or origin's as origin has it now (defaultStart) — tracking nothing yet
      const theirs = base ? /^refs\/remotes\/origin\/(.+)$/.exec(base)?.[1] : trees.dflt;

      if (theirs && !unasked) {
        try {
          await gitOut(
            main,
            [
              'fetch',
              '--quiet',
              '--no-tags',
              '--no-write-fetch-head',
              'origin',
              `+refs/heads/${theirs}:refs/remotes/origin/${theirs}`,
            ],
            GIT_NET,
          );
        } catch {
          // offline, or origin refused: from origin's branch as last fetched, else HEAD
        }
      }

      start = ['--no-track', '-b', branch, null, base || (await defaultStart(main, trees.dflt))];
    }
  }

  const stranger = !!(detach && refs?.fork);
  let dir = join(main, '.claude', 'worktrees');

  if (stranger) {
    try {
      dir = realpathSync(privateDir(REVIEWS_DIR));
    } catch (error) {
      return { code: 500, error: error.message };
    }
  }

  const slug = wtSlug(stranger ? `${basename(main)}-pr-${want.n}` : detach ? `pr-${want.n}` : branch);
  let path = join(dir, slug);

  for (let suffix = 2; existsSync(path); suffix++) path = join(dir, `${slug}-${suffix}`);

  try {
    await addTree(
      main,
      path,
      detach ? null : branch,
      start.map(arg => arg ?? path),
      detach ? NO_HOOKS : [],
    );
  } catch (error) {
    return fail(error, 'git worktree add failed');
  }

  await treeMade(main, path, {
    branch: detach ? null : branch,
    pr: want?.url ?? null,
    ...(want && { prState: prStatus.get(want.url)?.state ?? null }),
  });

  console.log(`[peixairada] worktree ${tildePath(path)} made for ${detach ? `PR #${want.n}, detached` : branch}`);
  return {
    path,
    branch: detach ? null : branch,
    made: true,
    detached: !!detach,
    here: false,
    ...(behind && { behind }),
    ...(unasked && { unasked: true, from: start.at(-1) }),
  };
}

/** A tree just added: out of the repo's own status where no ignore file says so already (the repo's info/exclude, never
 *  a tracked file), and in the state file's `worktrees` — the only trees the sweep ever removes. */
async function treeMade(main, path, rec) {
  if (path.startsWith(`${main}/`) && (await gitOr(main, ['check-ignore', '-q', path], false)) === false) {
    try {
      appendFileSync(
        join(
          await gitOr(main, ['rev-parse', '--git-common-dir']).then(commonDir => resolve(main, commonDir)),
          'info',
          'exclude',
        ),
        '\n/.claude/worktrees/\n',
      );
    } catch (error) {
      console.error(`[peixairada] worktree ${tildePath(path)}: not kept out of the repo's status — ${error.message}`);
    }
  }

  worktreesMade[path] = {
    repo: main,
    ...rec,
    head: await gitOr(path, ['rev-parse', 'HEAD']),
    at: new Date().toISOString(),
  };

  saveState();
}

/** A chat's worktree made again at its own path, for its resume (2026-10-19; folderBack's `tree`) — removed by the sweep
 *  once its PR merged, by worktree.sh done, by hand. On the chat's branch as this checkout has it, else origin's as last
 *  fetched (no network), else made anew from the default branch — this checkout's or origin's, whichever is ahead: a
 *  branch deleted once its work landed, on a main here that origin has not got yet —; detached there for a chat that
 *  was. Its branch out in another tree is that tree: the chat resumes there. Its own path deleted by hand, which git
 *  still holds, is taken back (`--force`, for that path: the branch is checked first). Made by the board, the sweep
 *  removes it as any other. */
export async function restoreTree(path, said) {
  const repo = path.slice(0, path.lastIndexOf('/.claude/worktrees/'));
  const trees = await worktreesFor(repo);

  if (trees.error) return { code: 409, error: trees.error };

  if (inClaudeDir(path)) {
    return {
      code: 409,
      error: `${tildePath(path)} is under ${tildePath(CLAUDE_DIR)}, Claude Code's — the board writes nothing there`,
    };
  }

  const branch = said && said !== 'HEAD' && (await branchNameOk(trees.main, said)) ? said : null;
  const out = branch && trees.worktrees.find(tree => tree.branch === branch);

  if (out) return { path: out.path, branch, made: false };
  let real = path;

  // as git names its trees
  try {
    real = join(realpathSync(repo), relative(repo, path));
  } catch {
    // no repo there to resolve: the path as given
  }

  const mine = trees.gone.find(tree => tree.path === real || tree.path === path);
  const held = branch && trees.gone.find(tree => tree.branch === branch && tree !== mine);

  if (held) return { code: 409, error: goneSay(branch, { gone: [held] }) };
  const key = `${trees.main}\0${branch || real}`; // ensureWorktree's for a branch: one making of it at a time

  if (wtAsking.has(key)) return wtAsking.get(key);

  const making = (async () => {
    const has = ref => gitOr(trees.main, ['rev-parse', '--verify', '--quiet', ref]);
    let start;

    if (branch && (await has(`refs/heads/${branch}`))) start = [real, branch];
    else if (branch && (await has(`refs/remotes/origin/${branch}`))) {
      start = ['--track', '-b', branch, real, `refs/remotes/origin/${branch}`];
    } else {
      const from = await defaultStart(trees.main, trees.dflt);

      start = branch ? ['--no-track', '-b', branch, real, from] : ['--detach', real, from];
    }

    try {
      await addTree(trees.main, real, branch, [...(mine ? ['--force'] : []), ...start]);
    } catch (error) {
      return {
        code: 500,
        error: `git worktree add failed: ${gitSaid(error)}`,
      };
    }

    await treeMade(trees.main, real, { branch, pr: null });
    return { path: real, branch, made: true };
  })().finally(() => wtAsking.delete(key));

  wtAsking.set(key, making);
  return making;
}

/** The work tree a path is in (gitTopOf), real — as git names the trees it lists. */
export const treeOf = path => {
  const top = gitTopOf(path);

  try {
    return top && realpathSync(top);
  } catch {
    return null;
  }
};

/** Whether a tree has commits that are on no branch of a remote's, nor in its PR's as GitHub has it: a PR merged by squash
 *  or rebase puts others on main, and its own branch is gone from origin, and from here once a fetch prunes, while GitHub
 *  keeps the PR's head (2026-12-26). A head this checkout never had tells nothing: they count as not pushed. */
export async function unpushed(path, pr) {
  const past = (...tips) => gitOr(path, ['rev-list', '--max-count=1', 'HEAD', '--not', '--remotes', ...tips], 'x');
  const head = pr && prStatus.get(pr)?.refs?.headOid;

  return !!(await past()) && !(head && !(await past(head)));
}

/** Why a tree the board made stays — null when nothing holds it: a chat or a drawer in it, another branch out in it
 *  than the one it was made for (or, detached, another commit — 2026-10-14: a `git switch -c` there after the merge is
 *  new work), a change not committed or a file only there (treeHolds), a commit no remote has (beyond the one it was
 *  made at), a process in it, asked last: that takes a second. */
async function keepWorktree(path, rec) {
  if (busyIn(path)) return 'a chat or a drawer is in it';

  const on = await gitOr(path, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  const head = await gitOr(path, ['rev-parse', 'HEAD']);

  if (rec.branch ? on !== rec.branch : on !== null || head !== rec.head) {
    return `it is on ${on || head?.slice(0, 7)} now`;
  }

  const holds = await treeHolds(path, rec.repo, rec.linked);

  if (holds) return holds;

  if (head !== rec.head && (await unpushed(path, rec.pr))) return 'commits not pushed';

  return processIn(path);
}

/** The PR opened from a new branch's tree (2026-10-13): its repo's, headed by that branch, not a fork's — open, or opened
 *  since the tree was made (a branch name used again: the PR merged under it long ago is not this tree's). The newest. */
function prOfBranch(rec) {
  const own = ghRepoOf(rec.repo);

  if (!own) return null;

  const pre = prKey(own.owner, own.name, '');
  const made = Date.parse(rec.at) || 0;

  let best = null;

  for (const [url, pr] of prStatus) {
    if (!url.startsWith(pre) || pr.refs?.head !== rec.branch || pr.refs.fork || !pr.state) continue;
    if ((pr.state === 'merged' || pr.state === 'closed') && !(Date.parse(pr.created) >= made)) continue;
    if (!best || (Date.parse(pr.created) || 0) > (Date.parse(best[1].created) || 0)) best = [url, pr];
  }

  return best?.[0] ?? null;
}

/** Whether a new branch's tree has commits since it was made, all of them on origin's default branch now — merged with
 *  no PR the board knows of, or fast-forwarded — as this checkout last fetched it; and one of them at least its own
 *  (2026-10-14): a tree only brought up to origin's branch by a pull has nothing done in it, and stays. */
async function landed(path, rec) {
  const head = await gitOr(path, ['rev-parse', 'HEAD']);

  if (!head || head === rec.head) return false;

  if (
    (await gitOr(
      path,
      ['merge-base', '--is-ancestor', 'HEAD', `refs/remotes/origin/${await originDefault(rec.repo)}`],
      false,
    )) === false
  ) {
    return false;
  }

  const mine = await ownCommits(path);
  const since = (await gitOr(path, ['rev-list', `${rec.head}..HEAD`], '')).split('\n');

  return since.some(commit => mine.has(commit));
}

/** The commits made in a tree, as its HEAD's reflog says them: a commit (an amend too), a cherry-pick, a revert, a merge
 *  made, a rebase's picks — never a pull or a merge that fast-forwarded, a reset, a checkout. No reflog: none. */
const OWN_MOVE = /^(commit|cherry-pick|revert)\b|\((pick|reword|edit|squash|fixup)\): |: Merge made by /;

async function ownCommits(path) {
  const lines = (await gitOr(path, ['reflog', '--format=%H %gs', 'HEAD'], '')).split('\n');

  return new Set(
    lines
      .map(line => [line.slice(0, line.indexOf(' ')), line.slice(line.indexOf(' ') + 1)])
      .filter(([, gs]) => OWN_MOVE.test(gs))
      .map(([commit]) => commit),
  );
}

/** The trees the board made, removed once their work is done — a PR's merged or closed; a new branch's (2026-10-13) by
 *  the PR opened from it (`prOfBranch`, kept as its `pr`), else once its commits are on origin's default branch — with
 *  `git worktree remove`, never --force, so git itself refuses anything with work in it, and only when nothing holds
 *  them (keepWorktree). A new branch's tree with nothing done in it stays. A tree gone by hand is forgotten. A tree made
 *  for a PR merged or closed already (2026-10-14: Editor ▾ on any PR row), or before GitHub said, is a look at it: only
 *  a merge or a close after the sweep has seen the PR open counts (`prState`). */
export const WT_SWEEP_MS = Number(process.env.WT_SWEEP_MS || 10 * 60_000);
export let wtSweptAt = 0;
let wtSweeping = false;
const keptSaid = new Map(); // a tree whose work is done and stays → why, as last logged: once, not at every sweep

export async function sweepWorktrees() {
  if (wtSweeping) return [];
  wtSweeping = true;
  wtSweptAt = Date.now();
  const gone = [];
  let changed = false;

  const drop = async (path, rec, why) => {
    try {
      const kept = await keepWorktree(path, rec).catch(gitSaid); // what cannot be told is a reason too

      if (kept) {
        if (keptSaid.get(path) !== kept) {
          console.log(`[peixairada] worktree ${tildePath(path)} kept, though ${why}: ${kept}`);
        }

        keptSaid.set(path, kept);
        return;
      }

      // a tree of before 2026-12-31 may have a link
      if (rec.linked) {
        try {
          if (lstatSync(join(path, 'node_modules')).isSymbolicLink()) unlinkSync(join(path, 'node_modules'));
        } catch {
          // no node_modules there: nothing to unlink
        }
      }

      await removeTree(rec.repo, path);
      delete worktreesMade[path];
      keptSaid.delete(path);
      changed = true;
      gone.push(path);
      console.log(`[peixairada] worktree ${tildePath(path)} removed — ${why}, nothing in it`);
    } catch (error) {
      console.error(`[peixairada] worktree ${tildePath(path)} kept: ${gitSaid(error)}`);
    }
  };

  try {
    for (const [path, rec] of Object.entries(worktreesMade)) {
      if (!existsSync(path)) {
        delete worktreesMade[path];
        changed = true;
        continue;
      }

      if (!rec.pr && rec.branch) {
        const url = prOfBranch(rec);

        if (url) {
          rec.pr = url;
          changed = true;
        } else {
          if (await landed(path, rec).catch(() => false)) {
            await drop(path, rec, 'its commits are on origin’s default branch');
          }

          continue;
        }
      }

      if (!rec.pr) continue;
      const st = prStatus.get(rec.pr)?.state;

      if (!st) {
        queuePr(rec.pr);
        continue;
      } // asked about: the chat that named it may be gone

      if (st === 'merged' || st === 'closed') {
        if (rec.prState === undefined || rec.prState === 'open' || rec.prState === 'draft') {
          await drop(path, rec, `its PR is ${st}`);
        }
      } else if (rec.prState !== st) {
        rec.prState = st;
        changed = true;
      } // open: a merge or a close from now on is its end
    }
  } finally {
    wtSweeping = false;
    if (changed) saveState();
  }

  return gone;
}

/** Whether this chat's folder may have its branch switched to `branch` — never by the board: the switch is typed
 *  into the chat's zsh, unrun, and offered only when no other chat works in that tree, this one is not mid-turn,
 *  nothing is uncommitted and no merge or rebase is under way. `why` says what stands in the way. */
export async function switchGuard(session, branch) {
  const cwd = session.live?.cwd || session.cwd;
  const tree = treeOf(cwd);
  const why = [];

  if (!tree || !headAt(tree)) return { ok: false, why: ['its folder is not a git checkout'] };
  if (headAt(tree) === branch) return { ok: false, why: [`it is on ${branch} already`] };

  const elsewhere = parseWorktrees(await gitOut(tree, ['worktree', 'list', '--porcelain'])).find(
    worktree => worktree.branch === branch,
  );

  if (elsewhere) why.push(`${branch} is out in ${basename(elsewhere.path)} — open that instead`); // git would refuse it
  if (statusOf(session) === 'working') why.push('this chat is mid-turn');
  const name = chat => titles[chat.id] || chat.customTitle || chat.title || 'a chat';

  const others = [...sessions.values()].filter(
    other => other.id !== session.id && treeOf(other.live?.cwd || other.cwd) === tree,
  );

  const live = others.filter(other => other.alive);
  const recent = others.filter(other => !other.alive && Date.now() - Date.parse(other.lastActivity || 0) < 86_400_000);

  if (live.length) {
    why.push(
      `another chat works here — ${live.slice(0, 2).map(name).join(', ')}${live.length > 2 ? ` and ${live.length - 2} more` : ''}`,
    );
  } else if (recent.length) why.push(`another chat was here today — ${name(recent[0])}`);

  if (
    [...terms.values()].some(term => term.exited === null && term.sessionId !== session.id && treeOf(term.cwd) === tree)
  ) {
    why.push('another chat’s drawer is open here');
  }

  const dirty = (await gitOut(tree, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=no']))
    .split('\n')
    .filter(Boolean).length; // no index written back (2026-10-14)

  if (dirty) why.push(`${dirty} file${dirty === 1 ? ' is' : 's are'} not committed`);
  const gd = await gitOr(tree, ['rev-parse', '--absolute-git-dir']);

  if (
    gd &&
    ['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD', 'REVERT_HEAD'].some(file =>
      existsSync(join(gd, file)),
    )
  ) {
    why.push('a merge or a rebase is under way');
  }

  return { ok: !why.length, why, branch, tree };
}
