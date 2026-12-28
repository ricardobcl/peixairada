// ---- what the page lays over Claude's terminal, on rows Claude Code keeps for it (2026-12-28) --------------------------
// A box of the page's in a chat that runs here: the board's Slack cards (slack-cards.js), and an answer under its block
// (answers.js). The board's plugin in that claude keeps rows for each, with nothing in them (lib/claude-mod/hooks/laid.mjs);
// this measures how many a box needs, and puts it on them each time xterm draws a frame.
//   · The rows are found by the ground of their first two cells: the box's number, then the row's (`laidMark`). They are
//     cells Claude Code draws, so the box goes where they go, cut where they are cut: under a panel, past the edge.
//   · The layer is beside xterm's element, not in it: what is typed or pasted in a box is none of the terminal's. The
//     wheel alone is handed on, but across a table wider than its box.
//   · A press leaves the keys with Claude. A text box takes them, and Esc gives them back.

/**
 * @typedef {object} LaidBox
 * @property {HTMLElement} el what is laid: its first child is measured
 * @property {number} nr its number among those of its ground, 1 to 250
 * @property {number[]} grounds the colours its rows may be marked on: more than one where they change with the look
 * @property {number} wide its columns
 * @property {number} rows how many rows it was last found to need
 * @property {(tm: any, needed: [number, number][]) => void} needs told of those of its kind that need other rows: `[nr, rows]`
 * @property {boolean} [shown]
 * @property {any} [goes]
 */

const LAID_MARK_COLS = 6; // where a box's marks may start
const LAID_GONE_MS = 150; // its rows missing that long: it is out of sight, not between two frames
const LAID_PILL = /\(click\) ↓/; // Claude Code's way back to the end, over the last row in sight

/** The number a cell's ground holds in the low bits of a box's own, or -1: what laid.mjs' `marked` wrote. */
function laidMark(cell, ground) {
  if (!cell?.isBgRGB()) return -1;
  const color = cell.getBgColor();

  if ((color & 0xf8f8f8) !== (ground & 0xf8f8f8)) return -1;
  return (((color >> 16) & 7) << 6) | (((color >> 8) & 7) << 3) | (color & 7);
}

const laidCell = tm => tm.xt?._core?._renderService?.dimensions?.css?.cell;

/** The layer of a half's terminal, made when there is none. */
function laidLayer(tm) {
  if (tm.laid?.layer.isConnected) return tm.laid.layer;
  const layer = document.createElement('div');

  layer.className = 'laidl';

  layer.addEventListener('mousedown', event => {
    if (!(/** @type {Element} */ (event.target).closest('textarea'))) event.preventDefault(); // the keys stay with Claude
    event.stopPropagation(); // no drag of the terminal's
    focusGroup(tm.g);
  });

  // Claude Code scrolls by the wheel its terminal hears
  layer.addEventListener(
    'wheel',
    event => {
      const across = Math.abs(event.deltaX) > Math.abs(event.deltaY);

      if (across && /** @type {Element} */ (event.target).closest('[data-across]')) return;
      event.preventDefault();
      tm.xt?.element?.querySelector('.xterm-screen').dispatchEvent(new WheelEvent('wheel', event));
    },
    { passive: false },
  );

  $(tm.el.tbody).append(layer);
  tm.laid = { layer, boxes: tm.laid?.boxes || new Map(), base: null, cell: '' };
  return layer;
}

/** A box laid, or another in its place: `key` is its own among all of them. @param {string} key @param {LaidBox} box */
function layBox(tm, key, box) {
  const layer = laidLayer(tm);
  const had = tm.laid.boxes.get(key);

  if (had && had.el !== box.el) unlay(tm, key);
  layer.style.fontSize = `${tm.xt.options.fontSize + 1}px`;
  tm.laid.boxes.set(key, box);

  if (box.el.parentElement !== layer) {
    box.el.style.visibility = 'hidden'; // till its rows are there
    layer.append(box.el);
  }
}

function unlay(tm, key) {
  const box = tm.laid?.boxes.get(key);

  if (!box) return;
  tm.laid.boxes.delete(key);
  clearTimeout(box.goes);
  if (box.el.contains(document.activeElement)) focusTerm();
  box.el.remove();
}

/** Every box gone: another drawer in this half. */
function laidClear(tm) {
  if (!tm.laid) return;
  for (const { el, goes } of tm.laid.boxes.values()) (clearTimeout(goes), el.remove());
  tm.laid.layer.remove();
  tm.laid = null;
}

/** How many rows each needs, said where it changed: read once what was drawn is, and again when a cell's size is another. */
function laidMeasure(tm) {
  const cell = laidCell(tm);

  if (!tm.laid || !(cell?.height > 0)) return;
  for (const { el, wide } of tm.laid.boxes.values()) el.style.width = `${wide * cell.width}px`;
  const needed = new Map(); // who is told → what

  for (const box of tm.laid.boxes.values()) {
    const rows = Math.ceil(/** @type {HTMLElement} */ (box.el.firstElementChild).offsetHeight / cell.height);

    if (!rows || rows === box.rows) continue;
    box.rows = rows;
    needed.set(box.needs, [...(needed.get(box.needs) || []), [box.nr, rows]]);
  }

  const layer = tm.laid.layer.getBoundingClientRect();
  const screen = tm.xt.element.querySelector('.xterm-screen').getBoundingClientRect();

  tm.laid.base = { left: screen.left - layer.left, top: screen.top - layer.top };
  tm.laid.cell = `${cell.width} ${cell.height}`;
  for (const [needs, list] of needed) needs(tm, list);
}

/** Where the rows of each stand: `<ground> <number>` → {top, from, to}, the row its first is on, and those of it in sight. */
function laidRows(tm) {
  const { xt } = tm;
  const buffer = xt.buffer.active;
  const grounds = new Set([...tm.laid.boxes.values()].flatMap(box => box.grounds));
  const found = new Map();

  for (let row = 0; row < xt.rows; row++) {
    const line = buffer.getLine(buffer.viewportY + row);

    for (const ground of grounds) {
      for (let col = 0; line && col < LAID_MARK_COLS; col++) {
        const nr = laidMark(line.getCell(col), ground);

        if (nr < 1 || nr > 255) continue;
        const at = laidMark(line.getCell(col + 1), ground) - 256;

        if (at < 0) continue;
        const known = found.get(`${ground} ${nr}`);

        if (!known) found.set(`${ground} ${nr}`, { top: row - at, from: at, to: at, col });
        else if (known.top === row - at) known.to = at;
        break;
      }
    }
  }

  for (const at of found.values()) {
    const last = buffer.getLine(buffer.viewportY + at.top + at.to);

    if (at.to > at.from && LAID_PILL.test(last?.translateToString())) at.to--;
  }

  return found;
}

/** Where one's rows stand, of those: on two grounds at once while Claude Code draws them on the other. */
function laidAt(found, { grounds, nr }) {
  const [at, ...more] = grounds.map(ground => found.get(`${ground} ${nr}`)).filter(Boolean);

  for (const { top, from, to } of more) {
    if (top === at.top) Object.assign(at, { from: Math.min(from, at.from), to: Math.max(to, at.to) });
  }

  return at || null;
}

/** Each box on its rows, cut to those in sight. Runs as xterm draws a frame: the buffer is read, never the page. */
function laidPlace(tm) {
  const { laid, xt } = tm;
  const cell = laidCell(tm);

  if (!laid?.boxes.size || !laid.base || !(cell?.height > 0)) return;

  if (laid.cell !== `${cell.width} ${cell.height}`) {
    laid.cell = `${cell.width} ${cell.height}`;

    // ⌘+, or another screen: they need other rows
    requestAnimationFrame(() => {
      if (tm.laid !== laid) return;
      laid.layer.style.fontSize = `${xt.options.fontSize + 1}px`;
      laidMeasure(tm);
      laidPlace(tm);
    });
  }

  const found = laidRows(tm);

  for (const box of laid.boxes.values()) {
    const at = laidAt(found, box);

    if (!at) {
      if (box.shown) box.goes ||= setTimeout(() => laidHide(box), LAID_GONE_MS);
      continue;
    }

    clearTimeout(box.goes);
    box.goes = 0;
    box.shown = true;
    const high = Math.max(box.rows, at.to + 1); // one that folded covers its rows till they go
    const left = laid.base.left + at.col * cell.width;
    const top = laid.base.top + at.top * cell.height;
    const under = at.to + 1 < high ? `calc(100% - ${((at.to + 1) * cell.height).toFixed(2)}px)` : '-24px';

    Object.assign(box.el.style, {
      visibility: 'visible',
      transform: `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px)`,
      minHeight: `${(high * cell.height).toFixed(2)}px`,
      clipPath: `inset(${at.from ? `${(at.from * cell.height).toFixed(2)}px` : '-24px'} -24px ${under})`,
    });
  }
}

function laidHide(box) {
  box.goes = 0;
  box.shown = false;
  if (box.el.contains(document.activeElement)) focusTerm();
  box.el.style.visibility = 'hidden';
}
