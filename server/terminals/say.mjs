// The board's own words into a chat (2026-12-23): typed into the drawer it runs in, or given to a claude resumed for
// them. Never into a claude that is not this board's, nor over a draft of yours (draftIn), nor into a dialog (typeTerm).
import { existsSync } from 'node:fs';
import { draftIn } from './draft.mjs';
import { typeTerm } from './socket.mjs';
import { spawnOnce, spawnTerm } from './spawn.mjs';
import { termOf } from './terms.mjs';
import { forClaude } from './typable.mjs';

const DRAFT = 'there’s a draft of yours in it';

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

  return term || existsSync(session.live?.cwd || session.cwd || '') ? null : 'its folder is gone';
}

/** Words typed into the chat, in its drawer or in one it is resumed in: `{ error }` for why they did not go, else
 *  `{ term }`, the id of the drawer opened for them. @returns {Promise<{ error?: string | null, term?: string }>} */
export async function sayTo(session, text) {
  const term = drawerOf(session);

  if (term) return { error: (await draftIn(term)) ? DRAFT : await typeTerm(term, forClaude(text), true) };

  const spawned = await spawnOnce(`${session.id}:claude`, () =>
    spawnTerm({ cwd: session.live?.cwd || session.cwd, sessionId: session.id, prompt: text }),
  );

  return spawned.code === 201 ? { term: spawned.terminal.id } : { error: spawned.error || 'it could not be resumed' };
}
