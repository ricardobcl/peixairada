// ---- find in a terminal (2026-12-21) ---------------------------------------------------------------------------------
// A shell is searched in all xterm holds of it, its 5,000 lines of scrollback too, from the end: the newest match first.
// A line the terminal wrapped is read as the one line it is. The matches are xterm's own decorations, a few cells'
// colours each, so both of its renderers draw them; nothing is written to it, and what was typed at the prompt stays.
const TERM_LIT = 1000; // decorated at once, those about the one you are on: past that a step was a frame late
const TERM_AGAIN = 120; // ms after the last output before it is read again

const termFind = { lit: /** @type {any[]} */ ([]), timer: 0, xt: null };

const findTerm = () => terms[Math.max(0, placeOf(state.sessions.get(find.sid)).indexOf(find.key))];

/** The cells a stretch of a row's text covers: a wide character is two cells and one letter, an accent of its own none. */
function rowCells(row, cols, from, to) {
  if (row.text.length === cols) return [from, to - from];
  let at = 0;
  let start = -1;
  let cell = 0;

  for (; cell < cols && at < to; cell++) {
    const chars = row.line.getCell(cell);

    if (start < 0 && at >= from) start = cell;
    if (chars?.getWidth()) at += chars.getChars().length || 1;
  }

  while (cell < cols && row.line.getCell(cell)?.getWidth() === 0) cell++; // the second half of the last one
  return [Math.max(0, start), cell - Math.max(0, start)];
}

/** Every place the word stands: `{row, col, parts: [row, col, width][]}`, a part a row it goes over. */
function termHits(xt, word) {
  const buffer = xt.buffer.active;
  const hits = [];

  for (let index = 0; index < buffer.length;) {
    const rows = [];
    let text = '';

    do {
      const line = buffer.getLine(index++);

      if (!line) break;
      const row = { line, at: text.length, text: line.translateToString(), row: index - 1 };

      rows.push(row);
      text += row.text;
    } while (buffer.getLine(index)?.isWrapped);

    const folded = foldText(text);

    for (let from = folded.indexOf(word); from >= 0; from = folded.indexOf(word, from + word.length)) {
      const to = from + word.length;

      const parts = rows
        .filter(row => row.at < to && row.at + row.text.length > from)
        .map(row => [
          row.row,
          ...rowCells(row, xt.cols, Math.max(0, from - row.at), Math.min(row.text.length, to - row.at)),
        ]);

      hits.push({ row: parts[0][0], col: parts[0][1], parts });
    }
  }

  return hits.slice(-FIND_MAX);
}

/** A colour as xterm takes one, #rrggbb: a mix of the board's tokens has no other way to be one. */
function termInk(css) {
  const probe = document.createElement('i');

  probe.style.color = css;
  find.box.append(probe);

  const [red, green, blue] = getComputedStyle(probe)
    .color.match(/[\d.]+/g)
    .map(Number);

  const share = /^color\(/.test(getComputedStyle(probe).color) ? 255 : 1;

  probe.remove();
  return hexOf([red, green, blue].map(part => Math.round(part * share)));
}

function termLight() {
  const { xt } = findTerm();
  const { hits, at } = find;

  for (const mark of termFind.lit) mark.dispose();
  termFind.lit = [];
  if (!xt || !hits.length) return;

  const buffer = xt.buffer.active;
  const here = buffer.baseY + buffer.cursorY;
  const hit = termInk('color-mix(in srgb, var(--working) 42%, var(--term-bg))');
  const now = termInk('var(--g-primary)');
  const first = Math.max(0, Math.min(at - TERM_LIT / 2, hits.length - TERM_LIT));

  hits.slice(first, first + TERM_LIT).forEach((one, index) => {
    const isNow = first + index === at;

    for (const [row, col, width] of one.parts) {
      const marker = xt.registerMarker(row - here);

      termFind.lit.push(marker);
      if (isNow) one.mark = marker; // where it is once the lines move up (same)

      xt.registerDecoration({
        marker,
        x: col,
        width,
        backgroundColor: isNow ? now : hit,
        foregroundColor: isNow ? '#ffffff' : undefined,
        layer: 'top',
      });
    }
  });
}

/** A terminal wrote, or its grid changed: what is found in it, read again once it is quiet. */
function termWrote(tm) {
  if (!find.on || find.kind.id !== 'term' || findTerm() !== tm || termFind.timer) return;

  termFind.timer = setTimeout(() => {
    termFind.timer = 0;
    if (find.on && find.kind.id === 'term') findRun();
  }, TERM_AGAIN);
}

findKind({
  id: 'term',
  hint: 'In this terminal',
  newest: true,
  takes: key => key.startsWith('shell:'),
  host: findPane,
  hits: word => (findTerm().xt ? termHits(findTerm().xt, word) : []),
  same: (hit, was) =>
    !!was && hit.row === (was.mark?.isDisposed ? -1 : (was.mark?.line ?? was.row)) && hit.col === was.col,

  light() {
    termLight();
    const long = findTerm().xt?.buffer.active.length || 1;

    findTicks(
      findPane(),
      find.hits.map(hit => hit.row / long),
    );
  },

  go(hit) {
    const { xt } = findTerm();
    const top = xt.buffer.active.viewportY;
    const under = Math.ceil((findOver() / ($(findTerm().el.tbody).offsetHeight || 1)) * xt.rows); // rows the box is over

    if (hit.row < top + under || hit.row > top + xt.rows - 2) {
      xt.scrollToLine(Math.max(0, hit.row - under - Math.floor((xt.rows - under) / 3)));
    }
  },

  shut() {
    for (const mark of termFind.lit) mark.dispose();
    termFind.lit = [];
  },
});
