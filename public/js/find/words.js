// ---- find: the words (2026-12-21) — a word found in what is on the page, without touching it -----------------------
// A match is a StaticRange over the text as it stands, lit by the browser's own highlights (::highlight(find), find.css):
// nothing is wrapped or drawn again, so a card keeps its node and the transcript its own. Capitals and accents don't
// count (foldText), one character for one, so a place in the folded text is the same place in the text. A phrase is
// found across a bold or a link in it: the text nodes of one block are read as one.
const FIND_MAX = 2000; // the most that are lit and stepped through; the count says 2000+

/** The text as it is compared: lower case, no accents, any space a space — and as long as it was, to the character. */
const foldText = text =>
  text.replace(/[^ -~]/g, char => (/\s/.test(char) ? ' ' : char.normalize('NFD')[0].toLowerCase()[0])).toLowerCase();

/** What was typed, as it is looked for. */
const foldWord = word => foldText(String(word || '').trim());

const FIND_BLOCK =
  'p, li, pre, td, th, h1, h2, h3, h4, h5, h6, blockquote, summary, dt, dd, button, a.plnk, .tool, .chl, div, section';

// what is the board's own beside the words: who and when, a block's bar, a fold's summary, words for a reader alone
const FIND_SKIP =
  '.who, .turnfoot, .vh, .cbar, .offb, .ansc, .fskip, .toolgroup > summary, .codefold > summary, .peerq, .presence, .lognew, .empty, .go, .sysline, svg, style, script, [hidden]';

const foldedNodes = new WeakMap(); // a text node → its text as it was, folded; the block it is in; whether it is left out

function foldedNode(node) {
  let had = foldedNodes.get(node);

  if (!had || had.data !== node.data) {
    const el = node.parentElement;

    had = {
      data: node.data,
      text: foldText(node.data),
      block: el.closest(FIND_BLOCK) || el,
      out: !!el.closest(FIND_SKIP),
    };

    foldedNodes.set(node, had);
  }

  return had;
}

/**
 * Every place `word` (folded) stands in `root`, in the page's order, FIND_MAX at the most: the first of them, or the last
 * when `end`. `take` turns an element down.
 * @param {Element | null} root
 * @param {string} word
 * @param {((el: Element) => boolean) | null} [take]
 * @param {boolean} [end]
 * @returns {StaticRange[]}
 */
function findIn(root, word, take = null, end = false) {
  const out = [];

  if (!root || !word) return out;

  let block = null;
  let parts = []; // the block's text nodes, each with where it starts in the block's text
  let text = '';

  const flush = () => {
    let part = 0;

    for (let from = text.indexOf(word); from >= 0; from = text.indexOf(word, from + word.length)) {
      const to = from + word.length;

      while (parts[part + 1]?.at <= from) part++;
      let last = part;

      while (parts[last + 1]?.at < to) last++;

      out.push({
        startContainer: parts[part].node,
        startOffset: from - parts[part].at,
        endContainer: parts[last].node,
        endOffset: to - parts[last].at,
      });
    }

    parts = [];
    text = '';
  };

  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

  while (walk.nextNode() && (end || out.length < FIND_MAX)) {
    const node = /** @type {Text} */ (walk.currentNode);
    const said = foldedNode(node);

    if (said.block !== block) {
      flush();
      block = said.block;
    }

    if (said.out || (take && !take(node.parentElement))) continue;
    parts.push({ node, at: text.length });
    text += said.text;
  }

  flush();
  return (end ? out.slice(-FIND_MAX) : out.slice(0, FIND_MAX)).map(at => new StaticRange(at));
}

const sameHit = (left, right) =>
  !!left && !!right && left.startContainer === right.startContainer && left.startOffset === right.startOffset;

/** The matches lit, the one you are on in its own colour. */
function lightHits(hits, now) {
  if (!window.CSS?.highlights) return;

  if (!hits.length) {
    CSS.highlights.delete('find');
    CSS.highlights.delete('findnow');
    return;
  }

  const one = new Highlight(...(now ? [now] : []));

  one.priority = 1;
  CSS.highlights.set('find', new Highlight(...hits));
  CSS.highlights.set('findnow', one);
}

/** Where a match is seen: the fold it is shut in, else its block. */
function hitBox(hit) {
  const el = hit.startContainer.parentElement;
  let box = foldedNodes.get(hit.startContainer)?.block || el;

  for (let fold = el?.closest('details:not([open])'); fold; fold = fold.parentElement?.closest('details:not([open])')) {
    box = fold;
  }

  return box;
}

/** How far down `root`'s own length each match is, 0 to 1: measured against its first and last child, so a zoom on it
 *  (the transcript's) is in both. */
function hitPlaces(root, hits) {
  const kids = [...root.children].filter(child => child.getClientRects().length);

  if (!kids.length) return [];

  const top = kids[0].getBoundingClientRect().top;
  const long = kids[kids.length - 1].getBoundingClientRect().bottom - top || 1;
  const tops = new Map();

  return hits.map(hit => {
    const box = hitBox(hit);

    if (!tops.has(box)) tops.set(box, (box.getBoundingClientRect().top - top) / long);
    return Math.max(0, Math.min(1, tops.get(box)));
  });
}

const HIT_ROOM = 48; // px a match keeps to the box's ends before the box is scrolled

/** `root` scrolled till the match is in sight, a little over its middle; left alone when it already is. In steps, since
 *  a zoomed box is measured in one unit and scrolled in another. `over`: what covers its top. */
function showHit(root, hit, over = 0) {
  const range = document.createRange();

  range.setStart(hit.startContainer, hit.startOffset);
  range.setEnd(hit.endContainer, hit.endOffset);

  for (let tries = 0; tries < 5; tries++) {
    // WebKit lays out what a fold just opened holds only once an element in it is asked: the match alone read 0 by 0
    hit.startContainer.parentElement?.getBoundingClientRect();
    const at = range.getBoundingClientRect();
    const box = root.getBoundingClientRect();

    if (!tries && at.top > box.top + over + HIT_ROOM && at.bottom < box.bottom - HIT_ROOM) break;

    const off = at.top + at.height / 2 - (box.top + over + (box.height - over) * 0.42);
    const was = root.scrollTop;

    if (Math.abs(off) < 6) break;
    root.scrollTop += off;
    if (root.scrollTop === was) break;
  }

  const wide = hit.startContainer.parentElement?.closest('pre, .cdiff');

  if (wide && wide.scrollWidth > wide.clientWidth) {
    const at = range.getBoundingClientRect();
    const box = wide.getBoundingClientRect();

    if (at.right > box.right - 12 || at.left < box.left) wide.scrollLeft += at.left - box.left - box.width / 3;
  }
}
