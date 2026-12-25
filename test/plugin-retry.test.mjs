// A plugin that crashed, or was slow to start, started again by itself (2026-12-21, server/plugins.mjs retrySoon): three
// times in ten minutes, each later than the one before, then off till it is started by hand; what its own start threw
// is not tried again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

/** A plugin that counts its starts in a file, then does `body` with the count as `starts`. */
function plugin(root, name, body) {
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, 'plugin.json'), JSON.stringify({ name, api: 8, server: 'server.mjs' }));

  writeFileSync(
    join(root, name, 'server.mjs'),
    `import { appendFileSync, readFileSync } from 'node:fs';
export async function start(ctx) {
  const file = ${JSON.stringify(join(root, name, 'starts'))};
  appendFileSync(file, 'x');
  const starts = readFileSync(file, 'utf8').length;
  ${body}
}
`,
  );
}

test(
  'plugins: one that crashed or was slow to start is started again, so many times',
  { timeout: 60_000 },
  async () => {
    const dir = tmpDir('peix-');
    const root = tmpDir('peix-plugdir-');

    plugin(root, 'late', `if (starts === 1) await new Promise(() => {}); ctx.route(() => ({ body: { starts } }));`);
    plugin(root, 'never', `setTimeout(() => { throw new Error('fell over'); }, 50);`);

    plugin(
      root,
      'once',
      `ctx.route(req => { if (req.path === '/fall') process.exit(3); return { body: { starts } }; });`,
    );

    plugin(root, 'throws', `throw new Error('no login found');`);
    const config = join(dir, 'config.json');

    writeFileSync(config, JSON.stringify({ plugins: [root] }));

    const srv = await startTestServer({
      dir,
      env: { CONFIG_FILE: config, PLUGIN_START_MS: '2500', PLUGIN_RETRY_MS: '300,2500,300' },
    });

    const all = async () =>
      Object.fromEntries((await srv.api('api/plugins')).body.entries[0].plugins.map(one => [one.name, one]));

    const starts = name => readFileSync(join(root, name, 'starts'), 'utf8').length;

    try {
      // slow at first, as on a Mac still logging in
      await waitFor(async () => (await all()).late?.ok, { what: 'the slow one up' });
      assert.equal((await srv.api('api/x/late/')).body.starts, 2);

      // its own start's words: not tried again
      const { throws } = await all();

      assert.deepEqual([throws.ok, throws.error, throws.retryAt], [false, 'no login found', null]);

      // each start falls over: off after the third try, and said so
      await waitFor(
        async () => /fell over — and again each time it was started$/.test((await all()).never.error || ''),
        {
          what: 'given up',
        },
      );

      assert.deepEqual([starts('never'), (await all()).never.retryAt], [4, null]);

      // …by hand, from the beginning
      await srv.post('api/plugins/restart', { dir: join(root, 'never') });
      await waitFor(() => starts('never') === 8, { what: 'its three tries again' });

      // a crash once in a day: back by itself, said meanwhile
      await srv.api('api/x/once/fall');

      const down = await waitFor(async () => (one => (one.ok ? null : one))((await all()).once), { what: 'its end' });

      assert.match(down.error, /^its process ended \(code 3\)$/);
      assert.ok(down.retryAt > Date.now() - 1000, 'when it is started again');
      await waitFor(async () => (await srv.api('api/x/once/')).body?.starts === 2, { what: 'it back' });
      assert.deepEqual([(await all()).once.error, (await all()).once.retryAt], [null, null]);
      assert.equal(starts('throws'), 1);

      // off while it waits, its second wait the long one so that the switch is in time on a slow machine too: not started
      // behind your back
      await srv.api('api/x/once/fall');
      const due = await waitFor(async () => (await all()).once.retryAt, { what: 'its wait' });

      await srv.post('api/plugins/set', { id: root, on: false });
      assert.ok(Date.now() < due, 'switched off before it was due');
      await new Promise(done => setTimeout(done, due - Date.now() + 1000));
      assert.equal(starts('once'), 2);
    } finally {
      await srv.stop();
    }
  },
);
