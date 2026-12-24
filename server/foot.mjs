// What stands at an open chat's foot (2026-12-24), one thing at a time, in the row the wait's line has (waits.mjs): the
// question its last reply ended on, when a yes answers it. The page draws it (chat/foot.js), and an answer goes by
// /api/sessions/:id/say, typed as you would type it.
import { askKind, usualYes, yesable } from './asks.mjs';
import { cannotSay } from './terminals/say.mjs';

/** For the page: null for a foot with nothing but the chat's wait. `closing` is the question it is asked now. */
export function footSaid(session, closing) {
  if (!closing || !yesable(closing) || cannotSay(session)) return null;
  return { ask: { more: usualYes(askKind(closing)) } };
}
