// From the last release to this checkout, back, and forth again (2026-12-31): the release's own server, out of its tag,
// keeps a board with a chat open in a drawer; this checkout's starts on the same folder, then the release's once more.
// What you decided is there each time and the drawer goes on. The release runs on this checkout's packages, and its
// updater is not in it: the servers are swapped as a restart does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeFixture } from '../scripts/fixture.mjs';
import { alive, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const ROOT = join(import.meta.dirname, '..');

const git = (...args) => {
  try {
    return execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return ''; // a copy with no git: no release to start from
  }
};

/** The newest release that is not this very commit. */
const lastRelease = () =>
  git('tag', '--list', 'v*', '--sort=-v:refname')
    .split('\n')
    .find(tag => tag && git('rev-parse', `${tag}^{commit}`) !== git('rev-parse', 'HEAD'));

/** The release's tree, with this checkout's packages (which may be a folder further up). */
function treeOf(tag) {
  const tree = tmpDir('peix-release-');
  const packed = join(tree, 'release.tar');
  const ws = fileURLToPath(import.meta.resolve('ws'));

  execFileSync('git', ['-C', ROOT, 'archive', '--output', packed, tag]);
  execFileSync('/usr/bin/tar', ['-xf', packed, '-C', tree]);

  symlinkSync(
    ws.slice(0, ws.lastIndexOf(`${sep}node_modules${sep}`) + `${sep}node_modules`.length),
    join(tree, 'node_modules'),
  );

  return tree;
}

const tag = lastRelease();

if (process.env.CI) test('a release to start from is fetched', () => assert.ok(tag, 'no v* tag here'));

test(
  `a board of ${tag || 'the last release'} opened by this checkout, by the release again, and by this checkout`,
  { timeout: 120_000, skip: !tag && 'no release tag in this checkout: git fetch --tags' },
  async () => {
    const { startTestServer: startRelease } = await import(
      pathToFileURL(join(treeOf(tag), 'lib', 'testserver.mjs')).href
    );

    const home = tmpDir('peix-');
    const [dir, folder] = ['d', 'widgets'].map(name => join(home, name));

    for (const made of [dir, folder]) mkdirSync(made);

    const fx = makeFixture(join(home, 'claude'), [
      { title: 'Tidy alerts', cwd: folder, prompt: 'Tidy them', reply: 'Tidied.' },
      { title: 'Ship ledger', cwd: folder, prompt: 'Ship it', reply: 'Shipped.' },
    ]);

    const [open, done] = fx.chats.map(chat => chat.id);
    const on = { claudeDir: fx.dir, dir, fake: true, keep: true };
    const running = [];

    const ask = async (srv, method, path, body) => {
      const answer = await srv.api(path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

      assert.ok(answer.ok, `${method} ${path}: ${JSON.stringify(answer.body)}`);
      return answer.body;
    };

    /** The server alone ended, as a restart of the agent does: the drawers stay. */
    const down = async srv => {
      srv.proc.kill('SIGTERM');
      await waitFor(() => srv.proc.exitCode !== null || srv.proc.signalCode !== null, { what: 'the server’s end' });
    };

    const kept = async (srv, drawer, when) => {
      const { sessions, pins, projects } = (await srv.api('api/sessions')).body;
      const row = id => sessions.find(session => session.id === id);

      assert.deepEqual(
        [row(open).title, row(open).fav, row(open).done, row(done).done, pins, projects.map(project => project.name)],
        ['The alerts', true, false, true, [folder], ['Fees']],
        when,
      );

      assert.equal((await srv.api('api/config')).body.quick, 'widgets', when);

      const term = await waitFor(async () => (await srv.terminals()).find(one => one.id === drawer.id), {
        what: `the drawer, ${when}`,
      });

      assert.deepEqual([term.pid, term.exited, term.sessionId], [drawer.pid, null, open], when);
      assert.ok(alive(drawer.pid), when);
      return row(open);
    };

    const file = () => readFileSync(join(dir, 'state.json'), 'utf8');

    try {
      const old = await startRelease(on);

      running.push(old);
      await ask(old, 'PUT', `api/sessions/${open}/title`, { title: 'The alerts' });
      await ask(old, 'POST', `api/sessions/${open}/favorite`, { on: true });
      await ask(old, 'POST', `api/sessions/${done}/done`, { done: true });
      await ask(old, 'PUT', 'api/pins', { pins: [folder] });
      await ask(old, 'POST', 'api/projects', { name: 'Fees', cwds: [folder] });
      await ask(old, 'PUT', 'api/config', { quick: 'widgets' });
      const { terminal } = await ask(old, 'POST', `api/sessions/${open}/terminal`, { cols: 100, rows: 30 });

      await waitFor(async () => (await old.terminals()).some(one => one.sessionId === open && one.pid), {
        what: 'its drawer',
      });

      const drawer = (await old.terminals()).find(one => one.id === terminal.id);

      await kept(old, drawer, 'in the release');
      await down(old);

      const left = file();
      const now = await startTestServer(on);

      running.push(now);
      const { lastReplyAt } = await kept(now, drawer, 'after the update');
      const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

      if (JSON.parse(left).board !== version) {
        assert.equal(readFileSync(join(dir, `before-${version}`, 'state.json'), 'utf8'), left, 'the release’s, kept');
      }

      await ask(now, 'POST', `api/sessions/${open}/say`, { text: 'after the update', at: lastReplyAt });

      await waitFor(
        async () => JSON.stringify((await now.api(`api/sessions/${open}/messages`)).body).includes('after the update'),
        { what: 'the words said into the release’s drawer' },
      );

      await down(now);
      await old.restart();
      await kept(old, drawer, 'back in the release');
      await down(old);
      await now.restart();
      await kept(now, drawer, 'and forth again');
    } finally {
      for (const srv of running.reverse()) await srv.stop();
    }
  },
);
