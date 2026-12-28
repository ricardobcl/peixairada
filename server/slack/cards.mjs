// The board's own Slack cards, laid over Claude Code's (2026-12-28; Settings › Slack, `slack.cards`, off at first). A
// drawer's plugin says what each of its cards holds, the page draws them as its own and says how many rows each needs,
// and the plugin keeps those rows for it, marked with colours the page finds them by (lib/claude-mod/hooks/laid.mjs,
// public/js/chat/slack-cards.js). This is what stands between the two, in memory alone: a drawer's cards, and their rows.
// With the switch off, or no page to draw them, the plugin's cards stand as they are.
import { randomUUID } from 'node:crypto';
import { setup } from '../setup.mjs';
import { slackOn } from './threads.mjs';

const ROWS_MAX = 255; // of a card: what a mark can say (laid.mjs)
const CARDS_MAX = 250;
const GEN = randomUUID().slice(0, 8); // this server's: another one's plugin has its cards to say again

export const cardsOn = () => slackOn() && setup.slack.cards === true;

const pages = term => [...term.clients].filter(ws => ws.cards && ws.readyState === 1);

/** For the plugin's news: `{gen, rows: {[card]: rows}}`, or null where its own cards are to stand. */
export const cardsNews = term =>
  cardsOn() && pages(term).length ? { gen: GEN, rows: Object.fromEntries(term.cardRows || []) } : null;

/** Cards as the plugin says them, those that changed: kept, and on to the pages. */
export function cardsTold(term, said) {
  const cards = (Array.isArray(said) ? said : []).filter(
    card =>
      Number.isInteger(card?.nr) && card.nr > 0 && card.nr <= CARDS_MAX && ['thread', 'draft'].includes(card.kind),
  );

  term.cards ||= new Map();
  for (const card of cards) term.cards.set(card.nr, card);
  for (const ws of pages(term)) ws.send(JSON.stringify({ t: 'cards', cards }));
}

/** A page says whether it draws them: it is told those there are. */
export function cardsFor(term, ws, draws) {
  if (!!ws.cards === draws) return;
  ws.cards = draws;
  if (draws && term.cards?.size) ws.send(JSON.stringify({ t: 'cards', cards: [...term.cards.values()] }));
}

/** The rows a page's cards need. */
export function rowsHeard(term, rows) {
  term.cardRows ||= new Map();

  for (const [nr, count] of Object.entries(rows || {})) {
    if (!term.cards?.has(Number(nr))) continue;
    if (Number.isInteger(count) && count > 0 && count <= ROWS_MAX) term.cardRows.set(nr, count);
    else term.cardRows.delete(nr); // taller than a mark can say: the plugin's own card
  }
}
