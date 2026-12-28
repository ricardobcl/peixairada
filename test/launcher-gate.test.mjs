// A launcher's chat gets what any chat gets (2026-12-28): the board's two flags go on to its claude after `--`, where its
// Taskfile takes them (server/terminals/launchers.mjs), and nothing of a chat goes with them; one that lets them drop is
// said to be without the board's gate, by its Taskfile's words or by the plugin that never asked (slack/inchat.mjs).
import './env.mjs';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture } from '../scripts/fixture.mjs';
import { givesOn, takesArgs } from '../server/terminals/launchers.mjs';

const TASKFILE = `version: "3"
silent: true
tasks:
  prod:
    desc: Launch Claude Code against a made-up cluster
    env:
      ACME_ENVIRONMENT: "production"
    cmds:
      # claude {{.CLI_ARGS}} is what it takes
      - mise exec -- claude --enable-auto-mode {{.CLI_ARGS}}

  inner:
    internal: true
    requires:
      vars: [ENVIRONMENT]
    cmds:
      - mise exec -- claude {{.CLI_ARGS}}
  dev:
    desc: Launch Claude Code against a development one
    cmds:
      - task: inner
        vars: { ENVIRONMENT: "one" }
  deaf:
    desc: Launch Claude Code and drop what it is given
    cmds:
      - mise exec -- claude --enable-auto-mode
  short: claude {{.CLI_ARGS}}
  one:
    cmd: |
      acme login
      exec claude \\
        --model opus {{ .CLI_ARGS }}
  "quoted":
    cmds:
    - 'claude {{.CLI_ARGS}}'
    - echo done
  round:
    cmds:
      - task: round
  far:
    cmds:
      - task: other:claude
`;

const at = name => TASKFILE.split('\n').findIndex(line => line.replaceAll('"', '').startsWith(`  ${name}:`));

test('which task hands its words on to its claude, by its Taskfile alone', () => {
  const taken = ['prod', 'inner', 'dev', 'deaf', 'short', 'one', 'quoted', 'round', 'far'].filter(name =>
    takesArgs(TASKFILE, at(name)),
  );

  assert.deepEqual(taken, ['prod', 'inner', 'dev', 'short', 'one', 'quoted']);
  assert.equal(takesArgs(TASKFILE, -1), false, 'a task not found there');
});

test('the place has to stand bare, in the command that runs claude', () => {
  for (const line of [
    'claude {{.CLI_ARGS}}',
    'FOO=1 /opt/bin/claude --model opus {{ .CLI_ARGS }}',
    'cd x && exec claude {{.CLI_ARGS | default ""}}',
    'claude --append-system-prompt "a {{.NAME}}" {{.CLI_ARGS}}',
  ]) {
    assert.equal(givesOn(line), true, line);
  }

  for (const line of [
    'claude',
    'claude "{{.CLI_ARGS}}"', // one word, which would be a prompt
    "claude -p '{{.CLI_ARGS}}'",
    'claude --resume={{.CLI_ARGS}}',
    'claude -- {{.CLI_ARGS}}', // words, past its own --
    'claude --settings mine.json {{.CLI_ARGS}}', // one of the two settings would be lost
    'claude {{.CLI_ARGS}} --settings mine.json',
    'claude; echo {{.CLI_ARGS}}',
    'echo {{.CLI_ARGS}}',
    'claude {{.ARGS}}',
  ]) {
    assert.equal(givesOn(line), false, line);
  }
});

/** A board, a folder Claude Code trusts with this Taskfile, and a way to start its launcher there. */
async function board({ taskfile = TASKFILE.replace('  prod:', '  production-workload:'), env = {}, rule = true } = {}) {
  const cwd = tmpDir('peix-gate-');
  const ran = join(tmpDir('peix-gate-ran-'), 'runs');

  writeFileSync(join(cwd, 'Taskfile.yml'), taskfile);
  const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: cwd });

  writeFileSync(
    join(fx.dir, '.claude.json'),
    JSON.stringify({ projects: { [realpathSync(dirname(cwd))]: { hasTrustDialogAccepted: true } } }),
  );

  // a rule for the gate to hold, else nothing is missed there (`ctx.gate`)
  const dir = realpathSync(tmpDir('peix-'));
  const plugin = join(realpathSync(tmpDir('peix-plugs-')), 'acme-clusters');

  mkdirSync(plugin, { mode: 0o755 });
  writeFileSync(join(plugin, 'plugin.json'), '{"name":"acme-clusters","api":13,"server":"server.mjs"}');

  writeFileSync(
    join(plugin, 'server.mjs'),
    `export const start = ctx => ctx.gate({ kubectl: { free: ['development-*'] } });`,
  );

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: rule ? [plugin] : [] }));

  const srv = await startTestServer({
    dir,
    claudeDir: fx.dir,
    fake: true,
    env: { FAKE_TASK_LOG: ran, FAKE_VERSION: '2.1.358', ...env },
  });

  return {
    srv,
    cwd,
    runs: () =>
      (existsSync(ran) ? readFileSync(ran, 'utf8').trim().split('\n') : []).filter(run => !/^--list/.test(run)),
    async start() {
      const { status, body } = await srv.post('api/terminals', { cwd, task: 'production-workload' });

      assert.equal(status, 201, JSON.stringify(body));

      const terminal = async () => (await srv.terminals()).find(term => term.id === body.terminal.id);

      await waitFor(async () => (await terminal())?.sessionId, { what: 'its claude in the registry' });
      return { id: body.terminal.id, terminal };
    },
  };
}

test('a launcher that takes them is given the plugin and the gate, after --, and no word of a chat', async () => {
  const { srv, cwd, runs, start } = await board();

  try {
    const refused = await srv.post('api/terminals', { cwd, task: 'production-workload', prompt: 'mind {{.HOME}}' });

    assert.deepEqual([refused.status, refused.body.error], [400, 'a launcher takes no first prompt']);
    const { id, terminal } = await start();
    const [run] = runs();

    assert.match(run, /^production-workload -- --plugin-dir \S.*\/claude-mod\/peixairada --settings \{"hooks"/);
    assert.ok(!run.includes('{{'), 'go-task fills in what it is given');
    const { args, gate, mod } = srv.holders().find(holder => holder.id === id);

    assert.deepEqual([args.slice(0, 3), gate, mod], [['production-workload', '--', '--plugin-dir'], true, true]);
    assert.equal((await terminal()).ungated, false);
  } finally {
    await srv.stop();
  }
});

test('one that drops them is said to be without the gate: by its Taskfile, or once its plugin never asked', async () => {
  const deaf = TASKFILE.replace('  deaf:', '  production-workload:');
  const plain = await board({ taskfile: deaf });

  try {
    const { terminal } = await plain.start();

    assert.deepEqual(plain.runs(), ['production-workload'], 'nothing handed to one that takes nothing');
    assert.equal((await terminal()).ungated, true);
  } finally {
    await plain.srv.stop();
  }

  const free = await board({ taskfile: deaf, rule: false });

  try {
    assert.equal((await (await free.start()).terminal()).ungated, false, 'with no rule nothing is missed');
  } finally {
    await free.srv.stop();
  }

  const { srv, start } = await board({ env: { FAKE_TASK_DROPS: '1', MOD_PROOF_MS: '1500' } });

  try {
    const { id, terminal } = await start();

    assert.equal((await terminal()).ungated, false, 'its Taskfile seemed to take them');
    await waitFor(async () => (await terminal()).ungated, { what: 'the plugin that never asked' });
    assert.match(srv.logText(), /task production-workload did not hand the board's gate on to its claude/);

    // it asks after all, on a Mac under load: it is there
    void srv.api(`api/slack/chat?term=${id}&seen=`).catch(() => {}); // held till the server ends
    await waitFor(async () => !(await terminal()).ungated, { what: 'its first ask' });
  } finally {
    await srv.stop();
  }
});

test('one whose plugin asked keeps the gate past the wait', async () => {
  const { srv, start } = await board({ env: { MOD_PROOF_MS: '1500' } });

  try {
    const { id, terminal } = await start();

    assert.equal((await srv.api(`api/slack/chat?term=${id}&seen=`)).status, 200);
    await new Promise(resolve => setTimeout(resolve, 2000));
    assert.equal((await terminal()).ungated, false);
  } finally {
    await srv.stop();
  }
});
