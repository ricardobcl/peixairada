// The board's own update (2026-10-12) by the clock: switched on, a commit is looked at every UPDATE_EVERY_MS and taken
// once nothing has been done on the board for UPDATE_QUIET_MS and nothing is at work that a restart would end — and the
// app, behind a commit made here, rebuilt the same way. The project is test/update-project.mjs's; the pull asked for is
// test/update.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

test(
  'on its own, it waits for a loop’s run, which a restart would end — and not for what the open page asks by itself',
  { timeout: 90_000 },
  async () => {
    const testProject = project();
    const dir = tmpDir('peix-');
    const over = join(dir, 'over');

    writeFileSync(join(dir, 'state.json'), JSON.stringify({ selfUpdate: true }));

    writeFileSync(
      join(dir, 'config.json'),
      JSON.stringify({
        loops: [
          {
            id: 'slow',
            name: 'Slow',
            when: { cron: '0 9 1 1 *' },
            do: 'shell',
            cmd: `until [ -f '${over}' ]; do sleep 0.2; done; echo done`,
            cwd: dir,
          },
        ],
      }),
    );

    const srv = await startTestServer({
      dir,
      env: { ...testProject.env, UPDATE_EVERY_MS: '400', UPDATE_QUIET_MS: '2500' },
    });

    let open = true;

    // the paths and commits a chat at work names, looked up as they are drawn
    const page = (async () => {
      while (open) {
        for (const what of ['paths', 'commits']) await srv.post(`api/sessions/none/${what}`, {});
        await new Promise(done => setTimeout(done, 300));
      }
    })();

    try {
      const from = testProject.head();

      const { run } = (await srv.post('api/loops/slow/run', {})).body;
      const to = testProject.push({ 'public/index.html': `${PAGE}<!-- a -->\n` });

      const st = await waitFor(
        async () => {
          const status = (await srv.api('api/update')).body;

          return (status.waits || testProject.head() === to) && status;
        },
        { timeout: 25_000, what: 'what it waits for' },
      );

      assert.deepEqual([st.why, st.waits, testProject.head()], ['busy', 'the loop “Slow” is running', from]);
      writeFileSync(over, '');
      await waitFor(() => testProject.head() === to, { timeout: 25_000, what: 'taken once the loop ended' });

      assert.equal((await srv.api(`api/loops/runs/${run.id}`)).body.run.ok, true, 'and the run went to its end');
    } finally {
      open = false;
      await page;
      await srv.stop();
    }
  },
);

test(
  'on its own, it waits for what a plugin is at: a call it has not answered, a process of its own',
  { timeout: 90_000 },
  async () => {
    const testProject = project();
    const dir = tmpDir('peix-');
    const plugin = join(dir, 'tools');

    mkdirSync(plugin);
    writeFileSync(join(plugin, 'plugin.json'), JSON.stringify({ name: 'tools', api: 8, server: 'server.mjs' }));

    writeFileSync(
      join(plugin, 'server.mjs'),
      `import { spawn } from 'node:child_process';
let child = null, held = null;
export const start = ctx => ctx.route(async req => {
  if (req.path === '/hold') await new Promise(done => { held = done; });
  if (req.path === '/build') child = spawn('sleep', ['60'], { stdio: 'ignore' });
  if (req.path === '/free') held();
  if (req.path === '/built') child.kill();
  return { body: { done: true } };
});
`,
    );

    writeFileSync(join(dir, 'state.json'), JSON.stringify({ selfUpdate: true }));
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugin] }));

    const srv = await startTestServer({
      dir,
      env: { ...testProject.env, UPDATE_EVERY_MS: '400', UPDATE_QUIET_MS: '500' },
    });

    const waits = said =>
      waitFor(async () => (await srv.api('api/update')).body.waits === said, { timeout: 25_000, what: said });

    try {
      const from = testProject.head();
      const held = srv.api('api/x/tools/hold');

      const to = testProject.push({ 'public/index.html': `${PAGE}<!-- a -->\n` });

      await waits('the plugin tools is in use');
      await srv.api('api/x/tools/build');
      await srv.api('api/x/tools/free');
      assert.deepEqual((await held).body, { done: true }, 'answered, not cut');
      await waits('the plugin tools is running sleep');
      assert.equal(testProject.head(), from);
      await srv.api('api/x/tools/built');
      await waitFor(() => testProject.head() === to, { timeout: 25_000, what: 'taken once it was at nothing' });
    } finally {
      await srv.stop();
    }
  },
);
