// Whether a drawer's claude holds words you have typed and not sent (2026-12-23): what the board types goes after them
// and would send both. Its screen says, read each time (draftIn): ↑ brings a sent prompt back, Esc the one just sent, and
// after a \ a ⏎ is a new line. The keys the pages sent it (noteKeys, off the socket) are for a look at no cost, and for a
// screen with no prompt to read.
import { requestSnap } from './holder.mjs';

// what a terminal says by itself: focus in and out, a mouse's report, an answer to a query
const REPORT = /\x1b\[(?:[IO]|<[\d;]+[Mm]|[?>]?[\d;]*[cnRuy])|\x1b[P\]][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const PASTE = /\x1b\[200~[\s\S]*?\x1b\[201~/g;
const MOVES = /\x1b(?:\[[\d;]*[A-Z~]|O[A-Z])/g; // an arrow, a page: nothing typed

/** Keys on their way to a claude, noted: words left in its prompt, or sent (⏎), or cleared (⌃C). */
export function noteKeys(term, keys) {
  const typed = keys.replace(PASTE, 'pasted').replace(REPORT, '').replace(MOVES, '');
  const sent = [...typed.matchAll(/(?<!\x1b)\r|\x03/g)].at(-1);

  if (sent) term.draft = false;
  if (/[^\x00-\x1f\x7f]/.test(typed.slice(sent ? sent.index + 1 : 0))) term.draft = true;
}

const ESCAPE = /(\x1b\[[\d;:?]*[A-Za-z])/;

/** Whether text is dim after a style: 2 turns it on, 22 and 0 off; a colour's own numbers (38;2;r;g;b) are none. */
function dimAfter(style, dim) {
  const codes = style.slice(2, -1).split(';').map(Number);

  for (let at = 0; at < codes.length; at++) {
    if (codes[at] === 38 || codes[at] === 48) at += codes[at + 1] === 2 ? 4 : 2;
    else if (codes[at] === 2) dim = true;
    else if (codes[at] === 0 || codes[at] === 22) dim = false;
  }

  return dim;
}

// words too tall for its box: Claude Code scrolls them, and the box's own edge says how many rows are out of sight, the ❯ of
// the first among them (2.1.358)
const SCROLLED = /^\s*─+ ↑ \d+ more ─/;

/** The words in the prompt of a claude's screen, as serialized: '' for none or its dim suggestion, null when no prompt
 *  is there to read. */
export function promptOn(screen) {
  for (const row of String(screen || '')
    .split(/\r?\n/)
    .reverse()) {
    let words = '';
    let all = ''; // its dim ones too
    let dim = false;

    for (const part of row.split(ESCAPE)) {
      if (/^\x1b.*m$/.test(part)) dim = dimAfter(part, dim);
      else if (/^\x1b.*C$/.test(part)) {
        words += ' ';
        all += ' ';
      } // a gap, as the serializer writes one
      else if (!part.startsWith('\x1b')) {
        words += dim ? '' : part;
        all += part;
      }
    }

    if (SCROLLED.test(all)) return all.trim();

    const prompt = /^\s*[❯>](?:\s(.*))?$/.exec(words);

    if (prompt) return (prompt[1] || '').trim();
  }

  return null;
}

/** The words in its prompt now, as promptOn has them. */
export const promptIn = async term => promptOn((await requestSnap(term))?.d);

/** Whether words of yours wait in it, by its screen. One with no prompt to read goes by the keys, and with none known is
 *  taken to hold some. */
export async function draftIn(term) {
  const had = term.draft;
  const words = await promptIn(term);

  if (words === null) return term.draft !== false;
  if (words === '' && term.draft && !had) return true; // begun as it was read
  term.draft = words !== '';
  return term.draft;
}
