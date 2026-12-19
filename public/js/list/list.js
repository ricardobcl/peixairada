// ---- the chat list: shown or hidden, and its width -------------------------------------------------------------------
// Hidden (2026-10-25; folded to a rail of squares from 2026-09-22): the list out of the layout and the chat the whole
// width (main.lhide) — the rail's switch (its first of two, rail.js) or ⌥⌘B (⌘B until 2026-10-02, VS Code's key for its sidebar — the chat list is the column beside the chat). As
// every ⌥⌘ letter, it is forwarded from the pane's pages: VS Code Web gives up its ⌥⌘B (the secondary side bar) and
// keeps its ⌘B, and GitHub its bold. What only narrows the list — a filter, a person, a project — shows it again
// (showList). Shown, its scroll is where it was, and the rings made anew turn in step (phaseAnims).
function applyList() {
  const hide = !!prefs.listHidden;
  const list = $('#sessions');

  if (hide && !$('#main').classList.contains('lhide')) applyList.top = $('#slist').scrollTop; // display: none forgets it
  $('#main').classList.toggle('lhide', hide);
  emit('place:changed');
  list.style.width = `${prefs.sessionsWidth}px`;

  if (!hide && applyList.top != null) {
    $('#slist').scrollTop = applyList.top;
    applyList.top = null;
    followCard();
    phaseAnims();
  }
}

function setList(show) {
  if (show === !prefs.listHidden) return;
  prefs.listHidden = !show;
  savePrefs();
  applyList();
}

// The PRs place (2026-12-14, prs-place.js): every PR of yours where the chats are listed. Here, since whatever brings
// the chats back (showList) leaves it.
const pp = { on: false };

function toggleList() {
  if (prefs.space) return showList(true);
  setList(!!prefs.listHidden);
}

/** The list back. In Space (2026-11-18) only when asked for it — the rail's switch, ⌥⌘B, a filter, a project —, which
 *  leaves Space: Space shows every chat, whatever narrows the list. */
function showList(leave = false) {
  if (leave) placeBar()?.shut(); // a filter, a project, a view: the chats, not the PRs or a plugin's place

  if (prefs.space) {
    if (!leave) return;
    prefs.space = false;
    savePrefs();
    applySpace();
  }

  setList(true);
  applyList();
}

applyList();

{
  // The left button only (2026-10-03: a right or ⌃-click started a drag whose mouseup the context menu swallowed, and
  // the column followed the bare pointer); the list's left edge is read once, at the press — read per move, it was a
  // layout after every width written.
  const splitter = $('#splitter');

  let dragging = false;
  let left = 0;

  splitter.addEventListener('mousedown', event => {
    if (event.button !== 0 || event.ctrlKey) return;
    dragging = true;
    left = $('#sessions').getBoundingClientRect().left;
    splitter.classList.add('drag');
    document.body.style.userSelect = 'none';
    event.preventDefault();
  });

  // …and it snaps to the list's own width and to half the window (2026-10-11), with a bump on the trackpad as it does
  let snapped = null;

  window.addEventListener('mousemove', event => {
    if (!dragging) return;

    const width = Math.round(Math.max(300, Math.min(innerWidth * 0.6, event.clientX - left)));
    const stop = [LIST_W, Math.round(innerWidth / 2)].find(snapWidth => Math.abs(width - snapWidth) <= SNAP_PX);

    prefs.sessionsWidth = stop ?? width;
    if (stop && snapped !== stop) haptic('alignment');
    snapped = stop ?? null;
    $('#sessions').style.width = `${prefs.sessionsWidth}px`;
  });

  window.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    splitter.classList.remove('drag');
    document.body.style.userSelect = '';
    savePrefs();
  });
}

// A bump on the trackpad (2026-10-11, Apple's alignment and level haptics): the app's shell performs it — only under a
// hand on a Force Touch trackpad, so the page says when, never whether — for a divider snapping to a stop, a tab
// dropped into the other half, the timeline's thumb crossing a run of days. A browser has none; `haptic:<kind>` in
// motion() either way.
const SNAP_PX = 8;
const LIST_W = 380; // a divider's pull towards a stop; the list's own width (prefs' default)

function haptic(kind = 'alignment') {
  noteMotion(null, `haptic:${kind}`);
  if (inApp) post({ type: 'haptic', kind });
}
