// The editor at a branch (2026-10-13): a PR's branch on disk without moving the branch under the folder's chats — the
// tree that has it, else one made inside the repo (`.claude/worktrees/<slug>`), tracking origin's branch, or detached
// for a fork's PR or review only; nothing installed or linked in it; the trees made removed only once their
// PR is merged or closed and nothing holds them; and when the folder itself may be switched. A new chat's branch
// (⌥⌘N's new worktree): where it is already, a tree out shared only when asked, and its tree removed once the PR opened
// from it is merged or its commits are on origin's main. Temp repos throughout: a bare origin with PRs as GitHub keeps
// them (refs/pull/<n>/head), a checkout of it that reads as acme/widgets.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { tmpDir } from '../lib/testserver.mjs';

const tmp = tmpDir('peix-wt-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';
// The Mac's own lsof takes a second or more: it is asked in the one test of it (lsof.real), and names nobody else here.
process.env.LSOF_BIN = join(tmp, 'lsof');

writeFileSync(
  process.env.LSOF_BIN,
  `#!/bin/sh\n[ -f "$0.real" ] && exec "$(command -v /usr/sbin/lsof || echo /usr/bin/lsof)" "$@"\nprintf 'p1\\nclaunchd\\nfcwd\\nn/\\n'\n`,
  { mode: 0o755 },
);

process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1'; // no global ignore file: the board's own exclude is what keeps the trees out of status

const {
  branchWhere,
  worktreeBases,
  ensureWorktree,
  folderBack,
  homeOf,
  newSession,
  prRefs,
  projectDir,
  putBack,
  sessions,
  setPrInfo,
  summary,
  sweepWorktrees,
  switchGuard,
  worktreesFor,
  worktreesMade,
} = await import('../server.mjs');

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
};

const git = (cwd, ...args) =>
  execFileSync('git', ['-C', cwd, ...args], { stdio: 'pipe', env })
    .toString()
    .trim();

const origin = join(tmp, 'origin.git');
const seed = join(tmp, 'seed');
const co = join(tmp, 'widgets');

execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin], { env });
execFileSync('git', ['init', '-q', '-b', 'main', seed], { env });
writeFileSync(join(seed, 'package.json'), '{ "name": "widgets" }\n');
writeFileSync(join(seed, 'package-lock.json'), '{ "lockfileVersion": 3 }\n');
writeFileSync(join(seed, '.gitignore'), 'node_modules/\n.env\n*.sqlite\n*.log\n.eslintcache\n');
writeFileSync(join(seed, 'a.js'), 'a\n');
git(seed, 'add', '.');
git(seed, 'commit', '-qm', 'base');
git(seed, 'push', '-q', origin, 'main');

const branch = (name, number, file, { pushBranch = true } = {}) => {
  git(seed, 'checkout', '-q', '-b', name, 'main');
  writeFileSync(join(seed, file), `${name}\n`);
  git(seed, 'add', '.');
  git(seed, 'commit', '-qm', name);

  git(
    seed,
    'push',
    '-q',
    origin,
    `${name}:refs/pull/${number}/head`,
    ...(pushBranch ? [`${name}:refs/heads/${name}`] : []),
  );

  return git(seed, 'rev-parse', 'HEAD');
};

branch('feat/a', 21, 'a2.js');
branch('feat/b', 22, 'b.js');
const fork = branch('fork-main', 23, 'f.js', { pushBranch: false });

branch('feat/old', 24, 'o.js');
branch('feat/d', 25, 'd.js');
branch('feat/e', 26, 'e.js');
branch('feat/f', 27, 'f.js');
branch('feat/g', 28, 'g.js');
branch('fork-setup', 29, 'setup.sh', { pushBranch: false });
branch('feat/setup', 30, 'setup.sh');

execFileSync(
  'git',
  [
    'clone',
    '-q',
    '--no-local',
    '--config',
    `url.${origin}.insteadOf=https://github.com/acme/widgets`,
    'https://github.com/acme/widgets',
    co,
  ],
  { stdio: 'pipe', env },
);

git(co, 'checkout', '-q', 'feat/b');
mkdirSync(join(co, 'node_modules', 'x'), { recursive: true });

const real = git(co, 'rev-parse', '--show-toplevel');
const wt = name => join(real, '.claude', 'worktrees', name);

const review = name => join(realpathSync(tmp), 'reviews', name); // a fork's PR: outside the repo (2026-11-06)
const url = number => `https://github.com/acme/widgets/pull/${number}`;

const refs = (head, fork = false, oid = null) =>
  prRefs({ headRefName: head, baseRefName: 'main', headRefOid: oid, isCrossRepository: fork });

const folder = () => ({
  head: git(co, 'rev-parse', 'HEAD'),
  branch: git(co, 'branch', '--show-current'),
  status: git(co, 'status', '--porcelain'),
});

const before = folder();

test("a PR's branch: the tree that has it, else one made inside the repo, tracking origin's", async () => {
  assert.match(
    (await ensureWorktree({ cwd: co, pr: url(21) })).error,
    /not known yet/,
    'no branch name until GitHub answered',
  );

  setPrInfo(url(21), 'open', 'A', null, Date.now(), undefined, false, null, null, refs('feat/a'));
  const prTree = await ensureWorktree({ cwd: co, pr: url(21) });

  assert.deepEqual([prTree.path, prTree.branch, prTree.made], [wt('feat-a'), 'feat/a', true]);
  assert.equal(git(prTree.path, 'rev-parse', '--abbrev-ref', '@{u}'), 'origin/feat/a', 'tracking origin’s branch');
  assert.deepEqual(worktreesMade[prTree.path].branch, 'feat/a');
  assert.equal(worktreesMade[prTree.path].pr, url(21));
  assert.deepEqual(folder(), before, 'the folder’s branch and tree untouched');
  assert.equal(existsSync(join(co, '.git', 'FETCH_HEAD')), false, 'no FETCH_HEAD');

  assert.equal(
    git(co, 'status', '--porcelain', '--ignored=no'),
    '',
    'the tree is out of the repo’s own status (info/exclude)',
  );

  assert.deepEqual(
    await ensureWorktree({ cwd: co, pr: url(21) }),
    { path: prTree.path, branch: 'feat/a', made: false, here: false },
    'asked again: the same tree',
  );

  // the folder's own branch: the folder itself, never "already checked out"
  setPrInfo(url(22), 'open', 'B', null, Date.now(), undefined, false, null, null, refs('feat/b'));

  assert.deepEqual(await ensureWorktree({ cwd: co, pr: url(22) }), {
    path: real,
    branch: 'feat/b',
    made: false,
    here: true,
  });

  // from inside the worktree, the same list
  assert.deepEqual((await ensureWorktree({ cwd: prTree.path, pr: url(22) })).path, real);
  assert.match((await ensureWorktree({ cwd: co, branch: 'no/such' })).error, /no branch no\/such here, nor on origin/);

  assert.match(
    (await ensureWorktree({ cwd: co, pr: 'https://github.com/acme/gadgets/pull/1' })).error,
    /not in this checkout's repo \(acme\/widgets\)/,
  );
});

test("a fork's PR, or one asked for review only, is detached at its head; a new branch starts from origin's main", async () => {
  setPrInfo(url(23), 'open', 'Fork', null, Date.now(), undefined, false, null, null, refs('main', true)); // a fork's branch named main means nothing here
  const forkTree = await ensureWorktree({ cwd: co, pr: url(23) });

  assert.deepEqual(
    [forkTree.path, forkTree.branch, forkTree.detached, forkTree.made],
    [review('widgets-pr-23'), null, true, true],
    "a stranger's code outside the repo: no trust given to it or above reaches there",
  );

  assert.equal(statSync(review('')).mode & 0o777, 0o700);
  assert.equal(git(forkTree.path, 'rev-parse', 'HEAD'), fork);
  assert.throws(() => git(forkTree.path, 'symbolic-ref', '-q', 'HEAD'), 'detached');
  const reviewTree = await ensureWorktree({ cwd: co, pr: url(21), detach: true });

  assert.deepEqual(
    [reviewTree.path, reviewTree.detached],
    [wt('pr-21'), true],
    'review only: a tree of its own beside the branch’s',
  );

  assert.equal((await ensureWorktree({ cwd: co, pr: url(21), detach: true })).made, false, 'and found again');
  const newTree = await ensureWorktree({ cwd: co, branch: 'feat/new', fresh: true });

  assert.deepEqual([newTree.path, newTree.branch, newTree.made], [wt('feat-new'), 'feat/new', true]);
  assert.equal(git(newTree.path, 'rev-parse', 'HEAD'), git(co, 'rev-parse', 'origin/main'), 'from origin’s main');

  assert.throws(
    () => git(newTree.path, 'rev-parse', '--abbrev-ref', '@{u}'),
    'tracking nothing — a push names its own',
  );
});

test('node_modules: nothing installed, nothing linked, and whether the lockfiles match is said', async () => {
  const listing = await worktreesFor(wt('feat-a'));

  assert.deepEqual(
    listing.worktrees.map(tree => [tree.path, tree.branch, tree.modules, !!tree.made]),
    [
      [real, 'feat/b', null, false],
      [review('widgets-pr-23'), null, 'same', true],
      [wt('feat-a'), 'feat/a', 'same', true],
      [wt('feat-new'), 'feat/new', 'same', true],
      [wt('pr-21'), null, 'same', true],
    ],
  ); // in git's own order

  // one made before 2026-12-31 may have the board's link to the main tree's: the sweep below takes the link alone
  symlinkSync(join(real, 'node_modules'), join(wt('feat-a'), 'node_modules'));
  worktreesMade[wt('feat-a')].linked = true;
});

test("a PR's branch here already, pushed to since: its tree is made at the PR's head, or what it lacks is said", async () => {
  const push = (name, file) => {
    git(seed, 'checkout', '-q', name);
    writeFileSync(join(seed, file), `${name}\n`);
    git(seed, 'add', '.');
    git(seed, 'commit', '-qm', file);
    git(seed, 'push', '-q', origin, name);
    return git(seed, 'rev-parse', 'HEAD');
  };

  const ask = (number, name, oid = null) => {
    setPrInfo(url(number), 'open', name, null, Date.now(), undefined, false, null, null, refs(name, false, oid));
    return ensureWorktree({ cwd: co, pr: url(number) });
  };

  for (const [index, name] of ['push/on', 'push/apart', 'push/held'].entries()) {
    branch(name, 41 + index, 'one.js');
    git(co, 'fetch', '-q', 'origin');
    git(co, 'branch', '-q', '--track', name, `origin/${name}`);
  }

  // only behind: the tree is the PR as it is now, still tracking it
  const on = push('push/on', 'two.js');
  const made = await ask(41, 'push/on');

  assert.deepEqual([made.made, made.behind], [true, undefined]);
  assert.equal(git(made.path, 'rev-parse', 'HEAD'), on, 'the PR’s head');
  assert.equal(git(made.path, 'rev-parse', '--abbrev-ref', '@{u}'), 'origin/push/on');
  assert.equal(git(made.path, 'status', '--porcelain'), '');

  // commits here that were never pushed, and others there: the branch stays, and that is said
  const mine = git(co, 'commit-tree', '-p', 'push/apart', '-m', 'mine', 'push/apart^{tree}');

  git(co, 'branch', '-f', 'push/apart', mine);
  push('push/apart', 'two.js');
  const apart = await ask(42, 'push/apart');

  assert.equal(apart.behind, 'push/apart here and the PR went different ways: 1 commit only here, 1 commit only there');

  assert.equal(git(apart.path, 'rev-parse', 'HEAD'), mine);

  // out in a tree already: told of, never moved
  const held = await ask(43, 'push/held', git(co, 'rev-parse', 'push/held'));

  assert.deepEqual([held.made, held.behind], [true, undefined], 'nothing to say yet');
  const was = git(held.path, 'rev-parse', 'HEAD');

  push('push/held', 'two.js');
  const again = await ask(43, 'push/held', push('push/held', 'three.js'));

  assert.deepEqual(again, {
    path: held.path,
    branch: 'push/held',
    made: false,
    here: false,
    behind: 'push/held here is 2 commits behind the PR: pull to have them',
  });

  assert.equal(git(held.path, 'rev-parse', 'HEAD'), was);

  // origin away: GitHub's word of a head that never came here is enough to say so, the tree opened all the same
  const last = push('push/held', 'four.js');

  renameSync(origin, `${origin}.away`);

  try {
    const alone = await ask(43, 'push/held', last);

    assert.equal(alone.path, held.path);
    assert.match(alone.behind, /^The PR has commits push\/held here has not, and they could not be fetched: /);
    assert.equal((await ask(43, 'push/held', was)).behind, undefined, 'nor is a head it has said to be missing');
  } finally {
    renameSync(`${origin}.away`, origin);
  }
});

test('the sweep removes a tree it made once its PR is merged or closed and nothing holds it — never by force', async () => {
  setPrInfo(url(21), 'merged', 'A', null, Date.now(), undefined, false, null, null, refs('feat/a'));
  writeFileSync(join(wt('feat-a'), 'a.js'), 'changed\n'); // a change not committed
  git(wt('pr-21'), 'commit', '--allow-empty', '-qm', 'mine'); // a commit no remote has
  assert.deepEqual(await sweepWorktrees(), [], 'both kept');
  assert.ok(existsSync(wt('feat-a')) && existsSync(wt('pr-21')));
  git(wt('feat-a'), 'checkout', '--', 'a.js');
  git(co, 'config', 'status.showUntrackedFiles', 'no');
  writeFileSync(join(wt('feat-a'), 'notes.md'), 'never added\n'); // (2026-10-14) status told to hide such a file
  assert.deepEqual(await sweepWorktrees(), [], 'a file never added: kept, whatever status.showUntrackedFiles says');
  assert.ok(existsSync(join(wt('feat-a'), 'notes.md')));
  rmSync(join(wt('feat-a'), 'notes.md'));
  assert.deepEqual(await sweepWorktrees(), [wt('feat-a')], 'clean now: removed');
  git(co, 'config', '--unset', 'status.showUntrackedFiles');
  assert.equal(existsSync(wt('feat-a')), false);
  assert.equal(worktreesMade[wt('feat-a')], undefined);
  assert.ok(existsSync(join(co, 'node_modules', 'x')), 'the main tree’s node_modules, which it linked to, untouched');
  // a chat in it holds it; a PR still open, a tree the board did not make, are never touched
  setPrInfo(url(23), 'closed', 'Fork', null, Date.now(), undefined, false, null, null, refs('main', true));
  const session = newSession(randomUUID(), null);

  session.alive = true;
  session.live = { cwd: review('widgets-pr-23') };
  sessions.set(session.id, session);
  assert.deepEqual(await sweepWorktrees(), [], 'a live chat in pr-23');
  sessions.delete(session.id);
  assert.deepEqual(await sweepWorktrees(), [review('widgets-pr-23')]);
  assert.ok(existsSync(wt('pr-21')) && existsSync(wt('feat-new')) && existsSync(real));
});

test('a tree made for a PR merged or closed already is a look at it: kept, until the sweep sees the PR open again (2026-10-14)', async () => {
  setPrInfo(url(24), 'merged', 'Old', null, Date.now(), undefined, false, null, null, refs('feat/old'));
  const mergedTree = await ensureWorktree({ cwd: co, pr: url(24) }); // Editor ▾ on a merged PR's row

  assert.deepEqual(
    [mergedTree.path, mergedTree.made, worktreesMade[mergedTree.path].prState],
    [wt('feat-old'), true, 'merged'],
  );

  assert.deepEqual(await sweepWorktrees(), [], 'merged before it was made: kept');
  assert.ok(existsSync(mergedTree.path));
  setPrInfo(url(24), 'open', 'Old', null, Date.now(), undefined, false, null, null, refs('feat/old')); // reopened
  assert.deepEqual(await sweepWorktrees(), []);
  setPrInfo(url(24), 'closed', 'Old', null, Date.now(), undefined, false, null, null, refs('feat/old'));
  assert.deepEqual(await sweepWorktrees(), [mergedTree.path], 'closed after the sweep saw it open: removed');
});

test('a tree on another branch, or detached at another commit, than it was made for is kept when its PR is done (2026-10-14)', async () => {
  setPrInfo(url(25), 'open', 'D', null, Date.now(), undefined, false, null, null, refs('feat/d'));

  const branchPath = (await ensureWorktree({ cwd: co, pr: url(25) })).path;
  const reviewPath = (await ensureWorktree({ cwd: co, pr: url(25), detach: true })).path;

  git(branchPath, 'switch', '-q', '-c', 'followup'); // the next piece of work, started there after the merge
  git(reviewPath, 'checkout', '-q', '--detach', 'HEAD~1'); // a review tree moved to look at the commit before
  setPrInfo(url(25), 'merged', 'D', null, Date.now(), undefined, false, null, null, refs('feat/d'));
  assert.deepEqual(await sweepWorktrees(), [], 'both kept');
  git(branchPath, 'switch', '-q', 'feat/d');
  git(reviewPath, 'checkout', '-q', '--detach', worktreesMade[reviewPath].head);

  assert.deepEqual(
    (await sweepWorktrees()).sort(),
    [branchPath, reviewPath].sort(),
    'back where they were made: removed',
  );
});

test('a tree with a file git ignores and nowhere else is kept, and why is logged once; what a command makes again, or the main tree has, goes with it (2026-12-26)', async () => {
  const pr = state => setPrInfo(url(26), state, 'E', null, Date.now(), undefined, false, null, null, refs('feat/e'));

  pr('open');
  const { path } = await ensureWorktree({ cwd: co, pr: url(26) });

  const put = (file, text) => {
    mkdirSync(dirname(join(path, file)), { recursive: true });
    writeFileSync(join(path, file), text);
  };

  put('.env', 'KEY=mine\n');
  put('dev.sqlite', 'rows');
  put('logs/run.log', 'ran\n');
  put('.eslintcache', '[]');
  put('node_modules/x/.env', 'a package’s own');
  assert.equal(git(path, 'status', '--porcelain'), '', 'nothing git would refuse for');
  pr('merged');
  const log = mock.method(console, 'log', () => {});
  const said = () => log.mock.calls.map(call => String(call.arguments[0])).filter(line => line.includes(' kept, '));

  assert.deepEqual(await sweepWorktrees(), [], 'kept');
  assert.deepEqual(await sweepWorktrees(), []);
  assert.ok(['.env', 'dev.sqlite', 'logs/run.log'].every(file => existsSync(join(path, file))));
  assert.equal(said().length, 1, 'said once');

  assert.match(
    said()[0],
    /kept, though its PR is merged: files git ignores, only there: \.env, dev\.sqlite, logs\/run\.log$/,
  );

  rmSync(join(path, 'dev.sqlite'));
  rmSync(join(path, 'logs'), { recursive: true });
  writeFileSync(join(co, '.env'), 'KEY=main\n');
  assert.deepEqual(await sweepWorktrees(), [], 'an .env of its own, changed since it was copied');
  writeFileSync(join(co, '.env'), 'KEY=mine\n');
  assert.deepEqual(await sweepWorktrees(), [path], 'the main tree has the same one: removed');
  log.mock.restore();
  assert.ok(existsSync(join(co, '.env')));
});

test('a tree is kept while a live chat has moved into it, or a process of any kind is in it (2026-12-26)', async () => {
  const pr = state => setPrInfo(url(27), state, 'F', null, Date.now(), undefined, false, null, null, refs('feat/f'));

  pr('open');
  const { path } = await ensureWorktree({ cwd: co, pr: url(27) });

  pr('merged');
  const session = newSession(randomUUID(), null);

  session.alive = true;
  session.live = { cwd: co }; // where its claude started…
  session.cwd = path; // …and where its last line says it works
  sessions.set(session.id, session);
  assert.deepEqual(await sweepWorktrees(), [], 'the chat works there now');
  session.cwd = co;
  mkdirSync(join(path, 'node_modules'));
  const child = spawn('/bin/sleep', ['60'], { cwd: join(path, 'node_modules'), stdio: 'ignore' });
  const log = mock.method(console, 'log', () => {});

  writeFileSync(`${process.env.LSOF_BIN}.real`, '');

  try {
    assert.deepEqual(await sweepWorktrees(), [], 'a process in a folder of it');

    assert.match(
      String(log.mock.calls[0]?.arguments[0]),
      new RegExp(`: a process works in it: sleep \\(${child.pid}\\)$`),
    );

    const ended = once(child, 'exit');

    child.kill();
    await ended;
    assert.deepEqual(await sweepWorktrees(), [path], 'the chat gone elsewhere, the process ended: removed');
  } finally {
    log.mock.restore();
    child.kill();
    rmSync(`${process.env.LSOF_BIN}.real`);
    sessions.delete(session.id);
  }
});

test('a PR merged by squash, its branch gone from origin: its tree goes when GitHub had its commits, and stays for one it never had (2026-12-26)', async () => {
  const pr = (state, oid) =>
    setPrInfo(url(28), state, 'G', null, Date.now(), undefined, false, null, null, refs('feat/g', false, oid));

  pr('open', null);
  const { path } = await ensureWorktree({ cwd: co, pr: url(28) });

  const commit = file => {
    writeFileSync(join(path, file), `${file}\n`);
    git(path, 'add', '.');
    git(path, 'commit', '-qm', file);
    return git(path, 'rev-parse', 'HEAD');
  };

  const pushed = commit('g2.js');

  git(path, 'push', '-q', 'origin', 'feat/g', 'feat/g:refs/pull/28/head');
  commit('g3.js');
  git(origin, 'update-ref', '-d', 'refs/heads/feat/g');
  git(co, 'fetch', '-q', '--prune', 'origin');
  pr('merged', pushed);
  assert.deepEqual(await sweepWorktrees(), [], 'a commit GitHub never had');
  git(path, 'reset', '-q', '--hard', pushed);
  pr('merged', 'a'.repeat(40));
  assert.deepEqual(await sweepWorktrees(), [], 'the PR’s head is not here to compare with');
  pr('merged', pushed);
  assert.deepEqual(await sweepWorktrees(), [path], 'all of it was the PR’s: removed');
});

test("the folder's own branch switched only when nothing else works there — said, not done", async () => {
  const session = newSession(randomUUID(), null);

  session.cwd = co;
  sessions.set(session.id, session);
  assert.deepEqual(await switchGuard(session, 'feat/b'), { ok: false, why: ['it is on feat/b already'] });
  assert.deepEqual(await switchGuard(session, 'feat/a'), { ok: true, why: [], branch: 'feat/a', tree: real });
  const other = newSession(randomUUID(), null);

  other.cwd = join(co, 'node_modules');
  other.alive = true;
  other.live = { cwd: co };
  other.title = 'Other work';
  sessions.set(other.id, other);
  const nested = newSession(randomUUID(), null);

  nested.alive = true;
  nested.live = { cwd: wt('feat-new') };
  sessions.set(nested.id, nested); // a chat in a worktree inside it is not in it
  writeFileSync(join(co, 'a.js'), 'dirty\n');

  assert.deepEqual((await switchGuard(session, 'feat/a')).why, [
    'another chat works here — Other work',
    '1 file is not committed',
  ]);

  assert.deepEqual(folder().branch, 'feat/b', 'nothing switched');
  for (const chat of [session, other, nested]) sessions.delete(chat.id);
});

test("a chat in a worktree inside the repo is the repo's, with the branch it is on", () => {
  assert.equal(projectDir('/c/widgets/.claude/worktrees/feat-x'), '/c/widgets');
  assert.equal(projectDir('/c/widgets/.claude/worktrees/feat-x/src'), '/c/widgets');
  assert.equal(projectDir('/c/widgets-feat-x'), '/c/widgets-feat-x', 'one beside the repo is its own folder');
  assert.equal(projectDir('/c/widgets'), '/c/widgets');
  const session = newSession(randomUUID(), null);

  session.cwd = wt('feat-new');

  assert.deepEqual(
    [summary(session).project, summary(session).worktree],
    ['widgets', { name: 'feat-new', branch: 'feat/new' }],
    'the branch the board made it on, before Claude Code says one',
  );

  session.gitBranch = 'feat/renamed';

  assert.deepEqual(
    summary(session).worktree,
    { name: 'feat-new', branch: 'feat/renamed' },
    'then the one Claude Code saw',
  );

  session.alive = true;
  session.headNow = 'feat/now';

  assert.deepEqual(
    summary(session).worktree,
    { name: 'feat-new', branch: 'feat/now' },
    'and while it runs, its HEAD as the poll read it',
  );

  session.alive = false;
  const plain = newSession(randomUUID(), null);

  plain.cwd = co;
  assert.deepEqual([summary(plain).project, summary(plain).worktree], ['widgets', null]);
});

test('the folder a chat is in: its claude’s; ended, the worktree it was in, else where it started', () => {
  const chat = (cwd, startedIn, live = null) =>
    homeOf(Object.assign(newSession(randomUUID(), null), { cwd, startedIn, live }));

  const src = join(wt('feat-new'), 'src');

  assert.equal(chat(src, co, { cwd: tmp }), tmp, 'its claude’s word, while there is one');
  assert.equal(chat(join(co, 'src'), co), co, 'a cd below it');
  assert.equal(chat(tmp, co), co, 'nor one elsewhere');
  assert.equal(chat(src, co), wt('feat-new'), 'a worktree of the repo, whole');
  assert.equal(chat(src, src), src, 'started below its top: there');
  assert.equal(chat(join(src, 'deep'), src), src);
  assert.equal(chat(co, join(tmp, 'moved-since')), co, 'the folder it started in is gone: where its shell was');
  assert.equal(chat(co, null), co);
});

test("a new chat's branch: where it is already, and a tree that has it out shared only when asked", async () => {
  git(seed, 'push', '-q', origin, 'main:refs/heads/feat/c');
  git(co, 'fetch', '-q', 'origin');

  assert.deepEqual(await branchWhere(co, 'feat/brand-new'), {
    name: 'feat/brand-new',
    ok: true,
    local: false,
    origin: false,
    tree: null,
    main: false,
    live: 0,
    dflt: 'main',
  });

  assert.equal((await branchWhere(co, 'feat/x.lock')).ok, false, 'git’s own rule');
  assert.equal((await branchWhere(co, '--force')).ok, false, 'never an option');

  for (const name of ['origin/main', 'refs/heads/x', 'remotes/origin/x', 'HEAD', 'ORIG_HEAD']) {
    // (2026-10-14) a name another ref answers to as well
    assert.equal((await branchWhere(co, name)).ok, false, name);
    assert.equal((await ensureWorktree({ cwd: co, branch: name, fresh: true })).code, 400, name);
  }

  assert.equal(
    git(co, 'for-each-ref', 'refs/heads/origin', 'refs/heads/refs', 'refs/heads/remotes'),
    '',
    'no branch made that shadows another ref',
  );

  assert.deepEqual(
    await branchWhere(co, 'feat/c').then(where => [where.local, where.origin, where.tree]),
    [false, true, null],
    'origin’s, as last fetched',
  );

  assert.deepEqual(
    await branchWhere(co, 'feat/b').then(where => [where.tree, where.main]),
    [real, true],
    'the folder’s own',
  );

  assert.deepEqual(
    await branchWhere(wt('feat-new'), 'feat/new').then(where => [where.tree, where.main, where.local]),
    [wt('feat-new'), false, true],
    'out in a tree the board made — asked from inside it too',
  );

  const session = newSession(randomUUID(), null);

  session.alive = true;
  session.live = { cwd: join(wt('feat-new'), 'src') };
  sessions.set(session.id, session);
  assert.equal((await branchWhere(co, 'feat/new')).live, 1, 'a chat at work there');
  sessions.delete(session.id);
  const out = await ensureWorktree({ cwd: co, branch: 'feat/new', fresh: true });

  assert.deepEqual([out.code, out.out, out.path], [409, true, wt('feat-new')]);
  assert.match(out.error, /feat\/new is out in .*feat-new already/);

  assert.equal(
    (await ensureWorktree({ cwd: co, branch: 'feat/new', fresh: true, share: true })).path,
    wt('feat-new'),
    'asked for: that tree',
  );

  const freshTree = await ensureWorktree({ cwd: co, branch: 'feat/c', fresh: true });

  assert.deepEqual(
    [freshTree.path, freshTree.made, git(freshTree.path, 'rev-parse', '--abbrev-ref', '@{u}')],
    [wt('feat-c'), true, 'origin/feat/c'],
    'origin’s branch: a tree of its own, tracking it',
  );
});

test("a new branch's tree goes once the PR opened from it is merged, or its commits are on origin's main — one with nothing done in it stays", async () => {
  const newTree = wt('feat-new');

  writeFileSync(join(newTree, 'n.js'), 'n\n');
  git(newTree, 'add', '.');
  git(newTree, 'commit', '-qm', 'n');
  git(newTree, 'push', '-q', 'origin', 'feat/new');
  assert.deepEqual(await sweepWorktrees(), [], 'no PR from it, nothing on main: kept');

  setPrInfo(
    url(30),
    'merged',
    'Old',
    null,
    Date.now(),
    undefined,
    false,
    '2020-01-01T00:00:00Z',
    null,
    refs('feat/new'),
  );

  assert.deepEqual(await sweepWorktrees(), [], 'a PR of that name merged before the tree was made is not its');
  assert.equal(worktreesMade[newTree].pr, null);

  setPrInfo(
    url(31),
    'open',
    'New',
    null,
    Date.now(),
    undefined,
    false,
    new Date().toISOString(),
    null,
    refs('feat/new'),
  );

  assert.deepEqual(await sweepWorktrees(), []);
  assert.equal(worktreesMade[newTree].pr, url(31), 'the PR opened from it, kept as its own');
  setPrInfo(url(31), 'merged', 'New', null, Date.now(), undefined, false, null, null, refs('feat/new'));
  assert.deepEqual(await sweepWorktrees(), [newTree], 'merged: removed');
  // merged with no PR the board knows of: its commits on origin's main
  const landed = await ensureWorktree({ cwd: co, branch: 'feat/landed', fresh: true });

  writeFileSync(join(landed.path, 'l.js'), 'l\n');
  git(landed.path, 'add', '.');
  git(landed.path, 'commit', '-qm', 'l');
  assert.deepEqual(await sweepWorktrees(), [], 'a commit no remote has: kept');
  git(landed.path, 'push', '-q', 'origin', 'HEAD:main');
  git(co, 'fetch', '-q', 'origin');
  assert.deepEqual(await sweepWorktrees(), [landed.path], 'on origin’s main: removed');
  assert.ok(existsSync(wt('feat-c')), 'nothing done in it: it stays');
  // (2026-10-14) brought up to origin's main by a pull, nothing of its own: nothing done in it either
  const pulled = await ensureWorktree({ cwd: co, branch: 'feat/pulled', fresh: true });

  git(seed, 'fetch', '-q', origin, 'main');
  git(seed, 'checkout', '-q', '-B', 'up', 'FETCH_HEAD');
  writeFileSync(join(seed, 'up.js'), 'up\n');
  git(seed, 'add', '.');
  git(seed, 'commit', '-qm', 'someone else’s');
  git(seed, 'push', '-q', origin, 'up:main');
  git(pulled.path, 'pull', '-q', '--ff-only', 'origin', 'main');
  assert.notEqual(git(pulled.path, 'rev-parse', 'HEAD'), worktreesMade[pulled.path].head);
  assert.deepEqual(await sweepWorktrees(), [], 'only pulled: it stays');
  assert.ok(existsSync(pulled.path));
});

// A repo at CLAUDE_DIR (~/.claude kept in git) or at the home above it: a tree made inside it would be under ~/.claude,
// which the board never writes (2026-10-14).
test('no tree is made under CLAUDE_DIR', async () => {
  const claude = process.env.CLAUDE_DIR;

  execFileSync('git', ['clone', '-q', '--no-local', origin, claude], { stdio: 'pipe', env });
  const result = await ensureWorktree({ cwd: claude, branch: 'feat/fresh', fresh: true });

  assert.equal(result.code, 409);
  assert.match(result.error, /the board writes nothing there/);
  assert.equal(existsSync(join(claude, '.claude')), false, 'nothing made');
  assert.equal(git(claude, 'worktree', 'list').split('\n').length, 1);
});

test('a branch whose tree was deleted by hand is said so, never handed back as its tree (2026-10-14)', async () => {
  const gone = join(tmp, 'gone-tree');

  git(co, 'worktree', 'add', '-q', '-b', 'feat/gone', gone);
  rmSync(gone, { recursive: true, force: true });

  assert.equal(
    (await worktreesFor(co)).worktrees.some(tree => tree.branch === 'feat/gone'),
    false,
    'not among the trees',
  );

  const result = await ensureWorktree({ cwd: co, branch: 'feat/gone' });

  assert.deepEqual([result.code, result.path], [409, undefined]);
  assert.match(result.error, /^feat\/gone is out in .*gone-tree, a folder deleted by hand/);
  assert.match((await branchWhere(co, 'feat/gone')).error, /deleted by hand/);
});

// A chat's worktree gone — the sweep after its PR merged, worktree.sh done, by hand — and the chat resumed (2026-10-19):
// the tree made again at its own path, on the chat's branch as it stands, else made anew from whichever main is ahead,
// this checkout's or origin's; a branch out in another tree is that tree; a folder gone inside the checkout itself
// starts in the nearest folder of it left.
test("a chat's worktree gone is made again for its resume, a folder gone in the checkout is the nearest one left (2026-10-19)", async () => {
  const chat = branch => Object.assign(newSession(randomUUID(), null), { gitBranch: branch });
  const head = ref => git(co, 'rev-parse', ref);

  // its branch still here: the tree on it again, the folder it was in the nearest there is of it
  git(co, 'worktree', 'add', '-q', '-b', 'feat/again', wt('again'), 'main');
  git(co, 'worktree', 'remove', wt('again'));

  const gone = Object.assign(newSession(randomUUID(), null), {
    cwd: join(wt('again'), 'src'),
    gitBranch: 'feat/again',
  });

  assert.deepEqual(summary(gone).back, { tree: wt('again'), repo: real }, 'the summary says the resume makes it again');

  assert.deepEqual(await putBack(gone.cwd, gone), {
    cwd: wt('again'),
    tree: wt('again'),
    branch: 'feat/again',
    made: true,
  });

  assert.equal(git(wt('again'), 'branch', '--show-current'), 'feat/again');

  assert.deepEqual(
    [worktreesMade[wt('again')].branch, worktreesMade[wt('again')].pr],
    ['feat/again', null],
    'the board’s to sweep as any it made',
  );

  assert.deepEqual(
    summary(gone).back,
    { near: wt('again') },
    'the tree there now, its src not: a resume starts in the tree',
  );

  // its branch gone after it landed: a new one of that name, from the main that is ahead
  git(
    co,
    'update-ref',
    'refs/heads/main',
    git(co, 'commit-tree', '-p', 'origin/main', '-m', 'landed here first', 'origin/main^{tree}'),
  );

  assert.deepEqual(await putBack(wt('landed'), chat('feat/landed-here')), {
    cwd: wt('landed'),
    tree: wt('landed'),
    branch: 'feat/landed-here',
    made: true,
  });

  assert.equal(git(wt('landed'), 'rev-parse', 'HEAD'), head('main'), 'this checkout’s main, ahead of origin’s');
  assert.throws(() => git(wt('landed'), 'rev-parse', '--abbrev-ref', '@{u}'), 'tracking nothing');
  git(co, 'update-ref', 'refs/heads/main', head('origin/main~1'));
  await putBack(wt('behind'), chat('feat/behind'));

  assert.equal(
    git(wt('behind'), 'rev-parse', 'HEAD'),
    head('origin/main'),
    'origin’s, when this checkout’s main is behind it',
  );

  // deleted by hand: git still holds that path and its branch — taken back
  rmSync(wt('again'), { recursive: true, force: true });

  assert.deepEqual(await putBack(wt('again'), chat('feat/again')), {
    cwd: wt('again'),
    tree: wt('again'),
    branch: 'feat/again',
    made: true,
  });

  assert.equal(git(wt('again'), 'branch', '--show-current'), 'feat/again');

  // the repo's post-checkout hook fails: git says no of a tree it made, which is used, and the board's to sweep (2026-12-26)
  const hooks = join(tmp, 'hooks');

  mkdirSync(hooks);
  writeFileSync(join(hooks, 'post-checkout'), '#!/bin/sh\necho no npm here >&2\nexit 1\n', { mode: 0o755 });
  git(co, 'config', 'core.hooksPath', hooks);

  assert.deepEqual(await putBack(wt('hooked'), chat('feat/hooked')), {
    cwd: wt('hooked'),
    tree: wt('hooked'),
    branch: 'feat/hooked',
    made: true,
  });

  assert.equal(worktreesMade[wt('hooked')]?.branch, 'feat/hooked');
  const hooked = await ensureWorktree({ cwd: co, branch: 'feat/hooked-new', fresh: true });

  assert.deepEqual([hooked.path, hooked.made], [wt('feat-hooked-new'), true]);
  assert.equal(worktreesMade[hooked.path]?.branch, 'feat/hooked-new');
  git(co, 'config', '--unset', 'core.hooksPath');

  // its branch out in another tree: that tree, nothing made
  assert.deepEqual(await putBack(wt('elsewhere'), chat('feat/b')), {
    cwd: real,
    tree: real,
    branch: 'feat/b',
    made: false,
  });

  assert.equal(existsSync(wt('elsewhere')), false);
  // detached: detached again, at the main ahead
  const restored = await putBack(wt('looked'), chat('HEAD'));

  assert.deepEqual(
    [restored.branch, restored.made, git(wt('looked'), 'rev-parse', 'HEAD')],
    [null, true, head('origin/main')],
  );

  assert.throws(() => git(wt('looked'), 'symbolic-ref', '-q', 'HEAD'), 'detached');
  // not a worktree: the nearest folder of the checkout left; in no checkout, nowhere
  assert.deepEqual(await putBack(join(co, 'gone', 'deeper'), chat('feat/b')), { cwd: co });
  assert.equal(folderBack(join(tmp, 'nowhere', 'x')), null);
  assert.equal(folderBack(co), null, 'a folder that is there');
});

// ⌥⌘N's base step (2026-10-28): a new chat's new branch starts from the branch picked — the bases offered lead with the
// default branch, origin's unless this checkout's is ahead of it, and leave out a branch here at origin's commit.
test("a new branch starts from the base asked for; the bases lead with the default branch, this checkout's when it is ahead (2026-10-28)", async () => {
  const head = ref => git(co, 'rev-parse', ref);
  // main here behind origin's (as the test before left it): origin's first, then this checkout's
  let bases = await worktreeBases(co);

  assert.deepEqual([bases.dflt, bases.prefer], ['main', 'refs/remotes/origin/main']);

  assert.deepEqual(
    bases.branches.slice(0, 2).map(baseBranch => [baseBranch.name, baseBranch.where, baseBranch.ref]),
    [
      ['origin/main', 'origin', 'refs/remotes/origin/main'],
      ['main', 'local', 'refs/heads/main'],
    ],
  );

  assert.equal(
    bases.branches.some(baseBranch => /HEAD$/.test(baseBranch.name)),
    false,
    'no origin/HEAD',
  );

  assert.ok(
    bases.branches.some(baseBranch => baseBranch.name === 'origin/feat/c') &&
      !bases.branches.some(baseBranch => baseBranch.name === 'feat/c'),
    'feat/c here is at origin’s: left out',
  );

  assert.ok(
    bases.branches.some(baseBranch => baseBranch.name === 'feat/again' && baseBranch.where === 'local'),
    'a branch of this checkout’s alone',
  );

  assert.ok(
    bases.branches.every(
      baseBranch => /^\d{4}-\d\d-\d\dT/.test(baseBranch.at) && /^[0-9a-f]{40}$/.test(baseBranch.oid),
    ),
  );

  // main here ahead of origin's: this checkout's first
  git(
    co,
    'update-ref',
    'refs/heads/main',
    git(co, 'commit-tree', '-p', 'origin/main', '-m', 'ahead here', 'origin/main^{tree}'),
  );

  bases = await worktreeBases(co);
  assert.equal(bases.prefer, 'refs/heads/main');

  assert.deepEqual(
    bases.branches.slice(0, 2).map(baseBranch => baseBranch.name),
    ['main', 'origin/main'],
  );

  // at origin's: one row, origin's
  git(co, 'update-ref', 'refs/heads/main', head('origin/main'));
  bases = await worktreeBases(co);
  assert.equal(bases.prefer, 'refs/remotes/origin/main');

  assert.deepEqual(
    bases.branches.filter(baseBranch => /^(origin\/)?main$/.test(baseBranch.name)).map(baseBranch => baseBranch.name),
    ['origin/main'],
  );

  assert.equal(bases.branches[0].name, 'origin/main');

  // made from a base: origin's feat/a, this checkout's feat/b — tracking nothing
  const onFeatA = await ensureWorktree({
    cwd: co,
    branch: 'feat/on-a',
    fresh: true,
    base: 'refs/remotes/origin/feat/a',
  });

  assert.deepEqual([onFeatA.path, onFeatA.made, onFeatA.branch], [wt('feat-on-a'), true, 'feat/on-a']);
  assert.equal(git(onFeatA.path, 'rev-parse', 'HEAD'), head('refs/remotes/origin/feat/a'), 'at origin’s feat/a');
  assert.throws(() => git(onFeatA.path, 'rev-parse', '--abbrev-ref', '@{u}'), 'tracking nothing');
  const onFeatB = await ensureWorktree({ cwd: co, branch: 'feat/on-b', fresh: true, base: 'refs/heads/feat/b' });

  assert.equal(git(onFeatB.path, 'rev-parse', 'HEAD'), head('refs/heads/feat/b'), 'at this checkout’s feat/b');

  // refused: not a full ref of a branch here or of origin's, or one that is not there
  for (const base of [
    'feat/b',
    'refs/tags/v1',
    'refs/remotes/origin/HEAD',
    'refs/remotes/upstream/main',
    'refs/heads/no/such',
    '--force',
    'refs/heads/feat/b..x',
  ]) {
    assert.equal((await ensureWorktree({ cwd: co, branch: 'feat/never', fresh: true, base })).code, 400, base);
  }

  assert.equal(git(co, 'for-each-ref', 'refs/heads/feat/never'), '', 'nothing made');
  // a branch there already: the base does not apply
  const featD = await ensureWorktree({ cwd: co, branch: 'feat/d', fresh: true, base: 'refs/heads/feat/b' });

  assert.equal(git(featD.path, 'rev-parse', 'HEAD'), head('refs/remotes/origin/feat/d'), 'origin’s feat/d');
  assert.equal(git(featD.path, 'rev-parse', '--abbrev-ref', '@{u}'), 'origin/feat/d', 'tracking it');
});

test("the repo's own hook runs on a branch's tree, and on none made to read a PR: it may run the PR's file", async () => {
  const hook = join(co, '.git', 'hooks', 'post-checkout');
  const ran = join(tmp, 'hook-ran');

  mkdirSync(dirname(hook), { recursive: true });
  writeFileSync(hook, `#!/bin/sh\ncat ./setup.sh >> ${ran}\n`, { mode: 0o755 });
  setPrInfo(url(29), 'open', 'Fork', null, Date.now(), undefined, false, null, null, refs('main', true));
  setPrInfo(url(30), 'open', 'Ours', null, Date.now(), undefined, false, null, null, refs('feat/setup'));

  assert.equal((await ensureWorktree({ cwd: co, pr: url(29) })).path, review('widgets-pr-29'));
  assert.equal((await ensureWorktree({ cwd: co, pr: url(30), detach: true })).path, wt('pr-30'));
  assert.equal(existsSync(ran), false, 'not on either');
  assert.throws(() => git(review('widgets-pr-29'), 'config', 'core.hooksPath'), 'nor is anything left in its config');

  assert.equal((await ensureWorktree({ cwd: co, pr: url(30) })).path, wt('feat-setup'));
  assert.equal(readFileSync(ran, 'utf8'), 'feat/setup\n');
  rmSync(hook);
});
