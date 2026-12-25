// Your standing yes, in a chat (2026-12-24): which questions it may answer, read to the last word (asks-send.mjs), then a
// server with the fake claude and the fake GitHub (standing.mjs). Given beside a chat's Yes it answers the next question
// of its kind there: the outbox first, nobody called, then `yes` typed as what it is, and no word of yours. A word of
// yours, a draft, a push to the PR or its end gives the question back; Stop takes the yes with it, pressed while another
// chat's is typed too; one given to the loops answers no chat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import './env.mjs';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture, replyLines } from '../scripts/fixture.mjs';

const { asksToSend, cleanRule, lookIn, lookText, typedIn, typedText } = await import('../server.mjs');

const needs = (closing, reply) => asksToSend(closing, reply)?.needs.join('+') ?? null;

test('what a yes would send, by the question', () => {
  for (const [closing, sends] of [
    ['Want me to approve widgets#12 with the review body above?', 'approve'],
    ['Should I post this approval on #12?', 'approve'],
    ['Nothing is posted yet. Want me to post it as an approval?', 'approve'],
    ['Do you want me to approve widgets#12 with that text and resolve those three threads?', 'approve'],
    [
      'Should I post this review on #12: the approval, the six replies, and resolving five of those threads?',
      'approve',
    ],
    ['Want me to post this review on widgets#12 as "request changes" with these four comments?', 'changes'],
    ['Should I post this review on #12 as a comment, with the two inline comments?', 'comment'],
    ['Should I post that reply on the Copilot thread in #12 and resolve the thread?', 'comment'],
    ['Should I rebase PR #12 onto master, resolve the import conflict and force-push?', 'push'],
    [
      'Both fixes are small. Want me to fix these two points on #12, push, and resolve Copilot’s threads?',
      'push+comment',
    ],
    ['Want me to commit and push?', 'push'],
  ]) {
    assert.equal(needs(closing), sends, closing);
  }

  assert.equal(needs('Should I post this review on #12?'), null, 'a review of no said verdict');
  assert.equal(needs('Should I post this review on #12?', 'Two nits.\n\nVerdict: approve\n\nMore.'), 'approve');
  assert.equal(needs('Should I post this review on #12?', 'Verdict: approve, or request changes'), null, 'two of them');
});

test('what it never answers', () => {
  for (const closing of [
    'Want me to merge it?',
    'Should I approve #12 and merge it?',
    'The PR needs one approval to merge. Should I approve it?',
    'Should I post this reply in the thread?',
    'Should I post this reply on #12 in the #payments thread?',
    'Want me to post this approval and message ana on Slack?',
    'Should I approve it once CI passes?',
    'Should I approve #12, or ask for changes?',
    'Should I post the approvals on #12 and #13?',
    'Post both approvals?',
    'I could not run the tests. Want me to approve it?',
    'Is that what you meant? Should I approve #12?',
    'Want me to push these commits to main?',
    'Want me to push it to origin’s `main`?',
    'Should I push the branch and open a PR?',
    'Want me to rebase the environment/staging branch and force-push it?',
    'Should I fix it?',
    'Should I delete the branch and push?',
    'Should I force-push it (this drops the second commit)?',
    'Should I approve #12 and request changes on it?',
    'Which one should I approve?',
    'All of it is posted.',
    '',
  ]) {
    assert.equal(needs(closing), null, closing);
  }
});

test('the words it types, and the rule', () => {
  const text = typedText('yes', 'a standing yes to approving on widgets#12, and to nothing else');

  assert.deepEqual(typedIn(text), {
    words: 'yes',
    why: 'a standing yes to approving on widgets#12, and to nothing else',
  });

  assert.equal(lookIn(text), null, 'a look is told apart');
  assert.equal(typedIn(lookText('check again', 'widgets#12: ana pushed')), null);
  assert.equal(typedIn('yes'), null, 'your own word is yours');
  assert.equal(cleanRule({ what: 'approve', where: 'acme', chats: true }).rule.chats, true);
  assert.equal('chats' in cleanRule({ what: 'approve', where: 'acme' }).rule, false);
});

// ---- a server --------------------------------------------------------------------------------------------------------

const PR = 'https://github.com/acme/widgets/pull/12';
const isoAgo = ms => new Date(Date.now() - ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
const HOUR = 3_600_000;

const theirs = (more = {}) => ({
  state: 'OPEN',
  title: 'Retry declined refunds',
  author: { login: 'ana', __typename: 'User' },
  createdAt: isoAgo(5 * HOUR),
  updatedAt: isoAgo(HOUR),
  headRefOid: 'aaa1',
  headRefName: 'retry',
  ...more,
});

async function board({ minute = '1200' } = {}) {
  const dir = tmpDir('peix-standing-');
  const cwd = tmpDir('peix-standing-cwd-');
  const prs = join(dir, 'prs.json');
  const claudeDir = join(dir, 'claude');

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [{ cwd, title: 'Review the refunds', prompt: `review ${PR}`, reply: 'Reading it.' }]);

  const gh = more => writeFileSync(prs, JSON.stringify({ 'acme/widgets#12': theirs(more) }));

  gh();

  const srv = await startTestServer({
    claudeDir,
    fake: true,
    env: {
      FAKEGH_PRS: prs,
      PR_WATCH_MS: '300',
      PR_TTL_MS: '1',
      REGISTRY_POLL_MS: '300',
      WAITS_TICK_MS: '100',
      OUTBOX_MINUTE_MS: minute,
    },
  });

  const summary = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);
  const until = (what, holds) => waitFor(async () => (one => holds(one) && one)(await summary()), { what });
  const outbox = async () => (await srv.api('api/loops')).body.outbox;

  const says = text =>
    appendFileSync(
      chat.file,
      `${replyLines({ id: chat.id, cwd, text, at: new Date() })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const typed = () =>
    readFileSync(chat.file, 'utf8')
      .split('\n')
      .filter(line => line.includes('peixAIrada typed this'))
      .map(line => typedIn(JSON.parse(line).message.content[0].text));

  const { body } = await srv.post(`api/sessions/${chat.id}/terminal`, {});

  await until('its claude, and GitHub', session => session.alive && session.prs[0]?.state === 'open');

  return { srv, chat, gh, until, outbox, says, typed, term: body.terminal.id };
}

const ASKS = 'The review is ready.\n\nWant me to approve widgets#12?';

test('given beside a Yes, it answers the next one: in sight first, and as what it is', async () => {
  const { srv, chat, until, outbox, says, typed } = await board();

  try {
    // a yes given to the loops is not one for chats
    await srv.post('api/always', { what: 'approve', where: 'acme', hold: 1 });
    says(ASKS);
    const asks = await until('it asks', session => session.foot?.ask);

    assert.deepEqual(asks.foot.ask.always, {
      what: 'approve',
      org: 'acme',
      repo: 'acme/widgets',
      pr: 'acme/widgets#12',
      offer: 0,
      chats: true,
    });

    const { rule } = (await srv.post('api/always', { what: 'approve', where: 'acme/widgets', hold: 1, chats: true }))
      .body;

    assert.equal(rule.chats, true);
    await sleep(400);
    assert.deepEqual(await outbox(), [], 'the question from before it is still yours');
    assert.equal((await until('covered from now on', session => !session.foot.ask.always)).foot.yes, undefined);

    says(ASKS);
    const stands = await until('the next one', session => session.foot?.yes);
    const [line] = await outbox();

    assert.deepEqual([line.chat, line.label, line.needs], [chat.id, 'widgets#12', ['approve']]);
    assert.equal(stands.foot.yes.id, line.id);
    assert.equal(typed().length, 0, 'nothing typed while it stands there');

    const after = await until('typed, and answered', session => session.lastReplyAt > stands.lastReplyAt);

    assert.deepEqual(typed(), [
      { words: 'yes', why: 'a standing yes to approving on widgets#12, and to nothing else' },
    ]);

    assert.equal(after.lastPrompt, stands.lastPrompt, 'no word of yours');
    assert.equal(after.saidForYou, 'yes');
    assert.deepEqual(await outbox(), []);
    const { runs } = (await srv.api(`api/loops/${rule.id}/runs`)).body;

    assert.deepEqual(
      runs.map(run => [run.chat, run.said]),
      [[chat.id, 'Said yes: approve it, widgets#12']],
    );
  } finally {
    await srv.stop();
  }
});

test('what takes it back: Stop, a push to the PR, its end, a word of yours', async () => {
  const { srv, chat, gh, until, outbox, says, typed, term } = await board({ minute: '60000' });
  const give = () => srv.post('api/always', { what: 'approve', where: 'acme/widgets', hold: 5, chats: true });

  const next = async what => {
    await sleep(20);
    says(ASKS);
    return until(what, session => session.foot?.yes);
  };

  try {
    await give();
    const first = await next('it stands');

    // Stop: a question again, and the yes off
    assert.equal((await srv.post(`api/outbox/${first.foot.yes.id}/stop`, {})).status, 200);
    assert.ok((await until('yours', session => session.foot?.ask)).foot.ask.always, 'offered again');
    assert.equal((await srv.api('api/loops')).body.auto.always[0].on, false);
    says(ASKS);
    await sleep(500);
    assert.deepEqual(await outbox(), []);

    // pushed to since
    await give();
    await next('again');
    gh({ headRefOid: 'bbb2' });
    await until('the head moved', session => session.foot?.ask);
    assert.deepEqual(await outbox(), []);

    // a draft begun in its prompt
    await next('once more');
    const ws = new WebSocket(srv.ws(`api/terminals/${term}/ws`));

    await new Promise(done => ws.addEventListener('open', done, { once: true }));
    ws.send(JSON.stringify({ t: 'in', d: 'wait' }));
    await until('a draft', session => session.foot?.ask);
    ws.send(JSON.stringify({ t: 'in', d: ' a bit\r' }));
    await until('your word', session => session.lastPrompt === 'wait a bit' && session.status === 'idle');
    ws.close();

    // Send now
    const last = await next('and the last');

    assert.equal((await srv.post(`api/outbox/${last.foot.yes.id}/send`, {})).status, 200);
    await until('sent', session => session.saidForYou === 'yes');
    assert.equal(typed().length, 1, 'nothing else was');

    // merged meanwhile
    await until('its answer', session => session.lastReplyAt > last.lastReplyAt && session.status === 'idle');
    await next('one more');
    gh({ state: 'MERGED', headRefOid: 'bbb2' });
    await until('merged', session => session.foot?.ask);
    assert.equal(typed().length, 1);
    assert.ok(chat.id);
  } finally {
    await srv.stop();
  }
});

test('Stop, while the yes before it is typed: the next one is not', { timeout: 60_000 }, async () => {
  const dir = tmpDir('peix-standing-');
  const claudeDir = join(dir, 'claude');
  const prs = join(dir, 'prs.json');
  const cwds = [tmpDir('peix-standing-cwd-'), tmpDir('peix-standing-cwd-')];

  const { chats } = makeFixture(
    claudeDir,
    [12, 13].map((number, index) => ({
      cwd: cwds[index],
      title: `Review ${number}`,
      prompt: `review ${PR.replace(/12$/, String(number))}`,
      reply: 'Reading it.',
    })),
  );

  writeFileSync(prs, JSON.stringify({ 'acme/widgets#12': theirs(), 'acme/widgets#13': theirs() }));

  const srv = await startTestServer({
    claudeDir,
    fake: true,
    env: {
      FAKEGH_PRS: prs,
      PR_WATCH_MS: '300',
      PR_TTL_MS: '1',
      REGISTRY_POLL_MS: '300',
      WAITS_TICK_MS: '60000', // the outbox's own clock alone: one tick has them both
      OUTBOX_MINUTE_MS: '500',
      TYPE_GAP_MS: '1500',
    },
  });

  const paused = on =>
    srv.api('api/loops/rules', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ paused: on }),
    });

  const outbox = async () => (await srv.api('api/loops')).body.outbox;

  const typed = id =>
    readFileSync(chats.find(chat => chat.id === id).file, 'utf8')
      .split('\n')
      .filter(line => line.includes('peixAIrada typed this')).length;

  try {
    await Promise.all(chats.map(chat => srv.post(`api/sessions/${chat.id}/terminal`, {})));

    await waitFor(
      async () =>
        (await srv.api('api/sessions')).body.sessions.every(
          session => session.alive && session.prs[0]?.state === 'open',
        ),
      { what: 'both claudes, and GitHub' },
    );

    await srv.post('api/always', { what: 'approve', where: 'acme', hold: 1, chats: true });
    await paused(true);
    await sleep(20);

    chats.forEach((chat, index) => {
      const text = `The review is ready.\n\nWant me to approve widgets#${12 + index}?`;
      const lines = replyLines({ id: chat.id, cwd: cwds[index], text, at: new Date() });

      appendFileSync(chat.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
    });

    const [first, second] = await waitFor(
      async () =>
        (box => box.length === 2 && box.every(one => Date.parse(one.goes) < Date.now()) && box)(await outbox()),
      { what: 'both due, and held by the pause' },
    );

    await paused(false);
    await sleep(500);
    assert.equal((await srv.post(`api/outbox/${second.id}/stop`, {})).status, 200);
    await waitFor(() => typed(first.chat) === 1, { what: 'the first one said' });
    await sleep(2000);
    assert.equal(typed(second.chat), 0, 'stopped is stopped');
  } finally {
    await srv.stop();
  }
});
