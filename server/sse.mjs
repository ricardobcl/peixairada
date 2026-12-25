// The pages' stream: a chat's change pushed once it settles, every event to every page.
import { resolvePeers } from './peers.mjs';
import { summary } from './sessions.mjs';
import { backNotify, wakeCheck } from './snooze.mjs';
import { sessions } from './state.mjs';

export const sseClients = new Set();

/** The pages told of a chat, once for what moves it together. What waited on an answer may hold the chat as it was before
 *  it was read again: it is told as the board has it by then. */
export function schedulePush(asked) {
  clearTimeout(asked.pushTimer);

  asked.pushTimer = setTimeout(() => {
    const session = sessions.get(asked.id) || asked;

    wakeCheck(session); // a snooze its own news ended (2026-11-24, round XXX): the summary says so, and the alert follows it
    broadcast('session', summary(session));

    // `upto`: the entries folded so far — these are the last of them, so the page can tell what it already has
    if (session.newEntries.length) {
      resolvePeers(session, session.newEntries);

      broadcast('entries', {
        sessionId: session.id,
        gen: session.gen,
        upto: session.entryCount,
        entries: session.newEntries,
      });

      session.newEntries = [];
    }

    if (session.backOwed) {
      const why = session.backOwed;

      session.backOwed = null;
      backNotify(session, why);
    }
  }, 80);
}

/** One page of the board's told alone, by the name its stream came with: whether it is there. */
export function sayTo(page, event, data) {
  const its = [...sseClients].filter(res => page && res.page === page);

  for (const res of its) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  return its.length > 0;
}

/** Who else hears what the pages are told, on this side (2026-12-20): the plugins' chats (server/plugins.mjs). */
export const overhear = new Set();

export function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

  for (const res of sseClients) res.write(payload);

  for (const fn of overhear) {
    try {
      fn(event, data);
    } catch (error) {
      console.error(`[peixairada] what heard ${event} threw:`, error); // the pages were told; this one's alone
    }
  }
}
