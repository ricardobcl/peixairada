// What a path in a chat's words is. Claude names a file by its name, by the end of its path, from a folder it has left
// since, or on a branch that is out nowhere: joined to the chat's folder, half of them led to nothing. So the page asks
// for all the paths of a reply at once, and each is one file, several, a folder, a file on a branch alone, or nothing.
// Looked for in the chat's folder, its repo's, the files the chat touched, by its ending in the repo's list of files, in
// the repos beside it, and then on the branches. A repo's list is read by git and kept a while; a disk or a repo that is
// slow holds nothing up: what is not known by WAIT_MS is said to be `late`, and asked for again.
import { readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { findBin } from './bins.mjs';
import { gitOut } from './changes.mjs';
import { gitTopOf } from './drift.mjs';
import { foldersIn } from './folders.mjs';
import { prStatus } from './prs/status.mjs';
import { claudeTrusts } from './terminals/launchers.mjs';

const WAIT_MS = Number(process.env.PATHS_WAIT_MS || 1200);
const LIST_MS = Number(process.env.PATHS_LIST_MS || 10_000); // a repo's list of files is read again after this
const LISTS_MAX = 8; // the repos whose list is kept
const FILES_MAX = 400_000; // the files of one
const WORDS_MAX = 2000;
const SEVERAL_MAX = 12;
const REFS_MAX = 40;
const BESIDE_MAX = 80; // the folders beside the repo looked into

// ---- a repo's files ---------------------------------------------------------------------------------------------
/** @typedef {{ files: Map<string, string[]>, folders: Map<string, string[]> }} RepoList by the last name of each */
/** @type {Map<string, { at: number, list: RepoList | null, asking: Promise<RepoList | null> | null }>} */
const lists = new Map();

const under = (names, path) => {
  const name = basename(path);
  const had = names.get(name);

  if (had) had.push(path);
  else names.set(name, [path]);
};

/** A repo's files, tracked or new, and their folders, each by its name. */
export function listOf(text) {
  const files = new Map();
  const folders = new Map();
  const seen = new Set();
  let count = 0;

  for (const path of text.split('\0')) {
    if (!path || ++count > FILES_MAX) continue;
    under(files, path);

    for (let dir = dirname(path); dir !== '.' && !seen.has(dir); dir = dirname(dir)) {
      seen.add(dir);
      under(folders, dir);
    }
  }

  return { files, folders };
}

function repoList(root) {
  const had = lists.get(root) || { at: 0, list: null, asking: null };

  lists.delete(root); // the last asked for is the last to go
  lists.set(root, had);
  if (lists.size > LISTS_MAX) lists.delete(lists.keys().next().value);
  if (had.list && Date.now() - had.at < LIST_MS) return Promise.resolve(had.list);

  // a repo's own config can name a command git runs as it reads the index, or fetches by: neither is wanted for a list
  had.asking ||= gitOut(
    root,
    ['-c', 'core.fsmonitor=false', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { maxBuffer: 128e6, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } },
  )
    .then(listOf)
    .catch(() => null) // no git, or one that failed: the paths are looked for on the disk alone
    .then(list => Object.assign(had, { at: Date.now(), list, asking: null }).list);

  return had.asking;
}

// ---- where a chat's files are -------------------------------------------------------------------------------------
/** The checkout a worktree was made from, or `top` itself. */
export function mainOf(top) {
  try {
    return /^gitdir:\s*(\/.+)\/\.git\/worktrees\/[^/]+\s*$/m.exec(readFileSync(join(top, '.git'), 'utf8'))?.[1] || top;
  } catch {
    return top; // its .git is a folder
  }
}

const inside = (path, dir) => path === dir || path.startsWith(dir === '/' ? dir : `${dir}/`);
const TREE = /^\.claude\/worktrees\/[^/]+(?:\/|$)/;

/** The repo a chat runs in: its checkout, the one that was made from, and a file's place in whichever tree has it. */
function repoOf(cwd) {
  const top = gitTopOf(cwd);

  if (!top) return null;
  const main = mainOf(top);

  const placeIn = path => {
    if (top !== main && inside(path, top)) return relative(top, path);
    return inside(path, main) ? relative(main, path).replace(TREE, '') : null;
  };

  return { top, main, placeIn };
}

/** Which of these files and folders git lists in the chat's repo, or in the checkout that was made from: its code, more
 *  than something made for you. None known in time is none. */
export async function inRepo(session, paths) {
  const repo = session.cwd && repoOf(session.cwd);
  const list = repo && (await inTime(repoList(repo.top), Date.now() + WAIT_MS));

  const listed = path => {
    const place = repo.placeIn(path);
    const under = names => names.get(basename(place))?.includes(place);

    return place === '' || (!!place && !!(under(list.files) || under(list.folders)));
  };

  return new Set(list ? paths.filter(listed) : []);
}

/** The files a chat read or wrote, the last first (noteFile, transcript/fold.mjs). */
const touchedBy = session => [...session.touched.keys()].reverse();

/** Within the time left, or null: what is slow answers the next ask. */
const inTime = (promise, until) => {
  let timer;

  return Promise.race([
    promise,
    new Promise(res => {
      timer = setTimeout(() => res(undefined), Math.max(0, until - Date.now()));
    }),
  ]).finally(() => clearTimeout(timer));
};

/** What is on the disk at a path: `file`, `folder` or null, each path looked at once an ask. */
function diskEyes() {
  const seen = new Map();

  return path => {
    let said = seen.get(path);

    if (!said) {
      said = stat(path).then(
        found => (found.isFile() ? 'file' : found.isDirectory() ? 'folder' : null),
        () => null,
      );

      seen.set(path, said);
    }

    return said;
  };
}

// ---- on a branch alone ----------------------------------------------------------------------------------------------
/** The branches a file may be on, the chat's own first, then the last ones moved. */
async function branchesFor(session, root) {
  const own = [
    session.gitBranch,
    ...(session.branches || []).map(branch => branch.name).reverse(),
    ...session.prs.map(pr => prStatus.get(pr.url)?.refs?.head),
  ].filter(name => name && name !== 'HEAD');

  const all = await gitOut(root, [
    'for-each-ref',
    '--sort=-committerdate',
    `--count=${REFS_MAX * 5}`,
    '--format=%(refname:short)',
    'refs/heads',
    'refs/remotes/origin',
  ]);

  const have = all.split('\n').filter(name => name && name !== 'origin' && name !== 'origin/HEAD');
  const first = own.flatMap(name => [name, `origin/${name}`]).filter(name => have.includes(name));

  return [...new Set([...first, ...have])].slice(0, REFS_MAX);
}

/** Which of `asked`, each a list of paths from the repo's top, are a file on a branch: `{ ref, path }`, or null. */
async function onBranches(session, root, asked) {
  const git = findBin('git', 'a file on a branch alone is not found');
  const refs = git ? await branchesFor(session, root) : [];

  if (!refs.length) return asked.map(() => null);

  const lines = asked.flatMap((paths, index) =>
    refs.flatMap(ref => paths.map(path => ({ index, ref, path, line: `${ref}:${path}` }))),
  );

  const out = await new Promise((res, rej) => {
    const child = execFile(
      git,
      ['-C', root, 'cat-file', '--batch-check=%(objecttype)'],
      { timeout: 20_000, maxBuffer: 32e6 },
      (error, stdout) => (error ? rej(error) : res(stdout)),
    );

    child.stdin.on('error', () => {}); // git gone mid-way: the call's own error says so
    child.stdin.end(lines.map(({ line }) => `${line}\n`).join(''));
  });

  const said = out.split('\n');
  const found = asked.map(() => null);

  lines.forEach(({ index, ref, path }, at) => {
    if (said[at] === 'blob') found[index] ||= { ref, path };
  });

  return found;
}

// ---- the answer -----------------------------------------------------------------------------------------------------
/** A word as a path: `file://` and `~` read, none for what no path could be. */
function pathIn(word) {
  let path = String(word ?? '');

  if (!path || path.length > 1024 || /[\0\n\r]/.test(path)) return null;

  if (/^file:\/\/(?:localhost)?\//i.test(path)) {
    try {
      path = decodeURIComponent(path.replace(/^file:\/\/(?:localhost)?/i, ''));
    } catch {
      return null; // a % that is no escape
    }
  }

  if (path === '~' || path.startsWith('~/')) path = homedir() + path.slice(1);
  return /[^/]/.test(path) ? path : null;
}

/**
 * What each of a chat's words is, by its place in `words`: `{ kind: 'file' | 'folder', path }`, `{ kind: 'several',
 * files: [{ path, touched }], count }`, `{ kind: 'branch', ref, path }` (where it would be in the checkout), or null.
 * `late`: some were not known in time, by place.
 */
export async function pathsOf(session, words) {
  const until = Date.now() + WAIT_MS;
  const listed = until - WAIT_MS / 3; // git's lists by then, or without them: the rest is the disk's, which may have the file
  const at = diskEyes();
  const cwd = session.cwd?.startsWith('/') ? session.cwd : null;
  const repo = cwd && repoOf(cwd);
  const touched = touchedBy(session);
  const late = new Set();
  const asked = words.slice(0, WORDS_MAX).map(pathIn);
  const bases = [...new Set([cwd, session.startedIn, repo?.top, repo?.main].filter(Boolean))];
  const list = repo && (await inTime(repoList(repo.top), listed));
  const listLate = list === undefined;

  // the repos the chat touched and is not in: their lists, for a file named by its end. Only those you told Claude Code
  // you trust: Claude reads a file in a folder just unpacked too, and git there does as that folder's config says
  const others = [...new Set(touched.slice(0, 400).map(path => gitTopOf(dirname(path))))]
    .filter(top => top && top !== repo?.top && top !== repo?.main && mainOf(top) !== repo?.main && claudeTrusts(top))
    .slice(0, 3);

  const otherLists = await Promise.all(others.map(async top => [top, await inTime(repoList(top), listed)]));

  /** The one the chat worked on, where the same file is in another tree of the repo than the one it stands in. */
  const inItsTree = async path => {
    const place = !touched.includes(path) && repo?.placeIn(path);
    const other = place && touched.find(file => file !== path && repo.placeIn(file) === place);

    return other && (await at(other)) === 'file' ? other : path;
  };

  const several = async (paths, kind) => {
    const real = [];

    for (const path of paths) {
      if (real.length > SEVERAL_MAX * 4) break;
      if (!real.includes(path) && (await at(path)) === kind) real.push(path);
    }

    if (!real.length) return null;
    if (real.length === 1) return { kind, path: real[0] };
    if (kind === 'folder') return null; // several folders of one name: no telling which

    return {
      kind: 'several',
      count: real.length,
      files: real.slice(0, SEVERAL_MAX).map(path => ({ path, touched: touched.includes(path) })),
    };
  };

  const ending = async (path, kind) => {
    const name = basename(path);
    const ends = one => one === path || one.endsWith(`/${path}`);
    const from = (root, had) => (had?.[`${kind}s`].get(name) || []).filter(ends).map(one => join(root, one));
    const mine = kind === 'file' ? touched.filter(ends) : [];
    const here = list ? from(repo.top, list) : [];

    // a file of this tree and the same one in another: the one it touched stands for both
    const places = new Set(mine.map(file => repo?.placeIn(file)));
    const rest = here.filter(file => !places.has(repo.placeIn(file)));
    const near = await several([...mine, ...rest.sort((left, right) => left.length - right.length)], kind);

    return (
      near ||
      several(
        otherLists.flatMap(([root, had]) => from(root, had)),
        kind,
      )
    );
  };

  const beside = async path => {
    const from = dirname(repo?.main || cwd);
    const named = join(from, path);
    const kind = await at(named);

    if (kind) return { kind, path: named };

    const roots = foldersIn(from)
      .filter(folder => folder.git && !folder.worktree && folder.cwd !== repo?.main)
      .slice(0, BESIDE_MAX);

    return several(
      roots.map(root => join(root.cwd, path)),
      'file',
    );
  };

  const one = async path => {
    const folder = path.endsWith('/');
    const bare = path.replace(/\/+$/, '');

    if (path.startsWith('/')) {
      const kind = await at(bare);

      if (kind) return { kind, path: resolve(bare) };
      const place = repo?.placeIn(resolve(bare));

      return place ? one(place) : null; // a tree that has gone: the same file in the ones there are
    }

    if (!cwd) return null;
    const slash = bare.includes('/');

    if (slash || folder || !list) {
      for (const base of bases) {
        const path = resolve(base, bare);
        const kind = await at(path);

        if (kind === 'folder' && (folder || slash)) return { kind, path };
        if (kind === 'file' && !folder) return { kind, path: await inItsTree(path) };
      }
    }

    const tail = bare.replace(/^(?:\.{1,2}\/)+/, '');

    return (
      (!folder && (await ending(tail, 'file'))) ||
      (folder || slash ? await ending(tail, 'folder') : null) ||
      (slash ? await beside(tail) : null)
    );
  };

  const answers = await Promise.all(
    asked.map(async (path, index) => {
      if (!path) return null;
      const said = await inTime(one(path), until);

      if (said === undefined || (!said && listLate)) late.add(index);
      return said || null;
    }),
  );

  // what no folder has and a branch may: a path with a folder in it, from the repo's top or the chat's folder
  const lost = answers.flatMap((said, index) => {
    const path = asked[index];

    if (said || late.has(index) || !repo || !path?.includes('/') || path.endsWith('/')) return [];

    const from = path.startsWith('/')
      ? [repo.placeIn(resolve(path))]
      : bases.map(base => repo.placeIn(resolve(base, path)));

    const places = [...new Set(from)].filter(place => place && !place.startsWith('..'));

    return places.length ? [{ index, places }] : [];
  });

  if (lost.length) {
    const found = await inTime(
      onBranches(
        session,
        repo.top,
        lost.map(({ places }) => places),
      ).catch(() => lost.map(() => null)), // no git, or a repo it cannot read: on no branch
      until,
    );

    lost.forEach(({ index }, order) => {
      if (!found) late.add(index);
      else if (found[order]) {
        answers[index] = { kind: 'branch', ref: found[order].ref, path: join(repo.top, found[order].path) };
      }
    });
  }

  return { answers, late: [...late] };
}

// ---- as you type it ---------------------------------------------------------------------------------------------------
/** How well a file's path answers the words, 0 when one of them is nowhere in it: the name whole, its start, a word of
 *  it, then the folders'. A shorter path wins between two as good. */
export function pathScore(path, words) {
  const low = path.toLowerCase();
  const name = basename(low);
  let score = 0;

  for (const word of words) {
    const at = name.indexOf(word);

    if (low.endsWith(`/${word}`) || low === word) score += 100;
    else if (name.replace(/\.[^.]+$/, '') === word) score += 90;
    else if (at === 0) score += 60;
    else if (at > 0) score += /[^a-z0-9]/.test(name[at - 1]) ? 40 : 20;
    else if (low.includes(word)) score += 8;
    else return 0;
  }

  return score / words.length + 1 / (1 + path.length);
}

/** The files of a chat's repo with every one of the words in their path, the best first: what a box lists as you type
 *  (open-box.mjs), where pathsOf says what a path written whole is. */
export async function filesLike(session, words, max) {
  const top = session.cwd?.startsWith('/') ? gitTopOf(session.cwd) : null;
  const list = top && (await repoList(top));

  if (!list || !words.length) return [];
  const at = diskEyes();

  const hits = [...list.files.values()]
    .flat()
    .map(rel => ({ rel, score: pathScore(rel, words) }))
    .filter(hit => hit.score > 0)
    .sort((left, right) => right.score - left.score || (left.rel < right.rel ? -1 : 1))
    .slice(0, max * 2) // git lists one deleted and not committed yet
    .map(({ rel }) => join(top, rel));

  const there = await Promise.all(hits.map(async path => (await at(path)) === 'file'));

  return hits.filter((_path, index) => there[index]).slice(0, max);
}
