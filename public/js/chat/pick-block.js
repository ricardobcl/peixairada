// ---- ⌥⌘⏎: what is selected, else the newest query or command ----------------------------------------------------------
// The keyboard's way to a block's button: what you selected is pressed as a block would be, else the last reply's block;
// of several, a short list. It does what the button says: a read is run and answered there, the rest opened or typed. A text box keeps its own ⏎.
//
// A selection in Claude's terminal is Claude's: it has the mouse, and paints the cells. So the board takes note of the rows
// a drag went over and of how each cell looked before it (noteDrag): how those look otherwise after is how Claude paints
// a selection there (dragMark). At the key, the cells painted so are what is selected now — none, and it was let go:
// nothing selected long ago is ever taken. Part of it out of sight is refused, since half a query is another query. The
// words are then found in the transcript (as term-read.js finds a row), which has them as Claude wrote them, a line Claude
// Code broke at the edge of the window whole again.
//
// With the keys in a file's tab, what is selected there comes first, and nothing of the reply's is taken in its place.
const NO_MARK = '';

/** How a cell is painted under its text: NO_MARK for the ground itself. */
const cellMark = cell =>
  !cell
    ? NO_MARK
    : cell.isInverse()
      ? 'inverse'
      : cell.isBgDefault()
        ? NO_MARK
        : `${cell.getBgColorMode()}:${cell.getBgColor()}`;

/** A terminal's cells on the page: {left, top, width, height}, the last two a cell's. */
function cellBox(tm) {
  const screen = $(tm.el.tbody).querySelector('.xterm-screen');

  if (!tm.xt || !screen) return null;
  const box = screen.getBoundingClientRect();

  return { left: box.left, top: box.top, width: box.width / tm.xt.cols, height: box.height / tm.xt.rows };
}

/** The row of the buffer a pointer is over. */
function rowUnder(tm, event) {
  const box = cellBox(tm);
  const row = box ? Math.floor((event.clientY - box.top) / box.height) : 0;

  return tm.xt.buffer.active.viewportY + Math.max(0, Math.min(tm.xt.rows - 1, row));
}

const PAINT_MS = 150; // Claude's answer to the mouse let go

/** A press in Claude's terminal that may select: its rows, and the cells as they were before it. */
function noteDrag(tm, event) {
  const { xt } = tm;

  if (event.button !== 0 || tm.kind !== 'claude' || !xt) return;
  const buffer = xt.buffer.active;
  const from = rowUnder(tm, event);
  const again = event.detail > 1 && tm.drag?.xt === xt; // a double click's second press: the cells before the first
  const before = again ? tm.drag.before : new Map();

  for (let row = 0; !again && row < xt.rows; row++) {
    const line = buffer.getLine(buffer.viewportY + row);

    before.set(
      buffer.viewportY + row,
      Array.from({ length: xt.cols }, (_, col) => cellMark(line?.getCell(col))),
    );
  }

  const drag = { xt, id: tm.id, before, rows: [from, from], mark: null };

  tm.drag = drag;

  window.addEventListener(
    'mouseup',
    up => {
      if (tm.drag !== drag || tm.xt !== xt) return;
      drag.rows = [from, rowUnder(tm, up)].sort((left, right) => left - right);
      setTimeout(() => dragMark(drag), PAINT_MS);
    },
    { once: true, capture: true },
  );
}

/** How Claude painted what a drag selected: as the cells of its rows that look otherwise now do, or null. */
function dragMark(drag) {
  for (let at = drag.rows[0]; !drag.mark && at <= drag.rows[1]; at++) {
    const line = drag.xt.buffer.active.getLine(at);
    const had = drag.before.get(at) || [];

    for (let col = 0; !drag.mark && col < had.length; col++) {
      const now = cellMark(line?.getCell(col));

      if (now !== NO_MARK && now !== had[col]) drag.mark = now;
    }
  }

  return drag.mark;
}

/** The row in sight Claude's prompt starts at, its top rule: under it nothing is a reply's. */
function promptAt(xt) {
  const buffer = xt.buffer.active;
  const rules = [];

  for (let at = xt.rows - 1; at >= 0 && rules.length < 2; at--) {
    if (/^\s*─{10}/.test(buffer.getLine(buffer.viewportY + at)?.translateToString(true) || '')) rules.push(at);
  }

  return rules[1] ?? rules[0] ?? xt.rows;
}

/** What is selected in Claude's terminal now, a row of it an entry as rowRead gives one. Throws, in words, when it goes on
 *  past the rows in sight. */
function dragRows(tm) {
  const { drag, xt } = tm;
  const mark = drag && drag.xt === xt && drag.id === tm.id ? dragMark(drag) : null;

  if (!mark) return [];
  const buffer = xt.buffer.active;
  const line = at => buffer.getLine(buffer.viewportY + at);
  const end = promptAt(xt);
  const lit = []; // a blank row is painted too
  const rows = [];

  for (let at = 0; at < end; at++) {
    const painted = col => cellMark(line(at)?.getCell(col)) === mark;

    for (let col = 0; col < xt.cols && lit.at(-1) !== at; col++) if (painted(col)) lit.push(at);
    if (lit.at(-1) === at) rows.push(rowRead(buffer, buffer.viewportY + at, painted));
  }

  // Claude's words end a row above its rule, that row its own to say things in
  if (lit[0] === 0 || lit.at(-1) >= end - 2) throw new Error('Part of what you selected is out of sight');
  return rows.filter(Boolean);
}

/** The words of a node, a line a block, the board's own controls out. */
function plainWords(root) {
  let words = '';

  const walk = node => {
    if (node.nodeType === Node.TEXT_NODE) words += node.data;
    if (node.nodeType === Node.ELEMENT_NODE && node.matches(NOT_WORDS)) return;
    for (const child of node.childNodes) walk(child);
    if (BLOCK_LINES.has(node.nodeName) && words && !words.endsWith('\n')) words += '\n';
  };

  walk(root);
  return words;
}

/** The place of a squashed character in the page: the text node it is in, and where. */
function placeIn(words, index) {
  const spot = words.nodes.findLast(one => one.start <= index);
  let left = index - spot.start;
  let at = 0;

  for (; at < spot.node.data.length; at++) {
    if (spot.node.data[at].replace(SQUASH, '') && left-- === 0) break;
  }

  return { node: spot.node, at };
}

/** What is selected in Claude's terminal, as a range of the transcript: the place its rows stand in, or, where the words
 *  stand in several, the one the terminal is showing, else the newest. Null when the transcript has them not. */
function dragRange(tm, rows) {
  const log = $('#log');
  const texts = [...log.querySelectorAll('.msg .text')].reverse().map(wordsOf);
  let places = rowStands(rows[0], texts);

  for (const row of rows.slice(1)) places = places.map(place => placeGrown(place, row, true)).filter(Boolean);

  const shown = places.length > 1 ? rowPlaces(tm.xt.buffer.active, rows[0].at, texts) : [];

  const place =
    places.find(one => shown.some(at => at.words === one.words && one.from >= at.from && one.from < at.to)) ||
    places[0];

  if (!place) return null;
  const range = document.createRange();
  const start = placeIn(place.words, place.from);
  const end = placeIn(place.words, place.to - 1);

  range.setStart(start.node, start.at);
  range.setEnd(end.node, Math.min(end.at + 1, end.node.data.length));
  return range;
}

/** The turn a message of Claude's is in, from its start to that message. */
function turnTo(msg) {
  const turn = [msg];

  for (let el = msg.previousElementSibling; el; el = el.previousElementSibling) {
    if (!el.matches('.msg')) continue;
    if (!el.matches('.assistant') || el.querySelector('.turnfoot')) break;
    turn.unshift(el);
  }

  return turn;
}

/** A block of what a range of the transcript holds. Part of a `bash` block that is a query by itself is a query. */
function rangeBlock(session, range) {
  const within = range.commonAncestorContainer;
  const holder = /** @type {Element} */ (within.nodeType === Node.ELEMENT_NODE ? within : within.parentElement);
  const start = range.startContainer;
  const from = /** @type {Element} */ (start.nodeType === Node.ELEMENT_NODE ? start : start.parentElement);
  const msg = /** @type {HTMLElement} */ (from.closest('.msg'));
  const pre = holder.closest('pre');
  const text = (pre ? range.toString() : plainWords(range.cloneContents())).replace(/^\s*\n|\s+$/g, '');

  if (!msg || !text.trim()) return null;
  const own = pre && turnBlocks(session, turnTo(msg)).find(block => blockEls.get(block.id) === pre);
  const lang = own?.lang || '';
  let before = own?.before;

  if (before === undefined) {
    const above = document.createRange();

    above.setStart(msg.querySelector('.text') || msg, 0);
    above.setEnd(range.startContainer, range.startOffset);
    before = plainWords(above.cloneContents()).trim().slice(-BEFORE_MOST);
  }

  return {
    id: `${session.id}:selection`,
    kind: blockKind(text) === 'sql' ? 'sql' : blockKind(text, lang, !!holder.closest('pre, code')),
    lang,
    text,
    at: msg.dataset.ts || null,
    before,
    from: 'selection',
  };
}

/** What is selected in a file's tab, cut to what the tab shows; null for nothing. */
function fileRange(tab) {
  const selection = getSelection();

  if (!selection.rangeCount || selection.isCollapsed || !tab.box.contains(selection.anchorNode)) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const body = document.createRange();

  body.selectNodeContents(tab.body);

  if (range.compareBoundaryPoints(Range.START_TO_START, body) < 0) {
    range.setStart(body.startContainer, body.startOffset);
  }

  if (range.compareBoundaryPoints(Range.END_TO_END, body) > 0) range.setEnd(body.endContainer, body.endOffset);
  return range.collapsed ? null : range;
}

const FILE_NOTES = {
  sql: /'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g,
  shell: /'[^']*'|"(?:\\.|[^"\\])*"|(?<!\S)#[^\n]*/g,
}; // its strings too, since `--` in one opens no note

/** Whether a part of a file holds nothing but its notes: words, whatever the file is. */
function onlyNotes(kind, { text, at, whole }) {
  const notes = FILE_NOTES[kind];
  const bare = notes ? whole.replace(notes, one => (/^['"]/.test(one) ? one : ' '.repeat(one.length))) : whole;

  return !bare.slice(at, at + text.length).trim();
}

/** A block of what was selected beside the chat: no message it is of, no words before it. */
const besideBlock = (session, kind, lang, text) => ({
  ...{ id: `${session.id}:selection`, kind, lang, text },
  ...{ at: null, before: '', from: 'selection' },
});

/** The words a range has of anything drawn, as a block. */
function wordsBlock(session, range) {
  const within = range.commonAncestorContainer;
  const holder = /** @type {Element} */ (within.nodeType === Node.ELEMENT_NODE ? within : within.parentElement);
  const pre = holder.closest('pre');
  const text = pre ? range.toString() : plainWords(range.cloneContents());
  const lang = pre?.dataset.lang || '';

  return besideBlock(session, blockKind(text, lang, !!holder.closest('pre, code')), lang, text);
}

/** What is selected in the file's tab that has the keys, as a block: its text to the character, or the words of a view that
 *  draws it, a document's, or of a cover. Null with nothing selected there. */
function fileBlock(session) {
  const tab = [...(fileTabs.get(session.id)?.values() || [])].find(one => one.box?.contains(document.activeElement));

  if (!tab?.file) return null;
  const range = fileRange(tab);

  if (tab.view?.picked) {
    const picked = tab.view.picked(range);

    if (!picked) return null;
    const lang = fileLang(tab.path, tab.text) || '';
    const kind = blockKind(picked.text, lang);

    return besideBlock(session, onlyNotes(kind, picked) ? 'other' : kind, lang, picked.text);
  }

  return range && wordsBlock(session, range);
}

const QUOTES_COMMANDS = /^(?:markdown|json|yaml)$/; // a README, a package's scripts, a workflow: known by what it says

/** What is selected in the changes, a zsh or another tab the board draws, the one that has the keys: the diff's code, with
 *  no number and no + or −. Null with nothing selected there. */
function drawnBlock(session) {
  const on = document.activeElement;
  const zsh = terms.find(tm => tm.kind === 'shell' && tm.id && $(tm.el.body).contains(on));

  if (zsh) {
    const text = zsh.xt.getSelection();

    return text.trim() ? besideBlock(session, blockKind(text), '', text) : null;
  }

  const box = on?.closest(DRAWN);
  const selection = getSelection();

  if (!box || box.matches('.fview') || !selection.rangeCount || selection.isCollapsed) return null;
  if (!box.contains(selection.anchorNode)) return null;
  const range = selection.getRangeAt(0);
  const files = box.id === 'chg' ? changes.files.map(file => ({ file, had: linesIn(file, range) })) : [];
  const lines = files.flatMap(({ had }) => had).filter(({ line }) => line.t !== 'hunk' && line.t !== 'meta');

  if (!lines.length) return wordsBlock(session, range); // a commit's message, a file's name
  const text = lines.map(line => line.text).join('\n');
  const lang = files.find(({ had }) => had.length).file.lang || '';

  return besideBlock(session, blockKind(text, QUOTES_COMMANDS.test(lang) ? '' : lang), lang, text);
}

/** What is selected in the open chat, as a block: in the tab beside it that has the keys, else in its transcript, or in Claude's terminal over it; null when nothing is.
 *  Throws, in words, when it cannot be told whole: rows of the terminal the transcript has nowhere, whose lines may end
 *  elsewhere than the screen's. */
function selectedBlock(session) {
  const beside = fileBlock(session) || drawnBlock(session);

  if (beside) return beside;
  const log = $('#log');

  if (log.dataset.sid !== session.id) return null;
  const picked = getSelection();

  if (!log.hidden) {
    const range = picked.rangeCount && !picked.isCollapsed ? picked.getRangeAt(0) : null;

    return range && log.contains(range.commonAncestorContainer) ? rangeBlock(session, range) : null;
  }

  const tm = terms.find(one => one.kind === 'claude' && one.sessionId === session.id && one.id);

  if (!tm) return null;
  const position = tm.xt.getSelectionPosition(); // xterm's own, where Claude Code leaves the mouse alone
  const rows = position ? ownRows(tm, position) : dragRows(tm);

  if (!rows.length) return null;
  const range = dragRange(tm, rows);

  if (range) return rangeBlock(session, range);
  if (rows.length > 1) throw new Error('What you selected is not in the transcript yet');

  const text = rows[0].cells
    .map((col, index) => (index && col > rows[0].cells[index - 1] + 1 ? ' ' : '') + rows[0].text[index])
    .join('');

  return {
    id: `${session.id}:selection`,
    kind: blockKind(text),
    lang: '',
    text,
    at: null,
    before: '',
    from: 'selection',
  };
}

/** The rows of xterm's own selection, as dragRows gives Claude's. */
function ownRows(tm, { start, end }) {
  const rows = [];

  for (let at = start.y; at <= end.y; at++) {
    rows.push(rowRead(tm.xt.buffer.active, at, col => (at > start.y || col >= start.x) && (at < end.y || col < end.x)));
  }

  return rows.filter(Boolean);
}

/** A block's first line that says something, for a row: its notes and drawn prompts out. */
function blockSays(block) {
  const body = block.kind === 'sql' ? block.text.replace(SQL_NOTES, '') : unprompted(block.text);
  const line = body.split('\n').find(row => row.trim() && !/^\s*#/.test(row)) || block.text;

  return unhidden(line).trim().replace(/\s+/g, ' ').slice(0, 160);
}

const OFFER_GLYPH = '<path d="M5.5 3.8 11.6 8l-6.1 4.2Z"/>'; // where its part draws none

const offerIcon = offer =>
  `<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true">${offer.icon || OFFER_GLYPH}</svg>`;

/** The blocks of the newest reply something here takes, a query or a command before any other. */
function offeredBlocks(session) {
  const all = replyBlocks()
    .map(block => ({ block, list: blockOffers(block, session).list }))
    .filter(one => one.list.length);

  const runs = all.filter(({ block }) => block.kind !== 'other');

  return runs.length ? runs : all;
}

/** A menu's rows of blocks, each what its button does and its first line. */
const offerRows = (offered, place, at = $('#shead')) =>
  offered.map(({ block, list }) => {
    const { offer, says, go } = blockPress(block, list);

    return {
      t: says,
      sub: blockSays(block),
      tip: offer.tip,
      ic: offerIcon(offer),
      offer: true,
      prod: offer.tone === 'production',
      fn: () => go({ at, place }),
    };
  });

const OFFERS_MS = 1500; // a plugin that asks its server first

/** ⌥⌘⏎ */
function hotOffer() {
  const session = state.sessions.get(state.current);

  if (session) void offerNow(session);
  else note($('#shead'), 'No chat open');
  return true;
}

async function offerNow(session) {
  const at = $('#shead');

  const answered = block =>
    Promise.race([blockOffers(block, session).all, new Promise(resolve => setTimeout(resolve, OFFERS_MS))]);

  let picked;

  try {
    picked = selectedBlock(session);
  } catch (error) {
    return note(at, error.message, true);
  }

  const blocks = picked ? [picked] : replyBlocks();

  await Promise.all(blocks.map(answered));
  if (state.current !== session.id) return; // it was that chat's

  if (picked) {
    const [offer] = blockOffers(picked, session).list;

    if (offer) return pressOffer(offer, picked, { at, place: 'key' });
    return note(at, picked.kind === 'other' ? 'What you selected is no query or command' : nobodyTakes(picked));
  }

  const offered = offeredBlocks(session);

  if (offered.length === 1) return blockPress(offered[0].block, offered[0].list).go({ at, place: 'key' });
  if (offered.length) return offerMenu(session, offered);
  const runs = blocks.find(block => block.kind !== 'other');

  note(at, runs ? nobodyTakes(runs) : 'No query or command in the last reply');
}

const nobodyTakes = block =>
  block.kind === 'sql' ? 'Nothing here takes a query: that is a plugin’s to do' : 'This chat has no folder for a shell';

/** The short list of several, in the pane the chat is in: a digit or ⏎ picks. */
function offerMenu(session, offered) {
  const pane = $(GEL[Math.max(0, placeOf(session).indexOf('chat'))].body).getBoundingClientRect();
  const rows = offerRows(offered, 'key').map((row, index) => (index < 9 ? { ...row, key: index + 1 } : row));

  const top = Math.max(pane.top, $('#shead').getBoundingClientRect().bottom); // it floats over a column of one pane

  ctxShow([{ head: 'In the last reply' }, ...rows], pane.left + 12, top + 8, 'offers');
}
