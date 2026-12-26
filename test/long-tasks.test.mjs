// A background command that runs for hours (2026-11-04): it stays while the machine says it runs, whatever its age, and
// one that started past the tail the boot read is found by the registry's `shell` — pure functions of server.mjs, with a
// fake lsof (findBin keeps the first path it finds, so the one script answers as `says` tells it). A monitor's end taken
// in mid-turn, an attachment and no user line, ends it as well, and an agent's says how it ended.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chmodSync, writeFileSync } from 'node:fs';
import { tmpDir } from '../lib/testserver.mjs';

const tmp = tmpDir('peix-long-');

const said = join(tmp, 'lsof-says');
const lsof = join(tmp, 'lsof');

writeFileSync(
  lsof,
  `#!/bin/sh
case "$(cat '${said}')" in
  held) for a in "$@"; do case "$a" in /*) echo "n$a";; esac; done ;;
  nobody) exit 1 ;;
  *) exit 2 ;;
esac
`,
);

chmodSync(lsof, 0o755);
const says = word => writeFileSync(said, word);

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';
process.env.LSOF_BIN = lsof;
process.env.TAIL_BYTES = '4000';
const srv = await import('../server.mjs');
const { summary, pruneTasks, findTasks, sweepTasks, indexFile, sessions, fold } = srv;

const HOUR = 3600_000;
const at = ago => new Date(Date.now() - ago).toISOString();

const started = (id, ago, out) => [
  {
    type: 'assistant',
    message: {
      role: 'assistant',
      model: 'claude-opus-5',
      id: `m${id}`,
      content: [
        {
          type: 'tool_use',
          name: 'Bash',
          id: `c${id}`,
          input: { command: 'while true; do sleep 180; done', description: 'the watch loop', run_in_background: true },
        },
      ],
      stop_reason: 'tool_use',
    },
    timestamp: at(ago),
    cwd: '/tmp/repo',
  },
  {
    type: 'user',
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: `c${id}`,
          content: `Command running in background with ID: ${id}. Output is being written to: ${out}. You will be notified when it completes.`,
        },
      ],
    },
    timestamp: at(ago - 1000),
    cwd: '/tmp/repo',
  },
];

const write = (name, lines) => {
  const file = join(tmp, `${name}.jsonl`);

  writeFileSync(file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
  return file;
};

const output = name => {
  const file = join(tmp, `${name}.output`);

  writeFileSync(file, '');
  return file;
};

const read = (file, status = 'idle') => {
  const session = indexFile(file);

  session.alive = true;
  session.live = { pid: process.pid, startedAt: Date.now() - 8 * HOUR, status };
  return session;
};

const ids = session => summary(session).tasks.map(task => task.id);

const leave = session => {
  clearTimeout(session.pushTimer);
  sessions.delete(session.id);
};

test('a command the machine says runs outlives the cap; the cap counts from its last word', async () => {
  const s0 = read(write('old', started('oldrun', 7 * HOUR, output('oldrun'))));

  assert.deepEqual(ids(s0), [], 'an old line read anew: not shown before the machine has had its look');
  assert.equal(pruneTasks(s0), false, 'and not let go either');

  says('no answer');
  await sweepTasks();
  assert.equal(s0.tasks.has('oldrun'), true, 'lsof itself failing is no verdict');
  assert.equal(pruneTasks(s0), false, 'nor a look had');

  says('held');
  await sweepTasks();
  assert.deepEqual(ids(s0), ['oldrun'], 'held: running, seven hours in');
  assert.ok(s0.pushTimer, 'and pushed, for the card that did not show it');
  assert.equal(pruneTasks(s0), false);

  const s1 = indexFile(s0.file, { full: true });

  assert.deepEqual(ids(s1), ['oldrun'], "read again whole, it keeps the machine's word: no flicker out of the lane");

  s1.tasks.get('oldrun').heldAt = Date.now() - 7 * HOUR; // what the machine last said, too long ago (no file left to ask about)
  assert.deepEqual(ids(s1), [], 'the cap, from there');
  assert.equal(pruneTasks(s1), true, 'and goes');
  leave(s1);
});

test('a command nobody holds goes, in silence when it was never shown; one with no file left goes after its look', async () => {
  says('nobody');
  const quiet = read(write('quiet', started('quietrun', 7 * HOUR, output('quietrun'))));

  await sweepTasks();
  assert.equal(quiet.tasks.size, 0, 'let go');
  assert.equal(quiet.pushTimer, null, 'never shown: nothing changed on the card');
  leave(quiet);

  const young = read(write('young', started('youngrun', 10 * 60_000, output('youngrun'))));

  assert.deepEqual(ids(young), ['youngrun'], 'under the cap and unasked: shown, as ever');
  await sweepTasks();
  assert.deepEqual(ids(young), [], 'let go');
  assert.ok(young.pushTimer, 'and pushed: the card showed it');
  leave(young);

  const gone = read(write('gone', started('gonerun', 7 * HOUR, join(tmp, 'no-such.output'))));

  assert.equal(pruneTasks(gone), false, 'not looked at yet');
  await sweepTasks();
  assert.equal(pruneTasks(gone), true, 'looked at, nothing there to ask: the cap has it');
  leave(gone);
});

test("a chat's tasks wait for its claude to be seen, and go once it is seen gone", () => {
  // the registry entry not read yet (its folder's watch waits 100 ms; the transcript is read at once)
  const unseen = indexFile(write('unseen', started('unseenrun', 60_000, output('unseenrun'))));

  assert.equal(unseen.alive, false);
  assert.equal(pruneTasks(unseen), false, 'no claude seen yet: no verdict');
  assert.deepEqual(ids(unseen), [], 'and none shown meanwhile');

  unseen.alive = true;
  unseen.live = { pid: process.pid, startedAt: Date.now() - 8 * HOUR, status: 'idle' };
  assert.deepEqual(ids(unseen), ['unseenrun'], 'its claude read: running');

  unseen.alive = false;
  assert.equal(pruneTasks(unseen), true, 'seen and gone: the tasks with it');
  assert.equal(unseen.tasks.size, 0);
  leave(unseen);
});

test('the registry says shell and the tail names no task: the chat is read whole, once', async () => {
  const padding = Array.from({ length: 20 }, (_, index) => ({
    type: 'system',
    subtype: 'informational',
    content: 'x'.repeat(500),
    timestamp: at(30_000 - index),
  }));

  const end = {
    type: 'assistant',
    message: {
      role: 'assistant',
      model: 'claude-opus-5',
      id: 'mend',
      content: [{ type: 'text', text: 'watching' }],
      stop_reason: 'end_turn',
    },
    timestamp: at(20_000),
    cwd: '/tmp/repo',
  };

  const s0 = read(write('far', [...started('farrun', 60_000, output('farrun')), ...padding, end]));

  assert.equal(s0.loaded, false, "the boot's tail");
  assert.deepEqual(ids(s0), [], 'which does not reach the start');

  findTasks();
  assert.equal(sessions.get(s0.id), s0, 'idle says nothing runs: not read');

  s0.live.status = 'shell';
  findTasks();
  const s1 = sessions.get(s0.id);

  assert.equal(s1.loaded, true);
  assert.equal(s1.alive, true);

  assert.deepEqual(
    summary(s1).tasks.map(task => [task.id, task.what]),
    [['farrun', 'the watch loop']],
  );

  says('nobody');
  await sweepTasks();
  assert.deepEqual(ids(s1), [], 'the command ended');
  findTasks();
  assert.equal(sessions.get(s0.id), s1, 'shell with nothing to find: read once, not every poll');
  leave(s1);
});

test('a notice taken in mid-turn, an attachment: the monitor goes, a failed agent is said', () => {
  const file = write('midturn', [
    ...started('mon9', 60_000, output('mon9')),
    { type: 'user', message: { role: 'user', content: 'go on' }, timestamp: at(40_000), cwd: '/tmp/repo' },
  ]);

  const session = read(file, 'busy');
  const { turnStart } = session;

  const taken = (prompt, more = {}) =>
    fold(session, {
      type: 'attachment',
      attachment: { type: 'queued_command', commandMode: 'task-notification', prompt, ...more },
      timestamp: at(30_000),
      cwd: '/tmp/repo',
    });

  assert.deepEqual(ids(session), ['mon9']);

  taken('<task-notification>\n<task-id>mon9</task-id>\n<event>3 of 5 green</event>\n</task-notification>');
  assert.equal(summary(session).tasks[0].last, '3 of 5 green');

  // as a prompt that was typed is, it can come in blocks
  taken([
    {
      type: 'text',
      text: '<task-notification>\n<task-id>mon9</task-id>\n<status>completed</status>\n</task-notification>',
    },
  ]);

  assert.deepEqual(ids(session), [], 'its end');

  taken(
    '<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>toolu_1</tool-use-id>\n<status>failed</status>\n<summary>Agent "read the logs" failed: no such file</summary>\n</task-notification>',
  );

  assert.deepEqual(session.agentFail, { what: 'read the logs', why: 'no such file' });
  assert.equal(session.agentEnds.get('toolu_1').status, 'failed');
  assert.deepEqual([session.turnStart, session.woke || null], [turnStart, null], 'no turn of its own');
  clearTimeout(session.notifyTimer);
  leave(session);
});
