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

const login = (more = {}) =>
  writeFileSync(
    join(process.env.CLAUDE_DIR, '.credentials.json'),
    JSON.stringify({ claudeAiOauth: { accessToken: 'a-test-token', ...more } }),
  );

login();

const { closeDb, initUsageStore, openDb, planUsage, setTracking } = await import('../server.mjs');
const { forgetUsage } = await import('../server/usage.mjs');
const { setPlanOn } = await import('../server/state.mjs');
const { keptValue } = await import('../server/db.mjs');

setPlanOn(true); // your yes: a new board has none (the last test)
const calls = [];
const replies = [];

globalThis.fetch = async url => {
  assert.equal(String(url), 'https://api.anthropic.com/api/oauth/usage');
  calls.push(Date.now());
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

test('a login past its time is not sent: the numbers stay with why, and are back as soon as it is renewed', async () => {
  await sleep(320);
  const asked = calls.length;
  const said = logs.length;

  login({ expiresAt: Date.now() - 1000 });

  for (let round = 0; round < 3; round++) {
    const { code, body } = await planUsage();

    assert.deepEqual([code, session(body), calls.length], [200, 17, asked], `round ${round}`);
    assert.match(body.error, /login has run out: the next chat of yours that runs renews it/);
    assert.ok(Date.parse(body.retryAt) - Date.now() <= 300, `an interval, never doubled: ${body.retryAt}`);
    await sleep(320);
  }

  assert.equal(logs.length, said + 1, 'logged once');

  login({ expiresAt: Date.now() + 3600e3 });
  replies.push(numbers(18));
  const { body } = await planUsage();

  assert.deepEqual([session(body), body.error], [18, undefined]);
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

test('nothing is asked, and no login read, until your yes', async () => {
  const asked = calls.length;

  setPlanOn(false);
  const answer = await planUsage();

  assert.deepEqual([answer.code, answer.body.off, calls.length], [503, true, asked]);
  assert.match(String(answer.body.error), /Settings › Usage/);
});
