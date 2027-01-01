// `make update` (2026-11-27, scripts/update.mjs): the board's *Update now* asked from a terminal, against a throwaway
// checkout (test/update-project.mjs) — its steps said, the restart and the app's rebuild waited out, a tip not signed
// left where it is and said, and nothing pulled when no board answers. What answers is sent the key, by it and by
// scripts/board.sh, only once it has shown that it holds it.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { freePort, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { PAGE, ROOT, TINY, project } from './update-project.mjs';

const SCRIPT = join(ROOT, 'scripts', 'update.mjs');

/** `make update` against this port and state folder: its exit code and all it wrote. */
const update = (port, dir, env = {}) =>
  new Promise(res =>
    execFile(
      process.execPath,
      [SCRIPT],
      { env: { ...process.env, PORT: String(port), STATE_FILE: join(dir, 'state.json'), ...env }, timeout: 60_000 },
      (error, out, err) => res({ code: error ? error.code : 0, out: out + err }),
    ),
  );

/** scripts/board.sh asked for /api/key, against this port and state folder. */
const board = (port, dir) =>
  new Promise(res =>
    execFile(
      join(ROOT, 'scripts', 'board.sh'),
      ['/api/key'],
      { env: { ...process.env, PORT: String(port), STATE_FILE: join(dir, 'state.json') } },
      (error, out, err) => res({ code: error ? error.code : 0, out, err }),
    ),
  );

/** Another program on the board's port: it answers all, with a proof of nothing, and writes down each path it is asked,
 *  and `the key` wherever that came with it. */
async function otherProgram(port, key) {
  const asked = [];

  const server = createServer((req, res) => {
    asked.push(JSON.stringify([req.url, req.headers]).includes(key) ? 'the key' : req.url);
    res.writeHead(200, { 'content-type': 'application/json', 'x-peix-proof': '0'.repeat(64) });
    res.end('{}');
  });

  await /** @type {Promise<void>} */ (
    new Promise((res, rej) => server.once('error', rej).listen(port, '127.0.0.1', res))
  );

  return {
    port,
    asked,
    close: () => new Promise(res => (server.close(res), server.closeAllConnections())),
  };
}

test(
  'make update: up to date; a pull with its steps; the restart and the rebuild waited out; a tip not signed left',
  { timeout: 90_000 },
  async () => {
    const testProject = project();
    const dir = tmpDir('peix-');

    const srv = await startTestServer({ dir, env: { ...testProject.env, UPDATE_QUIET_MS: '60000' } });
    const make = env => update(srv.port, dir, env);

    try {
      let result = await make();

      assert.equal(result.code, 0, result.out);

      assert.match(
        result.out,
        /^peixAIrada in .*co, from origin\/main, every commit$/m,
        'which checkout, and what it follows',
      );

      assert.match(result.out, /^up to date · [0-9a-f]{7}/m);

      // a page: pulled, no switch needed (*Update now* is the switch), nothing restarted
      const pageCommit = testProject.push({ 'public/index.html': `${PAGE}<!-- a -->\n` }, 'the page');

      result = await make();
      assert.equal(result.code, 0, result.out);
      assert.equal(testProject.head(), pageCommit, 'fast-forwarded');
      assert.match(result.out, /^updated [0-9a-f]{7} → [0-9a-f]{7}, 1 commit: the page$/m);
      assert.deepEqual(testProject.asked(), [], 'nothing restarted for a page');

      // a file changed here that the new commits change too: said by name, nothing pulled
      testProject.write(testProject.co, { 'public/index.html': `${PAGE}<!-- mine -->\n` });
      const a2 = testProject.push({ 'public/index.html': `${PAGE}<!-- a2 -->\n` }, 'the page again');

      result = await make();
      assert.equal(result.code, 1, result.out);

      assert.match(
        result.out,
        /^1 new commit on origin\/main, not pulled: public\/index\.html changed here, .* change it too/m,
      );

      assert.equal(testProject.head(), pageCommit, 'not pulled over it');

      testProject.write(testProject.co, {
        'public/index.html': readFileSync(join(testProject.co, 'public/index.html'), 'utf8').replace(
          '<!-- mine -->\n',
          '<!-- a -->\n',
        ),
      });

      // the server and the app: the restart followed until a new server answers, the rebuild until it ends
      const swift = readFileSync(join(ROOT, 'mac/Sources/main.swift'), 'utf8');

      const serverCommit = testProject.push(
        { 'server.mjs': `${TINY}// b\n`, 'mac/Sources/main.swift': `${swift}// b\n` },
        'the server and the app',
      );

      const run = make();

      await waitFor(() => testProject.asked().includes('restart restart --detached'), {
        what: 'the restart asked for',
      });

      // the port, free while the server starts again, taken by another program: it is asked for its proof, and no more
      srv.proc.kill('SIGTERM');
      await waitFor(() => srv.proc.exitCode !== null || srv.proc.signalCode !== null, { what: 'the server gone' });
      const other = await otherProgram(srv.port, srv.key);

      await waitFor(() => other.asked.length > 1, { what: 'the asks while it is away' }).finally(other.close);
      assert.deepEqual([...new Set(other.asked)], ['/api/alive']);

      await srv.restart(); // what launchd.sh restart does: the same port, a new process
      result = await run;
      assert.equal(result.code, 0, result.out);
      assert.equal(testProject.head(), serverCommit);
      assert.match(result.out, /^updated .*, 2 commits: the server, the page and the app$/m, `${a2} taken with it`);
      assert.match(result.out, /^ {2}restarting the server…\n {2}the server is back$/m);
      assert.match(result.out, /^ {2}the app rebuilt$/m);
      assert.doesNotMatch(result.out, /the app is behind/, 'not said behind once rebuilt');

      // a tip no key in .github/allowed_signers signed: said, and the checkout left where it is
      const stranger = testProject.keygen('stranger');

      testProject.push({ 'README.md': 'not mine\n' }, 'unsigned', { sign: stranger });
      result = await make();
      assert.equal(result.code, 1, result.out);
      assert.match(result.out, /1 new commit on origin\/main, not taken: [0-9a-f]{7} .*allowed_signers/);
      assert.equal(testProject.head(), serverCommit, 'not pulled');
    } finally {
      await srv.stop();
    }
  },
);

test('make update with no board answering pulls nothing and says what to run', async () => {
  const result = await update(await freePort(), tmpDir('peix-'));

  assert.equal(result.code, 1);
  assert.match(result.out, /^nothing answers on 127\.0\.0\.1:\d+ — scripts\/service\.sh status .*git pull --ff-only/m);
});

test('make update with no key says so', { timeout: 20_000 }, async () => {
  const srv = await startTestServer();

  try {
    const result = await update(srv.port, tmpDir('peix-'));

    assert.equal(result.code, 1);
    assert.match(result.out, /^not updated: the board refused its key/m);
  } finally {
    await srv.stop();
  }
});

test(
  'make update and board.sh send the key to nothing that has not shown it holds it',
  { timeout: 60_000 },
  async () => {
    const dir = tmpDir('peix-');

    writeFileSync(join(dir, 'key'), 'a'.repeat(64));
    const other = await otherProgram(await freePort(), 'a'.repeat(64));

    try {
      const make = await update(other.port, dir);

      assert.equal(make.code, 1, make.out);
      assert.match(make.out, /^not updated: what answers on 127\.0\.0\.1:\d+ did not show that it holds the key/m);
      const asked = await board(other.port, dir);

      assert.deepEqual([asked.code, asked.out], [1, '']);
      assert.match(asked.err, /^what answers on 127\.0\.0\.1:\d+ did not show/);
      assert.deepEqual([...new Set(other.asked)], ['/api/alive']);
    } finally {
      await other.close();
    }

    assert.equal((await board(other.port, dir)).code, 7, 'nothing there');
    const srv = await startTestServer();

    try {
      assert.equal(JSON.parse((await board(srv.port, srv.dir)).out).required, true, 'the board, asked as ever');
    } finally {
      await srv.stop();
    }
  },
);
