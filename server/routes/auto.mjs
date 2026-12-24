// Routes: what the board does by itself (2026-12-23) — each habit's switch and words, the setup's `auto`; your standing
// yeses, and the outbox they send by.
import { alwaysOf, autoOf, cleanAuto, cleanRule } from '../auto.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import { boardLoops } from '../loops/engine.mjs';
import { backAll, newRule, ruleOff, sendNow, stopOut } from '../loops/outbox.mjs';
import { forgetLoop } from '../loops/store.mjs';
import { actOnPaste, pasted } from '../paste.mjs';
import { boardConfig, setup } from '../setup.mjs';
import { backChats, sendStanding, standingAt, stopStanding } from '../standing.mjs';
import { saveLoops, saveSetup } from './loops.mjs';

const keepAlways = always => saveSetup({ auto: { ...setup.auto, always } });
const said = error => String(error.message).trim().split('\n')[0].slice(0, 400);

/** Your standing yeses: one given, one changed or switched, one taken back. */
async function alwaysRoute(req, res, id) {
  if (req.method === 'POST' && !id) {
    const { rule, error } = cleanRule(await jsonBody(req));

    if (error) return json(res, 400, { error });

    const others = alwaysOf(setup).filter(
      had => had.what !== rule.what || had.where !== rule.where || !!had.chats !== !!rule.chats,
    );

    const made = newRule(rule);
    const failed = keepAlways([...others, made]);

    return failed ? json(res, failed.code, { error: failed.error }) : json(res, 200, { rule: made });
  }

  if (req.method === 'PUT' && id) {
    const had = alwaysOf(setup).find(rule => rule.id === id);

    if (!had) return json(res, 404, { error: 'no such yes' });
    const { rule, error } = cleanRule({ ...had, ...(await jsonBody(req)), id, since: had.since });

    if (error) return json(res, 400, { error });
    const kept = rule.on === false && had.on !== false ? ruleOff(rule) : rule;
    const failed = keepAlways(alwaysOf(setup).map(one => (one.id === id ? kept : one)));

    if (failed) return json(res, failed.code, { error: failed.error });
    backAll(id); // what waits went by the yes as it was: it asks
    backChats(id);
    return json(res, 200, { rule: kept });
  }

  if (req.method !== 'DELETE') return json(res, 405, { error: 'not this way' });
  const left = alwaysOf(setup).filter(rule => rule.id !== id);

  if (left.length === alwaysOf(setup).length) return json(res, 404, { error: 'no such yes' });
  const failed = keepAlways(left);

  if (failed) return json(res, failed.code, { error: failed.error });
  backAll(id);
  backChats(id);
  forgetLoop(id);
  return json(res, 200, { ok: true });
}

/** A thing in the outbox: sent now, or stopped, and its kind asks again. */
async function outboxRoute(req, res, id, act) {
  if (req.method !== 'POST') return json(res, 405, { error: 'not this way' });

  try {
    if (await actOnPaste(id, act)) return json(res, 200, { ok: true });

    const chat = standingAt(id); // a chat's own question, answered by a standing yes

    if (act === 'send') await (chat ? sendStanding(id) : sendNow(id));
    else {
      const { always, loop } = chat ? stopStanding(id) : stopOut(id);

      const failed = always
        ? keepAlways(always)
        : saveLoops(boardLoops().map(one => (one.id === loop.id ? loop : one)));

      if (failed) return json(res, failed.code, { error: failed.error });
    }

    return json(res, 200, { ok: true });
  } catch (error) {
    return json(res, 409, { error: said(error) });
  }
}

export async function autoRoutes(req, res, url, path) {
  let match;

  if (path === '/api/always') return alwaysRoute(req, res, '');
  if ((match = path.match(/^\/api\/always\/([\w-]+)$/))) return alwaysRoute(req, res, match[1]);

  if ((match = path.match(/^\/api\/outbox\/([a-z0-9]+)\/(send|stop)$/))) {
    return outboxRoute(req, res, match[1], match[2]);
  }

  // a link pasted on the list: `{ id }` on its way, `{ desk }` a PR Claude has already
  if (path === '/api/paste') {
    if (req.method !== 'POST') return json(res, 405, { error: 'not this way' });
    const { text, cwd } = await jsonBody(req);

    try {
      const sent = await pasted(text, typeof cwd === 'string' ? cwd : '');

      return sent
        ? json(res, 200, sent)
        : json(res, 400, { error: 'expected {text}: a PR’s link or a Slack thread’s' });
    } catch (failed) {
      return json(res, 409, { error: said(failed) });
    }
  }

  if (path !== '/api/auto') return NEXT;
  if (req.method !== 'PUT') return json(res, 405, { error: 'not this way' });
  const { auto, error } = cleanAuto(await jsonBody(req), true);

  if (error) return json(res, 400, { error });
  if (auto.always) return json(res, 400, { error: 'a standing yes is given at /api/always' });

  // what is asked of you from now on is read early, never what was there
  if (auto.early) {
    delete auto.early.since;
    if (auto.early.on && !setup.auto?.early?.on) auto.early.since = new Date().toISOString();
  }

  for (const name of ['looks', 'early', 'pickup']) {
    if (!auto[name] || !('on' in auto[name])) continue;
    const was = autoOf(setup)[name];

    // since when it is off, for its sentence in Loops
    auto[name].offAt = auto[name].on ? undefined : was.on ? new Date().toISOString() : was.offAt;
  }

  const kept = { ...setup.auto };

  for (const [name, value] of Object.entries(auto)) {
    kept[name] = Array.isArray(value) ? value : { ...kept[name], ...value };
  }

  const failed = saveSetup({ auto: kept });

  return failed ? json(res, failed.code, { error: failed.error }) : json(res, 200, { auto: boardConfig().auto });
}
