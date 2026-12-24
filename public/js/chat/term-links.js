// ---- links in a terminal --------------------------------------------------------------
// The paths on a line are links through a provider beside the web-links addon (termLinks), and **a press on a link is the
// board's alone** (guardLinks). It went to both: Claude Code asks its terminal for every mouse event, so a click on a
// path opened the editor and, from 110 columns, Claude's own file panel over the conversation; at a zsh's prompt an
// ⌥-click on one sent a run of cursor keys. So the half's body takes the press before xterm does, and does what the link
// does on its release. A press that moves is a selection's start: it is handed on, as if it had just come. xterm's own
// way to activate a link is then never used (`tm.linkPress` is set only while the board's is): it also opened a link at
// the end of a drag that stayed inside it, and on a right-click.
const LINK_DRAG_PX = 4;

/** The link under the pointer, as xterm holds it: found on the pointer's last move, dropped when its row is drawn again. */
const linkUnder = tm => tm.xt?._core?.linkifier?.currentLink?.link ?? null;

const sameLink = (one, other) =>
  !!one && !!other && one.text === other.text && one.range.start.y === other.range.start.y;

function guardLinks(tm) {
  const body = $(tm.el.tbody);
  let press = null; // the link and the event that pressed it, until its release or a drag
  let handed = null; // the press given back to the terminal, passing through here again

  const take = event => {
    event.stopPropagation();
    event.preventDefault();
  };

  body.addEventListener(
    'mousedown',
    event => {
      if (event === handed) return;
      press = null;
      const link = event.button === 0 ? linkUnder(tm) : null;

      if (!link) return;

      take(event);
      press = { link, event };
      focusGroup(tm.g);
      tm.xt.focus();
    },
    true,
  );

  window.addEventListener(
    'mousemove',
    event => {
      if (!press) return;
      const { event: first } = press;

      if (Math.hypot(event.clientX - first.clientX, event.clientY - first.clientY) < LINK_DRAG_PX) return;
      press = null;
      handed = new MouseEvent('mousedown', first);
      first.target.dispatchEvent(handed);
    },
    true,
  );

  window.addEventListener(
    'mouseup',
    event => {
      if (!press || event.button !== 0) return;
      const { link } = press;

      press = null;

      take(event);
      if (event.detail > 1 || !sameLink(link, linkUnder(tm))) return; // a double-click opens it once
      tm.linkPress = true;
      link.activate(event, link.text);
      tm.linkPress = false;
    },
    true,
  );
}

/** A line of a terminal as text, and the cell of each of its characters (a wide one takes two cells). */
function lineCells(tm, at) {
  const line = tm?.xt?.buffer.active.getLine(at);

  if (!line) return null;
  let text = '';
  const cell = [];

  for (let col = 0; col < line.length; col++) {
    const bufferCell = line.getCell(col);

    if (!bufferCell || bufferCell.getWidth() === 0) continue;
    const ch = bufferCell.getChars() || ' ';

    for (let index = 0; index < ch.length; index++) cell.push(col);
    text += ch;
  }

  return { text, cell };
}

/** A file's link opened from a terminal, in the editor, or a note at the pointer that there is none. */
function openPath(href, event) {
  if (zedMissing()) {
    used('open:file', { failed: true });
    zedNote({ getBoundingClientRect: () => new DOMRect(event?.clientX || 0, event?.clientY || 0, 0, 0) });
  } else openExternal(href);
}

/** The paths on one line of a drawer, as xterm links: each a range that opens the way the transcript's does. */
function termLinks(tm, row) {
  const line = lineCells(tm, row - 1);

  if (!line) return undefined;
  const { text, cell } = line;

  const links = chatLinks(text, tm.cwd || state.sessions.get(state.current)?.cwd)
    .filter(link => !link.web) // the drawer's folder: a new chat's has no chat yet
    .map(link => ({
      text: text.slice(link.start, link.end),
      href: link.href,
      range: { start: { x: cell[link.start] + 1, y: row }, end: { x: cell[link.end - 1] + 1, y: row } },
      activate: event => tm.linkPress && openPath(link.href, event),
    }));

  return links.length ? links : undefined;
}
