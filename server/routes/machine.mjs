// Routes: the board's own code, the machine and its fonts, keeping it awake, the plan's usage, the goat.
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import { awakeState, keepAwake, readPower, setLid } from '../awake.mjs';
import { fontBytes, fontFaces } from '../fonts.mjs';
import { goatNow } from '../goat.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import {
  autoUpdate,
  planOn,
  saveState,
  setAutoUpdate,
  setPlanOn,
  setTracking,
  setUpdateChannel,
  setUsagePoll,
  tracking,
  TRACKING_KINDS,
  USAGE_POLL_CHOICES,
  usagePollMin,
} from '../state.mjs';
import { DB_FILE, dbOpen, dbWhyNot, scrubDb } from '../db.mjs';
import { broadcast } from '../sse.mjs';
import { machineStats } from '../stats.mjs';
import {
  CHANNELS,
  channelNow,
  checkoutRead,
  checkUpdate,
  releaseNotes,
  sayUpdate,
  UPDATE_EVERY_MS,
  updateState,
} from '../update.mjs';
import { forgetTokens, tokensByDay, tokensKept, tokensSince, trackingChanged } from '../tokens.mjs';
import {
  forgetUsage,
  holdGap,
  planUsage,
  pollSoon,
  usageHistory,
  usageKept,
  usagePollMs,
  usageSamples,
} from '../usage.mjs';
import { forgetUses, noteUses, usesKept, usesSince } from '../uses.mjs';

/** The board's own code, the machine's numbers and fonts, keeping it awake, the goat. */
export async function machineRoutes(req, res, url, path) {
  // The board's own code (2026-10-12, checkUpdate): where it stands; the switch; look now — and, `apply`, update now
  if (req.method === 'GET' && path === '/api/update') {
    await checkoutRead(); // boot's read of the checkout in: before it, no upstream and no branch to say
    return json(res, 200, updateState());
  }

  // the notes of the releases after `since`, up to the one on disk (2026-11-27): What's new's, once a board is on a newer one
  if (req.method === 'GET' && path === '/api/update/notes') {
    return json(res, 200, releaseNotes(url.searchParams.get('since') || '0.0.0'));
  }

  if (req.method === 'PUT' && path === '/api/update') {
    // {on}: the switch; {channel}: what it follows (2026-11-27) — the checkout read again against it
    const body = await jsonBody(req);
    const on = typeof body.on === 'boolean';
    const chan = CHANNELS.includes(body.channel);

    if (!on && !chan) return json(res, 400, { error: `expected {on: true|false} or {channel: ${CHANNELS.join('|')}}` });
    const moved = chan && body.channel !== channelNow();

    if (on) setAutoUpdate(body.on);
    if (chan) setUpdateChannel(body.channel);
    saveState();
    if (moved) return json(res, 200, await checkUpdate());
    sayUpdate();
    if (on && autoUpdate && UPDATE_EVERY_MS > 0) checkUpdate(); // on again: what came while it was off, once the board rests
    return json(res, 200, updateState());
  }

  if (req.method === 'POST' && path === '/api/update') {
    const body = await jsonBody(req);

    return json(res, 200, await checkUpdate({ asked: true, apply: body.apply === true }));
  }

  if (req.method === 'GET' && path === '/api/stats') {
    return json(res, 200, await machineStats(new Set((url.searchParams.get('want') || '').split(',').filter(Boolean))));
  }

  // the goat (2026-12-16, goat.mjs): Ronaldo's official goals as Wikipedia last said them, read again when due
  if (req.method === 'GET' && path === '/api/goat') return json(res, 200, await goatNow());

  // a font's faces by its family (2026-12-12, fonts.mjs), and one of them's bytes: ?family=, then &face= its place in the list
  if (req.method === 'GET' && path === '/api/font') {
    const faces = await fontFaces(url.searchParams.get('family') || '');
    const which = url.searchParams.get('face');

    if (which === null) {
      return json(res, 200, {
        faces: faces.map(face => ({
          weight: [...new Set(face.weight)].join(' '),
          style: face.italic ? 'italic' : 'normal',
        })),
      });
    }

    const face = faces[Number(which)];

    if (!face) return json(res, 404, { error: 'no such font here' });
    const body = await fontBytes(face);

    res.writeHead(200, { 'content-type': 'font/sfnt', 'cache-control': 'no-store' });
    return res.end(body);
  }

  if (req.method === 'GET' && path === '/api/awake') {
    await readPower();
    return json(res, 200, awakeState());
  }

  if (req.method === 'PUT' && path === '/api/awake') {
    // the menu's two switches: {awake} holds idle sleep off, {lid} sleep with the lid shut (a password)
    const body = await jsonBody(req);

    if (typeof body.awake !== 'boolean' && typeof body.lid !== 'boolean') {
      return json(res, 400, { error: 'expected {awake: true|false} or {lid: true|false}' });
    }

    try {
      if (typeof body.awake === 'boolean') await keepAwake(body.awake);
      if (typeof body.lid === 'boolean') await setLid(body.lid);
    } catch (error) {
      return json(res, error.message === 'cancelled' ? 409 : 500, { error: error.message, ...awakeState() });
    }

    return json(res, 200, { ok: true, ...awakeState() });
  }

  return NEXT;
}

/** Where what is tracked is kept (2026-12-01): Settings › Usage says it and links its folder — the file and its folder,
 *  the home as `~` for the eye. */
const dbAt = () => {
  const home = homedir();
  const tilde = path => (path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);

  return { file: DB_FILE, dir: dirname(DB_FILE), shown: tilde(dirname(DB_FILE)) };
};

/** A `?since=` (ms), held within the last year and not past now (2026-12-03); none or not a time, `back` ms ago. */
const sinceOf = (url, back) => {
  const since = Number(url.searchParams.get('since'));
  const now = Date.now();

  return Number.isFinite(since) && since > 0 ? Math.min(now, Math.max(now - 366 * 86_400_000, since)) : now - back;
};

const trackingState = () => ({
  tracking,
  poll: usagePollMin,
  plan: planOn,
  kept: { ...usageKept(), ...tokensKept(), ...usesKept() },
  db: dbAt(),
  ...(dbOpen() ? {} : { off: dbWhyNot() }),
});

/** The plan's usage: the endpoint's numbers and the polled samples of each window (2026-11-29); a key's past windows
 *  (`/history?key=`, 2026-12-01); and each chat's four token counts since `?since=` (ms; the week's start, which the
 *  page has from the usage), else the last seven days. */
export async function usageRoute(req, res, url, path) {
  if (req.method === 'GET' && path === '/api/usage') {
    const { code, body } = await planUsage();

    return json(res, code, code === 200 ? { ...body, samples: usageSamples(body.windows) } : body);
  }

  // What is tracked (2026-12-01): every kind off until turned on, Settings › Usage; how much is kept; forgetting it
  if (req.method === 'GET' && path === '/api/tracking') return json(res, 200, trackingState());

  if (req.method === 'PUT' && path === '/api/tracking') {
    const body = await jsonBody(req);
    const asked = Object.entries(body).filter(([kind]) => TRACKING_KINDS.includes(kind));
    const poll = 'poll' in body ? body.poll : undefined; // how often to ask, minutes (2026-12-01)

    const plan = 'plan' in body ? body.plan : undefined; // whether to ask at all (2026-12-31)

    if (
      (!asked.length && poll === undefined && plan === undefined) ||
      (plan !== undefined && typeof plan !== 'boolean') ||
      asked.some(([, on]) => typeof on !== 'boolean') ||
      (poll !== undefined && !USAGE_POLL_CHOICES.includes(poll))
    ) {
      return json(res, 400, {
        error: `expected {${TRACKING_KINDS.join('|')}: true|false}, {plan: true|false} or {poll: ${USAGE_POLL_CHOICES.join('|')}}`,
      });
    }

    const before = { ...tracking };
    const pollBefore = usagePollMin;
    const everyBefore = usagePollMs();
    const planBefore = planOn;

    setTracking({ ...tracking, ...Object.fromEntries(asked) });
    if (poll !== undefined) setUsagePoll(poll);
    if (plan !== undefined) setPlanOn(plan);
    saveState();
    trackingChanged(before); // a kind turned off: what it kept deleted (2026-12-01)
    if (before.usage && !tracking.usage) forgetUsage();
    if (before.uses && !tracking.uses) forgetUses();
    if (TRACKING_KINDS.some(kind => before[kind] && !tracking[kind])) scrubDb(); // …off the disk too (2026-12-03)
    if (usagePollMin !== pollBefore) holdGap(everyBefore); // its first poll joins the last on the old clock
    if (usagePollMin !== pollBefore || (!before.usage && tracking.usage) || (planOn && !planBefore)) pollSoon(); // on the new clock, at once
    broadcast('tracking', { tracking, poll: usagePollMin, plan: planOn });
    return json(res, 200, trackingState());
  }

  if (req.method === 'POST' && path === '/api/tracking/forget') {
    forgetUsage();
    forgetTokens();
    forgetUses();
    scrubDb({ vacuum: true }); // the file rebuilt: nothing of it left in a free page (2026-12-03)
    broadcast('tracking', { tracking, poll: usagePollMin, plan: planOn, forgot: true }); // every page drops its copies (2026-12-02)
    return json(res, 200, trackingState());
  }

  // what you open and press, counted while its switch is on (server/uses.mjs)
  if (req.method === 'GET' && path === '/api/uses') return json(res, 200, usesSince());

  if (req.method === 'POST' && path === '/api/uses') {
    return json(res, 200, { kept: noteUses((await jsonBody(req)).uses) });
  }

  if (req.method === 'GET' && path === '/api/usage/history') {
    const key = url.searchParams.get('key');

    if (!key) return json(res, 400, { error: 'expected ?key=, a window key' });
    return json(res, 200, usageHistory(key, Number(url.searchParams.get('limit')) || 12));
  }

  if (req.method === 'GET' && path === '/api/tokens/days') {
    return json(res, 200, tokensByDay(sinceOf(url, 30 * 86_400_000), Number(url.searchParams.get('tz')) || 0));
  } // each chat's counts a day (2026-12-01), the last thirty days without a `since`

  if (req.method === 'GET' && path === '/api/tokens') return json(res, 200, tokensSince(sinceOf(url, 7 * 86_400_000)));

  return NEXT;
}
