// ---- find in the changes and the timeline (2026-12-21) --------------------------------------------------------------
// The changes are searched across every file, their names too, each file's count on its head and in the list of them. The
// timeline is read from its end, as the chat beside it is, with nothing folded while it is searched: a fold says how
// many are in it, not what.
const FILE_HEAD = 34; // px a file's name keeps at the top while its lines go by

/** The changes' counts, a file's matches by its path. */
function changesCount() {
  const by = new Map();

  for (const { startContainer } of find.on && find.kind.id === 'changes' ? find.hits : []) {
    const path = startContainer.parentElement.closest('.cfile')?.dataset.path;

    by.set(path, (by.get(path) || 0) + 1);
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
  over: () => FILE_HEAD,
  take: el => !!el.closest('.cdiff .dl > code, .cdiff .fh') && !el.closest('em'),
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
