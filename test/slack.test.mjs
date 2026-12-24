// Slack in the board (2026-12-24): what the connector answered, read back into messages (server/slack/read.mjs), and a
// chat's threads off its transcript (server/slack/threads.mjs) — said to a page only while the setup has Slack on.
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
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

test('a link opened in Slack’s app: a message’s own, and nothing else', async ctx => {
  const srv = await startTestServer({});

  ctx.after(() => srv.stop());

  const opened = () =>
    readFileSync(srv.env.FAKE_MACOPEN_LOG, 'utf8')
      .trim()
      .split('\n')
      .map(line => JSON.parse(line));

  const headers = { 'content-type': 'application/json' };
  const open = url => srv.api('api/slack/open', { method: 'POST', headers, body: JSON.stringify({ url }) });

  assert.equal((await open(link)).status, 409, 'off');
  await srv.api('api/config', { method: 'PUT', headers, body: JSON.stringify({ slack: {} }) });

  for (const url of ['file:///etc/passwd', `${link} -g`, `x${link}`, 'https://acme.slack.com/', '--args']) {
    assert.equal((await open(url)).status, 400, url);
  }

  assert.equal((await open(link)).status, 200);
  assert.deepEqual(opened(), [['-a', 'Slack', link]]);

  writeFileSync(`${srv.env.FAKE_MACOPEN_LOG}.no`, '');
  const none = await open(link);

  assert.equal(none.status, 502);
  assert.match(none.body.error, /Unable to find application named 'Slack'/);
});
