// Idle drawers: ended after DRAWER_IDLE_MS with no page on them.
import { statusOf } from '../sessions.mjs';
import { sessions } from '../state.mjs';
import { nextWake } from '../wakes.mjs';
import { promptIn } from './draft.mjs';
import { killTerm } from './spawn.mjs';
import { terms } from './terms.mjs';

// ---- idle drawers: ended after DRAWER_IDLE_MS with no page on them -------------------------------------------------
// Nothing ended a drawer but Done or its ×, and a week of chats had left 72 claudes idle at 13 GB, one of them with a
// page on it (2026-09-27). A drawer whose claude has been idle — the registry's word: not busy, not
// waiting — with no sub-agent or background task at work, no page attached nor since DRAWER_IDLE_MS, and no word in the
// chat nor the drawer's own start within it, is ended as Done ends it: the transcript is on disk, the card goes stale,
// and its >_ resumes it. What is only in the claude would go with it, and keeps the drawer: words typed and not sent
// (2026-12-30), a question, a wake-up it set itself. A zsh is left standing too. 0 disables.
const DRAWER_IDLE_MS = Number(process.env.DRAWER_IDLE_MS ?? 24 * 60 * 60_000);

/** How long a drawer has been one to end, or 0 while it is none. */
function idleFor(term, now) {
  if (term.shell || term.exited !== null || term.clients.size) return 0;
  const session = term.sessionId ? sessions.get(term.sessionId) : null;

  if (session) {
    const st = statusOf(session);

    if (
      session.agentsRunning ||
      session.tasks?.size ||
      nextWake(session, now) ||
      (session.live?.status ? session.live.status !== 'idle' : st === 'working' || st === 'needs-input')
    ) {
      return 0;
    }
  }

  const last = Math.max(
    Date.parse(term.startedAt) || 0,
    Date.parse(session?.lastActivity) || 0,
    Date.parse(session?.startedAt) || 0,
    term.leftAt || 0,
  );

  return now - last < DRAWER_IDLE_MS ? 0 : now - last;
}

/** A drawer ended unless its prompt holds words: its screen says, and the keys it was sent where that shows no prompt. */
async function endIdle(term) {
  const words = await promptIn(term);

  if (words || (words === null && term.draft)) return;
  const idle = idleFor(term, Date.now()); // a page may have come, or a word, while its screen was read

  if (!idle) return;

  console.log(
    `[peixairada] terminal ${term.id}: idle ${Math.round(idle / 3600_000)} h with no page on it — ending it${term.sessionId ? ` (chat ${term.sessionId})` : ''}`,
  );

  killTerm(term);
}

export function sweepDrawers() {
  if (!(DRAWER_IDLE_MS > 0)) return;
  const now = Date.now();

  for (const term of terms.values()) {
    if (!idleFor(term, now) || now - (term.idleAsked || 0) < DRAWER_IDLE_MS) continue;
    term.idleAsked = now; // its screen read once a window: with no page on it, what it holds stays
    void endIdle(term);
  }
}
