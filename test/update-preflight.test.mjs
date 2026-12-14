// The board's own update (2026-10-12) against a session committing in its checkout while the pre-flight runs: the
// commit that failed it is never undone over the one made since. The project is test/update-project.mjs's; the pull
// asked for is test/update.test.mjs.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer } from '../lib/testserver.mjs';
import { project } from './update-project.mjs';

test(
  'a commit made here while the pre-flight runs is never undone with the commit that failed it (2026-10-14)',
  { timeout: 60_000 },
  async () => {
    const testProject = project();
    // npm install, as the update runs it: meanwhile a session commits in the checkout (once — the undo would install again)
    const npm = join(testProject.root, 'npm-commits');

    writeFileSync(
      npm,
      `#!/bin/sh\n[ -f "${testProject.root}/committed" ] && exit 0\ntouch "${testProject.root}/committed"\necho mine > "${testProject.co}/mine.txt"\ngit -c commit.gpgsign=false -c core.hooksPath=/dev/null -c user.name=t -c user.email=t@t -C "${testProject.co}" add mine.txt\ngit -c commit.gpgsign=false -c core.hooksPath=/dev/null -c user.name=t -c user.email=t@t -C "${testProject.co}" commit -q -m 'mine, mid-update'\n`,
    );

    chmodSync(npm, 0o755);
    const srv = await startTestServer({ env: { ...testProject.env, NPM_BIN: npm, UPDATE_QUIET_MS: '60000' } });

    try {
      const brokenCommit = testProject.push(
        {
          'package.json': '{ "name": "tiny", "version": "2.0.0" }\n',
          'server.mjs': "throw new Error('boom: this server does not start');\n",
        },
        'a broken server and a package',
      );

      const st = (await srv.post('api/update', { apply: true })).body;

      assert.match(
        st.error,
        new RegExp(
          `^${brokenCommit.slice(0, 7)} was not kept: its server did not start .* — not undone: [0-9a-f]{7} was committed on it since; the checkout stays as it is`,
        ),
      );

      assert.equal(
        testProject.git(testProject.co, 'log', '-1', '--format=%s'),
        'mine, mid-update',
        "the commit made meanwhile is still the branch's",
      );

      assert.equal(testProject.git(testProject.co, 'rev-parse', 'HEAD~1'), brokenCommit);
      assert.deepEqual([st.why, st.held.to], ['held', brokenCommit]);
    } finally {
      await srv.stop();
    }
  },
);
