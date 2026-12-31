// What a plugin's server part is handed beyond its words and routes (API 4, lib/pluginhost.mjs): a folder of its own in
// the board's state folder, made the first time it is read, this user's alone; the chats, briefly — nothing of a
// transcript but its title —, asked for and followed, a change told without a page open, one taken back before it went
// out never told (2026-12-26); its part of the setup, told as it changes (API 6, ctx.onConfig); which of a chat's PRs are
// its own work, and where they are out as a plugin says it (API 13, `own` and ctx.out).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  appendFileSync,
  chmodSync,
  globSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { makeFixture, prLinkLine, replyLines, toolLines } from '../scripts/fixture.mjs';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const SERVER = `import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
export function start(ctx) {
  const heard = [];
  ctx.onChats((chats, { changed, gone }) => heard.push({ chats, changed, gone }));
  ctx.route(async ({ path }) => {
    if (path === '/chats') return { body: { heard, listed: await ctx.chats() } };
    if (path === '/state') {
      const read = ctx.readState();
      ctx.writeState({ count: (read?.count || 0) + 1 });
      return { body: { read } };
    }
    if (path !== '/keep') return null;
    const file = join(ctx.dataDir, 'kept.txt');
    writeFileSync(file, 'acme');
    return { body: { file } };
  });
}
`;

function acmePlugin() {
  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const folder = join(plugs, 'acme-data');

  mkdirSync(folder, { recursive: true, mode: 0o755 });
  writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-data', api: 8, server: 'server.mjs' }));
  writeFileSync(join(folder, 'server.mjs'), SERVER);

  const dir = realpathSync(tmpDir('peix-'));

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  return dir;
}

test('plugins: a file of its own that does not read is kept, not written over', { timeout: 30_000 }, async () => {
  const srv = await startTestServer({ dir: acmePlugin() });
  const count = async () => (await srv.api('api/x/acme-data/state')).body.read;

  try {
    assert.equal(await count(), null);
    assert.deepEqual(await count(), { count: 1 });
    const [file] = globSync(join(srv.dir, '**', 'acme-data.json'));

    chmodSync(file, 0o000);
    assert.equal(await count(), null);
    chmodSync(file, 0o600);
    assert.deepEqual(await count(), { count: 2 }, 'left as it was');

    writeFileSync(file, '{"count": 3');
    assert.equal(await count(), null);
    const bad = globSync(`${file}.bad-*`);

    assert.deepEqual([bad.length, readFileSync(bad[0], 'utf8')], [1, '{"count": 3']);
    assert.deepEqual(await count(), { count: 1 });
  } finally {
    await srv.stop();
  }
});

test('plugins: a folder of its own for its server part, made on first use', { timeout: 30_000 }, async () => {
  const dir = acmePlugin();
  const srv = await startTestServer({ dir });

  try {
    const data = join(dir, 'plugin-data', 'acme-data');

    assert.throws(() => statSync(data), /ENOENT/, 'not made before it is wanted');
    const { status, body } = await srv.api('api/x/acme-data/keep');

    assert.equal(status, 200);
    assert.equal(body.file, join(data, 'kept.txt'), 'under the board’s state folder');
    assert.equal(readFileSync(body.file, 'utf8'), 'acme');
    assert.equal(statSync(data).mode & 0o777, 0o700, 'its own alone');
    assert.equal(statSync(join(dir, 'plugin-data')).mode & 0o777, 0o700, 'and the folder it is in');
  } finally {
    await srv.stop();
  }
});

test('plugins: the chats for its server part, briefly, asked for and followed', { timeout: 30_000 }, async () => {
  const dir = acmePlugin();
  const claudeDir = tmpDir('peix-plugfix-');
  const cwd = realpathSync(tmpDir('peix-plugcwd-'));

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [{ cwd, prompt: 'deploy acme-api', reply: 'ACME-REPLY-WORDS', branch: 'main' }]);

  const srv = await startTestServer({ dir, claudeDir });

  try {
    const seen = async () => (await srv.api('api/x/acme-data/chats')).body;

    const first = await waitFor(async () => (await seen()).heard.find(told => told.changed.includes(chat.id)), {
      what: 'the chats, followed',
    });

    assert.deepEqual(first.changed, [chat.id]);
    const [brief] = first.chats;

    assert.deepEqual(Object.keys(brief).sort(), [
      'alive',
      'asking',
      'branch',
      'cwd',
      'done',
      'id',
      'lastActivity',
      'muted',
      'own',
      'project',
      'prs',
      'snoozed',
      'status',
      'tickets',
      'title',
      'x',
    ]);

    assert.equal(brief.cwd, cwd);
    assert.equal(brief.branch, 'main');
    assert.ok(!JSON.stringify(first).includes('ACME-REPLY-WORDS'), 'nothing of the transcript but its title');
    assert.deepEqual((await seen()).listed, first.chats, 'asked for, the same');

    // a chat changed: told, with none of the board's pages open
    appendFileSync(
      chat.file,
      `${JSON.stringify({ type: 'custom-title', customTitle: 'Acme deploys', sessionId: chat.id })}\n`,
    );

    const later = await waitFor(
      async () => (await seen()).heard.find(told => told.chats[0]?.title === 'Acme deploys'),
      { what: 'the new title, followed' },
    );

    assert.deepEqual(later.changed, [chat.id]);
    assert.deepEqual(later.gone, []);

    // done and back within the half second its changes are gathered for: it holds what the board does
    await srv.post(`api/sessions/${chat.id}/done`, { done: true });
    await sleep(150);
    await srv.post(`api/sessions/${chat.id}/done`, { done: false });
    await sleep(1200);
    assert.equal((await seen()).heard.at(-1).chats[0].done, false);
  } finally {
    await srv.stop();
  }
});

test('plugins: a start that asks for the chats does not hold the boot', { timeout: 30_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const folder = join(plugs, 'acme-early');

  mkdirSync(folder, { recursive: true, mode: 0o755 });
  writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-early', api: 8, server: 'server.mjs' }));

  writeFileSync(
    join(folder, 'server.mjs'),
    `export async function start(ctx) {
  const first = await ctx.chats();
  const heard = [];
  ctx.onChats(chats => heard.push(chats.map(chat => chat.id)));
  ctx.route(() => ({ body: { first: first.length, heard } }));
}
`,
  );

  const dir = realpathSync(tmpDir('peix-'));
  const claudeDir = tmpDir('peix-plugfix-');

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [{ cwd: realpathSync(tmpDir('peix-plugcwd-')), prompt: 'hi', reply: 'Hi.' }]);

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  const started = Date.now();
  const srv = await startTestServer({ dir, claudeDir, env: { PLUGIN_START_MS: '4000' } });

  try {
    const { status, body } = await srv.api('api/x/acme-early/state');

    assert.equal(status, 200, 'started: its start answered');
    assert.ok(Date.now() - started < 4000, 'the boot not held for the start’s whole allowance');
    assert.ok(body.first <= 1, 'what was read so far');

    await waitFor(async () => (await srv.api('api/x/acme-early/state')).body.heard.some(ids => ids.includes(chat.id)), {
      what: 'the rest, followed',
    });
  } finally {
    await srv.stop();
  }
});

test('plugins: ctx.tell sets a chat’s x.<name> at any time (API 5)', { timeout: 30_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const folder = join(plugs, 'acme-envs');

  mkdirSync(folder, { recursive: true, mode: 0o755 });
  writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-envs', api: 8, server: 'server.mjs' }));

  writeFileSync(
    join(folder, 'server.mjs'),
    `export function start(ctx) {
  ctx.route(({ body }) => {
    try {
      ctx.tell(body.chat, body.value);
      return { body: { told: true } };
    } catch (error) {
      return { status: 400, body: { error: error.message } };
    }
  });
}
`,
  );

  const dir = realpathSync(tmpDir('peix-'));
  const claudeDir = tmpDir('peix-plugfix-');

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [{ cwd: realpathSync(tmpDir('peix-plugcwd-')), prompt: 'hi', reply: 'Hi.' }]);

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  const srv = await startTestServer({ dir, claudeDir });

  try {
    const xOf = async () =>
      (await srv.api('api/sessions')).body.sessions.find(entry => entry.id === chat.id)?.x ?? null;

    const tell = (chatId, value) => srv.post('api/x/acme-envs/tell', { chat: chatId, value });

    await waitFor(async () => (await srv.api('api/sessions')).body.sessions?.length || null, { what: 'the chat' });
    assert.equal((await tell(chat.id, { envs: ['acme-dev'] })).status, 200);
    await waitFor(async () => (await xOf())?.['acme-envs']?.envs?.[0] === 'acme-dev', { what: 'its x, told' });
    assert.equal((await tell('no-such-chat', { envs: [] })).status, 200, 'a chat not on the board: nothing, no throw');
    assert.match((await tell(chat.id, 'x'.repeat(9000))).body.error, /characters long/);
    await tell(chat.id, null);
    await waitFor(async () => !(await xOf())?.['acme-envs'], { what: 'null: nothing' });
  } finally {
    await srv.stop();
  }
});

test(
  'plugins: which PRs are a chat’s own work, and ctx.out says where they are out (API 13)',
  { timeout: 30_000 },
  async () => {
    const plugs = realpathSync(tmpDir('peix-plugs-'));
    const folder = join(plugs, 'acme-out');

    mkdirSync(folder, { recursive: true, mode: 0o755 });
    writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-out', api: 13, server: 'server.mjs' }));

    writeFileSync(
      join(folder, 'server.mjs'),
      `export function start(ctx) {
  ctx.route(async ({ path, body }) => {
    if (path === '/chats') return { body: await ctx.chats() };
    try {
      ctx.out(body.chat, body.said);
      return { body: { told: true } };
    } catch (error) {
      return { status: 400, body: { error: error.message } };
    }
  });
}
`,
    );

    const dir = realpathSync(tmpDir('peix-'));
    const claudeDir = tmpDir('peix-plugfix-');
    const cwd = realpathSync(tmpDir('peix-plugcwd-'));
    const pull = (repo, number) => `https://github.com/acme/${repo}/pull/${number}`;
    const [merged, draft, theirs, listed] = [pull('api', 12), pull('web', 7), pull('api', 13), pull('api', 14)];
    const at = new Date(Date.now() - 3600_000);

    const {
      chats: [chat],
    } = makeFixture(claudeDir, [
      {
        cwd,
        prompt: `the fee, then review ${theirs}`,
        reply: `On it. ${listed} is alike.`,
        at,
        lines: id => [
          prLinkLine({ id, url: merged, at }),
          prLinkLine({ id, url: draft, at }),
          ...toolLines({
            id,
            cwd,
            name: 'Bash',
            input: { command: `gh pr review ${theirs} --approve` },
            result: 'Approved',
            at,
          }),
          ...replyLines({ id, cwd, text: 'Approved it.', at }),
        ],
      },
    ]);

    const prs = join(dir, 'prs.json');
    const mergedAt = '2026-12-20T10:00:00Z';

    writeFileSync(
      prs,
      JSON.stringify({
        'acme/api#12': {
          state: 'MERGED',
          title: 'The fee',
          author: { login: 'me' },
          marks: {
            nodes: [
              { __typename: 'MergedEvent', createdAt: mergedAt, url: `${merged}#event-1`, actor: { login: 'me' } },
            ],
          },
        },
        'acme/web#7': { state: 'OPEN', title: 'The fee, drawn', isDraft: true, author: { login: 'me' } },
        'acme/api#13': { state: 'OPEN', title: 'Another', author: { login: 'ana' }, createdAt: '2026-12-19T10:00:00Z' },
        'acme/api#14': { state: 'OPEN', title: 'Alike', author: { login: 'me' } },
      }),
    );

    writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));

    const srv = await startTestServer({
      dir,
      claudeDir,
      env: { FAKEGH_PRS: prs },
    });

    try {
      const own = await waitFor(
        async () => {
          const brief = (await srv.api('api/x/acme-out/chats')).body.find(entry => entry.id === chat.id);

          return brief?.prs.length === 4 && brief.own.length === 2 && brief.own.every(pr => pr.state) && brief.own;
        },
        { what: 'its own two, as GitHub knows them' },
      );

      assert.deepEqual(
        own.toSorted((one, two) => one.url.localeCompare(two.url)),
        [
          { url: merged, repo: 'acme/api', state: 'merged', mergedAt },
          { url: draft, repo: 'acme/web', state: 'open', mergedAt: null },
        ],
      );

      const outOf = async () =>
        (await srv.api('api/sessions')).body.sessions.find(entry => entry.id === chat.id)?.prOut ?? null;

      const say = said => srv.post('api/x/acme-out/out', { chat: chat.id, said });

      assert.equal(await outOf(), null);
      assert.equal((await say([{ url: merged, words: 'merged · not on staging' }])).status, 200);

      await waitFor(async () => (await outOf())?.[merged] === 'merged · not on staging', {
        what: 'said after its name',
      });

      assert.match((await say([{ url: merged, words: 'x'.repeat(41) }])).body.error, /40 characters/);
      assert.match((await say('on staging')).body.error, /a list/);
      await say(null);
      await waitFor(async () => !(await outOf()), { what: 'null: nothing' });
    } finally {
      await srv.stop();
    }
  },
);

test(
  'plugins: the setup told to its server part as it changes, ctx.onConfig (API 6)',
  { timeout: 30_000 },
  async () => {
    const plugs = realpathSync(tmpDir('peix-plugs-'));
    const folder = join(plugs, 'acme-conf');

    mkdirSync(folder, { recursive: true, mode: 0o755 });
    writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-conf', api: 8, server: 'server.mjs' }));

    // what it heard said in the log by itself, never in answer to a message of the board's: a message would carry the
    // setup with it, as before
    writeFileSync(
      join(folder, 'server.mjs'),
      `export function start(ctx) {
  ctx.onConfig(config => ctx.log('heard ' + JSON.stringify(config) + ' now ' + JSON.stringify(ctx.config())));
  ctx.every(1000, () => ctx.log('roots ' + ctx.roots().map(root => root.dir).join(',')));
  ctx.route(() => ({ body: ctx.config() }));
}
`,
    );

    const dir = realpathSync(tmpDir('peix-'));
    const root = realpathSync(tmpDir('peix-root-'));
    const file = join(dir, 'config.json');
    const write = setup => writeFileSync(file, JSON.stringify({ plugins: [plugs], ...setup }));

    write({ x: { 'acme-conf': { env: 'acme-dev' } } });
    const srv = await startTestServer({ dir, env: { PLUGIN_BEAT_MS: '60000' } }); // no ping to carry the setup meanwhile
    const heard = () => srv.logText().match(/acme-conf: heard .*/g) || [];

    try {
      assert.deepEqual((await srv.api('api/x/acme-conf/')).body, { env: 'acme-dev' }, 'its part, at its start');

      write({ x: { 'acme-conf': { env: 'acme-staging' } } }); // the file edited by hand
      await waitFor(() => heard().length === 1, { what: 'the change heard, with no message of the board’s' });
      assert.equal(heard()[0], 'acme-conf: heard {"env":"acme-staging"} now {"env":"acme-staging"}');

      // another plugin's part, and the roots: its ctx.roots() current, its onConfig not called
      write({ x: { 'acme-conf': { env: 'acme-staging' }, 'acme-other': { on: true } }, roots: [{ dir: root }] });
      await waitFor(() => srv.logText().includes(`acme-conf: roots ${root}`), { what: 'the roots, told at once' });

      // Settings saving it: told as well
      const put = await srv.api('api/config', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ x: { 'acme-conf': { env: 'acme-prod' } } }),
      });

      assert.equal(put.status, 200, JSON.stringify(put.body));
      await waitFor(() => heard().length === 2, { what: 'the board’s own save heard' });
      assert.deepEqual(heard(), [heard()[0], 'acme-conf: heard {"env":"acme-prod"} now {"env":"acme-prod"}'], 'twice');
    } finally {
      await srv.stop();
    }
  },
);
