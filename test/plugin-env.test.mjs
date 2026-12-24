// A plugin's server part starts with your login shell's environment (server/shell-env.mjs), as a terminal of yours has
// it, never the board's bare launchd one: what the shell exports, minus every name the board reads and Claude Code's;
// read once, again on Start again; the board's own when the shell fails, said in the log by its reason alone — and
// nothing of it in the log or on a page. The shell is the tests' stand-in (scripts/fakes/fakeshell.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const NAMES = ['ACME_MARK', 'ACME_LINES', 'NODE_EXTRA_CA_CERTS', 'PORT', 'STATE_FILE', 'CLAUDE_CODE_ACME', 'SHLVL'];

const SERVER = `export function start(ctx) {
  ctx.route(() => ({ body: Object.fromEntries(${JSON.stringify(NAMES)}.map(name => [name, process.env[name] ?? null])) }));
}
`;

function acmeBoard(shell) {
  const plugs = realpathSync(tmpDir('peix-plugs-'));

  for (const name of ['acme-env', 'acme-env-too']) {
    mkdirSync(join(plugs, name));
    writeFileSync(join(plugs, name, 'plugin.json'), JSON.stringify({ name, api: 8, server: 'server.mjs' }));
    writeFileSync(join(plugs, name, 'server.mjs'), SERVER);
  }

  const dir = realpathSync(tmpDir('peix-'));

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  writeFileSync(join(dir, 'shell.json'), JSON.stringify(shell));
  return { dir, plugs };
}

const SECRET = 'acme-login-shell-7f3a';

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
    return false;
  }
}

const runs = dir => readFileSync(join(dir, 'shell.json.runs'), 'utf8').trim().split('\n');

test(
  'plugins: the server part starts with your login shell’s environment, minus the board’s',
  { timeout: 30_000 },
  async () => {
    const { dir, plugs } = acmeBoard({
      noise: 'welcome to acme\n',
      exports: {
        ACME_MARK: SECRET,
        ACME_LINES: 'one\ntwo',
        NODE_EXTRA_CA_CERTS: '/acme/roots.pem',
        PORT: '1',
        STATE_FILE: '/acme/state.json',
        CLAUDE_CODE_ACME: '1',
      },
    });

    const srv = await startTestServer({ dir });

    try {
      const env = async name => (await srv.api(`api/x/${name}/env`)).body;

      for (const name of ['acme-env', 'acme-env-too']) {
        assert.deepEqual(await env(name), {
          ACME_MARK: SECRET,
          ACME_LINES: 'one\ntwo',
          NODE_EXTRA_CA_CERTS: '/acme/roots.pem',
          PORT: null,
          STATE_FILE: null,
          CLAUDE_CODE_ACME: null,
          SHLVL: null,
        });
      }

      assert.deepEqual(runs(dir), ['-ilc'], 'the shell read once for both');
      const state = JSON.stringify((await srv.api('api/plugins')).body);

      assert.doesNotMatch(state, new RegExp(SECRET), 'nothing of it on a page');

      // Start again reads it afresh
      writeFileSync(join(dir, 'shell.json'), JSON.stringify({ exports: { ACME_MARK: 'acme-again' } }));
      assert.equal((await srv.post('api/plugins/restart', { dir: join(plugs, 'acme-env') })).status, 200);
      assert.equal((await env('acme-env')).ACME_MARK, 'acme-again');
      assert.equal(runs(dir).length, 2);

      assert.doesNotMatch(srv.logText(), new RegExp(`${SECRET}|acme-again|roots\\.pem`), 'nothing of it in the log');
    } finally {
      await srv.stop();
    }
  },
);

test(
  'plugins: a login shell that fails or hangs leaves the board’s environment, said in the log',
  { timeout: 30_000 },
  async () => {
    const { dir, plugs } = acmeBoard({ exit: 3, exports: { ACME_MARK: SECRET } });
    // the hang's limit is the failing shell's too: long enough that one on a slow machine fails before it (2026-12-24)
    const srv = await startTestServer({ dir, env: { PLUGIN_SHELL_MS: '3000' } });

    try {
      const env = async () => (await srv.api('api/x/acme-env/env')).body;

      assert.equal((await env()).ACME_MARK, null, 'started all the same');
      assert.match(srv.logText(), /your login shell's environment was not read \(it ended with code 3\)/);

      writeFileSync(join(dir, 'shell.json'), JSON.stringify({ hang: true, child: true }));
      await srv.post('api/plugins/restart', { dir: join(plugs, 'acme-env') });
      await waitFor(() => /not read \(it took over 3000 ms\)/.test(srv.logText()), { what: 'the hang said' });
      const hung = Number(readFileSync(join(dir, 'shell.json.child'), 'utf8'));

      await waitFor(() => !alive(hung), { what: 'what its rc left hanging, ended with it', timeout: 5000 });
      assert.equal((await env()).ACME_MARK, null);
      assert.doesNotMatch(srv.logText(), new RegExp(SECRET));
    } finally {
      await srv.stop();
    }
  },
);

test(
  'plugins: ctx.findBin looks on your login shell’s PATH too, as the plugin’s process has it',
  { timeout: 30_000 },
  async () => {
    const bins = realpathSync(tmpDir('peix-bins-'));

    writeFileSync(join(bins, 'acme-cli'), '#!/bin/sh\n', { mode: 0o755 });
    const plugs = realpathSync(tmpDir('peix-plugs-'));

    mkdirSync(join(plugs, 'acme-bin'));

    writeFileSync(
      join(plugs, 'acme-bin', 'plugin.json'),
      JSON.stringify({ name: 'acme-bin', api: 8, server: 'server.mjs' }),
    );

    writeFileSync(
      join(plugs, 'acme-bin', 'server.mjs'),
      `export function start(ctx) {
  ctx.route(async () => ({ body: { cli: await ctx.findBin('acme-cli'), none: await ctx.findBin('acme-none') } }));
}
`,
    );

    const dir = realpathSync(tmpDir('peix-'));

    writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
    writeFileSync(join(dir, 'shell.json'), JSON.stringify({ exports: { PATH: `/acme/nowhere:${bins}` } }));
    const srv = await startTestServer({ dir });

    try {
      assert.deepEqual((await srv.api('api/x/acme-bin/find')).body, { cli: join(bins, 'acme-cli'), none: null });
      assert.match(srv.logText(), /acme-none not found — the acme-bin plugin wants it/);
    } finally {
      await srv.stop();
    }
  },
);
