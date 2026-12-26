// The watch over the threads open chats came from (2026-12-24, server/slack/watch.mjs): what is newer than its Claude, or
// you, saw is counted off Slack's own answers, your own words aside; none of it is stored but up to where you saw.
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { threadSaid, tsOf } from '../scripts/fakes/slackwords.mjs';
import { makeFixture, toolLines } from '../scripts/fixture.mjs';
import { permalink } from '../server/slack/read.mjs';

const READ = 'mcp__claude_ai_Slack__slack_read_thread';
const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };
const now = Date.now();
const at = minutes => new Date(now - minutes * 60_000);

const root = { who: 'Noor Haddad', at: at(90), text: 'refund stuck' };
const early = { who: 'Ana Prado', at: at(80), text: 'looking' };
const mine = { who: 'Sam Reis', id: 'U0SAMREIS1', at: at(20), text: 'on it' };
const late = { who: 'Ana Prado', at: at(10), text: 'a word nobody stores' };
const later = { who: 'Noor Haddad', at: at(5), text: 'any news?' };
const other = { who: 'Noor Haddad', at: at(70), text: 'another thread' };

const input = message => ({ channel_id: place.id, message_ts: tsOf(message.at), oldest: '1.000000' });

const answerOf = (message, replies) => ({
  name: READ,
  input: input(message),
  result: threadSaid([message, ...replies], { place }),
  failed: false,
});

test('new replies in the thread a chat came from are counted, till its Claude or you saw them', async ctx => {
  const dir = tmpDir();
  const claudeDir = `${dir}/claude`;
  const looks = `${dir}/looks.json`;
  const log = `${dir}/reader.log`;
  const url = permalink('acme', place.id, tsOf(root.at));
  const elsewhere = permalink('acme', place.id, tsOf(other.at));

  const { chats } = makeFixture(claudeDir, [
    { cwd: dir, at: at(60), title: 'Refunds', prompt: `check ${url}`, reply: 'On it' },
    { cwd: dir, at: at(50), title: 'Named later', prompt: 'hello', reply: 'hi' },
    { cwd: dir, at: at(40), title: 'Put away', prompt: `check ${elsewhere}`, reply: 'Done' },
  ]);

  const [chat, plain, done] = chats;

  const play = calls =>
    writeFileSync(
      looks,
      JSON.stringify({ looks: [{ match: 'watch of', answer: { read: true, me: mine.id }, calls }] }),
    );

  play([answerOf(root, [early, mine, late, later])]);

  const srv = await startTestServer({
    claudeDir,
    env: {
      READER_BIN: fileURLToPath(new URL('../scripts/fakes/fakereader.mjs', import.meta.url)),
      FAKEREADER_FILE: looks,
      FAKEREADER_LOG: log,
      SLACK_WATCH_MS: '300',
      AWAY_MS: '999999999', // nobody at the keys of the machine that runs this is not away
    },
  });

  ctx.after(() => srv.stop());

  const send = (path, method, body) =>
    srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const asked = () => {
    try {
      return readFileSync(log, 'utf8').split('\n').filter(Boolean).length;
    } catch {
      return 0; // no look yet: no log
    }
  };

  const threadOf = async id =>
    (await srv.api('api/sessions')).body.sessions.find(session => session.id === id)?.slack?.[0];

  const fresh = (count, what) =>
    waitFor(async () => (await threadOf(chat.id))?.fresh === count, { what, timeout: 15_000 });

  await send(`api/session/${done.id}/done`, 'POST', { done: true });
  await send('api/loops/rules', 'PUT', { quiet: null });
  await send('api/config', 'PUT', { slack: {} });
  await new Promise(resolve => setTimeout(resolve, 900));
  assert.equal(asked(), 0, 'the switch is its own: Slack on asks nothing');

  await send('api/config', 'PUT', { slack: { watch: true } });
  await fresh(2, 'the two replies since the link was given, his own left out');
  assert.equal((await threadOf(plain.id))?.fresh, undefined);

  const look = (await srv.api('api/slack/catchup')).body.watch;

  assert.equal(look.threads, 1, 'the chat put away is not watched');
  assert.equal(look.error, '');

  // its Claude reads the thread: nothing is new to the chat
  const read = toolLines({
    id: chat.id,
    cwd: dir,
    name: READ,
    input: input(root),
    result: threadSaid([root, early, mine, late, later], { place }),
    at: at(4),
  });

  appendFileSync(chat.file, `${read.map(line => JSON.stringify(line)).join('\n')}\n`);
  await fresh(0, 'read by its Claude');

  const newest = { who: 'Ana Prado', at: at(1), text: 'a word nobody stores' };

  play([answerOf(root, [early, mine, late, later, newest])]);
  await fresh(1, 'one more');

  // you open it: seen, and still so for the looks after
  assert.equal((await send('api/slack/seen', 'POST', { key: `${place.id}:${tsOf(root.at)}` })).status, 200);
  await fresh(0, 'seen by you');
  const before = asked();

  await waitFor(() => asked() > before + 1, { what: 'two more looks', timeout: 15_000 });
  assert.equal((await threadOf(chat.id)).fresh, 0);

  await waitFor(() => readFileSync(`${srv.dir}/state.json`, 'utf8').includes(tsOf(newest.at)), {
    what: 'the state saved',
  });

  assert.ok(!readFileSync(`${srv.dir}/state.json`, 'utf8').includes('nobody stores'), 'no word of theirs is kept');

  // you answer in Slack itself, not from the board: what they said before it is seen, what they say after it is new
  const asks = { who: 'Noor Haddad', at: at(0.8), text: 'and the other one?' };
  const answered = { ...mine, at: at(0.6), text: 'done too' };
  const after = { who: 'Noor Haddad', at: at(0.4), text: 'thank you' };
  const told = [early, mine, late, later, newest, asks];

  play([answerOf(root, told)]);
  await fresh(1, 'one more again');
  play([answerOf(root, [...told, answered])]);
  await fresh(0, 'answered in Slack');
  play([answerOf(root, [...told, answered, after])]);
  await fresh(1, 'said after your answer');

  // Slack said no: the word of it, and the count stands
  play([{ name: READ, input: input(root), result: 'ratelimited', failed: true }]);

  const failed = await waitFor(
    async () => {
      const { watch } = (await srv.api('api/slack/catchup')).body;

      return watch.error && watch;
    },
    { what: 'the failure', timeout: 15_000 },
  );

  assert.match(failed.error, /ratelimited/);

  // off, nothing is asked any more
  await send('api/config', 'PUT', { slack: { watch: false } });
  await new Promise(resolve => setTimeout(resolve, 600));
  const last = asked();

  await new Promise(resolve => setTimeout(resolve, 900));
  assert.equal(asked(), last);
  assert.equal((await srv.api('api/slack/catchup')).body.watch, null);
});
