// Plugins' updates by the clock (2026-12-21, server/plugin-auto.mjs): looked for soon after a start, what was found kept
// over a restart; and, the switch on, a signed one taken by itself — once the board is left be, no run is under way and
// its plugins are at nothing: a call, a page on a socket, a process of their own —, never what the Mac asks about, nor
// the commit you went back from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { makeFixture } from '../scripts/fixture.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { repoOf } from './plugin-repo.mjs';

const KEYS = '.github/allowed_signers';
const ID = 'gh:acme/tools';

const SERVER = word => `import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
let child = null, held = null;
export const start = ctx => {
  createServer((req, res) => res.write('live')).listen(ctx.socketPath);
  ctx.route(async req => {
    if (req.path === '/build') child = spawn('sleep', ['60'], { stdio: 'ignore' });
    if (req.path === '/built') child.kill();
    if (req.path === '/hold') await new Promise(done => { held = done; });
    if (req.path === '/free') held();
    return { body: { word: ${JSON.stringify(word)} } };
  });
};
`;

const manifest = version => JSON.stringify({ name: 'hello', api: 8, version, server: 'server.mjs' });

/** A server with acme/tools installed, signed, and its clocks quick. */
async function board(env, claudeDir) {
  const github = realpathSync(tmpDir('peix-github-'));
  const dir = tmpDir('peix-');

  const tools = repoOf(join(github, 'acme'), 'tools', {
    'plugin.json': manifest('1.0.0'),
    'server.mjs': SERVER('one'),
  });

  tools.push({ [KEYS]: tools.signers() }, 'name the keys', { signed: true });
  const srv = await startTestServer({ dir, claudeDir, env: { PLUGIN_GITHUB: github, ...env } });
  const post = (path, body = {}) => srv.post(`api/plugins/${path}`, { id: ID, ...body });
  const { look } = (await post('look', { source: 'acme/tools' })).body;

  assert.equal((await post('install', { look: look.id })).status, 200);

  return {
    srv,
    dir,
    tools,
    post,
    entry: async () => (await srv.api('api/plugins')).body.entries[0],
    word: async () => (await srv.api('api/x/hello/')).body?.word,
    /** A version pushed, signed or not. */
    push: (version, how = { signed: true }) =>
      tools.push({ 'plugin.json': manifest(version), 'server.mjs': SERVER(version) }, version, how),
    end: async () => {
      await srv.stop();
      rmSync(github, { recursive: true, force: true });
    },
  };
}

test('plugins: looked at soon after a start, and what was found kept over a restart', { timeout: 60_000 }, async () => {
  const { srv, dir, push, post, entry, end } = await board({});

  try {
    push('1.1.0');
    await post('check');
    const { news } = await entry();

    assert.deepEqual([news.count, news.plugins], [1, [{ name: 'hello', from: '1.0.0', to: '1.1.0', how: 'changed' }]]);
    await srv.restart();
    assert.deepEqual((await entry()).news, news, 'said before another look');

    // …but not of a commit it is not at any more, and not by a board of other APIs
    const state = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));

    for (const other of [{ from: 'a'.repeat(40) }, { apis: '1-2' }]) {
      const over = once(srv.proc, 'exit');

      srv.proc.kill('SIGTERM');
      await over;

      writeFileSync(
        join(dir, 'state.json'),
        JSON.stringify({ ...state, pluginNews: { [ID]: { ...state.pluginNews[ID], ...other } } }),
      );

      await srv.restart();
      assert.equal((await entry()).news, null, JSON.stringify(other));
    }

    Object.assign(srv.env, { UPDATE_EVERY_MS: '600' });
    await srv.restart();
    await waitFor(async () => (await entry()).news?.count === 1, { what: 'the look after the start, unasked' });
    assert.equal((await entry()).commit, news.from, 'and only a look: the switch is off at first');
  } finally {
    await end();
  }
});

test(
  'plugins: updated by themselves once the board is quiet, and only what a press takes',
  { timeout: 240_000 },
  async () => {
    const cwd = realpathSync(tmpDir('peix-auto-'));

    const {
      chats: [chat],
      dir: claudeDir,
    } = makeFixture(tmpDir('peix-autofx-'), [{ cwd, prompt: 'hi', reply: 'Hi.' }]);

    const { srv, dir, tools, push, post, entry, word, end } = await board(
      { UPDATE_EVERY_MS: '700', UPDATE_QUIET_MS: '900', PLUGIN_AUTO_MS: '300' },
      claudeDir,
    );

    const waits = (want, what) =>
      waitFor(async () => want.test((await entry()).waits || ''), { what, timeout: 30_000 });

    const taken = version =>
      waitFor(async () => (await word()) === version, { what: `${version} taken by itself`, timeout: 30_000 });

    try {
      assert.equal((await post('auto', {})).status, 400);
      assert.equal((await post('auto', { on: true })).body.auto, true);

      // the board in use, then left be
      push('1.1.0');
      let busy = true;

      const using = (async () => {
        while (busy) {
          await post('pressed', { plugin: 'none' });
          await new Promise(done => setTimeout(done, 200));
        }
      })();

      await waits(/^the board is in use$/, 'the board in use');
      assert.equal(await word(), 'one');
      busy = false;
      await using;
      await taken('1.1.0');
      const { news } = await entry();

      assert.deepEqual([news.count, news.took.auto, news.took.plugins[0].to], [0, true, '1.1.0']);

      // a process of the plugin's own, that would end with it
      await srv.api('api/x/hello/build');
      push('1.2.0');
      await waits(/^hello is running sleep$/, 'its build');
      await srv.api('api/x/hello/built');
      await taken('1.2.0');

      // a call it has not answered
      const held = srv.api('api/x/hello/hold');

      push('1.3.0');
      await waits(/^hello is in use$/, 'its call');
      await srv.api('api/x/hello/free');
      assert.equal((await held).body.word, '1.2.0', 'answered, not cut');
      await taken('1.3.0');

      // a page with its socket open, a live screen
      const live = await new Promise((done, fail) => {
        const asked = request(`${srv.url}x/hello/live`, { headers: { 'x-peix-key': srv.key } }, done);

        asked.on('error', fail);
        asked.end();
      });

      push('1.4.0');
      await waits(/^hello is in use$/, 'its live page');
      live.destroy();
      await taken('1.4.0');

      // a command of a plugin's in a tab
      const run = await srv.post(`api/sessions/${chat.id}/shell`, {
        cols: 90,
        rows: 24,
        run: 'sleep 60',
        title: 'Build',
      });

      push('1.5.0');
      await waits(/^“Build” is running in a tab$/, 'the run');
      await srv.post(`api/terminals/${run.body.terminal.id}/close`, {});
      await srv.api(`api/terminals/${run.body.terminal.id}`, { method: 'DELETE' });
      await taken('1.5.0');

      // back: held, and what comes after it is not
      await post('back');
      assert.equal(await word(), '1.4.0');
      await waitFor(async () => (await entry()).news?.held === true, { what: 'looked at again', timeout: 30_000 });
      await new Promise(done => setTimeout(done, 2000));
      assert.deepEqual([await word(), (await entry()).waits], ['1.4.0', null], 'the one you went back from stays put');
      push('1.6.0');
      await taken('1.6.0');

      // the keys changed: yours to say, and the Mac's to ask
      const dialogs = readFileSync(join(dir, 'opened.dialogs'), 'utf8');

      tools.push({ [KEYS]: tools.signers('t', 'ana') }, 'and Ana', { signed: true });
      await waitFor(async () => (await entry()).news?.asks, { what: 'the keys’ change seen', timeout: 30_000 });
      await new Promise(done => setTimeout(done, 2000));
      assert.equal((await entry()).news.count, 1);
      assert.equal(readFileSync(join(dir, 'opened.dialogs'), 'utf8'), dialogs, 'no dialog by itself');

      // off: what waits stays
      await post('auto', { on: false });
      assert.equal(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).pluginAuto, false);
    } finally {
      await end();
    }
  },
);
