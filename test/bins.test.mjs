// The CLIs the server runs (server/bins.mjs): found once and kept, as long as what was found is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';

const own = tmpDir('peix-bins-own-');

process.env.STATE_FILE = join(own, 'state.json');
process.env.CLAUDE_DIR = join(own, 'claude');
process.env.CLAUDE_BIN = '/usr/bin/true';
const { findBin, nodeGone } = await import('../server/bins.mjs');
const { spawnTerm, whyNotHere } = await import('../server/terminals/spawn.mjs');

test('a CLI that moved is found where it is now, and one gone a moment as soon as it is back', () => {
  const dir = tmpDir('peix-bins-');
  const [brew, native] = ['brew', 'native'].map(name => join(dir, name));
  const file = join(brew, 'peix-tool');
  const moved = join(native, 'peix-tool');
  const find = () => findBin('peix-tool', 'a test’s own', `${brew}:${native}`);

  for (const folder of [brew, native]) mkdirSync(folder);
  writeFileSync(file, '#!/bin/sh\n');
  chmodSync(file, 0o755);
  assert.equal(find(), file);

  renameSync(file, moved);
  assert.equal(find(), moved, 'installed another way');

  renameSync(moved, `${moved}.old`);
  assert.equal(find(), null, 'nowhere: no path to nothing');
  renameSync(`${moved}.old`, moved);
  assert.equal(find(), moved, 'back');
});

test('the Node under the server upgraded away: a drawer says so and what to run, and a take-over ends nothing', async () => {
  const { execPath } = process;
  const cwd = tmpDir('peix-bins-cwd-');

  assert.equal(nodeGone(true), null, 'there');
  process.execPath = join(own, 'node/26.1/bin/node');

  try {
    const { code, error } = await spawnTerm({ cwd, shell: true });

    assert.equal(code, 500);
    assert.match(error, /^the Node this server runs on is gone, .*: start the server again$/);
    assert.equal(whyNotHere(cwd, { startedIn: cwd })?.error, error, 'asked before the claude elsewhere is ended');

    assert.match(nodeGone(true, execPath), /launchd\.sh restart/, 'the login agent, its path leading to the new one');
    assert.match(nodeGone(true, process.execPath), /launchd\.sh install/, 'a path that went with the version');
  } finally {
    process.execPath = execPath;
  }
});
