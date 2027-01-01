// Routes: the loops (2026-12-14) — the list, a loop made, changed, run or let go, a run's own, and the limits.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { json, jsonBody, NEXT } from '../http.mjs';
import { boardConfig, configError, reloadConfig, saveConfig, setSetup, setup, tildePath } from '../setup.mjs';
import { CONFIG_FILE } from '../env.mjs';
import { broadcast, schedulePush } from '../sse.mjs';
import { sessions, trialOn } from '../state.mjs';
import {
  boardLoops,
  loopById,
  loopFresh,
  loopRules,
  loopsSummary,
  runSaid,
  sayLoops,
  setupLoops,
  startRun,
} from '../loops/engine.mjs';
import { habitRunsSaid } from '../loops/did.mjs';
import { habitOver, habitSaid } from '../loops/habits.mjs';
import { outboxTick } from '../loops/outbox.mjs';
import { weekOf } from '../loops/week.mjs';
import { forgetLoop, LOOPS_DIR, markOf, patchRun, runById, runsOf, saveStore, store } from '../loops/store.mjs';
import { cleanLoop, cleanRules, cronWords, inQuiet, nextDue } from '../loops/model.mjs';
import { goalRoutes, KINDS_OFF } from './goals.mjs';
import { noBox } from '../loops/goals/box.mjs';
import { lookNow, stopLoop, tryOne } from '../loops/goals/engine.mjs';
import { dropTrees } from '../loops/goals/envs.mjs';
import { endsItself } from '../loops/goals/kinds.mjs';
import { reviewerOf } from '../loops/goals/reviews.mjs';
import { keepDraft } from '../wakes.mjs';
import { sweepAct } from '../loops/sweep.mjs';

/** The setup's loops or limits replaced, and saved: a file broken by hand is never written over. */
export function saveSetup(patch) {
  reloadConfig(); // a hand edit since the last poll first: merged into, not saved over
  if (configError) return { code: 409, error: `${configError} — fix it by hand, or delete it to start over` };
  setSetup({ ...setup, ...patch });
  const failed = saveConfig();

  broadcast('config', boardConfig());
  sayLoops();
  return failed ? { code: 500, error: `not saved to ${tildePath(CONFIG_FILE)}: ${failed}` } : null;
}

/** Every loop as it should be: the setup's saved when one of them changed, those that end by themselves kept by the board. */
export function saveLoops(loops) {
  const mine = loops.filter(loop => !endsItself(loop));
  const failed = JSON.stringify(mine) === JSON.stringify(setupLoops()) ? null : saveSetup({ loops: mine });

  if (failed) return failed;
  store.once = loops.filter(endsItself);
  saveStore();
  sayLoops();
  return null;
}

/** One loop on or off, from its chat (keep/keeps.mjs). */
export function switchLoop(id, on) {
  const loops = boardLoops();

  if (!loops.some(loop => loop.id === id && loop.on !== on)) return;
  const failed = saveLoops(loops.map(loop => (loop.id === id ? { ...loop, on } : loop)));

  if (failed) console.error(`[peixairada] a loop was not switched ${on ? 'on' : 'off'}: ${failed.error}`);
  else if (on) loopFresh(id);
}

const readKept = (runId, ext, max) => {
  try {
    return readFileSync(join(LOOPS_DIR, `${runId}.${ext}`), 'utf8').slice(-max);
  } catch {
    return null; // none kept: a run that wrote nothing, or one let go
  }
};

/** A run's chat said again to every page: on the list now, or off it. */
const pushChat = run => {
  const session = run.session && sessions.get(run.session);

  if (session) schedulePush(session);
};

/** A loop made, on from now unless it is to be tried once: `{ loop }`, or what stops it.
 *  @returns {{ loop?: any, code?: number, error?: string }} */
function addLoop(raw, once = false) {
  const { loop, error } = cleanLoop(raw, true, new Set(boardLoops().map(one => one.id)));

  if (error) return { code: 400, error };

  if (loop.do === 'goal' && !trialOn('kinds')) return { code: 409, error: KINDS_OFF };

  if (loop.do === 'goal') {
    if (noBox()) return { code: 409, error: noBox() };
    const taken = loop.goal === 'pr' && reviewerOf(loop.args.url);

    if (taken) return { code: 409, error: `${loop.name} is ${taken.name}’s already` };
    loop.made = new Date().toISOString();

    // a time of yours in the quiet hours is one you mean: it runs then, and what it asks waits for their end
    if (loop.when.cron && raw.night === undefined && inQuiet(loopRules(), nextDue(loop, Date.now()))) loop.night = true;
    if (once) loop.on = false; // Try one round: kept, off
  }

  const failed = saveLoops([...boardLoops(), loop]);

  if (failed) return { code: failed.code, error: failed.error };
  loopFresh(loop.id);
  if (loop.do === 'goal' && once) tryOne(loop);
  else if (loop.do === 'goal' && !loop.when.cron) lookNow(loop); // GitHub's: at once; a clock's, at its time
  return { loop };
}

/** One of the board's own habits changed: `null`, or what stops it.
 *  @returns {{ loop?: any, code?: number, error?: string } | null} */
const saveAuto = auto => saveSetup({ auto: { ...(setup.auto || {}), ...auto } });

export async function loopRoutes(req, res, url, path) {
  if (!path.startsWith('/api/loops')) return NEXT;
  let match;

  if ((await goalRoutes(req, res, url, path)) !== NEXT) return;
  if (req.method === 'GET' && path === '/api/loops') return json(res, 200, loopsSummary());

  if (req.method === 'POST' && path === '/api/loops') {
    const body = await jsonBody(req);
    const { loop, code, error } = addLoop(body.loop, body.once === true);

    return error ? json(res, code, { error }) : json(res, 200, { ok: true, loop });
  }

  // the last seven days with a loop as drawn, one you have, or one of the board's own habits: nothing runs for it
  if (req.method === 'POST' && path === '/api/loops/week') {
    const body = await jsonBody(req);

    if (body.auto === 'early' || body.auto === 'looks') return json(res, 200, await weekOf({ auto: body.auto }));
    const had = body.id && loopById(String(body.id));
    const { loop, error } = had ? { loop: had } : cleanLoop({ name: 'It', ...body.loop, id: undefined }, true);

    return error ? json(res, 400, { error }) : json(res, 200, await weekOf({ loop }));
  }

  // what you repeat, offered on Home: a yes makes it, a never keeps it from coming back
  if (req.method === 'POST' && (match = path.match(/^\/api\/loops\/habits\/(yes|never)$/))) {
    const offer = habitSaid();

    if (!offer) return json(res, 409, { error: 'that offer is over' });

    let made = null;

    if (match[1] === 'yes') {
      const { code, error, loop } = (offer.loop ? addLoop(offer.loop) : saveAuto(offer.auto)) || {};

      if (error) return json(res, code, { error });
      made = loop || null;
    }

    habitOver(match[1] === 'never');
    return json(res, 200, { ok: true, loop: made });
  }

  if (req.method === 'POST' && path === '/api/loops/try') {
    // the composer's Run it once now: the loop as drawn, saved nowhere
    const body = await jsonBody(req);
    const { loop, error } = cleanLoop({ ...body.loop, id: undefined }, true);

    if (error) return json(res, 400, { error });
    if (loop.do === 'asker') return json(res, 400, { error: 'it runs only when a chat asks while you are away' });

    if (loop.do === 'goal') {
      return json(res, 400, { error: 'a loop with a goal is tried as itself: {loop, once: true}' });
    }

    return json(res, 200, { run: runSaid(startRun(loop, 'try')) });
  }

  if (req.method === 'GET' && (match = path.match(/^\/api\/loops\/keep\/([\w-]+)$/))) {
    // Keep it: a chat's own loop as a draft for the composer
    const session = sessions.get(match[1]);
    const draft = session && keepDraft(session);

    return draft ? json(res, 200, { draft }) : json(res, 404, { error: 'that chat has no loop of its own now' });
  }

  if (req.method === 'POST' && path === '/api/loops/offers') {
    // a chat ticked done with a loop of its own: Home asks, for a day, whether to keep it
    const body = await jsonBody(req);
    const session = sessions.get(String(body.session || ''));
    const draft = session && keepDraft(session);

    if (!draft) return json(res, 404, { error: 'that chat has no loop of its own now' });

    store.offers[session.id] = {
      at: new Date().toISOString(),
      title: String(body.title || draft.name).slice(0, 120),
      words: cronWords(draft.when.cron),
      draft,
    };

    saveStore();
    sayLoops();
    return json(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && (match = path.match(/^\/api\/loops\/offers\/([\w-]+)$/))) {
    delete store.offers[match[1]];
    saveStore();
    sayLoops();
    return json(res, 200, { ok: true });
  }

  if (req.method === 'PUT' && path === '/api/loops/rules') {
    const { rules, error } = cleanRules(await jsonBody(req), true);

    if (error) return json(res, 400, { error });
    const failed = saveSetup({ loopRules: { ...(setup.loopRules || {}), ...rules } });

    return failed ? json(res, failed.code, { error: failed.error }) : json(res, 200, loopsSummary());
  }

  if (
    (match = path.match(/^\/api\/loops\/runs\/(r[a-z0-9]+)$/)) ||
    (match = path.match(/^\/api\/loops\/runs\/(r[a-z0-9]+)\/(diff|seen|show|act)$/))
  ) {
    const run = runById(match[1]);

    if (!run) return json(res, 404, { error: 'no such run' });
    const what = match[2];

    if (req.method === 'GET' && !what) {
      return json(res, 200, { run: runSaid(run), out: run.out ? readKept(run.id, 'out', 64 * 1024) : null });
    }

    if (req.method === 'GET' && what === 'diff') return json(res, 200, { diff: readKept(run.id, 'diff', 2e6) || '' });

    if (req.method === 'POST' && what === 'seen') {
      // put away: no longer waiting on you, off Home — or both
      const body = await jsonBody(req);

      patchRun(run, {
        ...(body.waits === false && { waits: false }),
        ...(body.home === false && { home: false }),
        ...(body.waits === undefined && body.home === undefined && { waits: false, home: false }),
      });

      pushChat(run);
      sayLoops();
      return json(res, 200, { run: runSaid(run) });
    }

    if (req.method === 'POST' && what === 'show') {
      // Continue in a drawer: the run's chat on the list, for its resume
      if (!run.session) return json(res, 409, { error: 'this run started no claude' });
      if (!run.end) return json(res, 409, { error: 'it is still running' });
      patchRun(run, { shown: true, waits: false });
      pushChat(run);
      sayLoops();
      return json(res, 200, { session: run.session, cwd: run.cwd || null });
    }

    if (req.method === 'POST' && what === 'act') {
      // one of a sweep's items done, by your hand
      const body = await jsonBody(req);
      const item = Array.isArray(run.items) ? run.items[Number(body.item)] : null;

      if (!item) return json(res, 400, { error: 'expected {item}: one of the run’s' });
      if (item.done) return json(res, 409, { error: `${item.done} already` });

      try {
        item.done = await sweepAct(item);
      } catch (error) {
        return json(res, 409, {
          error: String(error.stderr || error.message)
            .trim()
            .split('\n')[0],
        });
      }

      patchRun(run, { items: run.items });
      sayLoops();
      return json(res, 200, { run: runSaid(run) });
    }

    return json(res, 405, { error: 'not this way' });
  }

  // what the board's own habits did, and what a standing yes sent: a loop's runs, by another name
  if (req.method === 'GET' && (match = path.match(/^\/api\/loops\/(looks|early|pickup|always-[\w-]+)\/runs$/))) {
    if (!loopById(match[1])) return json(res, 200, { runs: habitRunsSaid(match[1]) });
  }

  if (
    (match = path.match(/^\/api\/loops\/([a-z0-9-]+)$/)) ||
    (match = path.match(/^\/api\/loops\/([a-z0-9-]+)\/(run|resume|runs)$/))
  ) {
    const loop = loopById(match[1]);

    if (!loop) return json(res, 404, { error: 'no such loop' });
    const what = match[2];

    if (req.method === 'POST' && what === 'run') {
      if (loop.do === 'asker') return json(res, 400, { error: 'it runs only when a chat asks while you are away' });

      if (loop.do === 'goal') {
        if (noBox()) return json(res, 409, { error: noBox() });
        lookNow(loop);
        return json(res, 200, { ok: true });
      }

      if (loopsSummary().loops.find(one => one.id === loop.id)?.running) {
        return json(res, 409, { error: 'it is running' });
      }

      return json(res, 200, { run: runSaid(startRun(loop, 'hand')) });
    }

    if (req.method === 'GET' && what === 'runs') return json(res, 200, { runs: runsOf(loop.id).map(runSaid) });

    if (req.method === 'POST' && what === 'resume') {
      loopFresh(loop.id);
      sayLoops();
      return json(res, 200, { ok: true });
    }

    if (req.method === 'PUT' && !what) {
      const body = await jsonBody(req);
      const others = new Set(boardLoops().map(one => one.id));

      others.delete(loop.id);
      const { loop: changed, error } = cleanLoop({ ...loop, ...body, id: loop.id }, true, others);

      if (error) return json(res, 400, { error });

      if (changed.do === 'goal' ? changed.goal !== loop.goal : loop.do === 'goal') {
        return json(res, 400, { error: 'a loop keeps its kind: make another' });
      }

      if (loop.on && !changed.on) changed.offAt = new Date().toISOString();
      const failed = saveLoops(boardLoops().map(one => (one.id === loop.id ? changed : one)));

      if (failed) return json(res, failed.code, { error: failed.error });
      if (changed.on && !loop.on) {
        loopFresh(loop.id);
      } // turned on: nothing it missed is owed
      else markOf(loop.id).tryOne = undefined; // Try one round was of the loop as it was
      void outboxTick(); // what it may not send any more is a question at once
      return json(res, 200, { ok: true, loop: changed });
    }

    if (req.method === 'DELETE' && !what) {
      const failed = saveLoops(boardLoops().filter(one => one.id !== loop.id));

      if (failed) return json(res, failed.code, { error: failed.error });
      if (loop.do === 'goal') stopLoop(loop);
      if (loop.goal === 'env') await dropTrees(loop);
      forgetLoop(loop.id);
      sayLoops();
      return json(res, 200, { ok: true });
    }

    return json(res, 405, { error: 'not this way' });
  }

  return NEXT;
}
