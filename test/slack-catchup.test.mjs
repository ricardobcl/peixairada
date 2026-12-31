// Home's Slack catch-up (2026-12-24, server/slack/catchup.mjs): the rows a small claude sorted, held against what Slack
// itself answered it — a row stands on a message found, its link the board's own —, and what is done left out: its PR
// settled, you wrote after it, its chat ticked.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { searchSaid, threadSaid, tsOf } from '../scripts/fakes/slackwords.mjs';
import { makeFixture } from '../scripts/fixture.mjs';
import { answered, haikuOf, heldBy } from '../server/slack/catchup.mjs';
import { permalink } from '../server/slack/read.mjs';

const SEARCH = 'mcp__claude_ai_Slack__slack_search_public_and_private';
const now = Date.now();
const at = minutes => new Date(now - minutes * 60_000);
const payments = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };
const direct = { id: 'D0ANAPRADO1', kind: 'dm', name: 'Ana Prado' };
const me = { who: 'Sam Reis', id: 'U0SAMREIS1' };

const pr = number => `https://github.com/acme/widgets/pull/${number}`;
const said = (who, minutes, text, place = payments, more = {}) => ({ who, at: at(minutes), text, place, ...more });
const linkOf = message => permalink('acme', message.place.id, tsOf(message.at), message.thread || null);

const merged = said('Noor Haddad', 50, `can you review ${pr(1)}?`);
const open = said('Ana Prado', 45, `<@${me.id}> can you review ${pr(2)}?`);
const approved = said('Noor Haddad', 40, `review ${pr(3)} please`);
const caused = said('Noor Haddad', 35, `${pr(1)} broke the refunds, can you look?`);
const asked = said('Ana Prado', 30, 'is the `widgets` limit 10 or 20?', direct);
const settled = said('Ana Prado', 28, 'which env is it on?', payments);
const bot = said('Deploys', 20, 'widgets deployed', payments, { bot: true });
const news = said('Noor Haddad', 10, 'we ship on Friday');
const own = said(me.who, 25, 'staging', payments, { ...me, thread: tsOf(settled.at) });

const call = (name, input, result, failed = false) => ({ name, input, result, failed });
const row = (message, kind, wants, what) => ({ kind, wants, what, link: linkOf(message) });

test('what was found, and who you are: whoever wrote what from:me found', () => {
  const { held, me: id } = heldBy([
    { name: SEARCH, input: { query: 'to:me' }, text: searchSaid([open, asked]), failed: false },
    { name: SEARCH, input: { query: 'from:me' }, text: searchSaid([own], 'from:me'), failed: false },
    { name: SEARCH, input: { query: 'to:me' }, text: 'ratelimited', failed: true },
    {
      name: 'mcp__claude_ai_Slack__slack_read_thread',
      input: { channel_id: payments.id, message_ts: tsOf(settled.at) },
      text: threadSaid([settled, own], { place: payments }),
      failed: false,
    },
  ]);

  assert.equal(id, me.id);

  assert.deepEqual(
    [...held.keys()].sort(),
    [
      `${payments.id}:${tsOf(open.at)}`,
      `${payments.id}:${tsOf(settled.at)}`,
      `${payments.id}:${tsOf(own.at)}`,
      `${direct.id}:${tsOf(asked.at)}`,
    ].sort(),
  );
});

test('answered: after it in its thread, or after it in the direct message', () => {
  const message = { channel: 'C0PAYMENTS1', ts: '10.0', thread: '10.0' };
  const mine = (channel, ts, thread = ts) => [{ channel, ts, thread }];

  assert.equal(answered(message, mine('C0PAYMENTS1', '11.0', '10.0')), true);
  assert.equal(answered(message, mine('C0PAYMENTS1', '11.0')), false, 'said beside it, not to it');
  assert.equal(answered(message, mine('C0PAYMENTS1', '9.0', '10.0')), false);
  assert.equal(answered({ ...message, channel: 'D0ANAPRADO1' }, mine('D0ANAPRADO1', '11.0')), true);
});

test('a haiku is three short lines, no address', () => {
  assert.equal(haikuOf('one / two / three / four'), 'one\ntwo\nthree');
  assert.equal(haikuOf('one\n\ntwo https://acme.example/x\nthree'), 'one\ntwo\nthree');
  assert.equal(haikuOf(null), '');
});

test('a look: its rows checked, what is done left out with why, and when you looked kept alone', async ctx => {
  const dir = tmpDir();
  const claudeDir = `${dir}/claude`;
  const looks = `${dir}/looks.json`;
  const log = `${dir}/reader.log`;
  const prs = `${dir}/prs.json`;

  mkdirSync(`${dir}/roots/widgets/.git`, { recursive: true });
  writeFileSync(`${dir}/roots/widgets/.git/config`, '[remote "origin"]\n\turl = https://github.com/acme/widgets.git\n');

  makeFixture(claudeDir, [{ cwd: dir, title: 'Another', prompt: 'hello', reply: 'hi' }]);

  writeFileSync(
    prs,
    JSON.stringify({
      'acme/widgets#1': { state: 'MERGED', title: 'Retry' },
      'acme/widgets#2': { state: 'OPEN', title: 'Limit' },
      'acme/widgets#3': { state: 'OPEN', title: 'Queue', reviewDecision: 'APPROVED' },
    }),
  );

  const answer = {
    items: [
      row(merged, 'waits_on_you', 'review', 'a review of the retry'),
      row(open, 'waits_on_you', 'review', 'a review of the limit https://evil.example/x'),
      row(approved, 'waits_on_you', 'review', 'a review of the queue'),
      row(caused, 'waits_on_you', 'other', 'the refunds broke after the merge'),
      row(asked, 'asks_you', 'answer', 'whether the limit is 10 or 20'),
      row(asked, 'good_to_know', 'other', 'the same thread again'),
      row(settled, 'asks_you', 'answer', 'which env'),
      row(bot, 'good_to_know', 'other', 'a deploy'),
      row(news, 'good_to_know', 'other', 'the ship date'),
      {
        kind: 'waits_on_you',
        wants: 'other',
        what: 'made up',
        link: `https://acme.slack.com/archives/C0NOWHERE11/p1798020000000100`,
      },
      { kind: 'waits_on_you', wants: 'other', what: 'elsewhere', link: 'https://evil.example/archives/C0PAYMENTS1/p1' },
    ],
    haiku: 'three doors left ajar\na question waits by the sea\nfriday sails for all',
  };

  const calls = [
    call(SEARCH, { query: 'to:me' }, searchSaid([merged, open, approved, caused, asked, settled, bot, news])),
    call(SEARCH, { query: 'from:me' }, searchSaid([own], 'from:me')),
  ];

  const play = look => writeFileSync(looks, JSON.stringify({ looks: [{ match: 'catch-up', ...look }] }));

  play({ answer, calls });

  const srv = await startTestServer({
    claudeDir,
    env: {
      READER_BIN: fileURLToPath(new URL('../scripts/fakes/fakereader.mjs', import.meta.url)),
      FAKEREADER_FILE: looks,
      FAKEREADER_LOG: log,
      FAKEGH_PRS: prs,
    },
  });

  ctx.after(() => srv.stop());

  const ask = (path, method, body) =>
    srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  assert.equal((await ask('api/slack/catchup', 'POST', { range: 'hour' })).status, 409, 'off at first');

  assert.equal(
    (await ask('api/config', 'PUT', { slack: {}, roots: [{ dir: `${dir}/roots`, org: 'acme' }] })).status,
    200,
  );

  assert.equal((await ask('api/slack/catchup', 'POST', { range: 'week' })).status, 400);

  /** The look's end, off a page's own stream. */
  const looked = async range => {
    const began = (await ask('api/slack/catchup', 'POST', { range })).body;

    assert.equal(began.state, 'looking');

    return waitFor(
      async () => {
        const { body } = await srv.api('api/slack/catchup');

        return body.state !== 'looking' && body;
      },
      { what: 'the look', timeout: 20_000 },
    );
  };

  const first = await looked('hour');

  assert.equal(first.state, 'read', first.error);

  assert.deepEqual(
    first.rows.map(one => [one.kind, one.who, one.what, one.why, one.url]),
    [
      ['waits_on_you', 'Ana Prado', 'a review of the limit', 'names you', linkOf(open)],
      ['waits_on_you', 'Noor Haddad', 'the refunds broke after the merge', 'to you or your group', linkOf(caused)],
      ['asks_you', 'Ana Prado', 'whether the limit is 10 or 20', 'a direct message', linkOf(asked)],
      ['good_to_know', 'Noor Haddad', 'the ship date', 'to you or your group', linkOf(news)],
    ],
  );

  assert.deepEqual(
    first.dropped.map(one => [one.what, one.done]),
    [
      ['a review of the retry', 'merged'],
      ['a review of the queue', 'approved'],
      ['which env', 'you answered'],
    ],
  );

  assert.equal(first.seen, 7, 'no bot, and not yours');
  assert.equal(first.haiku.split('\n').length, 3);

  assert.deepEqual(
    first.rows.map(one => one.folder),
    [`${dir}/roots/widgets`, `${dir}/roots/widgets`, `${dir}/roots/widgets`, null],
    'the folder the thread is about, or none',
  );

  const kept = readFileSync(`${srv.dir}/state.json`, 'utf8');

  assert.match(kept, /"lookedAt"/);
  assert.doesNotMatch(kept, /refund|limit is|Noor|ajar/i, 'nothing of Slack’s is stored');

  // Slack not there for it: said, and the last look's rows stay
  play({ answer: { items: [], haiku: 'a b c' }, calls: [] });
  const none = await looked('since');

  assert.equal(none.state, 'failed');
  assert.match(none.error, /connector/);
  assert.equal(none.rows.length, 4);
  assert.equal(none.after, first.after, 'and are said since when they were read from');

  play({ answer: { items: [], haiku: '' }, calls: [call(SEARCH, { query: 'to:me' }, 'ratelimited', true)] });
  assert.match((await looked('today')).error, /Slack answered: ratelimited/);

  // …or not for the search that says what was sent to you: nothing read is not "nothing waits on you"
  const { lookedAt } = (await srv.api('api/slack/catchup')).body;
  const others = call(SEARCH, { query: 'from:me' }, searchSaid([own], 'from:me'));
  const long = '<persisted-output>\nOutput too large (61.2KB). Full output saved to: /x/y.txt\n</persisted-output>';

  for (const [result, failed, error] of /** @type {[string, boolean, RegExp][]} */ ([
    ['ratelimited', true, /Slack answered: ratelimited/],
    [long, false, /Slack answered: .*Output too large/],
    ['{"messages":"none"}', false, /Slack answered: /],
  ])) {
    play({ answer: { items: [], haiku: '' }, calls: [call(SEARCH, { query: 'to:me' }, result, failed), others] });
    const part = await looked('today');

    assert.equal(part.state, 'failed', result);
    assert.match(part.error, error);
    assert.equal(part.lookedAt, lookedAt, 'no full look');
  }

  // one of the two on it is enough: its claude asked again, or the threads alone failed
  const again = call(SEARCH, { query: 'to:me is:thread' }, searchSaid([], 'to:me is:thread'));

  play({
    answer: { items: [], haiku: '' },
    calls: [call(SEARCH, { query: 'to:me' }, 'ratelimited', true), again, others],
  });

  assert.equal((await looked('today')).state, 'read');

  assert.equal((await ask('api/config', 'PUT', { slack: null })).status, 200);
  assert.equal((await srv.api('api/slack/catchup')).status, 409);
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, 7, 'one claude a press');
});

test('a look that leaves out what came since the last one does not move it', async ctx => {
  const dir = tmpDir();
  const looks = `${dir}/looks.json`;
  const hoursAgo = hours => new Date(now - hours * 3_600_000).toISOString();
  const friday = hoursAgo(65);

  writeFileSync(`${dir}/state.json`, JSON.stringify({ slack: { lookedAt: friday } }));

  writeFileSync(
    looks,
    JSON.stringify({
      looks: [
        {
          match: 'catch-up',
          answer: { items: [], haiku: '' },
          calls: [call(SEARCH, { query: 'to:me' }, searchSaid([news]))],
        },
      ],
    }),
  );

  const srv = await startTestServer({
    dir,
    env: {
      READER_BIN: fileURLToPath(new URL('../scripts/fakes/fakereader.mjs', import.meta.url)),
      FAKEREADER_FILE: looks,
    },
  });

  ctx.after(() => srv.stop());

  const send = (path, method, body) =>
    srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const looked = async range => {
    await send('api/slack/catchup', 'POST', { range });

    return waitFor(
      async () => {
        const { body } = await srv.api('api/slack/catchup');

        return body.state !== 'looking' && body;
      },
      { what: `the look: ${range}`, timeout: 20_000 },
    );
  };

  await send('api/config', 'PUT', { slack: {} });
  const hour = await looked('hour');

  assert.deepEqual([hour.state, hour.lookedAt], ['read', friday], 'Friday is still where "since" begins');

  const since = await looked('since');

  assert.equal(since.after, friday);
  assert.ok(Date.parse(since.lookedAt) >= now, 'and this one left nothing out');

  const again = await looked('hour');

  assert.ok(again.lookedAt > since.lookedAt, 'an hour that reaches the last look moves it');
});
