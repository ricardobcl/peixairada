// Slack in the chat itself (2026-12-27): the plugin the board gives a drawer's claude — when, and from where —, its
// chat's news, a press on a link and Open in Slack, over the board's routes (server/slack/inchat.mjs); and the plugin
// (lib/claude-mod), with a stand-in for what Claude Code hands it. On the real one: scripts/scenarios/slack-inchat-real.mjs.
import './env.mjs';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { askBoard } from '../lib/claude-mod/hooks/board.mjs';
import { isLong, whenWords } from '../lib/claude-mod/hooks/draw.mjs';
import { ON_MAC, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { threadSaid, tsOf } from '../scripts/fakes/slackwords.mjs';
import { makeFixture, toolLines } from '../scripts/fixture.mjs';

const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };
const at = minutes => new Date(Date.UTC(2026, 11, 23, 10, minutes));
const url = `https://acme.slack.com/archives/${place.id}/p${tsOf(at(0)).replace('.', '')}`;
const DRAFT = 'mcp__claude_ai_Slack__slack_send_message_draft';
const READ = 'mcp__claude_ai_Slack__slack_read_thread';

const took = JSON.stringify({
  channel_link: `https://acme.slack.com/archives/${place.id}`,
  channel_info: { channel_id: place.id, name: place.name, is_dm: false },
});

/** A board with one chat about a Slack thread, its claude the fake one of `version`. */
async function board({ version = '2.1.358', slack = {}, env = {}, dir: stateDir = null } = {}) {
  const dir = tmpDir('peix-inchat-');

  const {
    chats: [chat],
  } = makeFixture(dir, [{ cwd: process.cwd(), title: 'Refunds', prompt: `check ${url}`, reply: 'On it.' }]);

  const srv = await startTestServer({
    claudeDir: dir,
    dir: stateDir,
    fake: true,
    env: { FAKE_VERSION: `${version} (Claude Code)`, ...env },
  });

  await srv.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slack }),
  });

  return { srv, chat };
}

/** Its drawer, and what its claude was started with. */
async function drawer(srv, chat) {
  const answer = await srv.post(`api/sessions/${chat.id}/terminal`, { cols: 100, rows: 30 });

  assert.ok([200, 201].includes(answer.status), JSON.stringify(answer.body));
  return waitFor(() => srv.holders().find(holder => holder.sessionId === chat.id) || null, { what: 'its drawer' });
}

const terminalOf = async (srv, chat) =>
  (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id)?.terminal;

test('only a claude new enough for it is given the plugin, with Slack off too', { timeout: 30_000 }, async () => {
  for (const { given, setup } of [
    { given: false, setup: { version: '2.1.357' } },
    { given: true, setup: { slack: null } },
    { given: true, setup: { version: '2.2.0' } },
  ]) {
    const { srv, chat } = await board(setup);

    try {
      const { args } = await drawer(srv, chat);

      assert.deepEqual(args.slice(0, 2), ['--resume', chat.id]);
      assert.equal(args.includes('--plugin-dir'), given, JSON.stringify(setup));
      if (!given) assert.equal((await terminalOf(srv, chat)).inChat, false);
    } finally {
      await srv.stop();
    }
  }
});

test('the plugin runs from a copy beside the state file, its board’s address and key file by it', async () => {
  const { srv, chat } = await board();

  try {
    const { args } = await drawer(srv, chat);
    const dir = args[args.indexOf('--plugin-dir') + 1];
    const told = JSON.parse(readFileSync(join(dirname(dir), 'board.json'), 'utf8'));

    assert.equal(dirname(dirname(dir)), srv.dir);
    assert.equal(statSync(dirname(dir)).mode & 0o777, 0o700);

    for (const file of ['.claude-plugin/plugin.json', 'hooks/hooks.json', 'hooks/register.mjs', 'hooks/read.mjs']) {
      assert.equal(
        readFileSync(join(dir, file), 'utf8'),
        // the key it names is this keyboard's
        readFileSync(new URL(`../lib/claude-mod/${file}`, import.meta.url), 'utf8').replaceAll(
          '⌥-click',
          ON_MAC.skip ? 'Alt-click' : '⌥-click',
        ),
        file,
      );
    }

    assert.equal(told.url, srv.url);
    assert.ok(existsSync(told.keyFile));

    assert.equal(
      JSON.stringify(told).includes(readFileSync(told.keyFile, 'utf8').trim()),
      false,
      'where the key is, not the key',
    );

    // the server started again brings the copy to its own code: a chat that runs follows it
    writeFileSync(join(dir, 'hooks', 'draw.mjs'), '// an older one');
    writeFileSync(join(dir, 'hooks', 'gone.mjs'), '// one no longer there');
    await srv.restart();
    await waitFor(() => !existsSync(join(dir, 'hooks', 'gone.mjs')), { what: 'the copy brought up' });
    assert.match(readFileSync(join(dir, 'hooks', 'draw.mjs'), 'utf8'), /export function threadCard/);
  } finally {
    await srv.stop();
  }
});

test('the chat’s news: held till there is some, a press on a link with it, and one asker a chat', async () => {
  const { srv, chat } = await board();

  try {
    const { id } = await drawer(srv, chat);
    const ask = seen => srv.api(`api/slack/chat?term=${id}&seen=${seen}`);

    assert.equal((await srv.api('api/slack/chat?term=t0-none')).status, 404);
    assert.equal((await fetch(`${srv.url}api/slack/chat?term=${id}`)).status, 401, 'no key, no news');

    const { body: first } = await ask('');

    assert.deepEqual([first.on, first.ws, first.dark, first.drafts, first.ask], [true, 'acme', null, [], null]);
    assert.equal((await terminalOf(srv, chat)).inChat, true);

    // a draft of its claude's
    const next = ask(first.seen);

    appendFileSync(
      chat.file,
      `${toolLines({
        id: chat.id,
        cwd: process.cwd(),
        name: DRAFT,
        input: { channel_id: place.id, message: 'fixed' },
        result: took,
      })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

    const { body: second } = await next;

    assert.notEqual(second.seen, first.seen);

    assert.deepEqual(
      second.drafts.map(({ kind, name, sent }) => [kind, name, !!sent]),
      [['channel', 'payments', false]],
    );

    assert.equal(JSON.stringify(second).includes('fixed'), false, 'the words are the chat’s own already');

    // a press on a link: the chat says whether it shows the thread
    for (const shown of [true, false]) {
      const waits = ask(second.seen);
      const press = srv.post('api/slack/show', { chat: chat.id, url });
      const { body } = await waits;

      assert.deepEqual(
        [body.ask.key, body.ask.channel, body.ask.thread],
        [`${place.id}:${tsOf(at(0))}`, place.id, tsOf(at(0))],
      );

      assert.equal((await srv.post('api/slack/shown', { ask: body.ask.id, shown })).body.heard, true);
      assert.equal((await press).body.shown, shown);
    }

    // nobody says: it is not shown, and the page opens it
    assert.equal((await srv.post('api/slack/show', { chat: chat.id, url })).body.shown, false);
    assert.equal((await srv.post('api/slack/show', { chat: chat.id, url: 'https://acme.example/' })).body.shown, false);

    // the plugin loaded anew: the ask of before is told to stop
    const old = ask(second.seen);

    await waitFor(async () => (await terminalOf(srv, chat)).inChat, { what: 'its ask' });
    const fresh = ask(second.seen);

    assert.equal((await old).status, 410);

    // Slack switched off is news too
    await srv.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slack: null }),
    });

    assert.deepEqual([(await fresh).body.on, (await fresh).body.drafts], [false, []]);
  } finally {
    await srv.stop();
  }
});

test('where the PRs its threads name stand is in the news, and the look of the page the drawer is in', async () => {
  const prs = join(tmpDir('peix-inchat-prs-'), 'prs.json');
  const pr = number => `https://github.com/acme/widgets/pull/${number}`;
  const head = state => ({ commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } });

  writeFileSync(
    prs,
    JSON.stringify({
      'acme/widgets#1': { state: 'OPEN', title: 'a', reviewDecision: 'APPROVED', ...head('SUCCESS') },
      'acme/widgets#2': { state: 'OPEN', title: 'b', reviewDecision: 'APPROVED', ...head('FAILURE') },
      'acme/widgets#3': { state: 'MERGED', title: 'c' },
      'acme/widgets#4': { state: 'OPEN', title: 'd', reviewDecision: 'REVIEW_REQUIRED' },
    }),
  );

  // a plugin that says where the chat's PRs are out (ctx.out)
  const stateDir = tmpDir('peix-inchat-state-');
  const plugin = join(stateDir, 'acme-out');

  mkdirSync(plugin, { mode: 0o755 });
  writeFileSync(join(plugin, 'plugin.json'), JSON.stringify({ name: 'acme-out', api: 13, server: 'server.mjs' }));

  writeFileSync(
    join(plugin, 'server.mjs'),
    'export const start = ctx => ctx.route(({ body }) => (ctx.out(body.chat, body.said), { body: {} }));',
  );

  writeFileSync(join(stateDir, 'config.json'), JSON.stringify({ plugins: [plugin] }));
  const { srv, chat } = await board({ env: { FAKEGH_PRS: prs }, dir: stateDir });

  try {
    const { id } = await drawer(srv, chat);
    const news = async (seen = '') => (await srv.api(`api/slack/chat?term=${id}&seen=${seen}`)).body;

    assert.equal((await news()).things, null, 'told of none');
    const things = [pr(1), pr(2), pr(3), pr(4), pr(5), `${pr(6)}/files`, 'https://acme.example/', 'PAY-12', 7];

    assert.equal((await srv.post('api/slack/things', { term: id, things })).status, 200);
    assert.equal((await srv.post('api/slack/things', { term: 't0-none', things })).status, 404);

    assert.deepEqual(
      await waitFor(async () => {
        const said = (await news()).things;

        return Object.keys(said).length === 4 && said;
      }),
      {
        [pr(1)]: { words: '✓ approved', tone: 'ok' },
        [pr(2)]: { words: 'checks failing', tone: 'bad' },
        [pr(3)]: { words: 'merged', tone: 'ok' },
        [pr(4)]: { words: 'in review', tone: 'dim' },
      },
    );

    // where it is out, once a plugin says it, is news by itself
    const { seen } = await news('');
    const next = news(seen);

    await srv.post('api/x/acme-out/out', { chat: chat.id, said: [{ url: pr(3), words: 'merged · not on sandbox' }] });
    assert.deepEqual((await next).things[pr(3)], { words: 'merged', tone: 'ok', more: 'not on sandbox' });

    const page = new WebSocket(srv.ws(`api/terminals/${id}/ws`));

    await new Promise(resolve => page.addEventListener('open', resolve));
    page.send(JSON.stringify({ t: 'look', dark: false }));
    await waitFor(async () => (await news()).dark === false, { what: 'the light look' });
    page.close();
  } finally {
    await srv.stop();
  }
});

test('the page draws the cards: it is told what they hold, the plugin the rows they need, with the switch on alone', async () => {
  const { srv, chat } = await board({ slack: { cards: true } });

  try {
    const { id } = await drawer(srv, chat);
    const news = async () => (await srv.api(`api/slack/chat?term=${id}&seen=`)).body.cards;
    const cards = [{ nr: 1, kind: 'thread', id: 'one' }];

    assert.equal(await news(), null, 'no page draws them yet');
    assert.equal((await srv.post('api/slack/cards', { term: id, cards })).status, 200);
    assert.equal((await srv.post('api/slack/cards', { term: 't0-none', cards })).status, 404);
    await srv.post('api/slack/cards', { term: id, cards: [{ nr: 0, kind: 'thread' }, { nr: 2, kind: 'x' }, null] });

    const heard = [];
    const page = new WebSocket(srv.ws(`api/terminals/${id}/ws`));

    page.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string') return;
      const message = JSON.parse(data);

      if (message.t === 'cards') heard.push(...message.cards);
    });

    await new Promise(resolve => page.addEventListener('open', resolve));
    page.send(JSON.stringify({ t: 'look', dark: true, cards: true }));
    await waitFor(() => heard.length, { what: 'the cards there were' });
    assert.deepEqual(heard, cards, 'and none that is no card');

    page.send(JSON.stringify({ t: 'rows', rows: { 1: 12, 9: 4 } }));
    await waitFor(async () => (await news())?.rows[1] === 12, { what: 'the rows it needs' });
    assert.deepEqual((await news()).rows, { 1: 12 }, 'of a card there is');
    page.send(JSON.stringify({ t: 'rows', rows: { 1: 400 } }));
    await waitFor(async () => !(await news()).rows[1], { what: 'one too high for its marks left to the plugin' });

    await srv.post('api/slack/cards', { term: id, cards: [{ ...cards[0], id: 'two' }] });
    await waitFor(() => heard.length === 2, { what: 'one that changed' });

    page.close();
    await waitFor(async () => (await news()) === null, { what: 'the plugin’s own again, no page left' });
  } finally {
    await srv.stop();
  }
});

test('rows are kept under a block of a reply for the page that asks, and go with it', async () => {
  const { srv, chat } = await board();

  try {
    const { id } = await drawer(srv, chat);
    const news = async () => (await srv.api(`api/slack/chat?term=${id}&seen=`)).body.under;
    const keep = { uuid: randomUUID(), nr: 3, rows: 12, wide: 90, size: 400, cut: 210, ground: '#2c2a27' };

    const open = async () => {
      const page = new WebSocket(srv.ws(`api/terminals/${id}/ws`));

      await new Promise(resolve => page.addEventListener('open', resolve));
      return page;
    };

    assert.deepEqual(await news(), []);
    const page = await open();
    const other = await open();

    page.send(
      JSON.stringify({
        t: 'under',
        keeps: [
          { ...keep, nr: 4, cut: 390, text: 'never on' },
          keep,
          ...[{ uuid: 'x' }, { nr: 0 }, { rows: 0 }, { rows: 1e4 }, { cut: 401 }, { ground: 'red' }].map(bad => ({
            ...keep,
            ...bad,
          })),
          null,
        ],
      }),
    );

    await waitFor(async () => (await news()).length, { what: 'the rows it needs' });
    assert.deepEqual(await news(), [keep, { ...keep, nr: 4, cut: 390 }], 'in the order they stand, and no other');
    other.send(JSON.stringify({ t: 'under', keeps: [] }));
    other.close();
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal((await news()).length, 2, 'another page’s none is not this one’s');

    // the look turned: the rows on its ground, in the same news
    const { seen } = (await srv.api(`api/slack/chat?term=${id}&seen=`)).body;
    const next = srv.api(`api/slack/chat?term=${id}&seen=${seen}`);

    page.send(JSON.stringify({ t: 'look', dark: false, cards: false, keeps: [{ ...keep, ground: '#f1eee7' }] }));
    const turned = (await next).body;

    assert.deepEqual([turned.dark, turned.under], [false, [{ ...keep, ground: '#f1eee7' }]]);
    page.close();
    await waitFor(async () => !(await news()).length, { what: 'none, with the page gone' });
  } finally {
    await srv.stop();
  }
});

test('Open in Slack and Give to Claude, pressed in the chat, are the page’s to do, for a drawer’s chat alone', async () => {
  const { srv, chat } = await board();

  try {
    const { id } = await drawer(srv, chat);

    assert.equal((await srv.post('api/slack/beside', { term: id, url })).status, 200);
    assert.equal((await srv.post('api/slack/beside', { term: id, url: 'https://acme.example/x' })).status, 400);
    assert.equal((await srv.post('api/slack/beside', { term: 't0-none', url })).status, 400);

    // where a draft of the chat's stands is a conversation, with no message in it: that one alone
    const [alone, other] = ['C0GENERAL11', 'C0RANDOM111'].map(channel => `https://acme.slack.com/archives/${channel}`);
    const drafted = { name: DRAFT, input: { channel_id: 'C0GENERAL11', message: 'hello' }, result: took };

    appendFileSync(
      chat.file,
      `${toolLines({ id: chat.id, cwd: process.cwd(), ...drafted })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

    await waitFor(async () => (await srv.post('api/slack/beside', { term: id, url: alone })).status === 200, {
      what: 'the draft’s place',
    });

    assert.equal((await srv.post('api/slack/beside', { term: id, url: other })).status, 400);

    assert.equal((await srv.post('api/slack/give', { term: id, title: 'a message', text: 'and now?' })).status, 200);
    assert.equal((await srv.post('api/slack/give', { term: id, text: ' ' })).status, 400);
    assert.equal((await srv.post('api/slack/give', { term: 't0-none', text: 'and now?' })).status, 400);
  } finally {
    await srv.stop();
  }
});

// ---- the plugin, with a stand-in for Claude Code ----

const KEY = 'ab'.repeat(32);

/** What a plugin is handed, `answer(path)` the board's; and what it asked. */
function engine({
  answer = /** @type {(path: string) => any} */ (() => ({})),
  proves = KEY,
  messages = [],
  term = '',
} = {}) {
  const asked = [];
  const toasts = [];
  const clock = { now: 1_000_000 };

  const $ = {
    plugin: { root: '/state/claude-mod/peixairada' },
    fs: {
      read: async file =>
        file.endsWith('board.json') ? '{"url":"http://127.0.0.1:1/","keyFile":"/state/key"}' : `${KEY}\n`,
    },
    env: { get: async () => term },
    session: { id: async () => 'chat-1', messages: async () => messages },
    clock: { now: async () => clock.now, after: (ms, fn) => void (ms > 10 ? null : queueMicrotask(fn)) },
    tool: { list: async () => [{ name: READ }], call: async () => ({ deny: 'no such thread' }) },
    http: {
      fetch: async (where, how = /** @type {any} */ ({})) => {
        const { method = 'GET', headers = {}, body } = how;
        const path = where.replace('http://127.0.0.1:1/', '');

        if (path === 'api/alive') {
          const proof = createHmac('sha256', proves).update(`peix-alive:${headers['x-peix-nonce']}`).digest('hex');

          return { ok: true, status: 200, headers: { 'x-peix-proof': proof }, text: '{}' };
        }

        asked.push({ path, method, key: headers['x-peix-key'], body: body && JSON.parse(body) });
        const said = await answer(path);

        return { ok: !said.status, status: said.status || 200, headers: {}, text: JSON.stringify(said) };
      },
    },
    ui: {
      resolve: () => ({ Box: 'Box', Text: 'Text', Button: 'Button', Client: 'Client' }),
      invalidate: () => {},
      toast: text => toasts.push(text),
      copy: /** @type {(what: any) => Promise<{isCopied: boolean}>} */ (async () => ({ isCopied: true })),
    },
  };

  return { $, asked, toasts, clock };
}

globalThis.h = (kind, props, ...children) => ({ kind, props: props || {}, children: children.flat() });

const textOf = node =>
  node && typeof node === 'object'
    ? node.children.map(textOf).join('')
    : node === false || node == null
      ? ''
      : String(node);

const buttons = node =>
  node && typeof node === 'object'
    ? [...(node.kind === 'Button' ? [node] : []), ...node.children.flatMap(buttons)]
    : [];

let loads = 0;

/** The plugin loaded anew, as Claude Code loads it: its hooks by component. */
async function load() {
  const { register } = await import(`../lib/claude-mod/hooks/register.mjs?${++loads}`);
  const hooks = {};

  register((event, matcher, hook) => {
    const name = matcher?.component || event;
    const outer = hooks[name];
    const own = hook || matcher;

    // the first registered is the outermost, as Claude Code has it
    hooks[name] = outer ? ($, given, next) => outer($, given, inner => own($, inner, next)) : own;
  });

  return hooks;
}

const call = (id, tool, input, output) => ({ tool_use_id: id, tool, input, output: [{ type: 'text', text: output }] });

const threadCall = (id, messages) =>
  call(id, READ, { channel_id: place.id, message_ts: tsOf(messages[0].at) }, threadSaid(messages, { place }));

const draftCall = (id, message) => call(id, DRAFT, { channel_id: place.id, message }, took);

const said = count =>
  Array.from({ length: count }, (_, index) => ({ who: 'Ana Prado', at: at(index), text: `word ${index}` }));

const own = { kind: 'own', props: {}, children: ['Called claude_ai_Slack'] };

const draw = (hooks, $, calls, props = {}) =>
  hooks.ToolGroup($, { props: { calls, isCallsOnly: true, ...props } }, async () => own);

test('past the hooks’ own file what is handed `$` is a function declaration, or Claude Code loads none of the plugin', () => {
  const hooks = new URL('../lib/claude-mod/hooks/', import.meta.url);

  for (const name of readdirSync(hooks).filter(file => file.endsWith('.mjs') && file !== 'register.mjs')) {
    const code = readFileSync(new URL(name, hooks), 'utf8');

    assert.deepEqual(code.match(/^(?:export )?const \w+ = (?:async )?\(?\$[^\n]*/gm), null, name);
  }
});

test('the board gets the key once it proved it has it, and nobody else does', async () => {
  const wrong = engine({ proves: 'cd'.repeat(32) });

  await assert.rejects(askBoard(wrong.$, 'GET', 'api/slack/chat'), /the board does not answer/);
  assert.deepEqual(wrong.asked, []);

  const right = engine({ answer: () => ({ status: 409, error: 'Slack is off' }) });

  await assert.rejects(askBoard(right.$, 'POST', 'api/slack/send', { draft: 'd1' }), {
    message: 'Slack is off',
    status: 409,
  });

  assert.deepEqual(right.asked, [{ path: 'api/slack/send', method: 'POST', key: KEY, body: { draft: 'd1' } }]);
});

test('a thread is a card in the place of its call, folded when long; another call keeps its row', async () => {
  const hooks = await load();
  const { $ } = engine();
  const short = await draw(hooks, $, [threadCall('a', said(3))]);

  assert.match(textOf(short), /#payments3 messages.*word 0.*word 1.*word 2/);
  assert.equal(textOf(short).match(/Ana Prado/g).length, 1, 'one after the other they share a name');
  assert.doesNotMatch(textOf(short), /Called/);

  const calls = [threadCall('b', said(9))];
  const long = await draw(hooks, $, calls);

  assert.match(textOf(long), /word 0.* AP {3}6 more messages ▾.*word 7.*word 8/);
  assert.doesNotMatch(textOf(long), /word 3/);

  buttons(long)
    .find(button => /6 more messages/.test(textOf(button)))
    .props.onPress();

  assert.match(textOf(await draw(hooks, $, calls)), /word 3.*Fold ▴/);

  assert.match(textOf(await draw(hooks, $, calls, { isCallsOnly: false })), /^Called/, 'a group with more in it');
  assert.equal(await draw(hooks, $, calls, { isExpanded: true }), own, 'ctrl+o shows Claude Code’s own');
  assert.equal(await draw(hooks, $, [call('c', READ, {}, 'thread_not_found')]), own, 'an error’s words are no thread');
  assert.equal(await draw(hooks, $, [{ ...threadCall('d', said(2)), isRunning: true }]), own);
});

test('a message is copied in plain words, or given to its Claude by the board, by who wrote it and where', async () => {
  const hooks = await load();
  const { $, asked } = engine();
  const calls = [threadCall('a', [...said(1), { who: 'Rui Mota', at: at(5), text: '*now* `409`' }])];
  const copied = [];

  $.ui.copy = async ({ text }) => (copied.push(text), { isCopied: true });

  const press = async (label, at) =>
    buttons(await draw(hooks, $, calls))
      .filter(button => textOf(button).trim() === label)
      .at(at)
      .props.onPress();

  await press('Copy', 1);
  assert.deepEqual(copied, ['now `409`']);
  assert.match(textOf(await draw(hooks, $, calls)), / Copied /);

  // with no board there is nobody to give it to
  assert.doesNotMatch(textOf(await draw(hooks, $, calls)), /Give to Claude/);
  const other = await load();
  const board = engine({ term: 't1-a', answer: path => (path.startsWith('api/slack/chat') ? { status: 404 } : {}) });

  board.$.config = { list: async () => [] };
  await other['session.start'](board.$, { isInteractive: true }, async () => ({}));

  await waitFor(async () => /Give to Claude/.test(textOf(await draw(other, board.$, calls))));

  await buttons(await draw(other, board.$, calls))
    .filter(button => textOf(button).trim() === 'Give to Claude')
    .at(1)
    .props.onPress();

  const { path, body } = board.asked.findLast(ask => ask.path === 'api/slack/give');

  assert.equal(path, 'api/slack/give');
  assert.deepEqual([body.term, body.title], ['t1-a', 'a message in Slack']);
  assert.match(body.text, /^Rui Mota, #payments, .*\d\d:\d\d in Slack:\n> now `409`$/);
  assert.equal(asked.length, 0);
});

test('after a PR’s name its card says how it stands, and where it is out', async () => {
  const pull = 'https://github.com/acme/widgets/pull/412';
  const things = { [pull]: { words: 'merged', tone: 'ok', more: 'not on sandbox' } };
  let isTold = false;

  const { $ } = engine({
    term: 't1-lab',
    answer: path => {
      if (!path.startsWith('api/slack/chat')) return { ok: true };
      if (isTold) return new Promise(() => {});
      isTold = true;
      return { seen: 's1', on: true, ws: 'acme', dark: true, things, drafts: [], ask: null, cards: null };
    },
  });

  const hooks = await load();

  $.config = { list: async () => [] };
  await hooks['session.start']($, { isInteractive: true }, async () => ({}));
  const calls = [threadCall('one', [{ who: 'Ana Prado', at: at(1), text: `see <${pull}|widgets#412>` }])];

  await waitFor(async () => /see widgets#412 merged · not on sandbox/.test(textOf(await draw(hooks, $, calls))), {
    what: 'its words',
  });
});

test('a card the page draws has its rows kept, marked with its number and theirs', async () => {
  const cards = { gen: 'g1', rows: {} };
  const news = { seen: 's1', on: true, ws: 'acme', dark: true, things: null, drafts: [], ask: null, cards };
  let ask = 0;
  let held = null;
  const later = new Promise(resolve => (held = resolve));

  const { $, asked } = engine({
    term: 't1-lab',
    answer: path => {
      if (path.startsWith('api/slack/chat')) return !ask++ ? news : ask === 2 ? later : new Promise(() => {});
      return { ok: true };
    },
  });

  const hooks = await load();

  $.config = { list: async () => [] };
  await hooks['session.start']($, { isInteractive: true }, async () => ({}));
  await waitFor(() => ask > 1, { what: 'the news heard' });
  await draw(hooks, $, [threadCall('one', said(3))]);
  await waitFor(() => asked.some(({ path }) => path === 'api/slack/cards'), { what: 'the card told' });
  const [{ body }] = asked.filter(({ path }) => path === 'api/slack/cards');
  const [card] = body.cards;

  assert.deepEqual(
    [body.term, card.nr, card.kind, card.title, card.count],
    ['t1-lab', 1, 'thread', '#payments', '3 messages'],
  );

  assert.deepEqual(
    card.messages.map(({ who, again, words }) => [who, again, words]),
    [0, 1, 2].map(nr => ['Ana Prado', nr > 0, `word ${nr}`]),
  );

  cards.rows[1] = 9; // what the page needs, in the next news
  held({ ...news, seen: 's9', cards });
  await waitFor(() => ask > 2, { what: 'the rows heard' });
  const drawn = await draw(hooks, $, [threadCall('one', said(3))]);
  const grounds = [];

  (function walk(node) {
    if (!node || typeof node !== 'object') return;

    if (node.kind === 'Box' && node.props.width !== 92 && node.props.backgroundColor) {
      grounds.push(parseInt(node.props.backgroundColor.slice(1), 16));
    }

    node.children.forEach(walk);
  })(drawn);

  const mark = color => (((color >> 16) & 7) << 6) | (((color >> 8) & 7) << 3) | (color & 7);

  assert.deepEqual(
    grounds.map(mark),
    [1, ...Array.from({ length: 9 }, (_, row) => 256 + row)],
    'its number down the first column, the row down the next',
  );

  assert.equal(textOf(drawn).trim(), '', 'and nothing under the page’s own');

  assert.equal(asked.filter(({ path }) => path === 'api/slack/cards').length, 1, 'told once: nothing changed');
});

test('a message is drawn in parts round the rows kept in it, that message alone', async () => {
  const words = 'Look:\n\n```sql\nselect 1\n```\n\nand then\n\n```sql\nselect 2\n```\n';
  const cut = words.indexOf('and then');

  const under = [
    { uuid: 'm1', nr: 1, rows: 2, wide: 50, size: words.length, cut, ground: '#2c2a27' },
    { uuid: 'm1', nr: 2, rows: 3, wide: 50, size: words.length, cut: words.length, ground: '#2c2a27' },
  ];

  let ask = 0;

  const { $ } = engine({
    term: 't1-lab',
    answer: path =>
      path.startsWith('api/slack/chat') && !ask++
        ? { seen: 's1', on: false, ws: null, dark: true, things: null, drafts: [], ask: null, cards: null, under }
        : new Promise(() => {}),
  });

  const hooks = await load();

  $.config = { list: async () => [] };
  await hooks['session.start']($, { isInteractive: true }, async () => ({}));
  await waitFor(() => ask > 1, { what: 'the news heard' });
  const drawnAs = [];

  const draws = (requestId, text) => {
    drawnAs.length = 0;

    return hooks.AssistantMessage($, { requestId, props: { text, isFirstOfReply: true } }, async ({ props }) => {
      drawnAs.push([props.text, props.isFirstOfReply]);
      return { ...own, children: [props.text] };
    });
  };

  const tree = await draws('m1', words);

  assert.deepEqual(drawnAs, [
    [words.slice(0, cut), true],
    [words.slice(cut), false],
  ]);

  assert.deepEqual(
    tree.children.map(({ kind, props }) => [kind, props.height || 0, props.marginLeft || 0]),
    [
      ['own', 0, 0],
      ['Box', 2, 2],
      ['Box', 0, 2],
      ['Box', 3, 2],
    ],
  );

  await draws('m2', words);
  assert.deepEqual(drawnAs, [[words, true]], 'the same words in another message');
  await draws('m1', `${words}more`);
  assert.equal(drawnAs.length, 1, 'or the message still coming in');
});

test('a card is built once, however many steps of a scroll ask for it, and anew when something changes', async () => {
  const hooks = await load();
  const { $ } = engine();
  const calls = [threadCall('one', said(9))];
  const at = first => draw(hooks, $, calls, { onScreen: { first, last: first + 40, of: 90 } });
  const cardIn = tree => tree.children.find(node => node !== own);
  const first = cardIn(await at(0));

  assert.equal(cardIn(await at(1)), first, 'a step further, the same');

  buttons(first)
    .find(button => /more messages/.test(textOf(button)))
    .props.onPress();

  const whole = cardIn(await at(1));

  assert.notEqual(whole, first, 'unfolded, another');
  assert.match(textOf(whole), /word 4/);
  assert.equal(cardIn(await at(2)), whole);
});

test('three threads in one go are a line each; the thread read again has one card, the last', async () => {
  const hooks = await load();
  const { $ } = engine();

  const other = (id, minute) =>
    threadCall(id, [
      { who: 'Rui Mota', at: at(minute), text: `thread ${minute}` },
      ...said(1).map(one => ({ ...one, at: at(59) })),
    ]);

  const three = await draw(hooks, $, [other('a', 20), other('b', 30), other('c', 40)]);

  assert.equal(buttons(three).filter(button => textOf(button) === 'Show ▾').length, 3);

  await draw(hooks, $, [other('d', 20)]);
  assert.equal(await draw(hooks, $, [other('a', 20)]), own, 'the read of before');
});

test('a draft sends its own words through the board, at the second press and not in the same breath', async () => {
  const hooks = await load();
  let answer = {};
  const { $, asked, clock } = engine({ answer: () => answer });
  const calls = [draftCall('d1', 'fixed\ntry again')];

  const press = async label =>
    buttons(await draw(hooks, $, calls))
      .find(button => textOf(button).trim() === label)
      .props.onPress();

  assert.match(textOf(await draw(hooks, $, calls)), / Draft {3}to #paymentsfixedtry again Send {2}Copy /);
  await press('Copy');
  assert.match(textOf(await draw(hooks, $, calls)), /Copied/);

  await press('Send');
  assert.match(textOf(await draw(hooks, $, calls)), /Send to #payments now {2}Not yet as you/);
  await press('Send to #payments now');
  assert.deepEqual(asked, [], 'a double-click on Send is not a yes');

  clock.now += 1000;
  answer = { status: 502, error: 'Not sent: no connector here' };
  await press('Send to #payments now');

  assert.deepEqual(asked.at(-1), {
    path: 'api/slack/send',
    method: 'POST',
    key: KEY,
    body: { chat: 'chat-1', draft: 'd1', text: 'fixed\ntry again' },
  });

  assert.match(textOf(await draw(hooks, $, calls)), /Not sent: no connector here/);

  // no word from the board: it may have gone, and the next press says it is another
  $.http.fetch = async () => Promise.reject(new Error('gone'));
  await press('Send');
  clock.now += 1000;
  await press('Send to #payments now');
  assert.match(textOf(await draw(hooks, $, calls)), /may have gone.*Look in Slack before you send it again/s);
  await press('Send');
  assert.ok(buttons(await draw(hooks, $, calls)).some(button => textOf(button) === ' Send again to #payments now '));
  assert.equal(asked.length, 1);

  // the same place drafted again: the words written over have no card
  await draw(hooks, $, [draftCall('d2', 'better words')]);
  assert.equal(await draw(hooks, $, calls), own);
});

test('a draft with files is sent from Slack: its card says how many, and opens it there', async () => {
  const drafts = [{ id: 'd1', kind: 'channel', name: 'payments', files: 2, url: 'https://acme.slack.com/archives/C1' }];
  let told = false;

  const { $, asked } = engine({
    term: 't1-a',
    answer: async path => {
      if (!path.startsWith('api/slack/chat')) return {};
      if (told) await new Promise(() => {}); // no more news
      told = true;
      return { seen: '1', on: true, ws: 'acme', drafts };
    },
  });

  const hooks = await load();
  const call = draftCall('d1', 'here is the screenshot');

  call.input.file_ids = ['F0ONE000001', 'F0TWO000002'];
  const bare = await draw(hooks, $, [call]);

  assert.match(textOf(bare), /to #payments, with 2 files.*Copy.*Slack alone sends its files/s);
  assert.ok(!buttons(bare).some(button => /Send|Open/.test(textOf(button))), 'before the board said where it is');

  await hooks['session.start']($, { isInteractive: true }, async () => ({}));
  const card = () => draw(hooks, $, [call]);

  await waitFor(async () => /Open in Slack/.test(textOf(await card())), { what: 'where it is' });

  await buttons(await card())
    .find(button => /Open in Slack/.test(textOf(button)))
    .props.onPress();

  assert.deepEqual(asked.find(one => one.path === 'api/slack/beside')?.body, { term: 't1-a', url: drafts[0].url });
});

test('who a draft names is said by the name the chat read, and sent as it was written', async () => {
  const hooks = await load();
  const { $, asked, clock } = engine();

  await draw(hooks, $, [threadCall('a', [{ who: 'Ana Prado', id: 'U0ANA00001', at: at(0), text: 'and now?' }])]);
  const calls = [draftCall('d1', '<@U0ANA00001> fixed, <@U0RUI00002> too')];

  const press = async label =>
    buttons(await draw(hooks, $, calls))
      .find(button => textOf(button).trim() === label)
      .props.onPress();

  assert.match(textOf(await draw(hooks, $, calls)), /@Ana Prado fixed, @somebody too/);
  await press('Send');
  clock.now += 1000;
  await press('Send to #payments now');
  assert.equal(asked.at(-1).body.text, '<@U0ANA00001> fixed, <@U0RUI00002> too');
});

test('the words folded, and the times, as they are drawn', () => {
  const now = new Date(2026, 11, 23, 18, 0);

  assert.equal(whenWords(new Date(2026, 11, 23, 9, 5).toISOString(), now), '09:05');
  assert.equal(whenWords(new Date(2026, 11, 22, 9, 5).toISOString(), now), 'yesterday 09:05');
  assert.equal(whenWords(new Date(2026, 11, 20, 9, 5).toISOString(), now), '20 Dec 09:05');
  assert.equal(whenWords(new Date(2025, 11, 20, 9, 5).toISOString(), now), '20 Dec 2025 09:05');
  // after another message: a day is said once
  assert.equal(whenWords(new Date(2026, 11, 22, 9, 9).toISOString(), now, new Date(2026, 11, 22, 9, 5)), '09:09');
  assert.equal(whenWords(new Date(2026, 11, 23, 9, 5).toISOString(), now, new Date(2026, 11, 22, 9, 5)), 'today 09:05');
  assert.equal(whenWords(undefined, now), '');
  assert.equal(isLong({ messages: [{ text: 'x'.repeat(900) }] }), true);
  assert.equal(isLong({ messages: [{ text: 'short' }] }), false);
});

test('a mention of you is marked: your id is in what the connector says of its own sending', async () => {
  const hooks = await load();
  const { $ } = engine();

  const calls = [
    threadCall('a', [{ who: 'Ana Prado', at: at(0), text: '<@U0RUI00002|Rui Mota> and <@U0ANA00001|Ana Prado>' }]),
  ];

  assert.match(textOf(await draw(hooks, $, calls)), /@Rui Mota and @Ana Prado/, 'not known: a name like another');
  const { list } = $.tool;

  $.tool.list = async () => [
    ...(await list()),
    { name: READ.replace('read_thread', 'send_message'), description: "The current user's user_id is U0RUI00002." },
  ];

  calls.push(threadCall('b', [{ who: 'Ana Prado', at: at(9), text: 'and now?' }]));
  await draw(hooks, $, calls);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(textOf(await draw(hooks, $, calls)), /@you and @Ana Prado/);
});
