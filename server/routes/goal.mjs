// Routes: a goal and its parts (2026-12-29, server/goal/): your presses on its sheet. What a Claude does to one goes by the
// tools it is lent (goal/tools.mjs), never here.
import { json, jsonBody, NEXT } from '../http.mjs';
import { nameOf } from '../sessions.mjs';
import { sessions } from '../state.mjs';
import { cannotSay, sayTo } from '../terminals/say.mjs';
import {
  beginGoal,
  endGoal,
  goalSaid,
  lookedAt,
  pressPart,
  reachSeen,
  setWidth,
  startPlan,
  takeChat,
  tellDecision,
  tellTaken,
} from '../goal/engine.mjs';
import { partOf } from '../goal/model.mjs';
import { goals, goalsWhyNot } from '../goal/store.mjs';

const numbers = list => (Array.isArray(list) ? list.filter(Number.isInteger) : []);

// a Start is for the plan as it was drawn (`planAt`), and begins no other
const CHANGED = 'the plan changed meanwhile, and nothing was started: read it, and press again';

/** @type {Record<string, (goal: import('../goal/model.mjs').Goal, body: any) => any>} each answers why it did not, or nothing */
const PRESSES = {
  look: goal => lookedAt(goal),
  seen: goal => reachSeen(goal),
  start: (goal, { cut, planAt }) => (planAt === goal.planAt ? startPlan(goal, numbers(cut)) : CHANGED),
  width: (goal, { width }) => setWidth(goal, width),
  over: goal => endGoal(goal),
  async part(goal, { n, does, planAt }) {
    const part = partOf(goal, n);

    if (!part) return 'there is no such part';
    if (does === 'start' && planAt !== goal.planAt) return CHANGED;
    return does === 'tell' ? tellTaken(goal, part) : pressPart(goal, part, does);
  },
  async take(goal, { chat }) {
    const session = sessions.get(chat);

    if (!session?.file) return 'nothing in it yet';
    if (chat === goal.chat) return 'it holds the goal';
    return takeChat(goal, session, nameOf(session) || session.lastPrompt || 'A chat');
  },
  async tell(goal, { decision }) {
    const one = goal.decisions.find(known => known.n === decision);

    if (!one) return 'there is no such decision';
    return (await tellDecision(goal, one)).join('; ');
  },
  async say(goal, { n, text }) {
    // your own words, to the main chat (0) or to a part's
    const session = sessions.get(n ? partOf(goal, n)?.chat : goal.chat);

    if (!session) return 'its chat is gone';
    if (typeof text !== 'string' || !text.trim()) return 'say something';
    return cannotSay(session) || (await sayTo(session, text.slice(0, 20_000), { lands: true })).error;
  },
};

export async function goalRoutes(req, res, url, path) {
  const begins = req.method === 'POST' && path.match(/^\/api\/sessions\/([\w-]+)\/goal$/);

  // your press for the words that begin one: typed into the chat, whose Claude lays out what is still open in it
  if (begins) {
    const session = sessions.get(begins[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const why = cannotSay(session) || (await beginGoal(session));

    return why ? json(res, 409, { error: `not asked: ${why}` }) : json(res, 200, { ok: true });
  }

  const match = path.match(/^\/api\/goal\/([\w-]+)\/(\w+)$/);

  if (req.method !== 'POST' || !match) return NEXT;
  const goal = goals.get(match[1]);
  const press = Object.hasOwn(PRESSES, match[2]) ? PRESSES[match[2]] : null;

  if (!press) return NEXT;
  if (goalsWhyNot()) return json(res, 409, { error: goalsWhyNot() });
  if (!goal || goal.over) return json(res, 404, { error: 'there is no such goal, or it has ended' });
  const why = await press(goal, await jsonBody(req));

  return why ? json(res, 409, { error: why }) : json(res, 200, { ok: true, goal: goal.over ? null : goalSaid(goal) });
}
