// A launcher whose Taskfile keeps the board's flags to itself (2026-12-28, server/terminals/launchers.mjs), with a plugin
// that says which clusters kubectl may change unasked: its chat says under the drawer that the board's gate is not in it,
// and OK puts the row away; a chat the board started says nothing.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';

const box = realpathSync(tmpDir('peix-launchg-'));
const config = join(box, 'config.json');
const plugin = join(box, 'acme-clusters');

mkdirSync(plugin, { mode: 0o755 });
writeFileSync(join(plugin, 'plugin.json'), '{"name":"acme-clusters","api":13,"server":"server.mjs"}');

writeFileSync(
  join(plugin, 'server.mjs'),
  `export const start = ctx => ctx.gate({ kubectl: { free: ['development-*'] } });`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [plugin] }));

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: { REGISTRY_POLL_MS: '300', CONFIG_FILE: config },
};

export default async function (ctx) {
  const { assert } = ctx;
  const cwd = tmpDir('peix-launcher-');
  const row = `document.querySelector('#waitline')`;
  const said = `(${row}.hidden ? '' : ${row}.innerText.replace(/\\s+/g, ' ').trim())`;

  writeFileSync(
    join(ctx.fixture.dir, '.claude.json'),
    JSON.stringify({ projects: { [realpathSync(dirname(cwd))]: { hasTrustDialogAccepted: true } } }),
  );

  writeFileSync(
    join(cwd, 'Taskfile.yml'),
    'version: "3"\ntasks:\n  production-workload:\n    desc: Launch Claude Code\n    cmds:\n      - claude\n',
  );

  const { status, body } = await ctx.server.post('api/terminals', { cwd, task: 'production-workload' });

  assert.equal(status, 201, JSON.stringify(body));

  const id = await waitFor(
    async () => (await ctx.server.terminals()).find(term => term.id === body.terminal.id)?.sessionId,
    { what: 'its chat' },
  );

  await ctx.waitFor(`window.peix.session('${id}')`, { what: 'its card' });
  await ctx.openChat(id);
  await ctx.waitFor(`${said}.startsWith('The board’s gate is not in this chat')`, { what: 'the row' });
  await ctx.settle();
  await ctx.shot('1-said');

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 820,
    height: 700,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.settle();
  await ctx.shot('2-narrow');
  assert.ok((await ctx.evaluate(`${row}.offsetHeight`)) < 44, 'one line, its end cut');
  await ctx.send('Emulation.clearDeviceMetricsOverride');
  await ctx.evaluate(`${row}.querySelector('[data-foot="bare"]').click()`);
  assert.equal(await ctx.evaluate(said), '', 'told once');

  const [, chat] = ctx.fixture.chats;

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  assert.equal(await ctx.evaluate(said), '', 'a claude the board starts has it');
  return { row: 'said, and put away' };
}
