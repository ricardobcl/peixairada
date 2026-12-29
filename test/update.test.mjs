// The board's own code kept up to date (2026-10-12): the server fetches its checkout's upstream and fast-forwards to it,
// then starts again what the commits touched — the packages, the server, the page, the app. Here the checkout is a
// throwaway one (test/update-project.mjs). Its other files, each run beside this one (a file is the unit npm test runs
// at once, and this one alone was its longest): the app behind its checkout, test/update-app.test.mjs; the update by the
// clock, test/update-clock.test.mjs; who signed what it takes, test/update-signed.test.mjs; a commit made during the
// pre-flight, test/update-preflight.test.mjs.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readPage } from '../lib/page.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { updateParts } from '../server.mjs';
import { errText } from '../server/update.mjs';
import { PAGE, ROOT, TINY, project } from './update-project.mjs';

test('what a change asks for: packages, the server, the page, the app — and nothing for the rest', () => {
  assert.deepEqual(updateParts(['public/index.html']), ['page']);
  assert.deepEqual(updateParts(['server.mjs', 'mac/Sources/main.swift', 'README.md']), ['server', 'app']);
  assert.deepEqual(updateParts(['server/http.mjs']), ['server'], 'a module of the server (2026-11-25)');
  assert.deepEqual(updateParts(['lib/termhold.mjs']), ['server']);
  assert.deepEqual(updateParts(['package-lock.json', 'public/vendor/xterm.js']), ['deps', 'server', 'page']);

  assert.deepEqual(
    updateParts(['docs/DECISIONS.md', 'test/update.test.mjs', 'scripts/scenarios/x.mjs', 'CLAUDE.md', 'mac/CLAUDE.md']),
    [],
  );
});

test('why git failed: the line that says it, not the advice it ends on over ssh', () => {
  const advice =
    'fatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.\n';

  const said = stderr => errText({ stderr, message: 'Command failed: git fetch' });

  assert.equal(
    said(`ssh: Could not resolve hostname github.com: nodename nor servname provided\r\n${advice}`),
    'ssh: Could not resolve hostname github.com: nodename nor servname provided',
  );

  assert.equal(
    said(`git@github.com: Permission denied (publickey).\r\n${advice}`),
    'git@github.com: Permission denied (publickey).',
  );

  assert.equal(
    said("fatal: unable to access 'https://github.com/acme/widgets/': no\n"),
    "unable to access 'https://github.com/acme/widgets/': no",
  );

  assert.equal(said(advice), 'Could not read from remote repository.', 'with nothing else, its first');
  assert.equal(said(''), 'Command failed: git fetch');
  assert.equal(errText({ killed: true }), 'it took too long');
});

test(
  'a pull, asked for: fast-forwarded, what it touched started again, a commit that does not start held back, and over a change here only when asked',
  { timeout: 120_000 }, // some twenty pulls, most with a server started to try it: 20 s here, 40 to 60 on CI's Macs
  async () => {
    const testProject = project();
    const dir = tmpDir('peix-');

    writeFileSync(join(dir, 'state.json'), JSON.stringify({ autoUpdate: true })); // as every save wrote it on 2026-10-12, when on was the default
    const srv = await startTestServer({ dir, env: { ...testProject.env, UPDATE_QUIET_MS: '60000' } });
    const look = async (body = {}) => (await srv.post('api/update', body)).body;

    const turn = async on =>
      (
        await srv.api('api/update', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ on }),
        })
      ).body.on;

    try {
      const st0 = await waitFor(
        async () => {
          const status = (await srv.api('api/update')).body;

          return status.checkout && status;
        },
        { what: 'the checkout read at boot' },
      );

      assert.deepEqual(
        [st0.on, st0.every, st0.branch, st0.upstream, st0.behind],
        [false, 0, 'main', 'origin/main', 0],
        'off by default, the old key notwithstanding; a server run by hand looks only when asked',
      );

      assert.equal((await look()).why, 'current', 'nothing new');

      // off (2026-10-13): a new commit said — the status bar's alert — and not taken
      const first = testProject.head();
      const pageCommit = testProject.push({ 'public/index.html': `${PAGE}<!-- a -->\n` }, 'the page');

      let st = await look();

      assert.deepEqual(
        [st.why, st.behind, st.up, testProject.head()],
        ['off', 1, pageCommit, first],
        'seen, not pulled',
      );

      assert.equal(await turn(true), true);

      // the page: fast-forwarded, nothing restarted (the page reloads itself)
      st = await look();
      assert.equal(testProject.head(), pageCommit, 'fast-forwarded');

      assert.deepEqual(
        [st.why, st.error, st.behind, st.last.count, st.last.parts, st.last.to],
        ['current', null, 0, 1, ['page'], pageCommit],
      );

      assert.deepEqual(testProject.asked(), [], 'nothing restarted for a page');

      // the server and the app: the agent restarted, the app rebuilt — each a step the status bar says
      const swift = readFileSync(join(ROOT, 'mac/Sources/main.swift'), 'utf8');

      const serverCommit = testProject.push(
        { 'server.mjs': `${TINY}// b\n`, 'mac/Sources/main.swift': `${swift}// b\n` },
        'the server and the app',
      );

      st = await look();
      assert.deepEqual([testProject.head(), st.last.parts, st.restarting], [serverCommit, ['server', 'app'], true]);

      assert.deepEqual(
        [st.steps, st.step],
        [['pull', 'server', 'build', 'restart'], 3],
        'the steps, and the last one reached',
      );

      await waitFor(() => testProject.asked().length === 2, { what: 'the restart and the build' });
      assert.deepEqual(testProject.asked().sort(), ['build install --detached', 'restart restart --detached']);

      st = await waitFor(
        async () => {
          const status = (await srv.api('api/update')).body;

          return status.build?.done && status;
        },
        { what: "the build's end" },
      );

      assert.deepEqual([st.building, st.build.ok], [false, true]);

      st = await waitFor(
        async () => {
          const status = (await srv.api('api/update')).body;

          return status.app?.behind === false && status;
        },
        { what: 'the app stamped as built' },
      );

      // a rebuild that outlives the server's restart: followed by the new server, and one that fails is said
      testProject.flag('build-held', true);
      testProject.flag('build-fails', true);
      testProject.push({ 'mac/Sources/main.swift': `${swift}// b2\n` }, 'the app again');
      st = await look();
      assert.equal(st.building, true, 'building');
      await srv.restart();
      st = (await srv.api('api/update')).body;
      assert.deepEqual([st.building, st.build.done], [true, undefined], 'the new server knows the build still runs');
      testProject.flag('build-held', false);

      st = await waitFor(
        async () => {
          const status = (await srv.api('api/update')).body;

          return status.build?.done && status;
        },
        { what: "the build's end, seen from the new server" },
      );

      assert.deepEqual(
        [st.building, st.build.ok, st.build.why],
        [false, false, "swiftc: error: no such module 'Cocoa'"],
      );

      testProject.flag('build-fails', false);

      // a server that does not start: undone, and held back until a newer commit comes
      const kept = testProject.head();

      const brokenServer = testProject.push(
        { 'server.mjs': "throw new Error('boom: this server does not start');\n" },
        'a broken server',
      );

      st = await look();
      assert.equal(testProject.head(), kept, 'undone');

      assert.match(
        st.error,
        new RegExp(
          `^${brokenServer.slice(0, 7)} was not kept: its server did not start \\(.*boom: this server does not start`,
        ),
      );

      assert.deepEqual(
        [st.why, st.held.to, st.behind, st.failed],
        ['held', brokenServer, 1, st.error],
        'the update itself failed: the status bar says so',
      );

      assert.equal(testProject.git(testProject.co, 'status', '--porcelain'), '', 'the checkout as it was');
      st = await look();

      assert.deepEqual(
        [st.why, st.error, testProject.head()],
        ['held', null, kept],
        'asked again: still held, and said without an error',
      );

      const fixCommit = testProject.push({ 'server.mjs': `${TINY}// d\n` }, 'the fix');

      st = await look();

      assert.deepEqual(
        [testProject.head(), st.held, st.failed, st.last.count],
        [fixCommit, null, null, 2],
        'the next commit taken, the held one with it',
      );

      // a page whose script does not compile: held back the same way
      const brokenPage = testProject.push(
        { 'public/index.html': PAGE.replace('</body>', '<script>let x = ;</script></body>') },
        'a broken page',
      );

      st = await look();
      assert.match(st.error, /was not kept: its page does not compile \(public\/index\.html: Unexpected token/);
      assert.deepEqual([testProject.head(), st.held.to], [fixCommit, brokenPage]);
      testProject.push({ 'public/index.html': PAGE }, 'the page fixed');
      st = await look();
      assert.deepEqual([st.why, st.held], ['current', null]);

      // a drawers' screen that does not load (2026-12-19): held back the same way, though a holder would fall back
      const pageFixed = testProject.head();

      const brokenEngine = testProject.push(
        { 'lib/ghostty-vt.mjs': "export async function selfCheck() { throw new Error('boom: no engine'); }\n" },
        'a broken engine',
      );

      st = await look();
      assert.match(st.error, /was not kept: its drawers' screen does not load \(boom: no engine\)/);
      assert.deepEqual([testProject.head(), st.held.to], [pageFixed, brokenEngine]);

      testProject.push(
        { 'lib/ghostty-vt.mjs': "export async function selfCheck() { return '1.1.0'; }\n" },
        'the engine fixed',
      );

      st = await look();
      assert.deepEqual([st.why, st.held], ['current', null]);

      // the packages: npm install, then the server
      testProject.push({ 'package.json': '{ "name": "tiny", "version": "2.0.0" }\n' }, 'a package');
      st = await look();
      assert.deepEqual(st.last.parts, ['deps', 'server']);

      assert.ok(
        testProject.asked().includes('npm ci --ignore-scripts --no-audit --no-fund'),
        testProject.asked().join('\n'),
      );

      // a tracked file changed here: said by name, and never pulled over by itself — update now pulls over it, and keeps
      // it (2026-10-15: a package-lock.json npm rewrote left a board with no way to its updates)
      testProject.write(testProject.co, { 'README.md': 'mine\n' });
      const f0 = testProject.push({ 'public/index.html': `${PAGE}<!-- f -->\n` });
      let before = testProject.head();

      st = await look();

      assert.deepEqual(
        [st.why, st.dirty, st.changed, st.clash, st.behind, testProject.head()],
        ['changes', 1, ['README.md'], [], 1, before],
      );

      st = await look({ apply: true });

      assert.deepEqual(
        [st.why, st.error, testProject.head(), readFileSync(join(testProject.co, 'README.md'), 'utf8')],
        ['current', null, f0, 'mine\n'],
        'pulled, the change kept',
      );

      // ...but not over a file the new commits change too: said by name, update now or not
      before = testProject.head();
      testProject.push({ 'README.md': 'theirs\n' }, 'the readme');
      st = await look({ apply: true });

      assert.deepEqual(
        [st.why, st.clash, st.behind, st.error, testProject.head()],
        ['changes', ['README.md'], 1, null, before],
      );

      testProject.git(testProject.co, 'checkout', 'HEAD', '--', 'README.md');

      // a file not in git here that the commits add: git refuses the fast-forward, and the refusal is said in words
      testProject.write(testProject.co, { 'new.txt': 'mine\n' });
      const f1 = testProject.push({ 'new.txt': 'theirs\n' }, 'a new file');

      st = await look({ apply: true });

      assert.deepEqual(
        [st.error, st.failed, testProject.head()],
        [
          'not pulled: new.txt, not in git here, would be written over by the new commits — move it away, then check now',
          st.error,
          before,
        ],
      );

      rmSync(join(testProject.co, 'new.txt'));
      st = await look({ apply: true });
      assert.deepEqual([st.why, st.failed, testProject.head()], ['current', null, f1]);

      // the switch off: said, not taken — unless asked to (update now)
      before = testProject.head();
      const offCommit = testProject.push({ 'public/index.html': `${PAGE}<!-- f2 -->\n` });

      assert.equal(await turn(false), false);
      st = await look();
      assert.deepEqual([st.why, st.behind, testProject.head()], ['off', 1, before]);
      st = await look({ apply: true });
      assert.deepEqual([st.why, testProject.head()], ['current', offCommit]);
      const saved = JSON.parse(readFileSync(join(srv.dir, 'state.json'), 'utf8'));

      assert.deepEqual(
        [saved.selfUpdate, saved.autoUpdate],
        [false, undefined],
        "the switch is the state file's, the old key gone",
      );

      // a branch that moved on its own: never merged, never rebased
      testProject.write(testProject.co, { 'mine.txt': 'a commit of mine\n' });
      testProject.git(testProject.co, 'add', 'mine.txt');
      testProject.git(testProject.co, 'commit', '-q', '-m', 'mine');
      const mine = testProject.head();

      testProject.push({ 'public/index.html': `${PAGE}<!-- g -->\n` });
      st = await look({ apply: true });
      assert.deepEqual([st.why, st.ahead, st.behind, testProject.head()], ['diverged', 1, 1, mine]);
    } finally {
      await srv.stop();
    }
  },
);

test("not a checkout — the app's bundled copy — says so, and pulls nothing", { timeout: 20_000 }, async () => {
  const srv = await startTestServer({ env: { UPDATE_DIR: tmpDir('peix-nogit-') } });

  try {
    const st = (await srv.post('api/update', { apply: true })).body;

    assert.deepEqual([st.checkout, st.why, st.error], [false, 'none', null]);
  } finally {
    await srv.stop();
  }
});

test(
  'the page follows a restart: served with a stamp of itself and the boot that served it, every snapshot names the page on disk',
  { timeout: 40_000 },
  async () => {
    const srv = await startTestServer();

    /** the stream's snapshot, and the stream let go */
    const snapshot = async () => {
      const res = await fetch(`${srv.url}events?key=${srv.key}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();

      let buf = '';

      try {
        for (;;) {
          const { value, done } = await reader.read();

          if (done) throw new Error('the stream ended before its snapshot');
          buf += dec.decode(value, { stream: true });
          const match = /^event: snapshot\ndata: (.*?)\n\n/s.exec(buf);

          if (match) return JSON.parse(match[1]);
        }
      } finally {
        reader.cancel().catch(() => {});
      }
    };

    try {
      const html = await (await fetch(srv.url)).text();
      const match = /<meta name="peix-page" content="([0-9a-f]{12})" data-since="(\d+)">/.exec(html);

      assert.ok(match, 'the head carries the stamp and the boot');

      assert.equal(
        match[1],
        createHash('sha1').update(readPage()).digest('hex').slice(0, 12),
        "the stamp is the page's as put together, not as served",
      );

      const firstSnapshot = await snapshot();

      assert.deepEqual(
        [firstSnapshot.page, firstSnapshot.about.since],
        [match[1], Number(match[2])],
        'the server that served it: the same page, the same boot',
      );

      await srv.restart();
      const nextSnapshot = await snapshot();

      assert.equal(nextSnapshot.page, match[1], 'the same page on disk');
      assert.notEqual(nextSnapshot.about.since, Number(match[2]), 'another boot');
    } finally {
      await srv.stop();
    }
  },
);
