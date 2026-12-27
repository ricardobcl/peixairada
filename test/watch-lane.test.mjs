// The Watching lane's server half (2026-10-31, round XIII): a turn its own task's notice woke (`woken`), the wake-ups a
// chat sets itself (`wake`, from ScheduleWakeup and CronCreate as Claude Code writes them), and a turn that stopped short
// (`stopped`: an API error after its retries, the token limit, a refusal) — pure functions of server.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';

const tmp = tmpDir('peix-watch-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';

const {
  fold,
  newSession,
  summary,
  cronNext,
  nextWake,
  pruneWakes,
  noteSamples,
  noticeReset,
  openDb,
  initUsageStore,
  setTracking,
} = await import('../server.mjs');

// judged against the real clock, as tasks are: the lines date from a few minutes ago
const t0 = Date.now() - 5 * 60_000;
const at = seconds => new Date(t0 + seconds * 1000).toISOString();

const live = id => {
  const session = newSession(id, `/x/${id}.jsonl`);

  session.alive = true;
  session.live = { pid: 1, startedAt: t0 - 3600_000 };
  return session;
};

const user = (text, seconds, extra = {}) => ({
  type: 'user',
  message: { role: 'user', content: [{ type: 'text', text }] },
  timestamp: at(seconds),
  cwd: '/tmp/repo',
  ...extra,
});

const said = (blocks, stop, seconds, extra = {}) => ({
  type: 'assistant',
  message: { role: 'assistant', model: 'claude-opus-5', id: `m${seconds}`, content: blocks, stop_reason: stop },
  timestamp: at(seconds),
  cwd: '/tmp/repo',
  ...extra,
});

const call = (id, name, input, seconds) => said([{ type: 'tool_use', id, name, input }], 'tool_use', seconds);

const result = (id, content, seconds, toolUseResult) => ({
  type: 'user',
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
  timestamp: at(seconds),
  cwd: '/tmp/repo',
  ...(toolUseResult && { toolUseResult }),
});

const note = (task, seconds, status) =>
  user(
    `<task-notification>\n<task-id>${task}</task-id>\n${status ? `<status>${status}</status>\n` : ''}<summary>Monitor event</summary>\n<event>Build: pass</event>\n</task-notification>`,
    seconds,
    { origin: { kind: 'task-notification' }, promptSource: 'system' },
  );

test("a turn the chat's own monitor woke is woken; your word, its end and the reply are not", () => {
  const session = live('w1');

  fold(session, user('watch the CI', 0));
  fold(session, call('tm', 'Monitor', { description: 'CI on #382', timeout_ms: 1800_000 }, 1));
  fold(session, result('tm', 'Monitor started (task mon1abc, expires in 30m).', 2));
  fold(session, said([{ type: 'text', text: 'watching' }], 'end_turn', 3));
  assert.equal(summary(session).woken, false, 'your turn, ended');
  assert.equal(fold(session, note('mon1abc', 10)), true, 'the notice between turns is news');
  fold(session, call('tb', 'Bash', { command: 'gh pr checks' }, 11));
  let sum = summary(session);

  assert.equal(sum.status, 'working');
  assert.equal(sum.woken, true, "the turn it woke is the monitor's");
  assert.equal(sum.tasks.length, 1);
  fold(session, note('mon1abc', 12)); // another event mid-turn: still the same woken turn
  assert.equal(summary(session).woken, true);
  fold(session, said([{ type: 'text', text: 'still waiting' }], 'end_turn', 13));
  assert.equal(summary(session).woken, false, 'ended: idle, and Watching by its task');
  fold(session, note('mon1abc', 20));
  fold(session, call('tc', 'Bash', { command: 'ls' }, 21));
  assert.equal(summary(session).woken, true);
  fold(session, user('and the lint?', 22));
  assert.equal(summary(session).woken, false, 'your word mid-turn makes it yours');
  fold(session, said([{ type: 'text', text: 'clean' }], 'end_turn', 23));
  // a notice mid-turn of yours does not make your turn the monitor's
  fold(session, user('deploy it', 30));
  fold(session, note('mon1abc', 31));
  fold(session, call('td', 'Bash', { command: 'make deploy' }, 32));
  assert.equal(summary(session).woken, false, 'a notice inside your turn is no wake');
  fold(session, said([{ type: 'text', text: 'deployed' }], 'end_turn', 33));
  // the last task ending: the woken turn is plain work (the page: Clauding)
  fold(session, note('mon1abc', 40, 'completed'));
  fold(session, call('te', 'Bash', { command: 'ls' }, 41));
  sum = summary(session);

  assert.deepEqual(
    [sum.woken, sum.tasks.length],
    [true, 0],
    'still woken by it, but nothing runs: the page ranks it by work',
  );
});

test('ScheduleWakeup: a wake-up at its time, until it fires, is stopped or its grace runs out', () => {
  const session = live('w2');
  const when = Date.now() + 20 * 60_000;

  fold(session, user('/loop check the deploy', 0));

  fold(
    session,
    call(
      'sw',
      'ScheduleWakeup',
      { delaySeconds: 1200, prompt: 'check the deploy', reason: 'the canary needs twenty minutes', noop: false },
      1,
    ),
  );

  fold(session, result('sw', 'Scheduled.', 2, { scheduledFor: when, clampedDelaySeconds: 1200, wasClamped: false }));
  fold(session, said([{ type: 'text', text: 'back in twenty' }], 'end_turn', 3));

  assert.deepEqual(summary(session).wake, {
    at: new Date(when).toISOString(),
    kind: 'loop',
    recurring: false,
    what: 'the canary needs twenty minutes',
    from: at(2), // when it was set
  });

  // set again: one wake-up a chat, the newer
  fold(session, call('sx', 'ScheduleWakeup', { delaySeconds: 600, prompt: 'p', reason: 'sooner' }, 4));

  fold(
    session,
    result('sx', 'Scheduled.', 5, { scheduledFor: when - 600_000, clampedDelaySeconds: 600, wasClamped: false }),
  );

  assert.equal(summary(session).wake.what, 'sooner');
  // stopped
  fold(session, call('sy', 'ScheduleWakeup', { stop: true }, 6));

  fold(
    session,
    result('sy', 'Stopped.', 7, {
      scheduledFor: 0,
      clampedDelaySeconds: 0,
      wasClamped: false,
      stopped: true,
      cancelledWakeups: 1,
    }),
  );

  assert.equal(summary(session).wake, null, 'stopped');
  // a result with no toolUseResult: the call's own delay, from its time
  fold(session, call('sz', 'ScheduleWakeup', { delaySeconds: 1800, prompt: 'p', reason: 'later' }, 8));
  fold(session, result('sz', 'Scheduled.', 9));
  assert.equal(Date.parse(summary(session).wake.at), Date.parse(at(8)) + 1800_000);
  // its claude gone: no wake
  session.alive = false;
  assert.equal(summary(session).wake, null);
  session.alive = true;

  // fired: the scheduled turn's meta line spends it
  const s2 = live('w2b');
  const soon = Date.now() - 30_000;

  fold(s2, call('sw', 'ScheduleWakeup', { delaySeconds: 60, prompt: 'p', reason: 'r' }, 0));
  fold(s2, result('sw', 'Scheduled.', 1, { scheduledFor: soon }));
  assert.ok(summary(s2).wake, 'due, within its grace');

  assert.equal(
    fold(s2, {
      type: 'user',
      isMeta: true,
      promptSource: 'system',
      turnOrigin: 'scheduled',
      message: { role: 'user', content: 'p' },
      timestamp: new Date(soon + 500).toISOString(),
    }),
    true,
    'the fire is news',
  );

  assert.equal(summary(s2).wake, null, 'spent');
  // past its grace, the poll lets it go
  const s3 = live('w2c');

  fold(s3, call('sw', 'ScheduleWakeup', { delaySeconds: 60, prompt: 'p', reason: 'r' }, 0));
  fold(s3, result('sw', 'Scheduled.', 1, { scheduledFor: Date.now() - 60_000 }));
  assert.equal(pruneWakes(s3, Date.now() + 10 * 60_000), true);
  assert.equal(s3.wakes.size, 0);

  // a chat whose registry entry is not read yet keeps its wake-up, not shown; one whose claude is seen and gone, not
  const s4 = live('w2d');

  fold(s4, call('sw', 'ScheduleWakeup', { delaySeconds: 1200, prompt: 'p', reason: 'r' }, 0));
  fold(s4, result('sw', 'Scheduled.', 1, { scheduledFor: Date.now() + 20 * 60_000 }));
  s4.alive = false;
  const seen = s4.live;

  s4.live = undefined;
  assert.equal(pruneWakes(s4), false, 'no claude seen yet: no verdict');
  assert.equal(summary(s4).wake, null, 'and none shown meanwhile');
  s4.alive = true;
  s4.live = seen;
  assert.ok(summary(s4).wake, 'its claude read: there');
  s4.alive = false;
  assert.equal(pruneWakes(s4), true, 'seen and gone: the wake-up with it');
  assert.equal(s4.wakes.size, 0);
});

test("CronCreate: a job's next run, moved on as it fires, gone with CronDelete", () => {
  const session = live('w3');
  const next = Date.now() + 4 * 60_000;

  fold(session, call('cc', 'CronCreate', { cron: '*/5 * * * *', prompt: '/babysit-prs', recurring: true }, 0));

  fold(
    session,
    result(
      'cc',
      'Scheduled recurring job 7f3a2b (every 5 minutes). Session-only (not written to disk, dies when Claude exits) Next run: soon.',
      1,
      { id: '7f3a2b', humanSchedule: 'every 5 minutes', recurring: true, nextFireAt: next },
    ),
  );

  assert.deepEqual(summary(session).wake, {
    at: new Date(next).toISOString(),
    kind: 'cron',
    recurring: true,
    what: '/babysit-prs',
    from: at(1),
    ends: new Date(Date.parse(at(1)) + 30 * 86_400_000).toISOString(), // Claude Code's own, where the result says none
    cron: '*/5 * * * *',
  });

  fold(session, {
    type: 'user',
    turnOrigin: 'scheduled',
    promptSource: 'system',
    message: { role: 'user', content: [{ type: 'text', text: '/babysit-prs' }] },
    timestamp: new Date(next).toISOString(),
  });

  assert.equal(Date.parse(summary(session).wake.at), cronNext('*/5 * * * *', next), 'fired: the next match');
  fold(session, call('cd', 'CronDelete', { id: '7f3a2b' }, 2));
  fold(session, result('cd', 'Cancelled job 7f3a2b.', 3));
  assert.equal(summary(session).wake, null);
  // the id from the words, the time from the expression, when the result has neither as fields
  fold(session, call('ce', 'CronCreate', { cron: '30 14 * * *', prompt: 'look at the canary', recurring: false }, 4));
  fold(session, result('ce', 'Scheduled one-shot task 9c1d (at 14:30). It will fire once then auto-delete.', 5));
  assert.equal(Date.parse(summary(session).wake.at), cronNext('30 14 * * *', Date.parse(at(5))));
  assert.equal(summary(session).wake.recurring, false);
});

test('a recurring cron lasts as long as Claude Code keeps it', () => {
  const day = 86_400_000;
  const session = live('w3b');
  const set = Date.parse(at(1));

  const make = (id, input, out, words = 'Scheduled.') => {
    fold(session, call(id, 'CronCreate', { prompt: id, ...input }, 0));
    fold(session, result(id, words, 1, { id, ...out }));
  };

  make('month', { cron: '0 9 * * *', recurring: true }, { maxAgeMs: 30 * day });
  make('week', { cron: '0 9 * * *', recurring: true }, {}, 'Scheduled recurring job. Auto-expires after 7 days.');

  // it ran on: past seven days the older one is over, the other goes on to its thirtieth
  pruneWakes(session, set + 6 * day);
  assert.deepEqual([...session.wakes.keys()], ['cron:month', 'cron:week']);
  pruneWakes(session, set + 9 * day);
  assert.deepEqual([...session.wakes.keys()], ['cron:month']);
  pruneWakes(session, set + 32 * day);
  assert.equal(session.wakes.size, 0);
});

test('a resume brings back what the chat had set, less a one-shot whose time went by meanwhile', () => {
  const day = 86_400_000;
  const now = Date.now();
  const s2 = live('w3c');

  const once = (id, when) => {
    fold(s2, call(id, 'CronCreate', { cron: '0 9 4 1 *', prompt: id, recurring: false }, 0));
    fold(s2, result(id, 'Scheduled.', 1, { id, nextFireAt: when }));
  };

  once('ahead', now + 8 * day);
  once('gone by', now + day);
  s2.live = { pid: 2, startedAt: now + 2 * day };
  assert.equal(nextWake(s2, now + 3 * day)?.what, 'ahead');
  pruneWakes(s2, now + 3 * day);
  assert.deepEqual([...s2.wakes.keys()], ['cron:ahead']);

  // a /loop's own pace is that claude's alone
  fold(s2, call('sw', 'ScheduleWakeup', { delaySeconds: 1200, prompt: 'p', reason: 'r' }, 2));
  fold(s2, result('sw', 'Scheduled.', 3, { scheduledFor: now + 4 * day }));
  assert.equal(nextWake(s2, now + 3 * day).what, 'ahead');
  pruneWakes(s2, now + 3 * day);
  assert.deepEqual([...s2.wakes.keys()], ['cron:ahead']);
});

test('cronNext reads the five fields in local time', () => {
  const base = new Date(2026, 9, 31, 10, 7, 30).getTime(); // Saturday 31-10-2026 10:07:30

  const dayTime = ms => {
    const date = new Date(ms);

    return `${date.getDate()}/${date.getMonth() + 1} ${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
  };

  assert.equal(dayTime(cronNext('*/5 * * * *', base)), '31/10 10:10');
  assert.equal(dayTime(cronNext('30 14 * * *', base)), '31/10 14:30');
  assert.equal(dayTime(cronNext('0 9 * * 1-5', base)), '2/11 9:00', 'the weekdays: Monday next');
  assert.equal(dayTime(cronNext('15 8 1 * *', base)), '1/11 8:15');
  assert.equal(dayTime(cronNext('0 0 * * 7', base)), '1/11 0:00', '7 is Sunday');
  assert.equal(dayTime(cronNext('0 12 15 * 1', base)), '2/11 12:00', 'a day of the month or of the week, either');
  assert.ok(Number.isNaN(cronNext('every five minutes', base)));
  assert.ok(Number.isNaN(cronNext('61 * * * *', base)));
});

test('a turn that stopped short says why; your next word clears it', () => {
  const session = live('w4');

  fold(session, user('migrate the ledger', 0));

  fold(
    session,
    said(
      [{ type: 'text', text: 'API Error: Connection lost mid-response. The response may be incomplete.' }],
      'stop_sequence',
      1,
      {
        isApiErrorMessage: true,
        error: 'server_error',
        message: {
          role: 'assistant',
          model: '<synthetic>',
          id: 'mx',
          content: [{ type: 'text', text: 'API Error: Connection lost mid-response. The response may be incomplete.' }],
          stop_reason: 'stop_sequence',
        },
      },
    ),
  );

  const sum = summary(session);

  assert.equal(sum.status, 'idle');

  assert.deepEqual(
    { ...sum.stopped, at: null },
    { why: 'api', text: 'Connection lost mid-response.', kind: 'server_error', cut: 'lost', at: null }, // …by the Mac: it goes on (pickup.mjs)
  );

  assert.equal(session.model, null, 'a synthetic line is no model');
  fold(session, user('go on', 2));
  assert.equal(summary(session).stopped, null, 'your word: working, and the stop behind it');

  fold(
    session,
    said(
      [
        {
          type: 'text',
          text: 'API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
        },
      ],
      'stop_sequence',
      3,
      { isApiErrorMessage: true },
    ),
  );

  assert.equal(summary(session).stopped.text, '529 · Overloaded');
  fold(session, user('again', 4));
  fold(session, said([{ type: 'text', text: 'half a rep' }], 'max_tokens', 5));
  assert.equal(summary(session).stopped.why, 'max_tokens');
  fold(session, user('and?', 6));
  fold(session, said([{ type: 'text', text: "I can't help with that." }], 'refusal', 7));
  assert.equal(summary(session).stopped.why, 'refusal');
  fold(session, user('fine', 8));
  fold(session, said([{ type: 'text', text: 'Done.' }], 'end_turn', 9));
  assert.equal(summary(session).stopped, null, 'an answer');
  fold(session, user('more', 10));
  fold(session, said([{ type: 'text', text: 'API Error: x' }], 'stop_sequence', 11, { isApiErrorMessage: true }));
  fold(session, user('[Request interrupted by user]', 12));
  assert.equal(summary(session).stopped, null, 'an interrupt is yours, not an error');
  // a max_tokens that cut a tool call is no stop: Claude Code goes on with it
  fold(session, user('more', 13));
  fold(session, said([{ type: 'tool_use', id: 'tz', name: 'Bash', input: {} }], 'max_tokens', 14));
  assert.equal(summary(session).stopped, null);
});

test('a plan limit stops the turn with its window and when it resets (2026-11-29)', () => {
  const session = live('w5');
  const words = "You've hit your 5-hour limit · resets 11pm (Europe/Lisbon)";

  fold(session, user('carry on', 0));

  // the line as Claude Code 2.1.332 wrote it on 2026-11-28, its codes and quota as they were
  fold(
    session,
    said([{ type: 'text', text: words }], 'stop_sequence', 1, {
      isApiErrorMessage: true,
      error: 'rate_limit',
      apiErrorStatus: 429,
      apiError: 'usage_limit_reached',
      apiErrorParams: { rate_limit_info: { status: 'rejected', resetsAt: 1795906800, rateLimitType: 'five_hour' } },
      quotaLimits: { status: 'rejected', resetsAt: 1795906800, rateLimitType: 'five_hour' },
      message: {
        role: 'assistant',
        model: '<synthetic>',
        id: 'mq',
        content: [{ type: 'text', text: words }],
        stop_reason: 'stop_sequence',
      },
    }),
  );

  assert.deepEqual(
    { ...summary(session).stopped, at: null },
    {
      why: 'limit',
      limit: 'five_hour',
      resetsAt: '2026-11-28T23:00:00.000Z',
      text: words,
      kind: 'rate_limit',
      at: null,
    },
  );

  fold(session, user('again', 2));
  assert.equal(summary(session).stopped, null, 'your word clears it, as any stop');

  // a rate limit with no quota on its line is an API error as before
  fold(
    session,
    said([{ type: 'text', text: 'API Error: 429 rate limited' }], 'stop_sequence', 3, {
      isApiErrorMessage: true,
      error: 'rate_limit',
    }),
  );

  assert.equal(summary(session).stopped.why, 'api');
});

// Past a plan limit mid-turn Claude Code 2.1.332 grants the model a grace, in a meta line; the lines below are the
// shapes of 2026-12-01's transcript, where the model finished in time (a plain end_turn) and Claude Code wrote its notice
const GRACE = '[Usage limit reached; a short grace allowance remains, then this turn is cut off without warning. …]';

const grace = (seconds, kind = 'wrap_up') =>
  user(GRACE, seconds, { isMeta: true, turnCompanion: true, usageLimitNote: kind });

const notice = (content, seconds) => ({
  type: 'system',
  subtype: 'informational',
  content,
  level: 'notice',
  isMeta: false,
  timestamp: at(seconds),
});

const clockOf = date =>
  `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}${date.getHours() < 12 ? 'am' : 'pm'}`;

test('a turn Claude Code let wrap up on a plan limit stopped on it, back when its notice says (2026-12-01)', async () => {
  assert.equal(await openDb(':memory:'), true);
  initUsageStore();
  setTracking({ usage: true }); // the windows as polled are kept only when asked for (2026-12-01)
  const session = live('wrap');
  const back = new Date(Date.parse(at(40)) + 26 * 60_000);

  back.setSeconds(0, 0);
  const words = `Usage limit reached · set to continue automatically at ${clockOf(back)}`;

  // the session window as the server polled it, resetting then — and the week, which does not
  noteSamples(
    [
      { key: 'five_hour', resetsAt: back.toISOString(), percent: 100 },
      { key: 'seven_day', resetsAt: new Date(back.getTime() + 3 * 86_400_000).toISOString(), percent: 81 },
    ],
    Date.now(),
  );

  fold(session, user('land it', 0));
  fold(session, call('tw', 'Bash', { command: 'npm test' }, 10));
  fold(session, result('tw', 'ok', 20));
  fold(session, grace(21));
  assert.equal(summary(session).stopped, null, 'mid-turn, working');
  // its last message as Claude Code writes it: a line per block, each with the message's stop_reason
  const last = { role: 'assistant', model: 'claude-opus-5', id: 'mwrap', stop_reason: 'end_turn' };

  for (const [content, seconds] of [
    [[{ type: 'thinking', thinking: '' }], 39.99],
    [[{ type: 'text', text: 'Landed. Your usage limit was reached, so I stop here.' }], 40],
  ]) {
    fold(session, { type: 'assistant', message: { ...last, content }, timestamp: at(seconds), cwd: '/tmp/repo' });
  }

  assert.deepEqual(
    { ...summary(session).stopped, at: null },
    { why: 'limit', limit: null, resetsAt: null, text: null, kind: 'wrap_up', at: null },
    'the turn ended on the limit, though on an answer',
  );

  fold(session, notice(words, 40.01));

  assert.deepEqual(
    { ...summary(session).stopped, at: null },
    { why: 'limit', limit: 'five_hour', resetsAt: back.toISOString(), text: words, kind: 'wrap_up', at: null },
    'its notice: when, and the window polled resetting then',
  );

  fold(session, notice('Automatic continue cancelled · /rate-limit-options to wait again', 60));
  assert.equal(summary(session).stopped.text, words, 'any other notice changes nothing');
  fold(session, user('go on', 70));
  assert.equal(summary(session).stopped, null, 'your word clears it, as any stop');

  // the limit reset within the grace: the turn's end is an answer
  fold(session, call('tx', 'Bash', { command: 'ls' }, 71));
  fold(session, grace(72));
  fold(session, grace(73, 'release'));
  fold(session, said([{ type: 'text', text: 'Done.' }], 'end_turn', 74));
  assert.equal(summary(session).stopped, null, 'released');

  // Escape after the grace: the turn is yours, and the next one owes it nothing
  fold(session, user('more', 80));
  fold(session, grace(81));
  fold(session, user('[Request interrupted by user]', 82));
  fold(session, user('again', 83));
  fold(session, said([{ type: 'text', text: 'Sure.' }], 'end_turn', 84));
  assert.equal(summary(session).stopped, null, 'interrupted');

  // a prompt typed mid-turn is part of the turn, and keeps its grace
  fold(session, user('one more', 90));
  fold(session, call('ty', 'Bash', { command: 'ls' }, 91));
  fold(session, grace(92));
  fold(session, user('and the docs', 93));
  fold(session, said([{ type: 'text', text: 'Both done; the limit stops me here.' }], 'end_turn', 94));
  assert.equal(summary(session).stopped?.kind, 'wrap_up', 'a word typed mid-turn');

  // read again past its reset, as a restart does: the window is over, and kept
  const again = live('wrap-again');
  const ended = new Date(Date.parse(at(-3600)));

  ended.setSeconds(0, 0);
  noteSamples([{ key: 'seven_day_opus', resetsAt: ended.toISOString(), percent: 100 }], Date.parse(at(-3800)));
  fold(again, user('go', -3720));
  fold(again, grace(-3710));
  fold(again, said([{ type: 'text', text: 'Stopping here.' }], 'end_turn', -3700));
  fold(again, notice(`Usage limit reached · set to continue automatically at ${clockOf(ended)}`, -3699.99));
  assert.equal(summary(again).stopped.limit, 'seven_day_opus', 'an ended window says which as well');
});

test("a wrapped-up limit whose reset no polled window shares is a plan limit at the notice's time; the grace run out is Claude Code's own line (2026-12-01)", () => {
  const session = live('wrap2');
  const back = new Date(Date.parse(at(10)) + 3 * 3_600_000 + 7 * 60_000);

  back.setSeconds(0, 0);
  fold(session, user('go', 0));
  fold(session, grace(5));
  fold(session, said([{ type: 'text', text: 'Stopping here.' }], 'end_turn', 10));
  fold(session, notice(`Usage limit reached · set to continue automatically at ${clockOf(back)}`, 10.01));

  assert.deepEqual(
    [summary(session).stopped.limit, summary(session).stopped.resetsAt],
    [null, back.toISOString()],
    'no window: which is not said, when is',
  );

  // the grace ran out mid-turn (2026-11-28's shape): the synthetic line says which and when, and its notice is no news
  const quota = { status: 'rejected', resetsAt: 1795906800, rateLimitType: 'five_hour' };

  fold(session, user('go on', 20));
  fold(session, grace(21));

  fold(
    session,
    said([{ type: 'text', text: "You've hit your 5-hour limit · resets 11pm" }], 'stop_sequence', 30, {
      isApiErrorMessage: true,
      error: 'rate_limit',
      quotaLimits: quota,
    }),
  );

  fold(session, notice('Usage limit reached · set to continue automatically at 3am', 30.01));

  assert.deepEqual(
    [summary(session).stopped.kind, summary(session).stopped.resetsAt],
    ['rate_limit', '2026-11-28T23:00:00.000Z'],
  );
});

test("a notice's clock time is the next time the clock reads so (2026-12-01)", () => {
  const from = new Date(2026, 11, 1, 1, 14, 57); // 01:14:57 local, as tonight's
  const local = (day, hour, minute) => new Date(2026, 11, day, hour, minute).getTime();

  assert.equal(noticeReset('set to continue automatically at 1:40am', from.toISOString()), local(1, 1, 40));
  assert.equal(noticeReset('… at 11pm', from.toISOString()), local(1, 23, 0));
  assert.equal(noticeReset('… at 12:30am', from.toISOString()), local(2, 0, 30), 'past today: tomorrow');
  assert.equal(noticeReset('… at 13:05', from.toISOString()), local(1, 13, 5), 'a 24-hour clock');
  assert.equal(noticeReset('… at 1:14am', from.toISOString()), local(1, 1, 14), 'within the minute: now');
  assert.equal(noticeReset('Usage limit reached', from.toISOString()), null, 'no clock time');
  assert.equal(noticeReset('… at Dec 3, 1:40am', from.toISOString()), null, 'a date: not guessed at');
  assert.equal(noticeReset('… at 3', from.toISOString()), null, 'an hour alone is no time');
  assert.equal(noticeReset('… at 13pm', from.toISOString()), null);
});

test("a plan limit's grace is its own turn's: a task's turn after it ended is no limit (2026-12-01, the review)", () => {
  const session = live('wrap-then-task');

  fold(session, user('land it', 0));
  fold(session, grace(1));
  fold(session, said([{ type: 'text', text: 'stopping here' }], 'end_turn', 2));
  assert.equal(summary(session).stopped?.kind, 'wrap_up', 'the turn the grace was for');

  // auto-continue cancelled, no release; hours on, a background task's notice starts a turn of its own
  fold(session, note('t9', 20_000, 'completed'));
  fold(session, said([{ type: 'text', text: 'The build passed.' }], 'end_turn', 20_010));
  assert.equal(summary(session).stopped, null, 'that turn ended on its answer');

  // …and a meta line's turn likewise
  const again = live('wrap-then-meta');

  fold(again, user('land it', 0));
  fold(again, grace(1));
  fold(again, said([{ type: 'text', text: 'stopping here' }], 'end_turn', 2));
  fold(again, user('wake up', 20_000, { isMeta: true, turnOrigin: 'scheduled' }));
  fold(again, said([{ type: 'text', text: 'Awake.' }], 'end_turn', 20_010));
  assert.equal(summary(again).stopped, null);
});
