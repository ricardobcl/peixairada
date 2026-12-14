// Routes: the loops with a goal (2026-12-14) — a sentence read, a chat handed over, what a loop works on and its
// questions answered, its notes.
import { json, jsonBody, NEXT } from '../http.mjs';
import { schedulePush } from '../sse.mjs';
import { sessions } from '../state.mjs';
import { statusOf } from '../sessions.mjs';
import { endClaude } from '../terminals/terms.mjs';
import { loadRegistry } from '../registry.mjs';
import { boardLoops, loopById, loopFresh, sayLoops } from '../loops/engine.mjs';
import { answerItem, goalTick, lookNow, roundsOf } from '../loops/goals/engine.mjs';
import { goalOf, itemOf, patchItem } from '../loops/goals/items.mjs';
import { prParts, reviews } from '../loops/goals/kinds.mjs';
import { treeDiff } from '../loops/goals/mine.mjs';
import { understand } from '../loops/goals/read.mjs';
import { takePr } from '../loops/goals/reviews.mjs';
import { cleanLoop } from '../loops/model.mjs';
import { itemChats, runOfChat, saveStore } from '../loops/store.mjs';
import { saveLoops } from './loops.mjs';

const firstLine = error =>
  String(error.stderr || error.message)
    .trim()
    .split('\n')[0]
    .slice(0, 300);

/** A chat given to a loop: its claude ended where it runs, and the PR it was about kept at in that same chat. */
async function handOver(res, body) {
  const session = sessions.get(String(body.session || ''));
  const pr = prParts(body.url);

  if (!session) return json(res, 404, { error: 'unknown session' });
  if (!pr) return json(res, 400, { error: 'which PR? Give its address' });
  if (runOfChat(session.id)) return json(res, 409, { error: 'it is a loop’s chat already' });

  const taken = boardLoops().find(
    loop => reviews(loop) && goalOf(loop.id).items.some(item => item.url === pr.url && item.state !== 'done'),
  );

  if (taken) return json(res, 409, { error: `${pr.label} is ${taken.name}’s already` });

  if (session.alive && statusOf(session) !== 'ready') {
    return json(res, 409, { error: 'it is in the middle of something: hand it over once it is done' });
  }

  const { loop, error } = cleanLoop(
    { name: '', do: 'goal', goal: 'pr', args: { url: pr.url, effort: body.effort }, made: new Date().toISOString() },
    true,
    new Set(boardLoops().map(one => one.id)),
  );

  if (error) return json(res, 400, { error });
  const cwd = session.live?.cwd || session.cwd;

  for (const entry of session.alive ? [session.live, ...session.rivals] : []) {
    const ended = await endClaude(entry);

    if (!ended.ok) return json(res, ended.code, { error: ended.error });
  }

  loadRegistry();
  const failed = saveLoops([...boardLoops(), loop]);

  if (failed) return json(res, failed.code, { error: failed.error });
  loopFresh(loop.id);

  const item = takePr(loop, pr.url, { session: session.id, cwd, data: { begun: true } }, 'Taken over from your chat.');

  item.next.tell = `From here on this chat is a loop's: you work in rounds, and nobody answers in between. The goal: ${pr.url}, reviewed until it is ready to approve. Go on from what was said here so far, and do this round.`;
  saveStore();
  schedulePush(session);
  goalTick(loop);
  return json(res, 200, { ok: true, loop });
}

export async function goalRoutes(req, res, url, path) {
  let match;

  if (req.method === 'POST' && path === '/api/loops/understand') {
    const body = await jsonBody(req);

    if (typeof body.say !== 'string' || !body.say.trim()) return json(res, 400, { error: 'say what it should do' });

    try {
      return json(res, 200, await understand(body.say));
    } catch (error) {
      return json(res, 502, { error: `Claude did not read it: ${firstLine(error)}` });
    }
  }

  if (req.method === 'POST' && path === '/api/loops/handover') return handOver(res, await jsonBody(req));

  if (
    !(match = path.match(/^\/api\/loops\/([a-z0-9-]+)\/(look|notes)$/)) &&
    !(match = path.match(/^\/api\/loops\/([a-z0-9-]+)\/(items)\/([a-z0-9]+)$/)) &&
    !(match = path.match(/^\/api\/loops\/([a-z0-9-]+)\/(items)\/([a-z0-9]+)\/(answer|open|diff)$/))
  ) {
    return NEXT;
  }

  const [, loopId, what, itemId, act] = match;
  const loop = loopById(loopId);

  if (!loop || loop.do !== 'goal') return json(res, 404, { error: 'no such loop' });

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
