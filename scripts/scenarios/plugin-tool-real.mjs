// A tool a plugin lends Claude (2026-12-28), on the real Claude Code in a drawer, in auto mode and with nothing allowed: it is
// on Claude's list at the first prompt; the question stands in Claude Code's own dialog, over the whole query; "Let me see
// it first" draws the rows for you alone and asks again; a yes gives them to Claude, a no and Esc nothing; what asks
// nothing runs at once; a sub-agent's question says so, its rows over it; in a turn the board began nothing runs. A lab of
// its own (lib/reallab.mjs), its API and its database made up. DARK=1 for the board's dark look, NARROW=1 for a narrow
// column. No Claude Code here, or one too old, and it says so and passes.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { labChat, realLab } from '../../lib/reallab.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { lookText } from '../../server/transcript/text.mjs';
import { fakeApi } from '../fakes/fakeapi.mjs';

const SQL = `select id, status, attempts, "updatedAt"\nfrom "Withdrawals"\nwhere status <> 'done'\nlimit 5`;
const TOOL = 'mcp__peixairada__acme-db_read';
const NAMES = { prod: 'production', sandbox: 'sandbox', dev: 'development' };
const LONG = Array.from({ length: 22 }, (_, index) => `  "column${index}",`).join('\n');
const offered = new Set();

const api = await fakeApi((said, { tools, agent }) => {
  if (!agent) for (const { name } of tools) offered.add(name);
  const [, what, env] = /^(read|agent|long) (\w+)/m.exec(said) || [];

  if (!what) return null;

  if (what === 'agent' && !agent) {
    const input = { description: 'Read it', prompt: `read ${env}`, subagent_type: 'general-purpose' };

    return [{ type: 'tool_use', name: 'Agent', input }];
  }

  const sql = what === 'long' ? `select\n${LONG}\n  1` : SQL;
  const input = { service: 'backend', env: NAMES[env], sql, why: 'To see which withdrawals stay pending.' };

  return [{ type: 'tool_use', name: TOOL, input }];
});

const lab = realLab({ api: api.url, settings: { permissions: { defaultMode: 'auto' } } });
const id = labChat(lab, 1);
const box = realpathSync(tmpDir('peix-toolreal-'));
const plugin = join(box, 'acme-db');
const config = join(box, 'config.json');

mkdirSync(plugin, { mode: 0o755 });
writeFileSync(join(plugin, 'plugin.json'), '{"name":"acme-db","api":13,"server":"server.mjs"}');

writeFileSync(
  join(plugin, 'server.mjs'),
  `const text = { type: 'string' };
export const start = ctx => {
  const ran = [];
  ctx.route(({ path }) => (path === '/ran' ? { body: { ran } } : null));
  ctx.tool({
    name: 'read',
    title: 'Read a database',
    description: 'Rows of a service’s database, on any environment.',
    input: { type: 'object', properties: { service: text, env: text, sql: text, why: text }, required: ['service', 'env', 'sql', 'why'] },
    ask: async ({ service, env, sql, why }) =>
      env === 'development' ? null : { chip: env, tone: env === 'production' ? 'production' : undefined, title: \`Read \${service} · \${env}?\`, why, code: sql },
    run: async ({ service, env }) => {
      ran.push(env);
      await new Promise(done => setTimeout(done, 400));
      const row = (id, status, attempts, at) => [id, status, attempts, at];
      return {
        columns: ['id', 'status', 'attempts', 'updatedAt'],
        rows: [row('8c1e04a2-55d0', 'pending', 4, '2026-12-28 09:12:07'), row('8c1e04b7-10ab', 'completed', 1, '2026-12-28 09:12:09'), row('8c1e0511-9e21', 'pending', 4, '2026-12-28 09:14:31'), row('8c1e0514-77c3', 'failed', 4, null), row('8c1e06f0-02fe', 'completed', 1, '2026-12-28 09:15:02')],
        note: env === 'development' ? service + ' · ' + env : undefined,
      };
    },
  });
};`,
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
  const ran = async () => (await ctx.server.api('api/x/acme-db/ran')).body.ran;
  const screen = () => ctx.evaluate(ROWS);

  const has = (words, what = words) =>
    ctx.waitFor(`${ROWS}.includes(${JSON.stringify(words)})`, { what, timeout: 20_000 });

  const heard = (words, what) => waitFor(() => api.heard.some(said => said.includes(words)), { what, timeout: 20_000 });

  const ready = () =>
    ctx.waitFor(`!['working', 'needs-input'].includes(window.peix.session('${id}').status)`, {
      what: 'the turn over',
      timeout: 20_000,
    });

  const keys = text =>
    ctx.evaluate(
      `document.querySelector('#termBody textarea').dispatchEvent(new InputEvent('input', { data: '${text}', inputType: 'insertText', bubbles: true }))`,
    );

  /** A digit into the dialog, once it takes one as a yes. */
  const answer = async digit => {
    await ctx.sleep(900);
    await keys(digit);
  };

  if (process.env.NARROW) {
    const size = { width: 860, height: 640, deviceScaleFactor: 2, mobile: false };

    await ctx.send('Emulation.setDeviceMetricsOverride', size);
  }

  await ctx.waitFor(`window.peix?.sessions().some(chat => chat.id === '${id}')`, { what: 'the lab chat' });
  await ctx.openChat(id);
  await ctx.key('KeyC');
  await ctx.waitPrompt(30_000);
  await ctx.sleep(1500);

  // asked, over the query whole; seen by you alone; then given
  await ctx.type('read prod');
  await has('Read backend · production?');
  await has('Let me see it first');
  assert.ok(offered.has(TOOL), 'on Claude’s list from the first prompt');
  const first = (await screen()).replace(/[\s│]+/g, ' '); // a line may be wrapped

  for (const line of ['Claude says: To see which withdrawals stay pending.', ...SQL.split('\n')]) {
    assert.ok(first.includes(line), `${line} in\n${first}`);
  }

  await ctx.waitFor(`window.peix.session('${id}').status === 'needs-input'`, { what: 'the chat asking' });
  await ctx.settle();
  await ctx.shot('1-asks');
  assert.deepEqual(await ran(), []);
  await answer(1);
  await has('Give Claude these 5 rows?');
  await ctx.settle();
  await ctx.shot('2-looks');
  assert.match(await screen(), /8c1e04a2-5/);
  assert.ok(!api.heard.some(said => said.includes('8c1e04a2')), 'Claude has none of them');
  await answer(1);
  await heard('8c1e04a2-55d0\tpending\t4', 'the rows, as Claude reads them');
  await ready();
  await ctx.settle();
  await ctx.shot('3-given');

  // kept
  const before = api.heard.length;
  const since = () => api.heard.slice(before).join('\n');

  await ctx.type('read sandbox');
  await has('Read backend · sandbox?');
  await answer(1);
  await has('Give Claude these 5 rows?');
  await answer(2);
  await waitFor(() => /kept it to themself/.test(since()), { what: 'that you kept them' });
  assert.doesNotMatch(since(), /8c1e04a2/);
  await ready();
  assert.equal((await ran()).length, 2);

  // a no
  await ctx.type('read prod');

  await waitFor(async () => /3\. No\b/.test((await screen()).split('Read backend · production').at(-1)), {
    what: 'it asks',
  });

  await answer(3);
  await waitFor(() => /The user said no, so nothing ran/.test(since()), { what: 'the no' });
  await ready();
  await ctx.settle();
  await ctx.shot('4-kept-no');

  // what asks nothing
  await ctx.type('read dev');
  await waitFor(async () => (await ran()).length === 3, { what: 'development read at once' });
  await ready();

  // a sub-agent's: the question says whose, the rows over it. Out of auto mode, whose check of the agent itself needs a
  // real API
  while (/auto mode on/.test(await screen())) {
    await keys('\\x1b[Z');
    await ctx.sleep(600);
  }

  await ctx.type('agent prod');
  await has('An agent of this chat says');
  await ctx.settle();
  await ctx.shot('5-agent-asks');
  await answer(1);
  await has('Give Claude these 5 rows?');
  await ctx.settle();
  await ctx.shot('6-agent-looks');
  await answer(1);
  await ready();
  assert.equal((await ran()).length, 4);

  // the longest there may be: its answers on the screen
  await ctx.type('long prod');
  await has('"column0"');
  await has('3. No', 'its answers');
  assert.match(await screen(), /Read backend · production\?[^]*"column0"[^]*"column21"[^]*3\. No/, 'whole');
  await ctx.settle();
  await ctx.shot('7-long');
  await answer(3);
  await ready();

  // a turn the board began
  const from = api.heard.length;

  await ctx.type(lookText('read prod', 'widgets#12: ana pushed').replace(/\n+/g, ' '));
  await ctx.sleep(500); // its ⏎ came with a long text: a line of a paste
  await ctx.type('');

  await waitFor(() => /Nobody is here to answer/.test(api.heard.slice(from).join('\n')), {
    what: 'the no, as Claude reads it',
  });

  assert.equal((await ran()).length, 4);
  return { ran: await ran() };
}
