// mac/bundle-node.sh (2026-12-31): the node build.sh puts into the app is node itself, never the shim on PATH; one whose
// copy does not start by itself, as Homebrew's, is run where it is installed, over its upgrades; and one that does not
// start at all ends the build. The nodes are stand-ins, a few lines of sh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../lib/testserver.mjs';

const SCRIPT = fileURLToPath(new URL('../mac/bundle-node.sh', import.meta.url));

const sh = (path, body) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
};

/** A node of that version at `path`; `first` is what it does before it answers. */
const node = (path, version, first = ':') =>
  sh(
    path,
    `${first}\ncase "$*" in "-p process.execPath") echo '${path.replaceAll("'", "'\\''")}';; *version) echo ${version};; esac`,
  );

/** The script with `bin` first on PATH, and the node it left. */
function bundle(root, bin) {
  const dest = join(root, 'Contents', 'node');

  mkdirSync(dirname(dest), { recursive: true });
  const ran = spawnSync(SCRIPT, [dest], { env: { HOME: root, PATH: `${bin}:/usr/bin:/bin` }, encoding: 'utf8' });

  return { dest, code: ran.status, out: ran.stdout, err: ran.stderr };
}

const says = dest => execFileSync(dest, ['--version'], { env: {}, encoding: 'utf8' }).trim();

test('a shim on PATH: the node it runs goes into the app, not the shim', () => {
  const root = tmpDir('peix-node-');
  const real = join(root, 'installs/99.1.0/bin/node');

  node(real, 'v99.1.0');

  sh(
    join(root, 'shims/node'),
    `[ -n "$HOME" ] || { echo "node is not a valid shim" >&2; exit 1; }\nexec '${real}' "$@"`,
  );

  const ran = bundle(root, join(root, 'shims'));

  assert.equal(ran.code, 0, ran.err);
  assert.equal(readFileSync(ran.dest, 'utf8'), readFileSync(real, 'utf8'));
  assert.match(ran.out, /node v99\.1\.0 bundled/);
});

test('one whose copy cannot start: the installed one is run, and its next version after an upgrade', () => {
  const root = tmpDir("peix-node's-"); // a quote in the path, as a folder may have
  const beside = '[ -e "$(dirname "$0")/../lib/libnode.dylib" ] || { echo "dyld: Library not loaded" >&2; exit 134; }';

  const brew = version => {
    node(join(root, `Cellar/node@99/${version}/bin/node`), `v${version}`, beside);
    mkdirSync(join(root, `Cellar/node@99/${version}/lib`));
    writeFileSync(join(root, `Cellar/node@99/${version}/lib/libnode.dylib`), '');
    rmSync(join(root, 'opt'), { recursive: true, force: true });
    mkdirSync(join(root, 'opt'));
    symlinkSync(`../Cellar/node@99/${version}`, join(root, 'opt/node@99'));
  };

  brew('99.1.0');
  const ran = bundle(root, join(root, 'opt/node@99/bin'));

  assert.equal(ran.code, 0, ran.err);
  assert.equal(says(ran.dest), 'v99.1.0');
  assert.match(ran.out, /the app runs .*\/opt\/node@99\/bin\/node/);

  rmSync(join(root, 'Cellar'), { recursive: true });
  brew('99.2.0');
  assert.equal(says(ran.dest), 'v99.2.0', 'the path an upgrade keeps');
});

test('one that starts neither from the app nor by its own path ends the build, and leaves nothing there', () => {
  const root = tmpDir('peix-node-');

  node(join(root, 'bin/node'), 'v99.1.0', '[ -n "$HOME" ] || exit 1');
  const ran = bundle(root, join(root, 'bin'));

  assert.equal(ran.code, 1);
  assert.match(ran.err, /the app would have no server/);
  assert.equal(existsSync(ran.dest), false);
});
