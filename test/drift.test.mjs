// The branch moved under a chat (2026-10-13): a change of the transcript's gitBranch that no git command of the chat's
// own explains is drift — its own switch, a sub-agent's, a `!` command of yours, or one Claude Code's lagging branch
// only shows hours later are not; a move through HEAD and back is not; a word of yours clears it. A move is judged
// MOVE_SLACK_MS after it is seen — the chat's own switch can come on the next line — and only then shown. Commands that
// never change the branch (stash, reset, pull, merge, merge-base…) explain nothing. And the disk's half: the checkout's
// HEAD file, a worktree's its own, against the branch the chat's lines last said, judged on a second look.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { slugOf } from '../scripts/fixture.mjs';
import { driftOf, fold, headOf, newSession, noteHead, settleDrift } from '../server.mjs';

const CWD = '/Users/test/widgets';

const T0 = Date.parse('2026-10-13T09:00:00Z');
const at = seconds => new Date(T0 + seconds * 1000).toISOString();

const base = (seconds, branch, cwd = CWD) => ({ timestamp: at(seconds), gitBranch: branch, cwd });

const user = (seconds, branch, text) => ({
  ...base(seconds, branch),
  type: 'user',
  message: { role: 'user', content: text },
});

const bash = (seconds, branch, command, id = randomUUID()) => ({
  ...base(seconds, branch),
  type: 'assistant',
  message: {
    role: 'assistant',
    content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }],
    stop_reason: 'tool_use',
  },
});

const result = (seconds, branch, id = 'x') => ({
  ...base(seconds, branch),
  type: 'user',
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] },
});

const say = (seconds, branch, text = 'working on it') => ({
  ...base(seconds, branch),
  type: 'assistant',
  message: { role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'tool_use' },
});

const rest = (seconds, branch, text = 'Done.') => ({
  ...base(seconds, branch),
  type: 'assistant',
  message: { role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn' },
}); // the turn over: waiting on you

const LATER = () => Date.now() + 60_000; // past the slack: a held move is judged

const chat = (...lines) => {
  const session = newSession(randomUUID(), null);

  session.alive = true;
  for (const line of lines) fold(session, line);
  settleDrift(session, LATER());
  return session;
};

const look = (session, head, now) => {
  noteHead(session, head, now);
  return noteHead(session, head, now + 2000);
}; // the disk's two looks

const moved = session => {
  const drift = driftOf(session);

  return drift && `${drift.from} → ${drift.to}`;
};

test("a change no git of the chat's own explains is drift; a word of yours clears it", () => {
  const session = chat(
    user(0, 'feat/tax-rounding', 'round the tax'),
    say(5, 'feat/tax-rounding'),
    result(10, 'feat/tax-rounding'),
    say(20, 'main'),
  );

  assert.equal(
    moved(session),
    'feat/tax-rounding → main',
    'from the branch the chat was on, to the one its lines carry now',
  );

  assert.equal(session.drift.at, at(20));

  assert.deepEqual(
    session.branches.map(branch => branch.name),
    ['feat/tax-rounding', 'main'],
    'the branches it was on, last few',
  );

  fold(session, say(25, 'main'));
  assert.equal(moved(session), 'feat/tax-rounding → main', 'it stands while Claude goes on');
  fold(session, user(30, 'main', 'ok, carry on on main'));
  assert.equal(moved(session), null, 'your word clears it');
  session.alive = false;
  fold(session, say(40, 'feat/other'));
  settleDrift(session, LATER());
  assert.ok(session.drift, 'the transcript still says it…');
  assert.equal(driftOf(session), null, '…but only a chat whose claude runs shows it');
});

test("the chat's own switch, a `!` command of yours and one a sub-agent ran are no drift", () => {
  const own = chat(
    user(0, 'main', 'start the branch'),
    bash(5, 'main', 'git switch -c feat/tax-rounding'),
    result(6, 'main'),
    say(8, 'feat/tax-rounding'),
  );

  assert.equal(moved(own), null, 'its own git switch');

  const opts = chat(
    user(0, 'main', 'go'),
    bash(5, 'main', 'git -C "/Users/test/widgets" --no-pager checkout feat/x'),
    say(8, 'feat/x'),
  );

  assert.equal(moved(opts), null, "git's own options before the subcommand");

  const mine = chat(
    user(0, 'main', 'look'),
    user(5, 'main', '<bash-input>git checkout feat/x</bash-input>'),
    user(6, 'main', "<bash-stdout>Switched to branch 'feat/x'</bash-stdout><bash-stderr></bash-stderr>"),
    say(9, 'feat/x'),
  );

  assert.equal(moved(mine), null, 'a ! command typed into the chat');

  const msg = chat(
    user(0, 'main', 'commit it'),
    bash(5, 'main', 'git commit -m "switch to the new rounding"'),
    say(9, 'feat/x'),
  );

  assert.equal(moved(msg), 'main → feat/x', 'a commit whose message says switch moves nothing');
  const side = newSession(randomUUID(), null);

  side.alive = true;

  for (const line of [
    user(0, 'main', 'go'),
    { ...bash(4, 'main', 'git checkout feat/side'), isSidechain: true },
    say(9, 'feat/side'),
  ]) {
    fold(side, line);
  }

  settleDrift(side, LATER());
  assert.equal(moved(side), null, "a sub-agent's line in the chat's own transcript");
});

test("a sub-agent's own transcript explains a move, read only when nothing else does", () => {
  const dir = tmpDir('peix-drift-');
  const id = randomUUID();

  try {
    const file = join(dir, `${id}.jsonl`);
    const agents = join(dir, id, 'subagents');

    mkdirSync(agents, { recursive: true });
    writeFileSync(file, '');
    const session = newSession(id, file);

    session.alive = true;

    for (const line of [user(0, 'main', 'have an agent do it'), say(5, 'main'), say(60, 'feat/agent')]) {
      fold(session, line);
    }

    assert.ok(session.drift, 'unexplained as the lines are folded');

    writeFileSync(
      join(agents, 'agent-a1.jsonl'),
      `${[say(1, 'main', 'on it'), bash(30, 'main', 'git checkout -b feat/agent')]
        .map(line => JSON.stringify({ ...line, isSidechain: true }))
        .join('\n')}\n`,
    );

    settleDrift(session, LATER());
    assert.equal(moved(session), null, "the agent's checkout, found once the move is judged");
    fold(session, say(4000, 'feat/elsewhere'));
    settleDrift(session, LATER());

    assert.equal(
      moved(session),
      'feat/agent → feat/elsewhere',
      "an agent's command over an hour old and not naming it explains nothing",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Claude Code's branch lags the chat's own checkout — by hours, the command still names it", () => {
  const lagging = chat(
    user(0, 'main', 'start'),
    bash(5, 'main', 'git checkout -b feat/slow'),
    result(6, 'main'),
    say(7, 'main'),
    say(3 * 3600, 'feat/slow'),
  );

  assert.equal(moved(lagging), null, 'three hours later, the checkout named the branch');

  const restored = chat(
    user(0, 'main', 'tidy up'),
    bash(5, 'main', 'git checkout -- src/tax.js'),
    say(6, 'main'),
    say(2 * 3600, 'feat/other'),
  );

  assert.equal(moved(restored), 'main → feat/other', 'a checkout two hours before, not naming it, explains nothing');

  const stashed = chat(
    user(0, 'main', 'put it aside'),
    bash(5, 'main', 'git stash branch feat/stashed'),
    say(6, 'main'),
    say(2 * 3600, 'feat/stashed'),
  );

  assert.equal(moved(stashed), null, "git stash branch names the branch it makes: the chat's own, hours later");
});

test('commands that never change the branch explain nothing — merge-base and merge-tree not even as merge', () => {
  for (const cmd of [
    'git merge-base HEAD origin/main',
    'git merge-tree --write-tree --name-only HEAD origin/main',
    'git -C /Users/test/widgets merge-base --is-ancestor a b',
    'git stash',
    'git stash pop',
    'git stash list',
    'git pull --rebase',
    'git reset --hard origin/main',
    'git merge origin/main',
    'git fetch && git status',
  ]) {
    const session = chat(user(0, 'feat/x', 'go'), bash(5, 'feat/x', cmd), result(6, 'feat/x'), say(60, 'main'));

    assert.equal(moved(session), 'feat/x → main', `\`${cmd}\` a minute before does not hide a move`);
  }

  for (const cmd of [
    'git switch main',
    'git checkout -q main',
    'git rebase origin/main',
    'git worktree add ../wt',
    'git branch -m feat/y',
    'gh pr checkout 14',
    'git stash branch main',
  ]) {
    const session = chat(user(0, 'feat/x', 'go'), bash(5, 'feat/x', cmd), result(6, 'feat/x'), say(60, 'main'));

    assert.equal(moved(session), null, `\`${cmd}\` is the chat's own`);
  }
});

test('a git command of many options is read at once — each option one way (2026-10-14)', () => {
  for (const opts of [' --a'.repeat(24), ' --a=b'.repeat(22), ' -c -c'.repeat(20), ' -C "x"'.repeat(24)]) {
    const session = newSession(randomUUID(), null);
    const t0 = performance.now();

    fold(session, bash(5, 'feat/x', `git${opts} status`));

    assert.ok(
      performance.now() - t0 < 100,
      `\`git${opts.slice(0, 12)}… status\` folded in ${(performance.now() - t0).toFixed(0)} ms`,
    );

    assert.equal(session.gitCmds.length, 0, 'and it is no move');
  }

  const withOptions = chat(
    user(0, 'feat/x', 'go'),
    bash(
      5,
      'feat/x',
      'git -C /Users/test/widgets -c core.x=y --git-dir=/Users/test/widgets/.git --no-pager switch main',
    ),
    say(60, 'main'),
  );

  assert.equal(moved(withOptions), null, 'options before the subcommand still read');
});

test("the chat's own switch on the line after the one that first shows its branch: held, then no drift and nothing said", () => {
  const session = newSession(randomUUID(), null);

  session.alive = true;

  for (const line of [
    user(0, 'feat/a', 'start a branch for it'),
    bash(4, 'feat/a', 'git log --oneline -3'),
    result(5, 'feat/a', 'x'),
  ]) {
    fold(session, line);
  }

  // Claude Code writes the message's text line once its call has run: the text carries the new branch, the call a
  // second later on the next line
  fold(session, say(10, 'feat/new', 'Starting the branch.'));
  assert.ok(session.driftDue, 'a move no command of its own explains yet: held');
  assert.equal(settleDrift(session), false, 'its slack not past: not judged');
  assert.equal(moved(session), null, 'nothing shown while held');
  fold(session, bash(11, 'feat/new', 'git switch -c feat/new'));
  settleDrift(session, LATER());

  assert.deepEqual(
    [moved(session), session.driftDue, session.driftSaid ?? null],
    [null, null, null],
    "judged: the chat's own, never shown, never said",
  );

  // a long thought before the call: the same message, its lines' own times 9 s apart — still the chat's own; a later
  // message's checkout of it, 9 s on, is not
  const inMsg = (line, id) => ({ ...line, message: { ...line.message, id } });

  const slow = chat(
    user(0, 'feat/a', 'branch it'),
    inMsg(say(10, 'feat/slow', 'Thinking it over at length.'), 'msg_1'),
    inMsg(bash(19, 'feat/slow', 'git switch -c feat/slow'), 'msg_1'),
  );

  assert.equal(moved(slow), null, 'the same message names it, 9 s later by the clock');

  const other = chat(
    user(0, 'feat/a', 'go on'),
    inMsg(say(10, 'feat/other', 'Carrying on.'), 'msg_1'),
    inMsg(bash(19, 'feat/other', 'git checkout feat/other'), 'msg_2'),
  );

  assert.equal(moved(other), 'feat/a → feat/other', "another message's, past the slack: the move stands");

  const out = newSession(randomUUID(), null);

  out.alive = true;

  for (const line of [
    user(0, 'feat/a', 'run the tests'),
    bash(4, 'feat/a', 'npm test'),
    say(10, 'main', 'Still running.'),
  ]) {
    fold(out, line);
  }

  assert.equal(out.driftDue.working, true, 'seen while the chat is at work');
  assert.equal(moved(out), null, 'held first…');
  fold(out, say(11, 'main', 'Tests pass.'));
  settleDrift(out, LATER());

  assert.deepEqual(
    [moved(out), out.driftSaid],
    ['feat/a → main', 'feat/a\u2192main'],
    '…then shown, and said once: the alert for a chat at work',
  );

  const shown = driftOf(out);

  fold(out, say(12, 'main'));
  settleDrift(out, LATER());
  assert.equal(driftOf(out), shown, 'the same move, not said again');
});

test('through HEAD and back is no drift; through HEAD elsewhere is', () => {
  const back = chat(user(0, 'feat/x', 'go'), say(5, 'feat/x'), say(10, 'HEAD'), say(15, 'HEAD'), say(20, 'feat/x'));

  assert.equal(moved(back), null, 'a rebase by someone else, and back');

  assert.deepEqual(
    back.branches.map(branch => branch.name),
    ['feat/x', 'HEAD', 'feat/x'],
  );

  const elsewhere = chat(user(0, 'feat/x', 'go'), say(5, 'feat/x'), say(10, 'HEAD'), say(20, 'feat/y'));

  assert.equal(moved(elsewhere), 'feat/x → feat/y', 'detached, then landed elsewhere');
  const twice = chat(user(0, 'feat/x', 'go'), say(5, 'main'), say(10, 'feat/y'));

  assert.equal(moved(twice), 'feat/x → feat/y', 'moved twice: from where the chat was before anything moved');
  const returned = chat(user(0, 'feat/x', 'go'), say(5, 'main'), say(10, 'feat/x'));

  assert.equal(moved(returned), null, 'moved back where the chat was');
  const otherFolder = chat(user(0, 'feat/x', 'go'), { ...say(5, 'main'), cwd: '/Users/test/other' });

  assert.equal(moved(otherFolder), null, 'another folder is another branch');
});

test("the head is read from the checkout's HEAD file — a worktree's its own — and judged against the lines", () => {
  const dir = realpathSync(tmpDir('peix-head-'));
  const repo = join(dir, 'widgets');
  const wt = join(dir, 'widgets-wt');

  const git = (cwd, ...args) =>
    execFileSync('git', ['-C', cwd, ...args], {
      stdio: 'pipe',
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    });

  try {
    mkdirSync(join(repo, 'src'), { recursive: true });
    git(repo, 'init', '-q', '-b', 'main');
    writeFileSync(join(repo, 'a.txt'), 'a\n');
    git(repo, 'add', '.');
    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'one');
    assert.equal(headOf(repo), 'main');
    assert.equal(headOf(join(repo, 'src')), 'main', 'from a folder inside it');
    git(repo, 'worktree', 'add', '-q', '-b', 'feat/wt', wt);
    assert.deepEqual([headOf(wt), headOf(repo)], ['feat/wt', 'main'], 'a worktree has a HEAD of its own');
    git(repo, 'checkout', '-q', '--detach');
    assert.equal(headOf(repo), 'HEAD', 'detached, as Claude Code writes it');
    assert.equal(headOf(dir), null, 'no checkout');
    git(repo, 'checkout', '-q', 'main');

    const session = chat(
      { ...user(0, 'feat/tax-rounding', 'round it'), cwd: repo },
      { ...rest(1, 'feat/tax-rounding'), cwd: repo },
    );

    const now = T0 + 60_000;

    assert.equal(noteHead(session, headOf(repo), now), true);
    assert.equal(session.headNow, 'main');
    assert.equal(moved(session), null, 'seen once: judged on a later look');
    noteHead(session, 'main', now + 1000);
    assert.equal(moved(session), null, '…one past the slack');
    noteHead(session, 'main', now + 2000);

    assert.equal(
      moved(session),
      'feat/tax-rounding → main',
      "the folder is on main, the chat's lines on feat/tax-rounding",
    );

    assert.equal(noteHead(session, 'main', now + 10_000), false, 'the same move, judged once');
    settleDrift(session, LATER());
    const said = session.driftSaid; // the news so far: the disk's move, said

    fold(session, { ...say(70, 'main'), cwd: repo });
    noteHead(session, 'main', now + 12_000);

    assert.equal(
      moved(session),
      'feat/tax-rounding → main',
      "the lines catching up are held — the disk's word shown meanwhile",
    );

    settleDrift(session, LATER());
    noteHead(session, 'main', now + 14_000);

    assert.deepEqual(
      [moved(session), session.driftSaid],
      ['feat/tax-rounding → main', said],
      'judged: the same move, not said again',
    );

    noteHead(session, 'feat/tax-rounding', now + 20_000);
    assert.equal(moved(session), null, "back on the chat's branch");
    noteHead(session, 'HEAD', now + 30_000);

    assert.equal(
      moved(session),
      'feat/tax-rounding → main',
      "detached says nothing of its own: the transcript's move stands",
    );

    const own = chat(
      { ...user(0, 'feat/a', 'switch'), cwd: repo },
      { ...bash(5, 'feat/a', 'git checkout main'), cwd: repo },
    );

    look(own, 'main', T0 + 2 * 3600_000);
    assert.equal(moved(own), null, 'its own checkout, its lines not caught up yet — however long that takes');
    const late = chat({ ...user(0, 'feat/a', 'make a branch'), cwd: repo });

    noteHead(late, 'feat/late', now); // its switch has run; the message that made it is not written yet
    fold(late, { ...bash(65, 'feat/late', 'git switch -c feat/late'), cwd: repo });
    settleDrift(late, LATER());
    noteHead(late, 'feat/late', now + 2000);

    assert.equal(
      moved(late),
      null,
      'the HEAD file moved before the line that moved it was written: its own, on the second look',
    );

    // …and written after the second look: `git switch -c feat/slow && npm ci`, the message a minute later (2026-10-14)
    for (const lag of ['feat/slow', 'feat/a']) {
      // its lines carrying the new branch, or still the old one
      const slow = chat({ ...user(0, 'feat/a', 'make a branch and install'), cwd: repo });

      noteHead(slow, 'feat/slow', now + 8000);
      noteHead(slow, 'feat/slow', now + 18_000);
      settleDrift(slow, LATER());

      assert.deepEqual(
        [moved(slow), slow.driftSaid ?? null],
        [null, null],
        `at work, no line of its own since: held, nothing said (${lag})`,
      );

      noteHead(slow, 'feat/slow', now + 60_000);
      assert.equal(moved(slow), null, `…a minute on still (${lag})`);
      fold(slow, { ...bash(1, lag, 'git switch -c feat/slow && npm ci'), cwd: repo });
      settleDrift(slow, LATER());
      noteHead(slow, 'feat/slow', now + 70_000);
      settleDrift(slow, LATER());

      assert.deepEqual(
        [moved(slow), slow.driftSaid ?? null],
        [null, null],
        `the line that moved it come in: its own, never shown (${lag})`,
      );
    }

    const long = chat({ ...user(0, 'feat/a', 'install it all'), cwd: repo });

    look(long, 'feat/long', now);
    noteHead(long, 'feat/long', now + 5 * 60_000); // DISK_HOLD_MS
    assert.equal(moved(long), 'feat/a → feat/long', 'held five minutes at most: then shown');
    fold(long, { ...bash(2, 'feat/a', 'git switch feat/long && npm ci'), cwd: repo });
    settleDrift(long, LATER());
    noteHead(long, 'feat/long', now + 5 * 60_000 + 10_000);
    assert.equal(moved(long), null, 'the line that moved it, come in later still: its own after all, and gone');
    const busy = chat({ ...user(0, 'feat/a', 'go on'), cwd: repo });

    look(busy, 'main', now);
    assert.equal(moved(busy), null, 'held while nothing of its own has come in…');
    fold(busy, { ...say(80, 'feat/a', 'Still on it.'), cwd: repo });
    settleDrift(busy, LATER());
    noteHead(busy, 'main', now + 12_000);
    assert.equal(moved(busy), 'feat/a → main', "…a line in, and no git of its own: someone else's move, shown");

    const heard = chat({ ...user(0, 'feat/a', 'go'), cwd: repo }, { ...rest(1, 'feat/a'), cwd: repo });

    look(heard, 'main', now);
    assert.equal(moved(heard), 'feat/a → main');
    fold(heard, { ...user(100, 'feat/a', 'fine, stay on main'), cwd: repo });
    noteHead(heard, 'main', now + 120_000);
    assert.equal(moved(heard), null, 'your word took the head as it stood, the line still saying feat/a');
    fold(heard, { ...say(130, 'main'), cwd: repo });
    settleDrift(heard, LATER());
    assert.equal(moved(heard), null, '…and the lines catching up later are no move either');

    const twice = chat(
      { ...user(0, 'feat/a', 'go'), cwd: repo },
      { ...say(10, 'main'), cwd: repo },
      { ...rest(11, 'main'), cwd: repo },
    );

    look(twice, 'feat/b', now);

    assert.equal(
      moved(twice),
      'feat/a → feat/b',
      "the disk's newer word, from where the chat was before anything moved",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a reftable checkout's branch is git's word, not its HEAD file's stub (2026-10-14)", context => {
  const dir = realpathSync(tmpDir('peix-head-'));
  const repo = join(dir, 'widgets');
  const wt = join(dir, 'widgets-wt');

  const git = (cwd, ...args) =>
    execFileSync('git', ['-C', cwd, ...args], {
      stdio: 'pipe',
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    });

  try {
    try {
      git(dir, 'init', '-q', '--ref-format=reftable', '-b', 'main', repo);
    } catch {
      return context.skip('this git has no reftable');
    }

    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'one');
    assert.equal(headOf(repo), 'main', 'not `.invalid`');
    git(repo, 'checkout', '-q', '-b', 'feat/x');
    assert.equal(headOf(repo), 'feat/x', 'asked again once the tables changed');
    git(repo, 'worktree', 'add', '-q', '-b', 'feat/wt', wt);
    assert.deepEqual([headOf(wt), headOf(repo)], ['feat/wt', 'feat/x'], "a worktree's its own");
    git(repo, 'checkout', '-q', '--detach');
    assert.equal(headOf(repo), 'HEAD', 'detached');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Claude in a folder of the same checkout is on the same branch; a worktree inside it is another (2026-10-14)', () => {
  const dir = realpathSync(tmpDir('peix-tree-'));
  const repo = join(dir, 'widgets');
  const wt = join(repo, '.claude', 'worktrees', 'feat-wt');

  try {
    mkdirSync(join(repo, '.git'), { recursive: true });
    mkdirSync(join(repo, 'src'));
    mkdirSync(wt, { recursive: true });
    writeFileSync(join(wt, '.git'), `gitdir: ${join(repo, '.git', 'worktrees', 'feat-wt')}\n`);
    const in_ = (line, cwd) => ({ ...line, cwd });
    const session = chat(in_(user(0, 'feat/a', 'go'), repo), in_(say(5, 'feat/a'), repo), in_(say(20, 'main'), repo));

    assert.equal(moved(session), 'feat/a → main');
    fold(session, in_(say(30, 'main'), join(repo, 'src')));
    settleDrift(session, LATER());
    assert.equal(moved(session), 'feat/a → main', 'a line from its src folder keeps the move');
    fold(session, in_(say(40, 'main'), repo));
    settleDrift(session, LATER());
    assert.equal(moved(session), 'feat/a → main', '…and back at the top it stands');
    fold(session, in_(say(50, 'feat/wt'), wt));
    settleDrift(session, LATER());
    assert.equal(moved(session), null, 'a worktree inside the repo is a checkout of its own');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** The `alert` events of a server's stream, from its snapshot on (as reindex.test reads them). */
async function alerts(url, key) {
  const res = await fetch(`${url}events?key=${key}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const got = [];

  const { promise: snapshot, resolve } = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers());

  (async () => {
    let buf = '';

    for (;;) {
      const { value, done } = await reader.read();

      if (done) break;
      buf += dec.decode(value, { stream: true });
      let index;

      while ((index = buf.indexOf('\n\n')) >= 0) {
        const match = /^event: (\w+)\ndata: (.*)$/s.exec(buf.slice(0, index));

        buf = buf.slice(index + 2);
        if (match?.[1] === 'snapshot') resolve();
        if (match?.[1] === 'alert') got.push(JSON.parse(match[2]));
      }
    }
  })().catch(() => {});

  await snapshot;
  return { got, stop: () => reader.cancel().catch(() => {}) };
}

test('a restart says no move again and keeps the one set aside (2026-10-14)', { timeout: 120_000 }, async () => {
  const dir = realpathSync(tmpDir('peix-boot-'));
  const repo = join(dir, 'widgets');
  const claude = tmpDir('peix-fx-');

  const git = (...args) =>
    execFileSync('git', ['-C', repo, ...args], {
      stdio: 'pipe',
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    });

  const sleeps = [0, 1].map(() => spawn('sleep', ['120'], { stdio: 'ignore' })); // a live pid each: any will do
  let srv;
  let a1;
  let a2;

  try {
    mkdirSync(repo);
    git('init', '-q', '-b', 'feat/a');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'one');
    const proj = join(claude, 'projects', slugOf(repo));

    mkdirSync(proj, { recursive: true });
    mkdirSync(join(claude, 'sessions'));

    const line = (id, ms, type, content, extra = {}) =>
      `${JSON.stringify({
        isSidechain: false,
        userType: 'external',
        entrypoint: 'cli',
        cwd: repo,
        sessionId: id,
        version: 'fixture',
        gitBranch: 'feat/a',
        parentUuid: null,
        uuid: randomUUID(),
        timestamp: new Date(Date.now() + ms).toISOString(),
        type,
        message: { role: type, content, ...extra },
      })}\n`;

    const working = (id, ms) =>
      line(id, ms, 'assistant', [{ type: 'text', text: 'Still on it.' }], {
        model: 'fixture-1',
        id: `msg_${randomUUID().slice(0, 8)}`,
        stop_reason: 'tool_use',
      });

    const chats = sleeps.map(sleeper => {
      // two chats at work in the checkout, their lines on feat/a
      const id = randomUUID();
      const file = join(proj, `${id}.jsonl`);

      writeFileSync(file, line(id, -60_000, 'user', [{ type: 'text', text: 'round the tax' }]) + working(id, -50_000));

      writeFileSync(
        join(claude, 'sessions', `${sleeper.pid}.json`),
        JSON.stringify({
          pid: sleeper.pid,
          sessionId: id,
          cwd: repo,
          startedAt: Date.now() - 3600_000,
          version: 'fixture',
          kind: 'interactive',
          entrypoint: 'cli',
          status: 'busy',
          statusUpdatedAt: Date.now(),
        }),
      );

      return { id, file };
    });

    const [acked, other] = chats;

    srv = await startTestServer({ claudeDir: claude, env: { REGISTRY_POLL_MS: '3000' } });
    const sum = async id => (await srv.api('api/sessions')).body.sessions.find(session => session.id === id);

    a1 = await alerts(srv.url, srv.key);
    await waitFor(async () => (await sum(other.id))?.headNow === 'feat/a', { what: 'the checkout read' });
    git('checkout', '-q', '-b', 'main'); // someone moves it under both

    await waitFor(async () => (await sum(other.id))?.headNow === 'main' && (await sum(acked.id))?.headNow === 'main', {
      what: 'the move seen',
    });

    for (const target of chats) appendFileSync(target.file, working(target.id, 0)); // a line of each's own, after it: judged

    await waitFor(() => a1.got.filter(alert => alert.kind === 'drift').length === 2, {
      timeout: 30_000,
      what: 'both told',
    });

    assert.equal((await srv.post(`api/sessions/${acked.id}/drift`, {})).status, 200, 'one set aside');
    a1.stop();

    await srv.restart();
    a2 = await alerts(srv.url, srv.key); // the stream waits for the boot: the boot's look is behind it
    appendFileSync(acked.file, working(acked.id, 1000));
    appendFileSync(other.file, working(other.id, 1000)); // lines in before the next look
    await sleep(7500); // two looks and the alerts' debounce

    assert.deepEqual(
      a2.got.filter(alert => alert.kind === 'drift'),
      [],
      'nobody told again',
    );

    assert.deepEqual(
      JSON.parse(readFileSync(join(srv.dir, 'state.json'), 'utf8')).driftAcks,
      { [acked.id]: 'feat/a\u2192main' },
      'the set-aside kept',
    );

    assert.deepEqual(
      [(await sum(acked.id)).drift, (await sum(other.id)).drift?.to],
      [null, 'main'],
      'aside still, and the other shown still',
    );
  } finally {
    a1?.stop();
    a2?.stop();
    await srv?.stop();
    for (const sleeper of sleeps) sleeper.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
