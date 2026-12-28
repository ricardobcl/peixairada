// What a goal loop works on (2026-12-14): its items — a PR, a branch, an error, a thread — with where each stands, and
// what the loop was told: its notes, and what you dropped. Kept in loops.json beside the runs (store.goals).
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { sessions } from '../../state.mjs';
import { schedulePush } from '../../sse.mjs';
import { itemChats, LOOPS_DIR, saveStore, store } from '../store.mjs';

/** Where an item stands: it asks you, a round is at work or next in line, it waits on someone else, it is done, or it
 *  is left alone. In the order the page says them. */
export const STATES = ['ask', 'work', 'wait', 'done', 'off'];

/** @typedef {{ id: string, where?: string, text?: string, resolve?: boolean, edit?: boolean }} Point
 *  a thing the question would send or do: its exact text, where it goes */
/** @typedef {{ k: string, t: string, main?: boolean }} Choice */
/** @typedef {{ kind: string, q: string, choices: Choice[], points?: Point[], body?: string, more?: string,
 *    dropped?: string[], diff?: boolean, event?: string, send?: object }} Ask */
/** @typedef {{ id: string, key: string, title: string, sub?: string, url?: string, state: string, said: string, at: string,
 *    made: string, round: number, session?: string, cwd?: string, tree?: string, branch?: string, shown?: boolean,
 *    ask?: Ask | null, next?: { why: string, tell: string } | null, saw?: Record<string, unknown>, left?: boolean,
 *    run?: string, hold?: string | null, news?: { at: number, why: string[], head?: string | null } | null, data?: Record<string, any>,
 *    author?: string, pile?: number, out?: { at: number, goes: number, hold: number, rule: string | null, sending?: boolean } | null }} Item
 *    `out`: it goes without you then, unless stopped (outbox.mjs); `pile`: how many PRs its review was asked with, itself one */
/** @typedef {{ id: string, text: string, at: string }} Note */
/** @typedef {{ items: Item[], notes: Note[], drops: string[], since: string, lookedAt?: string, readTo?: string,
 *    lookSaid?: string, lookError?: string | null, looking?: boolean, ended?: string,
 *    chat?: { session: string, cwd: string } | null }} Goal `readTo`: when the last look that worked began */

const DROPS_KEPT = 30;
const NOTES_KEPT = 40;
const OVER_MS = 14 * 86_400_000; // a thing done or left alone is let go this long after
const DONE_KEPT = 60;

const newId = head => `${head}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A loop's goal as kept, begun when it has none. */
export function goalOf(loopId) {
  return (store.goals[loopId] ||= { items: [], notes: [], drops: [], since: new Date().toISOString() });
}

export const itemsOf = loopId => goalOf(loopId).items;
export const itemOf = (loopId, itemId) => itemsOf(loopId).find(item => item.id === itemId) || null;
export const itemByKey = (loopId, key) => itemsOf(loopId).find(item => item.key === key) || null;

/** Where an item's files go: what a round writes for the board to send, its own clones and trees. */
export const workDir = item => join(LOOPS_DIR, 'work', item.id);

/** Something new to work on: at work at once unless told otherwise. */
export function addItem(loopId, fields) {
  const now = new Date().toISOString();

  /** @type {Item} */
  const item = { id: newId('i'), state: 'wait', said: '', at: now, made: now, round: 0, key: '', title: '', ...fields };

  itemsOf(loopId).push(item);
  if (item.session) itemChats.set(item.session, { loop: loopId, item });
  saveStore();
  return item;
}

/** An item changed: `at` moves with its state or what it says. */
export function patchItem(loopId, item, patch) {
  if (('state' in patch && patch.state !== item.state) || ('said' in patch && patch.said !== item.said)) {
    item.at = new Date().toISOString();
  }

  const had = item.session;

  Object.assign(item, patch);
  if (patch.state && patch.state !== 'ask') item.ask = item.out = null;
  if (patch.state && patch.state !== 'work') item.next = null;

  if (item.session) itemChats.set(item.session, { loop: loopId, item });

  if (had && had !== item.session) {
    itemChats.delete(had);
    if (!item.shown) store.gone[had] = item.title; // an earlier day's chat stays out of sight
  }

  if ('shown' in patch || had !== item.session) pushChat(item);
  saveStore();
  return item;
}

/** An item's chat said again to every page: off the list now, or on it. */
export function pushChat(item) {
  const session = item.session && sessions.get(item.session);

  if (session) schedulePush(session);
}

/** A round is wanted: why, and what its claude is told of it. */
export function queueRound(loopId, item, why, tell, said = '') {
  return patchItem(loopId, item, { state: 'work', next: { why, tell }, news: null, ...(said && { said }) });
}

/** What a loop was told to remember: yours, or written down by a round from your answers. No two the same. */
export function addNotes(loopId, texts) {
  const goal = goalOf(loopId);

  for (const text of texts) {
    const said = String(text || '')
      .trim()
      .slice(0, 400);

    if (!said || goal.notes.some(note => note.text.toLowerCase() === said.toLowerCase())) continue;
    goal.notes.push({ id: newId('n'), text: said, at: new Date().toISOString() });
  }

  goal.notes.splice(0, Math.max(0, goal.notes.length - NOTES_KEPT));
  saveStore();
}

/** What you dropped from a question, for the rounds after to see a kind in. */
export function addDrops(loopId, texts) {
  const goal = goalOf(loopId);

  goal.drops.push(...texts.map(text => String(text).slice(0, 300)));
  goal.drops.splice(0, Math.max(0, goal.drops.length - DROPS_KEPT));
  saveStore();
}

/** An item let go: its files with it, its chat still off the list. */
function letGo(item) {
  if (item.session && !item.shown) store.gone[item.session] = item.title;
  itemChats.delete(item.session);
  rmSync(workDir(item), { recursive: true, force: true });
}

/** What has been over for two weeks goes, and the oldest past DONE_KEPT: asked of every loop once a day or so. */
export function pruneItems(loopId, now = Date.now()) {
  const goal = goalOf(loopId);
  const over = goal.items.filter(item => item.state === 'done' || item.state === 'off');

  const spare = new Set(
    over.sort((left, right) => left.at.localeCompare(right.at)).slice(0, Math.max(0, over.length - DONE_KEPT)),
  );

  for (const item of over) if (now - Date.parse(item.at) > OVER_MS && !item.left) spare.add(item);
  if (!spare.size) return;
  for (const item of spare) letGo(item);
  goal.items = goal.items.filter(item => !spare.has(item));
  saveStore();
}

/** An item's files that only its rounds needed, once it is over. */
export const clearWork = item => rmSync(workDir(item), { recursive: true, force: true });
