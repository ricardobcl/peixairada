// node-pty's spawn-helper is made runnable before every drawer, not only at boot (2026-12-04; `ptyHelper`, PTY_HELPER the
// tests'): a reinstall while the server ran put it back without its bit, and every drawer after it failed with
// posix_spawnp, said to the page alone. A drawer that did not start is in the server's log too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ON_MAC, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture } from '../scripts/fixture.mjs';

const { ptyHelper } = await import('../server/pty.mjs');

// a file no one can chmod, root neither: the system's sealed volume is read-only
const SEALED = '/System/Library/CoreServices/SystemVersion.plist';
const modeOf = file => statSync(file).mode & 0o777;

test(
  'the helper given its bit back only when it lacks it; one that cannot be is said, with the command',
  ON_MAC,
  () => {
    const dir = tmpDir('peix-pty-');
    const helper = join(dir, 'spawn-helper');

    writeFileSync(helper, '#!/bin/sh\n');
    chmodSync(helper, 0o644);
    assert.equal(ptyHelper(helper), null);
    assert.equal(modeOf(helper), 0o755, 'made runnable');

    const changed = statSync(helper).ctimeMs;

    assert.equal(ptyHelper(helper), null);

    assert.equal(
      statSync(helper).ctimeMs,
      changed,
      'runnable already: not written to (App Management, in /Applications)',
    );

    assert.equal(ptyHelper(join(dir, 'none')), null, 'none there: nothing to say');

    const mode = modeOf(SEALED);
    const why = ptyHelper(SEALED);

    assert.match(why, /spawn-helper cannot be run, nor made runnable \(E\w+\): chmod 755 \/System\//);
    assert.equal(modeOf(SEALED), mode);
  },
);

test(
  'a drawer after a reinstall took the bit starts, and one that cannot is in the server log',
  { ...ON_MAC, timeout: 30_000 },
  async () => {
    const helper = join(tmpDir('peix-pty-'), 'spawn-helper');

    writeFileSync(helper, '#!/bin/sh\n');
    chmodSync(helper, 0o755);
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpDir('peix-b-') });
    const srv = await startTestServer({ claudeDir: fx.dir, fake: true, env: { PTY_HELPER: helper } });

    const start = () =>
      srv.api('api/terminals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cwd: process.cwd(), cols: 90, rows: 24 }),
      });

    try {
      chmodSync(helper, 0o644); // the reinstall, after the boot's look
      const response = await start();

      assert.equal(response.status, 201, JSON.stringify(response.body));
      assert.equal(modeOf(helper), 0o755, 'the bit given back before the drawer');

      await waitFor(() => srv.logText().includes(`spawn-helper had lost its executable bit — given back: ${helper}`), {
        what: 'the server saying so',
      });

      unlinkSync(helper);
      symlinkSync(SEALED, helper); // one that cannot be given it
      const refused = await start();

      assert.equal(refused.status, 500);
      assert.match(refused.body.error, /spawn-helper cannot be run, nor made runnable/);

      await waitFor(
        () => /a terminal did not start \(claude in .+\): node-pty's spawn-helper cannot be run/.test(srv.logText()),
        {
          what: 'the failure in the server log, not the page alone',
        },
      );
    } finally {
      await srv.stop();
    }
  },
);
