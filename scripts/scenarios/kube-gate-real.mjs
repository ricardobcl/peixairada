// kubectl that changes production asks first (2026-12-28), on the real Claude Code in a drawer: the gate the board gives it
// (lib/keepgate, server/keep/kube.mjs) puts up Claude Code's own question over the exact command, over a rule of yours that
// allows it; a yes runs it once, a no runs nothing; a free cluster and a read go on; a sub-agent's asks as well; in a turn
// the board began, and in `claude -p`, it is a no Claude reads. A lab of its own (lib/reallab.mjs), its API and its kubectl
// made up. No Claude Code here, or one too old, and it says so and passes.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { labChat, realLab } from '../../lib/reallab.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { lookText } from '../../server/transcript/text.mjs';
import { fakeApi } from '../fakes/fakeapi.mjs';

const PROD = '--context production-workload';

const RUNS = {
  restart: `./kubectl ${PROD} rollout restart deploy/api`,
  scale: `./kubectl ${PROD} scale deploy/api --replicas 0`,
  free: './kubectl --context development-one rollout restart deploy/api',
  read: `./kubectl ${PROD} get pods`,
};

const api = await fakeApi((said, { agent }) => {
  const run = /^run (\w+)/m.exec(said)?.[1];

  if (!agent && /^ask an agent/m.test(said)) {
    const input = { description: 'Scale it', prompt: 'run scale', subagent_type: 'general-purpose' };

    return [{ type: 'tool_use', name: 'Agent', input }];
  }

  return run ? [{ type: 'tool_use', name: 'Bash', input: { command: RUNS[run], description: 'Run it' } }] : null;
});

const lab = realLab({
  api: api.url,
  settings: { permissions: { allow: ['Bash(./kubectl:*)'], defaultMode: 'default' } },
});

const id = labChat(lab, 1);
const log = join(lab.dir, 'kubectl.log');
const box = realpathSync(tmpDir('peix-kubereal-'));
const plugin = join(box, 'acme-clusters');
const config = join(box, 'config.json');

writeFileSync(join(lab.proj, 'kubectl'), `#!/bin/sh\necho "$*" >> '${log}'\necho done\n`, { mode: 0o755 });
mkdirSync(plugin, { mode: 0o755 });
writeFileSync(join(plugin, 'plugin.json'), '{"name":"acme-clusters","api":13,"server":"server.mjs"}');

writeFileSync(
  join(plugin, 'server.mjs'),
  `export const start = ctx => ctx.gate({ kubectl: { free: ['development-*'] } });`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [plugin] }));

export const meta = { server: true, env: { ...lab.env, CONFIG_FILE: config, REGISTRY_POLL_MS: '300' } };

export default async function (ctx) {
  if (!lab.bin || basename(lab.bin).localeCompare('2.1.358', 'en', { numeric: true }) < 0) {
    ctx.log('no Claude Code new enough installed here: nothing checked');
    return { skipped: 'no Claude Code' };
  }

  const { assert } = ctx;
  const ROWS = `window.peix.screen(0).map(row => row.replace(/\\u00a0/g, ' ')).join('\\n')`;
  const ran = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []);

  const has = (words, what = words) =>
    ctx.waitFor(`${ROWS}.includes(${JSON.stringify(words)})`, { what, timeout: 15_000 });

  const heard = (words, what) => waitFor(() => api.heard.some(said => said.includes(words)), { what, timeout: 15_000 });

  /** The turn over: the next prompt would only be queued. */
  const ready = () =>
    ctx.waitFor(`!['working', 'needs-input'].includes(window.peix.session('${id}').status)`, {
      what: 'the turn over',
      timeout: 15_000,
    });

  await ctx.waitFor(`window.peix?.sessions().some(chat => chat.id === '${id}')`, { what: 'the lab chat' });
  await ctx.openChat(id);
  await ctx.key('KeyC');
  await ctx.waitPrompt(30_000);
  await ctx.sleep(1500);

  // asked, over the exact command
  await ctx.type('run restart');
  await has('This changes production. Run it?');
  await has('rollout restart deploy/api');
  await ctx.waitFor(`window.peix.session('${id}').status === 'needs-input'`, { what: 'the chat asking' });
  await ctx.settle();
  await ctx.shot('1-asks');
  assert.deepEqual(ran(), [], 'nothing before the yes');
  await ctx.type(''); // ⏎ on the first: Yes
  await waitFor(() => ran().length, { what: 'the command run' });
  assert.deepEqual(ran(), [`${PROD} rollout restart deploy/api`]);
  await ready();

  // a no: nothing runs, the turn ends
  await ctx.type('run scale');
  await has('This changes production. Run it?');
  await ctx.sleep(400);

  await ctx.evaluate(
    `document.querySelector('#termBody textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }))`,
  );

  await has('Interrupted', 'the turn ended there');
  assert.equal(ran().length, 1);

  // a free cluster, and a read
  await ctx.type('run free');
  await waitFor(() => ran().length === 2, { what: 'a free one run unasked' });
  await ready();
  await ctx.type('run read');
  await waitFor(() => ran().length === 3, { what: 'a read run unasked' });
  await ready();

  // a sub-agent's: asked the same
  await ctx.type('ask an agent');
  await has('This changes production. Run it?', 'a sub-agent’s asks too');
  await has('scale deploy/api');
  await ctx.settle();
  await ctx.shot('2-agent');
  assert.equal(ran().length, 3, 'nothing before the yes');
  await ctx.type('');
  await waitFor(() => ran().length === 4, { what: 'its command run' });
  await ready();

  // a turn the board began: a no Claude reads
  await ctx.type(lookText('run scale', 'widgets#12: ana pushed').replace(/\n+/g, ' '));
  await ctx.sleep(500); // its ⏎ came with a long text: a line of a paste
  await ctx.type('');
  await heard('nobody is here to ask', 'the no, as Claude reads it');
  assert.equal(ran().length, 4);

  // `claude -p` with the same gate
  const { args } = ctx.server.holders().find(holder => holder.sessionId === id);
  const gate = args.slice(args.indexOf('--settings'), args.indexOf('--settings') + 2);
  const from = api.heard.length;

  await promisify(execFile)(lab.env.CLAUDE_BIN, ['-p', 'run scale', ...gate], { cwd: lab.proj, timeout: 30_000 });
  assert.match(api.heard.slice(from).join('\n'), /nobody is here to ask/);
  assert.equal(ran().length, 4);
  return { ran: ran() };
}
