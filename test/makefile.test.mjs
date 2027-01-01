// The Makefile's install (2026-12-27): the server first, then the app — and the login agent told that the app posts the
// notifications, though it is not there yet: left to look for it, it took them on for good, and the app's own, with
// Reply, Yes and Done on them, never came. A Node the server does not start on is refused before any of it (2026-12-31).
// Run on a copy with stand-ins for npm and both scripts. On Linux there is no app to come, and the service looks for itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IS_LINUX } from '../lib/platform.mjs';
import { tmpDir } from '../lib/testserver.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** What `make <target>` runs, a line each with the NOTIFY it was given; `node` is the version this shell's says. */
function make(target, env = {}, node = process.version) {
  const dir = tmpDir('peix-make-');

  for (const [name, file] of [
    ['npm', 'bin/npm'],
    ['agent', 'scripts/service.sh'],
    ['app', 'mac/build.sh'],
  ]) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), `#!/bin/sh\necho "${name} $* \${NOTIFY-unset}"\n`, { mode: 0o755 });
  }

  writeFileSync(join(dir, 'bin/node'), `#!/bin/sh\necho ${node}\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'scripts/doctor.sh'), '#!/bin/sh\n', { mode: 0o755 }); // which says nothing where nothing is missing
  copyFileSync(join(ROOT, 'Makefile'), join(dir, 'Makefile'));
  const { NOTIFY, ...rest } = process.env;

  const ran = spawnSync('make', ['-s', target], {
    cwd: dir,
    env: { ...rest, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, ...env },
    encoding: 'utf8',
  });

  return (ran.status === 0 ? ran.stdout : ran.stdout + ran.stderr).trim().split('\n');
}

test('make install: the agent leaves the notifications to the app that comes after it', { skip: IS_LINUX }, () => {
  assert.deepEqual(make('install'), ['npm ci off', 'agent install off', 'app install off']);
  assert.equal(make('install', { NOTIFY: 'native' })[1], 'agent install native', 'what you ask for stands');
});

test('make install on Linux: the server alone, which posts them itself', { skip: !IS_LINUX }, () => {
  assert.deepEqual(make('install'), ['npm ci unset', 'agent install unset']);
});

test('make server: no app to come, so the agent looks whether there is one', () => {
  assert.deepEqual(make('server'), ['npm ci unset', 'agent install unset']);
});

test('a Node the server does not start on: nothing is installed, and the one it needs is said', () => {
  for (const target of ['install', 'server', 'app']) {
    const [said, ...more] = make(target, {}, 'v20.19.0');

    assert.match(
      said,
      /^nothing installed: the board needs Node 22\.16, or 24 and later, and this shell's is v20\.19\.0$/,
    );

    assert.ok(
      more.every(line => line.startsWith('make: ')),
      more.join('\n'),
    );
  }

  for (const node of ['v22.16.0', 'v24.0.0', 'v30.1.0']) {
    assert.equal(make('install', {}, node).length, IS_LINUX ? 2 : 3, node);
  }
});

test('the Node asked for is one, wherever it is said', () => {
  const read = file => readFileSync(join(ROOT, file), 'utf8');
  const engines = JSON.parse(read('package.json')).engines.node;

  assert.equal(engines, '^22.16.0 || >=24.0.0');
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].engines.node, engines);

  for (const file of ['README.md', 'docs/GUIDE.md', 'Makefile']) {
    assert.match(read(file), /Node 22\.16, or 24 and later/);
  }
});
