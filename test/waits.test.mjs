// A chat that waits on somebody looks again by itself (2026-12-23, server/waits.mjs): the words the board types and how
// the transcript reads them back, the question a reply ends on, a prompt with a draft of yours in it, the setup's
// `auto`. Then a server with the fake claude and the fake GitHub: a PR reviewed, its chat waiting on the author; the
// author pushes, the board types your words into the chat it resumes; nothing new leaves the tick, the list's order and
// your ears alone; something new is a reply like any other. Its switch, its own words, pinned chats only, a set of PRs as one, a draft.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import './env.mjs';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture, replyLines, toolLines } from '../scripts/fixture.mjs';

const {
  autoOf,
  cleanAuto,
  closingAsk,
  fold,
  lookIn,
  lookText,
  movedSaid,
  newSession,
  noteKeys,
  nothingNew,
  pastLine,
  promptOn,
  typedText,
} = await import('../server.mjs');

test('the words the board types, read back from the transcript', () => {
  const text = lookText('check again, and rebase if it needs it', 'widgets#12: ana pushed');

  assert.deepEqual(lookIn(text), { words: 'check again, and rebase if it needs it', why: 'widgets#12: ana pushed' });

  assert.equal(
    lookIn(lookText('check again', '2 of 3 PRs moved. a#1: ana pushed', 1)).why,
    '2 of 3 PRs moved. a#1: ana pushed',
  );

  assert.equal(lookIn('check again'), null, 'your own word is yours');
  assert.ok(nothingNew('**Nothing new.** Only a rebase.'));
  assert.ok(!nothingNew('There is nothing new to say, but approve it?'));

  assert.equal(
    movedSaid([{ label: 'a#1', news: ['ana pushed', 'CI went red'] }], 1),
    'a#1: ana pushed, CI went red',
    'one PR: what happened to it',
  );

  assert.equal(
    movedSaid(
      [
        { label: 'a#1', news: ['ana pushed'] },
        { label: 'b#2', news: ['bo approved it'] },
      ],
      12,
    ),
    '2 of 12 PRs moved. a#1: ana pushed; b#2: bo approved it',
  );
});

test('a look in the fold: no word of yours, and quiet when nothing is new', () => {
  const session = newSession('w1', '/x/w1.jsonl');
  const user = (text, at) => ({ type: 'user', timestamp: at, message: { content: text }, uuid: at });

  const claude = (text, at) => ({
    type: 'assistant',
    timestamp: at,
    message: { content: [{ type: 'text', text }], stop_reason: 'end_turn' },
  });

  fold(session, user('review it', '2026-12-23T10:00:00.000Z'));
  fold(session, claude('Posted two points.', '2026-12-23T10:05:00.000Z'));
  fold(session, user(lookText('check again', 'widgets#12: ana pushed'), '2026-12-23T14:10:00.000Z'));
  assert.equal(session.status, 'working');
  assert.equal(session.lastUserAt, '2026-12-23T10:00:00.000Z', 'your last word stands');
  assert.equal(session.lastPrompt, 'review it');
  fold(session, claude('Nothing new. Only a rebase.', '2026-12-23T14:12:00.000Z'));

  assert.deepEqual(session.looked, { at: '2026-12-23T14:12:00.000Z', why: 'widgets#12: ana pushed', quiet: true });
  assert.equal(session.lastReplyAt, '2026-12-23T10:05:00.000Z');
  assert.equal(session.lastActivity, '2026-12-23T10:05:00.000Z', 'a tick given after the review still stands');
  assert.equal(session.lastReply, 'Posted two points.');
  assert.equal(session.status, 'idle');

  fold(session, user(lookText('check again', 'widgets#12: ana pushed'), '2026-12-23T15:10:00.000Z'));
  fold(session, claude('Both points are fixed. Approve it?', '2026-12-23T15:12:00.000Z'));
  assert.equal(session.looked.quiet, false);
  assert.equal(session.lastReplyAt, '2026-12-23T15:12:00.000Z', 'something to decide: a reply');
  assert.equal(session.lastActivity, '2026-12-23T15:12:00.000Z');
});

test('the question a reply ends on', () => {
  assert.equal(closingAsk('All green.\n\nWant me to post it?'), 'Want me to post it?');
  assert.equal(closingAsk('**Post these 3 points?**'), 'Post these 3 points?');
  assert.equal(closingAsk('Why did it fail? The token had expired.'), '');
  assert.equal(closingAsk('Done.\n\n```sh\nls?\n```'), '');
  assert.equal(closingAsk(null), '');
  assert.equal(closingAsk(`${'It is long. '.repeat(50)}Shall I push it?`), 'Shall I push it?');
});

test('…with words after it: an offer alone, and all of them with it', () => {
  const offer = 'Want me to push it? The server needs no restart.';

  assert.equal(closingAsk(`All green.\n\n${offer}`), offer);
  assert.equal(closingAsk(`Both are fixed. ${offer}`), offer, 'what is before it is no part of it');
  assert.equal(closingAsk('Is it the cache? I would look there first.'), '', 'it goes on by itself');
  assert.equal(closingAsk('Should we worry about it? No: it is quarantined.'), '', 'it answers itself');
  assert.equal(closingAsk('Can I reproduce it? Not on main.'), '', 'so does this');
  assert.equal(closingAsk(`Want me to push it? ${'It is long. '.repeat(50)}`), '', 'too much to show whole');

  const both = 'Want me to drop the old table? Should I also tell the team? It is quiet now.';

  assert.equal(closingAsk(`Done. ${both}`), both, 'a yes would be one to both: both are shown');

  assert.equal(
    closingAsk('It is a known fault.\n\nWant me to report it?\n\n**Sources:**\n\n- [Notes](https://example.com/a)\n'),
    'Want me to report it?',
  );
});

test('…and a long list of links with words after it holds nothing up', () => {
  const links = Array.from({ length: 200 }, (_, at) => `- [Notes ${at} - Acme](https://example.com/${at})`).join('\n');
  const from = performance.now();

  assert.equal(closingAsk(`It is so.\n\nSources:\n${links}\n\nWant me to go on?`), 'Want me to go on?');
  assert.equal(closingAsk(`Want me to go on?\n\nSources:\n\n${links}\n`), 'Want me to go on?');
  assert.ok(performance.now() - from < 500);
});

test('…but no message it wrote for you to send', () => {
  assert.equal(closingAsk('Here it is:\n\n> the limit is per host now\n>\n> can you take another look?'), '');
  assert.equal(closingAsk('> can you take another look?\n\nWant me to send it?'), 'Want me to send it?');
});

test('a draft of yours in a claude’s prompt', () => {
  const term = {};

  noteKeys(term, '\x1b[I');
  noteKeys(term, '\x1b[<35;10;4M');
  noteKeys(term, '\x1b[A');
  assert.equal(term.draft, undefined, 'a focus report, the mouse and an arrow type nothing');
  noteKeys(term, 'wait, ');
  assert.equal(term.draft, true);
  noteKeys(term, '\x1b\r');
  assert.equal(term.draft, true, 'a new line in it sends nothing');
  noteKeys(term, '\r');
  assert.equal(term.draft, false);
  noteKeys(term, '\x1b[200~two\rlines\x1b[201~');
  assert.equal(term.draft, true, 'a paste waits for its ⏎');
  noteKeys(term, '\x03');
  assert.equal(term.draft, false);

  assert.equal(promptOn('some text\n\x1b[1m❯\x1b[0m wait, what\n───\n status'), 'wait, what');
  assert.equal(promptOn('some text\n❯ \n───\n status'), '');
  assert.equal(promptOn('❯ \x1b[2mTry "fix the test"\x1b[0m\n───'), '', 'its own suggestion');
  assert.equal(promptOn('❯ \x1b[0m\x1b[2mrun the tests\x1b[0m'), '', 'as a snapshot has it');
  assert.equal(promptOn('\x1b[0m\x1b[38;2;168;168;168m❯ wait, what\x1b[0m'), 'wait, what', 'a colour is not dim');
  assert.equal(promptOn('❯\x1b[1Cwait\x1b[1Cwhat'), 'wait what', 'a gap skipped');
  assert.equal(promptOn('no prompt here'), null);

  assert.ok(
    promptOn('\x1b[2m───\x1b[1C↑ 5 more ─────\x1b[0m\n\n  the last of them\n─────\n status'),
    'words taller than its box: their first row, with the ❯, is out of sight',
  );

  // as Claude Code 2.1.358 draws a draft begun with a new line, off a drawer's snapshot
  const edge = `\x1b[0m\x1b[38;2;136;136;136m\x1b]8;;\x1b\\${'─'.repeat(40)}\x1b[0m`;
  const status = '  \x1b[0m\x1b[38;2;168;168;168m📂 work | \x1b[0m';
  const cursor = '\x1b[0m\x1b[7m \x1b[0m';
  const box = (...rows) => [edge, ...rows, edge, status].join('\r\n');

  assert.equal(promptOn(box('❯ ', `  half\x1b[1Ca\x1b[1Cthought${cursor}`)), 'half a thought', 'its first line empty');
  assert.equal(promptOn(box('❯ ', '  ', '  half', `  a thought${cursor}`)), 'half', 'and its second');
  assert.equal(promptOn(box('❯ ', `  ${cursor}`)), '', 'new lines alone');
  assert.equal(promptOn(box(`❯ ${cursor}`)), '', 'the status under its box is no draft');
  assert.equal(promptOn(box('❯ \x1b[2m', '  and a suggestion of two rows\x1b[0m')), '', 'dim from the row before');
});

test(
  'what the board says goes after no words of yours, whatever key left them there',
  { timeout: 60_000 },
  async () => {
    const claudeDir = tmpDir('peix-draft-');
    const cwd = tmpDir('peix-draft-cwd-');

    const {
      chats: [chat],
    } = makeFixture(claudeDir, [{ cwd, title: 'One', prompt: 'a', reply: 'Want me to push it?' }]);

    const srv = await startTestServer({ claudeDir, fake: true, keep: true, env: { REGISTRY_POLL_MS: '300' } });

    /** A page on its drawer: keys of yours, what the board types for you, and all it was shown. */
    const page = async id => {
      const ws = new WebSocket(srv.ws(`api/terminals/${id}/ws`));
      const dec = new TextDecoder();
      const answers = new Map();
      const got = { text: '', close: () => ws.close() };

      ws.binaryType = 'arraybuffer';

      ws.addEventListener('message', event => {
        if (typeof event.data !== 'string') got.text += dec.decode(event.data, { stream: true });
        else if (JSON.parse(event.data).t === 'typed') {
          answers.set(JSON.parse(event.data).n, JSON.parse(event.data).why);
        }
      });

      await new Promise(done => ws.addEventListener('open', done, { once: true }));

      return Object.assign(got, {
        keys: async (keys, shows) => {
          got.text = '';
          ws.send(JSON.stringify({ t: 'in', d: keys }));
          await waitFor(() => got.text.includes(shows), { what: `“${shows}” on its screen` });
        },
        type: async (ask, text) => {
          ws.send(JSON.stringify({ t: 'type', d: text, send: true, empty: true, n: ask }));
          await waitFor(() => answers.has(ask), { what: `the answer to “${text}”` });
          return answers.get(ask);
        },
      });
    };

    const summary = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);

    const idle = said =>
      waitFor(async () => (one => one.lastPrompt === said && one.status === 'idle' && one)(await summary()), {
        what: said,
      });

    const say = async () => srv.post(`api/sessions/${chat.id}/say`, { text: 'yes', at: (await summary()).lastReplyAt });

    try {
      const { id } = (await srv.post(`api/sessions/${chat.id}/terminal`, { cols: 90, rows: 24 })).body.terminal;
      let mine = await page(id);

      await waitFor(() => mine.text.includes('❯'), { what: 'its prompt' });
      await mine.keys('run the suite\r', 'Done in');
      await idle('run the suite');

      await mine.keys('\x1b[A', 'run the suite'); // your last prompt, back
      assert.match(await mine.type(1, 'go on'), /draft of yours/);
      const said = await say();

      assert.equal(said.status, 409);
      assert.match(said.body.error, /draft of yours/);

      await mine.keys('\x15', '❯');
      await mine.keys('first half\\', 'first half');
      await mine.keys('\r', 'first half⏎');
      assert.match(await mine.type(2, 'go on'), /draft of yours/, 'a \\ and ⏎ is a new line');

      await mine.keys('\x15\x7f\x15', '❯');
      assert.equal(await mine.type(3, 'go on'), null, 'an empty prompt takes them');
      await idle('go on');

      // a server that never saw the keys
      await mine.keys('wait, do not', 'wait, do not');
      mine.close();
      await srv.restart();
      await waitFor(async () => (await srv.terminals()).find(drawer => drawer.id === id), { what: 'adopted' });
      const after = await say();

      assert.equal(after.status, 409, 'read off its screen after a restart too');
      assert.match(after.body.error, /draft of yours/);
      mine = await page(id);
      await mine.keys('\r', 'Done in');
      await idle('wait, do not');
      mine.close();
    } finally {
      for (const term of await srv.terminals().catch(() => [])) {
        await srv.api(`api/terminals/${term.id}`, { method: 'DELETE' });
      }

      await srv.stop();
    }
  },
);

test('the setup’s auto', () => {
  assert.deepEqual(
    autoOf({}).looks,
    { on: false, only: '', words: 'check again', perDay: 40 },
    'off at first: it spends the plan',
  );

  assert.equal(cleanAuto({ looks: { only: 'some' } }).auto.looks.only, '', 'every chat, or the pinned ones');

  assert.deepEqual(cleanAuto({ looks: { on: false, words: ' check\nagain ' } }, true).auto, {
    looks: { on: false, words: 'check again' },
  });

  assert.match(cleanAuto({ looks: { perDay: 0 } }, true).error, /perDay/);
  assert.deepEqual(cleanAuto({ looks: 7 }).auto, {}, 'a file’s nonsense is the default');
});

test('the week’s plan: a look goes on past your line, to one of its own', () => {
  const week = percent => ({ percent, resetsAt: '2026-12-28T05:00:00.000Z' });

  assert.match(pastLine(week(86), 85).said, /86%, past your 85% line/, 'a loop holds');
  assert.equal(pastLine(week(86), 85, true), null);
  assert.match(pastLine(week(95), 85, true).said, /past the looks’ 95% line/);
  assert.equal(pastLine(week(96), 98, true), null, 'yours, where it is higher');
  assert.equal(pastLine(week(99), null, true), null, 'no line, no hold');
  assert.equal(pastLine(null, 85, true), null, 'nor while the plan is not known');
});

// ---- a server --------------------------------------------------------------------------------------------------------

const PR = 'https://github.com/acme/widgets/pull/12';
const isoAgo = ms => new Date(Date.now() - ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
const HOUR = 3_600_000;

/** Someone's PR you asked changes on an hour ago. */
const reviewed = (more = {}) => ({
  state: 'OPEN',
  title: 'Retry declined refunds',
  author: { login: 'ana', __typename: 'User' },
  createdAt: isoAgo(5 * HOUR),
  updatedAt: isoAgo(HOUR),
  headRefOid: 'aaa1',
  headRefName: 'retry',
  viewerLatestReview: { submittedAt: isoAgo(HOUR), state: 'CHANGES_REQUESTED', commit: { oid: 'aaa1' } },
  reviews: {
    nodes: [
      {
        author: { login: 'me', __typename: 'User' },
        state: 'CHANGES_REQUESTED',
        submittedAt: isoAgo(HOUR),
        url: `${PR}#r1`,
      },
    ],
  },
  ...more,
});

const pushed = (oid, at = isoAgo(0)) => ({
  headRefOid: oid,
  pushes: {
    nodes: [
      {
        __typename: 'HeadRefForcePushedEvent',
        createdAt: at,
        actor: { login: 'ana', __typename: 'User' },
      },
    ],
  },
});

async function board({
  env = {},
  prs = { 'acme/widgets#12': reviewed() },
  prompt = `review ${PR}`,
  auto = /** @type {Record<string, any>} */ ({}),
  wait = null, // what the state file has of its wait
} = {}) {
  const dir = tmpDir('peix-waits-');
  const cwd = tmpDir('peix-waits-cwd-');
  const files = { prs: join(dir, 'prs.json'), look: join(dir, 'look') };
  const claudeDir = join(dir, 'claude');

  const { chats } = makeFixture(claudeDir, [{ cwd, title: 'Review the refunds', prompt, reply: 'Reading it.' }]);
  const gh = value => writeFileSync(files.prs, JSON.stringify(value));

  gh(prs);
  if (wait) writeFileSync(join(dir, 'state.json'), JSON.stringify({ waits: { [chats[0].id]: wait } }));

  const srv = await startTestServer({
    dir,
    claudeDir,
    fake: true,
    env: {
      FAKEGH_PRS: files.prs,
      FAKE_LOOK: files.look,
      PR_WATCH_MS: '300',
      PR_TTL_MS: '1',
      REGISTRY_POLL_MS: '300',
      WAITS_TICK_MS: '100',
      WAIT_SETTLE_MS: '300',
      ...env,
    },
  });

  const [chat] = chats;

  const put = (path, body) =>
    srv.api(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  await put('api/loops/rules', { quiet: null, usageLine: null });
  await put('api/auto', { ...auto, looks: { on: true, ...auto.looks } });

  const summary = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);
  const until = (what, test) => waitFor(async () => (one => test(one) && one)(await summary()), { what });

  const say = text =>
    appendFileSync(
      chat.file,
      `${replyLines({ id: chat.id, cwd, text, at: new Date() })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const prompts = () =>
    readFileSync(chat.file, 'utf8')
      .split('\n')
      .filter(line => line.includes('peixAIrada typed this'))
      .map(line => JSON.parse(line).message.content[0].text);

  return { srv, chat, gh, put, summary, until, say, prompts, look: text => writeFileSync(files.look, text) };
}

test('the author pushes: the board looks, says nothing of nothing new, and calls you for something', async () => {
  const { srv, chat, gh, until, say, prompts, look } = await board();

  try {
    await until('GitHub said', session => session.prs[0]?.step);
    say('Posted: 2 points, and I asked for changes.');
    const waiting = await until('it waits', session => session.wait?.sw);

    assert.deepEqual(
      { on: waiting.wait.on, pr: waiting.wait.pr, of: waiting.wait.of, sw: waiting.wait.sw, hold: waiting.wait.hold },
      { on: 'ana', pr: 'widgets#12', of: 1, sw: true, hold: null },
    );

    await srv.post(`api/sessions/${chat.id}/done`, {});
    const ticked = await until('ticked', session => session.done);

    await sleep(900); // the PR as it stood when the wait began is read

    gh({ 'acme/widgets#12': reviewed(pushed('bbb2')) });
    const quiet = await until('it looked', session => session.wait?.looked);

    assert.equal(prompts().length, 1);
    assert.deepEqual(lookIn(prompts()[0]), { words: 'check again', why: 'widgets#12: ana force-pushed' });
    assert.equal(quiet.wait.looked.why, 'widgets#12: ana force-pushed');
    assert.equal(quiet.done, true, 'the tick stands');
    assert.equal(quiet.lastReplyAt, ticked.lastReplyAt, 'no new reply');
    assert.equal(quiet.lastPrompt, ticked.lastPrompt);

    const settled = await until('its round let go', session => session.prs[0].turn?.waived && !session.alive);

    assert.ok(!settled.prs[0].held);
    assert.equal(settled.done, true, 'nor does the PR bring it back');

    const { body } = await srv.api('api/loops');

    assert.equal(body.loops.length, 3, 'its looks are no loop of yours');
    assert.equal(body.auto.looks.did, '1 look, none had something for you');
    const { runs } = (await srv.api('api/loops/looks/runs')).body;

    assert.deepEqual(
      runs.map(run => [run.chat, run.landed, run.said]),
      [[chat.id, 'nothing', 'widgets#12: ana force-pushed']],
    );

    // …and again, this time with something to decide
    look('Both points are fixed. Approve it?');
    await sleep(900);
    gh({ 'acme/widgets#12': reviewed(pushed('ccc3')) });
    const called = await until('it calls you', session => session.lastReplyAt > quiet.lastReplyAt);

    assert.equal(called.done, false, 'back on the board');
    assert.match(called.lastReply, /Approve it\?/);
    assert.equal((await until('its question stands', session => !session.wait?.looking)).wait?.due ?? false, false);
  } finally {
    await srv.stop();
  }
});

test('its switch off: the PR calls you as ever; its own words; no backlog', async () => {
  const { srv, chat, gh, put, summary, until, say, prompts } = await board();

  try {
    const old = await until('GitHub said', session => session.wait);

    assert.equal(old.wait.sw, false, 'a turn that ended before the board kept this looks at nothing');
    say('Posted: 2 points.');
    await until('it waits', session => session.wait?.sw);

    // pinned chats only: this one once it is pinned
    await put('api/auto', { looks: { only: 'pinned' } });
    assert.equal((await summary()).wait.sw, false);
    await put('api/priority', { ids: [chat.id] });
    assert.equal((await summary()).wait.sw, true);
    await put('api/auto', { looks: { only: '' } });

    let { body } = await srv.post(`api/sessions/${chat.id}/wait`, { on: false });

    assert.equal(body.wait.sw, false);
    await srv.post(`api/sessions/${chat.id}/done`, {});
    await sleep(600);
    gh({ 'acme/widgets#12': reviewed(pushed('bbb2')) });
    const back = await until('the PR brings it back', session => !session.done);

    assert.equal(back.prs[0].turn.you, true);
    await sleep(700);
    assert.equal(prompts().length, 0);

    ({ body } = await srv.post(`api/sessions/${chat.id}/wait`, { on: true, words: 'look, and rebase it' }));
    say('Still with ana.');

    gh({
      'acme/widgets#12': reviewed({
        viewerLatestReview: { submittedAt: isoAgo(0), state: 'CHANGES_REQUESTED', commit: { oid: 'bbb2' } },
        headRefOid: 'bbb2',
      }),
    });

    await until('it waits again', session => session.wait?.sw && !session.prs[0].turn?.you);
    await sleep(900);
    gh({ 'acme/widgets#12': reviewed(pushed('ccc3')) });
    await until('it looked', session => session.wait?.looked);
    assert.equal(lookIn(prompts()[0]).words, 'look, and rebase it');
    assert.ok((await summary()).wait.words, 'kept as its own');
  } finally {
    await srv.stop();
  }
});

test('a question of its own stops nothing: it looks, and is told that it still stands', async () => {
  const { srv, gh, until, say, prompts } = await board();

  try {
    await until('GitHub said', session => session.prs[0]?.step);
    say('Read it twice.\n\nShould I delete the old branch too?');
    await until('it asks, and waits', session => session.closing && session.wait?.sw);
    await sleep(900);
    gh({ 'acme/widgets#12': reviewed(pushed('bbb2')) });
    await until('it looked', session => session.wait?.looked);
    assert.equal(prompts().length, 1);
    assert.match(prompts()[0], /your question stands: “Should I delete the old branch too\?”/);
    assert.match(lookIn(prompts()[0]).why, /ana force-pushed$/, 'the page’s line has the move alone');
  } finally {
    await srv.stop();
  }
});

test('nothing is typed past a chat’s looks of the day, nor past Settings’', async () => {
  const pushes = async ({ gh }, oid) => {
    await sleep(900); // the PR as it stood when the wait began is read
    gh({ 'acme/widgets#12': reviewed(pushed(oid)) });
  };

  const held = ({ until }) =>
    until('it says why not', session => session.wait?.hold).then(session => session.wait.hold);

  // eight looks today already
  const often = await board({ wait: { day: new Date().toISOString().slice(0, 10), count: 8 } });

  try {
    await often.until('GitHub said', session => session.prs[0]?.step);
    often.say('Posted: 2 points.');
    await often.until('it waits', session => session.wait?.sw);
    await pushes(often, 'bbb2');
    assert.equal(await held(often), 'it has looked 8 times today');
    await sleep(900);
    assert.equal(often.prompts().length, 0);
  } finally {
    await often.srv.stop();
  }

  // Settings' one a day, had
  const once = await board({ auto: { looks: { perDay: 1 } } });

  try {
    await once.until('GitHub said', session => session.prs[0]?.step);
    once.say('Posted: 2 points.');
    await once.until('it waits', session => session.wait?.sw);
    await pushes(once, 'bbb2');
    await once.until('it looked', session => session.wait?.looked && !session.wait.looking && !session.alive);
    await pushes(once, 'ccc3');
    assert.equal(await held(once), '1 run today, its own cap');
    await sleep(900);
    assert.equal(once.prompts().length, 1);
  } finally {
    await once.srv.stop();
  }
});

test('a chat with a watch of its own on PRs is not woken twice for one push', async () => {
  const { srv, chat, gh, until, say, prompts } = await board({ env: { WAIT_OWN_MS: '2500' } });

  const watch = (task, description) =>
    appendFileSync(
      chat.file,
      `${toolLines({
        id: chat.id,
        cwd: chat.cwd,
        name: 'Monitor',
        input: { description, timeout_ms: 3_600_000 },
        result: `Monitor started (task ${task}, expires in 60m).`,
        at: new Date(),
      })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  try {
    await until('GitHub said', session => session.prs[0]?.step);
    assert.equal((await srv.post(`api/sessions/${chat.id}/terminal`, { cols: 90, rows: 24 })).status, 201);
    await until('its claude', session => session.alive);
    watch('mown01', 'widgets PR pushes, replies and reviews');
    say('Posted: 2 points. I watch it.');
    await until('it keeps going, by its own watch', session => session.keep?.on && session.keep.watch);
    await sleep(900);
    gh({ 'acme/widgets#12': reviewed(pushed('bbb2')) });
    await until('the push read', session => session.keep?.due);
    await sleep(900);
    assert.equal(prompts().length, 0, 'the watch has its chance');
    await until('it never woke the chat: the board looks', session => session.keep?.rounds.at(-1)?.by === 'look');
    assert.equal(prompts().length, 1);
  } finally {
    for (const term of await srv.terminals().catch(() => [])) {
      await srv.api(`api/terminals/${term.id}`, { method: 'DELETE' });
    }

    await srv.stop();
  }
});

/** The PR alerts the board sends from here on, till `stop`. */
async function prAlerts({ url, key }) {
  const res = await fetch(`${url}events?key=${key}`);
  const reader = res.body.getReader();
  let text = '';

  const read = async () => {
    for (;;) {
      const { value, done } = await reader.read();

      if (done) return;
      text += new TextDecoder().decode(value);
    }
  };

  read().catch(() => {}); // the server stops under it
  await waitFor(() => text.includes('event: snapshot'), { what: 'the page’s stream' });

  return {
    all: () =>
      [...text.matchAll(/^event: alert\ndata: (.*)$/gm)]
        .map(match => JSON.parse(match[1]))
        .filter(one => one.kind === 'pr'),
    stop: () => reader.cancel().catch(() => {}),
  };
}

test('many PRs are one wait; paused, it gives the move back to you', async () => {
  const others = Object.fromEntries([13, 14].map(number => [`acme/widgets#${number}`, reviewed()]));
  const all = { 'acme/widgets#12': reviewed(), ...others };

  const { srv, chat, gh, put, until, say, prompts } = await board({
    prs: all,
    prompt: `review ${PR} and ${PR.replace('12', '13')} and ${PR.replace('12', '14')}`,
  });

  try {
    await until('GitHub said', session => session.prs.length === 3 && session.prs.every(pr => pr.step));
    say('All three reviewed.');
    const waiting = await until('it waits', session => session.wait?.sw);

    assert.equal(waiting.wait.of, 3);
    await sleep(900);
    gh({ ...all, 'acme/widgets#12': reviewed(pushed('b2')), 'acme/widgets#14': reviewed(pushed('b4')) });
    await until('it looked', session => session.wait?.looked);
    assert.equal(prompts().length, 1, 'one look for both');
    assert.match(prompts()[0], /typed this: 2 of 3 PRs moved\. /);
    assert.match(prompts()[0], /widgets#12: ana force-pushed/);
    assert.ok(!prompts()[0].includes('widgets#13'), 'nothing of the one that did not');
    assert.match(prompts()[0], /Say only what changed\./);

    await put('api/loops/rules', { paused: true });
    await until('its claude gone', session => !session.alive);
    await sleep(900);
    await srv.post(`api/sessions/${chat.id}/done`, {});
    const heard = await prAlerts(srv);

    gh({ ...all, 'acme/widgets#12': reviewed(pushed('b2')), 'acme/widgets#13': reviewed(pushed('b3')) });
    const held = await until('it says why not', session => session.wait?.hold);

    assert.match(held.wait.hold, /paused/);

    assert.equal(
      (await until('and calls you', session => !session.done)).prs.some(pr => pr.held),
      false,
    );

    assert.equal(prompts().length, 1);
    await sleep(1500);

    assert.deepEqual(
      heard.all().map(one => one.heading),
      ['Review · widgets#13'],
      'once, as it moves: not again once it has settled',
    );

    heard.stop();
  } finally {
    await srv.stop();
  }
});

test(
  'the ⏎ waits for the words to stand in the prompt, and one that never could is said',
  { timeout: 60_000 },
  async () => {
    const claudeDir = tmpDir('peix-held-');

    const {
      chats: [chat],
    } = makeFixture(claudeDir, [{ cwd: tmpDir('peix-held-cwd-'), title: 'One', prompt: 'a', reply: 'Shall I?' }]);

    const srv = await startTestServer({ claudeDir, fake: true, env: { REGISTRY_POLL_MS: '300' } });
    const summary = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);
    const words = 'yes, push it as it stands\n\nand say in the PR why the retry goes'; // read in one go with its ⏎, a paste

    const say = async (text, heldMs) => {
      const { live, lastReplyAt } = await summary();

      process.kill(live.pid, 'SIGSTOP');
      const answer = srv.post(`api/sessions/${chat.id}/say`, { text, at: lastReplyAt });

      await sleep(heldMs);
      process.kill(live.pid, 'SIGCONT');
      return answer;
    };

    try {
      assert.equal((await srv.post(`api/sessions/${chat.id}/terminal`, { cols: 90, rows: 24 })).status, 201);

      await waitFor(async () => (one => one.alive && one.live.status === 'idle')(await summary()), {
        what: 'its claude',
      });

      await sleep(500);

      const went = await say(words, 700);

      assert.equal(went.status, 200, JSON.stringify(went.body));
      await waitFor(async () => (await summary()).lastPrompt?.startsWith('yes, push it'), { what: 'the words, sent' });
      await waitFor(async () => (await summary()).status === 'idle', { what: 'its answer' });

      const lost = await say(`${words}, again`, 3500);

      assert.equal(lost.status, 409);
      assert.match(lost.body.error, /typed, not sent/);

      // it stands in the prompt now: yours, no other words go over it; the same again go, once
      await sleep(500);
      assert.match((await say('go on', 0)).body.error, /draft of yours/);
      assert.equal((await say(`${words}, again`, 0)).status, 200);
      await waitFor(async () => (await summary()).lastPrompt?.endsWith('again'), { what: 'the same words, sent' });
      assert.equal((await summary()).lastPrompt.match(/push it/g).length, 1);
      await waitFor(async () => (await summary()).status === 'idle', { what: 'its answer' });

      // words of the board's own are taken out for the next ones, and typed no second time while it is held up
      const own = typedText('check again\nand rebase', 'widgets#12: ana pushed');
      const { live, lastReplyAt } = await summary();
      const tell = text => srv.post(`api/sessions/${chat.id}/say`, { text, at: lastReplyAt });

      process.kill(live.pid, 'SIGSTOP');
      const held = await tell(own).finally(() => sleep(100));
      const still = await tell(own);

      process.kill(live.pid, 'SIGCONT');
      assert.match(held.body.error, /typed, not sent/);
      assert.match(still.body.error, /the board typed last is still in it/);
      await sleep(500);
      assert.equal((await tell('go on')).status, 200);
      await waitFor(async () => (await summary()).lastPrompt === 'go on', { what: 'the next words, alone' });
    } finally {
      for (const term of await srv.terminals().catch(() => [])) {
        await srv.api(`api/terminals/${term.id}`, { method: 'DELETE' });
      }

      await srv.stop();
    }
  },
);

test('an answer to a chat whose claude is starting waits for its prompt; of two at once the first goes', async () => {
  const claudeDir = tmpDir('peix-boot-');
  const cwd = tmpDir('peix-boot-cwd-');

  const { chats } = makeFixture(
    claudeDir,
    ['opened', 'opening', 'closed'].map(title => ({ cwd, title, prompt: 'a', reply: 'Shall I?' })),
  );

  const [opened, opening, closed] = chats;
  const srv = await startTestServer({ claudeDir, fake: true, env: { FAKE_BOOT_MS: '1500', REGISTRY_POLL_MS: '300' } });
  const summary = async ({ id }) => (await srv.api('api/sessions')).body.sessions.find(session => session.id === id);

  const at = new Map(
    await Promise.all(chats.map(async chat => /** @type {const} */ ([chat, (await summary(chat)).lastReplyAt]))),
  );

  const say = (chat, text) => srv.post(`api/sessions/${chat.id}/say`, { text, at: at.get(chat) });
  const open = chat => srv.post(`api/sessions/${chat.id}/terminal`, { cols: 90, rows: 24 });

  const hears = (chat, text) =>
    waitFor(async () => (one => one.lastPrompt === text && one.status === 'idle')(await summary(chat)), {
      what: `“${text}” in the chat`,
    });

  try {
    await open(opened);

    const [, early, [first, second]] = await Promise.all([
      open(opening),
      sleep(10).then(() => say(opening, 'yes, early')),
      Promise.all([say(closed, 'yes'), say(closed, 'no, leave it')]),
      say(opened, 'yes, go').then(said => assert.equal(said.status, 200, JSON.stringify(said.body))),
    ]);

    assert.equal(early.status, 200, JSON.stringify(early.body));
    assert.deepEqual([first.status, second.status], [200, 409]);
    assert.match(second.body.error, /another answer/);
    await hears(opened, 'yes, go');
    await hears(opening, 'yes, early');
    await hears(closed, 'yes');
  } finally {
    for (const term of await srv.terminals().catch(() => [])) {
      await srv.api(`api/terminals/${term.id}`, { method: 'DELETE' });
    }

    await srv.stop();
  }
});
