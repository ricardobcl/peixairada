// ---- find in a file (2026-12-24) ------------------------------------------------------------------------------------
// Its text as drawn, the numbers beside it left out; a tree of JSON is looked through whole, folded or not, by its own
// find, which draws what it found in place of the tree.
const fileFound = () => fileOn(state.sessions.get(find.sid), find.key);
const fileTreeOf = (key, session) => fileOn(session, key)?.view?.tree || null;

findKind({
  id: 'filetree',
  hint: 'In this file',
  takes: (key, session) => !!fileTreeOf(key, session),
  host: findPane,
  // a match is a piece it found, by its place among them: the tree marks its words itself
  run() {
    find.hits = Array.from({ length: fileFound()?.view?.tree?.find(find.word) || 0 }, (_, index) => index);
    find.at = find.hits.length ? 0 : -1;
    if (find.hits.length) this.go(0);
  },
  light() {},

  go(at) {
    const { body } = fileFound();
    const pieces = () => body.querySelectorAll('.jsnh');
    const more = () => /** @type {HTMLElement | null} */ (body.querySelector('[data-jhits]'));

    while (pieces().length <= at && more()) more().click(); // it draws them a few at a time
    pieces().forEach((piece, index) => piece.classList.toggle('now', index === at));
    const range = document.createRange();
    const piece = pieces()[at];

    if (!piece) return;
    range.selectNodeContents(piece.querySelector('mark') || piece);
    showHit(body, range);
  },
  shut: () => fileFound()?.view?.tree?.find(''),
});

findKind({
  id: 'file',
  hint: 'In this file',
  takes: (key, session) => !!fileOn(session, key) && !fileOn(session, key).view?.aside, // a page's words are not the board's
  host: findPane,
  root: () => fileFound()?.body || document.createElement('div'),
  take: el => !el.closest('.fln, .fvn, .btn'),
  over: () => (fileFound()?.body.querySelector('thead') ? 30 : 0),
});
