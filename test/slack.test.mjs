// Slack in the board (2026-12-24): what the connector answered, read back into messages (server/slack/read.mjs), and a
// chat's threads off its transcript (server/slack/threads.mjs) — said to a page only while the setup has Slack on.
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ON_MAC, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { searchSaid, threadSaid, tsOf } from '../scripts/fakes/slackwords.mjs';
import { makeFixture, replyLines, toolLines } from '../scripts/fixture.mjs';
import { permalink, plainSlack, readSearch, readThread, slackLinks } from '../server/slack/read.mjs';
import { joinThreads } from '../server/slack/threads.mjs';

const at = minutes => new Date(Date.UTC(2026, 11, 23, 10, minutes));
const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };
const READ = 'mcp__claude_ai_Slack__slack_read_thread';

const thread = [
  { who: 'Noor Haddad', at: at(0), text: 'Refund stuck since *Friday*\nsee <https://acme.example/r/1|the refund>' },
  { who: 'Ana Prado', at: at(4), text: 'Looking' },
  { who: 'Noor Haddad', at: at(9), text: 'Thanks, `acme/widgets#12` may be why' },
];

const link = permalink('acme', place.id, tsOf(at(0)));

test('a permalink, its message and its thread', () => {
  const inside = `${link}?thread_ts=${tsOf(at(0))}&cid=${place.id}`;
  const [first, second, ...more] = slackLinks(`check ${link}, and (${inside}). ${link}`);

  assert.deepEqual(
    [first.ws, first.channel, first.ts, first.thread, first.url],
    ['acme', place.id, tsOf(at(0)), tsOf(at(0)), link],
  );

  assert.equal(second.key, first.key, 'the same thread by either address');
  assert.equal(second.url, inside);
  assert.equal(more.length, 0, 'said twice, one link');
  assert.deepEqual(slackLinks('https://acme.slack.com/archives/C1/p12 and https://acme.example/archives/x'), []);
});

test('a thread read whole: who, when and the words, less what Slack says about them', () => {
  const read = readThread(threadSaid(thread, { place }), { channel_id: place.id });

  assert.deepEqual(read.place, place);
  assert.equal(read.count, 2);

  assert.deepEqual(
    read.messages.map(message => message.who),
    ['Noor Haddad', 'Ana Prado', 'Noor Haddad'],
  );

  assert.equal(read.messages[0].text, thread[0].text, 'no address, no "Thread: 2 replies"');
  assert.equal(read.messages[1].at, at(4).toISOString());
  assert.doesNotMatch(JSON.stringify(read), /@acme\.example/, 'no email kept');
});

test('a thread read short: the words and who, with no times', () => {
  const read = readThread(threadSaid(thread, { place, concise: true }), {});

  assert.deepEqual([read.count, read.messages.length, read.messages[0].who], [2, 3, 'Noor Haddad']);
  assert.equal(read.messages[1].text, 'Looking');
  assert.equal(read.messages[1].ts, undefined);
  assert.equal(readThread(threadSaid(thread.slice(0, 1), { concise: true }), {}).count, 0);
});

test('an error, or a shape nobody knows, is nothing', () => {
  for (const text of ['slack_read_thread: thread_not_found', '{"messages":"hello"}', '{"messages":3}', '[]', '']) {
    assert.equal(readThread(text), null, text);
    assert.deepEqual(readSearch(text), []);
  }
});

test('a search: each message with its link’s own channel and thread, bots told apart', () => {
  const found = readSearch(
    searchSaid([
      { ...thread[1], place, thread: tsOf(at(0)) },
      { who: 'Builds', id: 'U00', bot: true, at: at(5), text: 'main is green', place },
    ]),
  );

  assert.deepEqual(
    [found[0].who, found[0].thread, found[0].channel, found[0].bot],
    ['Ana Prado', tsOf(at(0)), place.id, false],
  );

  assert.deepEqual([found[1].who, found[1].bot, found[1].text], ['Builds', true, 'main is green']);
});

test('a message in plain words', () => {
  assert.equal(plainSlack(thread[0].text), 'Refund stuck since Friday see the refund');
  assert.equal(plainSlack('<@U123|ana> a &lt;b&gt; _now_ <!here>'), 'ana a <b> now @here');
  assert.equal(plainSlack('abcdef', 4), 'abc…');
});

test('a later part read joins the thread, and a short reading never takes its times', () => {
  const whole = readThread(threadSaid(thread.slice(0, 2), { place }));

  const later = readThread(threadSaid([thread[0], thread[2]], { place }), { oldest: tsOf(at(5)) });
  const joined = joinThreads(whole, later);

  assert.deepEqual(
    joined.messages.map(message => message.text.slice(0, 7)),
    ['Refund ', 'Looking', 'Thanks,'],
  );

  assert.equal(joined.count, 2);
  assert.ok(!joined.part);

  assert.equal(
    joinThreads(joined, readThread(threadSaid(thread, { concise: true }))).messages[0].at,
    at(0).toISOString(),
  );
});

test('a chat’s thread: said while Slack is on, unfolded by its key', async ctx => {
  const dir = tmpDir();
  const claudeDir = `${dir}/claude`;

  const {
    chats: [chat, plain],
  } = makeFixture(claudeDir, [
    { cwd: dir, title: 'Refunds', prompt: `check ${link}`, reply: 'On it' },
    { cwd: dir, title: 'Another', prompt: 'hello', reply: `see ${link}` },
  ]);

  const read = toolLines({
    id: chat.id,
    cwd: dir,
    name: READ,
    input: { channel_id: place.id, message_ts: tsOf(at(0)) },
    result: threadSaid(thread, { place }),
  });

  appendFileSync(chat.file, `${read.map(line => JSON.stringify(line)).join('\n')}\n`);
  const srv = await startTestServer({ claudeDir });

  ctx.after(() => srv.stop());

  const put = async setup =>
    (
      await srv.api('api/config', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(setup),
      })
    ).status;

  const of = async id => {
    const { body } = await srv.api('api/sessions');

    assert.ok(body.sessions, JSON.stringify(body).slice(0, 600));
    return body.sessions.find(session => session.id === id);
  };

  const key = `${place.id}:${tsOf(at(0))}`;
  const ask = () => srv.api(`api/slack/thread?chat=${chat.id}&key=${key}`);

  assert.equal((await of(chat.id)).slack, undefined, 'off at first');
  assert.equal((await ask()).status, 409);

  assert.equal(await put({ slack: {} }), 200);
  const [said] = (await of(chat.id)).slack;

  assert.deepEqual(
    [said.key, said.title, said.who, said.count, said.name, said.from],
    [key, 'Refund stuck since Friday see the refund', 'Noor Haddad', 2, 'payments', true],
  );

  assert.equal((await of(plain.id)).slack, undefined, 'a link only Claude wrote is not a thread of yours');
  const { body } = await ask();

  assert.equal(body.thread.messages.length, 3);
  assert.equal((await srv.api(`api/slack/thread?chat=${chat.id}&key=C0PAYMENTS1:1.2`)).status, 404);

  // read again, later: the row's count follows
  const more = toolLines({
    id: chat.id,
    cwd: dir,
    name: READ,
    input: { channel_id: place.id, message_ts: tsOf(at(0)), oldest: tsOf(at(10)) },
    result: threadSaid([thread[0], { who: 'Ana Prado', at: at(12), text: 'Fixed' }], { place }),
  });

  appendFileSync(chat.file, `${more.map(line => JSON.stringify(line)).join('\n')}\n`);
  await waitFor(async () => (await of(chat.id)).slack[0].count === 3, { what: 'the answer read later' });

  assert.equal(await put({ slack: null }), 200);
  assert.equal((await of(chat.id)).slack, undefined);
});

test('the chats that name a thread, whatever the board read of them', async ctx => {
  const dir = tmpDir();
  const claudeDir = `${dir}/claude`;
  const filler = 'filler '.repeat(3000);
  const reply = permalink('acme', place.id, tsOf(at(4)), tsOf(at(0)));

  const inMiddle = words => id => [
    ...replyLines({ id, cwd: dir, text: filler, at: at(0) }),
    ...replyLines({ id, cwd: dir, text: words, at: at(0) }),
    ...replyLines({ id, cwd: dir, text: filler, at: at(0) }),
  ];

  const {
    chats: [first, inside],
  } = makeFixture(claudeDir, [
    { cwd: dir, title: 'Its first message', lines: inMiddle(`From ${link}.`) },
    { cwd: dir, title: 'A reply in it', lines: inMiddle(`From ${reply}.`) },
    { cwd: dir, title: 'Another thread', lines: inMiddle(`From ${permalink('acme', place.id, tsOf(at(5)))}.`) },
    { cwd: dir, title: 'Another channel', lines: inMiddle(`From ${permalink('acme', 'C0OTHER0001', tsOf(at(0)))}.`) },
  ]);

  const srv = await startTestServer({ claudeDir, env: { TAIL_BYTES: '2000', HEAD_BYTES: '200' } });

  ctx.after(() => srv.stop());
  const named = await srv.api(`api/named?slack=${place.id}:${tsOf(at(0))}`);

  assert.deepEqual(named.body.ids.sort(), [first.id, inside.id].sort());
  assert.equal((await srv.api('api/named?slack=C1:2')).status, 400);
});

test('a link opened in Slack’s app: a message’s own, and nothing else', ON_MAC, async ctx => {
  const srv = await startTestServer({});

  ctx.after(() => srv.stop());

  const opened = () =>
    readFileSync(srv.env.FAKE_MACOPEN_LOG, 'utf8')
      .trim()
      .split('\n')
      .map(line => JSON.parse(line));

  const headers = { 'content-type': 'application/json' };

  const open = (url, team) =>
    srv.api('api/slack/open', { method: 'POST', headers, body: JSON.stringify({ url, team }) });

  // its own scheme: given a permalink, the app only comes to the front
  const address = parts => ['-a', 'Slack', `slack://channel?${new URLSearchParams(parts)}`];
  const root = tsOf(at(0));
  const reply = tsOf(at(4));

  assert.equal((await open(link)).status, 409, 'off');
  await srv.api('api/config', { method: 'PUT', headers, body: JSON.stringify({ slack: {} }) });

  for (const url of ['file:///etc/passwd', `${link} -g`, `x${link}`, 'https://acme.slack.com/', '--args']) {
    assert.equal((await open(url)).status, 400, url);
  }

  assert.equal((await open(link)).status, 200);
  assert.equal((await open(permalink('acme', place.id, reply, root), 'T0ACME0001')).status, 200);
  assert.equal((await open(`https://acme.slack.com/archives/${place.id}`, 'T0&id=x')).status, 200);

  assert.deepEqual(opened(), [
    address({ id: place.id, message: root, thread_ts: root }),
    address({ team: 'T0ACME0001', id: place.id, message: reply, thread_ts: root }),
    address({ id: place.id }),
  ]);

  writeFileSync(`${srv.env.FAKE_MACOPEN_LOG}.no`, '');
  const none = await open(link);

  assert.equal(none.status, 502);
  assert.match(none.body.error, /Unable to find application named 'Slack'/);
});

test('a draft: its box’s words, sent once at your press to where it goes, and what became of it', async ctx => {
  const dir = tmpDir();
  const claudeDir = `${dir}/claude`;
  const plan = `${dir}/plan.json`;
  const log = `${dir}/loop.log`;
  const DRAFT = 'mcp__claude_ai_Slack__slack_send_message_draft';
  const SEND = 'mcp__claude_ai_Slack__slack_send_message';

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [{ cwd: dir, title: 'Refunds', prompt: `check ${link}`, reply: 'On it' }]);

  const tell = (name, input, result) => {
    const lines = toolLines({ id: chat.id, cwd: dir, name, input, result });

    appendFileSync(chat.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
    return lines[0].message.content[0].id;
  };

  const goesTo = { channel_id: place.id, thread_ts: tsOf(at(0)) };

  const took = JSON.stringify({
    channel_link: `https://acme.slack.com/archives/${place.id}`,
    channel_info: { channel_id: place.id, name: 'payments', is_dm: false },
  });

  const first = tell(DRAFT, { ...goesTo, message: 'fixed' }, took);
  const second = tell(DRAFT, { ...goesTo, message: 'fixed *now*' }, took);
  const alone = tell(DRAFT, { channel_id: 'C0GENERAL11', message: 'hello all' }, 'draft_already_exists');

  writeFileSync(plan, '[]');

  const srv = await startTestServer({
    claudeDir,
    env: {
      LOOP_BIN: fileURLToPath(new URL('../scripts/fakes/fakeloop.mjs', import.meta.url)),
      FAKELOOP_LOG: log,
      FAKELOOP_PLAN: plan,
    },
  });

  ctx.after(() => srv.stop());

  const ask = (path, method, body) =>
    srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const drafts = async () => (await srv.api('api/sessions')).body.sessions[0].slackDrafts;
  const of = async id => (await drafts()).find(draft => draft.id === id);
  const send = (draft, text) => ask('api/slack/send', 'POST', { chat: chat.id, draft, text });
  const answered = `https://acme.slack.com/archives/${place.id}/p1798020000000100?thread_ts=${tsOf(at(0))}&cid=${place.id}`;

  /** What the small claude does with one call, and what the tool says to it. */
  const plays = (input, result, more = {}) =>
    writeFileSync(
      plan,
      JSON.stringify([
        { match: 'slack_send_message', answer: { sent: true }, calls: [{ name: SEND, input, result }], ...more },
      ]),
    );

  assert.equal(await drafts(), undefined, 'off at first');
  assert.equal((await send(second, 'fixed')).status, 409);
  assert.equal((await ask('api/config', 'PUT', { slack: {} })).status, 200);

  assert.deepEqual(
    (await drafts()).map(draft => [draft.id, draft.name, draft.words, !!draft.old, !!draft.lost, draft.url]),
    [
      [first, 'payments', 'fixed', true, false, link],
      [second, 'payments', 'fixed now', false, false, link],
      [alone, '', 'hello all', false, true, 'https://acme.slack.com/archives/C0GENERAL11'],
    ],
  );

  assert.equal((await srv.api(`api/slack/draft?chat=${chat.id}&draft=${second}`)).body.text, 'fixed *now*');
  assert.ok(Date.now() - Date.parse((await of(second)).at) < 60_000, 'when it was drafted');

  // its line under the drawer put away: that one's alone, and kept
  assert.equal((await ask('api/slack/away', 'POST', { chat: chat.id, draft: 'toolu_none' })).status, 404);
  assert.equal((await ask('api/slack/away', 'POST', { chat: chat.id, draft: first })).status, 200);
  assert.deepEqual([(await of(first)).away, (await of(second)).away], [true, undefined]);
  assert.ok(JSON.parse(readFileSync(`${srv.dir}/state.json`, 'utf8')).slack.away[first], 'over a restart');
  assert.equal((await send('toolu_none', 'hi')).status, 404);
  assert.equal((await send(second, '  ')).status, 400);
  assert.equal((await send(second, 'x'.repeat(5000))).status, 400);

  // its claude strays: other words are refused by the gate, and nothing was sent
  plays({ ...goesTo, message: 'something else' }, JSON.stringify({ message_link: answered }));
  const strayed = await send(second, 'fixed, by hand');

  assert.equal(strayed.status, 502);
  assert.match(strayed.body.error, /^Not sent/);
  assert.match((await of(second)).error, /^Not sent/);

  // the call was made and nothing came back: said as it is, never as unsent
  plays({ ...goesTo, message: 'fixed, by hand' }, null);
  assert.match((await send(second, 'fixed, by hand')).body.error, /may have gone.*Look in Slack/);
  assert.equal((await of(second)).maybe, true);

  // sent: read off the tool's answer, its own words and place whatever its claude says
  plays({ ...goesTo, message: 'fixed, by hand' }, JSON.stringify({ message_link: answered }));
  const { status, body } = await send(second, 'fixed, by hand');

  assert.deepEqual([status, body.link], [200, answered]);
  assert.equal((await of(second)).sent.link, answered);
  assert.equal((await send(second, 'fixed, by hand')).status, 409, 'once');

  const [args] = readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .slice(-1)
    .map(line => JSON.parse(line));

  assert.ok(args.includes('--no-session-persistence'), 'no chat of it is kept');
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, 3, 'a refused press starts nothing');
  assert.doesNotMatch(readFileSync(`${srv.dir}/state.json`, 'utf8'), /by hand|fixed/, 'its words are not kept');

  // one its own Claude sent is ended too
  const third = tell(DRAFT, { channel_id: 'C0GENERAL11', message: 'hello again' }, took);

  tell(
    SEND,
    { channel_id: 'C0GENERAL11', message: 'hello again' },
    JSON.stringify({ message_link: 'https://acme.slack.com/archives/C0GENERAL11/p1798020000000200' }),
  );

  await waitFor(async () => (await of(third))?.sent?.by === 'claude', { what: 'the one its Claude sent' });

  // one with files says so, and is Slack's to send: the connector would leave them out
  const files = ['F0ONE000001', 'F0TWO000002'];
  const shot = tell(DRAFT, { ...goesTo, message: 'here is the screenshot', file_ids: files }, took);

  await waitFor(() => of(shot), { what: 'the draft with files' });
  assert.deepEqual([(await of(shot)).files, (await of(third)).files], [2, undefined]);
  const soFar = readFileSync(log, 'utf8');
  const refused = await send(shot, 'here is the screenshot');

  assert.deepEqual(
    [refused.status, refused.body.error],
    [409, 'it goes with 2 files, which only Slack can send: open it there'],
  );

  assert.equal(readFileSync(log, 'utf8'), soFar, 'no claude was asked');

  // the server starting again once the call is made: its claude goes on, and the draft is never said to be unsent
  const kept = () => JSON.parse(readFileSync(`${srv.dir}/state.json`, 'utf8')).slack.maybe;
  const runs = () => readFileSync(log, 'utf8').trim().split('\n').length;
  const before = runs();

  assert.deepEqual(kept(), {}, 'a send whose end is known leaves no mark');
  plays({ ...goesTo, message: 'fixed' }, JSON.stringify({ message_link: answered }), { ms: 3000 });
  const cut = send(first, 'fixed').catch(() => null);

  await waitFor(() => runs() === before + 1, { what: 'its claude' });
  await srv.restart();
  await cut;
  await waitFor(async () => (await of(first))?.maybe, { what: 'the draft again' });
  assert.match((await of(first)).error, /^It may have gone.*Look in Slack/);
  await srv.restart();
  await waitFor(async () => (await of(first))?.maybe, { what: 'said so after another restart too' });
  assert.equal(runs(), before + 1, 'never sent again by itself');

  // pressed again, knowing: one that did not go leaves the first as it was, one that did ends it
  plays({ ...goesTo, message: 'something else' }, '{}');
  assert.equal((await send(first, 'fixed')).body.maybe, true);
  assert.deepEqual(Object.keys(kept()), [first]);
  plays({ ...goesTo, message: 'fixed' }, JSON.stringify({ message_link: answered }));
  assert.equal((await send(first, 'fixed')).status, 200);
  assert.deepEqual([(await of(first)).sent.link, kept()], [answered, {}]);

  // an answer of your own in a thread the chat has: there and nowhere else, its words kept nowhere
  const key = `${place.id}:${tsOf(at(0))}`;
  const answer = (where, text) => ask('api/slack/answer', 'POST', { chat: chat.id, key: where, text });
  const answers = async () => (await srv.api('api/sessions')).body.sessions[0].slackAnswers;
  const ran = runs();

  assert.equal((await answer(`C0GENERAL11:${tsOf(at(0))}`, 'on it')).status, 404, 'a thread it does not have');
  assert.equal((await answer(key, ' ')).status, 400);
  assert.equal(runs(), ran, 'nothing started');
  assert.equal(await answers(), undefined);

  plays({ ...goesTo, message: 'something else' }, '{}');
  assert.match((await answer(key, 'on it')).body.error, /^Not sent/);

  assert.deepEqual(
    (await answers()).map(({ key: where, error, maybe }) => [where, /^Not sent/.test(error), maybe]),
    [[key, true, undefined]],
  );

  plays({ ...goesTo, message: 'on it' }, null);
  assert.equal((await answer(key, 'on it')).body.maybe, true);
  await srv.restart();
  await waitFor(async () => (await answers())?.[0].maybe, { what: 'said to maybe have gone after a restart' });

  plays({ ...goesTo, message: 'on it' }, JSON.stringify({ message_link: answered }));

  assert.deepEqual(
    [(await answer(key, 'on it')).body.link, (await answers())[0].sent.link, kept()],
    [answered, answered, {}],
  );

  assert.doesNotMatch(readFileSync(`${srv.dir}/state.json`, 'utf8'), /on it/, 'its words are not kept');
});
