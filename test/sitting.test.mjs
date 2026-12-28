// What the sitting asks the server for (2026-12-24, public/js/home/sitting.js): a chat whose last reply ends on a question
// says so till you answer it, tick it or let it go stale; the reply whole; your answer typed into the chat, and refused
// for a reply it is no longer on; a question its own background task has it report under. What Claude has ready in the PRs place, each as one question: a review as it would go,
// one with nothing in it a yes, one read before a push another reading, none of what you put away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture, replyLines, taskNoteLine } from '../scripts/fixture.mjs';
import { prDesk, prUrl } from '../scripts/pr-desk.mjs';

const ago = minutes => new Date(Date.now() - minutes * 60_000);

test('the question a chat’s last reply ends on, answered from outside it', async () => {
  const claudeDir = tmpDir('peix-sit-');
  const cwd = tmpDir('peix-sit-cwd-');
  const reply = `${'It is rebased. '.repeat(300)}\n\nPush the rebased branch?`;

  const {
    chats: [asks, plain, old],
  } = makeFixture(claudeDir, [
    { cwd, prompt: 'rebase it', reply, at: ago(20) },
    { cwd, prompt: 'why', reply: 'Why did it fail? The token had expired.', at: ago(20) },
    { cwd, prompt: 'and that', reply: 'Push it?', at: ago(4 * 24 * 60) },
  ]);

  const srv = await startTestServer({ claudeDir, fake: true });

  try {
    const chats = async () => (await srv.api('api/sessions')).body.sessions;
    const chat = async id => (await chats()).find(one => one.id === id);
    const say = (id, body) => srv.post(`api/sessions/${id}/say`, body);

    await waitFor(async () => (await chats())?.length === 3, { what: 'the chats' });
    assert.equal((await chat(asks.id)).closing, 'Push the rebased branch?');
    assert.equal((await chat(plain.id)).closing, '');
    assert.equal((await chat(old.id)).closing, '', 'four days on, it is no longer asked');

    const read = (await srv.api(`api/sessions/${asks.id}/reply`)).body;

    assert.equal(read.text, reply.trim(), 'whole');
    assert.equal((await srv.api('api/sessions/nobody/reply')).status, 404);

    assert.equal(
      (await say(asks.id, { text: 'yes', at: ago(30).toISOString() })).status,
      409,
      'not the reply you read',
    );

    assert.equal((await say(asks.id, { text: '  ', at: read.at })).status, 400);
    const sent = await say(asks.id, { text: 'yes', at: read.at });

    assert.equal(sent.status, 200, JSON.stringify(sent.body));

    assert.equal((await chat(asks.id)).lastPrompt, 'yes', 'in it by then, though its claude had to start');
    assert.equal((await chat(asks.id)).closing, '', 'answered');

    await srv.post(`api/sessions/${plain.id}/done`, {});
    assert.equal((await say(asks.id, { text: 'yes', at: read.at })).status, 409, 'once');
  } finally {
    await srv.stop();
  }
});

test('a question stands as the chat’s own background task has it say more, and a yes no longer answers it', async () => {
  const claudeDir = tmpDir('peix-sit-');
  const cwd = tmpDir('peix-sit-cwd-');
  const reply = 'It is in.\n\nShall I merge it?';

  const { chats } = makeFixture(
    claudeDir,
    ['told', 'done', 'answered', 'asked again'].map(title => ({ cwd, title, prompt: 'go', reply, at: ago(30) })),
  );

  const [told, done, answered, again] = chats;
  const srv = await startTestServer({ claudeDir, fake: true });

  try {
    const chat = async ({ id }) => (await srv.api('api/sessions')).body.sessions?.find(one => one.id === id);

    const add = (one, lines) =>
      appendFileSync(one.file, `${lines.map(line => JSON.stringify({ ...line, cwd })).join('\n')}\n`);

    const reports = async (one, text, at) => {
      add(one, [
        taskNoteLine({ id: one.id, cwd, taskId: 'b1', summary: 'The checks completed', status: 'completed', at }),
        ...replyLines({ id: one.id, cwd, text, at: new Date(at.getTime() + 1000) }),
      ]);

      await waitFor(async () => (await chat(one)).lastReply === text.replace(/\s+/g, ' '), { what: text });
      return chat(one);
    };

    await waitFor(async () => (await chat(again))?.closingYes, { what: 'the chats' });
    const asked = (await chat(told)).lastReplyAt;

    assert.equal((await chat(told)).closingAt, undefined, 'its last reply asks it');

    for (const [text, minutes] of /** @type {[string, number][]} */ ([
      ['The checks passed.', 20],
      ['The build is up too.', 18],
    ])) {
      const { closing, closingAt, closingYes, foot } = await reports(told, text, ago(minutes));

      assert.deepEqual([closing, closingAt, closingYes, foot], ['Shall I merge it?', asked, false, null], text);
    }

    await srv.post(`api/sessions/${done.id}/done`, {});
    const after = new Date();

    assert.equal((await reports(done, 'The checks passed.', after)).closing, '', 'you had ticked it done');

    add(answered, [
      {
        type: 'user',
        sessionId: answered.id,
        uuid: randomUUID(),
        timestamp: ago(25).toISOString(),
        message: { role: 'user', content: 'not yet' },
      },
      ...replyLines({ id: answered.id, cwd, text: 'Then it waits.', at: ago(24) }),
    ]);

    await waitFor(async () => (await chat(answered)).lastReply === 'Then it waits.', { what: 'your answer' });
    assert.equal((await reports(answered, 'The checks passed.', ago(20))).closing, '', 'you had answered');

    const { closing, closingAt, closingYes } = await reports(again, 'They passed.\n\nMerge it now?', ago(20));

    assert.deepEqual(
      [closing, closingAt, closingYes],
      ['Merge it now?', undefined, true],
      'its new question is the one',
    );
  } finally {
    await srv.stop();
  }
});

test('an answer whose claude ends as it starts was not said, and the question stands', async () => {
  const claudeDir = tmpDir('peix-sit-');
  const bin = join(tmpDir('peix-sit-bin-'), 'claude');

  const {
    chats: [asks],
  } = makeFixture(claudeDir, [{ cwd: tmpDir('peix-sit-cwd-'), prompt: 'rebase it', reply: 'Push it?', at: ago(20) }]);

  writeFileSync(bin, '#!/bin/sh\necho "No conversation found"\nexit 1\n', { mode: 0o755 });
  const srv = await startTestServer({ claudeDir, env: { CLAUDE_BIN: bin } });

  try {
    const chat = async () => (await srv.api('api/sessions')).body.sessions?.[0];

    await waitFor(async () => (await chat())?.closing, { what: 'the chat' });

    const { status, body } = await srv.post(`api/sessions/${asks.id}/say`, {
      text: 'yes',
      at: (await chat()).lastReplyAt,
    });

    assert.deepEqual([status, body.error], [409, 'not sent: its claude ended as it started']);
    assert.equal((await chat()).closing, 'Push it?');
  } finally {
    await srv.stop();
  }
});

test('a server that restarts as a claude starts for your yes does not give it a second one', async () => {
  const claudeDir = tmpDir('peix-sit-');

  const {
    chats: [asks],
  } = makeFixture(claudeDir, [{ cwd: tmpDir('peix-sit-cwd-'), prompt: 'rebase it', reply: 'Push it?', at: ago(20) }]);

  const srv = await startTestServer({ claudeDir, fake: true, env: { FAKE_BOOT_MS: '3000' } });

  try {
    const chat = async () => (await srv.api('api/sessions')).body.sessions?.[0];

    await waitFor(async () => (await chat())?.closing, { what: 'the chat' });
    const at = (await chat()).lastReplyAt;
    const say = () => srv.post(`api/sessions/${asks.id}/say`, { text: 'yes', at });
    const cut = say().catch(error => error); // no answer: the server went

    await waitFor(async () => (await srv.terminals()).length, { what: 'its drawer' });
    await srv.restart();
    await cut;
    await waitFor(async () => (await srv.terminals()).length, { what: 'its drawer, after the restart' });
    assert.equal((await say()).body.error, 'not sent: it was given another answer just now');
    await waitFor(async () => (await chat()).lastPrompt === 'yes', { what: 'the yes', timeout: 15_000 });
  } finally {
    await srv.stop();
  }
});

test('what Claude has ready in PRs, each as one question', async () => {
  const [POINTS, READY] = ['acme/widgets#72', 'acme/bravo#18'];
  const desk = prDesk();
  const file = join(desk.root, 'plan.json');

  writeFileSync(
    file,
    JSON.stringify([
      {
        match: `^Review ${prUrl(POINTS)}`,
        answer: { state: 'post', said: 'One thing.' },
        review: {
          commit_id: desk.head(POINTS),
          event: 'COMMENT',
          body: '',
          comments: [{ path: 'src/pages.js', line: 21, side: 'RIGHT', body: 'A size of 0?' }],
        },
      },
      { match: '^Review', answer: { state: 'done', said: 'Nothing held up.' } },
    ]),
  );

  const srv = await startTestServer({
    env: {
      ...desk.env,
      LOOP_BIN: join(import.meta.dirname, '..', 'scripts', 'fakes', 'fakeloop.mjs'),
      FAKELOOP_PLAN: file,
      FAKELOOP_LOG: join(desk.root, 'loop.log'),
      LOOPS_TICK_MS: '150',
      LOOP_PR_MS: '200',
    },
  });

  try {
    const asked = async () => (await srv.api('api/loops')).body.desk;
    const one = async key => (await asked()).find(item => item.desk === prUrl(key));
    const press = (what, key) => srv.post(`api/prs/${what}`, { url: prUrl(key), head: desk.head(key) });

    await srv.api('api/prs/desk?read=open');
    await waitFor(async () => (await srv.api('api/prs/desk')).body.rows.length, { what: 'the list' });
    assert.deepEqual(await asked(), []);
    for (const key of [POINTS, READY]) assert.equal((await press('review', key)).status, 200);
    await waitFor(async () => (await asked()).length === 2, { what: 'both read', timeout: 15_000 });

    const points = await one(POINTS);

    assert.equal(points.ask.event, 'COMMENT');

    assert.deepEqual(
      points.ask.points.map(point => [point.where, point.text]),
      [['src/pages.js:21', 'A size of 0?']],
    );

    const ready = await one(READY);

    assert.deepEqual(
      [ready.ask.q, ready.ask.event, ready.ask.choices.map(choice => choice.k), ready.head],
      ['Nothing left to say. Approve it?', 'APPROVE', ['post', 'read', 'no'], desk.head(READY)],
    );

    // the author pushes: read again, not posted
    desk.write(prs => Object.assign(prs[POINTS], { headRefOid: desk.oid('72b'), updatedAt: desk.iso(0) }));
    await srv.api(`api/prs/look?url=${encodeURIComponent(prUrl(POINTS))}`);

    const stale = await waitFor(async () => (await one(POINTS)).ask.kind === 'plain' && one(POINTS), { what: 'moved' });

    assert.match(stale.ask.q, /pushed after Claude read it/);
    assert.equal(stale.ask.choices[0].k, 'review');

    // your yes to one with nothing written down: an approval of the commit it read
    const yes = await srv.post('api/prs/post', { url: prUrl(READY), head: ready.head, event: 'APPROVE', points: [] });

    assert.equal(yes.status, 200, JSON.stringify(yes.body));

    assert.deepEqual(
      desk.posted().map(call => call.body),
      [{ commit_id: ready.head, event: 'APPROVE', body: '' }],
    );

    assert.equal((await press('away', POINTS)).status, 200);
    assert.deepEqual(await asked(), [], 'one answered, one put away');
  } finally {
    await srv.stop();
  }
});
