// A loop that is a chat which comes back (2026-12-27; land: 'chat'): each run is the next message of one chat, so
// Monday's answer stands above last Monday's, and is answered there. The first run begins it, named for its loop; one
// deleted or done for good since, or whose folder is gone, is begun anew. What is typed is marked as the board's, as a wake-up of the chat's own is
// (wakes-kept.mjs). The chat is one that keeps going, by its loop's clock (keep/keeps.mjs): Stop there switches the loop off.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { SCRATCH_DIR } from '../env.mjs';
import { keepLoop } from '../keep/keeps.mjs';
import { placeholder } from '../links.mjs';
import { forgotten, isRemoved, saveState, sessions, titles } from '../state.mjs';
import { homeOf, statusOf } from '../sessions.mjs';
import { cannotSay, drawerOf, sayTo } from '../terminals/say.mjs';
import { spawnTerm } from '../terminals/spawn.mjs';
import { wakeText } from '../wakes-kept.mjs';
import { markOf, saveStore } from './store.mjs';

/** The loop's chat, or null where the next run begins one. */
function chatOf(loop) {
  const chat = sessions.get(markOf(loop.id).chat);

  return chat && !isRemoved(chat) && !forgotten(chat) && existsSync(homeOf(chat) || '') ? chat : null;
}

/** What its chat is at: a run is owed till that is over. Null for a loop with no chat, or one free to be told. */
export function chatHold(loop) {
  const chat = loop.land === 'chat' && chatOf(loop);

  if (!chat?.alive) return null;
  if (statusOf(chat) === 'needs-input') return { why: 'chat', said: 'its chat asks you something first' };
  return statusOf(chat) === 'working' ? { why: 'chat', said: 'its chat is still at work' } : null;
}

/** Said in the loop's chat: `{ chat }`, or why not; `later` for a chat that takes no words now and has none of these.
 *  @returns {Promise<{ chat?: string, error?: string | null, later?: boolean }>} */
async function sayInChat(loop, words) {
  const mark = markOf(loop.id);
  const chat = chatOf(loop);
  const text = wakeText(words, Date.now());

  if (chat) {
    const no = cannotSay(chat);

    if (no) return { error: no, later: true };
    const runs = !!drawerOf(chat); // else it is resumed with them, and one that cannot be is a run that failed

    keepLoop(chat, loop);
    const { error } = await sayTo(chat, text);

    return error ? { error, later: runs && !error.includes('not sent') } : { chat: chat.id };
  }

  const cwd = loop.cwd || SCRATCH_DIR;
  const id = randomUUID();

  if (cwd === SCRATCH_DIR) mkdirSync(cwd, { recursive: true });
  const session = placeholder(id, cwd);
  const spawned = await spawnTerm({ cwd, prompt: text, newId: id });

  if (spawned.code !== 201) {
    sessions.delete(id);
    return { error: spawned.error || 'no chat could be started' };
  }

  titles[id] = loop.name;
  mark.chat = id;
  saveStore();
  saveState();
  keepLoop(session, loop);
  return { chat: id };
}

/** One such run: the board's words into the chat, which answers there. */
export async function runInChat(loop, words) {
  const { chat, error, later } = await sayInChat(loop, words);

  return chat
    ? { ok: true, found: true, said: 'Said in its chat', chat }
    : { ok: false, found: false, error: `not said in its chat: ${error}`, ...(later && { later: error }) };
}

const listed = (head, rows) => (rows.length ? `${head}:\n${rows.map(row => `- ${row}`).join('\n')}` : '');

/** The morning's brief as words: what the board knows, for a short answer that looks nothing up. */
export function briefWords({ merged, round, asking, usage }) {
  return [
    'Morning catch, from what the board has.',
    listed(
      'Merged since the last one',
      merged.map(pr => `${pr.ref} ${pr.title}`.trim()),
    ),
    listed(
      'At my move',
      round.map(pr => `${pr.ref} ${pr.title}${pr.why ? ` (${pr.why})` : ''}`),
    ),
    listed(
      'Chats that ask me something',
      asking.map(one => `${one.title}${one.project ? ` (${one.project})` : ''}`),
    ),
    usage ? `${usage.left}% of the week’s plan is left.` : '',
    'In five short lines at most: what I should do first, and why. Look nothing up unless I ask.',
  ]
    .filter(Boolean)
    .join('\n\n');
}
