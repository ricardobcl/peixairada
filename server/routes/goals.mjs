// Routes: the loops with a goal (2026-12-14) — a sentence read, a chat handed over, what a loop works on and its
// questions answered, its notes.
import { json, jsonBody, NEXT } from '../http.mjs';
import { loopById, sayLoops } from '../loops/engine.mjs';
import { noBox } from '../loops/goals/box.mjs';
import { answerItem, lookNow, roundsOf } from '../loops/goals/engine.mjs';
import { handBack, handOver } from '../loops/goals/handover.mjs';
import { goalOf, itemOf, patchItem } from '../loops/goals/items.mjs';
import { treeDiff } from '../loops/goals/mine.mjs';
import { draftSaid, understand } from '../loops/goals/read.mjs';
import { itemChats, saveStore } from '../loops/store.mjs';
import { trialOn } from '../state.mjs';

const firstLine = error =>
  String(error.stderr || error.message)
    .trim()
    .split('\n')[0]
    .slice(0, 300);

export const KINDS_OFF = 'loops with a goal are off: Settings › Experimental';

export async function goalRoutes(req, res, url, path) {
  let match;

  if (req.method === 'POST' && /^\/api\/loops\/(understand|handover)$/.test(path) && !trialOn('kinds')) {
    return json(res, 409, { error: KINDS_OFF });
  }

  if (req.method === 'POST' && path === '/api/loops/understand') {
    const body = await jsonBody(req);

    if (noBox()) return json(res, 409, { error: noBox() });

    // a draft of yours, its blanks filled by hand: said back, no claude asked
    if (body.draft && typeof body.draft === 'object') return json(res, 200, draftSaid(body.draft));
    if (typeof body.say !== 'string' || !body.say.trim()) return json(res, 400, { error: 'say what it should do' });

    try {
      return json(res, 200, await understand(body.say));
    } catch (error) {
      return json(res, 502, { error: `Claude did not read it: ${firstLine(error)}` });
    }
  }

  if (req.method === 'POST' && path === '/api/loops/handover') {
    const body = await jsonBody(req);
    const { code, error, ...given } = await handOver(body.session, body.url, body.effort);

    return error ? json(res, code, { error }) : json(res, 200, { ok: true, ...given });
  }

  if (req.method === 'DELETE' && (match = path.match(/^\/api\/loops\/handover\/([\w-]+)$/))) {
    return handBack(match[1]) ? json(res, 200, { ok: true }) : json(res, 404, { error: 'it waits for nothing' });
  }

  if (
    !(match = path.match(/^\/api\/loops\/([a-z0-9-]+)\/(look|notes)$/)) &&
    !(match = path.match(/^\/api\/loops\/([a-z0-9-]+)\/(items)\/([a-z0-9]+)$/)) &&
    !(match = path.match(/^\/api\/loops\/([a-z0-9-]+)\/(items)\/([a-z0-9]+)\/(answer|open|diff)$/))
  ) {
    return NEXT;
  }

  const [, loopId, what, itemId, act] = match;
  const loop = loopById(loopId);

  if (!loop || loop.do !== 'goal' || !trialOn('kinds')) return json(res, 404, { error: 'no such loop' });
  if (noBox() && (what === 'look' || act === 'answer')) return json(res, 409, { error: noBox() });

  if (req.method === 'POST' && what === 'look') {
    lookNow(loop);
    return json(res, 200, { ok: true });
  }

  if (req.method === 'PUT' && what === 'notes') {
    const { notes } = await jsonBody(req);

    if (!Array.isArray(notes)) return json(res, 400, { error: 'expected {notes}' });
    const goal = goalOf(loop.id);
    const had = new Map(goal.notes.map(note => [note.id, note]));

    goal.notes = notes
      .filter(note => typeof note?.text === 'string' && note.text.trim())
      .slice(0, 40)
      .map((note, index) => ({
        id: had.has(note.id) ? note.id : `n${Date.now().toString(36)}${index}`,
        text: note.text.trim().slice(0, 400),
        at: had.get(note.id)?.at || new Date().toISOString(),
      }));

    saveStore();
    sayLoops();
    return json(res, 200, { notes: goal.notes });
  }

  const item = what === 'items' && itemId && itemOf(loop.id, itemId);

  if (!item) return json(res, 404, { error: 'the loop has no such thing' });
  if (req.method === 'GET' && !act) return json(res, 200, { rounds: roundsOf(loop.id, item.id) });

  if (req.method === 'GET' && act === 'diff') {
    const diff = await treeDiff(item);

    return json(res, 200, { diff: diff.slice(0, 2e6) });
  }

  if (req.method === 'POST' && act === 'answer') {
    try {
      await answerItem(loop, item, await jsonBody(req));
      return json(res, 200, { ok: true, item: { id: item.id, state: item.state, said: item.said } });
    } catch (error) {
      return json(res, 409, { error: firstLine(error) });
    }
  }

  if (req.method === 'POST' && act === 'open') {
    // its chat, for you to read or go on in: on the list till the loop's next round
    if (!item.session || !itemChats.has(item.session)) return json(res, 409, { error: 'no round has begun on it' });
    if (item.run) return json(res, 409, { error: 'a round is at work in it' });
    patchItem(loop.id, item, { shown: true });
    sayLoops();
    return json(res, 200, { session: item.session, cwd: item.cwd || null });
  }

  return json(res, 405, { error: 'not this way' });
}
