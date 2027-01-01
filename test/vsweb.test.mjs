// VS Code Web kept on its newest build (2026-10-11): the board asks VS Code's update service which build is the newest
// and, when serve-web's cache has not got it, asks serve-web for that build by name — the download happens then, not
// when the pane is opened — and asks nothing while the cache has it, nor of a board whose editor was not opened in the
// last thirty days (2026-12-31). A fake update service and scripts/fakes/fakecode.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { constants, copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort, sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

test(
  'the newest build is fetched in the background, once, and serve-web started for it',
  { timeout: 60_000 },
  async () => {
    const cli = tmpDir('peix-vscli-');
    const log = join(cli, 'requests');

    let newest = { name: '1.142.0', version: 'a'.repeat(40) };
    const asked = [];

    const upd = createServer((req, res) => {
      asked.push(req.url);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(newest));
    });

    await /** @type {Promise<void>} */ (new Promise(resolve => upd.listen(0, '127.0.0.1', resolve)));

    const srv = await startTestServer({
      env: {
        CODE_BIN: fileURLToPath(new URL('../scripts/fakes/fakecode.mjs', import.meta.url)),
        VSWEB_PORT: String(await freePort()),
        VSCODE_CLI_DATA_DIR: cli,
        FAKE_CODE_LOG: log,
        VSWEB_UPDATE_URL: `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (upd.address()).port}/api/latest`,
        VSWEB_FRESH_MS: '400',
      },
    });

    const requests = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []);

    const openedDaysAgo = days =>
      srv.restart(() => {
        const file = join(srv.dir, 'state.json');
        const vswebDay = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);

        writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), vswebDay }));
      });

    try {
      await sleep(1500);
      await openedDaysAgo(31);
      await sleep(1500);
      assert.deepEqual([asked, requests()], [[], []], 'an editor not opened lately: nothing asked, nothing started');
      await openedDaysAgo(3);

      await waitFor(() => existsSync(join(cli, 'serve-web', 'a'.repeat(40), 'product.json')), {
        what: "the newest build in serve-web's cache",
      });

      assert.match(
        asked[0],
        /^\/api\/latest\/server-(darwin|linux)-(arm64|x64)-web\/stable$/,
        'the update service asked for the web server build of this system',
      );

      assert.deepEqual(
        requests(),
        [`GET /stable-${'a'.repeat(40)}/ → 403`, `GET /stable-${'a'.repeat(40)}/`],
        "serve-web started for it and asked for that build by name — not its root, which starts a server —, first with no token, which it refuses: nothing is handed the token before its listener is shown to be the board's (2026-11-06)",
      );

      assert.match(
        srv.logText(),
        /VS Code Web: 1\.142\.0 is out — serve-web fetching it in the background, started for it/,
      );

      await sleep(1500);
      assert.ok(asked.length >= 3, 'asked again on every tick');
      assert.equal(requests().length, 2, 'the cache has it: serve-web is asked nothing more');
      newest = { name: '1.143.0', version: 'b'.repeat(40) }; // a release comes out

      await waitFor(() => existsSync(join(cli, 'serve-web', 'b'.repeat(40), 'product.json')), {
        what: 'the next build',
      });

      assert.deepEqual(
        requests().slice(1),
        [`GET /stable-${'a'.repeat(40)}/`, `GET /stable-${'b'.repeat(40)}/ → 403`, `GET /stable-${'b'.repeat(40)}/`],
        "the next one fetched the same way, from the serve-web already running — shown the board's again before the token goes (2026-11-27)",
      );
    } finally {
      await srv.stop();
      upd.close();
    }
  },
);

test('a board from before the day was kept has it in its counts', { timeout: 30_000 }, async context => {
  let asked = 0;

  const upd = createServer((req, res) => {
    asked++;
    res.writeHead(500).end(); // no build to fetch: it is asked, and that is all
  });

  await /** @type {Promise<void>} */ (new Promise(resolve => upd.listen(0, '127.0.0.1', resolve)));

  const srv = await startTestServer({
    env: {
      VSWEB_UPDATE_URL: `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (upd.address()).port}/api/latest`,
      VSWEB_FRESH_MS: '200',
    },
  });

  context.after(async () => {
    await srv.stop();
    upd.close();
  });

  const send = (method, path, body) =>
    srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  await send('PUT', 'api/tracking', { uses: true });
  await send('POST', 'api/uses', { uses: [{ what: 'open:file', place: 'key', times: 1, failed: 0 }] });
  await sleep(700);
  assert.equal(asked, 0);
  await send('POST', 'api/uses', { uses: [{ what: 'open:editor', place: 'key', times: 1, failed: 0 }] });
  await waitFor(() => asked > 0, { what: 'the update service asked' });
});

test(
  "VS Code Web wants a token of the board's own (2026-10-16): kept in the state folder, 0600, handed to the page, traded by serve-web for its cookie, the same after a restart",
  { timeout: 40_000 },
  async () => {
    const srv = await startTestServer();

    try {
      const response = await srv.post('api/vscode-web', {});

      assert.equal(response.status, 200, JSON.stringify(response.body));
      const file = join(srv.dir, 'vsweb-token');

      assert.equal(statSync(file).mode & 0o777, 0o600, "the token is this user's alone");
      assert.match(response.body.token, /^[0-9a-f]{64}$/);
      assert.equal(response.body.token, readFileSync(file, 'utf8').trim(), "the page is given the file's");

      const opened = () => JSON.parse(readFileSync(join(srv.dir, 'state.json'), 'utf8')).vswebDay;

      await waitFor(() => opened() === new Date().toISOString().slice(0, 10), { what: 'the day it was opened, kept' });

      assert.equal(
        (await fetch(response.body.url, { redirect: 'manual' })).status,
        403,
        'serve-web was started with it: no token, no editor',
      );

      const traded = await fetch(`${response.body.url}?folder=%2Ftmp&tkn=${response.body.token}`, {
        redirect: 'manual',
      });

      assert.equal(traded.status, 302);
      assert.equal(traded.headers.get('location'), '/?folder=%2Ftmp', 'the address without it');
      assert.match(traded.headers.get('set-cookie'), new RegExp(`^vscode-tkn=${response.body.token};`));
      await srv.restart();
      const again = await srv.post('api/vscode-web', {});

      assert.equal(again.status, 200, JSON.stringify(again.body));
      assert.equal(again.body.token, response.body.token, "a restart keeps it — the pane's cookie with it");
    } finally {
      await srv.stop();
    }
  },
);

test(
  "what holds the port and wants a token is handed none unless it is the board's own serve-web or this user's VS Code (2026-11-06)",
  { timeout: 40_000 },
  async () => {
    const port = await freePort();
    const got = [];

    const squat = createServer((req, res) => {
      got.push(req.headers.cookie || '');
      res.writeHead(403);
      res.end();
    }); // refuses as serve-web does, and keeps what it is sent

    await /** @type {Promise<void>} */ (new Promise(resolve => squat.listen(port, '127.0.0.1', resolve)));
    const srv = await startTestServer({ env: { VSWEB_PORT: String(port) } });

    try {
      const response = await srv.post('api/vscode-web', {});

      assert.equal(response.status, 409, JSON.stringify(response.body));
      assert.match(response.body.error, /listens on port \d+, not VS Code Web/);
      assert.equal(response.body.token, undefined);

      assert.ok(
        got.length >= 1 && got.every(cookie => !/vscode-tkn/.test(cookie)),
        `no cookie went to it: ${JSON.stringify(got)}`,
      );
    } finally {
      await srv.stop();
      squat.close();
    }
  },
);

test(
  "a VS Code Web on the port that wants no token — one started before 2026-10-16 that outlived its board — is not taken for the board's",
  { timeout: 40_000 },
  async () => {
    const port = await freePort();

    const old = spawn(
      process.execPath,
      [
        fileURLToPath(new URL('../scripts/fakes/fakecode.mjs', import.meta.url)),
        'serve-web',
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--without-connection-token',
      ],
      { stdio: 'ignore' },
    );

    const srv = await startTestServer({ env: { VSWEB_PORT: String(port) } });

    try {
      await waitFor(
        () =>
          fetch(`http://127.0.0.1:${port}/`).then(
            answer => answer.status === 200,
            () => false,
          ),
        { what: 'the editor with no token answering' },
      );

      const response = await srv.post('api/vscode-web', {});

      assert.equal(response.status, 409, JSON.stringify(response.body));
      assert.match(response.body.error, /serves VS Code Web with no token — not this board's/);
      assert.equal(response.body.token, undefined, 'nor is the token handed out for it');
    } finally {
      await srv.stop();
      old.kill();
    }
  },
);

test(
  'a serve-web the board adopted that ends leaves the port trusted no more: what holds it next is asked again, and handed nothing (2026-11-27)',
  { timeout: 60_000 },
  async () => {
    const port = await freePort();
    const bin = join(tmpDir('peix-code-'), 'code');

    const up = () =>
      fetch(`http://127.0.0.1:${port}/`).then(
        response => response.status,
        () => 0,
      );

    copyFileSync(process.execPath, bin, constants.COPYFILE_FICLONE); // a process named code: this user's VS Code CLI, to lsof
    const srv = await startTestServer({ env: { VSWEB_PORT: String(port) } });

    const tokenFile = join(srv.dir, 'vsweb-token');
    const token = 'ab'.repeat(32);

    writeFileSync(tokenFile, token, { mode: 0o600 });
    const fake = fileURLToPath(new URL('../scripts/fakes/fakecode.mjs', import.meta.url));

    const adopted = spawn(
      bin,
      [fake, 'serve-web', '--host', '127.0.0.1', '--port', String(port), '--connection-token-file', tokenFile],
      { stdio: 'ignore' },
    );

    const got = [];

    const squat = createServer((req, res) => {
      got.push(req.headers.cookie || '');
      res.writeHead(403);
      res.end();
    }); // wants a token, as serve-web does, and keeps what it is sent

    try {
      await waitFor(async () => (await up()) === 403, { what: 'a serve-web the board did not start' });
      const response = await srv.post('api/vscode-web', {});

      assert.equal(response.status, 200, JSON.stringify(response.body));
      assert.equal(response.body.started, false, 'adopted, not started');
      adopted.kill();
      await waitFor(async () => (await up()) === 0, { what: 'the adopted one gone' });
      await /** @type {Promise<void>} */ (new Promise(res => squat.listen(port, '127.0.0.1', res)));
      const again = await srv.post('api/vscode-web', {});

      assert.equal(again.status, 409, JSON.stringify(again.body));
      assert.match(again.body.error, /not VS Code Web/);

      assert.ok(
        got.length >= 1 && got.every(cookie => !cookie.includes(token)),
        `the token went nowhere: ${JSON.stringify(got)}`,
      );
    } finally {
      adopted.kill();
      squat.close();
      await srv.stop();
    }
  },
);
