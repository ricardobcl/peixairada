// Routes: the status bar's fish (2026-12-24) — what a page said of who waits on you, and your talk with it.
import { askFish, sendProposed, startOver, stopAsking, talkSaid } from '../fish/talk.mjs';
import { fishOn, fishSaid } from '../fish/waits.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import { trialOn } from '../state.mjs';

export async function fishRoutes(req, res, url, path) {
  if (!path.startsWith('/api/fish/')) return NEXT;
  if (!fishOn()) return json(res, 409, { error: 'the fish is off: Settings › General' });

  if (path !== '/api/fish/said' && !trialOn('talk')) {
    return json(res, 409, { error: 'the talk with the fish is off: Settings › Experimental' });
  }

  if (req.method === 'GET' && path === '/api/fish/talk') return json(res, 200, talkSaid());
  if (req.method !== 'POST') return json(res, 405, { error: 'not this way' });

  const answer = (error, code = 409) =>
    error ? json(res, code, { error }) : json(res, 200, { ok: true, ...talkSaid() });

  if (path === '/api/fish/said') {
    const { keys } = await jsonBody(req);

    if (!Array.isArray(keys)) return json(res, 400, { error: 'expected {keys: [key]}' });
    fishSaid(keys.filter(key => typeof key === 'string').slice(0, 200));
    return json(res, 200, { ok: true });
  }

  if (path === '/api/fish/ask') {
    const { text, page } = await jsonBody(req);

    return answer(askFish(text, page));
  }

  if (path === '/api/fish/stop') return answer(await stopAsking());
  if (path === '/api/fish/over') return answer(startOver((await jsonBody(req)).undo === true));

  if (path === '/api/fish/send') {
    const { id, drop, seen } = await jsonBody(req);
    const { error, now, chat } = await sendProposed(id, drop === true, seen || undefined);

    return error ? json(res, 409, { error, now }) : json(res, 200, { chat, ...talkSaid() });
  }

  return json(res, 404, { error: 'no such thing' });
}
