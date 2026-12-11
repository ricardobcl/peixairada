// The plan usage's call through its failures (2026-12-01, rate limited: a 429 left the bar and the panel blank on every
// page loaded after it, and the boot asked again 40 s after the last server had). The endpoint is this file's own fetch;
// a restart is the usage module imported again, its memory new, the database the same.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, tmpDir } from '../lib/testserver.mjs';

delete process.env.USAGE; // this file asks — answered below, never the real endpoint
process.env.USAGE_POLL_MS = '300';
mkdirSync(process.env.CLAUDE_DIR, { recursive: true });

writeFileSync(
  join(process.env.CLAUDE_DIR, '.credentials.json'),
  JSON.stringify({ claudeAiOauth: { accessToken: 'a-test-token' } }),
);

const { closeDb, initUsageStore, openDb, planUsage, setTracking } = await import('../server.mjs');
const { forgetUsage } = await import('../server/usage.mjs');
const { keptValue } = await import('../server/db.mjs');

const calls = [];
const replies = [];
const sent = []; // each call's token

globalThis.fetch = async (url, options) => {
  assert.equal(String(url), 'https://api.anthropic.com/api/oauth/usage');
  calls.push(Date.now());
  sent.push(options?.headers?.authorization?.replace(/^Bearer /, ''));
  const reply = replies.shift() ?? [500, {}, {}];

  if (typeof reply === 'function') return reply();
  const [status, body, headers] = reply;

  return new Response(JSON.stringify(body), { status, headers });
};

const logs = [];

console.error = (...words) => logs.push(words.join(' '));

const numbers = percent => [
  200,
  { five_hour: { utilization: percent, resets_at: new Date(Date.now() + 3600e3).toISOString() } },
  {},
];

const RATE = 'Rate limited. Please try again later.';
const limited = (headers = {}) => [429, { error: { type: 'rate_limit_error', message: RATE } }, headers];
const session = body => body.windows?.find(win => win.key === 'five_hour')?.percent;
const restart = num => import(`../server/usage.mjs?restart=${num}`);

test('a failure never takes the numbers’ place, and nothing asks before its wait: a 429’s Retry-After, else an interval doubled', async () => {
  closeDb();
  assert.equal(await openDb(join(tmpDir('peix-ask-'), 'board.db')), true);
  setTracking({ usage: true });
  initUsageStore();

  replies.push(numbers(10));
  let answer = await planUsage();

  assert.deepEqual([answer.code, session(answer.body), calls.length], [200, 10, 1]);
  await planUsage();
  assert.equal(calls.length, 1, 'kept an interval for every asker');

  // refused, with a Retry-After of a second: the last numbers, its error, when it asks again
  await sleep(350);
  replies.push(limited({ 'retry-after': '1' }));
  answer = await planUsage();
  assert.equal(calls.length, 2);
  assert.deepEqual([answer.code, session(answer.body), answer.body.error], [200, 10, RATE], 'the numbers kept');
  assert.ok(Date.parse(answer.body.retryAt) - Date.now() > 700, `the Retry-After's second: ${answer.body.retryAt}`);

  assert.match(
    logs.at(-1),
    /usage API: Rate limited\. .* — 1 failed in a row, asking again in 1 s \(HTTP 429, retry-after: 1\)/,
  );

  await sleep(400); // the interval over, the Retry-After not
  answer = await planUsage();
  assert.equal(calls.length, 2, 'no ask inside the wait, whoever asks');
  assert.equal(answer.body.error, RATE);

  await sleep(Date.parse(answer.body.retryAt) - Date.now() + 50);
  replies.push(numbers(12));
  answer = await planUsage();

  assert.deepEqual(
    [calls.length, session(answer.body), answer.body.error],
    [3, 12, undefined],
    'asked again: new numbers',
  );

  assert.match(logs.at(-1), /answered again, after 1 failed in a row/);

  // no Retry-After: an interval, then two
  await sleep(350);
  replies.push(limited());
  await planUsage();
  assert.equal(calls.length, 4);
  await sleep(150);
  await planUsage();
  assert.equal(calls.length, 4, 'an interval first');
  await sleep(200);
  replies.push(limited());
  await planUsage();
  assert.equal(calls.length, 5);
  await sleep(350);
  await planUsage();
  assert.equal(calls.length, 5, 'then twice as long');
});

test('no network is no refusal: asked again an interval on, never doubled, and a refusal after it starts from one', async () => {
  await sleep(400); // past the last wait
  replies.push(numbers(15));
  await planUsage(); // answered: no refusal in a row
  await sleep(320);

  const offline = () => {
    throw new TypeError('fetch failed', {
      cause: Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }),
    });
  };

  for (let round = 0; round < 4; round++) {
    replies.push(offline);
    const answer = await planUsage();

    assert.equal(answer.body.error, 'usage API: fetch failed (ENOTFOUND)');

    assert.ok(
      Date.parse(answer.body.retryAt) - Date.now() <= 300,
      `an interval, round ${round}: ${answer.body.retryAt}`,
    );

    await sleep(320);
  }

  replies.push(limited());
  const answer = await planUsage();

  assert.ok(Date.parse(answer.body.retryAt) - Date.now() <= 300, 'the first refusal waits one interval');
  assert.match(logs.at(-1), /5 failed in a row, asking again in 0 s \(HTTP 429\)/);
});

test('an answer it cannot read is a refusal, not no network: its wait doubles (2026-12-02, the review)', async () => {
  await sleep(320);
  replies.push(numbers(16));
  await planUsage();
  await sleep(320);

  replies.push([200, null, {}]); // null: usageWindows throws a TypeError of its own, with no cause
  let answer = await planUsage();

  assert.match(answer.body.error, /^usage API: /);
  assert.ok(!/ENOTFOUND/.test(answer.body.error));
  await sleep(Date.parse(answer.body.retryAt) - Date.now() + 20);

  replies.push([200, null, {}]);
  answer = await planUsage();

  assert.ok(
    Date.parse(answer.body.retryAt) - Date.now() > 300,
    `the second waits two intervals: ${answer.body.retryAt}`,
  );

  await sleep(Date.parse(answer.body.retryAt) - Date.now() + 20);
  replies.push(numbers(17)); // answered again: the next test starts from no refusal
  await planUsage();
});

// Claude Code's login, as Claude Code writes it: the token and when it runs out (2026-12-10)
const login = (token, expiresAt) =>
  writeFileSync(
    join(process.env.CLAUDE_DIR, '.credentials.json'),
    JSON.stringify({ claudeAiOauth: { accessToken: token, ...(expiresAt ? { expiresAt } : {}) } }),
  );

const EXPIRED = /Claude Code's login has expired/;
const REFUSED = /Claude Code's login was refused/;

const unauthorized = () => [
  401,
  { error: { message: 'OAuth access token has expired. Re-authenticate to continue.' } },
  {},
];

test('a login past its time is never sent, nor one refused: no 429 for a token only Claude Code can renew (2026-12-10)', async () => {
  await sleep(400); // past the last wait
  replies.push(numbers(30));
  await planUsage();
  await sleep(320);

  // expired: nothing sent, the numbers kept with why, no "asking again", read again an interval on — and never doubled
  login('old-token', Date.now() - 1000);
  const asked = calls.length;
  let answer = await planUsage();

  assert.equal(calls.length, asked, 'an expired login is not sent');
  assert.deepEqual([answer.code, session(answer.body)], [200, 30], 'the numbers kept');
  assert.match(answer.body.error, EXPIRED);
  assert.equal(answer.body.retryAt, undefined, 'nothing is asked, so no "asking again at"');
  assert.match(logs.at(-1), /usage API: not asked — Claude Code's login has expired/);
  const said = logs.length;

  for (let round = 0; round < 3; round++) {
    await sleep(320);
    answer = await planUsage();
    assert.match(answer.body.error, EXPIRED);
  }

  assert.equal(calls.length, asked, 'still nothing sent');
  assert.equal(logs.length, said, 'logged once');

  // Claude Code renews it: asked at once, its new token
  login('new-token', Date.now() + 8 * 3600e3);
  await sleep(320);
  replies.push(numbers(31));
  answer = await planUsage();

  assert.deepEqual(
    [calls.length, sent.at(-1), session(answer.body), answer.body.error],
    [asked + 1, 'new-token', 31, undefined],
  );

  assert.match(logs.at(-1), /usage API: answered again$/);

  // refused before its time (revoked, signed out elsewhere): sent once, never again; asked an interval after the next one
  await sleep(320);
  replies.push(unauthorized());
  answer = await planUsage();
  assert.equal(calls.length, asked + 2);
  assert.ok(Date.parse(answer.body.retryAt) - Date.now() <= 300, 'an interval on, not doubled');

  for (let round = 0; round < 3; round++) {
    await sleep(320);
    answer = await planUsage();
    assert.match(answer.body.error, REFUSED);
  }

  assert.equal(calls.length, asked + 2, 'the refused login is never sent again');

  // …through a restart too
  const after = await restart(3);

  after.initUsageStore();
  await sleep(320);
  answer = await after.planUsage();
  assert.equal(calls.length, asked + 2, 'nor by the next server');
  assert.match(answer.body.error, REFUSED);

  login('newer-token', Date.now() + 8 * 3600e3);
  replies.push(numbers(32));
  await sleep(320);
  answer = await after.planUsage();
  assert.deepEqual([calls.length, sent.at(-1), session(answer.body)], [asked + 3, 'newer-token', 32]);

  // this file's own server answered again too, for the next test
  await sleep(320);
  replies.push(numbers(32));
  await planUsage();
});

test('the panel’s ↻ asks now, past an hour’s Retry-After and an expired login, one call at a time (2026-12-10)', async () => {
  await sleep(320);
  replies.push(limited({ 'retry-after': '3600' }));
  let answer = await planUsage();
  const asked = calls.length;

  assert.ok(Date.parse(answer.body.retryAt) - Date.now() > 3500e3, 'an hour’s wait');
  assert.equal((await planUsage()).body.error, RATE, 'kept to it');
  assert.equal(calls.length, asked);

  replies.push(numbers(40));
  answer = await planUsage({ force: true });
  assert.deepEqual([calls.length, session(answer.body), answer.body.error], [asked + 1, 40, undefined], 'asked now');

  // forced, an expired login is sent anyway: it is the endpoint's to say
  login('stale-token', Date.now() - 1000);
  replies.push(unauthorized());
  answer = await planUsage({ force: true });
  assert.deepEqual([calls.length, sent.at(-1)], [asked + 2, 'stale-token']);
  assert.match(answer.body.error, /OAuth access token has expired/);

  // two at once are one call; an ask in flight goes first, then the forced one
  login('a-test-token');
  let release;

  replies.push(() => new Promise(resolve => (release = () => resolve(Response.json(numbers(41)[1])))));
  const first = planUsage({ force: true });
  const second = planUsage({ force: true });
  const plain = planUsage();

  await sleep(50);
  assert.equal(calls.length, asked + 3, 'one call');
  release();

  assert.deepEqual(
    (await Promise.all([first, second, plain])).map(one => session(one.body)),
    [41, 41, 41],
  );

  assert.equal(calls.length, asked + 3);

  const slow = new Promise(resolve => (release = resolve));

  replies.push(async () => {
    await slow;
    return Response.json(numbers(43)[1]);
  });

  replies.push(numbers(44));
  await sleep(320);
  const plainFirst = planUsage();
  const forced = planUsage({ force: true });

  await sleep(50);
  assert.equal(calls.length, asked + 4, 'the forced one waits for the ask in flight');
  release();
  assert.equal(session((await plainFirst).body), 43);
  assert.equal(session((await forced).body), 44, 'then asks again');
  assert.equal(calls.length, asked + 5);
});

test('a restart answers the last numbers and any wait it was in, and asks only when due', async () => {
  await sleep(400); // past the last wait
  replies.push(numbers(20));
  await planUsage();
  const asked = calls.length;

  const second = await restart(1);

  second.initUsageStore();
  let answer = await second.planUsage();

  assert.equal(calls.length, asked, 'the boot asks nothing: the numbers are less than an interval old');
  assert.deepEqual([answer.code, session(answer.body), answer.body.error], [200, 20, undefined]);

  // that server refused in turn, then restarted: the new one waits too, and says why
  await sleep(350);
  replies.push(limited({ 'retry-after': '2' }));
  await second.planUsage();
  const third = await restart(2);

  third.initUsageStore();
  answer = await third.planUsage();
  assert.equal(calls.length, asked + 1, 'the wait outlives the restart');
  assert.deepEqual([answer.code, session(answer.body), answer.body.error], [200, 20, RATE]);
  assert.ok(Date.parse(answer.body.retryAt) > Date.now() + 1000, 'and when it asks again');

  // the usage not kept: its numbers leave the database with the rest
  setTracking({});
  forgetUsage();
  assert.equal(keptValue('usage.answer'), null);
  closeDb();
});
