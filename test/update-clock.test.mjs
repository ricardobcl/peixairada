// The board's own update (2026-10-12) by the clock: switched on, a commit is looked at every UPDATE_EVERY_MS and taken
// once nothing has been done on the board for UPDATE_QUIET_MS — and the app, behind a commit made here, rebuilt the
// same way. The project is test/update-project.mjs's; the pull asked for is test/update.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { PAGE, project } from './update-project.mjs';

test(
  'on its own: looked at by the clock, taken once nothing has been done on the board for a while',
  { timeout: 120_000 },
  async () => {
    const testProject = project();
    const dir = tmpDir('peix-');

    writeFileSync(join(dir, 'state.json'), JSON.stringify({ selfUpdate: true })); // switched on

    const srv = await startTestServer({
      dir,
      env: { ...testProject.env, UPDATE_EVERY_MS: '400', UPDATE_QUIET_MS: '2500' },
    });

    try {
      const commitA = testProject.push({ 'public/index.html': `${PAGE}<!-- a -->\n` });

      await waitFor(() => testProject.head() === commitA, { timeout: 25_000, what: 'the commit taken by the clock' });

      // something done on the board, before the commit and on till the server has said why it waits: the board is never
      // at rest while the commit is new, however long git, its signing and a look take (on CI's runner a push, and then a
      // look, each outlasted the quiet, and the board had rightly rested by the time it decided)
      const touch = on =>
        srv.api('api/notifications', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ on }),
        });

      /** the server's verdict on the commit, the board touched meanwhile — kept between looks, so a look under way still
       *  says it; none, and the commit was taken unheld */
      const verdict = (on, what) =>
        waitFor(
          async () => {
            await touch(on);
            const status = (await srv.api('api/update')).body;

            return what(status) && status;
          },
          { timeout: 30_000, what: 'a verdict on the commit' },
        );

      await touch(true);
      const commitB = testProject.push({ 'public/index.html': `${PAGE}<!-- b -->\n` });
      const st = await verdict(true, status => status.behind === 1 && status.why && status.why !== 'current');

      assert.deepEqual(
        [st.why, st.behind, testProject.head()],
        ['busy', 1, commitA],
        'seen, and waiting for the board to rest',
      );

      await waitFor(
        async () => {
          const status = (await srv.api('api/update')).body;

          return testProject.head() === commitB && status.last?.to === commitB && !status.busy;
        },
        { timeout: 25_000, what: 'the commit taken once it rested' },
      );

      // a commit made here to mac/: the app behind it, rebuilt by the clock as a pull is taken — once the board rests
      await touch(false);

      testProject.commit({
        'mac/Sources/main.swift': `${readFileSync(join(testProject.co, 'mac/Sources/main.swift'), 'utf8')}// mine\n`,
      });

      const st2 = await verdict(
        false,
        status => status.app?.behind === true && status.appWhy && status.appWhy !== 'none',
      );

      assert.deepEqual(
        [st2.app.behind, st2.appWhy, testProject.builds()],
        [true, 'busy', 0],
        'seen, and waiting for the board to rest',
      );

      await waitFor(
        async () => {
          const status = (await srv.api('api/update')).body;

          return testProject.builds() === 1 && status.app?.behind === false;
        },
        { timeout: 25_000, what: 'the app rebuilt once it rested' },
      );
    } finally {
      await srv.stop();
    }
  },
);
