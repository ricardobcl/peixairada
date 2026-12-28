// The board's own cards over Claude Code's (2026-12-28; Settings › Slack, off at first). The page draws a card itself, and
// Claude Code keeps its rows: as many as the page said it needs, with nothing in them. How the page finds them as they
// scroll is in the cells: down the card's first two columns the ground differs by less than an eye sees, the lowest bits
// of its three colours saying which card it is, then which row of it. Nothing of it is a word, so nothing is copied,
// searched or read aloud.
//
// What a card holds is said here as plain data, its words read already (words.mjs): the page has no reading of its own.
import { initials, hueOf, placeTo, placeWords, titleOf, whenWords } from './draw.mjs';
import { emojiOf } from './emoji.mjs';
import { blocksOf } from './words.mjs';

const NR_MAX = 250;
const ROW = 256; // a row's mark is past every card's

/** A ground with a number under 512 in it, three bits a colour. */
export const marked = (ground, value) =>
  `#${[1, 3, 5]
    .map((at, index) => (parseInt(ground.slice(at, at + 2), 16) & 0xf8) | ((value >> (6 - 3 * index)) & 7))
    .map(part => part.toString(16).padStart(2, '0'))
    .join('')}`;

/** The rows the page asked for, and their marks down the first two columns. They stand in the flow: Claude Code draws an
 *  absolute box from its first row however far up the card's own is. Nothing else is drawn under the page's card, and a
 *  row is one box: Claude Code reads the whole of a tall card again at every step of a scroll. */
export const keptRows = ({ Box, colors, wide }, nr, rows) =>
  h(
    Box,
    { marginLeft: 2, marginTop: 1, width: wide, height: rows, flexShrink: 0, backgroundColor: colors.card },
    h(Box, { width: 1, height: rows, flexShrink: 0, backgroundColor: marked(colors.card, nr) }),
    h(
      Box,
      { width: 1, flexShrink: 0, flexDirection: 'column' },
      ...Array.from({ length: rows }, (_, row) =>
        h(Box, { height: 1, flexShrink: 0, backgroundColor: marked(colors.card, ROW + row) }),
      ),
    ),
  );

const numbers = new Map(); // a card → its number, those last drawn

/** A card's number: the oldest's, once every one is taken. */
export function numberOf(id) {
  let nr = numbers.get(id);

  if (!nr) {
    const [oldest] = numbers;

    nr = numbers.size < NR_MAX ? numbers.size + 1 : oldest[1];
    if (numbers.size >= NR_MAX) numbers.delete(oldest[0]);
  }

  numbers.delete(id);
  numbers.set(id, nr);
  return nr;
}

const dayOf = at => (at ? new Date(at).toDateString() : '');

const blocksWith = (text, me, things) =>
  blocksOf(text, me).map(block => ({
    ...block,
    ...(block.parts && {
      parts: block.parts.map(part => (things[part.thing] ? { ...part, stands: things[part.thing] } : part)),
    }),
  }));

/** A thread, for the page. `says(message)`: its words to copy, to give to Claude, and its link. */
export function threadSaid({ id, key, thread, level, long, link, me, things, says }) {
  const { messages } = thread;

  return {
    kind: 'thread',
    id,
    key,
    level,
    long,
    link,
    ...titleOf(thread),
    to: placeTo(thread.place),
    messages: messages.map((message, at) => {
      const before = messages[at - 1];
      const same = before && (before.id && message.id ? before.id === message.id : before.who === message.who);

      return {
        who: message.id && message.id === me ? 'You' : message.who || 'Somebody',
        letters: initials(message.who),
        hue: hueOf(message.who || '?'),
        again: !!same && dayOf(before.at) === dayOf(message.at),
        when: whenWords(message.at, new Date(), before?.at || undefined),
        whenFirst: whenWords(message.at),
        blocks: blocksWith(message.text, me, things),
        attached: message.attached || [],
        files: !!message.files,
        reactions: (message.reactions || []).map(({ name, count }) => ({ name: emojiOf(name) || `:${name}:`, count })),
        ...says(message),
      };
    }),
  };
}

export const draftSaid = ({ id, text, named, to, inThread, me, things }) => ({
  kind: 'draft',
  id,
  text,
  to: placeTo(to) || placeWords(to),
  inThread,
  blocks: blocksWith(named, me, things),
});
