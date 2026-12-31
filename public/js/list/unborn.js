// ---- a new chat no chat has heard of yet (2026-12-31) ---------------------------------------------------------------
// Claude Code asks before it registers: whether you trust the folder, a theme, a login. Until it is answered there is no
// session, so no card, and its terminal, once left, was found nowhere. A row at the top of the list opens it again. One
// that starts registers in a moment: heard of as it starts, it has BORN_MS to.
const BORN_MS = 4000;
const unborn = new Map(); // a terminal's id -> its summary

function bornIs(terminals) {
  unborn.clear();
  for (const term of terminals) unborn.set(term.id, term);
}

function bornHeard(term) {
  if (term.shell || term.editor || term.run != null) return;

  if (term.sessionId || term.exited !== null) {
    if (unborn.delete(term.id)) renderBoardSoon();
  } else if (!unborn.has(term.id)) {
    unborn.set(term.id, { ...term, early: true });

    setTimeout(() => {
      const still = unborn.get(term.id);

      if (!still) return;
      still.early = false;
      renderBoardSoon();
    }, BORN_MS);
  }
}

/** Over every lane: what it waits on is yours to answer. */
function bornRows(items, project) {
  const rows = [...unborn.values()].filter(term => !term.early && inProject(term, project));

  items.unshift(
    ...rows.map(term => {
      const on = terms.some(tm => tm.id === term.id);

      return {
        key: `born:${term.id}`,
        html: `<button type="button" class="gsep gborn${on ? ' on' : ''}" data-born="${esc(term.id)}" title="Claude Code asks something before it starts a chat, such as whether you trust the folder: its terminal has the question"><b>New chat</b><span>${noFolder(term.cwd) ? 'no folder' : esc(folderName(term.cwd))}</span><em>asks in its terminal</em></button>`,
      };
    }),
  );
}

/** The column on a chat with no session: its folder over its terminal. */
function showUnborn(term, words = 'new chat') {
  leaveChat(
    `<h2>${noFolder(term.cwd) ? '' : `<span class="repo">${esc(folderName(term.cwd))}</span>`}<span class="sep"></span><span class="t">${words}</span></h2>`,
    '<div class="empty">Say something in the terminal below — the transcript shows up here once Claude has written it.</div>',
    repoColor(term.cwd),
  );

  renderBoard();
  attachTerm(curTerm(), term);
}

$('#slist').addEventListener('click', event => {
  const row = /** @type {Element} */ (event.target).closest('.gborn');
  const term = row && unborn.get(/** @type {HTMLElement} */ (row).dataset.born);

  if (!term) return;
  placeShut(null, 'main');
  showUnborn(term);
  renderBoardSoon(); // the row lit
});
