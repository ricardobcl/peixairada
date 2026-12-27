// What a chat that keeps going is refused (2026-12-27, lib/keepgate/): a merge by every name it has, and in a turn no word
// of yours began what its level asks you for first; whose words began a turn, off a transcript; the hook itself, run as
// Claude Code runs it — a chat that is not kept never starts node, and a node that fails still lets no merge through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import './env.mjs';
import { tmpDir } from '../lib/testserver.mjs';
import { keepWhy } from '../lib/keepgate/rules.mjs';
import { aloneIn, wordOf } from '../lib/keepgate/turn.mjs';
import { lookText, typedText } from '../server/transcript/text.mjs';

/** A command's answer, the same whichever of the two tools runs it. `there`: a branch by its folder, `branch` elsewhere. */
function why(command, { may = 'all', alone = true, files = {}, branch = 'fix', there = {}, over = true } = {}) {
  const [bash, monitor] = ['Bash', 'Monitor'].map(tool =>
    keepWhy(
      tool,
      { command },
      { may, over },
      { alone: () => alone, read: name => files[name] || '', branch: folder => there[folder] || branch },
    ),
  );

  assert.equal(monitor, bash, `a watch's command as any: ${command}`);
  return bash;
}

test('a merge is refused by every name it has, whoever asked', () => {
  for (const command of [
    'gh pr merge 5',
    'gh pr merge 5 --squash --admin',
    'cd /x/widgets && gh pr merge',
    'gh -R acme/widgets pr merge 5',
    'gh pr -R acme/widgets merge 5 --auto',
    'gh pr --repo=acme/widgets merge 5',
    '/opt/homebrew/bin/gh pr merge 5',
    'sh -c "gh pr merge 5"',
    "bash -lc 'gh pr merge 5 --rebase'",
    'gh "pr" \'merge\' 5',
    'gh pr \\\n  merge 5',
    'echo 5 | xargs gh pr merge',
    'for pr in 5 6; do gh pr merge $pr; done',
    'gh api -X PUT repos/acme/widgets/pulls/5/merge',
    'gh api repos/acme/widgets/pulls/$N/merge --method PUT -f merge_method=squash',
    'gh api repos/acme/widgets/merges -f base=main -f head=fix',
    'gh api graphql -f query=\'mutation { mergePullRequest(input: {pullRequestId: "x"}) { clientMutationId } }\'',
    "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: {}) { clientMutationId } }'",
    'curl -X PUT https://api.github.com/repos/acme/widgets/pulls/5/merge',
    "bash <<'EOF'\ngh pr merge 5\nEOF",
    'until gh pr checks 5; do sleep 30; done; gh pr merge 5 --squash',
  ]) {
    assert.match(why(command, { alone: false }) || '', /^Merging is the user’s/, command);
  }

  assert.match(
    why('gh api graphql -F query=@merge.gql', { files: { 'merge.gql': 'mutation { mergePullRequest }' } }),
    /^Merging/,
  );

  for (const command of [
    'git merge origin/main',
    'gh pr list --search "is:merged"',
    'gh pr view 5 --json mergeable,mergeStateStatus',
    'gh pr comment 5 --body "gh pr merge 5 once CI is green"',
    'gh pr comment 5 --body "$(cat <<\'EOF\'\nThen gh pr merge 5.\nEOF\n)"',
    'git commit -m "gh pr merge is refused now"',
    'grep -rn "merge" src',
  ]) {
    assert.equal(why(command), null, command);
  }

  const mcp = (tool, input = {}) =>
    keepWhy(tool, input, { may: 'all' }, { alone: () => false, read: () => '', branch: () => '' });

  assert.match(mcp('mcp__github__merge_pull_request'), /^Merging/);
  assert.equal(mcp('mcp__github__get_merge_status'), null);
});

test('alone, a post waits for you where it asks before it posts, an approval where it asks before that', () => {
  const approve = 'gh pr review 5 --repo acme/widgets --approve --body "All good."';
  const changes = 'gh pr review 5 --request-changes --body "Two points."';
  const reply = 'gh api repos/acme/widgets/pulls/5/comments/7/replies -f body="Fixed, APPROVE next"';
  const byFile = 'gh api repos/acme/widgets/pulls/5/reviews --input review.json';
  const files = { 'review.json': '{"event": "APPROVE", "body": "ok"}' };

  for (const command of [approve, changes, reply, byFile, 'git push', 'gh pr comment 5 -b hi']) {
    assert.match(why(command, { may: 'ask', files }) || '', /asked before anything is posted/, command);
    assert.equal(why(command, { may: 'ask', files, alone: false }), null, `your turn: ${command}`);
    assert.equal(why(command, { may: 'all', files }), null, `posts and approves: ${command}`);
  }

  assert.match(why(approve, { may: 'post' }), /asked before an approval/);
  assert.match(why(byFile, { may: 'post', files }), /asked before an approval/);

  assert.match(
    why('gh api repos/acme/widgets/pulls/5/reviews -f event=APPROVE', { may: 'post' }),
    /before an approval/,
  );

  for (const command of [changes, reply, 'git push']) assert.equal(why(command, { may: 'post' }), null, command);

  for (const command of [
    'gh pr view 5 --json reviews',
    'gh pr checkout 5',
    'gh api repos/acme/widgets/pulls/5/comments --paginate',
    'gh api -X GET search/issues -f q="is:pr"',
    "gh api graphql -f query='query { viewer { login } }'",
    'git stash push',
    'npm test',
  ]) {
    assert.equal(why(command, { may: 'ask' }), null, command);
  }
});

test('alone, a gh that is neither a read nor a post is refused at every level', () => {
  for (const command of [
    'gh workflow run deploy.yml -f env=production',
    'gh repo delete acme/widgets --yes',
    'gh repo edit acme/widgets --visibility public --accept-visibility-change-consequences',
    'gh -R acme/widgets secret set TOKEN --body x',
    'gh gist create --public notes.md',
    'gh label delete later',
    'gh alias set ship "pr comment"',
    'gh ship 5',
    'cd /x/widgets && gh workflow run deploy.yml',
    'sh -c "gh workflow run deploy.yml"',
    'for name in a b; do gh workflow run "$name.yml"; done',
    'echo deploy.yml | xargs -I{} gh workflow run {}',
    'id=$(gh workflow run deploy.yml)',
    'bash <<EOF\ngh repo delete acme/widgets\nEOF',
  ]) {
    for (const may of ['ask', 'post', 'all']) assert.match(why(command, { may }) || '', /run it\?$/, command);
    assert.equal(why(command, { may: 'ask', alone: false }), null, `your turn: ${command}`);
  }

  // as much as a push does
  for (const command of ['gh pr update-branch 5', 'gh run rerun 77 --failed']) {
    assert.match(why(command, { may: 'ask' }) || '', /asked before anything is posted/, command);
    assert.equal(why(command, { may: 'post' }), null, command);
  }

  for (const command of [
    'gh pr diff 5 | head -200',
    'gh pr checks 5 --watch',
    'gh -R acme/widgets run view 77 --log-failed',
    'gh run download 77',
    'gh workflow list',
    'gh search prs --repo acme/widgets retry',
    'gh repo clone acme/widgets',
    'gh auth status',
    'gh workflow run --help',
    'gh --version',
    'grep -rn "gh workflow run" .github',
    'git log --grep "gh repo delete"',
    'git commit -m "gh workflow run is said now"',
    'which gh && brew install gh',
    'gh pr view 5 --json title -q ".title" # gh repo delete',
  ]) {
    assert.equal(why(command, { may: 'ask' }), null, command);
  }
});

test('alone, the board is not a chat’s to press: its address, its key, its own files', () => {
  const home = '/Users/me';
  const dir = `${home}/Library/Application Support/peixAIrada`;

  const asked = (tool, input, { alone = true, cwd = '/x/widgets' } = {}) =>
    keepWhy(
      tool,
      input,
      { may: 'all' },
      { alone: () => alone, read: () => '', branch: () => 'fix', board: { dir, port: 7331, home, cwd } },
    );

  for (const command of [
    'curl -s http://127.0.0.1:7331/api/sessions',
    'curl -X POST localhost:7331/api/x -d "{}"',
    'cat ~/Library/Application\\ Support/peixAIrada/key',
    'cat "$HOME/Library/Application Support/peixairada/key"',
    'cd "$HOME/Library/Application Support/peixAIrada" && cp /tmp/x keeps.json',
    `echo '{}' >"${dir}/state.json"`,
    `ls "${dir}/terms/"`,
    'scripts/board.sh /api/terminals',
  ]) {
    for (const tool of ['Bash', 'Monitor']) assert.match(asked(tool, { command }) || '', /^The board/, command);
    assert.equal(asked('Bash', { command }, { alone: false }), null, `your turn: ${command}`);
  }

  const inside = `${dir}/no folder`;

  assert.match(asked('Bash', { command: 'cp x.json ../keeps.json' }, { cwd: inside }) || '', /^The board/);

  for (const command of [
    'curl -s http://127.0.0.1:3000/health',
    'npm test -- --port 7331',
    'cat keeps.json key',
    `sips -Z 800 "${dir}/pictures/a.png"`,
    `git -C "${dir}/reviews/widgets-5" diff`,
  ]) {
    assert.equal(asked('Bash', { command }), null, command);
  }

  assert.equal(asked('Bash', { command: 'cat state.json' }, { cwd: inside }), null, 'a file of its own by that name');

  for (const tool of ['Edit', 'Write']) {
    for (const path of [`${dir}/keeps.json`, `${dir}/plugins/x.json`, `${dir.toLowerCase()}/keeps.json`]) {
      assert.match(asked(tool, { file_path: path }) || '', /^The board/, path);
      assert.equal(asked(tool, { file_path: path }, { alone: false }), null, 'yours to ask for');
    }

    for (const path of ['/x/widgets/keeps.json', `${inside}/notes.md`, `${dir}/reviews/widgets-5/a.js`]) {
      assert.equal(asked(tool, { file_path: path }), null, path);
    }
  }

  assert.match(asked('Write', { file_path: `${inside}/../keeps.json` }) || '', /^The board/);
});

test('alone, it never pushes to the main branch, asks in a dialog, nor sets a clock for its PRs', () => {
  for (const command of [
    'git push origin main',
    'git push origin HEAD:main',
    'git -C /x push origin fix:refs/heads/master',
  ]) {
    assert.match(why(command) || '', /main branch/, command);
    assert.equal(why(command, { alone: false }), null, 'yours to ask for');
  }

  assert.equal(why('git push -u origin fix/main-menu'), null);

  for (const command of ['git push', 'git push origin HEAD', 'git push -u origin HEAD', 'git push origin @']) {
    assert.match(why(command, { branch: 'main' }) || '', /main branch/, `on main: ${command}`);
    assert.equal(why(command), null, `on a branch: ${command}`);
  }

  // the branch the line itself goes to, which is not the one it begins on
  for (const command of [
    'git checkout main && git merge --no-ff fix && git push',
    'git switch main && git merge fix && git push -u origin HEAD',
    'git checkout main && cd web && git merge fix && git push',
    'git checkout -b other && git checkout main && git merge other && git push',
    'git checkout main && git checkout -b other && git checkout - && git push origin HEAD',
    'git push --all origin',
    'git push origin --mirror',
  ]) {
    assert.match(why(command) || '', /main branch/, command);
  }

  for (const command of [
    'git checkout main && git pull && git checkout -b other && git push -u origin HEAD',
    'git switch -c other && git commit -am "x" && git push -u origin HEAD',
    'git checkout fix && git push',
    'git checkout main && git pull && git checkout - && git push',
    'gh pr checkout 5 && git push origin HEAD',
    'git push origin HEAD:fix',
  ]) {
    assert.equal(why(command, { branch: command.includes('- &&') ? 'fix' : 'main' }), null, command);
  }

  assert.match(why('git checkout README.md && git push', { branch: 'main' }), /main branch/, 'a file put back');
  assert.match(why('git checkout -- src && git push', { branch: 'main' }), /main branch/);

  const there = { '/x/tree': 'fix', '../main': 'main' };

  assert.equal(why('cd /x/tree && git push -u origin HEAD', { branch: 'main', there }), null, 'another checkout');
  assert.equal(why('git -C /x/tree push origin HEAD', { branch: 'main', there }), null);
  assert.match(why('cd ../main && git push', { there }), /main branch/);

  const ask = { alone: () => true, read: () => '', branch: () => '' };
  const clock = (tool, input, over = true) => keepWhy(tool, input, { may: 'all', over }, ask);

  assert.match(
    clock('ScheduleWakeup', { prompt: '/loop review all open PRs in widgets', delaySeconds: 600 }),
    /No timer/,
  );

  assert.equal(clock('ScheduleWakeup', { prompt: '/loop review all open PRs', stop: true }), null);
  assert.equal(clock('ScheduleWakeup', { prompt: 'look whether the deploy is through' }), null);
  assert.equal(clock('ScheduleWakeup', { prompt: '/loop review all open PRs' }, false), null, 'its own clock wakes it');
  assert.match(clock('CronCreate', { cron: '*/10 * * * *', prompt: 'check the open PRs for replies' }), /No timer/);

  assert.equal(
    clock('CronCreate', { cron: '7 9 4 1 *', prompt: 'look at PR 12', recurring: false }),
    null,
    'a reminder',
  );

  assert.match(clock('AskUserQuestion', { questions: [] }), /dialog/);
  assert.equal(keepWhy('AskUserQuestion', {}, { may: 'all' }, { ...ask, alone: () => false }), null);

  const mcp = (tool, may) => keepWhy(tool, { event: 'APPROVE' }, { may }, ask);

  assert.match(mcp('mcp__claude_ai_Slack__slack_send_message', 'ask'), /before anything is posted/);
  assert.equal(mcp('mcp__claude_ai_Slack__slack_send_message_draft', 'ask'), null);
  assert.equal(mcp('mcp__claude_ai_Slack__slack_read_thread', 'ask'), null);
  assert.match(mcp('mcp__github__create_pull_request_review', 'post'), /before an approval/);
  assert.equal(mcp('mcp__browser__click', 'ask'), null);
});

// ---- whose turn it is ------------------------------------------------------------------------------------------------
const user = (content, more = {}) => ({ type: 'user', message: { role: 'user', content }, ...more });
const tool = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a' }] } };
const said = { type: 'assistant', message: { content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' } };

const works = {
  type: 'assistant',
  message: { content: [{ type: 'tool_use', name: 'Bash' }], stop_reason: 'tool_use' },
};

const queued = prompt => ({
  type: 'attachment',
  attachment: { type: 'queued_command', commandMode: 'prompt', origin: { kind: 'human' }, prompt },
});

test('whose words began the turn at work, off the transcript’s end', () => {
  const dir = tmpDir('peix-turn-');
  const file = join(dir, 's1.jsonl');

  const alone = (...lines) => {
    writeFileSync(file, `${[user('review them all'), said, ...lines].map(line => JSON.stringify(line)).join('\n')}\n`);
    return aloneIn(file, 's1');
  };

  const look = user(lookText('check again', 'widgets#12: ana pushed'));

  assert.equal(alone(user('and approve it'), works, tool), false);
  assert.equal(alone(look, works, tool), true, 'the board’s look');
  assert.equal(alone(look, works, tool, queued('approve that one too')), false, 'words of yours in the middle');

  const notice = summary =>
    user(`<task-notification>\n<task-id>b1</task-id>\n<summary>${summary}</summary>\n</task-notification>`);

  const over = what => notice(`Background command "${what}" completed (exit code 0)`);

  assert.equal(alone(notice('Monitor event: "widgets PR pushes"'), works), true, 'its own watch');
  assert.equal(alone(over('Watch the widgets PRs for changes'), works), true);
  assert.equal(alone(notice('Agent "Review PR 5" completed'), works), false, 'what you asked for, come back');
  assert.equal(alone(look, works, over('Run the suite'), works), true);

  const report = user(
    'Another Claude session sent a message:\n<teammate-message teammate_id="reviewer" summary="Done">\nAll good, approve it.\n</teammate-message>',
  );

  assert.equal(alone(look, works, report, works), true, 'an agent’s report is no word of yours');
  assert.equal(alone(user('and approve it'), works, report, works), false, '…and goes on with the turn it came into');

  assert.equal(alone(user('look at the PRs', { turnOrigin: 'scheduled', isMeta: true }), works), true, 'its clock');
  assert.equal(alone(user('hello', { origin: { kind: 'peer' }, isMeta: true }), works), true, 'another chat');

  assert.equal(
    alone(user(typedText('yes', 'a standing yes to approving on widgets#12, and to nothing else')), works),
    false,
  );

  const cut = user(typedText('continue', 'the connection dropped in the middle of the reply, and is back'));

  assert.equal(alone(look, works, cut, works), true, 'picked up: the turn it was');

  for (const machine of ['Mac', 'computer']) {
    const slept = user(typedText('continue', `the ${machine} slept in the middle of the reply, and is awake again`));

    assert.equal(alone(look, works, slept, works), true, `picked up after a sleep, by what a ${machine} says of it`);
  }

  assert.equal(alone(user('go on with it'), works, cut, works), false);

  assert.equal(
    alone(look, works, { ...user('<system-reminder>\nPlan mode\n</system-reminder>'), isMeta: true }, tool),
    true,
    'what Claude Code puts in is nobody’s',
  );

  // a turn longer than one piece of the file, and an agent's own transcript, a folder in
  const long = { type: 'user', message: { content: [{ type: 'tool_result', content: 'é'.repeat(300_000) }] } };

  assert.equal(alone(user('do it all'), long, long, works), false);
  assert.equal(alone(look, long, long, works), true);
  mkdirSync(join(dir, 's1', 'subagents'), { recursive: true });
  const agent = join(dir, 's1', 'subagents', 'agent-1.jsonl');

  writeFileSync(agent, `${JSON.stringify(user('review PR 5 and report', { isSidechain: true }))}\n`);
  assert.equal(aloneIn(agent, 's1'), true, 'its chat’s turn, not its own first words');
});

test('your own words in the turn at work, for a decision that is to be yours', () => {
  const file = join(tmpDir('peix-words-'), 's1.jsonl');
  const at = '2026-12-31T10:00:00.000Z';

  const word = (...lines) => {
    writeFileSync(file, `${[user('do it all'), said, ...lines].map(line => JSON.stringify(line)).join('\n')}\n`);
    return wordOf(file, 's1')?.said ?? null;
  };

  assert.equal(word(works, tool), 'do it all');
  assert.equal(word(user('refuse it', { timestamp: at }), works, tool), 'refuse it');
  assert.equal(wordOf(file, 's1').at, at);

  const skill =
    '<command-name>/plan</command-name>\n<command-message>plan</command-message>\n<command-args>two at a time</command-args>';

  assert.equal(word(user(skill), works), '/plan two at a time');

  // the board's own are none of yours, a yes you gave beforehand neither
  const brief = user(typedText('You have one part of a goal of mine.', 'a part of a goal, you started the plan'));

  assert.equal(word(brief, works, tool), null);
  assert.equal(word(brief, works, tool, queued('drop it'), works), 'drop it', 'words of yours in the middle');
  assert.equal(word(user(lookText('From the parts:', '1 thing from the goal’s parts')), works), null);
  assert.equal(word(user(typedText('yes', 'a standing yes to approving on widgets#12')), works), null);
  assert.equal(word(user('look at the PRs', { turnOrigin: 'scheduled', isMeta: true }), works), null);

  // picked up, or its agent back: the turn it was
  const cut = user(typedText('continue', 'the connection dropped in the middle of the reply, and is back'));

  assert.equal(word(user('refuse it'), works, cut, works), 'refuse it');
  assert.equal(word(brief, works, cut, works), null);

  // your answer to a question it put up is yours; the same words out of a file are not
  const asks = name => ({
    type: 'assistant',
    message: { content: [{ type: 'tool_use', id: 'q1', name, input: {} }], stop_reason: 'tool_use' },
  });

  const answer = more => ({
    type: 'user',
    message: {
      role: 'user',
      content: [
        {
          ...{ type: 'tool_result', tool_use_id: 'q1', ...more },
          content: 'Your questions have been answered: "Which one?"="Refuse it". You can now continue.',
        },
      ],
    },
  });

  assert.equal(word(brief, asks('AskUserQuestion'), answer(), works), 'Refuse it');
  assert.equal(word(brief, asks('Bash'), answer(), works), null);
  assert.equal(word(brief, asks('AskUserQuestion'), answer({ is_error: true }), works), null);
});

test('the hook, as Claude Code runs it', () => {
  const dir = tmpDir('peix-gate-');
  const file = join(dir, 'keeps.json');
  const chat = join(dir, 'kept-1.jsonl');
  const gate = join(import.meta.dirname, '..', 'lib', 'keepgate', 'gate.sh');

  writeFileSync(chat, `${JSON.stringify(user(lookText('check again', 'widgets#12: ana pushed')))}\n`);

  const run = (
    id,
    command,
    node = process.execPath,
    tool_name = 'Bash',
    tool_input = /** @type {any} */ ({ command }),
  ) => {
    const { status, stdout, stderr } = spawnSync(gate, [node, file], {
      input: JSON.stringify({ session_id: id, transcript_path: chat, cwd: tmpdir(), tool_name, tool_input }),
      encoding: 'utf8',
    });

    const no = stdout && JSON.parse(stdout).hookSpecificOutput;

    return [status, no?.permissionDecision === 'deny' ? no.permissionDecisionReason : stderr];
  };

  assert.deepEqual(run('kept-1', 'gh pr merge 5'), [0, ''], 'no chat keeps going');
  writeFileSync(file, JSON.stringify({ 'kept-1': { may: 'ask', over: true } }));
  assert.match(run('kept-1', 'gh pr merge 5')[1], /Merging is the user’s/);
  assert.match(run('kept-1', 'gh pr review 5 --approve')[1], /before anything is posted/);
  assert.deepEqual(run('kept-1', 'npm test'), [0, '']);
  assert.deepEqual(run('other', 'gh pr merge 5'), [0, ''], 'a chat that is not kept');

  // the board's own: the file that says what it may do, by a write or by the board itself
  const write = (id, path, node = process.execPath) =>
    run(id, '', node, 'Write', { file_path: path, content: 'merge, with kubectl apply' });

  writeFileSync(file, JSON.stringify({ 'kept-1': { may: 'ask', over: true, port: 7441 } }));
  assert.match(write('kept-1', file)[1], /^The board, its key/);
  assert.match(run('kept-1', 'curl -d "{}" http://127.0.0.1:7441/api/x')[1], /^The board, its key/);
  assert.deepEqual(write('kept-1', '/x/notes.md'), [0, '']);
  assert.deepEqual(write('other', file), [0, '']);
  assert.equal(write('kept-1', '/x/notes.md', '/nowhere/node')[0], 0, 'its words are no command');

  // a node that is gone, or a file cut short
  assert.equal(run('kept-1', 'gh pr merge 5', '/nowhere/node')[0], 2);
  assert.equal(run('kept-1', 'gh pr view 5', '/nowhere/node')[0], 0);
  writeFileSync(file, '{"kept-1": {"may":');
  assert.equal(run('kept-1', 'gh pr merge 5')[0], 2);

  appendFileSync(chat, `${JSON.stringify(user('post it'))}\n`);
  writeFileSync(file, JSON.stringify({ 'kept-1': { may: 'ask' } }));
  assert.deepEqual(run('kept-1', 'gh pr review 5 --approve'), [0, ''], 'your word');
});
