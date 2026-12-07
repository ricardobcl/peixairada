// What is left of the usage credits (2026-12-06): asked of the organization's prepaid credits beside the usage, only with
// its switch on, on the plans whose credits are your own, and never at the usage's cost. Both endpoints are this file's
// own fetch.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, tmpDir } from '../lib/testserver.mjs';

delete process.env.USAGE; // this file asks — answered below, never the real endpoints
process.env.USAGE_POLL_MS = '100'; // what is left is asked again five of them on
mkdirSync(process.env.CLAUDE_DIR, { recursive: true });

const ORG = '00000000-0000-4000-8000-000000000001';
const LEFT = `https://api.anthropic.com/api/oauth/organizations/${ORG}/prepaid/credits`;

const login = more =>
  writeFileSync(
    join(process.env.CLAUDE_DIR, '.credentials.json'),
    JSON.stringify({
      claudeAiOauth: { accessToken: 'a-test-token', subscriptionType: 'pro', organizationUuid: ORG, ...more },
    }),
  );

const { closeDb, initUsageStore, openDb, planUsage, setTracking } = await import('../server.mjs');
const { askCredits, forgetCredits } = await import('../server/usage.mjs');
const { keptValue } = await import('../server/db.mjs');

const asked = []; // what is left, each ask's headers
let polls = 0; // the usage's
const logs = [];
let spent = 154;
let enabled = true;
let balance = null;
let wallet = () => [200, { amount: 346, currency: 'USD', balance: { credits: { amount_minor: 346, exponent: 2 } } }];

console.error = (...words) => logs.push(words.join(' '));

const minor = amount => ({ amount_minor: amount, currency: 'USD', exponent: 2 });

globalThis.fetch = async (url, { headers }) => {
  if (String(url) === 'https://api.anthropic.com/api/oauth/usage') {
    polls++;

    return Response.json({
      five_hour: { utilization: 10, resets_at: new Date(Date.now() + 3600e3).toISOString() },
      spend: { enabled, used: minor(spent), limit: minor(4000), balance },
    });
  }

  assert.equal(String(url), LEFT);
  asked.push(headers);
  const [status, body] = await wallet();

  return Response.json(body, { status });
};

/** The next poll's credits: past the interval the last answer is kept for. */
const poll = async () => {
  await sleep(120);
  const { code, body } = await planUsage();

  assert.deepEqual([code, body.error, body.windows[0].percent], [200, undefined, 10], 'the usage, whatever is left');
  return body.credits;
};

test('its switch off, as it is at first: not asked for', async () => {
  login();
  assert.deepEqual(await poll(), { enabled: true, used: 1.54, limit: 40, balance: null, currency: 'USD' });
  setTracking({ usage: true, tokens: true });
  assert.equal((await poll()).balance, null, "no other switch's");
  assert.equal(asked.length, 0);
});

test('what is left comes with the usage, asked again once something was spent or five polls on', async () => {
  setTracking({ credits: true });
  assert.deepEqual(await poll(), { enabled: true, used: 1.54, limit: 40, balance: 3.46, currency: 'USD' });
  assert.equal(asked[0].authorization, 'Bearer a-test-token');
  assert.equal(asked[0]['x-organization-uuid'], ORG);

  assert.equal((await poll()).balance, 3.46);
  assert.equal(asked.length, 1, 'nothing spent: the same');

  spent = 200;
  wallet = () => [200, { amount: 300, currency: 'USD' }];
  assert.equal((await poll()).balance, 3);
  assert.equal(asked.length, 2, 'spent: asked at once');

  wallet = () => [200, { amount: 2800, currency: 'USD' }]; // $25 bought, nothing spent
  await sleep(500);
  assert.equal((await poll()).balance, 28);
  assert.equal(asked.length, 3);
});

test('a failure: the last one while nothing was spent since, else none — and no ask each poll', async () => {
  wallet = () => [500, {}];
  await sleep(500);
  assert.equal((await poll()).balance, 28, 'nothing spent: it stands');
  assert.equal(asked.length, 4);
  assert.match(logs.at(-1), /usage credits: what is left not read — HTTP 500/);

  spent = 250;
  assert.equal((await poll()).balance, null, 'spent, and not read: none said');
  assert.equal(asked.length, 5);
  assert.equal((await poll()).balance, null);
  assert.equal(asked.length, 5, 'not asked again at the next poll');

  wallet = () => [200, { amount: null }];
  await sleep(500);
  assert.equal((await poll()).balance, null);
  assert.match(logs.at(-1), /no amount in the answer/);
  assert.ok(!logs.some(line => line.includes(ORG) || line.includes('a-test-token')), 'no id or token in the log');
});

test('not asked: credits off, the usage says it itself, a plan whose credits are not your own, no organization', async () => {
  wallet = () => [200, { amount: 100, currency: 'USD' }];
  await sleep(500);
  const before = asked.length;

  enabled = false;
  assert.equal((await poll()).balance, null);
  enabled = true;

  balance = minor(777);
  assert.equal((await poll()).balance, 7.77, "the usage's own");
  balance = null;

  for (const more of [
    { subscriptionType: 'enterprise' },
    { subscriptionType: 'team' },
    { subscriptionType: undefined },
    { organizationUuid: undefined },
    { organizationUuid: '../../elsewhere' },
  ]) {
    login(more);
    assert.equal((await poll()).balance, null, JSON.stringify(more));
  }

  assert.equal(asked.length, before);

  login();
  assert.equal((await poll()).balance, 1, 'and asked again on the plan it is for');
});

test('the switch turned: on, asked at once and the usage not again; off, forgotten — an ask under way, the kept answer too', async () => {
  closeDb();
  assert.equal(await openDb(join(tmpDir('peix-credits-'), 'board.db')), true);
  setTracking({ usage: true });
  initUsageStore();
  forgetCredits();

  const kept = () => JSON.parse(keptValue('usage.answer').value).credits.balance;

  assert.equal((await poll()).balance, null);
  let before = [polls, asked.length];

  process.env.USAGE_POLL_MS = '60000'; // the last answer stands from here: no ask but the switch's
  setTracking({ usage: true, credits: true });
  askCredits();
  assert.equal((await planUsage()).body.credits.balance, 1, 'a page that asks meanwhile waits for it');
  assert.deepEqual([polls, asked.length], [before[0], before[1] + 1]);
  assert.equal(kept(), 1);

  setTracking({ usage: true });
  forgetCredits();
  assert.equal((await planUsage()).body.credits.balance, null);
  assert.equal(kept(), null, 'off the database too');

  // turned off while it is asked: its answer is let go
  let answer;

  wallet = () => new Promise(done => (answer = () => done([200, { amount: 500, currency: 'USD' }])));
  setTracking({ usage: true, credits: true });
  askCredits();
  const page = planUsage();

  while (!answer) await sleep(5);
  setTracking({ usage: true });
  forgetCredits();
  answer();
  assert.equal((await page).body.credits.balance, null);
  assert.equal(kept(), null);

  // on again: asked anew, never the one let go
  wallet = () => [200, { amount: 900, currency: 'USD' }];
  before = asked.length;
  setTracking({ usage: true, credits: true });
  askCredits();
  assert.equal((await planUsage()).body.credits.balance, 9);
  assert.equal(asked.length, before + 1);
  closeDb();
});
