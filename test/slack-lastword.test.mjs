// The last word to the thread a chat came from (2026-12-24, server/slack/lastword.mjs): offered once every PR of the
// chat's own is merged, never while one is open, nor for a PR that is another chat's; written at a press, a line that says
// more than merged refused; then a draft of the chat's, sent as any other; sent or put away, not offered again.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { tsOf } from '../scripts/fakes/slackwords.mjs';
import { makeFixture, prLinkLine } from '../scripts/fixture.mjs';
import { permalink } from '../server/slack/read.mjs';
import { saysOut } from '../server/slack/lastword.mjs';

const CHANNEL = 'C0PAYMENTS1';
const at = minutes => new Date(Date.now() - minutes * 60_000);
const pull = number => `https://github.com/acme/widgets/pull/${number}`;

test('a line says merged and no more, unless the thread or a PR had the word', () => {
  assert.equal(saysOut('merged, the retry waits longer now', ''), null);
  assert.equal(saysOut('fixed and Deployed', '').toLowerCase(), 'deployed');
  assert.equal(saysOut('já está em produção', ''), 'produção');
  assert.equal(saysOut('the deploy script is merged', 'fix the deploy script'), null);
  assert.equal(saysOut('delivered olive oil', ''), null, 'a word inside another is none');
});

test('offered at the merge, written at a press, sent or put away once', async ctx => {
  const dir = tmpDir();
  const claudeDir = `${dir}/claude`;
  const plan = `${dir}/plan.json`;
  const log = `${dir}/loop.log`;
  const prs = `${dir}/prs.json`;
  const roots = [200, 190, 180].map(at);
  const from = roots.map(when => `check ${permalink('acme', CHANNEL, tsOf(when))}`);

  const own =
    (...numbers) =>
    id =>
      numbers.map(number => prLinkLine({ id, url: pull(number) }));

  const { chats } = makeFixture(claudeDir, [
    { cwd: dir, at: at(9), title: 'Refunds', prompt: from[0], reply: 'On it', lines: own(1, 2) },
    { cwd: dir, at: at(8), title: 'No thread', prompt: 'hello', reply: 'hi', lines: own(3) },
    { cwd: dir, at: at(7), title: 'Limits', prompt: from[1], reply: 'On it', lines: own(4) },
    { cwd: dir, at: at(6), title: 'Only named', prompt: from[2], reply: `See ${pull(4)}` },
  ]);

  const [chat, plain, limits, named] = chats;

  const github = second =>
    writeFileSync(
      prs,
      JSON.stringify({
        'acme/widgets#1': { state: 'MERGED', title: 'Retry waits longer', author: { login: 'me' } },
        'acme/widgets#2': { state: second, title: 'Retry says so', author: { login: 'me' } },
        'acme/widgets#3': { state: 'MERGED', title: 'Other', author: { login: 'me' } },
        'acme/widgets#4': { state: 'MERGED', title: 'Limit', author: { login: 'me' } },
      }),
    );

  github('OPEN');
  writeFileSync(plan, '[]');

  const srv = await startTestServer({
    claudeDir,
    env: {
      LOOP_BIN: fileURLToPath(new URL('../scripts/fakes/fakeloop.mjs', import.meta.url)),
      FAKELOOP_LOG: log,
      FAKELOOP_PLAN: plan,
      FAKEGH_PRS: prs,
      PR_TTL_MS: '1', // opening the chat asks GitHub again
    },
  });

  ctx.after(() => srv.stop());

  const ask = (path, method, body) =>
    srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const of = async id => (await srv.api('api/sessions')).body.sessions.find(session => session.id === id);
  const runs = () => readFileSync(log, 'utf8').trim().split('\n').length;
  const last = (session, what) => ask('api/slack/last', 'POST', { chat: session.id, do: what });

  const writes = line =>
    writeFileSync(plan, JSON.stringify([{ match: 'pull requests, all merged', answer: { line } }]));

  await ask('api/config', 'PUT', { slack: {} });
  await waitFor(async () => (await of(limits.id)).slackLast?.state === 'offer', { what: 'the offer', timeout: 20_000 });
  assert.equal((await of(chat.id)).slackLast, undefined, 'one of its PRs is open');
  assert.equal((await of(plain.id)).slackLast, undefined, 'it came from no thread');
  assert.equal((await of(named.id)).slackLast, undefined, 'the PR is another chat’s');
  assert.equal((await last(chat, 'write')).status, 409);
  assert.equal((await last(limits, 'maybe')).status, 400);

  // put away: not offered again
  assert.equal((await last(limits, 'no')).body.last, null);
  assert.equal((await of(limits.id)).slackLast, undefined);

  github('MERGED');

  await waitFor(
    async () => {
      await srv.api(`api/sessions/${chat.id}/messages`);
      return (await of(chat.id)).slackLast?.state === 'offer';
    },
    { what: 'the offer once both are merged', timeout: 10_000, every: 300 },
  );

  assert.equal((await of(chat.id)).slackLast.prs, 2);

  writes('merged and live, thanks');
  assert.match((await last(chat, 'write')).body.last.error, /“live”/);

  writes('merged, the retry waits longer now');
  const { last: written } = (await last(chat, 'write')).body;

  assert.deepEqual([written.state, written.text], ['written', 'merged, the retry waits longer now']);
  const args = JSON.parse(readFileSync(log, 'utf8').trim().split('\n').at(-1));

  assert.ok(args.includes('--no-session-persistence'), 'no chat of it is kept');

  const [draft] = (await of(chat.id)).slackDrafts;

  assert.deepEqual([draft.id, draft.own, draft.inThread, draft.name], [written.draft, true, true, '']);

  // sent as any draft, to the thread and nowhere else
  const thread = tsOf(roots[0]);
  const link = `https://acme.slack.com/archives/${CHANNEL}/p1798020000000100?thread_ts=${thread}&cid=${CHANNEL}`;
  const input = { channel_id: CHANNEL, thread_ts: thread, message: 'merged' };

  const sends = ms =>
    writeFileSync(
      plan,
      JSON.stringify([
        {
          match: 'slack_send_message',
          answer: { sent: true },
          ms,
          calls: [
            { name: 'mcp__claude_ai_Slack__slack_send_message', input, result: JSON.stringify({ message_link: link }) },
          ],
        },
      ]),
    );

  // the server starting again as it goes: the line went with it, and the offer says it may be in the thread
  sends(3000);
  const before = runs();
  const cut = ask('api/slack/send', 'POST', { chat: chat.id, draft: draft.id, text: 'merged' }).catch(() => null);

  await waitFor(() => runs() === before + 1, { what: 'its claude' });
  await srv.restart();
  await cut;
  await waitFor(async () => (await of(chat.id))?.slackLast?.maybe, { what: 'the offer, saying so', timeout: 20_000 });
  writes('merged');
  const again = (await last(chat, 'write')).body.last.draft;

  sends(0);
  const sent = await ask('api/slack/send', 'POST', { chat: chat.id, draft: again, text: 'merged' });

  assert.deepEqual([sent.status, sent.body.link], [200, link], sent.body.error);
  assert.equal((await of(chat.id)).slackLast.state, 'sent');

  const kept = JSON.parse(readFileSync(`${srv.dir}/state.json`, 'utf8')).slack;

  assert.equal(Object.keys(kept.told).length, 2, 'both are done with');
  assert.deepEqual(kept.maybe, {});
  assert.doesNotMatch(JSON.stringify(kept), /waits longer/, 'the line is not kept');
});
