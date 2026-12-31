// A tool a plugin lends Claude (`ctx.tool`, API 13, 2026-12-28): on the list of the chats the board starts while its
// plugin is on; a call asked about first, then run once, as it was asked, over the board's routes (server/plugin-tools.mjs);
// and the question, its three answers and the card (lib/claude-mod/hooks/tools.mjs), with a stand-in for what Claude Code
// hands them. On the real one: scripts/scenarios/plugin-tool-real.mjs.
import './env.mjs';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture } from '../scripts/fixture.mjs';
import { lookText } from '../server/transcript/text.mjs';

const EXAMPLE = fileURLToPath(new URL('../examples/plugin', import.meta.url));
const SQL = 'select id, status\nfrom "Withdrawals" limit 2';

const SERVER = `
const ran = [];

export function start(ctx) {
  ctx.tool({
    name: 'read',
    title: 'Read a database',
    description: 'Rows of a service’s database.',
    input: { type: 'object', properties: { env: { type: 'string' }, sql: { type: 'string' }, why: { type: 'string' } }, required: ['env', 'sql'] },
    ask: async ({ env, sql, why }) =>
      env === 'development' ? null : { chip: 'Production', tone: 'production', title: 'Read backend · ' + env + '?', why, code: sql },
    run: async ({ env, sql }, at) => {
      ran.push([env, sql, at.chat]);
      if (sql.includes('boom')) throw new Error('column "boom" does not exist');
      if (sql.includes('many')) return { columns: ['id'], rows: Array.from({ length: 900 }, (_, index) => [index]) };
      return { columns: ['id', 'status'], rows: [['8c1e', 'pending'], [7, { deep: true }]], note: 'backend · ' + env, more: 'x' };
    },
  });
  try {
    ctx.tool({ name: 'none' });
  } catch (error) {
    ctx.log('refused: ' + error.message);
  }
  ctx.tool({ name: 'Bad Name', title: 'x', description: 'x', input: { type: 'object', properties: {} }, run: () => null });
  ctx.route(({ path }) => (path === '/ran' ? { body: { ran } } : null));
}
`;

const lentBy = tools => tools.filter(({ name }) => !name.startsWith('goal_'));

/** A board with that plugin, and a chat in a drawer whose last words are yours. */
async function board() {
  const dir = tmpDir('peix-tools-');
  const box = realpathSync(tmpDir('peix-tools-box-'));
  const plugin = join(box, 'acme-db');
  const config = join(box, 'config.json');

  mkdirSync(plugin, { mode: 0o755 });
  writeFileSync(join(plugin, 'plugin.json'), '{"name":"acme-db","api":13,"server":"server.mjs"}');
  writeFileSync(join(plugin, 'server.mjs'), SERVER);
  writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [plugin, EXAMPLE] }));

  const {
    chats: [chat],
  } = makeFixture(dir, [{ cwd: process.cwd(), title: 'Refunds', prompt: 'which are pending?', reply: 'On it.' }]);

  const srv = await startTestServer({
    claudeDir: dir,
    fake: true,
    env: { FAKE_VERSION: '2.1.358 (Claude Code)', CONFIG_FILE: config },
  });

  assert.equal((await srv.post(`api/sessions/${chat.id}/terminal`, { cols: 100, rows: 30 })).status, 201);

  const holder = await waitFor(() => srv.holders().find(({ sessionId }) => sessionId === chat.id), {
    what: 'a drawer',
  });

  let count = 0;

  const ask = (input, more = {}) => {
    const call = `toolu_${++count}`;

    const body = { term: holder.id, call, tool: 'acme-db_read', chat: chat.id, path: chat.file, input, ...more };

    return srv.post('api/tools/ask', body).then(answer => ({ call, ...answer }));
  };

  const run = (call, said = '') => srv.post('api/tools/run', { term: holder.id, call, said });
  const ran = async () => (await srv.api('api/x/acme-db/ran')).body.ran;

  return { srv, chat, holder, ask, run, ran, config };
}

test('a plugin’s tool is there from a chat’s first prompt, and goes with its plugin', { timeout: 60_000 }, async () => {
  const { srv, holder, config, ask, run } = await board();

  try {
    const mod = holder.args[holder.args.indexOf('--plugin-dir') + 1];
    const { tools: all } = JSON.parse(readFileSync(join(dirname(mod), 'board.json'), 'utf8'));
    const tools = lentBy(all); // the board's own aside (goal.test.mjs)

    assert.deepEqual(
      tools.map(({ name, title }) => [name, title]),
      [
        ['acme-db_read', 'Read a database'],
        ['example_todos', 'Count the TODOs'],
      ],
      'and none with a name no tool may have',
    );

    assert.match(tools[0].description, /^Rows of a service’s database\.\n\n.*do not look for another way/s);
    assert.match(readFileSync(srv.log, 'utf8'), /refused: tool: \{ name, title/);
    assert.match(readFileSync(srv.log, 'utf8'), /the tool Bad Name: its name is a-z/);

    const news = seen => srv.api(`api/slack/chat?term=${holder.id}&seen=${seen}`);
    const { body: first } = await news('');

    assert.deepEqual(lentBy(first.tools), tools);
    const { call } = await ask({}, { tool: 'example_todos' });

    assert.deepEqual((await run(call)).body, { text: '0 so far' });
    const next = news(first.seen);

    writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')), plugins: [] }));
    assert.deepEqual(lentBy((await next).body.tools), []);
    assert.match((await ask({ env: 'production', sql: SQL })).body.no, /its plugin is off/);
  } finally {
    await srv.stop();
  }
});

test('a call to a plugin that is off for good says so, and not to try again', { timeout: 60_000 }, async () => {
  const { srv, config, ask } = await board();

  try {
    const [dir] = JSON.parse(readFileSync(config, 'utf8')).plugins;

    writeFileSync(join(dir, 'server.mjs'), `throw new Error('no login found');`);
    await srv.post('api/plugins/restart', { dir });

    assert.match(
      (await ask({ env: 'development', sql: SQL })).body.error,
      /is not running: the user has to start it again in Settings › Plugins, so do not try it again/,
    );
  } finally {
    await srv.stop();
  }
});

test('a call is asked about, then run once, with the input its question was put for', { timeout: 60_000 }, async () => {
  const { srv, chat, ask, run, ran } = await board();

  try {
    const { call, body } = await ask({ env: 'production', sql: SQL, why: 'To see  which\nstay pending.\u202e' });

    assert.deepEqual(body.ask, {
      chip: 'Production',
      tone: 'production',
      title: 'Read backend · production?',
      code: SQL,
      text: `Read backend · production?\nClaude says: To see which stay pending.\n\n  select id, status\n  from "Withdrawals" limit 2\n `,
    });

    for (const said of ['', 'no', 'Yes, give it to Claude']) {
      assert.equal((await run(call, said)).status, 409, `“${said}” is no answer of the board’s`);
    }

    assert.deepEqual(await ran(), []);

    assert.deepEqual((await run(call, 'yes')).body, {
      columns: ['id', 'status'],
      rows: [
        ['8c1e', 'pending'],
        [7, '{"deep":true}'],
      ],
      more: 0,
      note: 'backend · production',
    });

    assert.deepEqual(await ran(), [['production', SQL, chat.id]]);
    assert.equal((await run(call, 'yes')).status, 409, 'once');
    assert.equal((await run('toolu_other', 'yes')).status, 409);

    // an agent's says so; one that asks nothing runs at once
    const agent = await ask({ env: 'sandbox', sql: 'select 1', why: 'To count.' }, { agent: true });

    assert.match(agent.body.ask.text, /^Read backend · sandbox\?\nAn agent of this chat says: To count\./);
    const free = await ask({ env: 'development', sql: 'select many' });

    assert.deepEqual(free.body, { run: true });
    const { body: rows } = await run(free.call);

    assert.deepEqual([rows.rows.length, rows.more], [500, 400], 'no more than Claude should read');

    const wrong = await ask({ env: 'development', sql: 'select boom' });
    const failed = await run(wrong.call);

    assert.deepEqual([failed.status, failed.body.error], [502, 'column "boom" does not exist']);
    assert.doesNotMatch(readFileSync(srv.log, 'utf8'), /boom|Withdrawals|8c1e/, 'no query, row or error in the log');
    assert.equal((await srv.post('api/tools/ask', { term: 't0-none', call: 'x', tool: 'acme-db_read' })).status, 409);
  } finally {
    await srv.stop();
  }
});

test('what cannot be shown whole is not asked, nor anything while nobody is here', { timeout: 60_000 }, async () => {
  const { srv, chat, ask, run, ran } = await board();

  try {
    for (const [sql, why] of /** @type {[string, RegExp][]} */ ([
      [`select ${'x'.repeat(1600)}`, /too long to be shown whole.*room for 19/],
      [`select 1${'\n'.repeat(16)}, 2`, /too long.*20 lines/],
      ['select 1 -- \u200b', /do not show/],
      ['select 1 \x1b[2K', /do not show/],
    ])) {
      const { call, body } = await ask({ env: 'production', sql });

      assert.match(body.no, why);
      assert.equal((await run(call, 'yes')).status, 409);
    }

    // the board began this turn: the chat was set to wake
    const line = { type: 'user', sessionId: chat.id, cwd: process.cwd(), promptId: 'p9' };
    const content = lookText('look again', 'widgets#12: ana pushed');

    appendFileSync(chat.file, `${JSON.stringify({ ...line, message: { role: 'user', content } })}\n`);
    const away = await ask({ env: 'production', sql: SQL }, { prompt: 'p9' });

    assert.match(away.body.no, /^Nobody is here to answer, so nothing ran\..*End your answer with the question/);
    assert.equal((await run(away.call, 'yes')).status, 409);
    assert.deepEqual((await ask({ env: 'development', sql: SQL })).body, { run: true }, 'what asks nothing goes on');
    assert.match((await ask({ env: 'production', sql: SQL }, { path: '/nowhere' })).body.no, /^Nobody is here/);
    assert.deepEqual(await ran(), []);
  } finally {
    await srv.stop();
  }
});

// ---- in the chat, with a stand-in for Claude Code ----

globalThis.h = (kind, props, ...children) => ({ kind, props: props || {}, children: children.flat() });

const linesOf = node =>
  node == null || node === false
    ? []
    : typeof node !== 'object'
      ? [String(node)]
      : node.kind === 'Text'
        ? [node.children.flatMap(linesOf).join('')]
        : node.children.flatMap(linesOf);

const NAME = 'mcp__peixairada__acme-db_read';
const QUESTION = `Read backend · production?\nClaude says: To see.\n\n  ${SQL.split('\n').join('\n  ')}`;

const TOOL = {
  name: 'acme-db_read',
  title: 'Read a database',
  description: 'Rows.',
  input: { type: 'object', properties: { env: {}, sql: {} } },
};

const ANSWER = {
  columns: ['id', 'amount'],
  rows: [
    ['8c1e', 12.5],
    ['91aa', null],
  ],
  more: 0,
};

let loads = 0;

/** The plugin's module anew, your answers in turn (`says`: a label, words, null for Esc, or `{said, ms}`), and the board's. */
async function chat(says, { asked = /** @type {any} */ (null), ran = /** @type {any} */ (ANSWER), agentId = '' } = {}) {
  const mod = await import(`../lib/claude-mod/hooks/tools.mjs?${++loads}`);
  const clock = { now: 1_000_000 };
  const questions = [];
  const posts = [];
  const registered = new Map();

  const $ = {
    plugin: { root: '/state/claude-mod/peixairada' },
    fs: { read: async file => (file.endsWith('board.json') ? '{"url":"http://127.0.0.1:1/","keyFile":"/key"}' : 'k') },
    session: { id: async () => 'chat-1', info: async () => ({ transcriptPath: '/t.jsonl', promptId: 'p1' }) },
    clock: { now: async () => clock.now },
    tool: {
      register: async spec => {
        registered.set(spec.name, spec);
        return { tool: `mcp__peixairada__${spec.name}`, dispose: async () => void registered.delete(spec.name) };
      },
    },
    http: {
      fetch: async (where, { headers = {}, body = '' } = /** @type {any} */ ({})) => {
        if (where.endsWith('api/alive')) {
          const { createHmac } = await import('node:crypto');

          const proof = createHmac('sha256', 'k').update(`peix-alive:${headers['x-peix-nonce']}`).digest('hex');

          return { ok: true, status: 200, headers: { 'x-peix-proof': proof }, text: '{}' };
        }

        posts.push([where.split('/').at(-1), JSON.parse(body)]);

        const answer = where.endsWith('/ask')
          ? asked || {
              ask: {
                chip: 'Production',
                tone: 'production',
                title: 'Read backend · production?',
                code: SQL,
                text: QUESTION,
              },
            }
          : typeof ran === 'function'
            ? ran(JSON.parse(body))
            : ran;

        return { ok: !answer.error, status: answer.error ? 502 : 200, headers: {}, text: JSON.stringify(answer) };
      },
    },
    ui: {
      resolve: () => ({ Box: 'Box', Text: 'Text' }),
      invalidate: () => {},
      ask: async (text, { header, options }) => {
        questions.push({ text, header, options, card: await card() });
        const answer = says.shift();
        const { said, ms = 2000 } = typeof answer === 'object' && answer ? answer : { said: answer };

        clock.now += ms;
        if (said === null) throw new Error('dismissed');
        return said;
      },
    },
  };

  const event = { tool: NAME, tool_use_id: 'c1', env: 'production', sql: SQL, ...(agentId && { agentId }) };
  const props = { calls: [{ tool: NAME, tool_use_id: 'c1' }] };

  const card = async (more = {}) =>
    linesOf(
      await mod.drawLent(
        $,
        { props: { ...props, ...more }, viewport: { columns: 90 } },
        async () => 'own',
        props.calls,
      ),
    );

  mod.lentLook({ term: 't1', dark: true });
  await mod.lendTools($, [TOOL]);
  const answer = await mod.runLent($, event);

  return { mod, $, registered, questions, posts, answer, card };
}

// Space knows the question by this answer, and sends no number to it (public/js/space/ask.js)
const SPACE = readFileSync(new URL('../public/js/space/ask.js', import.meta.url), 'utf8');

assert.ok(SPACE.includes("const LENT_YES = 'Yes, give it to Claude';"));
const FIRST = ['Let me see it first', 'Yes, give it to Claude', 'No'];
const THEN = ['Yes, give it to Claude', 'No, keep it from Claude'];

test('its tools are on Claude’s list, and follow the board’s', async () => {
  const { mod, $, registered } = await chat(['No']);

  assert.deepEqual(
    [...registered.values()],
    [{ name: TOOL.name, title: TOOL.title, description: 'Rows.', inputSchema: TOOL.input, isDeferred: false }],
  );

  await mod.lendTools($, [{ ...TOOL, description: 'Other words.' }]);
  assert.equal(registered.get(TOOL.name).description, 'Other words.');
  await mod.lendTools($, []);
  assert.equal(registered.size, 0);

  // Claude Code's own check: allowed, for the board asks by itself, but for a rule of yours
  assert.equal((await mod.checkLent($, {}, async () => ({ decision: 'ask' }))).decision, 'allow');
  assert.equal((await mod.checkLent($, {}, async () => ({ decision: 'deny' }))).decision, 'deny');
});

test('a yes gives Claude the rows, and you see them as a table', async () => {
  const { questions, posts, answer, card } = await chat(['Yes, give it to Claude']);

  assert.deepEqual(questions, [
    { text: QUESTION, header: 'Production', options: FIRST, card: ['Read backend · production  asks you below'] },
  ]);

  assert.deepEqual(posts, [
    [
      'ask',
      {
        ...{ term: 't1', call: 'c1', tool: 'acme-db_read', input: { env: 'production', sql: SQL }, agent: false },
        ...{ chat: 'chat-1', path: '/t.jsonl', prompt: 'p1' },
      },
    ],
    ['run', { term: 't1', call: 'c1', said: 'yes' }],
  ]);

  assert.match(answer.content[0].text, /^2 rows\. .*\nid\tamount\n8c1e\t12\.5\n91aa\tnull$/s);

  assert.deepEqual(await card(), [
    'Read backend · production  2 rows · 0.0 s',
    'select id, status',
    'from "Withdrawals" limit 2',
    ' ',
    'id    amount',
    '8c1e    12.5',
    '91aa    null',
  ]);

  assert.deepEqual(await card({ isExpanded: true }), ['own'], 'ctrl+o shows Claude Code’s own');
});

test('a goal of the board’s own is drawn as one, and Claude reads what it is told of it', async () => {
  const goal = {
    ...{ aim: 'Limits per account', so: '9 parts, none started.', next: 'Read them on the sheet.', more: 1 },
    parts: Array.from({ length: 8 }, (_, index) => ({
      ...{
        n: index + 1,
        title: index ? `Part ${index + 1}` : 'A title that is far longer than a line of the box has room for',
      },
      right: index === 7 ? 'widgets, after 1 and 3' : 'widgets',
    })),
  };

  const { answer, card, questions } = await chat([], { asked: { run: true }, ran: { text: 'End your turn.', goal } });

  assert.deepEqual([questions, answer.content[0].text], [[], 'End your turn.']);
  const lines = await card();

  assert.equal(lines[0], '⚑ Goal: Limits per account');
  assert.match(lines[1], /^1 A title that is far longer than .*…  +widgets$/);
  assert.match(lines[8], /^8 Part 8 +widgets, after 1 and 3$/);
  assert.deepEqual([...new Set(lines.slice(1, 9).map(line => line.length))], [80], 'one right edge');
  assert.deepEqual(lines.slice(9), ['and 1 more', ' ', '9 parts, none started. Read them on the sheet.']);
});

test('a decision and a report are drawn as the goal’s, a word and what it says on each row', async () => {
  const goalNote = {
    ...{
      head: '“Table” says it is done',
      rows: [
        ['Done', 'The table'],
        ['Checked', 'npm test: green'],
      ],
    },
    ...{ so: 'The board sees no PR of this chat.', next: 'The goal’s main chat hears of it.' },
  };

  const { answer, card } = await chat([], { asked: { run: true }, ran: { text: 'End your turn.', goalNote } });

  assert.equal(answer.content[0].text, 'End your turn.');

  assert.deepEqual(await card(), [
    '⚑ “Table” says it is done',
    ...['Done', 'The table', 'Checked', 'npm test: green', ' '],
    'The board sees no PR of this chat. The goal’s main chat hears of it.',
  ]);
});

test('“Let me see it first” is seen by you alone, and asked again', async () => {
  const kept = await chat(['Let me see it first', 'No, keep it from Claude']);

  assert.equal(kept.posts[1][1].said, 'see');
  assert.deepEqual(kept.questions[1].options, THEN);
  assert.equal(kept.questions[1].text, 'Read backend · production: only you see it.\nGive Claude these 2 rows?\n ');

  assert.match(
    kept.questions[1].card.join('\n'),
    /^Read backend · production {2}only you see this · 2 rows · 0\.0 s\n.*8c1e/s,
  );

  assert.doesNotMatch(JSON.stringify(kept.answer), /8c1e|91aa|12\.5/, 'nothing of them to Claude');
  assert.match(kept.answer.deny, /kept it to themself/);
  assert.match((await kept.card()).join('\n'), /only you see this · 2 rows.*8c1e/s);

  const given = await chat(['Let me see it first', 'Yes, give it to Claude']);

  assert.match(given.answer.result, /8c1e/);

  // an error is asked about too: it may hold what a row does
  const failed = await chat(['Let me see it first', null], { ran: { error: 'invalid input: "8c1e"' } });

  assert.match(failed.questions[1].text, /It failed\. Give Claude the error\?\n $/);
  assert.match(failed.questions[1].card.join('\n'), /only you see this.*invalid input/s);
  assert.doesNotMatch(failed.answer.deny, /8c1e/);
});

test('a no, Esc and words typed are all a no; a key already down is no yes', async () => {
  for (const [says, told] of /** @type {[any, RegExp][]} */ ([
    ['No', /^The user said no, so nothing ran\.$/],
    [null, /^The user said no, so nothing ran\.$/],
    ['only the last ten', /nothing ran\. They said: only the last ten$/],
    ['yes, give it to claude', /They said: yes, give it to claude$/],
  ])) {
    const { answer, posts, card } = await chat([says]);

    assert.match(answer.deny, told);
    assert.equal(posts.length, 1, 'nothing ran');
    assert.match((await card())[0], /not run: you said no$/);
  }

  const quick = await chat([{ said: 'Yes, give it to Claude', ms: 200 }, 'No']);

  assert.equal(quick.questions.length, 2, 'asked again');
  assert.equal(quick.posts.length, 1);
});

test('what the board answers without a question: run at once, or a no Claude reads', async () => {
  const free = await chat([], {
    asked: { run: true },
    ran: { columns: ['id'], rows: [], more: 0, note: 'backend · development' },
  });

  assert.deepEqual(free.questions, []);
  assert.match(free.answer.result, /^backend · development\n\n0 rows/);

  assert.match((await free.card())[0], /^Read a database {2}backend · development · 0 rows · 0\.0 s$/);

  const away = await chat([], { asked: { no: 'Nobody is here to answer.', short: 'nobody was here' } });

  assert.deepEqual([away.answer, away.posts.length], [{ deny: 'Nobody is here to answer.' }, 1]);
  assert.deepEqual(await away.card(), ['Read a database  not run: nobody was here']);
});

test('a sub-agent’s rows stand over the question, where its card is not', async () => {
  const mod = {};
  let over = null;

  const says = ['Let me see it first', 'Yes, give it to Claude'];
  const seen = await chat(says, { agentId: 'a1' });

  Object.assign(mod, seen.mod);
  const { $ } = seen;
  const ask = $.ui.ask;

  $.ui.ask = async (text, options) => {
    over = linesOf(
      await seen.mod.overAsk(
        $,
        { props: { questions: [{ question: text }] }, viewport: { columns: 90 } },
        async () => 'dialog',
      ),
    );

    return ask(text, options);
  };

  says.push('Let me see it first', 'No, keep it from Claude');
  await seen.mod.runLent($, { tool: NAME, tool_use_id: 'c2', agentId: 'a1', env: 'production', sql: SQL });
  assert.deepEqual(over, ['id    amount', '8c1e    12.5', '91aa    null', 'dialog']);

  const none = await seen.mod.overAsk($, { props: { questions: [{ question: 'x?' }] } }, async () => 'dialog');

  assert.equal(none, 'dialog', 'over no question but its own');
});

test('two agents ask at once: over each question its own call’s rows, or none and a word that says so', async () => {
  const ran = ({ call }) =>
    call === 'bad' ? { error: 'no such column' } : { ...ANSWER, rows: [[`row of ${call}`, 1]] };

  const { mod, $ } = await chat(['No'], { ran });
  /** @type {{ text: string, answer: (said: string) => void }[]} */
  const up = [];

  $.ui.ask = text => new Promise(answer => up.push({ text, answer }));

  const over = async question =>
    linesOf(
      await mod.overAsk($, { props: { questions: [{ question }] }, viewport: { columns: 90 } }, async () => 'dialog'),
    );

  const turn = () => new Promise(done => setTimeout(done, 5));
  const event = { tool: NAME, env: 'production', sql: SQL };
  const run = (id, agentId) => mod.runLent($, { ...event, tool_use_id: id, ...(agentId && { agentId }) });

  const said = async (at, answer) => {
    up.splice(at, 1)[0].answer(answer);
    await turn();
  };

  let clock = 5_000_000;

  $.clock.now = async () => (clock += 1000);
  const both = [run('A', 'a1'), run('B', 'a2')];

  await turn();
  await said(0, 'Let me see it first');
  await said(0, 'Let me see it first');
  assert.equal(up.length, 2);

  assert.deepEqual(
    up.map(({ text }) => text.split('\n')[0]),
    ['Read backend · production: only you see it.', 'Read backend · production (2): only you see it.'],
  );

  assert.deepEqual(await over(up[0].text), ['id        amount', 'row of A       1', 'dialog']);
  assert.deepEqual(await over(up[1].text), ['id        amount', 'row of B       1', 'dialog']);

  assert.deepEqual(await over(up[0].text.trimEnd()), [
    'What it answered could not be shown here. “No” keeps it from Claude.',
    'dialog',
  ]);

  // the second is answered first, and the first still has its own
  await said(1, 'No, keep it from Claude');
  assert.deepEqual((await over(up[0].text))[1], 'row of A       1');
  await said(0, 'Yes, give it to Claude');
  const [one, two] = await Promise.all(both);

  assert.match(one.result, /row of A/);
  assert.match(two.deny, /kept it to themself/);

  // an error stands over its question too, and the chat's own call has its card
  const rest = [run('bad', 'a1'), run('C', '')];

  await turn();
  await said(0, 'Let me see it first');
  await said(0, 'Let me see it first');
  assert.deepEqual(await over(up[0].text), ['no such column', 'dialog']);
  assert.deepEqual(await over(up[1].text), ['dialog']);
  await said(0, 'No, keep it from Claude');
  await said(0, 'No, keep it from Claude');
  await Promise.all(rest);
});

test('a table fits its width: the widest column gives way, then the last ones go', async () => {
  const { laidOut } = await import('../lib/claude-mod/hooks/tools.mjs');
  const wide = laidOut(['id', 'text', 'amount'], [['a', 'x'.repeat(200), 5]], 40);

  assert.equal(wide.lines[0].length, 40);
  assert.match(wide.lines[0], /^a {3}x+… {7}5$/);
  assert.equal(wide.left, 0);

  const many = laidOut(
    Array.from({ length: 12 }, (_, index) => `a_column_${index}`),
    [Array(12).fill('some words')],
    60,
  );

  assert.ok(many.left > 0 && many.head.length <= 60);
  assert.equal(laidOut(['a'], [['one\ntwo\tthree']], 40).lines[0], 'one two three', 'a row is a line');
});
