// `launchd.sh uninstall` says so when the Mac is left awake with its lid closed, a setting that outlives the board. Every
// program that would touch this Mac is a stand-in, found first in the PATH, and the home is a throwaway one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../lib/testserver.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('uninstall: a Mac left awake with its lid closed is said, with what undoes it', () => {
  const home = tmpDir('peix-gone-');
  const bin = join(home, 'bin');
  const agents = join(home, 'Library', 'LaunchAgents');
  const plist = join(agents, 'net.peixairada.server.plist');

  mkdirSync(bin);
  mkdirSync(agents, { recursive: true });

  const put = (name, body) => writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const env = { HOME: home, PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin` };

  put('launchctl', `echo "$@" >> "${join(home, 'asked')}"`);

  const uninstall = lid => {
    put('pmset', `printf 'System-wide power settings:\\n SleepDisabled\\t\\t%s\\n sleep  1\\n' ${lid}`);
    writeFileSync(plist, '');

    // never this Mac's own agent: the board in use is it
    for (const name of ['launchctl', 'pmset']) {
      assert.equal(
        execFileSync('/bin/sh', ['-c', `command -v ${name}`], { env, encoding: 'utf8' }).trim(),
        join(bin, name),
      );
    }

    return execFileSync('/bin/sh', [join(ROOT, 'scripts/launchd.sh'), 'uninstall'], { env, encoding: 'utf8' });
  };

  assert.equal(uninstall(0), 'removed net.peixairada.server\n');
  assert.ok(!existsSync(plist));
  assert.match(uninstall(1), /stay awake with its lid closed.*sudo pmset -a disablesleep 0\n$/s);
});
