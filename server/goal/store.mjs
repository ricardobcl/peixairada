// The goals as the board keeps them (2026-12-29): a row each in its database, whole. One belongs to the board and not to
// its chat, which may be cleared, compacted or closed. A chat is in one goal at a time, as its main chat or as a part.
import { randomUUID } from 'node:crypto';
import { dbOpen, dbWhyNot, migrate, stmt } from '../db.mjs';
import { trialOn } from '../state.mjs';
import { WIDTH } from './model.mjs';

/** @typedef {import('./model.mjs').Goal} Goal @typedef {import('./model.mjs').Part} Part */

const STEPS = ['CREATE TABLE goals (id TEXT PRIMARY KEY, doc TEXT NOT NULL, at INTEGER NOT NULL)'];
const OVER_MS = 60 * 86_400_000; // one that ended is kept two months

/** @type {Map<string, Goal>} */
export const goals = new Map();

/** From the boot, once the database is open, before the transcripts: a chat is known for a part as it is read. */
export function initGoals(now = Date.now()) {
  if (!migrate('goals', STEPS)) return;

  for (const { id, doc } of stmt('SELECT id, doc FROM goals').all()) {
    try {
      const goal = JSON.parse(doc);

      if (!goal.over) goals.set(id, goal);
      else if (now - Date.parse(goal.over.at) > OVER_MS) stmt('DELETE FROM goals WHERE id = ?').run(id);
    } catch (error) {
      console.error(`[peixairada] goal ${id} does not read: ${error.message}`); // the others do
    }
  }
}

/** Why no goal can be kept, or ''. */
export const goalsWhyNot = () =>
  !trialOn('goals')
    ? 'goals are off: Settings › Experimental'
    : dbOpen()
      ? ''
      : `the board has no database: ${dbWhyNot()}`;

/** @param {Goal} goal */
export function saveGoal(goal) {
  if (!dbOpen()) return;

  stmt(
    'INSERT INTO goals (id, doc, at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET doc = excluded.doc, at = excluded.at',
  ).run(goal.id, JSON.stringify(goal), Date.now());
}

/** @returns {Goal} */
export function newGoal(chat, { aim, doneWhen, at }) {
  const goal = {
    ...{ id: randomUUID(), chat, aim, doneWhen, at, planAt: at, width: WIDTH },
    ...{ parts: [], decisions: [], moves: [], owed: [], lookedAt: at, since: null, over: null },
  };

  goals.set(goal.id, goal);
  return goal;
}

/** None while they are off: kept as they stood, for when they are on again. */
export const openGoals = () => (trialOn('goals') ? [...goals.values()].filter(goal => !goal.over) : []);

/** The goal a chat is in now, and its part of it, null for the main chat. @returns {{ goal: Goal, part: Part | null } | null} */
export function goalOf(chat) {
  for (const goal of openGoals()) {
    if (goal.chat === chat) return { goal, part: null };
    const part = goal.parts.find(one => one.chat === chat && one.st === 'on');

    if (part) return { goal, part };
  }

  return null;
}
