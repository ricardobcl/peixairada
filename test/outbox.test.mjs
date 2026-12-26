// A yes can be the last time it asks (2026-12-23, server/loops/outbox.mjs): what a standing yes covers; a loop's question
// answered with one, and the next of its kind waiting in the outbox, sent by itself, or stopped — the yes off with it and
// the thing a question again; the yes changed, switched and taken back from Loops, and what it sent; Send now; what GitHub refuses, a question again; nothing sent while every loop is paused, nor at a time the Mac slept past;
// Stop on the next one, or a pause, while one is being sent; one the board was restarted in the middle of asks; one whose loop
// was switched off or told to ask, or whose author pushed, does not go;
// five plain yeses, one offer; and the PRs place's own reviews, by the same road.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import './env.mjs';
import { movedClock, sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const { alwaysFor, cleanRule, loopStore, noteYes, reaches, sendsOf } = await import('../server.mjs');

const FAKE = join(import.meta.dirname, '..', 'scripts', 'fakes', 'fakeloop.mjs');
const prAt = number => `https://github.com/acme/widgets/pull/${number}`;

const ask = (event, more = {}) => ({
  kind: 'review',
  event,
  q: '',
  body: 'Two things.',
  points: [],
  choices: [],
  ...more,
});

const item = (event, more = {}) => ({ id: 'i1', url: prAt(12), state: 'ask', ask: ask(event), ...more });

test('what a question would send, and where a standing yes reaches', () => {
  assert.equal(sendsOf(item('REQUEST_CHANGES')), 'changes');
  assert.equal(sendsOf(item('COMMENT')), 'comment');
  assert.equal(sendsOf(item('THREADS')), 'comment');
  assert.equal(sendsOf(item('APPROVE')), 'approve');
  assert.equal(sendsOf(item('')), 'approve', 'the PRs place: Claude read it and found nothing');
  assert.equal(sendsOf({ ...item(''), ask: { kind: 'push' } }), 'push');
  assert.equal(sendsOf({ ...item(''), ask: { kind: 'send' } }), null, 'Slack is not the board’s to send unasked');
  assert.equal(sendsOf({ ...item(''), url: '', ask: { kind: 'push' } }), null, 'nor a branch with no PR');

  assert.ok(reaches('acme', prAt(12)) && reaches('Acme/Widgets', prAt(12)) && reaches('acme/widgets#12', prAt(12)));
  assert.ok(!reaches('acme/widgets#1', prAt(12)) && !reaches('acm', prAt(12)) && !reaches('acme/widget', prAt(12)));

  assert.match(cleanRule({ what: 'merge', where: 'acme' }).error, /what/, 'a merge is never one');
  assert.match(cleanRule({ what: 'approve', where: '*' }).error, /where/);
  assert.match(cleanRule({ what: 'approve', where: 'acme', hold: 0 }).error, /hold/, 'nothing goes at once');
  assert.equal(cleanRule({ what: 'approve', where: 'acme/widgets' }).rule.hold, 5);
});

test('five plain yeses and an offer, once', () => {
  loopStore.yes = {};
  const yes = (more = {}) => noteYes(item('REQUEST_CHANGES'), { choice: 'post', ...more });
  const offer = () => alwaysFor(item('REQUEST_CHANGES')).offer;

  for (let count = 0; count < 4; count++) yes();
  assert.equal(offer(), 0);
  yes({ body: 'Two things, reworded.' });
  assert.equal(offer(), 0, 'an edit begins it anew');
  for (let count = 0; count < 5; count++) yes({ body: 'Two things.' });
  assert.equal(offer(), 5);
  yes();
  assert.equal(offer(), 0, 'offered once');
  assert.equal(alwaysFor(item('APPROVE')).offer, 0, 'and each kind by itself');
  noteYes(item('APPROVE'), { choice: 'no' });
  assert.equal(loopStore.yes['approve acme/widgets'].n, 0);
});

const pr = (more = {}) => ({
  state: 'OPEN',
  title: 'Add the retry limit',
  author: { login: 'ana' },
  headRefOid: 'aaa1',
  headRefName: 'retry-limit',
  baseRefName: 'main',
  ...more,
});

const REVIEW = {
  commit_id: 'aaa1',
  event: 'REQUEST_CHANGES',
  body: 'Two things.',
  comments: [{ path: 'src/retry.js', line: 41, side: 'RIGHT', body: 'Never ends.' }],
};

async function board(env = {}, { files = tmpDir('peix-outbox-'), ...opts } = {}) {
  const dir = files;
  const file = name => join(dir, name);
  const plan = [{ match: '^Review https', answer: { state: 'post', said: 'One finding' }, review: REVIEW }];

  writeFileSync(file('plan'), JSON.stringify(plan));

  writeFileSync(
    file('prs'),
    JSON.stringify(Object.fromEntries([12, 13, 14, 15].map(number => [`acme/widgets#${number}`, pr()]))),
  );

  const srv = await startTestServer({
    env: {
      LOOP_BIN: FAKE,
      FAKELOOP_PLAN: file('plan'),
      FAKEGH_PRS: file('prs'),
      FAKEGH_POSTED: file('posted'),
      FAKEGH_POST_FAIL: file('refuse'),
      LOOPS_TICK_MS: '150',
      LOOP_PR_MS: '200',
      LOOP_SETTLE_MS: '50',
      ...env,
    },
    ...opts,
  });

  const send = (path, method, body) =>
    srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  await send('api/loops/rules', 'PUT', { quiet: null });
  const loops = async () => (await srv.api('api/loops')).body;

  return {
    srv,
    send,
    loops,
    file,
    posted: () => (existsSync(file('posted')) ? readFileSync(file('posted'), 'utf8').trim().split('\n') : []).length,

    review: async (number, args = {}) => {
      const { status, body } = await srv.post('api/loops', {
        loop: { do: 'goal', goal: 'pr', args: { url: prAt(number), ...args } },
      });

      assert.equal(status, 200, JSON.stringify(body));
      return body.loop.id;
    },

    inState: (id, state) =>
      waitFor(
        async () => (await loops()).loops.find(loop => loop.id === id)?.work.items.find(one => one.state === state),
        {
          what: `${id}: ${state}`,
          timeout: 15_000,
        },
      ),
  };
}

test('Always beside an answer: the next of its kind goes by the outbox', async () => {
  const bd = await board();

  try {
    const first = await bd.review(12);
    const asks = await bd.inState(first, 'ask');

    assert.deepEqual(asks.always, {
      what: 'changes',
      org: 'acme',
      repo: 'acme/widgets',
      pr: 'acme/widgets#12',
      offer: 0,
    });

    const { rule } = (await bd.srv.post('api/always', { what: 'changes', where: 'acme/widgets', hold: 5 })).body;

    assert.equal((await bd.srv.post(`api/loops/${first}/items/${asks.id}/answer`, { choice: 'post' })).status, 200);
    assert.equal(bd.posted(), 1);

    const second = await bd.review(13);
    const waits = await bd.inState(second, 'wait');

    assert.match(waits.said, /^One finding\. Posted without asking\. Waits for ana/);
    assert.equal(bd.posted(), 2);
    const saved = JSON.parse(readFileSync(join(bd.srv.dir, 'config.json'), 'utf8')).auto.always;

    assert.deepEqual(
      saved.map(one => [one.id, one.what, one.where, one.hold]),
      [[rule.id, 'changes', 'acme/widgets', 5]],
    );
  } finally {
    await bd.srv.stop();
  }
});

test('in the outbox: paused it stays, stopped it asks and the yes is off, sent now, refused it asks', async () => {
  const bd = await board({ OUTBOX_MINUTE_MS: '60000' });

  try {
    await bd.srv.post('api/always', { what: 'changes', where: 'acme' });
    const first = await bd.review(12);
    const out = await bd.inState(first, 'out');
    let { outbox } = await bd.loops();

    assert.equal(outbox.length, 1);
    assert.deepEqual([outbox[0].id, outbox[0].what, outbox[0].points], [out.id, 'changes', 1]);
    const left = Date.parse(outbox[0].goes) - Date.now();

    assert.ok(left > 280_000 && left <= 300_000, `five minutes in sight: ${left}`);
    await sleep(400);
    assert.equal(bd.posted(), 0);

    assert.equal((await bd.srv.post(`api/outbox/${out.id}/stop`, {})).status, 200);
    assert.equal((await bd.inState(first, 'ask')).ask.q, 'Post this point and request changes?');
    const [stopped] = JSON.parse(readFileSync(join(bd.srv.dir, 'config.json'), 'utf8')).auto.always;

    assert.ok(stopped.on === false && stopped.offAt, 'switched off, and kept for its sentence in Loops');
    assert.equal((await bd.loops()).auto.always[0].on, false);
    assert.equal((await bd.srv.post(`api/outbox/${out.id}/send`, {})).status, 409, 'not in it any more');

    // a loop's own `asks`, by the same road: stopped, it asks before it posts from then on
    const { body } = await bd.srv.post('api/loops', {
      loop: { do: 'goal', goal: 'pr', args: { url: prAt(13), asks: 'approve' } },
    });

    const own = await bd.inState(body.loop.id, 'out');

    assert.equal((await bd.srv.post(`api/outbox/${own.id}/stop`, {})).status, 200);
    await bd.inState(body.loop.id, 'ask');
    assert.equal((await bd.loops()).loops.find(loop => loop.id === body.loop.id).args.asks, undefined);

    // refused by GitHub, a question again; then sent now
    const { rule } = (await bd.srv.post('api/always', { what: 'changes', where: 'acme/widgets#14' })).body;
    const third = await bd.review(14);
    const last = await bd.inState(third, 'out');

    writeFileSync(bd.file('refuse'), 'HTTP 422: Review cannot be submitted');
    assert.equal((await bd.srv.post(`api/outbox/${last.id}/send`, {})).status, 409);
    assert.match((await bd.inState(third, 'ask')).said, /^It could not post: .*cannot be submitted/);
    rmSync(bd.file('refuse'));
    assert.equal(bd.posted(), 0);
    ({ outbox } = await bd.loops());
    assert.deepEqual(outbox, []);

    // taken back by hand, what it let into the outbox asks
    assert.equal((await bd.srv.api(`api/always/${rule.id}`, { method: 'DELETE' })).status, 200);
    assert.equal((await bd.srv.api(`api/always/${rule.id}`, { method: 'DELETE' })).status, 404);
  } finally {
    await bd.srv.stop();
  }
});

test('sent now, and nothing while every loop is paused', async () => {
  const bd = await board({ OUTBOX_MINUTE_MS: '300' });

  try {
    await bd.srv.post('api/always', { what: 'changes', where: 'acme' });
    const id = await bd.review(12);
    const out = await bd.inState(id, 'out');

    await bd.send('api/loops/rules', 'PUT', { paused: true });
    await sleep(2200);
    assert.equal(bd.posted(), 0, 'its time came and went');
    assert.equal((await bd.srv.post(`api/outbox/${out.id}/send`, {})).status, 200, 'but your own press goes');
    assert.equal(bd.posted(), 1);
    await bd.inState(id, 'wait');
  } finally {
    await bd.srv.stop();
  }
});

test('a time the Mac slept past is not one it goes at: it has its whole wait again, in sight', async () => {
  const clock = movedClock();
  const bd = await board({ OUTBOX_MINUTE_MS: '60000', ...clock.env });

  try {
    await bd.srv.post('api/always', { what: 'changes', where: 'acme', hold: 5 });
    const id = await bd.review(12);

    await bd.inState(id, 'out');
    const goes = async () => Date.parse((await bd.loops()).outbox[0]?.goes);
    const first = await goes();

    clock.on(7); // two minutes past it
    const next = await waitFor(async () => ((await goes()) > first ? goes() : null), { what: 'its wait again' });

    assert.ok(next - first >= 7 * 60_000, 'the five minutes from when the Mac woke');
    await sleep(400);
    assert.equal(bd.posted(), 0);
    clock.on(5);
    await bd.inState(id, 'wait');
    assert.equal(bd.posted(), 1);
  } finally {
    await bd.srv.stop();
  }
});

test('while one is being sent, Stop on the next one keeps it, and so does a pause', { timeout: 60_000 }, async () => {
  const bd = await board({ OUTBOX_MINUTE_MS: '1000', FAKEGH_POST_MS: '1000' });
  const sendingFirst = goes => sleep(Date.parse(goes) - Date.now() + 300);

  // the second due a while after the first: two due at once go at once
  const two = async (...numbers) => {
    const ids = [];

    for (const number of numbers) {
      if (ids.length) await sleep(700);
      ids.push(await bd.review(number));
      await bd.inState(ids.at(-1), 'out');
    }

    return { ids, box: (await bd.loops()).outbox };
  };

  try {
    await bd.srv.post('api/always', { what: 'changes', where: 'acme', hold: 3 });
    const { ids, box } = await two(12, 13);

    await sendingFirst(box[0].goes);
    assert.equal(bd.posted(), 0, 'the first is on its way');
    assert.equal((await bd.srv.post(`api/outbox/${box[1].id}/stop`, {})).status, 200);
    await bd.inState(ids[0], 'wait');
    await bd.inState(ids[1], 'ask');
    await sleep(Math.max(0, Date.parse(box[1].goes) - Date.now()) + 300);
    assert.equal(bd.posted(), 1, 'the server is there, and the second was not sent');

    // paused as one goes: the next one stays, its time past
    await bd.srv.post('api/always', { what: 'changes', where: 'acme/widgets', hold: 3 });
    const more = await two(14, 15);

    await sendingFirst(more.box[0].goes);
    await bd.send('api/loops/rules', 'PUT', { paused: true });
    await bd.inState(more.ids[0], 'wait');
    await sleep(Math.max(0, Date.parse(more.box[1].goes) - Date.now()) + 300);
    assert.equal(bd.posted(), 2);
    assert.equal((await bd.loops()).outbox.length, 1);
  } finally {
    await bd.srv.stop();
  }
});

test('a standing yes from its sentence in Loops: what it sent, changed, off and on, taken back', async () => {
  const bd = await board({ OUTBOX_MINUTE_MS: '20' });
  const yes = async () => (await bd.loops()).auto.always[0];

  try {
    const { rule } = (await bd.srv.post('api/always', { what: 'changes', where: 'acme/widgets' })).body;
    const path = `api/always/${rule.id}`;

    assert.equal((await yes()).did, '');
    await bd.inState(await bd.review(12), 'wait');
    assert.equal((await yes()).did, '1 sent');
    const { runs } = (await bd.srv.api(`api/loops/${rule.id}/runs`)).body;

    assert.deepEqual(
      runs.map(run => [run.landed, run.url]),
      [['sent', prAt(12)]],
    );

    // changed: the same yes, since the same day
    const changed = (await bd.send(path, 'PUT', { where: 'acme', hold: 10 })).body.rule;

    assert.deepEqual(changed, { ...rule, where: 'acme', hold: 10 });
    assert.equal((await bd.send(path, 'PUT', { hold: 7000 })).status, 400);
    assert.equal((await bd.send('api/always/always-none', 'PUT', { hold: 10 })).status, 404);

    // off, it covers nothing; on, it does again
    assert.ok((await bd.send(path, 'PUT', { on: false })).body.rule.offAt);
    const asks = await bd.inState(await bd.review(13), 'ask');

    assert.ok(asks.ask);
    const on = (await bd.send(path, 'PUT', { on: true })).body.rule;

    assert.deepEqual([on.on, on.offAt], [undefined, undefined]);
    await bd.inState(await bd.review(14), 'wait');
    assert.equal(bd.posted(), 2);

    assert.equal((await bd.srv.api(path, { method: 'DELETE' })).status, 200);
    assert.deepEqual((await bd.loops()).auto.always, []);
  } finally {
    await bd.srv.stop();
  }
});

test('a restart as it goes: it may be on GitHub, so it asks and is not sent again', async () => {
  const dir = tmpDir('peix-outbox-cut-');
  const files = tmpDir('peix-outbox-');
  const opts = { dir, files, keep: true };
  const one = await board({ FAKEGH_POST_MS: '1500' }, opts);

  await one.srv.post('api/always', { what: 'changes', where: 'acme' });
  const id = await one.review(12);
  const out = await one.inState(id, 'out');

  await sleep(Math.max(0, Date.parse(out.goes) - Date.now()) + 600);
  await one.srv.stop();
  const two = await board({}, opts);

  try {
    const asks = await two.inState(id, 'ask');

    assert.match(asks.said, /may be on GitHub already/);
    await sleep(1500);
    assert.ok(two.posted() <= 1, 'the one that was on its way, at most');
    assert.deepEqual((await two.loops()).outbox, []);
  } finally {
    await two.srv.stop();
  }
});

test('whether it may go is asked till it goes: its loop off, or told to ask, or its PR pushed to', async () => {
  // GitHub is asked about a PR once: what the board knows of it is old by the time the thing goes
  const bd = await board({ OUTBOX_MINUTE_MS: '400', LOOP_PR_MS: '600000' });
  const change = (id, body) => bd.send(`api/loops/${id}`, 'PUT', body);

  try {
    const off = await bd.review(12, { asks: 'approve' });

    await bd.inState(off, 'out');
    assert.equal((await change(off, { on: false })).status, 200);
    assert.equal((await bd.inState(off, 'ask')).ask.kind, 'review');

    const told = await bd.review(13, { asks: 'approve' });

    await bd.inState(told, 'out');
    assert.equal((await change(told, { args: { url: prAt(13), asks: 'post' } })).status, 200);
    await bd.inState(told, 'ask');

    const pushed = await bd.review(14, { asks: 'approve' });

    await bd.inState(pushed, 'out');
    writeFileSync(bd.file('prs'), JSON.stringify({ 'acme/widgets#14': pr({ headRefOid: 'bbb2' }) }));

    await waitFor(
      async () => {
        const { runs } = (await bd.srv.api(`api/loops/${pushed}/runs`)).body;

        return runs.length === 2 && /The PR moved before your review was posted/.test(runs[1].tell);
      },
      { what: 'its next round, on the new commits' },
    );

    assert.equal(bd.posted(), 0);
  } finally {
    await bd.srv.stop();
  }
});
