// A launcher's chat has what any chat of the board's has (2026-12-28), with the real go-task and the real Claude Code in
// the drawer: a Taskfile whose task sets its environment and starts claude with words of its own, then `{{.CLI_ARGS}}`.
// kubectl that changes production asks, a plugin's tool is on Claude's list and asks, and nothing under the drawer says
// that the gate is missing. A lab of its own (lib/reallab.mjs), its API, its kubectl and its database made up. No Claude
// Code or go-task here, or one too old, and it says so and passes.
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { realLab } from '../../lib/reallab.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { fakeApi } from '../fakes/fakeapi.mjs';

/** go-task itself, never a version manager's shim, which reads a home; REAL_TASK names another. */
function realTask() {
  const dir = join(homedir(), '.local', 'share', 'mise', 'installs', 'task');

  const installed = existsSync(dir) ? readdirSync(dir).filter(name => /^\d+\.\d+\.\d+$/.test(name)) : [];

  return [process.env.REAL_TASK, ...installed.map(name => join(dir, name, 'task')), '/opt/homebrew/bin/task'].find(
    path => path && existsSync(path),
  );
}

const CHANGE = './kubectl --context production-workload rollout restart deploy/api';
const TOOL = 'mcp__peixairada__acme-db_read';
const task = realTask();
let system = '';

const api = await fakeApi((said, { tools }) => {
  if (tools.some(({ name }) => name === TOOL)) system = TOOL;
  if (/^run restart/m.test(said)) return [{ type: 'tool_use', name: 'Bash', input: { command: CHANGE } }];

  return /^read prod/m.test(said) ? [{ type: 'tool_use', name: TOOL, input: { sql: 'select 1' } }] : null;
});

const lab = realLab({ api: api.url, settings: { permissions: { defaultMode: 'auto' } } });
const log = join(lab.dir, 'kubectl.log');
const box = realpathSync(tmpDir('peix-launchreal-'));
const plugin = join(box, 'acme-db');
const config = join(box, 'config.json');
const claude = join(box, 'bin', 'claude'); // by its own name: one called anything else is given no flags

writeFileSync(join(lab.proj, 'kubectl'), `#!/bin/sh\necho "$*" >> '${log}'\necho done\n`, { mode: 0o755 });

mkdirSync(join(box, 'bin'));
writeFileSync(claude, `#!/bin/sh\nexec '${lab.env.CLAUDE_BIN}' "$@"\n`, { mode: 0o755 });

writeFileSync(
  join(lab.proj, 'Taskfile.yml'),
  `version: '3'
silent: true
vars:
  CLUSTER: production-workload
tasks:
  production-workload:
    desc: Launch Claude Code against the production cluster
    interactive: true
    env:
      ACME_CLUSTER: '{{.CLUSTER}}'
    cmds:
      - '${claude} --append-system-prompt "You look into {{.CLUSTER}}." {{.CLI_ARGS}}'
`,
);

mkdirSync(plugin, { mode: 0o755 });
writeFileSync(join(plugin, 'plugin.json'), '{"name":"acme-db","api":13,"server":"server.mjs"}');

writeFileSync(
  join(plugin, 'server.mjs'),
  `export const start = ctx => {
  ctx.gate({ kubectl: { free: ['development-*'] } });
  ctx.tool({
    name: 'read',
    title: 'Read a database',
    description: 'Rows of a database.',
    input: { type: 'object', properties: { sql: { type: 'string' } }, required: ['sql'] },
    ask: ({ sql }) => ({ chip: 'production', tone: 'production', title: 'Read backend · production?', code: sql }),
    run: () => ({ columns: ['id'], rows: [['8c1e04a2']] }),
  });
};`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [plugin] }));

export const meta = {
  server: true,
  env: { ...lab.env, CONFIG_FILE: config, REGISTRY_POLL_MS: '300', ...(task && { TASK_BIN: task }) },
};

export default async function (ctx) {
  if (!task || !lab.bin || basename(lab.bin).localeCompare('2.1.358', 'en', { numeric: true }) < 0) {
    ctx.log('no go-task, or no Claude Code new enough, installed here: nothing checked');
    return { skipped: 'no go-task or no Claude Code' };
  }

  const { assert } = ctx;
  const ROWS = `window.peix.screen(0).map(row => row.replace(/\\u00a0/g, ' ')).join('\\n')`;
  const has = words => ctx.waitFor(`${ROWS}.includes(${JSON.stringify(words)})`, { what: words, timeout: 20_000 });

  const { status, body } = await ctx.server.post('api/terminals', { cwd: lab.proj, task: 'production-workload' });

  assert.equal(status, 201, JSON.stringify(body));

  const id = await waitFor(
    async () => (await ctx.server.terminals()).find(term => term.id === body.terminal.id)?.sessionId,
    { what: 'its chat', timeout: 20_000 },
  );

  const ready = () =>
    ctx.waitFor(`!['working', 'needs-input'].includes(window.peix.session('${id}').status)`, {
      what: 'the turn over',
      timeout: 20_000,
    });

  await ctx.waitFor(`window.peix.session('${id}')`, { what: 'its card' });
  await ctx.openChat(id);
  await ctx.waitPrompt();
  await ctx.sleep(1500);

  // the gate
  await ctx.type('run restart');
  await has('This changes production. Run it?');
  await ctx.settle();
  await ctx.shot('1-gate');
  assert.equal(existsSync(log), false, 'nothing before the yes');
  await ctx.type('');
  await waitFor(() => existsSync(log), { what: 'the command run' });
  assert.equal(readFileSync(log, 'utf8').trim(), '--context production-workload rollout restart deploy/api');
  await ready();

  // the board's plugin in it, and a tool lent by it
  assert.equal(system, TOOL, 'on Claude’s list');
  await ctx.type('read prod');
  await has('Read backend · production?');
  await has('3. No');
  await ctx.settle();
  await ctx.shot('2-tool');
  await ctx.sleep(900);

  await ctx.evaluate(
    `document.querySelector('#termBody textarea').dispatchEvent(new InputEvent('input', { data: '2', inputType: 'insertText', bubbles: true }))`,
  );

  await waitFor(() => api.heard.some(said => said.includes('8c1e04a2')), { what: 'its rows', timeout: 20_000 });
  await ready();

  assert.equal(
    await ctx.evaluate(`!!document.querySelector('#waitline [data-foot="bare"]')`),
    false,
    'nothing missing',
  );

  return { gate: true, tool: true };
}
