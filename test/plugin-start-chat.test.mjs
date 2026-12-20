// A chat a plugin's server part starts (API 5, ctx.startChat): only in answer to a press of one of its alerts, one chat a
// press, in a folder under the setup's roots — through one of its launchers when it names a task (API 6) —; its words
// typed once its claude is up — text, never keys — and never sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { forClaude } from '../server/terminals/typable.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

/** A drawer's screen as a page attaching is given it, and what follows, until `until` is in it. */
function screenOf(srv, id, until) {
  const ws = new WebSocket(srv.ws(`api/terminals/${id}/ws`));
  let all = '';

  ws.binaryType = 'arraybuffer';

  return new Promise((resolveScreen, reject) => {
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`no ${until} on its screen: ${JSON.stringify(all.slice(-400))}`));
    }, 15_000);

    ws.onmessage = event => {
      if (typeof event.data === 'string') return;
      all += Buffer.from(event.data).toString('utf8');
      if (!all.includes(until)) return;
      clearTimeout(timer);
      ws.close();
      resolveScreen(all);
    };
  });
}

const SERVER = `export function start(ctx) {
  const said = [];
  const tryStart = async options => {
    try {
      return await ctx.startChat(options);
    } catch (error) {
      return { error: error.message };
    }
  };
  ctx.onAlert(async press => {
    const [first, second] = await Promise.all([
      tryStart({ cwd: press.action, text: 'bring acme-dev back\\rthen\\x15 check it' }),
      tryStart({ cwd: press.action, text: 'a second chat' }),
    ]);
    said.push({ first, second });
  });
  ctx.route(async ({ path, query }) => {
    if (path === '/start') return { body: await tryStart({ cwd: query.cwd, text: 'unasked' }) };
    if (path === '/said') return { body: said };
    return null;
  });
}
`;

test(
  'plugins: ctx.startChat — on a press of its alert, one chat, its words typed unsent (API 5)',
  { timeout: 60_000 },
  async () => {
    const box = realpathSync(tmpDir('peix-plstart-'));
    const work = join(box, 'acme');
    const plugs = join(box, 'plugins');
    const folder = join(plugs, 'acme-envs');
    const dir = realpathSync(tmpDir('peix-'));
    const outside = realpathSync(tmpDir('peix-outside-'));

    mkdirSync(work);
    mkdirSync(folder, { recursive: true, mode: 0o755 });
    writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-envs', api: 7, server: 'server.mjs' }));
    writeFileSync(join(folder, 'server.mjs'), SERVER);
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [plugs] }));
    const srv = await startTestServer({ dir, fake: true });

    try {
      await waitFor(async () => (await srv.api('api/x/acme-envs/said')).status === 200, { what: 'the plugin up' });
      const unasked = (await srv.api(`api/x/acme-envs/start?cwd=${encodeURIComponent(work)}`)).body;

      assert.match(unasked.error, /only in answer to a press/, 'no press, no chat');
      assert.equal((await srv.terminals()).length, 0, 'and no drawer');

      // a press whose folder is outside the roots: refused, and nothing started
      const saidAt = async index => ((await srv.api('api/x/acme-envs/said')).body || [])[index] || null;

      await srv.post('api/plugins/pressed', { plugin: 'acme-envs', id: 'down', action: outside });
      const refused = await waitFor(() => saidAt(0), { what: 'the first press answered' });

      assert.match(refused.first.error, /no folder under the setup's roots/);
      assert.equal((await srv.terminals()).length, 0, 'nothing started outside the roots');

      // a press in the roots: one chat, the second call refused, the words on its prompt line and never sent
      await srv.post('api/plugins/pressed', { plugin: 'acme-envs', id: 'down', action: work });

      const pressed = await waitFor(() => saidAt(1), { what: 'the second press answered', timeout: 40_000 });

      assert.equal(pressed.first.typed, true, JSON.stringify(pressed));
      assert.ok(pressed.first.sessionId, 'its chat');
      assert.match(pressed.second.error, /once a press/, 'one press, one chat');
      const drawers = await srv.terminals();

      assert.equal(drawers.length, 1, 'one drawer');
      assert.equal(realpathSync(drawers[0].cwd), work);

      const screen = await screenOf(srv, pressed.first.terminal, 'check it');

      assert.match(screen, /bring acme-dev back[\s\S]*then check it/, 'every word: a CR a line break, a ⌃U gone');
      await new Promise(resolve => setTimeout(resolve, 1500)); // sent, it would be a prompt of the chat by now

      const { status, body } = await srv.api(`api/sessions/${pressed.first.sessionId}/messages`);

      assert.equal(status, 200, 'its transcript read');

      assert.deepEqual(
        body.entries.filter(entry => entry.role === 'user'),
        [],
        'never sent',
      );
    } finally {
      await srv.stop();
    }
  },
);

// A press's id names the task, its action the folder: one call a press, as a work plugin's button would make it.
const LAUNCHING = `export function start(ctx) {
  const said = [];
  ctx.onAlert(async press => {
    try {
      said.push(await ctx.startChat({ cwd: press.action, task: press.id, text: 'acme launcher' }));
    } catch (error) {
      said.push({ error: error.message });
    }
  });
  ctx.route(async ({ path, query }) => {
    if (path === '/said') return { body: said };
    if (path === '/launchers') return { body: await ctx.launchers(query.cwd) };
    return null;
  });
}
`;

test(
  'plugins: ctx.startChat through a launcher — a task the folder lists, where Claude Code trusts it (API 6)',
  { timeout: 60_000 },
  async () => {
    const box = realpathSync(tmpDir('peix-pltask-'));
    const work = join(box, 'acme');
    const plugs = join(box, 'plugins');
    const folder = join(plugs, 'acme-envs');
    const dir = realpathSync(tmpDir('peix-'));
    const ran = join(box, 'task-runs');
    const runs = () => (existsSync(ran) ? readFileSync(ran, 'utf8').trim().split('\n') : []);

    mkdirSync(work);
    writeFileSync(join(work, 'Taskfile.yml'), 'version: "3"\n'); // the fake task never reads it; the server looks for it
    mkdirSync(folder, { recursive: true, mode: 0o755 });
    writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-envs', api: 7, server: 'server.mjs' }));
    writeFileSync(join(folder, 'server.mjs'), LAUNCHING);
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [plugs] }));
    const srv = await startTestServer({ dir, fake: true, env: { FAKE_TASK_LOG: ran } });
    let answered = 0;

    /** A press naming `task`, and what its startChat answered. */
    const press = async task => {
      await srv.post('api/plugins/pressed', { plugin: 'acme-envs', id: task, action: work });
      answered++;

      return waitFor(async () => ((await srv.api('api/x/acme-envs/said')).body || [])[answered - 1] || null, {
        what: `the press for ${task} answered`,
        timeout: 40_000,
      });
    };

    try {
      await waitFor(async () => (await srv.api('api/x/acme-envs/said')).status === 200, { what: 'the plugin up' });

      // not trusted: its Taskfile is the folder's code, never run before Claude Code would run it
      assert.match((await press('production-workload')).error, /Claude Code has not trusted the folder/);
      assert.match((await press('-v')).error, /no task's name/, 'a name task would read as an option');
      assert.deepEqual(runs(), [], 'task never run there');
      assert.equal((await srv.terminals()).length, 0, 'and nothing started');

      writeFileSync(
        join(dir, 'claude', '.claude.json'),
        JSON.stringify({ projects: { [work]: { hasTrustDialogAccepted: true } } }),
      );

      assert.deepEqual(
        (await srv.api(`api/x/acme-envs/launchers?cwd=${encodeURIComponent(work)}`)).body.map(task => task.name),
        ['production-workload'],
        'trusted, its launchers listed',
      );

      assert.match((await press('setup')).error, /no launcher named setup .*has production-workload/, 'not a launcher');
      const started = await press('production-workload');

      assert.equal(started.typed, true, JSON.stringify(started));
      assert.ok(started.sessionId, 'its chat');
      const drawers = await srv.terminals();

      assert.equal(drawers.length, 1, 'one drawer');
      assert.equal(drawers[0].task, 'production-workload', 'through the launcher');
      assert.deepEqual(runs().slice(-1), ['production-workload']);
      assert.match(await screenOf(srv, started.terminal, 'acme launcher'), /acme launcher/, 'its words typed');
      assert.match(srv.logText(), /plugin acme-envs: a chat started in .* by task production-workload/);
    } finally {
      await srv.stop();
    }
  },
);

test('plugins: the server types what the page would — text, never keys', () => {
  assert.equal(forClaude('one\rtwo\r\nthree\u2028four'), 'one\x1b\rtwo\x1b\rthree\x1b\rfour');
  assert.equal(forClaude('a\x15b\x1b[Zc\x7fd\u202ee\tf'), 'ab[Zcde  f');
});
