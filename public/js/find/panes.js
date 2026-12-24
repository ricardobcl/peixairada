// ---- find in the changes and the timeline (2026-12-21) --------------------------------------------------------------
// The changes are searched across every file, their names too, each file's count on its head and in the list of them. The
// timeline is read from its end, as the chat beside it is, with nothing folded while it is searched: a fold says how
// many are in it, not what.
const FILE_HEAD = 34; // px a file's name keeps at the top while its lines go by

/** What names a file of the diff, or a commit's message (diff.js), which has only that. */
const diffName = file => file.name || file.sec.querySelector('.fh bdi');

/** The changes' matches, in their lines (diff.js) and not in the page: most of a long diff is not drawn. */
function changesHits(word) {
  const out = [];

  const look = (text, file, line) => {
    for (let from = text.indexOf(word); from >= 0; from = text.indexOf(word, from + word.length)) {
      out.push({ file, line, from, to: from + word.length });
    }
  };

  for (const file of [...(changes.message ? [changes.message] : []), ...changes.files]) {
    if (out.length >= FIND_MAX) break;
    look(foldText(diffName(file).textContent), file, null);
    for (const line of file.lines) look((line.folded ??= foldText(line.text)), file, line);
  }

  return out.slice(0, FIND_MAX);
}

/** Where a match is on the page, as findIn says one; null while its line is not drawn. */
function changesRange({ file, line, from, to }) {
  if (line?.block.bare) return null;

  const walk = document.createTreeWalker(
    line ? diffRow(line).querySelector('code') : diffName(file),
    NodeFilter.SHOW_TEXT,
  );

  const at = { startContainer: null, startOffset: 0, endContainer: null, endOffset: 0 };

  for (let past = 0; walk.nextNode() && !at.endContainer;) {
    const { length } = /** @type {Text} */ (walk.currentNode);

    if (!at.startContainer && from < past + length) {
      Object.assign(at, { startContainer: walk.currentNode, startOffset: from - past });
    }

    if (to <= past + length) Object.assign(at, { endContainer: walk.currentNode, endOffset: to - past });
    past += length;
  }

  return at.endContainer ? new StaticRange(at) : null;
}

/** How far down the diff a match is, 0 to 1, drawn or not. */
function changesPlace({ file, line }, long) {
  if (!line) return file.sec.offsetTop / long;
  const { bare, el, from } = line.block;

  return (
    (bare
      ? el.offsetTop + (el.offsetHeight / Math.min(DIFF_BLOCK, file.lines.length - from)) * (line.at - from)
      : diffRow(line).offsetTop) / long
  );
}

let changesMarked = null; // the matches the marks down the edge are of

function changesLight() {
  const { hits, at } = find;
  const root = $('#chg .cdiff');

  lightHits(hits.map(changesRange).filter(Boolean), hits[at] && changesRange(hits[at]));
  if (changesMarked === hits && hits.length) return;
  changesMarked = hits;
  findTicks(root?.parentElement, root ? hits.map(hit => changesPlace(hit, root.scrollHeight)) : []);
}

/** The changes' counts, a file's matches by its path. */
function changesCount() {
  const by = new Map();

  for (const { file } of find.on && find.kind.id === 'changes' ? find.hits : []) {
    by.set(file.path, (by.get(file.path) || 0) + 1);
  }

  for (const el of document.querySelectorAll('#chg :is(.cfile > .fh, .cf)')) {
    const file = /** @type {HTMLElement} */ (el);
    const count = by.get(/** @type {HTMLElement} */ (file.closest('[data-path]')).dataset.path);

    if (count) file.dataset.found = String(count);
    else delete file.dataset.found;
  }
}

findKind({
  id: 'changes',
  hint: 'In the changes',
  takes: key => key === 'changes',
  host: findPane,
  root: () => $('#chg .cdiff') || $('#chg'),
  hits: changesHits,
  same: (hit, was) =>
    !!was && hit.file.path === was.file.path && hit.line?.at === was.line?.at && hit.from === was.from,
  light: changesLight,
  go: hit => {
    if (hit.line) drawBlock(hit.line.block);
    showHit($('#chg .cdiff'), changesRange(hit), FILE_HEAD);
    drawNear();
    changesLight();
  },
  ran: changesCount,
  shut: changesCount,
});

/** Whether the timeline is being searched, and so draws everything (tvScope). */
const findsTimeline = () => find.on && find.kind.id === 'timeline';

/** The timeline drawn with more in it, or less: what was at its top stays there. */
function timelineAgain() {
  const session = state.sessions.get(state.current);
  const list = $('#tv .tvl');

  if (!session || !list || $('#tv').hidden) return;
  const rows = () => /** @type {HTMLElement[]} */ ([...list.querySelectorAll('.tvr[data-ms]')]);
  const { top } = list.getBoundingClientRect();
  const first = rows().find(row => row.getBoundingClientRect().bottom > top);
  const off = first ? first.getBoundingClientRect().top - top : 0;
  const ms = Number(first?.dataset.ms);

  renderTimeline(session);
  const same = first && rows().find(row => Number(row.dataset.ms) >= ms);

  if (same) list.scrollTop += same.getBoundingClientRect().top - top - off;
}

findKind({
  id: 'timeline',
  hint: 'In the timeline',
  newest: true,
  takes: key => key === 'timeline',
  host: findPane,
  root: () => $('#tv .tvl'),
  take: el => !!el.closest('.tvr .ct'),
  over: () => Math.max(0, find.box.getBoundingClientRect().bottom - $('#tv .tvl').getBoundingClientRect().top),
  open: timelineAgain,
  shut: timelineAgain,
});
