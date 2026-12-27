// The board's own words into a chat (2026-12-23): typed into the drawer it runs in, or given to a claude resumed for
// them. Never into a claude that is not this board's, nor over a draft of yours, nor into a dialog (typeAlone).
import { existsSync } from 'node:fs';
import { homeOf } from '../sessions.mjs';
import { pidAlive } from '../registry.mjs';
import { sessions } from '../state.mjs';
import { promptIn } from './draft.mjs';
import { typeAlone } from './socket.mjs';
import { spawnOnce, spawnTerm } from './spawn.mjs';
import { termOf, terms } from './terms.mjs';
import { forClaude } from './typable.mjs';

/** The drawer its claude runs in, if one does. */
export const drawerOf = session => {
  const term = termOf(session);

  return term && term.exited === null ? term : null;
};

/** Whether a claude has the chat now: `alive` is the registry's last word, seconds old once a drawer has ended. */
const held = session => session.alive && [session.live, ...(session.rivals || [])].some(entry => pidAlive(entry?.pid));

/** Why the board cannot type into it, for good or till you do something, or null. */
export function cannotSay(session) {
  const term = drawerOf(session);

  if (!term && held(session)) {
    return session.live?.entrypoint === 'claude-vscode' ? 'it runs in VS Code' : 'it runs outside the board';
  }

  return term || existsSync(homeOf(session) || '') ? null : 'its folder is gone';
}

const STARTS_MS = 20_000; // what a claude has to draw its prompt
const ENDS_MS = 10_000; // what one told to end has for it
// opened with words for this chat, not for the one a /clear left: its record says so to the next server too
const withWords = (term, id) => !!term.args?.includes('--') && !clearedInto(term, id);

const clearedInto = ({ args }, id) =>
  ['--session-id', '--resume'].some(flag => args.includes(flag)) && !args.includes(id);

/** Whether the chat heard anything since `at`: a word of yours, one of the board's, which moves no lastUserAt, or a reply. */
const heardSince = ({ lastUserAt, typed, look, lastReplyAt }, at) =>
  [lastUserAt, typed?.at, look?.at, lastReplyAt].some(one => one > at);

/** A drawer whose claude is starting, waited for till its prompt is drawn: why no words go into it, or null. One opened
 *  with other words, not in the chat yet, takes none: those answered what these were for. */
async function comesUp(session, term) {
  const starting = () => term.exited === null && Date.now() - Date.parse(term.startedAt) < STARTS_MS;

  if (starting() && withWords(term, session.id) && !heardSince(sessions.get(session.id) || session, term.startedAt)) {
    return 'it was given another answer just now';
  }

  while (starting() && (await promptIn(term)) === null) await new Promise(resolve => setTimeout(resolve, 150));
  return term.exited === null ? null : 'its claude has ended';
}

/** Whether the words a claude was started with are in the chat: why they never will be, or null once they are. Null too
 *  when STARTS_MS passed: it is up, and asks something of its own first. */
async function landed(session, term) {
  const had = session.lastUserAt || '';

  for (const until = Date.now() + STARTS_MS; Date.now() < until;) {
    if ((sessions.get(session.id)?.lastUserAt || '') > had) return null;
    if (term.exited !== null) return 'its claude ended as it started';
    await new Promise(resolve => setTimeout(resolve, 150));
  }

  return null;
}

/** Words typed into the chat, in its drawer or in one it is resumed in: `{ error }` for why they did not go, else
 *  `{ term }`, the id of the drawer opened for them. `lands`: answered once the chat has them, for a press of yours that
 *  says so. @returns {Promise<{ error?: string | null, term?: string }>} */
export async function sayTo(session, text, { lands = false } = {}) {
  let term = drawerOf(session);

  // its chat just ticked done: typed there, the words would end with it
  for (const from = Date.now(); term?.ending && Date.now() - from < ENDS_MS; term = drawerOf(session)) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  const no = cannotSay(session); // asked again: a background session runs on when the drawer attached to it ends

  if (no) return { error: no };

  if (!term) {
    let mine = false; // else a drawer opening already, for you or for other words: these are not its first

    const spawned = await spawnOnce(`${session.id}:claude`, () => {
      mine = true;
      return spawnTerm({ cwd: homeOf(session), sessionId: session.id, prompt: text });
    });

    if (spawned.code !== 201) return { error: spawned.error || 'it could not be resumed' };
    term = terms.get(spawned.terminal.id);

    if (mine) {
      return { term: spawned.terminal.id, error: lands && term ? await landed(session, term) : null };
    }

    if (!term) return { error: 'its claude has ended' };
  }

  return { error: (await comesUp(session, term)) || (await typeAlone(term, forClaude(text), true)) };
}
