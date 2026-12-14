// mac/icon/dock.sh: an app installed with a new icon takes the Dock's picture cache away and starts the Dock again, and
// only when the app is in the Dock. The Dock, its settings and the cache folder are fakes, first on PATH.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../lib/testserver.mjs';

const SCRIPT = fileURLToPath(new URL('../mac/icon/dock.sh', import.meta.url));

/** A Mac whose Dock holds `apps`, and the script run on it. */
function run(apps, { killall = 0 } = {}) {
  const dir = tmpDir('peix-dock-');
  const bin = join(dir, 'bin');
  const cache = join(dir, 'com.apple.dock.iconcache');
  const other = join(dir, 'com.apple.other');
  const killed = join(dir, 'killed');

  const fake = (name, body) => writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });

  mkdirSync(bin);
  writeFileSync(cache, 'old pictures');
  writeFileSync(other, 'not the Dock’s');
  writeFileSync(join(dir, 'dock'), apps.map(id => `            "bundle-identifier" = "${id}";`).join('\n'));
  fake('defaults', `[ "$*" = "read com.apple.dock" ] && cat "${join(dir, 'dock')}"`);
  fake('getconf', `[ "$*" = DARWIN_USER_CACHE_DIR ] && echo "${dir}/"`);
  // what it was asked, and whether the cache was gone by then
  fake('killall', `{ echo "$*"; [ -e "${cache}" ] && echo early; } > "${killed}"; exit ${killall}`);

  const result = spawnSync(SCRIPT, [], { env: { ...process.env, PATH: `${bin}:/usr/bin:/bin` }, encoding: 'utf8' });

  assert.ok(existsSync(other), 'nothing else of the cache folder is touched');

  return {
    code: result.status,
    out: result.stdout,
    cache: existsSync(cache),
    killed: existsSync(killed) ? readFileSync(killed, 'utf8').trim() : null,
  };
}

test('the app in the Dock: its picture cache goes first, then the Dock, by KILL and this user’s alone', () => {
  const ran = run(['com.example.editor', 'net.peixairada.app']);

  assert.equal(ran.code, 0);
  assert.equal(ran.cache, false, 'the old pictures are gone');
  assert.equal(ran.killed, `-KILL -u ${userInfo().username} Dock`, 'and were before the Dock was ended');
  assert.match(ran.out, /the Dock starts again/);
});

test('the app not in the Dock: the Dock is left alone', () => {
  const ran = run(['com.example.editor', 'net.peixairada.app.other']);

  assert.deepEqual(ran, { code: 0, out: '', cache: true, killed: null });
});

test('a Dock that cannot be ended is a failure, which build.sh says and installs past', () => {
  assert.notEqual(run(['net.peixairada.app'], { killall: 1 }).code, 0);
});
