// What goes with a chat's drawers once Done or a delete ends them, that only they can say (2026-12-31): words of yours
// typed and not sent, a program at work in a zsh of it. Asked at the press, for the second ask (tickGate).
import { promptIn } from './draft.mjs';
import { requestLine } from './holder.mjs';
import { terms, termUp } from './terms.mjs';

const SCREEN_MS = 1000; // a holder that does not say holds no press up
const RUNS = / is running in it$/; // lineBusy's (lib/termhold.mjs)

async function holdsWords(term) {
  const words = await Promise.race([promptIn(term), new Promise(resolve => setTimeout(resolve, SCREEN_MS, null))]);

  return words === null ? !!term.draft : words !== ''; // no prompt to read: the keys it was sent
}

/** @returns {Promise<{ draft: boolean, runs: string[] }>} */
export async function endsWith(session) {
  const up = [...terms.values()].filter(term => term.sessionId === session.id && termUp(term) && !term.editor); // vim asks for itself
  const claudes = up.filter(term => !term.shell);

  const shells = up
    .filter(term => term.shell)
    .map(async term => {
      if (term.run && term.ran == null) return term.run.title;
      const line = (await requestLine(term)) || '';

      return RUNS.test(line) ? line.replace(RUNS, '') : '';
    });

  const [drafts, runs] = await Promise.all([Promise.all(claudes.map(holdsWords)), Promise.all(shells)]);

  return { draft: drafts.some(Boolean), runs: runs.filter(Boolean) };
}
