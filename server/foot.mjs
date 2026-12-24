// What stands at an open chat's foot (2026-12-24), one thing at a time, in the row the wait's line has (waits.mjs): a
// reply cut off, about to be picked up (pickup.mjs); the question its last reply ended on, when a yes answers it, or the
// standing yes about to (standing.mjs); a chat grown heavy (heavy.mjs). The page draws it (chat/foot.js), and an answer
// goes by /api/sessions/:id/say, typed as you would type it.
import { askKind, usualYes, yesable } from './asks.mjs';
import { heavySaid } from './heavy.mjs';
import { cutSaid } from './pickup.mjs';
import { alwaysInChat, standingSaid } from './standing.mjs';
import { cannotSay } from './terminals/say.mjs';

/** For the page: null for a foot with nothing but the chat's wait. `closing` is the question it is asked now.
 *  @returns {{ cut?: any, yes?: any, ask?: { more: string | null, always: any }, heavy?: any } | null} */
export function footSaid(session, closing) {
  const cut = cutSaid(session);

  if (cut) return { cut };
  const yes = closing && standingSaid(session); // a standing yes, on its way

  if (yes) return { yes };
  const asks = !!closing && yesable(closing);
  const heavy = !closing || asks ? heavySaid(session) : null; // under the question, for once it is put aside

  if ((!asks && !heavy) || cannotSay(session)) return null;

  return {
    ...(asks && { ask: { more: usualYes(askKind(closing)), always: alwaysInChat(session) } }),
    ...(heavy && { heavy }),
  };
}
