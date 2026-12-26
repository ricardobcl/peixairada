// The board's own words into a chat (2026-12-23): typed into the drawer it runs in, or given to a claude resumed for
// them. Never into a claude that is not this board's, nor over a draft of yours, nor into a dialog (typeAlone).
import { existsSync } from 'node:fs';
import { homeOf } from '../sessions.mjs';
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

/** Why the board cannot type into it, for good or till you do something, or null. */
export function cannotSay(session) {
  const term = drawerOf(session);

  if (session.alive && !term) {
    return session.live?.entrypoint === 'claude-vscode' ? 'it runs in VS Code' : 'it runs outside the board';
  }

  return term || existsSync(homeOf(session) || '') ? null : 'its folder is gone';
}

const STARTS_MS = 20_000; // what a claude has to draw its prompt
const given = new WeakSet(); // the drawers opened with words for the chat

/** A drawer whose claude is starting, waited for till its prompt is drawn: why no words go into it, or null. One opened
 *  with other words, not in the chat yet, takes none: those answered what these were for. */
async function comesUp(session, term) {
  const starting = () => term.exited === null && Date.now() - Date.parse(term.startedAt) < STARTS_MS;

  if (starting() && given.has(term) && !(sessions.get(session.id)?.lastUserAt > term.startedAt)) {
    return 'it was given another answer just now';
  }

  while (starting() && (await promptIn(term)) === null) await new Promise(resolve => setTimeout(resolve, 150));
  return term.exited === null ? null : 'its claude has ended';
}

/** Words typed into the chat, in its drawer or in one it is resumed in: `{ error }` for why they did not go, else
 *  `{ term }`, the id of the drawer opened for them. @returns {Promise<{ error?: string | null, term?: string }>} */
export async function sayTo(session, text) {
  let term = drawerOf(session);

  if (!term) {
    let mine = false; // else a drawer opening already, for you or for other words: these are not its first

    const spawned = await spawnOnce(`${session.id}:claude`, () => {
      mine = true;
      return spawnTerm({ cwd: homeOf(session), sessionId: session.id, prompt: text });
    });

    if (spawned.code !== 201) return { error: spawned.error || 'it could not be resumed' };
    term = terms.get(spawned.terminal.id);

    if (mine) {
      if (term) given.add(term);
      return { term: spawned.terminal.id };
    }

    if (!term) return { error: 'its claude has ended' };
  }

  return { error: (await comesUp(session, term)) || (await typeAlone(term, forClaude(text), true)) };
}
