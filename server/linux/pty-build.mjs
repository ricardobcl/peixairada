// node-pty on Linux: its package brings no binary for it, so npm's install compiles one (node-gyp: a C++ compiler, make,
// Python) — which the board's own update, whose `npm ci` runs no package's scripts, does not. So the update keeps what
// was built, by node-pty's version, in the state folder, and puts it back after: the module is N-API's, good for any Node.
// Only a node-pty of another version is compiled, by its own script alone; and an update undone finds the old one kept.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { execFileP, STATE_FILE } from '../env.mjs';
import { privateDir } from '../key.mjs';

const packageOf = dir => join(dir, 'node_modules', 'node-pty');
const builtIn = dir => join(packageOf(dir), 'build', 'Release', 'pty.node');

function versionIn(dir) {
  const { version } = JSON.parse(readFileSync(join(packageOf(dir), 'package.json'), 'utf8'));

  if (!/^[\w.-]+$/.test(version)) throw new Error(`node-pty's version is not one: ${String(version).slice(0, 40)}`);
  return version;
}

const keptAt = (version, state) => join(state, 'bin', `node-pty-${version}-${process.platform}-${process.arch}.node`);

/** Written beside itself and renamed over, so a copy cut short is never the one found. */
function copyWhole(from, to) {
  copyFileSync(from, `${to}.new`);
  chmodSync(`${to}.new`, 0o700);
  renameSync(`${to}.new`, to);
}

/** The module `dir` runs on now, kept: before its packages are replaced. */
export function keepPty(dir, state = dirname(STATE_FILE)) {
  if (!existsSync(builtIn(dir))) return;
  privateDir(join(state, 'bin'));
  copyWhole(builtIn(dir), keptAt(versionIn(dir), state));
}

/** A module for the node-pty `dir` has now: the one kept for its version, else compiled. A throw says why there is none. */
export async function givePty(dir, npm, env, state = dirname(STATE_FILE)) {
  if (existsSync(builtIn(dir))) return 'there';
  const kept = keptAt(versionIn(dir), state);

  if (existsSync(kept)) {
    mkdirSync(dirname(builtIn(dir)), { recursive: true });
    copyWhole(kept, builtIn(dir));
    return 'kept';
  }

  await execFileP(npm, ['rebuild', 'node-pty'], { cwd: dir, env, timeout: 5 * 60_000, maxBuffer: 16 << 20 });
  if (!existsSync(builtIn(dir))) throw new Error('node-pty was not built');
  return 'built';
}
