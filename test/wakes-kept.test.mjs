// A chat's wake-ups past the claude that set them (2026-12-27, server/wakes-kept.mjs): kept over a restart of the board, the
// board's once no claude runs them, typed into the chat as their time comes, back with a resume, and their drawer left
// standing again. Two reminders for January had gone with their idle drawers, and nothing said so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { alive, sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture, replyLines, toolLines } from '../scripts/fixture.mjs';

const tmp = tmpDir('peix-kept-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';

const { carryWakes, newSession, sessions, summary, tendWakes } = await import('../server.mjs');
const { keeps, wakesKept } = await import('../server/state.mjs');
const { answerOld } = await import('../server/wakes-kept.mjs');
const DAY = 86_400_000;

/** The alerts, as a page hears them. */
async function alertsOf(srv) {
  const { reader, got } = await srvEvents(srv);

  return { wakes: () => got.filter(alert => alert.kind === 'wake'), stop: () => reader.cancel().catch(() => {}) };
}

async function srvEvents({ url, key }) {
  const res = await fetch(`${url}events?key=${key}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const got = [];
  const { promise: snapshot, resolve } = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers());

  (async () => {
    let buf = '';

    for (;;) {
      const { value, done } = await reader.read();

      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n');

      buf = parts.pop();

      for (const part of parts) {
        const match = /^event: (\w+)\ndata: (.*)$/s.exec(part);

        if (match?.[1] === 'snapshot') resolve();
        if (match?.[1] === 'alert') got.push(JSON.parse(match[2]));
      }
    }
  })().catch(() => {}); // the server restarts under it

  await snapshot;
  return { reader, got };
}

test(
  'a reminder outlives its claude: kept over a restart, the board’s, back with a resume',
  { timeout: 60_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const chat = fx.chats[1];

    const srv = await startTestServer({
      claudeDir: fx.dir,
      fake: true,
      env: { DRAWER_IDLE_MS: '4000', WAKE_OFF_MS: '1500', TAIL_BYTES: '20000' },
    });

    const now = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);

    const resume = async () =>
      (await srv.post(`api/sessions/${chat.id}/terminal`, { cols: 90, rows: 24 })).body.terminal;

    let heard;

    try {
      const first = await resume();

      await waitFor(async () => (await now()).alive, { what: 'its claude' });
      const when = new Date(Date.now() + 8 * DAY);
      const of = { id: chat.id, cwd: chat.cwd };

      const lines = [
        ...toolLines({
          ...of,
          name: 'CronCreate',
          input: {
            cron: `${when.getMinutes()} ${when.getHours()} ${when.getDate()} ${when.getMonth() + 1} *`,
            prompt: 'raise the network fee work again',
            recurring: false,
          },
          result: 'Scheduled one-shot task ab12cd34. Session-only.',
          toolUseResult: { id: 'ab12cd34', recurring: false, durable: false, nextFireAt: when.getTime() },
        }),
        // a long reply since: the call is further back than a boot reads
        ...replyLines({ ...of, text: 'word '.repeat(6000) }),
        ...replyLines({ ...of, text: 'Set for next week.' }),
      ];

      appendFileSync(chat.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
      await waitFor(async () => (await now()).wake?.at === when.toISOString(), { what: 'its wake-up' });

      await waitFor(() => JSON.parse(readFileSync(join(srv.dir, 'state.json'), 'utf8')).wakes?.[chat.id], {
        what: 'the state file to have it',
      });

      await srv.restart();
      await waitFor(async () => (await now()).alive, { what: 'its claude, after the restart' });
      assert.equal((await now()).wake?.at, when.toISOString(), 'the restart kept it');

      // its claude ended: the board has it, on its card till a resume
      heard = await alertsOf(srv);
      await srv.api(`api/terminals/${first.id}`, { method: 'DELETE' });
      const off = await waitFor(async () => (await now()).wakeKept, { what: 'the card to have it' });

      assert.deepEqual([off.at, off.what], [when.toISOString(), 'raise the network fee work again']);
      assert.equal((await now()).wake, null);
      assert.equal(heard.wakes().length, 0, 'nothing is lost, and nothing said');
      heard.stop();

      await srv.restart();
      heard = await alertsOf(srv);
      await sleep(3500);
      assert.equal((await now()).wakeKept?.at, when.toISOString(), 'the card says it still');
      assert.equal(heard.wakes().length, 0, 'and no second alert');

      // resumed: Claude Code sets it again, and the drawer is left standing past DRAWER_IDLE_MS with no page on it
      const again = await resume();

      await waitFor(async () => (await now()).wake?.at === when.toISOString() && !(await now()).wakeKept, {
        what: 'the wake-up back',
      });

      await sleep(6500);
      assert.ok(alive(again.pid), 'its drawer stands');
      assert.equal((await now()).wake?.at, when.toISOString());
    } finally {
      heard?.stop();
      await srv.stop();
    }
  },
);

// ---- the poll's look alone ---------------------------------------------------------------------------------------------

const t0 = Date.now();

const chatWith = (id, wakes, extra = {}) =>
  Object.assign(newSession(id, `/x/${id}.jsonl`), {
    alive: true,
    live: { pid: 1, startedAt: t0 - DAY },
    wakes: new Map(Object.entries(wakes)),
    ...extra,
  });

const cron = (at, extra = {}) => ({
  kind: 'cron',
  at,
  recurring: false,
  cron: '7 9 4 1 *',
  what: 'look',
  from: t0,
  ...extra,
});

const pace = { kind: 'loop', at: t0 + 20 * 60_000, recurring: false, what: 'the canary', from: t0 };

/** Its claude gone, looked at till past WAKE_OFF_MS. */
const leave = (session, at = t0) => {
  session.alive = false;
  tendWakes(session, at);
  tendWakes(session, at + 61_000);
  return summary(session).wakeKept;
};

test('a /loop’s own pace is not a resume’s to bring back: its card says nothing of it', () => {
  const both = chatWith('k1', { loop: pace, 'cron:a': cron(t0 + 8 * DAY) });

  tendWakes(both, t0);
  assert.equal(leave(both).what, 'look', 'the cron alone');

  const alone = chatWith('k2', { loop: pace });

  tendWakes(alone, t0);
  assert.equal(leave(alone), undefined);

  // …but in a chat that keeps going by it, where the board goes on with it
  const going = chatWith('k12', { loop: { ...pace, prompt: '/loop look at the canary' } });
  const at = new Date(t0).toISOString();

  Object.assign(keeps, {
    k12: { on: true, at, by: 'loop', repos: [], drafts: false, may: 'ask', over: true, known: {}, rounds: [] },
  });

  tendWakes(going, t0);
  assert.equal(leave(going).what, 'the canary');
  delete keeps.k12;
});

test('a claude started again within the minute is none lost', () => {
  const session = chatWith('k3', { 'cron:a': cron(t0 + 8 * DAY) });

  tendWakes(session, t0);
  session.alive = false;
  tendWakes(session, t0 + 1000);
  session.alive = true;
  session.live = { pid: 2, startedAt: t0 + 5000 };
  tendWakes(session, t0 + 10_000);
  session.alive = false;
  tendWakes(session, t0 + 20_000);
  tendWakes(session, t0 + 70_000);
  assert.equal(summary(session).wakeKept, undefined, 'the minute runs from its last claude');
  tendWakes(session, t0 + 81_000);
  assert.equal(summary(session).wakeKept.what, 'look');
});

test('a chat with no claude that the board never saw run: its crons still ahead, never a branch’s copied ones', () => {
  const dead = { alive: false, live: null };
  const ahead = chatWith('k4', { 'cron:a': cron(t0 + 8 * DAY), 'cron:b': cron(t0 - DAY), loop: pace }, dead);

  assert.equal(leave(ahead).at, new Date(t0 + 8 * DAY).toISOString());

  const over = chatWith('k5', { 'cron:b': cron(t0 - DAY), loop: pace }, dead);

  assert.equal(leave(over), undefined);

  const branch = chatWith(
    'k6',
    { 'cron:a': cron(t0 + 8 * DAY) },
    { ...dead, forkAt: new Date(t0 + 1000).toISOString() },
  );

  assert.equal(leave(branch), undefined);
});

test('its time come with no claude: typed into the chat, once, as the board’s words', { timeout: 60_000 }, async () => {
  const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
  const chat = fx.chats[1];

  const srv = await startTestServer({
    claudeDir: fx.dir,
    fake: true,
    env: { WAKE_OFF_MS: '500', REGISTRY_POLL_MS: '300' },
  });

  const now = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);

  const told = () =>
    readFileSync(chat.file, 'utf8')
      .split('\n')
      .filter(line => line.includes('was set to wake on'));

  try {
    const { terminal } = (await srv.post(`api/sessions/${chat.id}/terminal`, { cols: 90, rows: 24 })).body;

    await waitFor(async () => (await now()).alive, { what: 'its claude' });
    const at = Date.now() + 7000;

    appendFileSync(
      chat.file,
      `${toolLines({
        id: chat.id,
        cwd: chat.cwd,
        name: 'CronCreate',
        input: { cron: '7 9 4 1 *', prompt: 'raise the network fee work again', recurring: false },
        result: 'Scheduled one-shot task ab12cd34. Session-only.',
        toolUseResult: { id: 'ab12cd34', recurring: false, durable: false, nextFireAt: at },
      })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

    await waitFor(async () => (await now()).wake, { what: 'its wake-up' });
    await srv.api(`api/terminals/${terminal.id}`, { method: 'DELETE' });
    await waitFor(async () => (await now()).wakeKept, { what: 'the board to have it' });
    assert.equal(told().length, 0, 'not before its time');
    await waitFor(() => told().length, { what: 'its reminder', timeout: 20_000 });
    assert.ok(Date.now() >= at);

    assert.match(
      told()[0],
      /raise the network fee work again\\n\\n\[peixAIrada typed this: this chat was set to wake on /,
    );

    await waitFor(async () => (await now()).alive, { what: 'its claude, opened for it' });
    await sleep(1500);
    assert.equal(told().length, 1, 'once');
    assert.equal((await now()).wakeKept, undefined, 'and off its card');
  } finally {
    for (const term of await srv.terminals().catch(() => [])) {
      await srv.api(`api/terminals/${term.id}`, { method: 'DELETE' });
    }

    await srv.stop();
  }
});

test('set before the board kept them, in chats that ended since: none runs by itself, each is asked of once', async () => {
  const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
  const [hourly, once] = fx.chats;
  const from = Date.now() - 2 * DAY;
  const soon = Date.now() + 9000;

  const sets = (chat, id, input, more) =>
    appendFileSync(
      chat.file,
      `${toolLines({
        id: chat.id,
        cwd: chat.cwd,
        name: 'CronCreate',
        input,
        result: `Scheduled task ${id}. Session-only.`,
        toolUseResult: { id, durable: false, ...more },
        at: new Date(from),
      })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  sets(hourly, 'ab12cd34', { cron: '7 * * * *', prompt: 'look at the cost report' }, { recurring: true });
  sets(once, 'ef56ab78', { cron: '7 9 4 1 *', prompt: 'raise the fee work', recurring: false }, { nextFireAt: soon });

  const srv = await startTestServer({
    claudeDir: fx.dir,
    fake: true,
    env: { WAKE_OFF_MS: '500', REGISTRY_POLL_MS: '300' },
  });

  const kept = async chat =>
    (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id).wakeKept;

  const answer = (chat, keep) => srv.post(`api/sessions/${chat.id}/old-wake`, { keep });

  try {
    await waitFor(async () => (await kept(hourly)) && kept(once), { what: 'both on their cards' });
    assert.deepEqual([(await kept(hourly)).old, (await kept(hourly)).what], [true, 'look at the cost report']);
    assert.equal((await kept(once)).old, true);

    await sleep(soon + 1500 - Date.now());
    assert.equal((await srv.terminals()).length, 0, 'its time came, and nothing was opened');
    assert.doesNotMatch(readFileSync(once.file, 'utf8'), /was set to wake on/);
    assert.equal(await kept(once), undefined, 'past, it is offered no more');

    // let go of, for good
    assert.equal((await answer(hourly, false)).status, 200);
    assert.equal(await kept(hourly), undefined);
    assert.equal((await answer(hourly, true)).status, 409);
    await srv.restart();
    await sleep(1500);
    assert.equal(await kept(hourly), undefined, 'nor asked of again');
  } finally {
    await srv.stop();
  }
});

test('one from before, wanted: the board’s from its next time on', () => {
  const session = chatWith('k13', {}, { alive: false, live: null });
  const jobs = [{ key: 'cron:a', ...cron(t0 + 1000, { recurring: true, cron: '7 * * * *', ends: t0 + 8 * DAY }) }];

  wakesKept.k13 = { jobs, told: new Date(t0 - DAY).toISOString(), old: 'asked' };
  assert.equal(summary(session).wakeKept.old, true);
  assert.ok(answerOld(session, true));
  assert.equal(wakesKept.k13.old, undefined);
  assert.ok(Date.parse(summary(session).wakeKept.at) > Date.now(), 'not for the times gone by');
  delete wakesKept.k13;
});

test('a /clear takes the wake-ups along: they go off there, and a resume of the chat that set them brings them back', () => {
  const from = chatWith('k8', { 'cron:a': cron(t0 + 8 * DAY), loop: pace });
  const to = chatWith('k9', {}, { wakes: null });

  for (const session of [from, to]) sessions.set(session.id, session);

  try {
    tendWakes(from, t0);
    carryWakes(from, to);
    from.alive = false;
    from.live = null;

    for (const at of [1000, 70_000, 140_000]) for (const session of [from, to]) tendWakes(session, t0 + at);

    assert.equal(summary(from).wakeKept, undefined, 'nothing is off');
    assert.equal(summary(to).wake.what, 'the canary');
    assert.equal(to.wakes.size, 2);

    // the claude ends: the cron is its first chat's to bring back, the /loop nobody's
    assert.equal(leave(to, t0 + 200_000), undefined);
    tendWakes(from, t0 + 270_000);
    assert.equal(summary(from).wakeKept.what, 'look');

    // resumed, that chat has it again
    from.alive = true;
    from.live = { pid: 3, startedAt: t0 + 300_000 };
    tendWakes(from, t0 + 300_000);
    assert.deepEqual([summary(from).wakeKept, summary(from).wake.what], [undefined, 'look']);
  } finally {
    for (const session of [from, to]) sessions.delete(session.id);
  }
});

test('a claude started on the chat a /clear went on in has none of the first one’s', () => {
  const from = chatWith('k10', { 'cron:a': cron(t0 + 8 * DAY) });
  const to = chatWith('k11', {}, { wakes: null });

  for (const session of [from, to]) sessions.set(session.id, session);

  try {
    tendWakes(from, t0);
    carryWakes(from, to);
    Object.assign(from, { alive: false, live: null });
    tendWakes(to, t0 + 1000);
    to.live = { pid: 2, startedAt: t0 + 5000 };
    tendWakes(to, t0 + 10_000);
    assert.equal(summary(to).wake, null);
    tendWakes(from, t0 + 20_000);
    assert.equal(summary(from).wakeKept.what, 'look', 'said at once, by the chat it comes back in');
  } finally {
    for (const session of [from, to]) sessions.delete(session.id);
  }
});
