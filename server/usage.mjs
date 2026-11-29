// Claude plan usage: the numbers /usage shows, from the OAuth usage endpoint with Claude Code's own token.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CLAUDE_DIR, execFileP, STATE_FILE } from './env.mjs';

// ---- Claude plan usage, for the chat list's footer: the numbers `/usage` shows in the CLI --------------
// GET https://api.anthropic.com/api/oauth/usage with Claude Code's own OAuth token (the CLI's endpoint and
// beta header, read off the 2.1.278 binary). The token is where Claude Code keeps it — the macOS Keychain
// item "Claude Code-credentials" (the first read asks you to allow `security`; *Always Allow* ends that),
// or ~/.claude/.credentials.json elsewhere. It is used for that one request and never leaves this process:
// the browser gets percentages and reset times. The second thing here that talks to the network, after gh.
// USAGE=off disables the route (no keychain prompt, no call); answers are cached for a minute.
/** The OAuth token, or why there is none: { token } | { why }. */
async function oauthToken() {
  const parse = raw => {
    try {
      const token = JSON.parse(raw)?.claudeAiOauth?.accessToken;

      return typeof token === 'string' && token ? token : null;
    } catch {
      return null;
    }
  };

  const file = join(CLAUDE_DIR, '.credentials.json');

  if (existsSync(file)) {
    try {
      const token = parse(readFileSync(file, 'utf8'));

      return token ? { token } : { why: 'no OAuth token in .credentials.json' };
    } catch (error) {
      return { why: String(error.message || error) };
    }
  }

  if (process.platform !== 'darwin') return { why: 'no ~/.claude/.credentials.json' };

  try {
    const { stdout } = await execFileP(
      '/usr/bin/security',
      ['find-generic-password', '-s', 'Claude Code-credentials', '-w'],
      { timeout: 60000 },
    );

    const token = parse(stdout.trim());

    return token ? { token } : { why: 'the keychain item holds no OAuth token — API-key logins have no plan usage' };
  } catch (err) {
    return {
      why: /could not be found/i.test(String(err.message || err))
        ? 'no Claude Code login in the keychain'
        : 'keychain access refused (allow `security` when asked)',
    };
  }
}

// What the usage endpoint answers, as far as the 2.1.278 binary shows: top-level windows — seven_day,
// seven_day_sonnet/opus ({utilization: 0–100, resets_at}) — plus codename buckets of the same
// shape (cinder_cove is the CLI's "Claude Code and Cowork credit", a one-time grant; nimbus_quill turned up
// at 0 % on 2026-09-20 and this CLI has no label for it, so it never shows there) and limits[]: the server's
// own rows, {kind: session | weekly_all | weekly_scoped, percent, resets_at, scope: {model: {display_name}}}.
// The CLI draws the known windows and adds "Current week (<model>)" from the weekly_scoped rows behind an
// allowlist; here every scoped row shows — a per-model allowance (Fable's) is exactly what you want apart.
// Codename buckets show only once they are non-zero; the zero ones come back under `other`.
// The five-hour window is the session again (2026-11-29): the endpoint stopped sending `five_hour` on 2026-11-02 and
// sends it again, claude.ai's "Current session" — named, so never a codename bucket (whose tag would read F, Fable's).
// A limits[] row is its window's fallback (session → five_hour, weekly_all → seven_day) and gives each window the
// server's own `severity` and `active` (is_active). Beside the windows (2026-11-29): `products`, seven_day_breakdown's
// rows — each product's points of the week's limit and its share of your use, and when the week began —, and
// `credits`, the `spend` object's usage credits, amounts in minor units scaled by their exponent. Nothing here is
// worked out: every number is the endpoint's.
// A plan capped in money (2026-10-08, read off the 2.1.295 binary — an enterprise seat with a monthly $ cap had no
// rolling windows at all, and the bar said nothing): `extra_usage` {is_enabled, monthly_limit, used_credits — cents of
// `currency` —, utilization 0–100} and one limits[] row per cap, {kind: 'spend', group: 'monthly' | …, percent,
// resets_at, is_active}, the dollars belonging to the row `is_active`; `wattle_ember` is a grant counted in dollars
// ({label, limit_dollars, used_dollars, utilization, resets_at}). A window with money carries `used`, `limit` (whole
// units) and `currency`.
const SPEND_PERIOD = { daily: 'today', weekly: 'this week', monthly: 'this month' }; // the CLI's own words

export function usageWindows(usage) {
  const windows = [];
  const other = [];

  const add = (key, label, percent, resetsAt, more) => {
    if (typeof percent === 'number' && !windows.some(existing => existing.key === key)) {
      windows.push({ key, label, percent: Math.round(percent), resetsAt: resetsAt || null, ...more });
    }
  };

  const named = {
    five_hour: 'session',
    seven_day: 'week · all models',
    seven_day_opus: 'week · Opus',
    seven_day_sonnet: 'week · Sonnet',
  };

  const buckets = { cinder_cove: 'Claude Code & Cowork credit' };
  const ex = usage.extra_usage && typeof usage.extra_usage === 'object' ? usage.extra_usage : null;
  const cents = amount => (typeof amount === 'number' && Number.isFinite(amount) ? amount / 100 : null);

  const money =
    ex && typeof ex.monthly_limit === 'number'
      ? {
          used: cents(ex.used_credits) ?? 0,
          limit: cents(ex.monthly_limit),
          currency: String(ex.currency || 'USD').toUpperCase(),
        }
      : null;

  let spent = false; // the dollars are on a spend row already

  for (const [key, label] of Object.entries(named)) {
    const bucket = usage[key];

    if (bucket && typeof bucket === 'object') {
      add(
        key,
        label,
        bucket.utilization,
        bucket.resets_at,
        bucket.locked_reason ? { locked: String(bucket.locked_reason) } : {},
      );
    }
  }

  const limits = Array.isArray(usage.limits) ? usage.limits : [];
  const ROW_KEY = { session: 'five_hour', weekly_all: 'seven_day' };

  for (const row of limits) {
    if (!row || typeof row !== 'object' || typeof row.percent !== 'number') continue;

    if (ROW_KEY[row.kind]) {
      add(ROW_KEY[row.kind], named[ROW_KEY[row.kind]], row.percent, row.resets_at); // its field said nothing: the row is the window
      continue;
    }

    if (row.kind === 'spend') {
      const group = String(row.group || 'monthly');
      const mine = money && (row.is_active || usage.limits.filter(limitRow => limitRow?.kind === 'spend').length === 1);

      add(`spend:${group}`, `spend · ${SPEND_PERIOD[group] || group.replace(/_/g, ' ')}`, row.percent, row.resets_at, {
        period: group,
        ...(mine && money),
      });

      if (mine) spent = true;
      continue;
    }

    const who =
      row.scope?.model?.display_name || row.scope?.surface?.display_name || row.scope?.display_name || row.label;

    if (!who) continue;

    add(
      `limits:${row.kind}:${who}`,
      `${row.kind === 'weekly_scoped' ? 'week' : String(row.kind).replace(/_/g, ' ')} · ${who}`,
      row.percent,
      row.resets_at,
    );
  }

  // Extra usage switched on, and no spend row to hang it on: its own window, the month's (the field's name; no reset given)
  if (money && !spent && ex.is_enabled !== false && money.limit > 0) {
    add(
      'extra_usage',
      'extra usage · this month',
      typeof ex.utilization === 'number' ? ex.utilization : (money.used / money.limit) * 100,
      null,
      { period: 'monthly', ...money },
    );
  }

  const we = usage.wattle_ember;

  if (
    we &&
    typeof we === 'object' &&
    typeof we.utilization === 'number' &&
    (we.utilization > 0 || typeof we.limit_dollars === 'number')
  ) {
    add(
      'wattle_ember',
      typeof we.label === 'string' && we.label.trim() ? we.label.trim() : 'credit',
      we.utilization,
      we.resets_at,
      typeof we.limit_dollars === 'number'
        ? {
            used: typeof we.used_dollars === 'number' ? we.used_dollars : null,
            limit: we.limit_dollars,
            currency: 'USD',
          }
        : {},
    );
  }

  // each row's word on its window: how the server rates it, and whether it is the limit in force
  for (const row of limits) {
    if (!row || typeof row !== 'object') continue;

    const who =
      row.scope?.model?.display_name || row.scope?.surface?.display_name || row.scope?.display_name || row.label;

    const key =
      ROW_KEY[row.kind] ||
      (row.kind === 'spend' ? `spend:${String(row.group || 'monthly')}` : who ? `limits:${row.kind}:${who}` : null);

    const win = windows.find(found => found.key === key);

    if (!win) continue;
    if (typeof row.severity === 'string' && row.severity) win.severity = row.severity;
    if (typeof row.is_active === 'boolean') win.active = row.is_active;
  }

  const breakdown = usage.seven_day_breakdown;

  const products =
    breakdown && typeof breakdown === 'object' && Array.isArray(breakdown.rows)
      ? {
          startedAt: typeof breakdown.window_started_at === 'string' ? breakdown.window_started_at : null,
          rows: breakdown.rows
            .filter(row => row && typeof row.percent_of_limit === 'number')
            .map(row => ({
              key: String(row.key || row.display_name),
              name: String(row.display_name || row.key),
              points: row.percent_of_limit,
              share: typeof row.percent === 'number' ? row.percent : null,
            })),
        }
      : null;

  const week = windows.find(found => found.key === 'seven_day');

  if (week && products?.startedAt) week.startsAt = products.startedAt;

  const minor = amount =>
    amount && typeof amount === 'object' && typeof amount.amount_minor === 'number'
      ? amount.amount_minor / 10 ** (typeof amount.exponent === 'number' ? amount.exponent : 2)
      : null;

  const sp = usage.spend;

  const credits =
    sp && typeof sp === 'object'
      ? {
          enabled: !!sp.enabled,
          used: minor(sp.used),
          limit: minor(sp.limit),
          balance: minor(sp.balance),
          currency: String(sp.used?.currency || sp.limit?.currency || 'USD').toUpperCase(),
        }
      : null;

  for (const [key, bucket] of Object.entries(usage)) {
    if (
      key in named ||
      key === 'limits' ||
      key === 'extra_usage' ||
      key === 'wattle_ember' ||
      !bucket ||
      typeof bucket !== 'object' ||
      typeof bucket.utilization !== 'number'
    ) {
      continue;
    }

    if (bucket.utilization > 0) add(key, buckets[key] || key.replace(/_/g, ' '), bucket.utilization, bucket.resets_at);
    else other.push(key);
  }

  return { windows, other, products, credits };
}

/** { code, body } for the route. One question at a time, and its answer kept: a minute when it is the numbers, half
 *  a minute when it is a failure (2026-10-03: every page and every reload asked on its own — a keychain refused, or
 *  its prompt still up, was a `security` and a prompt per ask). */
const usageCache = { at: 0, code: 0, body: null };
let usageAsk = null;

export function planUsage() {
  if (process.env.USAGE === 'off') {
    return Promise.resolve({ code: 503, body: { error: 'usage disabled (USAGE=off)', off: true } });
  } // off: the page hides its bar

  if (usageCache.body && Date.now() - usageCache.at < (usageCache.code === 200 ? 60_000 : 30_000)) {
    return Promise.resolve(usageCache);
  }

  return (usageAsk ??= askUsage()
    .then(answer => {
      if (answer.code === 200) noteSamples(answer.body.windows, Date.parse(answer.body.fetchedAt));
      return Object.assign(usageCache, answer, { at: Date.now() });
    })
    .finally(() => {
      usageAsk = null;
    }));
}

async function askUsage() {
  const { token, why } = await oauthToken();

  if (!token) return { code: 503, body: { error: why } };

  try {
    const response = await fetch('https://api.anthropic.com/api/oauth/usage', {
      headers: { authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20', accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });

    const usage = await response.json().catch(() => ({}));

    if (!response.ok) {
      return {
        code: response.status === 401 ? 503 : 502,
        body: { error: usage?.error?.message || `usage API: HTTP ${response.status}` },
      };
    }

    return { code: 200, body: { ...usageWindows(usage), fetchedAt: new Date().toISOString() } };
  } catch (error) {
    return { code: 502, body: { error: `usage API: ${error.message || error}` } };
  }
}

// ---- the windows over time (2026-11-29): what was polled, kept --------------------------------------------------------
// The server asks on its own every USAGE_POLL_MS (twice as long after each failure, to half an hour: a keychain prompt
// refused is not put back up every two minutes), whether or not a page is open, so the panel's graph has no holes for
// the hours nobody looked. Per window, as long as it lasts (its resetsAt; a later one is a new window), the polled
// percents: a point where the number changed, a run of the same number kept as its first and last poll, and each point
// marked joined when the poll before it was at most SAMPLE_GAP_MS earlier — a gap is drawn as one, never bridged.
// Beside the state file, usage.json, written over by rename; read at boot.
export const USAGE_POLL_MS = Number(process.env.USAGE_POLL_MS || 120_000);
export const SAMPLE_GAP_MS = 3 * USAGE_POLL_MS;
const SAMPLE_MAX = 4000; // a week polled every two minutes, its number changing at every poll
const ROLL_MS = 10 * 60_000; // resets_at moves by a second between answers; a new window moves it by hours
const USAGE_FILE = join(dirname(STATE_FILE), 'usage.json');

let samples = {}; // window key → { resetsAt, points: [[ms, percent, joined]] }

export function loadUsageSamples() {
  try {
    const read = JSON.parse(readFileSync(USAGE_FILE, 'utf8'));

    samples = read && typeof read.samples === 'object' && read.samples ? read.samples : {};
  } catch {
    samples = {};
  }
}

function saveUsageSamples() {
  try {
    const tmp = `${USAGE_FILE}.tmp-${process.pid}`;

    writeFileSync(tmp, JSON.stringify({ samples }), { mode: 0o600 });
    renameSync(tmp, USAGE_FILE);
  } catch (error) {
    console.error('[peixairada] usage samples not saved', error.message);
  }
}

/** One answer's windows into the samples, at the time it was fetched. */
export function noteSamples(windows, at) {
  if (!Array.isArray(windows) || !Number.isFinite(at)) return;
  let changed = false;

  for (const win of windows) {
    const reset = Date.parse(win.resetsAt);

    if (!Number.isFinite(reset) || typeof win.percent !== 'number') continue;
    let kept = samples[win.key];

    if (!kept || Math.abs(Date.parse(kept.resetsAt) - reset) > ROLL_MS) {
      kept = samples[win.key] = { resetsAt: win.resetsAt, points: [] };
    }

    const points = kept.points;
    const last = points.at(-1);
    const before = points.at(-2);

    if (last && at <= last[0]) continue; // this answer again, from the cache
    const joined = last && at - last[0] <= SAMPLE_GAP_MS ? 1 : 0;

    if (joined && last[2] && last[1] === win.percent && before?.[1] === win.percent) last[0] = at;
    else points.push([at, win.percent, joined]);
    if (points.length > SAMPLE_MAX) points.splice(0, points.length - SAMPLE_MAX);
    changed = true;
  }

  for (const [key, kept] of Object.entries(samples)) {
    if (!(Date.parse(kept.resetsAt) > at - ROLL_MS)) {
      delete samples[key];
      changed = true;
    } // its window is over
  }

  if (changed) saveUsageSamples();
}

/** The samples of the windows answered now, by key. */
export const usageSamples = windows =>
  Object.fromEntries(
    (windows || [])
      .filter(
        win =>
          samples[win.key] && Math.abs(Date.parse(samples[win.key].resetsAt) - Date.parse(win.resetsAt)) <= ROLL_MS,
      )
      .map(win => [win.key, samples[win.key].points]),
  );

let pollFails = 0;

/** The server's own ask, on and on; nothing under USAGE=off. */
export function pollUsage() {
  if (process.env.USAGE === 'off' || !(USAGE_POLL_MS > 0)) return;

  planUsage()
    .then(({ code }) => {
      pollFails = code === 200 ? 0 : pollFails + 1;
    })
    .catch(() => {
      pollFails++;
    })
    .finally(() => {
      setTimeout(pollUsage, Math.min(30 * 60_000, USAGE_POLL_MS * 2 ** Math.min(pollFails, 4))).unref?.();
    });
}
