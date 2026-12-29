// What each system gives the board (lib/platform.mjs): a process's start as Claude Code writes it there, a shell, a folder.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { FALLBACK_SHELL, IS_LINUX, procStartOf, procStarts, squash, stateDir, statStart } from '../lib/platform.mjs';
import { ON_LINUX, tmpDir, waitFor } from '../lib/testserver.mjs';

const after = Array.from({ length: 18 }, (_, at) => String(at + 4)).join(' '); // fields 4 to 21

test('statStart: field 22, whatever the process calls itself', () => {
  for (const name of ['node', 'a b', 'x) S 1 2 3', '((', ') R 9 9 9 9 9 9 9 9 9 9 9 9 9 9 9 9 9 9 9 77']) {
    assert.equal(statStart(`4242 (${name}) S ${after} 8812345 99 100\n`), '8812345', name);
  }

  assert.ok(!statStart(''), 'none in nothing');
  assert.ok(!statStart('4242 (node) S 1 2'), 'none in a line cut short');
});

test('squash: a start with ps’s padding is the same start', () => {
  assert.equal(squash('Thu Dec  4 09:01:02 2026  '), squash('Thu Dec 4 09:01:02 2026'));
  assert.equal(squash('8812345'), '8812345');
  assert.equal(squash(undefined), squash(''), 'none is none');
});

test('procStarts: those that run, and no other', async () => {
  const child = spawn('/bin/sleep', ['30']);
  const ended = spawnSync('/bin/sleep', ['0']).pid;

  try {
    const starts = procStarts([process.pid, child.pid, ended]);

    assert.ok(starts.get(process.pid) && starts.get(child.pid));
    assert.ok(!starts.get(ended), 'no such pid');
    assert.equal(procStartOf(child.pid), starts.get(child.pid), 'the same each time');
    assert.match(starts.get(child.pid), IS_LINUX ? /^\d+$/ : /^\w{3} \w{3} \d+ \d\d:\d\d:\d\d \d{4}$/);
  } finally {
    child.kill('SIGKILL');
  }

  await waitFor(() => !procStarts([child.pid]).get(child.pid), { what: 'none once it ended' });
});

test('procStartOf: a program with spaces and a bracket in its name', ON_LINUX, async () => {
  const odd = join(tmpDir('peix-odd-'), 'a) S 1 (b');

  copyFileSync('/bin/sleep', odd);
  const child = spawn(odd, ['30'], { argv0: 'sleep' }); // coreutils may be one program for all, by its first word

  try {
    await waitFor(() => readFileSync(`/proc/${child.pid}/comm`, 'utf8').trim() === basename(odd), {
      what: 'it running',
    });

    const own = Number(procStartOf(process.pid));

    assert.ok(Number(procStartOf(child.pid)) >= own, 'started after this process');
  } finally {
    child.kill('SIGKILL');
  }
});

test('stateDir: a Mac’s, and the XDG one elsewhere; a relative XDG_STATE_HOME is no folder', () => {
  const home = homedir();

  assert.equal(stateDir({}, 'darwin'), join(home, 'Library/Application Support/peixAIrada'));
  assert.equal(stateDir({}, 'linux'), join(home, '.local/state/peixairada'));
  assert.equal(stateDir({ XDG_STATE_HOME: '/s' }, 'linux'), '/s/peixairada');
  assert.equal(stateDir({ XDG_STATE_HOME: 's' }, 'linux'), join(home, '.local/state/peixairada'));
});

test('the shell to fall back on is there', () => assert.ok(existsSync(FALLBACK_SHELL), FALLBACK_SHELL));

test('lib/testserver.mjs imports nothing of the board’s: an update’s pre-flight would get the running server’s copy', () => {
  const text = readFileSync(new URL('../lib/testserver.mjs', import.meta.url), 'utf8');
  const from = [...text.matchAll(/^(?:import|export)[^;]*? from '([^']+)'/gm)].map(([, name]) => name);

  assert.ok(from.length > 4);

  assert.deepEqual(
    from.filter(name => !name.startsWith('node:')),
    [],
  );
});

test('the gate of a chat ends its node that hangs, with perl or without', () => {
  const gate = readFileSync(new URL('../lib/keepgate/gate.sh', import.meta.url), 'utf8').replaceAll(
    'sleep 20',
    'sleep 1',
  );

  for (const [name, text] of [
    ['with', gate],
    ['without', gate.replaceAll('/usr/bin/perl', '/no/such/perl')],
  ]) {
    const dir = tmpDir('peix-gate-');
    const kept = join(dir, 'keeps.json');

    writeFileSync(join(dir, 'gate.sh'), text);
    writeFileSync(join(dir, 'gate.mjs'), 'setInterval(() => {}, 1000);\n');
    writeFileSync(kept, '{"chat-1":{"may":"all"}}');

    const { status, stderr } = spawnSync('/bin/sh', [join(dir, 'gate.sh'), process.execPath, kept], {
      input: '{"session_id":"chat-1","tool_input":{"command":"gh pr merge 5"}}',
      encoding: 'utf8',
      timeout: 10_000,
    });

    assert.deepEqual([status, /could not check this/.test(stderr)], [2, true], `${name} perl: ${stderr}`);
  }
});
