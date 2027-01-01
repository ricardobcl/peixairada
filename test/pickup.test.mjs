// A reply the Mac cut off (2026-12-24, server/pickup.mjs): which errors are one, then a server with the fake claude. It
// goes on by itself once somebody is back at the Mac and the network answers, in sight first and marked as the board's;
// Not now, a word of yours or a draft leaves it; any other error is yours; so is the fourth in a row. What it cannot go
// on with calls you: a draft in the prompt, a chat outside the board's drawers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import './env.mjs';
import { COMPUTER } from '../lib/platform.mjs';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { apiErrorLines, makeFixture } from '../scripts/fixture.mjs';

const { fold, newSession, typedIn } = await import('../server.mjs');
const { statusOf } = await import('../server/sessions.mjs');

const SLEPT = 'API Error: Your computer went to sleep mid-response. The response above may be incomplete.';
const LOST = 'API Error: Connection lost mid-response. The response above may be incomplete.';

test('which errors cut a reply off', () => {
  const cut = (text, extra = {}, error = 'server_error') => {
    const session = newSession('w1', '/x/w1.jsonl');

    session.silent = true;
    for (const line of apiErrorLines({ id: 'w1', cwd: '/x', text, error, extra })) fold(session, line);
    return session.stopped?.cut ?? null;
  };

  assert.equal(cut(SLEPT), 'slept');
  assert.equal(cut('API Error: as they say it next', { apiError: 'computer_slept' }), 'slept');
  assert.equal(cut(LOST), 'lost');
  assert.equal(cut('API Error: x', { apiError: 'connection_failed', streamCutCause: 'stale_connection' }), 'lost');
  assert.equal(cut('API Error: Can’t reach the API server (ENOTFOUND)'), 'lost');
  assert.equal(cut('API Error: 529 Overloaded'), null);
  assert.equal(cut('API Error: Request timed out'), null);
  assert.equal(cut('Login reached its time limit · Please run /login', {}, 'authentication_failed'), null);

  assert.equal(
    cut('You’ve hit your limit', { quotaLimits: { rateLimitType: 'five_hour', resetsAt: 1 } }, 'rate_limit'),
    null,
  );
});

/** The board's alerts of a chat, from now on. */
async function alertsOf(srv, id) {
  const stop = new AbortController();
  const got = [];
  const res = await fetch(`${srv.url}events?key=${srv.key}`, { signal: stop.signal });

  (async () => {
    let held = '';

    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      const events = (held + chunk).split('\n\n');

      held = events.pop();

      for (const event of events) {
        const [, data] = /^event: alert\ndata: (.*)$/.exec(event) || [];
        const alert = data && JSON.parse(data);

        if (alert?.sessionId === id) got.push(alert);
      }
    }
  })().catch(() => {}); // closed, or the server gone

  return { got, close: () => stop.abort() };
}

async function board({ hold = '1500' } = {}) {
  const dir = tmpDir('peix-pickup-');
  const cwd = tmpDir('peix-pickup-cwd-');
  const claudeDir = join(dir, 'claude');
  const idle = join(dir, 'idle');
  const ioreg = join(dir, 'ioreg');
  const busctl = join(dir, 'busctl'); // Linux's

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [{ cwd, title: 'Retry refunds', prompt: 'retry them', reply: 'Reading it.' }]);

  /** How long nobody has touched the Mac, in seconds. */
  const untouched = seconds => {
    writeFileSync(idle, `  |   "HIDIdleTime" = ${seconds}000000000\n`);
    writeFileSync(`${idle}.linux`, `t ${seconds}000\n`);
  };

  untouched(900);
  writeFileSync(ioreg, `#!/bin/sh\ncat '${idle}'\n`, { mode: 0o755 });
  writeFileSync(busctl, `#!/bin/sh\ncat '${idle}.linux'\n`, { mode: 0o755 });

  // the network, while it is up
  const net = createServer(socket => socket.on('error', () => {}).end());

  await new Promise(done => net.listen(0, '127.0.0.1', () => done(null)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (net.address());
  const down = () => new Promise(done => net.close(() => done(null)));
  const up = () => new Promise(done => net.listen(port, '127.0.0.1', () => done(null)));

  const srv = await startTestServer({
    claudeDir,
    fake: true,
    env: {
      IOREG_BIN: ioreg,
      BUSCTL_BIN: busctl,
      PICKUP_HOST: `127.0.0.1:${port}`,
      PICKUP_HOLD_MS: hold,
      PICKUP_ASK_MS: '200',
      REGISTRY_POLL_MS: '300',
    },
  });

  const summary = async () => (await srv.api('api/sessions')).body.sessions.find(session => session.id === chat.id);

  const until = (what, holds) =>
    waitFor(async () => (one => holds(one) && one)(await summary()), { what, timeout: 12_000 });

  const stops = (text, more = {}) =>
    appendFileSync(
      chat.file,
      `${apiErrorLines({ id: chat.id, cwd, text, ...more })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const typed = () =>
    readFileSync(chat.file, 'utf8')
      .split('\n')
      .filter(line => line.includes('peixAIrada typed this'))
      .map(line => typedIn(JSON.parse(line).message.content[0].text));

  const { body } = await srv.post(`api/sessions/${chat.id}/terminal`, {});

  await until('its claude', session => session.alive);

  const close = async () => {
    await srv.stop();
    if (net.listening) await down();
  };

  return { srv, chat, until, stops, typed, untouched, down, up, close, term: body.terminal.id };
}

test('what the board typed begins a turn: the idle before it is the last one’s', () => {
  const at = seconds => new Date(1_800_000_000_000 + seconds * 1000).toISOString();

  const chat = {
    alive: true,
    status: 'working',
    live: { status: 'idle', statusAt: Date.parse(at(20)) },
    rivals: [],
    lastUserAt: at(0),
    typed: { at: at(30), words: 'continue', why: 'the connection dropped in the middle of the reply, and is back' },
  };

  assert.equal(statusOf(chat), 'working', 'the registry has yet to say busy');
  assert.equal(statusOf({ ...chat, live: { status: 'idle', statusAt: Date.parse(at(40)) } }), 'idle');
});

test('a sleep: it goes on once you are back, and says so first', async () => {
  const { srv, until, stops, typed, untouched, close } = await board();

  try {
    stops(SLEPT);
    const cut = await until('cut off', session => session.foot?.cut);

    assert.deepEqual([cut.foot.cut.why, cut.foot.cut.waits, cut.foot.cut.goes], ['slept', true, undefined]);
    await sleep(2600); // two reads of the Mac, with nobody at it
    assert.equal((await until('still so', session => session.foot?.cut)).foot.cut.goes, undefined);

    untouched(0);
    const soon = await until('you are back', session => session.foot?.cut?.goes);

    assert.equal(typed().length, 0, 'said before it is typed');
    const after = await until('gone on', session => session.lastReplyAt > soon.lastReplyAt);

    assert.deepEqual(typed(), [
      { words: 'continue', why: `the ${COMPUTER} slept in the middle of the reply, and is awake again` },
    ]);

    assert.equal(after.foot, null);
    const { runs } = (await srv.api('api/loops/pickup/runs')).body;

    assert.deepEqual([runs.length, runs[0].landed, runs[0].said], [1, 'sent', `The ${COMPUTER} slept mid-reply`]);
  } finally {
    await close();
  }
});

test('a connection lost: once the network answers; never for Not now, a draft, the switch off or another error', async () => {
  const { srv, chat, until, stops, typed, down, up, close, term } = await board({ hold: '600' });
  const pickup = body => srv.post(`api/sessions/${chat.id}/pickup`, body);

  const turn = on =>
    srv.api('api/auto', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pickup: { on } }),
    });

  try {
    await down();
    stops(LOST);
    await until('cut off', session => session.foot?.cut?.waits);
    await sleep(900);
    assert.equal(typed().length, 0, 'no network yet');
    await up();
    await until('gone on', session => typed().length === 1 && session.status === 'idle' && !session.foot);

    // Not now: with the network away, or it goes on before a slow Mac has looked
    await down();
    stops(LOST);
    const { at } = (await until('cut again', session => session.foot?.cut?.waits)).foot.cut;

    assert.equal((await pickup({ go: false, at: '2020-01-01T00:00:00.000Z' })).status, 409);
    assert.equal((await pickup({ go: false, at })).status, 200);
    assert.equal((await until('left', session => !session.foot)).status, 'idle');
    await up();
    await sleep(900);
    assert.equal(typed().length, 1);

    // another error
    stops('API Error: 529 Overloaded');
    await sleep(900);
    assert.equal((await until('an error like any', () => true)).foot, null);

    // the switch off: Go on is yours to press, and goes as your word
    assert.equal((await turn(false)).status, 200);
    stops(LOST);
    const mine = (await until('yours', session => session.foot?.cut)).foot.cut;

    assert.equal(mine.waits, undefined);
    await sleep(900);
    assert.equal(typed().length, 1);
    assert.equal((await pickup({ go: true, at: mine.at })).status, 200);
    await until('your word', session => session.lastPrompt === 'continue' && !session.saidForYou);

    // a draft of yours in the prompt
    assert.equal((await turn(true)).status, 200);
    await until('answered', session => session.status === 'idle');
    const ws = new WebSocket(srv.ws(`api/terminals/${term}/ws`));

    await new Promise(done => ws.addEventListener('open', done, { once: true }));
    ws.send(JSON.stringify({ t: 'in', d: 'half a thought' }));
    await sleep(900); // the alert of the reply before it out, too
    const alerts = await alertsOf(srv, chat.id);

    stops(LOST);
    await until('not over a draft', session => session.foot?.cut && !session.foot.cut.waits);
    await sleep(900);
    assert.equal(typed().length, 1);

    assert.deepEqual(
      alerts.got.map(alert => alert.quiet),
      [false],
      'it calls you',
    );

    alerts.close();
    ws.close();
  } finally {
    await close();
  }
});

test('cut off in VS Code, out of the board’s reach: it calls you', async () => {
  const dir = tmpDir('peix-pickup-');
  const claude = spawn('/bin/sleep', ['60']);

  const {
    chats: [chat],
  } = makeFixture(join(dir, 'claude'), [
    { cwd: dir, title: 'One', prompt: 'a', reply: 'b', live: { pid: claude.pid, entrypoint: 'claude-vscode' } },
  ]);

  const srv = await startTestServer({ claudeDir: join(dir, 'claude') });

  try {
    const alerts = await alertsOf(srv, chat.id);
    const lines = apiErrorLines({ id: chat.id, cwd: dir, text: LOST });

    appendFileSync(chat.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
    await waitFor(() => alerts.got.length, { what: 'its alert' });
    assert.deepEqual([alerts.got[0].kind, alerts.got[0].quiet], ['reply', false]);
    alerts.close();
  } finally {
    claude.kill();
    await srv.stop();
  }
});
