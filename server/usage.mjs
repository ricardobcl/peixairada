// Claude plan usage: the numbers /usage shows, from the OAuth usage endpoint with Claude Code's own token.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dbOpen, dbWhyNot, dropValue, keepValue, keptValue, migrate, stmt, tx } from './db.mjs';
import { tracked, usagePollMin } from './state.mjs';
import { CLAUDE_DIR, execFileP } from './env.mjs';

// ---- Claude plan usage, for the chat list's footer: the numbers `/usage` shows in the CLI --------------
// GET https://api.anthropic.com/api/oauth/usage with Claude Code's own OAuth token (the CLI's endpoint and
// beta header, read off the 2.1.278 binary). The token is where Claude Code keeps it — the macOS Keychain
// item "Claude Code-credentials" (the first read asks you to allow `security`; *Always Allow* ends that),
// or ~/.claude/.credentials.json elsewhere. It is used for that request and, with its switch on, the one for what is left
// of a Pro or Max plan's usage credits (2026-12-06, `creditsLeft`), and never leaves this process:
// the browser gets percentages, amounts and reset times. The second thing here that talks to the network, after gh.
// USAGE=off disables the route (no keychain prompt, no call); an answer is kept for the poll's interval (2026-12-03).
/** The OAuth token, the plan and the organization it is for, or why there is none: { token, plan, org } | { why }. The
 *  plan (2026-12-01) is the record's `subscriptionType`: whose extra usage has a month (`usageWindows`), whose credits a
 *  balance (`creditsLeft`, which asks by the organization). */
async function oauthToken() {
  const parse = raw => {
    try {
      const oauth = JSON.parse(raw)?.claudeAiOauth;
      const token = oauth?.accessToken;

      return typeof token === 'string' && token
        ? {
            token,
            plan: typeof oauth.subscriptionType === 'string' ? oauth.subscriptionType : null,
            org: typeof oauth.organizationUuid === 'string' ? oauth.organizationUuid : null,
          }
        : null;
    } catch {
      return null;
    }
  };

  const file = join(CLAUDE_DIR, '.credentials.json');

  if (existsSync(file)) {
    try {
      const found = parse(readFileSync(file, 'utf8'));

      return found || { why: 'no OAuth token in .credentials.json' };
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

    const found = parse(stdout.trim());

    return found || { why: 'the keychain item holds no OAuth token — API-key logins have no plan usage' };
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

// The plans whose extra usage has a calendar month (2026-12-06): Claude Code's /usage gives each of them the first of the
// next month for its reset, the day alone (read off the 2.1.337 binary) — the hour is the documented one, Enterprise's
const MONTHLY_PLANS = new Set(['pro', 'max', 'team', 'enterprise']);

/** The calendar month in UTC that `at` is in (2026-12-01): an Enterprise spend limit's, as Anthropic documents it —
 *  "monthly spend resets at 00:00 UTC on the first of each calendar month" (the Spend Limits API); claude.ai says
 *  the same reset. */
const utcMonth = at => {
  const day = new Date(at);
  const first = ahead => new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + ahead, 1)).toISOString();

  return { startsAt: first(0), resetsAt: first(1) };
};

/** The endpoint's answer as windows. `plan` is the login's (`oauthToken`), `at` when it was asked. */
export function usageWindows(usage, { plan = null, at = Date.now() } = {}) {
  const windows = [];
  const other = [];

  const add = (key, label, percent, resetsAt, more) => {
    const had = windows.find(existing => existing.key === key);

    if (had && !had.resetsAt && resetsAt) {
      had.resetsAt = resetsAt;
    } // its field had no reset, its row has (2026-12-02)
    else if (typeof percent === 'number' && !had) {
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

  // Extra usage switched on, and no spend row to hang it on: its own window, the month's (the field's name). Its reset
  // (2026-12-01; extra_usage itself gives none): an active spend row's though it has no percent, as Claude Code pairs
  // the dollars with the row `is_active`; else the plan's calendar month (`utcMonth`); else — a login that names no plan
  // — none, and no pace to keep. Named as Claude names it now, usage credits (2026-12-06)
  // Off with something spent this month (2026-12-07), it is still the month's window, `off`, till the month is over: the
  // credits run out, or the cap reached, is `is_enabled` false too ("while extra usage cannot cover sends", the CLI's own
  // words), and the answer goes on saying what was spent — `spend` does, where extra_usage gives none. Off with nothing
  // spent is none
  const off = ex ? ex.is_enabled === false : !credits?.enabled;
  let dollars = money;

  if (off && !(money?.used > 0)) {
    const { used, limit, currency } = credits || {};

    dollars =
      used > 0 && limit > 0 && !windows.some(win => win.key.startsWith('spend:')) ? { used, limit, currency } : null;
  }

  if (dollars && !spent && dollars.limit > 0) {
    const active = limits.find(
      row => row?.kind === 'spend' && row.is_active === true && Number.isFinite(Date.parse(row.resets_at)),
    );

    const group = active ? String(active.group || 'monthly') : 'monthly';
    const month = !active && MONTHLY_PLANS.has(plan) ? utcMonth(at) : null;

    add(
      'extra_usage',
      `usage credits · ${SPEND_PERIOD[group] || group.replace(/_/g, ' ')}`,
      dollars === money && typeof ex.utilization === 'number' ? ex.utilization : (dollars.used / dollars.limit) * 100,
      active?.resets_at ?? month?.resetsAt ?? null,
      { period: group, ...(month && { startsAt: month.startsAt }), ...dollars, ...(off && { off: true }) },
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

/** { code, body } for the route. One question at a time, its answer kept an interval for every page and the server's own
 *  poll (2026-12-01), unless a window in it has reset since (2026-10-03: every page and every reload asked on its own).
 *  A failure never takes the numbers' place (2026-12-01, rate limited — the bar and the panel went blank on every page
 *  loaded after a 429): the last numbers are answered with its error and when it asks again, and nothing asks before
 *  then, whoever asks — the answer's Retry-After, else an interval doubled with each refusal in a row, to half an hour; no answer at all (no network,
 *  2026-12-02) a minute, never doubled.
 *  The numbers (while the usage is kept) and a wait are kept in the database, so a restart answers them and asks only
 *  when it is due: a boot's ask came 40 s after the last server's, and was refused. Each failure is logged. */
const last = { at: 0, code: 0, body: null }; // the last ask's answer
let good = null; // { at, body }: the last answer with the numbers
let askAfter = 0; // a failure's wait: no ask before
let askFails = 0;
let refusals = 0; // of those, the ones the endpoint answered: only they double the wait
let usageAsk = null;
const RETRY_MAX_MS = 60 * 60_000; // a Retry-After is honoured up to an hour
const OFFLINE_RETRY_MS = 60_000; // no network: asked again this often

const retryAt = () => (askAfter > Date.now() ? { retryAt: new Date(askAfter).toISOString() } : {});

/** What the route answers now: the last ask's; that one failed, the numbers before it with why they are old. */
function answerNow() {
  if (last.code === 200) return { code: 200, body: last.body };
  if (!good) return { code: last.code, body: { ...last.body, ...retryAt() } };
  return { code: 200, body: { ...good.body, error: last.body?.error || 'the usage call failed', ...retryAt() } };
}

function askDue(now = Date.now()) {
  if (now < askAfter) return false;
  if (last.code !== 200) return true;

  // a window reset since the numbers: they are of a window that is over
  const reset = last.body.windows?.some(win => {
    const at = Date.parse(win.resetsAt);

    return at > last.at && at <= now;
  });

  return reset || now - last.at >= usagePollMs();
}

export function planUsage() {
  if (process.env.USAGE === 'off') {
    return Promise.resolve({ code: 503, body: { error: 'usage disabled (USAGE=off)', off: true } });
  } // off: the page hides its bar

  if (!usageAsk && !askDue()) return Promise.resolve(answerNow());

  return (usageAsk ??= askUsage()
    .then(answer => {
      noteAnswer(answer);
      return answerNow();
    })
    .finally(() => {
      usageAsk = null;
    }));
}

function noteAnswer({ code, body, retryMs, said, offline }) {
  const now = Date.now();

  Object.assign(last, { at: now, code, body });

  if (code === 200) {
    if (askFails) console.error(`[peixairada] usage API: answered again, after ${askFails} failed in a row`);
    good = { at: now, body };
    askFails = 0;
    refusals = 0;
    askAfter = 0;
    keepSamples(body);
    keepAsk();
    return;
  }

  askFails++;
  if (!offline) refusals++;

  // no network (2026-12-02): asked again a minute on, every minute, so the numbers are back as soon as it is — a call
  // that never left the Mac costs the endpoint nothing, and doubles nothing
  const backOff = offline
    ? Math.min(OFFLINE_RETRY_MS, usagePollMs())
    : Math.min(30 * 60_000, usagePollMs() * 2 ** Math.min(Math.max(refusals, 1) - 1, 4));

  askAfter = now + Math.min(RETRY_MAX_MS, Math.max(backOff, retryMs || 0));
  keepAsk();

  console.error(
    `[peixairada] usage API: ${body?.error} — ${askFails} failed in a row, asking again in ${Math.round((askAfter - now) / 1000)} s${said ? ` (${said})` : ''}`,
  );
}

/** The numbers, while the usage is kept, and a failure's wait, into the database — never at the answer's cost. */
function keepAsk() {
  try {
    if (good && tracked('usage')) keepValue('usage.answer', JSON.stringify(good.body), good.at);
    if (askAfter) {
      keepValue('usage.wait', JSON.stringify({ fails: askFails, refusals, error: last.body?.error || '' }), askAfter);
    } else dropValue('usage.wait');
  } catch (error) {
    console.error('[peixairada] usage answer not kept', error.message);
  }
}

/** The last server's numbers and wait, at the boot (from initUsageStore). */
function seedAsk() {
  const kept = tracked('usage') && keptValue('usage.answer');

  if (kept) {
    try {
      const body = JSON.parse(kept.value);

      if (Array.isArray(body?.windows)) {
        good = { at: kept.at, body };
        Object.assign(last, { at: kept.at, code: 200, body });
      }
    } catch {} // unreadable: asked again
  }

  const wait = keptValue('usage.wait');

  if (wait && wait.at > Date.now()) {
    try {
      const { fails, refusals: refused, error } = JSON.parse(wait.value);

      askAfter = wait.at;
      askFails = Number(fails) || 1;
      refusals = Number(refused ?? fails) || 0;
      Object.assign(last, { at: Date.now(), code: 502, body: { error: String(error || 'the usage call failed') } });
    } catch {}
  }
}

// ---- what is left of the usage credits (2026-12-06) -------------------------------------------------------------------
// The usage answer says what was spent and the month's cap; its `spend.balance` is null where credits were bought, and
// those can run out long before a cap does. Claude Code's /usage-credits reads them of the organization's prepaid credits
// (2.1.337; { amount, currency, … }, minor units): asked here only with its switch on (Settings › Usage, `credits`; off
// until you turn it on), on the plans whose credits are your own, while they are on, once the spent amount has moved or
// balanceMs() on (credits bought move nothing spent).
const OWN_CREDITS = new Set(['pro', 'max']);
const ORG_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i; // it goes into the address
const balanceMs = () => Math.min(10 * 60_000, 5 * usagePollMs());
let purse = null; // the last ask's { org, used, left, at }

/** What is left, whole units, or null. A failure never costs the usage: no balance, not asked for again before
 *  balanceMs() — the last one stands only while nothing was spent since. */
async function creditsLeft(used, { token, plan, org }) {
  if (!OWN_CREDITS.has(plan) || !ORG_ID.test(org || '')) return null;
  const had = purse?.org === org ? purse : null;

  if (had && Date.now() - had.at < balanceMs() && (had.left == null || had.used === used)) return had.left;
  let left = had?.used === used ? had.left : null;

  try {
    const response = await fetch(`https://api.anthropic.com/api/oauth/organizations/${org}/prepaid/credits`, {
      headers: {
        authorization: `Bearer ${token}`,
        'anthropic-beta': 'oauth-2025-04-20',
        'x-organization-uuid': org,
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const said = await response.json();

    if (typeof said?.amount !== 'number') throw new Error('no amount in the answer');
    left = said.amount / 10 ** (said.balance?.credits?.exponent ?? 2);
  } catch (error) {
    console.error(`[peixairada] usage credits: what is left not read — ${error.message || error}`);
  }

  purse = { org, used, left, at: Date.now() };
  return left;
}

/** What is left, onto an answer that does not say it — nothing asked with the switch off, nothing kept of an ask it was
 *  turned off under. */
async function addCredits(body, login) {
  if (!tracked('credits') || !body.credits?.enabled || body.credits.balance != null) return;
  const left = await creditsLeft(body.credits.used, login || (await oauthToken()));

  if (tracked('credits')) body.credits.balance = left;
  else purse = null;
}

/** The switch off: what was left is forgotten, the kept answer's too. */
export function forgetCredits() {
  purse = null;
  if (good?.body.credits) good.body.credits.balance = null;
  keepAsk();
}

/** The switch turned on: what is left is asked now, onto the numbers there are — the usage is not asked again for it —,
 *  and a page that asks meanwhile waits for it. */
export function askCredits() {
  if (process.env.USAGE === 'off' || usageAsk || last.code !== 200) return; // the ask under way, or the next, has it

  usageAsk = addCredits(last.body)
    .then(() => {
      keepAsk();
      return answerNow();
    })
    .finally(() => {
      usageAsk = null;
    });
}

async function askUsage() {
  const { token, why, plan, org } = await oauthToken();

  if (!token) return { code: 503, body: { error: why } };

  try {
    const response = await fetch('https://api.anthropic.com/api/oauth/usage', {
      headers: { authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20', accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });

    const usage = await response.json().catch(() => ({}));

    if (!response.ok) {
      // a 429's Retry-After (seconds, or a date), and whatever it says of its limits, for the log
      const retry = String(response.headers.get('retry-after') ?? '').trim();
      const retryMs = /^\d+$/.test(retry) ? Number(retry) * 1000 : retry ? Date.parse(retry) - Date.now() : NaN;

      return {
        code: response.status === 401 ? 503 : 502,
        body: { error: usage?.error?.message || `usage API: HTTP ${response.status}` },
        retryMs: Number.isFinite(retryMs) && retryMs > 0 ? retryMs : null,
        said: [`HTTP ${response.status}`]
          .concat(
            [...response.headers]
              .filter(([name]) => /ratelimit|retry-after/i.test(name))
              .map(([name, value]) => `${name}: ${value}`),
          )
          .join(', '),
      };
    }

    const body = { ...usageWindows(usage, { plan, at: Date.now() }), fetchedAt: new Date().toISOString() };

    await addCredits(body, { token, plan, org });
    return { code: 200, body };
  } catch (error) {
    // no answer at all — no network, no DNS (2026-12-02): nobody refused, so nothing to back off from. Fetch's own
    // failure only, a TypeError with its cause (2026-12-02, the review): an answer this code cannot read doubles
    const offline = error?.name === 'TypeError' && !!error?.cause;
    const why = offline && error?.cause?.code ? ` (${error.cause.code})` : '';

    return { code: 502, body: { error: `usage API: ${error.message || error}${why}` }, offline };
  }
}

// ---- the windows over time (2026-11-29; in the board's database 2026-12-01): what was polled, kept --------------------
// The server asks on its own every usagePollMs() — 2 minutes unless you chose another (2026-12-01) — (after a failure,
// once its wait is over: planUsage; a keychain prompt refused is not put back up every two minutes), whether or not a
// page is open, so the panel's graph has no holes for
// the hours nobody looked. Per window — its key and its resets_at, a second's jitter between answers the same window
// (ROLL_MS) —, the polled percents: a row where the number changed, a run of the same number kept as its first and last
// poll, each row joined when the poll before it was at most sampleGapMs() earlier — a gap is drawn as one, never
// bridged. Every window is kept, the past ones too: `usageHistory`.
/** How often (2026-12-01): your choice in Settings › Usage, minutes; USAGE_POLL_MS, a test's own, over it. */
export const usagePollMs = () =>
  Number(process.env.USAGE_POLL_MS) > 0 ? Number(process.env.USAGE_POLL_MS) : usagePollMin * 60_000;

export const sampleGapMs = () => 3 * Math.max(usagePollMs(), gapHeld);
// The interval before a change (2026-12-01, the review): the first poll on a shorter clock follows the last on the old,
// as far back as that interval — judged by it, or a minute chosen after ten drew a gap where no poll was missed. Held
// till a poll on the new clock is kept; in memory, as a restart polls at once.
let gapHeld = 0;

/** The interval was changed from `beforeMs` (PUT /api/tracking). */
export function holdGap(beforeMs) {
  gapHeld = Math.max(gapHeld, beforeMs);
}

const ROLL_MS = 10 * 60_000; // resets_at moves by a second between answers; a new window moves it by hours

// A cap in money (2026-12-01): its dollars kept beside the percent — `used` and `cap` in whole units of `currency`, as
// the answer gives them (extra_usage's cents) —, a change of either a change; a window with no reset given (extra usage
// with no spend row, a grant) one running series under resets_at 0.
const NO_RESET = 0;
const NO_RESET_SHOWN_MS = 31 * 86_400_000; // such a series, kept whole, is answered for its last month (2026-12-01, the review)

/** An answer's windows into the samples — never at the answer's cost: a database that fails is logged, the numbers
 *  still go out (2026-12-01, the review). Again with the same answer is nothing (`noteSamples` goes by its time). */
export function keepSamples(body) {
  try {
    noteSamples(body.windows, Date.parse(body.fetchedAt));
  } catch (error) {
    console.error('[peixairada] usage samples not kept', error.message);
  }
}

const USAGE_STEPS = [
  `CREATE TABLE usage_samples (
     id INTEGER PRIMARY KEY,
     window TEXT NOT NULL,
     resets_at INTEGER NOT NULL,
     at INTEGER NOT NULL,
     percent REAL NOT NULL,
     joined INTEGER NOT NULL,
     used REAL,
     cap REAL,
     currency TEXT
   );
   CREATE INDEX usage_samples_window ON usage_samples (window, resets_at, at);
   CREATE INDEX usage_samples_resets ON usage_samples (resets_at);`, // windowResetting's: a reset, any key
];

/** The table, from the boot once the database is open. */
export function initUsageStore() {
  const version = migrate('usage', USAGE_STEPS);

  if (dbOpen()) seedAsk();
  return version;
}

/** One answer's windows into the samples, at the time it was fetched — while you keep them (`tracked('usage')`). */
export function noteSamples(windows, at) {
  if (!tracked('usage') || !dbOpen() || !Array.isArray(windows) || !Number.isFinite(at)) return;
  let wrote = false;

  tx(() => {
    for (const win of windows) {
      if (typeof win.percent !== 'number') continue;
      const given = Date.parse(win.resetsAt);
      const reset = Number.isFinite(given) ? given : NO_RESET;
      const used = typeof win.used === 'number' ? win.used : null;
      const cap = typeof win.limit === 'number' ? win.limit : null;

      // the month's points polled while it had no reset (2026-12-06) are the month's
      if (win.key === 'extra_usage' && reset !== NO_RESET && Number.isFinite(Date.parse(win.startsAt))) {
        stmt('UPDATE usage_samples SET resets_at = ? WHERE window = ? AND resets_at = ? AND at >= ?').run(
          reset,
          win.key,
          NO_RESET,
          Date.parse(win.startsAt),
        );
      }

      // its own series only (2026-12-02, the review): a window with no reset now is the NO_RESET rows — a dated
      // series of the same window sorts first and would have had every poll start a new run
      const [low, high] = reset === NO_RESET ? [NO_RESET, NO_RESET] : [reset - ROLL_MS, reset + ROLL_MS];

      const [last, before] = stmt(
        'SELECT id, resets_at, at, percent, joined, used, cap FROM usage_samples WHERE window = ? AND resets_at BETWEEN ? AND ? ORDER BY resets_at DESC, at DESC, id DESC LIMIT 2',
      ).all(win.key, low, high);

      const same = !!last;

      const resetsAt = same ? last.resets_at : reset;

      if (same && at <= last.at) continue; // this answer again, from the cache
      const joined = same && at - last.at <= sampleGapMs() ? 1 : 0;
      const alike = row => row.percent === win.percent && row.used === used && row.cap === cap; // the dollars too

      wrote = true;

      if (joined && last.joined && alike(last) && before?.resets_at === resetsAt && alike(before)) {
        stmt('UPDATE usage_samples SET at = ? WHERE id = ?').run(at, last.id);
      } else {
        stmt(
          'INSERT INTO usage_samples (window, resets_at, at, percent, joined, used, cap, currency) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(
          win.key,
          resetsAt,
          at,
          win.percent,
          joined,
          used,
          cap,
          cap == null ? null : String(win.currency || 'USD'),
        );
      }
    }
  });

  if (wrote) gapHeld = 0; // a poll on the new clock kept: its own rule from here
}

/** A window's points: [at, percent, joined], and for a cap in money [.., used, cap] too. */
const pointsOf = (key, resetsAt) =>
  stmt('SELECT at, percent, joined, used, cap FROM usage_samples WHERE window = ? AND resets_at = ? ORDER BY at, id')
    .all(key, resetsAt)
    .map(row =>
      row.used == null && row.cap == null
        ? [row.at, row.percent, row.joined]
        : [row.at, row.percent, row.joined, row.used, row.cap],
    );

/** The samples of the windows answered now, by key — none while the usage is not kept (2026-12-03): what a board
 *  stopped before its delete left is not shown. */
export function usageSamples(windows) {
  if (!dbOpen() || !tracked('usage')) return {};
  const out = {};

  for (const win of windows || []) {
    const reset = Date.parse(win.resetsAt);

    if (!Number.isFinite(reset)) {
      const kept = pointsOf(win.key, NO_RESET).filter(point => point[0] >= Date.now() - NO_RESET_SHOWN_MS);

      if (kept.length) out[win.key] = kept;
      continue;
    } // no reset given: its one running series

    const row = stmt(
      'SELECT resets_at FROM usage_samples WHERE window = ? AND resets_at BETWEEN ? AND ? ORDER BY resets_at DESC LIMIT 1',
    ).get(win.key, reset - ROLL_MS, reset + ROLL_MS);

    if (row) out[win.key] = pointsOf(win.key, row.resets_at);
  }

  return out;
}

/** What is kept of the plan's usage, forgotten (2026-12-01); how much there is. */
export function forgetUsage() {
  if (!dbOpen()) return;
  stmt('DELETE FROM usage_samples').run();
  dropValue('usage.answer');
}

export const usageKept = () => ({ points: dbOpen() ? stmt('SELECT COUNT(*) AS n FROM usage_samples').get().n : 0 });

/** A key's windows that are over, newest first, each with its points — the panel's ‹ in the graph. Over: its reset
 *  passed, or the window after it began — a limit reset ends the session it cuts short hours before its own reset
 *  (2026-12-05), and that window is `cut`. */
export function usageHistory(key, limit = 12, now = Date.now()) {
  if (!dbOpen()) return { windows: [], off: dbWhyNot() };
  if (!tracked('usage')) return { windows: [], off: 'not tracked: Settings › Usage' }; // 2026-12-03
  const most = Math.max(1, Math.min(52, limit));

  // one more than asked: the newest may be the window in force
  const series = stmt(
    'SELECT resets_at, MIN(at) AS first, MAX(currency) AS currency FROM usage_samples WHERE window = ? AND resets_at > 0 GROUP BY resets_at ORDER BY resets_at DESC LIMIT ?',
  ).all(String(key), most + 1);

  return {
    windows: series
      .map((row, index) => ({ row, after: series[index - 1] })) // the window after it, if one began
      .filter(({ row, after }) => row.resets_at < now - ROLL_MS || (!!after && after.first <= now))
      .slice(0, most)
      .map(({ row, after }) => ({
        resetsAt: new Date(row.resets_at).toISOString(),
        points: pointsOf(String(key), row.resets_at),
        ...(row.currency ? { currency: row.currency } : {}),
        ...(after && after.first < row.resets_at ? { cut: true } : {}),
      })),
  };
}

const RESET_SLACK_MS = 2 * 60_000; // a clock's minute either way, and a second's jitter; windows reset hours apart

/** The polled window that resets at `ms`, the nearest within RESET_SLACK_MS, as `{key, resetsAt}`, or null
 *  (2026-12-01): a plan limit Claude Code names only by the clock time it is back at, put to the window it was — an
 *  ended one too, every window being kept, so a chat read again after the reset still says which. */
export function windowResetting(ms) {
  if (!dbOpen() || !tracked('usage') || !Number.isFinite(ms)) return null; // the samples while kept alone (2026-12-03)

  const row = stmt(
    'SELECT window, resets_at FROM usage_samples WHERE resets_at BETWEEN ? AND ? GROUP BY window, resets_at ORDER BY abs(resets_at - ?) LIMIT 1',
  ).get(ms - RESET_SLACK_MS, ms + RESET_SLACK_MS, ms);

  return row ? { key: row.window, resetsAt: new Date(row.resets_at).toISOString() } : null;
}

let pollTimer = null;
let polling = false;

const pollAgain = ms => {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(pollUsage, ms);
  pollTimer.unref?.();
};

/** The server's own ask, on and on — only while the usage is kept (2026-12-01): with it off, the board asks only when a
 *  page does, and this looks again each interval. Nothing under USAGE=off. */
export function pollUsage() {
  if (process.env.USAGE === 'off' || polling) return;

  if (!tracked('usage')) {
    pollAgain(usagePollMs());
    return;
  }

  polling = true;

  planUsage()
    .then(({ code, body }) => {
      if (code === 200 && !body.error) keepSamples(body); // a cached answer too: the usage just turned on keeps a point at once
    })
    .catch(() => {})
    .finally(() => {
      polling = false;

      // when the next ask is due — an interval on from the last answer, or a failure's wait — not an interval from now
      pollAgain(
        Math.max(1000, (last.code === 200 ? Math.max(askAfter, last.at + usagePollMs()) : askAfter) - Date.now()),
      );
    });
}

/** The interval or the usage switch changed: the next poll now, on the new clock (one in flight goes on with it). */
export function pollSoon() {
  if (process.env.USAGE !== 'off' && !polling) pollAgain(0);
}
