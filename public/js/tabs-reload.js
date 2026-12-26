// ---- the chat column across a reload (2026-10-16) ---------------------------------------------------------------
// Every chat's tabs were the page's memory alone: the pages it opened, its folder's editor, its split, which half each
// tab is in. A reload of the board — an update's, a restart's (pageFollows), ⌥⌘R, a new key, a web process WebKit
// ended — forgot them, and the strip came back with claude and the zsh alone while the shell kept the pages' views,
// unseen. Kept in sessionStorage, which lives as long as the board's web view does, as those views do: a reload finds
// the tabs and the shell shows each view as it stood. Written a moment after syncTerm (every change to a tab goes
// through it) and as the page goes; read before the stream's first snapshot, which prunes it.
// In the app they are back after it is quit too (2026-12-24): a copy in localStorage, read when the web view is a new
// one. That one is a file, so what may not be in one is left out of it (forDisk). In a browser a new tab starts clean.
const TABS_STORE = 'peixairada-tabs';
const TABS_KEPT = 'peixairada-tabs-kept';

// What an address may carry that lets its holder in: a page's with one of these is not written down, nor one with a name
// and a password in it.
const SECRET_AT =
  /^\w+:\/\/[^/?#]*@|[?&#;](?:[\w.-]*(?:token|tkn|secret|passw(?:or)?d|signature|credential)|sig|key|code|ticket|auth|sid)=/i;

/** The tabs as they may be on disk. The editor's address has VS Code Web's token in it: its folder alone, the address
 *  asked for again when the tab is looked at (wakeEditor). A logged-in page, a tab with nothing on it, and an address
 *  with a secret in it are not kept. */
function forDisk(now) {
  const editor = url => asleepAt(folderOf(`ide:${url}`));

  const say = key => {
    if (!key) return key;
    if (key.startsWith('ide:')) return `ide:${editor(pageUrl(key))}`;
    return isBlankTab(key) || isWaitTab(key) || isLoggedTab(key) || (isPageTab(key) && SECRET_AT.test(pageUrl(key)))
      ? null
      : key;
  };

  const each = (entries, change) => entries.map(([id, value]) => [id, change(value)]);
  const said = keys => keys.map(say).filter(Boolean);
  const byKey = entries => entries.map(([key, value]) => [say(key), value]).filter(([key]) => key);
  const folders = new Set([...state.sessions.values()].map(session => session.cwd));

  return {
    ...now,
    gh: each(now.gh, said),
    order: each(now.order, said),
    tabs: each(now.tabs, keys => keys.map(say)),
    homes: each(now.homes, byKey),
    titles: byKey(now.titles),
    urls: byKey(now.urls).filter(([key, url]) => !key.startsWith('ide:') && !SECRET_AT.test(url)),
    ide: now.ide.filter(([cwd]) => folders.has(cwd)).map(([cwd, url]) => [cwd, editor(url)]),
    wt: each(now.wt, urls => urls.map(editor)),
    labels: now.labels.map(([url, label]) => [editor(url), label]),
    closed: each(now.closed, gone =>
      gone.filter(entry => say(entry.key)).map(entry => ({ ...entry, key: say(entry.key) })),
    ),
    blanks: [],
    place: null,
  };
}

let placeWas = null; // the place that was open as the page went, till it is open again

/** That place open again, its chat back under it (`there`; not when you have gone elsewhere since), as the rail opens it:
 *  what it was opened with is not handed again, so it starts nothing by itself. */
function placeAgain(there = true) {
  const id = placeWas;

  placeWas = null;
  if (id && there && !placeOpen()) PLACES.find(spec => spec.id === id)?.open?.();
}

hear('place:changed', keepTabsSoon);

function keepTabs() {
  clearTimeout(keepTabs.t);
  keepTabs.t = null;

  const now = {
    gh: [...state.paneGh],
    ide: [...state.paneIde],
    wt: [...state.paneWt],
    labels: [...ideLabels],
    urls: [...paneUrls],
    titles: [...pageTitles].filter(([key]) => [...state.paneGh.values()].some(keys => keys.includes(key))),
    tabs: [...tabs],
    homes: [...homes].map(([id, halves]) => [id, [...halves]]),
    order: [...tabOrder],
    splits: [...splits],
    auto: [...autoSplit],
    stacked: [...stacked],
    zoomed: [...zoomed],
    trees: [...trees],
    seen: [...tileSeen],
    changes: [...changesOpen],
    timeline: [...timelineOpen],
    subagents: [...agentsOpen],
    subagentsAt: [...agentsAt],
    xtabs: [...xTabs],
    files: filesKept(),
    narrow: [...tvNarrow],
    prs: [...changes.pr],
    commits: [...changes.commit],
    scopes: [...changes.own],
    diffs: [...changes.tops],
    blanks: [...blanks],
    closed: [...closedTabs].map(([id, gone]) => [id, gone.filter(entry => !isShellTab(entry.key))]),
    reviews: [...reviews],
    comments: [...edits],
    focus: focusG,
    place: placeOpen()?.id ?? placeWas,
  };

  const json = JSON.stringify(now);

  if (json === keepTabs.was) return;

  try {
    sessionStorage.setItem(TABS_STORE, json);

    // before the first snapshot nothing is known of the chats, and what was kept stands
    if (inApp && state.sessions.size) {
      const kept = JSON.stringify(forDisk(now));

      if (/\btkn=/.test(kept)) throw new Error('the editor’s token in what is kept'); // never, whatever is added above
      localStorage.setItem(TABS_KEPT, kept);
    }

    keepTabs.was = json;
  } catch {
    // storage refused: the tabs last as long as the page, as before
  }
}

function keepTabsSoon() {
  if (!keepTabs.t) keepTabs.t = setTimeout(keepTabs, 400);
} // a function, so syncTerm may call it before this line has run

try {
  const json = sessionStorage.getItem(TABS_STORE) || (inApp && localStorage.getItem(TABS_KEPT));
  const kept = json && JSON.parse(json);

  if (kept) {
    for (const [map, entries] of [
      [state.paneGh, kept.gh],
      [state.paneIde, kept.ide],
      [state.paneWt, kept.wt],
      [ideLabels, kept.labels],
      [paneUrls, kept.urls],
      [pageTitles, kept.titles],
      [tabs, kept.tabs],
      [tabOrder, kept.order],
      [zoomed, kept.zoomed],
      [tileSeen, kept.seen],
      [changes.pr, kept.prs],
      [changes.commit, kept.commits],
      [changes.own, kept.scopes],
      [changes.tops, kept.diffs],
      [blanks, kept.blanks],
      [closedTabs, kept.closed],
      [tvNarrow, kept.narrow],
      [reviews, kept.reviews],
      [edits, kept.comments],
      [agentsAt, kept.subagentsAt],
      [xTabs, kept.xtabs],
    ]) {
      for (const [key, value] of entries || []) map.set(key, value);
    }

    filesBack(kept.files);
    for (const [id, entries] of kept.homes || []) homes.set(id, new Map(entries));

    for (const [set, ids] of [
      [splits, kept.splits],
      [autoSplit, kept.auto],
      [stacked, kept.stacked],
      [changesOpen, kept.changes],
      [timelineOpen, kept.timeline],
      [agentsOpen, kept.subagents],
    ]) {
      for (const id of ids || []) set.add(id);
    }

    blankSeq = Math.max(blankSeq, ...[...blanks.values()].flat().map(blank => blank.n));

    reviewSeq = Math.max(
      reviewSeq,
      ...[...reviews.values()].flatMap(review => review.items.map(comment => comment.id)),
    );

    for (const [id, tree] of kept.trees || []) if (tree && typeof tree === 'object') trees.set(id, tree);
    ensureGroups(Math.max(2, ...[...trees.values()].flatMap(leavesOf).map(group => group + 1))); // the tiles' markup before anything reads a group
    focusG = Number.isInteger(kept.focus) && kept.focus >= 0 && kept.focus < GEL.length ? kept.focus : 0;
    placeWas = kept.place ?? null;
    keepTabs.was = json;
  }
} catch {
  // none, or not ours to read: nothing to give back
}

addEventListener('pagehide', keepTabs);
