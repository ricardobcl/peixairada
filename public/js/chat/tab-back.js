// ---- a closed tab back (2026-12-24, ⇧⌘T) -------------------------------------------------------------------------
// Every tab closed is remembered with its pane and its place, by chat, and ⇧⌘T brings the last one back there, then the
// one before it: as a browser's. A page comes back at the address it stood at, a plugin's tab as its kind makes it, a
// zsh only while the server holds its end (UNDO_CLOSE_MS: the strip's Undo is the same way back). Vim is quit, not
// closed, and a new tab with nothing on it is nothing to miss: neither is remembered.
const closedTabs = new Map(); // chat id → its closed tabs, the last closed last
const CLOSED_MAX = 25;

/** What tab `key` takes with it as it closes: its pane and place, and what it was. Read before it goes. */
function closing(session, key) {
  const split = isSplit(session);
  const group = split ? homeOf(session, key) : 0;
  const strip = keysIn(session, group);
  const inList = list => (list || []).indexOf(key);
  const pages = inList(state.paneGh.get(session.id));
  const parts = inList(xTabs.get(session.id));
  const folder = (state.paneWt.get(session.id) || []).indexOf(pageUrl(key));

  return {
    sid: session.id,
    key,
    g: group,
    i: strip.indexOf(key),
    split,
    tree: trees.get(session.id) || null,
    label: tabSaid(session, key),
    at: Math.max(pages, parts, folder), // its place among its kind
    worktree: folder >= 0,
    was: kindOf(key)?.was?.(session, key) ?? null, // what its kind kept of it
    until: 0,
  };
}

/** A tab's name in a row of words. */
function tabSaid(session, key) {
  if (isShellTab(key)) return shLabel(session, key);
  if (key === 'agents') return 'sub-agents';
  if (kindOf(key)) return kindOf(key).label(session, key).t;
  if (isPageTab(key)) return pageTitles.get(key) || paneLabel(paneUrl(key));
  if (isPaneTab(key)) return ideLabel(key) || 'VS Code';
  return key;
}

function noteClosed(gone) {
  const closed = (closedTabs.get(gone.sid) || []).filter(entry => entry.key !== gone.key);

  closedTabs.set(gone.sid, [...closed, gone].slice(-CLOSED_MAX));
}

/** A closed tab let go of: it ended for good, or it is back. */
function forgetClosed(gone) {
  const closed = (closedTabs.get(gone.sid) || []).filter(entry => entry !== gone);

  if (closed.length) closedTabs.set(gone.sid, closed);
  else closedTabs.delete(gone.sid);
}

/** The closed tabs that can come back, the last one last: not one open again since, nor one whose plugin is gone. */
const canReopen = session =>
  (closedTabs.get(session.id) || []).filter(
    ({ key }) =>
      // a zsh here is closed whatever the last snapshot says of it: one sent before its close may come after it
      (isShellTab(key) || !tabsByKind(session).includes(key)) && (!key.startsWith('x:') || kindOf(key)),
  );

/** The tab on the chat again, before any pane shows it. False when it cannot be. */
async function tabAgain(session, gone) {
  const { key, at } = gone;

  const back = (map, value) => {
    const list = map.get(session.id) || [];

    map.set(session.id, list.toSpliced(at < 0 ? list.length : at, 0, value));
    return true;
  };

  if (isShellTab(key)) return keepShell(session, gone);
  if (key === 'changes') return !!changesOpen.add(session.id);
  if (key === 'timeline') return !!timelineOpen.add(session.id);
  if (key === 'agents') return !!agentsOpen.add(session.id);

  if (kindOf(key)) {
    kindOf(key).again?.(session, key, gone.was);
    return back(xTabs, key);
  }

  if (isPageTab(key)) return back(state.paneGh, key);
  if (gone.worktree) return back(state.paneWt, pageUrl(key));
  if (session.cwd) state.paneIde.set(session.cwd, pageUrl(key));
  return !!session.cwd;
}

/** A closed zsh kept by the server, if it still can be. */
async function keepShell(session, gone) {
  const id = gone.key.slice('shell:'.length);

  await gone.ending; // its close, still on its way to the server
  if (zshClosed.get(session.id)?.key === gone.key) zshClosed.delete(session.id);

  try {
    await api('POST', `/api/terminals/${id}/keep`);
  } catch {
    return false; // ended: whoever asked says so
  }

  const shell = (state.sessions.get(session.id)?.shells || []).find(term => term.id === id);

  if (shell) shell.closing = null; // the server's word follows
  return !!shell;
}

/** A tab that is back, in the pane it was in: that pane is made again where closing the tab folded it. */
function putBack(session, gone) {
  const { key, g: group, tree } = gone;
  const panes = groupsOf(session);
  const had = tree ? leavesOf(tree).filter(leaf => leaf !== group) : [];

  if (!gone.split || (isSplit(session) && panes.includes(group))) {
    if (gone.split) homesOf(session).set(key, group);
    setTab(session, key);
  } else if (had.length > 1 && had.join() === panes.join()) {
    trees.set(session.id, tree);
    homesOf(session).set(key, group);
    zoomed.delete(session.id);
    setTab(session, key);
  } else openNewTab(session, key);

  // the order is by kind, or yours, which still has its place
  if (state.current !== session.id) return;
  syncTerm(session);
  focusBoard();
  focusTerm();
}

const homesOf = session => homes.get(session.id) || homes.set(session.id, new Map()).get(session.id);

let reopening = false; // one at a time: a held key, or two presses, take one each

/** The last closed tab of the chat that can come back, back. Says so when there is none. */
async function reopenTab(session) {
  if (reopening) return;
  reopening = true;

  try {
    for (let gone = canReopen(session).at(-1); gone; gone = canReopen(session).at(-1)) {
      forgetClosed(gone);

      if (await tabAgain(session, gone)) {
        const now = state.sessions.get(session.id);

        if (now) putBack(now, gone);
        return;
      }
    }
  } finally {
    reopening = false;
  }

  note($('#shead'), 'No closed tab to bring back');
}

function hotReopen() {
  const session = state.sessions.get(state.current);

  if (!session) return noChat();
  reopenTab(session);
}

/** The strip's Undo: that zsh, whatever closed after it. */
async function undoClose(session) {
  const gone = zshClosed.get(session.id);

  if (!gone) return;
  forgetClosed(gone);

  if (await keepShell(session, gone)) {
    const now = state.sessions.get(session.id);

    if (now) putBack(now, gone);
  } else {
    syncTerm(state.sessions.get(session.id) || session);
    note($('#shead'), 'Too late — it has ended', true);
  }
}

/** The row that does it, in ＋'s list and the launcher: named for the tab, none with nothing to bring back. */
const reopenRow = session => {
  const gone = canReopen(session).at(-1);

  return gone ? { t: `Bring back ${gone.label}`, ic: BACK_GLYPH, k: '⇧⌘T', fn: hotReopen } : null;
};
