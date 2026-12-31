// The CLIs the server runs (server/bins.mjs): found once and kept, as long as what was found is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';
import { findBin } from '../server/bins.mjs';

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
