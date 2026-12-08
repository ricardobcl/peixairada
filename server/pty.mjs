// node-pty, the one native module: its spawn-helper made executable, then loaded. Without it the server still runs,
// and terminals answer 501.
import { accessSync, chmodSync, constants, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

// node-pty runs every PTY through a small program of its own, spawn-helper, and its prebuilt one arrives from npm without
// the executable bit, which surfaces as "posix_spawnp failed" on a terminal. The one node-pty will run, found as it finds
// it (its loadNativeModule: a build of its own first, else the prebuilt for this machine) in the package Node resolves —
// a worktree's is the checkout's. PTY_HELPER points it elsewhere (the tests').
const HELPER = (() => {
  if (process.env.PTY_HELPER) return process.env.PTY_HELPER;

  try {
    const pkg = dirname(dirname(createRequire(import.meta.url).resolve('node-pty')));

    const dir = ['build/Release', 'build/Debug', `prebuilds/${process.platform}-${process.arch}`].find(sub =>
      existsSync(join(pkg, sub, 'pty.node')),
    );

    return dir ? join(pkg, dir, 'spawn-helper') : null;
  } catch {
    return null;
  }
})();

/**
 * The helper runnable, asked at boot and before every drawer (2026-12-04): a reinstall while the server runs — an
 * `npm ci --ignore-scripts`, anything that skips package.json's postinstall — put one back without the bit, and every
 * drawer after it failed until a hand chmod'ed it. Only when the bit is missing: a chmod to the same mode is still a
 * write, and from the app in /Applications every start tripped App Management ("prevented from modifying apps on your
 * Mac"). Null when it can run (or there is none to look at: the import says why); else why not.
 */
export function ptyHelper(helper = HELPER) {
  if (!helper) return null;

  try {
    if ((statSync(helper).mode & 0o111) === 0o111) return null;
  } catch {
    return null;
  }

  try {
    chmodSync(helper, 0o755);
    console.log(`[peixairada] node-pty's spawn-helper had lost its executable bit — given back: ${helper}`);
    return null;
  } catch (error) {
    try {
      accessSync(helper, constants.X_OK);
      return null;
    } catch {
      // not runnable either: why is returned below
    }

    return `node-pty's spawn-helper cannot be run, nor made runnable (${error.code || error.message}): chmod 755 ${helper}`;
  }
}

const unrunnable = ptyHelper();

if (unrunnable) console.error(`[peixairada] ${unrunnable}`);

export const nodePty = await import('node-pty')
  .then(imported => imported.default ?? imported)
  .catch(error => {
    console.error('[peixairada] node-pty unavailable — terminals are disabled:', error.message);
    return null;
  });
