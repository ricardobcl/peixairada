// The Makefile's install (2026-12-27): the server first, then the app — and the login agent told that the app posts the
// notifications, though it is not there yet: left to look for it, it took them on for good, and the app's own, with
// Reply, Yes and Done on them, never came. Run on a copy with stand-ins for npm and both scripts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../lib/testserver.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** What `make <target>` runs, a line each with the NOTIFY it was given. */
function make(target, env = {}) {
  const dir = tmpDir('peix-make-');

  for (const [name, file] of [
    ['npm', 'bin/npm'],
    ['agent', 'scripts/launchd.sh'],
    ['app', 'mac/build.sh'],
  ]) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), `#!/bin/sh\necho "${name} $* \${NOTIFY-unset}"\n`, { mode: 0o755 });
  }

  copyFileSync(join(ROOT, 'Makefile'), join(dir, 'Makefile'));
  const { NOTIFY, ...rest } = process.env;

  return execFileSync('make', ['-s', target], {
    cwd: dir,
    env: { ...rest, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, ...env },
    encoding: 'utf8',
  })
    .trim()
    .split('\n');
}

test('make install: the agent leaves the notifications to the app that comes after it', () => {
  assert.deepEqual(make('install'), ['npm ci off', 'agent install off', 'app install off']);
  assert.equal(make('install', { NOTIFY: 'native' })[1], 'agent install native', 'what you ask for stands');
});

test('make server: no app to come, so the agent looks whether there is one', () => {
  assert.deepEqual(make('server'), ['npm ci unset', 'agent install unset']);
});

test('the Node asked for is one, wherever it is said', () => {
  const read = file => readFileSync(join(ROOT, file), 'utf8');
  const engines = JSON.parse(read('package.json')).engines.node;

  assert.equal(engines, '^22.16.0 || >=24.0.0');
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].engines.node, engines);

  for (const file of ['README.md', 'docs/GUIDE.md']) {
    assert.match(read(file), /Node 22\.16, or 24 and later/);
  }
});
