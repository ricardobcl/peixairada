// What the plan's usage endpoint answers, down to the windows the chat list's foot draws (usageWindows). The rolling
// windows of a Pro/Max plan, and since 2026-10-08 a cap counted in money: an enterprise seat's monthly spend cap, which
// came with no rolling window at all — the foot said "nothing reported" — and extra usage switched on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';

const tmp = tmpDir('peix-test-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';
const { usageWindows } = await import('../server.mjs');

const at = '2026-10-12T04:59:59.688Z';

test("a Max plan: the rolling windows and a model's own week", () => {
  const { windows, other } = usageWindows({
    seven_day: { utilization: 22, resets_at: at },
    seven_day_opus: null,
    extra_usage: { is_enabled: false, monthly_limit: null, used_credits: null, utilization: null },
    limits: [{ kind: 'weekly_scoped', percent: 8, resets_at: at, scope: { model: { display_name: 'Fable' } } }],
    nimbus_quill: { utilization: 0, resets_at: null },
  });

  assert.deepEqual(
    windows.map(usageWindow => [usageWindow.key, usageWindow.percent]),
    [
      ['seven_day', 22],
      ['limits:weekly_scoped:Fable', 8],
    ],
  );

  assert.ok(
    windows.every(usageWindow => !('limit' in usageWindow)),
    'no money on a plan of windows',
  );

  assert.deepEqual(other, ['nimbus_quill']);
});

test('the five-hour window is the session again, first; never a codename bucket (2026-11-29)', () => {
  const { windows, other } = usageWindows({
    five_hour: { utilization: 42, resets_at: at, locked_reason: null },
    seven_day: { utilization: 22, resets_at: at },
  });

  assert.deepEqual(
    windows.map(usageWindow => [usageWindow.key, usageWindow.label, usageWindow.percent]),
    [
      ['five_hour', 'session', 42],
      ['seven_day', 'week · all models', 22],
    ],
  );

  assert.deepEqual(other, []);

  // no field, a row: the row is the window
  assert.deepEqual(
    usageWindows({ limits: [{ kind: 'session', group: 'session', percent: 7, resets_at: at }] }).windows.map(
      usageWindow => [usageWindow.key, usageWindow.percent],
    ),
    [['five_hour', 7]],
  );

  assert.equal(
    usageWindows({ five_hour: { utilization: 100, resets_at: at, locked_reason: 'session_limit' } }).windows[0].locked,
    'session_limit',
  );
});

// The answer of 2026-11-29 on this account, its numbers as they were
const TODAY = {
  five_hour: { utilization: 32, resets_at: '2026-11-29T21:30:00.178548+00:00', locked_reason: null },
  seven_day: { utilization: 78, resets_at: '2026-11-30T13:00:00.178570+00:00', locked_reason: null },
  seven_day_opus: null,
  cinder_cove: null,
  pace: null,
  indicator: null,
  extra_usage: { is_enabled: false, monthly_limit: null, used_credits: null, utilization: null, currency: null },
  limits: [
    {
      kind: 'session',
      group: 'session',
      percent: 32,
      severity: 'normal',
      resets_at: '2026-11-29T21:30:00.178548+00:00',
      scope: null,
      is_active: false,
    },
    {
      kind: 'weekly_all',
      group: 'weekly',
      percent: 78,
      severity: 'warning',
      resets_at: '2026-11-30T13:00:00.178570+00:00',
      scope: null,
      is_active: true,
    },
  ],
  spend: {
    used: { amount_minor: 0, currency: 'USD', exponent: 2 },
    limit: null,
    percent: 0,
    enabled: false,
    balance: null,
    can_purchase_credits: false,
  },
  seven_day_breakdown: {
    as_of: '2026-11-29T20:19:01.190255+00:00',
    window_started_at: '2026-11-23T13:00:00.178570+00:00',
    rows: [
      { key: 'claude_code', display_name: 'Claude Code', percent: 76, percent_of_limit: 59 },
      { key: 'chat', display_name: 'Chats', percent: 0, percent_of_limit: 0 },
      { key: 'cowork', display_name: 'Cowork', percent: 24, percent_of_limit: 19 },
      { key: 'other', display_name: 'Other', percent: 0, percent_of_limit: 0 },
    ],
  },
};

test("today's answer: each window's severity and whether it is in force, the week by product, the credits", () => {
  const { windows, other, products, credits } = usageWindows(TODAY);

  assert.deepEqual(windows, [
    {
      key: 'five_hour',
      label: 'session',
      percent: 32,
      resetsAt: TODAY.five_hour.resets_at,
      severity: 'normal',
      active: false,
    },
    {
      key: 'seven_day',
      label: 'week · all models',
      percent: 78,
      resetsAt: TODAY.seven_day.resets_at,
      severity: 'warning',
      active: true,
      startsAt: '2026-11-23T13:00:00.178570+00:00',
    },
  ]);

  assert.deepEqual(other, []);

  assert.deepEqual(products, {
    startedAt: '2026-11-23T13:00:00.178570+00:00',
    rows: [
      { key: 'claude_code', name: 'Claude Code', points: 59, share: 76 },
      { key: 'chat', name: 'Chats', points: 0, share: 0 },
      { key: 'cowork', name: 'Cowork', points: 19, share: 24 },
      { key: 'other', name: 'Other', points: 0, share: 0 },
    ],
  });

  assert.deepEqual(credits, { enabled: false, used: 0, limit: null, balance: null, currency: 'USD' });

  assert.deepEqual(
    usageWindows({ seven_day: { utilization: 1, resets_at: at } }).products,
    null,
    'none sent, none said',
  );
});

test('a monthly spend cap: one window, its dollars from extra_usage, in whole units', () => {
  const { windows } = usageWindows({
    seven_day: null,
    extra_usage: { is_enabled: true, monthly_limit: 50000, used_credits: 27140, utilization: 54, currency: 'usd' },
    limits: [
      {
        kind: 'spend',
        group: 'monthly',
        percent: 54,
        resets_at: '2026-11-01T00:00:00.000Z',
        severity: 'normal',
        is_active: true,
      },
    ],
  });

  assert.deepEqual(windows, [
    {
      key: 'spend:monthly',
      label: 'spend · this month',
      percent: 54,
      resetsAt: '2026-11-01T00:00:00.000Z',
      period: 'monthly',
      used: 271.4,
      limit: 500,
      currency: 'USD',
      severity: 'normal',
      active: true,
    },
  ]);
});

test('several caps: the dollars go with the active one only', () => {
  const { windows } = usageWindows({
    extra_usage: { is_enabled: true, monthly_limit: 2000, used_credits: 1900, utilization: 95, currency: 'USD' },
    limits: [
      { kind: 'spend', group: 'daily', percent: 95, resets_at: at, is_active: true },
      { kind: 'spend', group: 'monthly', percent: 30, resets_at: '2026-11-01T00:00:00.000Z', is_active: false },
    ],
  });

  assert.deepEqual(
    windows.map(usageWindow => [usageWindow.key, usageWindow.label, usageWindow.limit ?? null]),
    [
      ['spend:daily', 'spend · today', 20],
      ['spend:monthly', 'spend · this month', null],
    ],
  );
});

test('extra usage on a plan of windows, with no spend row: a window of its own', () => {
  const { windows } = usageWindows({
    seven_day: { utilization: 100, resets_at: at },
    extra_usage: { is_enabled: true, monthly_limit: 10000, used_credits: 2500, utilization: null, currency: 'EUR' },
  });

  assert.deepEqual(
    windows.map(usageWindow => usageWindow.key),
    ['seven_day', 'extra_usage'],
  );

  assert.deepEqual(windows[1], {
    key: 'extra_usage',
    label: 'usage credits · this month',
    percent: 25,
    resetsAt: null,
    period: 'monthly',
    used: 25,
    limit: 100,
    currency: 'EUR',
  });
});

test("extra usage's reset (2026-12-01): an active spend row's, else the plan's UTC month (2026-12-06), else none", () => {
  const extra = {
    extra_usage: { is_enabled: true, monthly_limit: 50000, used_credits: 285, utilization: 1, currency: 'USD' },
  };

  const polled = Date.UTC(2026, 11, 1, 19, 11);
  const [month] = usageWindows(extra, { plan: 'enterprise', at: polled }).windows;

  assert.deepEqual(
    [month.label, month.startsAt, month.resetsAt, month.period, month.used, month.limit],
    ['usage credits · this month', '2026-12-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 'monthly', 2.85, 500],
    'the documented month: 00:00 UTC on the first, to the next first',
  );

  assert.equal(
    usageWindows(extra, { plan: 'enterprise', at: Date.UTC(2026, 11, 31, 23, 59, 59) }).windows[0].resetsAt,
    '2027-01-01T00:00:00.000Z',
    "December's last second, still December's",
  );

  for (const plan of ['pro', 'max', 'team']) {
    assert.deepEqual(
      usageWindows(extra, { plan, at: polled }).windows,
      [month],
      `${plan}: the first, as Claude Code says`,
    );
  }

  const [unnamed] = usageWindows(extra, { at: polled }).windows;

  assert.deepEqual([unnamed.resetsAt, 'startsAt' in unnamed], [null, false], 'a login that names no plan: none');

  const row = { kind: 'spend', group: 'monthly', resets_at: '2027-01-01T00:00:00Z', is_active: true };
  const [paired] = usageWindows({ ...extra, limits: [row] }, { plan: 'pro', at: polled }).windows;

  assert.deepEqual(
    [paired.key, paired.resetsAt, paired.period, 'startsAt' in paired],
    ['extra_usage', '2027-01-01T00:00:00Z', 'monthly', false],
    "an active spend row with no percent: its reset, as Claude Code pairs them; the start the page's, a month before",
  );
});

test('extra usage switched off, or with no limit, is no window', () => {
  assert.deepEqual(
    usageWindows({ extra_usage: { is_enabled: false, monthly_limit: 5000, used_credits: 0, utilization: 0 } }).windows,
    [],
  );

  assert.deepEqual(
    usageWindows({ extra_usage: { is_enabled: true, monthly_limit: null, used_credits: 300, utilization: null } })
      .windows,
    [],
  );
});

test('credits off with something spent (2026-12-07): the month keeps its window, off, till it is over', () => {
  const polled = Date.UTC(2026, 11, 7, 2, 10);
  const minor = amount => ({ amount_minor: amount, currency: 'USD', exponent: 2 });
  const none = { is_enabled: false, monthly_limit: null, used_credits: null, utilization: null, currency: null };
  const spend = { enabled: false, used: minor(501), limit: minor(500), balance: null };
  const seen = (usage, at = polled) => usageWindows(usage, { plan: 'pro', at }).windows;

  const gone = {
    key: 'extra_usage',
    label: 'usage credits · this month',
    percent: 100,
    resetsAt: '2027-01-01T00:00:00.000Z',
    period: 'monthly',
    startsAt: '2026-12-01T00:00:00.000Z',
    used: 5.01,
    limit: 5,
    currency: 'USD',
    off: true,
  };

  const ranOut = { is_enabled: false, monthly_limit: 500, used_credits: 501, utilization: 100, currency: 'USD' };

  assert.deepEqual(seen({ extra_usage: ranOut, spend }), [gone], "extra usage's own numbers");
  assert.deepEqual(seen({ extra_usage: none, spend }), [gone], "none there: the spend object's");
  assert.deepEqual(seen({ extra_usage: { ...ranOut, used_credits: null, utilization: 0 }, spend }), [gone]);
  assert.deepEqual(seen({ spend }), [gone], 'no extra_usage at all');

  const bought = { ...spend, used: minor(500), limit: minor(4000) };

  assert.deepEqual(
    seen({ extra_usage: none, spend: bought }).map(win => [win.percent, win.used, win.limit, win.off]),
    [[13, 5, 40, true]],
    'what was bought gone before the cap: the share of the cap, as while they were on',
  );

  assert.deepEqual(
    seen({ extra_usage: none, spend: { ...spend, used: minor(0) } }, Date.UTC(2027, 0, 1, 0, 1)),
    [],
    'the next month, nothing spent in it',
  );

  assert.deepEqual(seen({ extra_usage: none, spend: { ...spend, limit: null } }), [], 'no cap to be a share of');

  const row = { kind: 'spend', group: 'monthly', percent: 100, resets_at: at, is_active: true };

  assert.deepEqual(
    seen({ extra_usage: none, spend, limits: [row] }).map(win => win.key),
    ['spend:monthly'],
    'the cap has its own row: not twice',
  );

  const on = { ...ranOut, is_enabled: true };

  assert.equal('off' in seen({ extra_usage: on, spend: { ...spend, enabled: true } })[0], false, 'on: as it was');
});

test("an idle session's field gives no reset, its limits row one: the row's (2026-12-02, the review)", () => {
  const at = new Date(Date.now() + 3600e3).toISOString();

  const { windows } = usageWindows({
    five_hour: { utilization: 0, resets_at: null },
    limits: [{ kind: 'session', percent: 0, resets_at: at }],
  });

  assert.deepEqual(
    windows.map(win => [win.key, win.resetsAt]),
    [['five_hour', at]],
  );
});

test('a grant counted in dollars keeps its label and amounts', () => {
  const { windows } = usageWindows({
    wattle_ember: {
      utilization: 40,
      resets_at: null,
      label: 'Team credit',
      limit_dollars: 50,
      used_dollars: 20,
      remaining_dollars: 30,
    },
  });

  assert.deepEqual(windows, [
    { key: 'wattle_ember', label: 'Team credit', percent: 40, resetsAt: null, used: 20, limit: 50, currency: 'USD' },
  ]);
});

test('the windows over time: a point where the number moved, a run as its ends, a gap left open, every window kept (2026-12-01)', async () => {
  const {
    closeDb,
    initUsageStore,
    noteSamples,
    openDb,
    setTracking,
    usageHistory,
    usageSamples,
    sampleGapMs,
    setUsagePoll,
    windowResetting,
  } = await import('../server.mjs');

  // the gap rule is three polls of the interval you chose (2026-12-01): 2 minutes unless another
  setUsagePoll(10);
  assert.equal(sampleGapMs(), 30 * 60_000);
  setUsagePoll(7);
  assert.equal(sampleGapMs(), 6 * 60_000, 'a choice not on the list is the 2 minutes');
  const SAMPLE_GAP_MS = sampleGapMs();

  closeDb();
  assert.equal(await openDb(':memory:'), true);
  assert.equal(initUsageStore(), 1);

  // off by default (2026-12-01): nothing kept
  const early = new Date(Date.now() + 3600_000).toISOString();

  setTracking({});
  noteSamples([{ key: 'five_hour', percent: 5, resetsAt: early }], Date.now() - 60_000);
  assert.deepEqual(usageSamples([{ key: 'five_hour', resetsAt: early }]), {}, 'not tracked, not kept');
  setTracking({ usage: true });

  const reset = new Date(Date.now() + 3 * 3600_000).toISOString();
  const t0 = Date.now() - 2 * 3600_000;
  const win = percent => [{ key: 'five_hour', label: 'session', percent, resetsAt: reset }];
  const step = 60_000;

  noteSamples(win(10), t0);
  noteSamples(win(10), t0 + step);
  noteSamples(win(10), t0 + 2 * step); // a run of 10: its first and its last poll
  noteSamples(win(10), t0 + 2 * step); // the cache's answer again: nothing
  noteSamples(win(12), t0 + 3 * step);
  noteSamples(win(12), t0 + 3 * step + SAMPLE_GAP_MS + 1); // after a gap: not joined to the one before

  // a second's jitter in resets_at is the same window
  noteSamples(
    [{ key: 'five_hour', percent: 12, resetsAt: new Date(Date.parse(reset) + 900).toISOString() }],
    t0 + 4 * step + SAMPLE_GAP_MS,
  );

  const first = [
    [t0, 10, 0],
    [t0 + 2 * step, 10, 1],
    [t0 + 3 * step, 12, 1],
    [t0 + 3 * step + SAMPLE_GAP_MS + 1, 12, 0],
    [t0 + 4 * step + SAMPLE_GAP_MS, 12, 1],
  ];

  assert.deepEqual(usageSamples(win(12)).five_hour, first);

  // the next window — resets_at hours on — starts with nothing of the last, and the last is history
  const next = new Date(Date.parse(reset) + 5 * 3600_000).toISOString();

  noteSamples([{ key: 'five_hour', label: 'session', percent: 1, resetsAt: next }], t0 + 6 * 3600_000);
  assert.deepEqual(usageSamples([{ key: 'five_hour', resetsAt: next }]).five_hour, [[t0 + 6 * 3600_000, 1, 0]]);
  assert.deepEqual(usageHistory('five_hour').windows, [], 'not over yet: no history');

  assert.deepEqual(usageHistory('five_hour', 12, Date.parse(reset) + 3600_000).windows, [
    { resetsAt: new Date(Date.parse(reset)).toISOString(), points: first },
  ]);

  // the switch off (2026-12-03): what is still there read by nothing — samples, history, which window a limit was
  assert.equal(windowResetting(Date.parse(reset))?.key, 'five_hour');
  setTracking({});
  assert.deepEqual(usageSamples(win(12)), {}, 'off: no samples');
  assert.deepEqual(usageHistory('five_hour', 12, Date.parse(reset) + 3600_000).windows, [], 'off: no history');
  assert.equal(windowResetting(Date.parse(reset)), null, 'off: no window named');
  setTracking({ usage: true });

  // an idle session after it, no reset given (2026-12-02, the review): one run of its own, not a row a poll
  const idle = [{ key: 'five_hour', label: 'session', percent: 0, resetsAt: null }];

  for (let poll = 0; poll < 4; poll++) noteSamples(idle, t0 + 7 * 3600_000 + poll * step);

  assert.deepEqual(usageSamples(idle).five_hour, [
    [t0 + 7 * 3600_000, 0, 0],
    [t0 + 7 * 3600_000 + 3 * step, 0, 1],
  ]);

  closeDb();
});

test('a limit reset ends the session it cuts short: over once the next began, hours before its own reset (2026-12-05)', async () => {
  const { closeDb, initUsageStore, noteSamples, openDb, setTracking, usageHistory } = await import('../server.mjs');

  closeDb();
  assert.equal(await openDb(':memory:'), true);
  initUsageStore();
  setTracking({ usage: true });

  const now = Date.now();
  const step = 2 * 60_000;
  const cutReset = new Date(now + 2 * 3600_000).toISOString(); // the session in force had two hours to go
  const session = (percent, resetsAt) => [{ key: 'five_hour', label: 'session', percent, resetsAt }];

  noteSamples(session(40, cutReset), now - 3 * step);
  noteSamples(session(57, cutReset), now - 2 * step);
  noteSamples(session(0, null), now - step); // the reset used: no session, so no reset given
  assert.deepEqual(usageHistory('five_hour', 12, now - step).windows, [], 'no session after it yet: not over');

  const nextReset = new Date(now + 5 * 3600_000).toISOString(); // a message: the next session
  const began = now - 30_000;

  noteSamples(session(1, nextReset), began);
  assert.deepEqual(usageHistory('five_hour', 12, began - 1).windows, [], 'the next not begun by then');

  assert.deepEqual(usageHistory('five_hour', 12, now).windows, [
    {
      resetsAt: new Date(Date.parse(cutReset)).toISOString(),
      points: [
        [now - 3 * step, 40, 0],
        [now - 2 * step, 57, 1],
      ],
      cut: true,
    },
  ]);

  // its own reset passed as well, later: still the one cut short; the window after it, over by the clock, is not
  const [after, cut] = usageHistory('five_hour', 12, Date.parse(nextReset) + 3600_000).windows;

  assert.equal(after.resetsAt, new Date(Date.parse(nextReset)).toISOString());
  assert.equal(after.cut, undefined);
  assert.equal(cut.cut, true);
  closeDb();
});

test('a cap in money keeps its dollars: a change of the dollars alone is a point; no reset given, one series (2026-12-01)', async () => {
  const { closeDb, initUsageStore, noteSamples, openDb, setTracking, usageHistory, usageSamples } =
    await import('../server.mjs');

  closeDb();
  assert.equal(await openDb(':memory:'), true);
  initUsageStore();
  setTracking({ usage: true });

  const reset = new Date(Date.now() + 10 * 86_400_000).toISOString();
  const t0 = Date.now() - 3600_000;
  const step = 60_000;

  const cap = (percent, used) => [
    { key: 'spend:monthly', percent, resetsAt: reset, used, limit: 500, currency: 'USD' },
  ];

  noteSamples(cap(54, 271.4), t0);
  noteSamples(cap(54, 271.4), t0 + step);
  noteSamples(cap(54, 271.4), t0 + 2 * step); // a run: its ends
  noteSamples(cap(54, 273.9), t0 + 3 * step); // $2.50 more, the percent the same: a point

  assert.deepEqual(usageSamples(cap(54, 273.9))['spend:monthly'], [
    [t0, 54, 0, 271.4, 500],
    [t0 + 2 * step, 54, 1, 271.4, 500],
    [t0 + 3 * step, 54, 1, 273.9, 500],
  ]);

  // extra usage with no spend row: no reset given — one running series, never a window that is over
  const extra = used => [{ key: 'extra_usage', percent: used, resetsAt: null, used, limit: 100, currency: 'EUR' }];

  noteSamples(extra(25), t0);
  noteSamples(extra(30), t0 + step);

  assert.deepEqual(usageSamples(extra(30)).extra_usage, [
    [t0, 25, 0, 25, 100],
    [t0 + step, 30, 1, 30, 100],
  ]);

  assert.deepEqual(usageHistory('extra_usage', 12, Date.now() + 365 * 86_400_000).windows, []);

  // its month known (2026-12-06): what was polled in it with no reset is the month's, the month before's is not
  const monthly = used => [
    {
      ...extra(used)[0],
      startsAt: new Date(t0 + step / 2).toISOString(),
      resetsAt: new Date(t0 + 20 * 86_400_000).toISOString(),
    },
  ];

  noteSamples(monthly(31), t0 + 2 * step);

  assert.deepEqual(usageSamples(monthly(31)).extra_usage, [
    [t0 + step, 30, 1, 30, 100],
    [t0 + 2 * step, 31, 1, 31, 100],
  ]);

  assert.deepEqual(usageSamples(extra(31)).extra_usage, [[t0, 25, 0, 25, 100]]);

  // the cap's month over: its dollars and its currency in the history
  const [over] = usageHistory('spend:monthly', 12, Date.parse(reset) + 3600_000).windows;

  assert.equal(over.currency, 'USD');
  assert.deepEqual(over.points.at(-1), [t0 + 3 * step, 54, 1, 273.9, 500]);
  closeDb();
});

test('the review (2026-12-01): a sample never costs the answer; a series with no reset its last month; the queries on their indexes', async () => {
  const { closeDb, db, initUsageStore, keepSamples, noteSamples, openDb, setTracking, usageSamples } =
    await import('../server.mjs');

  closeDb();
  assert.equal(await openDb(':memory:'), true);
  assert.equal(initUsageStore(), 1, 'one step: a brand-new feature has no migrations (2026-12-01)');
  setTracking({ usage: true });

  // a series with no reset (extra usage, no spend row), kept whole, answered for its last month only
  const extra = (used, at) =>
    noteSamples([{ key: 'extra_usage', percent: used, resetsAt: null, used, limit: 100 }], at);

  extra(10, Date.now() - 40 * 86_400_000);
  extra(20, Date.now() - 60_000);

  assert.deepEqual(
    usageSamples([{ key: 'extra_usage', resetsAt: null }]).extra_usage.map(point => point[1]),
    [20],
  );

  // the per-poll lookup and windowResetting run on an index, no sort of their own
  const plan = sql =>
    db()
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .all()
      .map(row => row.detail)
      .join(' | ');

  const lookup = plan(
    "SELECT id, resets_at, at, percent, joined, used, cap FROM usage_samples WHERE window = 'k' ORDER BY resets_at DESC, at DESC, id DESC LIMIT 2",
  );

  assert.match(lookup, /usage_samples_window/);
  assert.doesNotMatch(lookup, /TEMP B-TREE/, lookup);

  assert.match(
    plan('SELECT window, resets_at FROM usage_samples WHERE resets_at BETWEEN 1 AND 2 GROUP BY window, resets_at'),
    /usage_samples_resets/,
  );

  // a database that fails mid-answer: logged, and the answer goes out all the same
  db().exec('DROP TABLE usage_samples');
  const quiet = console.error;

  console.error = () => {};

  try {
    assert.doesNotThrow(() =>
      keepSamples({
        windows: [{ key: 'five_hour', percent: 5, resetsAt: new Date(Date.now() + 3600e3).toISOString() }],
        fetchedAt: new Date().toISOString(),
      }),
    );
  } finally {
    console.error = quiet;
  }

  closeDb();
});

test('a shorter interval chosen: its first poll joins the last on the old clock, then its own rule holds (2026-12-01, the review)', async () => {
  const {
    closeDb,
    holdGap,
    initUsageStore,
    noteSamples,
    openDb,
    sampleGapMs,
    setTracking,
    setUsagePoll,
    usagePollMs,
    usageSamples,
  } = await import('../server.mjs');

  closeDb();
  assert.equal(await openDb(':memory:'), true);
  initUsageStore();
  setTracking({ usage: true });
  setUsagePoll(10);

  const reset = new Date(Date.now() + 3 * 3600_000).toISOString();
  const win = percent => [{ key: 'five_hour', label: 'session', percent, resetsAt: reset }];
  const t0 = Date.now() - 3600_000;
  const minute = 60_000;

  noteSamples(win(10), t0); // the last poll on the ten minutes

  // as PUT /api/tracking does: two minutes (the least, 2026-12-03), the ten held till a poll on it is kept
  const before = usagePollMs();

  setUsagePoll(2);
  holdGap(before);
  assert.equal(sampleGapMs(), 30 * minute, "the old clock's rule, for the poll that follows its last");

  noteSamples(win(11), t0 + 9 * minute); // nine minutes on: no poll was missed
  assert.equal(sampleGapMs(), 6 * minute, 'a poll on the new clock kept: its own rule');
  noteSamples(win(12), t0 + 10 * minute);
  noteSamples(win(13), t0 + 18 * minute); // eight minutes on a two-minute clock: three polls missed, a gap

  assert.deepEqual(
    usageSamples(win(13)).five_hour.map(point => point[2]),
    [0, 1, 1, 0],
  );

  setUsagePoll(2);
  closeDb();
});
