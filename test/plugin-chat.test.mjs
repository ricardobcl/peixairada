// The chat a plugin is given, by the page's hooks and handle and by a server part's `ctx.chat`, is the board's own
// summary, seventy fields of it (2026-12-31): those a plugin may count on are named in lib/plugin-api.d.ts (PageChat) and
// docs/PLUGINS.md (*A chat*), the same in both, and every one of them is on a real chat, of the kind said — so a field
// renamed inside the board fails here, not in somebody's plugin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startFakeJira } from '../scripts/fakes/fakejira.mjs';
import { makeFixture, prLinkLine } from '../scripts/fixture.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const isText = value => typeof value === 'string' && value !== '';
const isTime = value => isText(value) && !Number.isNaN(Date.parse(value));
const isFlag = value => typeof value === 'boolean';

const FIELDS = {
  id: isText,
  title: isText,
  cwd: isText,
  project: isText,
  gitBranch: isText,
  model: isText,
  status: isText,
  alive: isFlag,
  startedAt: value => value === null, // a chat begun before the board looked
  lastActivity: isTime,
  lastUserAt: isTime,
  lastReplyAt: isTime,
  lastPrompt: isText,
  lastReply: isText,
  prs: value => value?.length === 1 && isText(value[0].url),
  tickets: value => value?.length === 1 && isText(value[0].key) && isText(value[0].url),
  done: isFlag,
  forGood: isFlag,
  removed: isFlag,
  muted: isFlag,
  snooze: value => isTime(value?.until),
  x: value => value?.['acme-chat']?.words === 2,
};

test('the chat a plugin is given: the fields named are the same in the types and the page', () => {
  const type = /^export type PageChat = [^{]*\{\n([\s\S]*?)^\};/m.exec(read('lib/plugin-api.d.ts'))[1];
  const said = /^### A chat\n([\s\S]*?)^### /m.exec(read('docs/PLUGINS.md'))[1];
  const list = said.slice(said.indexOf('alone:'), said.indexOf('The rest'));

  assert.deepEqual(
    [...type.matchAll(/^ {2}(\w+)\??:/gm)].map(([, name]) => name),
    Object.keys(FIELDS),
  );

  assert.deepEqual(
    [...list.replace(/\([^)]*\)/g, '').matchAll(/`(\w+)`/g)].map(([, name]) => name),
    Object.keys(FIELDS),
  );
});

test('the chat a plugin is given has every field named', { timeout: 40_000 }, async () => {
  const jira = await startFakeJira({
    projects: ['ACME'],
    issues: { 'ACME-12': { summary: 'Fees', status: 'To Do', cat: 'new' } },
  });

  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const folder = join(plugs, 'acme-chat');

  mkdirSync(folder, { recursive: true, mode: 0o755 });
  writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-chat', api: 9, server: 'server.mjs' }));

  writeFileSync(
    join(folder, 'server.mjs'),
    `export function start(ctx) {
  ctx.onText(bag => { bag.words = (bag.words || 0) + 1; });
  ctx.summarize(bag => (bag.words ? { words: bag.words } : null));
  ctx.route(async ({ query }) => ({ body: await ctx.chat(query.chat) }));
}
`,
  );

  const at = new Date(Date.now() - 3600_000);

  const {
    dir: claudeDir,
    chats: [chat],
  } = makeFixture(tmpDir('peix-plugfix-'), [
    {
      cwd: realpathSync(tmpDir('peix-plugcwd-')),
      prompt: 'Pick up ACME-12',
      reply: 'On it.',
      at,
      lines: id => [prLinkLine({ id, url: 'https://github.com/acme/api/pull/12', at })],
    },
  ]);

  const dir = realpathSync(tmpDir('peix-'));

  writeFileSync(
    join(dir, 'config.json'),
    JSON.stringify({ plugins: [plugs], jira: { site: jira.url, email: jira.email } }),
  );

  const srv = await startTestServer({ dir, claudeDir, env: { JIRA_API_TOKEN: jira.token } });

  try {
    await srv.post(`api/sessions/${chat.id}/snooze`, { until: new Date(Date.now() + 3600_000).toISOString() });

    const page = async () => (await srv.api('api/sessions')).body.sessions.find(({ id }) => id === chat.id);
    const own = async () => (await srv.api(`api/x/acme-chat/chat?chat=${chat.id}`)).body;

    await waitFor(async () => (await page())?.tickets.length && (await page()).x, { what: 'its ticket and its x' });

    for (const given of [await page(), await own()]) {
      const wrong = Object.keys(FIELDS).filter(name => !(name in given) || !FIELDS[name](given[name]));

      assert.deepEqual(wrong, [], JSON.stringify(given));
    }
  } finally {
    await srv.stop();
    await jira.close();
  }
});
