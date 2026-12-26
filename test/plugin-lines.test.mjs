// A plugin's lines in the server's log (server/plugin-lines.mjs): the same one once an hour at most, with how often it
// came; a stack goes with its first line, so none is left without its error, nor an error without its stack; and from a
// folder watched while it is built, each line as it comes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { linesOnce } from '../server/plugin-lines.mjs';

const MIN = 60_000;

test('a plugin’s line is written once, then once an hour with how often it came', () => {
  const log = [];
  let at = 0;

  const line = linesOnce(
    said => log.push(said),
    () => at,
  );

  for (; at < 60 * MIN; at += 5 * MIN) line('the login has ended');
  line('the login has ended');
  at += 5 * MIN;
  line('back');
  line('the login has ended');
  assert.deepEqual(log, ['the login has ended', 'the login has ended … (again, 12 times)', 'back']);

  // one that comes once an hour is written as it is
  at += 60 * MIN;
  line('back');
  assert.equal(log.at(-1), 'back');
});

test('a stack is written or left out with the error it is of', () => {
  const log = [];
  const line = linesOnce(said => log.push(said));
  const frames = ['    at read (acme.mjs:3:9)', '  code: 1', '}'];

  for (const error of ['Error: one {', 'Error: one {', 'Error: two {']) {
    for (const said of [error, ...frames]) line(said);
  }

  assert.deepEqual(log, ['Error: one {', ...frames, 'Error: two {', ...frames]);
});

test('so many lines are told apart, no more', () => {
  const log = [];
  const line = linesOnce(said => log.push(said));

  line('first');
  for (let index = 0; index < 200; index++) line(`PR ${index}`);
  line('first');
  line('PR 199');
  assert.equal(log.length, 202);
  assert.equal(log.at(-1), 'first');
});

test('a plugin’s prints reach the log so, but from a watched folder each', { timeout: 30_000 }, async () => {
  const [plain, watched] = ['acme-plain', 'acme-watched'].map(name => {
    const root = realpathSync(tmpDir('peix-plugs-'));

    mkdirSync(join(root, name));
    writeFileSync(join(root, name, 'plugin.json'), JSON.stringify({ name, api: 8, server: 'server.mjs' }));

    writeFileSync(
      join(root, name, 'server.mjs'),
      `export function start(ctx) {
  for (let index = 0; index < 5; index++) ctx.log('offline');
  console.error('offline');
  ctx.log('done');
}
`,
    );

    return root;
  });

  const dir = realpathSync(tmpDir('peix-'));

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plain, { dir: watched, watch: true }] }));
  const srv = await startTestServer({ dir });
  const said = (name, what) => srv.logText().match(new RegExp(`\\] ${name}: ${what}$`, 'gm'))?.length || 0;

  try {
    await waitFor(
      () => said('acme-plain', 'done') && said('acme-watched', 'done') && said('acme-watched', 'offline') === 6,
      {
        what: 'both plugins’ lines',
      },
    );

    assert.equal(said('acme-plain', 'offline'), 2, 'once off each stream');
  } finally {
    await srv.stop();
  }
});
