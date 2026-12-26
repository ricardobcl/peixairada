// With no network the polls ask again every minute, and a pause ends with the Mac's sleep (2026-12-26,
// server/offline.mjs): the PRs' states, the PRs place's list and Jira's tickets, each on a clock moved by hand, against a
// gh and a site that cannot be reached, then refuse, then answer. What this checks: a failure for want of a network
// doubles nothing; a refusal still does, up to half an hour; an hour asleep ends either pause at the first beat after it.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir, waitFor } from '../lib/testserver.mjs';

const dir = tmpDir('peix-offline-');
const gh = join(dir, 'gh.mjs');
const says = join(dir, 'says');

writeFileSync(
  gh,
  `#!/usr/bin/env node
import { readFileSync } from 'node:fs';
console.error(readFileSync(${JSON.stringify(says)}, 'utf8'));
process.exit(1);
`,
  { mode: 0o755 },
);

process.env.GH_BIN = gh;
process.env.JIRA_API_TOKEN = 'a-token';

const { newSession, notePr, sessions } = await import('../server.mjs');
const { prAsked, sweepPrs } = await import('../server/prs/status.mjs');
const { desk, deskTick, readDesk } = await import('../server/prs/desk.mjs');
const jira = await import('../server/jira.mjs');
const { setSetup, setup } = await import('../server/setup.mjs');

const NO_NET = 'error connecting to api.github.com\ncheck your internet connection or https://githubstatus.com';
const LIMITED = 'gh: API rate limit exceeded for user ID 1.';
const BEAT = 10_000; // the registry's poll
const MIN = 60_000;
const real = Date.now.bind(Date);
const logged = [];
let ahead = 0;

Date.now = () => real() + ahead;
console.error = (...words) => logged.push(words.join(' '));

test('the PRs of the chats', async () => {
  const chat = newSession('11111111-1111-4111-8111-111111111111', join(dir, 'one.jsonl'));
  const url = 'https://github.com/acme/widgets/pull/1';

  sessions.set(chat.id, chat);
  chat.lastActivity = new Date(Date.now()).toISOString();
  notePr(chat, url, chat.lastActivity, 'user');

  /** The poll, until GitHub is asked again and has failed: the minutes that took. */
  const next = async () => {
    const from = Date.now();

    for (; Date.now() - from < 40 * MIN; ahead += BEAT) {
      sweepPrs();

      if (prAsked(url)) {
        const took = Date.now() - from;

        await waitFor(() => !prAsked(url), { what: 'the call failed' });
        return Math.round(took / MIN);
      }
    }

    return Infinity;
  };

  writeFileSync(says, NO_NET);
  await next();
  for (let turn = 0; turn < 4; turn++) assert.equal(await next(), 1, 'a minute on, each time');
  assert.equal(logged.filter(line => /error connecting/.test(line)).length, 1, 'said once');

  writeFileSync(says, LIMITED);
  const waits = [];

  for (let turn = 0; turn < 6; turn++) waits.push(await next());
  assert.deepEqual(waits, [1, 1, 2, 4, 8, 16], 'refused: twice as long each time');

  ahead += 2 * MIN; // the Mac asleep, thirty minutes of pause ahead
  assert.equal(await next(), 0, 'at once');
  assert.equal(await next(), 1, 'and from a minute again');
});

test('the PRs place’s list', async () => {
  writeFileSync(says, NO_NET);
  for (let turn = 0; turn < 4; turn++) await readDesk();
  assert.equal(desk.pause, MIN);

  writeFileSync(says, LIMITED);
  for (let turn = 0; turn < 4; turn++) await readDesk();
  assert.equal(desk.pause, 30 * MIN);

  deskTick();
  ahead += BEAT;
  deskTick();
  assert.equal(desk.pause, 30 * MIN);
  ahead += 2 * MIN;
  deskTick();
  assert.equal(desk.pause, 0, 'asleep since: over');
});

test('Jira’s tickets', async () => {
  setSetup({ ...setup, jira: { site: 'https://jira.example.com', email: 'me@example.com' } });
  const left = () => Math.round((jira.jiraPauseUntil - Date.now()) / MIN);
  let calls = 0;

  /** @type {() => Promise<Response>} */
  let answer = () => Promise.reject(new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }));

  globalThis.fetch = () => {
    calls++;
    return answer();
  };

  /** The poll, until the site is asked again. */
  const next = async () => {
    for (const was = calls; calls === was; ahead += BEAT) await jira.sweepTickets();
    return left();
  };

  assert.deepEqual([await next(), await next(), await next()], [1, 1, 1]);

  answer = () => Promise.resolve(new Response('{"message":"Too many requests"}', { status: 429 }));
  assert.deepEqual([await next(), await next(), await next(), await next()], [1, 2, 4, 8]);
  ahead += 2 * MIN;
  await jira.sweepTickets();
  assert.ok(jira.jiraPauseUntil <= Date.now(), 'asleep since: over');
});
