const termLive = session => !!(session?.terminal && session.terminal.exited === null);

/** The chat's zsh tabs (2026-10-13: ⌘T opens another beside the first): every live one, oldest first — the server's
      `shells`, each its tab `shell:<terminal id>`. */
const shellsOf = session =>
  (session?.shells || (session?.shell ? [session.shell] : [])).filter(term => term.exited === null && !term.closing); // a closed one held for its Undo is no tab

// …and a vim of the in-app editor's is one of those tabs (2026-10-21, `editor`), never the chat's zsh; nor is a run's
// (`run`, 2026-12-20: a plugin's command, runInTab)
const zshsOf = session => shellsOf(session).filter(term => !term.editor && !term.run);
const shellLive = session => zshsOf(session).length > 0;
const isShellTab = key => /^shell:/.test(key || '');
const shellOfTab = (session, key) => shellsOf(session).find(term => `shell:${term.id}` === key) || null;
const isVimTab = (session, key) => !!shellOfTab(session, key)?.editor;
// Which tab a chat is on — page state, per chat: 'chat' (the claude session while it runs here, else the rendered
// chat), 'shell:<id>' while a zsh of it lives, or one of its pages in the app's pane — 'gh:<url>' a GitHub page (a PR each),
// 'ide:<url>' its folder's editor (2026-09-20). The pages a chat opened are remembered here (state.paneGh per chat,
// state.paneIde per folder), so they come back with the chat; a tab whose page is gone falls back to the chat.
const tabs = new Map();
// Split, each tab belongs to one half's strip (2026-09-25): the chat's strip on the left and
// everything else on the right, until a tab is dragged across (moveTab). Written down only for the tabs that
// moved, and forgotten with the split — the next one starts from claude on the left again.
const homes = new Map(); // chat id → Map(tab → half), while that chat is split

const homeOf = (session, key) => {
  const half = homes.get(session.id)?.get(key) ?? (key === 'chat' ? 0 : 1);

  if (!isTiled(session)) return half;
  const gs = groupsOf(session); // a tile that went: its tabs went to the one beside it (closeTile), anything else to the first but the chat's

  if (gs.includes(half)) return half;
  const chatAt = key === 'chat' ? null : homeOf(session, 'chat');

  return gs.find(group => group !== chatAt) ?? gs[0];
};

/** The tabs a half's strip lists: every one of the chat's with one half, its own with two. */
const keysIn = (session, half) =>
  !isSplit(session) ? (half ? [] : tabKeys(session)) : tabKeys(session).filter(key => homeOf(session, key) === half);

const isPaneTab = key => /^(ghk?\d*|ide):/.test(key || '');
const isPageTab = key => /^ghk?\d*:/.test(key || ''); // a web page's: gh:<url>, or gh2:<url>… for the same page again
// a plugin's page logged in (2026-12-20, openPage): ghk:<url>, ghk2:<url>…, a store of its own in the shell — a plain
// open of the same page never reuses one, nor a logged-in one a plain tab
const isLoggedTab = key => /^ghk\d*:/.test(key || '');

/** What each half is showing, read against the tabs it actually has now: a key that is gone falls away, and a
      half whose tab went shows the first of its own that is left — or nothing, which is what an emptied half says. */
function placeOf(session) {
  if (!session) return [null, null];

  const place = tabs.get(session.id) || [];
  const gs = groupsOf(session);

  return Array.from({ length: Math.max(2, ...gs.map(half => half + 1)) }, (_, half) => {
    if (!gs.includes(half)) return null;
    const ks = keysIn(session, half);

    return ks.includes(place[half]) ? place[half] : ks[0] || null;
  });
}

// Where each page actually is (2026-09-21): the key says where it was opened, the shell reports every navigation
// (peixPaneUrl, a KVO watch on the view's url), so a PR followed into a file or a review shows — and copies — the
// address on screen. Kept per key, so switching tabs and coming back keeps it; the shell re-sends on every pane
// message, which is what gives it back after a board reload.
const paneUrls = new Map();
let addrEdit = null; // a page's address being edited, { sid, key, q } (addrEditAt)
const bareUrl = url => url.replace(/^https?:\/\//, '');

/** An address as the strip shows it: no scheme, the host quieter than the rest (2026-10-11). */
const urlHtml = url => {
  const bare = bareUrl(url);
  const slash = bare.indexOf('/');

  return slash < 0
    ? `<span class="h">${esc(bare)}</span>`
    : `<span class="h">${esc(bare.slice(0, slash + 1))}</span>${esc(bare.slice(slash + 1))}`;
};

// The editor's address is its folder (2026-10-12): VS Code Web's is 127.0.0.1:7332/?folder=%2FUsers%2F… — it says
// VS Code · storefront, the URL in its tooltip, and a click still copies the URL.
const ideName = url => {
  try {
    const folder = new URL(url).searchParams.get('folder');

    return folder ? folder.replace(/\/+$/, '').split('/').pop() : '';
  } catch {
    return '';
  }
};

const ideLabels = new Map(); // a worktree's editor (2026-10-13): its URL → `<repo> @ <branch>`, the name of its tab
const ideLabel = key => ideLabels.get(pageUrl(key)) || null;

/** A PR's page as its tab says it, the number first: what a narrow strip cuts is the end. Its page of files or
 *  commits after it. Null for any other page. */
function prName(url) {
  const match = /^https:\/\/github\.com\/[^/]+\/([^/]+)\/pull\/(\d+)(?:\/(\w+))?/.exec(url);

  return match && { number: `#${match[2]}`, repo: match[1], at: match[3] || '' };
}

const prNameHtml = ({ number, repo, at }) =>
  `<b class="tnum">${esc(number)}</b> <span class="h">${esc(repo)}${at ? ` · ${esc(at)}` : ''}</span>`;

const addrHtml = (key, url) => {
  if (key.startsWith('ide:') && (ideLabel(key) || ideName(url))) {
    return `<span class="h">VS Code · </span>${esc(ideLabel(key) || ideName(url))}`;
  }

  const pr = prName(url);

  return pr ? prNameHtml(pr) : urlHtml(url);
};

const pageUrl = key => key.slice(key.indexOf(':') + 1); // where a tab was opened — all the shell reads of its key
const purlTip = (key, url) => `${url} — ${isPageTab(key) ? 'click to change it' : 'click to copy'}`; // a page's address is edited, the editor's copied (2026-10-27)
const paneUrl = key => paneUrls.get(key) || pageUrl(key);

/** An address at a page: the page, or further into it — a PR's files, a comment on it, its checks. */
const atPage = (addr, url) => {
  const trimmed = url.replace(/\/+$/, '');

  return addr === url || (addr.startsWith(trimmed) && /^([/?#]|$)/.test(addr.slice(trimmed.length)));
};

/** The chat's tab for a page (2026-10-13): the one opened at it while it is still there, else any that is there now.
 *  A tab followed somewhere else is that somewhere's — opening the page again gives it a tab of its own. */
const pageTab = (session, url, logged = false) => {
  const at = (state.paneGh.get(session.id) || []).filter(
    key => isLoggedTab(key) === logged && atPage(paneUrl(key), url),
  );

  return at.find(key => pageUrl(key) === url) || at[0] || null;
};

/** A new tab's key for a page: gh:<url>, else gh2:<url>, gh3:<url>… — none a tab of the chat has, nor one whose view
 *  the shell keeps somewhere else (a closed tab's lingers where it was left, and a key is shown as its view stands). */
function pageKey(session, url, logged = false) {
  const had = new Set(state.paneGh.get(session.id) || []);

  for (let copy = 1; ; copy++) {
    const key = `gh${logged ? 'k' : ''}${copy > 1 ? copy : ''}:${url}`;

    if (!had.has(key) && (!paneUrls.has(key) || atPage(paneUrls.get(key), url))) return key;
  }
}

window.peixPaneUrl = (key, url) => {
  if (!url) return;
  const page = xPages.get(key); // a plugin's page (2026-12-21): its plugin's to say, no tab of a chat's

  if (page) {
    if (paneUrls.get(key) !== url && page.onUrl) extCall(page.name, 'pageIn: onUrl', () => page.onUrl(url));
    return void paneUrls.set(key, url);
  }

  if (paneUrls.get(key) !== url) keepTabsSoon(); // where a tab went decides what opening its page again does (pageTab)
  paneUrls.set(key, url);
  placeOpen('main')?.pages?.moved?.(key);
  slackAt(key, url);

  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.purl'))) {
    if (el.dataset.key === key) {
      el.dataset.url = url;
      el.innerHTML = addrHtml(key, url);
      el.title = purlTip(key, url);
      el.closest('.ptab').classList.toggle('pr', !!prName(url));
      el.closest('.ptabs')._drawn = null;
    }
  }
};

const ideKey = session =>
  inApp && session?.cwd && state.paneIde.get(session.cwd) ? `ide:${state.paneIde.get(session.cwd)}` : null;

const paneKeys = session =>
  !inApp || !session
    ? []
    : [
        ...(state.paneGh.get(session.id) || []),
        ...(ideKey(session) ? [ideKey(session)] : []),
        ...(state.paneWt.get(session.id) || []).map(url => `ide:${url}`),
      ];

// A blank tab (2026-10-13, ⌘T on a page): a browser's new tab — nothing on it yet, its address a box with the keys in
// it, and under it, in the half, what the box would open (blankHtml). `new:<n>`, after the pages; the page chosen
// takes its place (fillBlank). Page state only, as the changes tab is.
const blanks = new Map(); // chat id → [{ n, q, sel }]: the box's text and the row ⏎ opens
let blankSeq = 0;
const isBlankTab = key => /^new:/.test(key || '');

const blankOf = (session, key) =>
  ((session && blanks.get(session.id)) || []).find(blank => `new:${blank.n}` === key) || null;

// A part's tabs (2026-12-19, TAB_KINDS: a plugin's, `x:<plugin>:<kind>[:<arg>]`): which a chat has, by key, in the
// order opened, kept as the other tabs are (keepTabs, carryChat, the snapshot's prune); what each is, its kind's.
const xTabs = new Map(); // chat id → [key]

/** A part's tab, opened on the chat, or put on show where it is — in sight: a place over both columns gives the
 *  column back, as a chat opened does (2026-12-20; the chat already open, it stayed up over the tab). */
function openXTab(session, key) {
  if (!kindOf(key)) return;
  used(`tab:${kindOf(key).id || key.split(':').slice(1, 3).join('-')}`);
  if (state.current !== session.id) openSession(session.id);
  chatInSight();
  const list = xTabs.get(session.id) || [];

  if (!xBoxes.has(`${session.id} ${key}`)) xAsked.add(`${session.id} ${key}`);

  if (list.includes(key)) setTab(session, key);
  else {
    xTabs.set(session.id, [...list, key]);
    openNewTab(session, key);
  }

  syncTerm(session);
  focusBoard();
  focusTerm();
}

// A plugin's page (2026-12-20, handle.openPage): named as the plugin says, by key, while a chat has it on a tab
// (keepTabs keeps those alone); on the tab of the chat's at that page, else a new one, and the chat opened. Its cookies
// are set first, by the shell (plugins.js's extOpenPage); it may have let the page's view go, for one in their store,
// so the pane is posted again whatever it was, for the view to be made again.
const pageTitles = new Map(); // key → its name

function openPageTab(session, key) {
  const pages = state.paneGh.get(session.id) || [];

  if (state.current !== session.id) openSession(session.id);
  chatInSight();

  if (pages.includes(key)) setTab(session, key);
  else {
    state.paneGh.set(session.id, [...pages, key]);
    openNewTab(session, key);
  }

  postPane.last = null;
  syncTerm(session);
}

const tabsByKind = session => [
  'chat',
  ...shellsOf(session)
    .filter(term => !arriving(session, term.id))
    .map(term => `shell:${term.id}`),
  ...(session && changesOpen.has(session.id) ? ['changes'] : []),
  ...(session && timelineOpen.has(session.id) ? ['timeline'] : []),
  ...(session && agentsOpen.has(session.id) ? ['agents'] : []),
  ...(session ? xTabs.get(session.id) || [] : []),
  ...paneKeys(session),
  ...((session && blanks.get(session.id)) || []).map(blank => `new:${blank.n}`),
  ...((session && waits.get(session.id)) || []).map(waitKeyOf),
];

/** The chat's tabs, as its strips have them: by kind, or as you dragged them. */
const tabKeys = session => ordered(session, tabsByKind(session));

const tabOf = session => placeOf(session)[focusG];

/** A tab put on show, in the half whose strip lists it — the one there is, unsplit — and the keys go with it.
      There is one transcript, one xterm per half and one web view per page, so a tab lives in exactly one half;
      choosing it never pulls it across (that is a drag, moveTab). */
function setTab(session, key) {
  const here = key === 'chat' ? null : hereFor(session, false);

  if (here !== null && homeOf(session, key) !== here) {
    if (!homes.has(session.id)) homes.set(session.id, new Map());
    homes.get(session.id).set(key, here);
  } // asked for from a pane's + (openHere): it comes there

  const half = isSplit(session) ? homeOf(session, key) : 0;
  const place = placeOf(session);

  place[half] = key;
  tabs.set(session.id, place);
  focusG = half;
}

/** A tab dragged onto the other half: its strip is that half's now, and it is on show there. The half it left
      shows the next of its own, or nothing — and a split the board made itself folds away then (syncTerm). */
function moveTab(session, key, half) {
  if (!isSplit(session)) return;
  haptic('generic'); // the tab let go in the other half: felt as it lands
  if (!homes.has(session.id)) homes.set(session.id, new Map());
  homes.get(session.id).set(key, half);
  setTab(session, key);
}

// A tab asked for from a pane's own + (2026-12-14, openHere): it lands in that pane, new or not — a new one there as
// ⌥⌘⇧T's (openNewTab's `here`), one the chat has moved there (setTab). The ask is taken by the first tab it makes: the
// click's own work at once, else — the editor started, a PR picked, a zsh answered — the next new tab within HERE_MS.
let tabHere = null; // { sid, g, at, late }
const HERE_MS = 30_000;

/** `fn`, a kind of tab opened, with its tab put in pane `group`. */
function openHere(session, group, fn) {
  focusGroup(group);
  tabHere = { sid: session.id, g: group, at: performance.now(), late: false };

  try {
    fn();
  } finally {
    if (tabHere) tabHere.late = true; // only a new tab takes it from now on
  }
}

/** The pane a tab asked for by a pane's + goes to, taken once — null when none is asked for this chat, or that pane is
 *  gone. `fresh`: a new tab, which takes a late ask too. */
function hereFor(session, fresh) {
  const ask = tabHere;

  if (!ask || !session || ask.sid !== session.id || (ask.late && !fresh)) return null;
  tabHere = null;
  if (performance.now() - ask.at > HERE_MS) return null;
  return isSplit(session) && groupsOf(session).includes(ask.g) ? ask.g : null;
}

/** A tab that has just come into being — a zsh, a GitHub page, the editor — opens in the *second* half, and
 *  splits the column the first time (2026-09-22): what you open a second tab for is to have it beside the chat, not
 *  instead of it. Only the first one splits; after that a new tab lands wherever the keys are, like everything else.
 *  Choosing a tab that already exists is openTab's and never splits. The split the board makes itself goes again on
 *  its own, in syncTerm, once the chat is down to one tab — an empty half is what ⌘2 is for, not what a zsh's exit
 *  leaves. Claude keeps the first half (2026-09-25): a split puts the chat on the left whatever the column was
 *  showing, and a new tab goes into the half the chat is not in — so it never takes the chat's place. */
function openNewTab(session, key, cut) {
  const here = hereFor(session, true);

  if (here !== null && (!cut || cut === 'here')) {
    focusG = here;
    cut = 'here';
  } // a pane's + asked for it (openHere): there, whatever pane the keys went to meanwhile

  // beside a PR it has half the window: its tabs share the one strip, unless you cut it yourself
  if (!cut && !isSplit(session) && placeOpen('main')?.chat?.seen()) cut = 'here';

  if (cut === 'here') {
    // ⌥⌘⇧T: in the keys' strip, as if dragged there; one half stays one
    if (isSplit(session)) {
      if (!homes.has(session.id)) homes.set(session.id, new Map());
      homes.get(session.id).set(key, focusG);
    }

    return setTab(session, key);
  }

  const tile = (prefs.autoTile || !!cut) && (isShellTab(key) || waitOf(session, key)?.kind === 'shell'); // ⌘D / ⇧⌘D cut whatever the setting (2026-12-10)

  if (tile && tileTerm(session, key, cut)) return;

  if (!isSplit(session) && tile) {
    if (cut ? cut === 'col' : tallOf('#groups')) stacked.add(session.id);
    else stacked.delete(session.id);
  } // the first split too, by the column's shape or ⌘D's

  if (!isSplit(session)) {
    splitChat(session, true);
    // cut by hand with the setting off (2026-12-10): tiled now, the tiles' keys its own (tilesOn)
    if (cut && !prefs.autoTile) trees.set(session.id, halvesTree(session));
  }

  homes.get(session.id).set(key, besideChat(session));
  setTab(session, key);
}

/** Where a tab opened beside the chat goes: the other half; tiled, the tile the keys are in when the chat is not
 *  there, else the first that is not the chat's. */
function besideChat(session) {
  const chatAt = homeOf(session, 'chat');

  if (!isTiled(session)) return 1 - chatAt;
  const gs = groupsOf(session);

  return focusG !== chatAt && gs.includes(focusG) ? focusG : (gs.find(group => group !== chatAt) ?? gs[0]);
}

// A terminal a tile of its own (2026-11-25, prefs.autoTile; zsh and vim — pages, the changes, the timeline and the
// agents stay tabs): an empty half or tile takes it, the one the keys are in first; else the tile the keys are in is
// cut in two along its longer side (2026-11-25, later: as i3's autotiling — taller than wide, one over the other,
// else side by side, so the cuts take turns as the tiles shrink), the new terminal in its second part. Not split yet,
// it is the first split, by the column's shape (false: openNewTab makes it). ⌘2 / ⌥⌘2 still turn a split after.
// A part under TILE_MIN is no tile: false, a tab beside the chat. ⌘D / ⇧⌘D (`cut`, 2026-11-25) name the direction, and
// always cut: no empty tile takes the terminal, and no room is said.
const tallOf = sel => {
  const rect = $(sel).getBoundingClientRect();

  return rect.height > rect.width;
};

/** Whether tile `group` is taller than wide as the tree lays it out (2026-11-26): zoomed, its own shape, not the column's. */
const tallTile = (session, group) => (size => size.h > size.w)(tileSizes(session, treeOf(session))[group]);
const TILE_MIN = { cols: 24, rows: 6 }; // the least a tile is for: a half side by side is under 80 already

function tileTerm(session, key, cut) {
  if (!isSplit(session)) return false;
  if (!homes.has(session.id)) homes.set(session.id, new Map());

  const gs = groupsOf(session);
  const empty = cut ? undefined : [focusG, ...gs].find(group => gs.includes(group) && !keysIn(session, group).length);

  if (empty !== undefined) {
    homes.get(session.id).set(key, empty);
    setTab(session, key);
    return true;
  }

  const at = gs.includes(focusG) ? focusG : gs[0];
  const direction = cut || (tallTile(session, at) ? 'col' : 'row');

  if (!roomFor(session, at, direction)) {
    if (cut) {
      note($('#shead'), `No room to split this pane ${cut === 'col' ? 'stacked' : 'side by side'} — a tab beside it`);
    }

    return false;
  }

  cutTile(session, key, at, direction, false);
  return true;
}

/** Tile `at` cut in two along `direction`, tab `key` alone in the new part — its second, or its first (`before`: the left or top). */
function cutTile(session, key, at, direction, before) {
  if (!trees.has(session.id)) trees.set(session.id, halvesTree(session)); // the halves as they stand
  const have = leavesOf(trees.get(session.id));
  let group = 1;

  while (have.includes(group)) group++;
  ensureGroups(group + 1);
  const place = tabs.get(session.id);

  if (place) place[group] = null; // whatever a tile there before showed

  trees.set(
    session.id,
    treeMap(trees.get(session.id), at, leaf =>
      before ? { d: direction, r: 0.5, a: { g: group }, b: leaf } : { d: direction, r: 0.5, a: leaf, b: { g: group } },
    ),
  );

  zoomed.delete(session.id);
  homes.get(session.id).set(key, group);
  setTab(session, key);
}

/** A tab put in a tile of its own at a side of tile `at` (2026-11-25; a drag to a tile's edge): the tile cut there. One
 *  half: the split, that side the tab's, the rest the other's. */
function tabToSide(session, key, at, side) {
  const direction = side === 'left' || side === 'right' ? 'row' : 'col';
  const before = side === 'left' || side === 'top';

  if (isSplit(session)) return cutTile(session, key, at, direction, before);
  if (direction === 'col') stacked.add(session.id);
  else stacked.delete(session.id);

  const here = keysIn(session, 0);
  const rest = here.filter(tab => tab !== key);
  const mine = before ? 0 : 1;

  splitChat(session, false);
  for (const tab of here) homes.get(session.id).set(tab, tab === key ? mine : 1 - mine);
  const place = [null, null];

  place[mine] = key;
  place[1 - mine] = rest.includes(placeOf(session)[0]) ? placeOf(session)[0] : rest[0];
  tabs.set(session.id, place);
  focusG = mine;
}

/** Whether both parts of `group`, cut in two along `direction`, hold a terminal of TILE_MIN — read off the tree (tileSizes). */
function roomFor(session, group, direction) {
  const NEW = -1; // the part to come: no group yet

  return tilesFit(
    session,
    treeMap(treeOf(session), group, leaf => ({ d: direction, r: 0.5, a: leaf, b: { g: NEW } })),
    [group, NEW],
  );
}

/** The chat's column as a tree: its tiles, its two halves, or its one. */
const treeOf = session =>
  isTiled(session) ? trees.get(session.id) : isSplit(session) ? halvesTree(session) : { g: 0 };

const TILE_GAP = 5; // #groups.tiled's gap, #gsplit's width (layout.css, sidebar.css)
const TILE_EDGE = 2; // a tile's border, a pixel a side (sidebar.css)
const STRIP_H = 38; // .ptabs' height, where none is drawn to read it off

/** Each tile's box and body in px as `tree` lays out the split column (2026-11-26): #groups' content box — split, it
 *  pads down under the floating header — cut along the tree's lines, less the gaps between tiles, each one's border,
 *  and its strip when its tabs give it one. The tree's reading, not the boxes': zoomed, a tile's box is the column's,
 *  and a tile to come has none. A group the chat does not show yet has no strip: a terminal alone in its tile. */
function tileSizes(session, tree) {
  const box = $('#groups');
  const cs = getComputedStyle(box);
  const px = value => parseFloat(value) || 0;
  const split = isSplit(session);
  const top = split ? px(cs.paddingTop) : px($('#chat').style.getPropertyValue('--float-h')); // one half pads its tile, not #groups
  const boxWidth = box.clientWidth - (split ? px(cs.paddingLeft) + px(cs.paddingRight) : 0);
  const boxHeight = box.clientHeight - top - (split ? px(cs.paddingBottom) : 0);

  const rects = tileRects(tree);
  const quantize = value => Math.round(value * 1e4);

  const lines = axis =>
    [...new Set(Object.values(rects).flatMap(rect => [quantize(rect[axis]), quantize(rect[axis + 2])]))].sort(
      (left, right) => left - right,
    );

  const xs = lines(0);
  const ys = lines(1);
  const span = (cuts, from, to) => cuts.indexOf(quantize(to)) - cuts.indexOf(quantize(from));
  const fw = boxWidth - (xs.length - 2) * TILE_GAP;
  const fh = boxHeight - (ys.length - 2) * TILE_GAP;

  const stripH = Math.max(0, ...terms.map(term => $(term.el.tabs).offsetHeight)) || STRIP_H;
  const gs = groupsOf(session);

  const strip = group => gs.includes(group) && (isSplit(session) || keysIn(session, group).length > 1); // renderTabs' hidden, the other way round

  const out = {};

  for (const [group, rect] of Object.entries(rects)) {
    const width = (rect[2] - rect[0]) * fw + (span(xs, rect[0], rect[2]) - 1) * TILE_GAP;
    const height = (rect[3] - rect[1]) * fh + (span(ys, rect[1], rect[3]) - 1) * TILE_GAP;

    out[group] = { w: width, h: height, bw: width - TILE_EDGE, bh: height - TILE_EDGE - (strip(+group) ? stripH : 0) };
  }

  return out;
}

/** Whether the tiles `gs` of a tree (all of them, by default) each hold a terminal of TILE_MIN, by the cell of one drawn now. */
function tilesFit(session, tree, gs = null) {
  const sizes = tileSizes(session, tree);
  const { cw, ch } = termCell();

  return (gs || Object.keys(sizes)).every(
    group => sizes[group].bw / cw >= TILE_MIN.cols && sizes[group].bh / ch >= TILE_MIN.rows,
  );
}

/** A terminal's cell in px, read off a drawn terminal's screen (2026-11-26): its body is no measure — a TUI that has
 *  not filled it (claude's 14 rows in a tile of 30) made a row twice its height, and tiles that fit were refused. */
function termCell() {
  for (const term of terms) {
    const sc = term.xt?.cols && $(term.el.tbody)?.querySelector('.xterm-screen')?.getBoundingClientRect();

    if (sc?.width && sc.height) return { cw: sc.width / term.xt.cols, ch: sc.height / term.xt.rows };
  }

  return { cw: 8, ch: 17 };
}

/** Tile `group` closed (⌘W on it, its ⨯): its tabs go to the tile it was split from, and the room with them. */
function closeTile(session, group) {
  const to = backOf(trees.get(session.id), group);

  if (to === null) return;
  for (const key of keysIn(session, group)) homes.get(session.id).set(key, to);
  if (focusG === group) focusG = to;
  dropLeaf(session, group);
}

/** Leaf `group` out of the chat's tree, its sibling taking its place; down to one, the column is one again. */
function dropLeaf(session, group) {
  const back = backOf(trees.get(session.id), group);
  const tree = treeMap(trees.get(session.id), group, () => null);

  if (zoomed.get(session.id) === group) zoomed.delete(session.id);

  if (tree && !('g' in tree)) {
    trees.set(session.id, untiled(tree));
    if (!leavesOf(tree).includes(focusG)) focusG = back ?? leavesOf(tree)[0];
    return;
  }

  const left = tree ? placeOf(session)[tree.g] : null;

  unsplit(session, left || 'chat');
  focusG = 0;
}

/** A tile emptied — its zsh exited, its last tab dragged away — goes, as a split the board made goes with its half.
 *  Down to two tiles, they are a split's halves (2026-11-26): one asked for by hand keeps its empty half, moved or not. */
function foldTiles(session) {
  while (isTiled(session) && (autoSplit.has(session.id) || groupsOf(session).length > 2)) {
    const group = groupsOf(session).find(tile => !keysIn(session, tile).length);

    if (group === undefined) return;
    dropLeaf(session, group);
  }
}

/** The chat tab brought forward — Esc from a page, ⌥⌘C, the focus view's row: into its own half, the left one
 *  unless it was dragged, and the keys go there rather than the chat coming into the half they were in. */
const showChat = session => setTab(session, 'chat');

/** The column in two for this chat: the chat on the left and every other tab on the right, showing what the
 *  column was when that was not the chat — so ⌘2 over a zsh puts claude beside it rather than the other way round. */
function splitChat(session, auto) {
  const was = placeOf(session)[0];

  splits.add(session.id);
  trees.delete(session.id);
  if (auto) autoSplit.add(session.id);
  else autoSplit.delete(session.id);
  homes.set(session.id, new Map());
  tabs.set(session.id, ['chat', was !== 'chat' ? was : null]);
}

/** One half again: every tab back in the one strip, the one showing being what `keep` says. */
function unsplit(session, keep) {
  splits.delete(session.id);
  autoSplit.delete(session.id);
  homes.delete(session.id);
  trees.delete(session.id);
  tabs.set(session.id, [keep, null]);
}

/** A page's tab is named for where it is (2026-10-13; where it was opened before): a PR as repo#n, else its host. */
const paneLabel = url => {
  const pr = prName(url);

  if (pr) return `${pr.number} ${pr.repo}`;
  if (slackSite(url)) return 'Slack';

  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'page';
  }
};

let syncedChat = null; // the chat syncTerm last ran for: a drawer attached for another is one you opened (attachTerm)

// Keep the pane right for the viewed chat: the body under the strip — its zsh on that tab, its claude drawer while
// it runs here (attached under a page's tab too: the native pane covers it, nothing re-attaches on the way back), the
// transcript otherwise — then the strip, then the shell's word (postPane). Runs on every open and SSE update, so it
// never re-attaches what it shows. A late answer's chat that is no longer the open one draws nothing here: its terminal
// under another's header took what you typed there.
function syncTerm(session) {
  if (session && session.id !== state.current) return;

  // the zsh exited, the page was forgotten, the last tab was dragged out: a split of the board's own goes with its half
  if (isTiled(session)) foldTiles(session);
  else if (session && autoSplit.has(session.id) && (!keysIn(session, 0).length || !keysIn(session, 1).length)) {
    const shown = placeOf(session);

    unsplit(session, shown[0] || shown[1]);
  }

  applySplit(); // the split belongs to the chat, so the column follows whichever is open
  if (kept.sid !== state.current) dropKept(); // a chat left while its Claude starts: its wait, and its Cancel, are not this one's
  const place = placeOf(session);

  for (const key of place) if (editorAsleep(key) && !loads.has(key)) wakeEditor(session, key); // looked at

  for (const tm of terms) {
    const key = place[tm.g];

    const want =
      !session || !key
        ? null
        : isShellTab(key)
          ? shellOfTab(session, key)
          : key === 'chat' && termLive(session)
            ? session.terminal
            : partTerm(session, key);

    if (tm.id && tm.id !== want?.id) sayLeft(tm.id, tm.kind === 'shell');
    $(tm.el.body).classList.toggle('haspart', isPartTab(key)); // room for its bar, before its drawer takes its size

    if (want) {
      if (tm.id !== want.id || tm.lost) attachTerm(tm, want);
    } else if (tm.id) {
      detachTerm(tm);
      showDrawer(tm, false);
    }

    awaySay(tm);
  }

  syncedChat = session?.id ?? null;
  placeLog(session, place);
  placeChanges(session, place);
  placeTimeline(session, place);
  placeAgents(session, place);
  for (const spec of TAB_KINDS) spec.place(session, place);
  renderTabs(session, place);
  placeBlanks(session, place);
  placeWaits(session);
  postPane(session, place);
  findKeep(session); // ⌘F's box goes with its tab (2026-12-21)
  keepTabsSoon(); // the tabs as they stand outlive a reload (2026-10-16)
}

// There is one transcript and it goes to whichever half holds the chat tab — moved, not copied, so the renderer
// and its scroll position stay put. A live drawer is that half's body, so the transcript hides under it rather
// than move; a half with no tab at all says what would fill it.
function placeLog(session, place) {
  const el = $('#log');
  const at = session ? place.indexOf('chat') : 0;
  const half = at < 0 ? 0 : at; // shown nowhere: parked in the left half

  const host = $(GEL[half].body);

  if (el.parentElement !== host) {
    const top = el.scrollTop;

    host.insertBefore(el, host.firstChild);
    el.scrollTop = top;
  }

  const was = el.hidden;

  const over = at >= 0 && !!terms[half].id && findsLog(session); // searched, over the drawer it turned from (2026-12-21)

  const keeps = at >= 0 && !!terms[half].id && !over && keepsWords(session); // till its Claude has drawn (kept-words.js)

  if (keeps) keptUp(session, half);
  el.hidden = at < 0 || (!!terms[half].id && !over && !keeps);

  for (const tm of terms) {
    $(tm.el.body).classList.toggle('kept', keeps && tm.g === half);
    $(tm.el.body).classList.remove('going');
  }

  for (const tm of terms) $(tm.el.body).classList.toggle('finding', over && tm.g === half);
  for (const tm of terms) $(tm.el.body).classList.toggle('haslog', !el.hidden && el.parentElement === $(tm.el.body)); // as .nostrip
  if (was && !el.hidden) el.scrollTop = el.scrollHeight; // out from under the drawer: what came while it was hidden was never scrolled to

  for (const tm of terms) {
    const host = $(tm.el.body);
    const had = /** @type {HTMLElement & { _rows?: { fn: () => void }[] }} */ (host.querySelector('.gempty'));
    const want = isSplit(session) && !place[tm.g] && groupsOf(session).includes(tm.g);

    if (!want) {
      had?.remove();
      continue;
    }

    // the kinds a pane's + lists, as buttons, each landing here (2026-12-14; three keys named before)
    const kinds = tabKinds(session, tm.g);

    const html = `<p>Nothing in this pane yet</p><div class="gkinds">${kinds
      .map(
        (row, index) =>
          `<button type="button" data-i="${index}" title="${esc(`${row.t} — a tab in this pane · ${row.k}`)}">${row.ic}<span>${esc(row.t)}</span></button>`,
      )
      .join('')}</div><p class="mu">or drag a tab here</p>`;

    const el = had || host.appendChild(Object.assign(document.createElement('div'), { className: 'gempty' }));

    setHtml(el, html);
    el._rows = kinds;
  }
}

// an empty pane's button: its kind, in that pane
$('#groups').addEventListener('click', event => {
  const button = event.target.closest?.('.gempty button[data-i]');

  if (button) button.closest('.gempty')._rows?.[+button.dataset.i]?.fn();
});

// A half's strip lists its own tabs — [claude|chat], [zsh ×], a [repo#n ×] per GitHub page, [VS Code ×] — the
// one on show marked `on`: with one half that is every tab the chat has, with two it is that half's (keysIn), and
// a tab goes across by being dragged there. The left half's strip hides while the chat is one tab and nothing is
// split, as it always did; an empty half's shows, since it is where a tab is dropped. While there are two, each
// strip ends in the ⨯ that closes *its* half (⌘W closes the one the keys are in). With a page's tab on, ‹ › ↻ ↗ for
// its view at the right, and the address it is at. Split, every half and tile has its strip, one tab or many
// (2026-12-10): the tab is where it is dragged from and what says what the tile holds, and every strip the same height
// so the keys moving resizes no terminal.
function renderTabs(session, place = placeOf(session)) {
  const two = isSplit(session);

  if (session && two) {
    const recent = tileSeen.get(session.id) || [];

    if (recent[0] !== focusG) tileSeen.set(session.id, [focusG, ...recent.filter(group => group !== focusG)]);
  } // where the keys are, drawn: the arrows' memory

  // a zsh closed a moment ago (zshClosed): its pane's strip says so where it stood, or the first's when that pane went
  const gone = session ? zshClosed.get(session.id) : null;
  const goneAt = !gone ? null : two && groupsOf(session).includes(gone.g) ? gone.g : groupsOf(session)[0];

  for (const tm of terms) {
    const group = tm.g;
    const el = $(tm.el.tabs);
    const cur = place[group];
    const keys = session ? keysIn(session, group) : group ? [] : ['chat'];

    $(tm.el.grp).classList.toggle('on', group === focusG);
    el.hidden = group === 0 ? !two && keys.length < 2 && goneAt !== 0 : false; // one pane: shown while a closed zsh can come back
    $(tm.el.grp).classList.toggle('nostrip', el.hidden); // the floating header's rules read it — a class, not :has() (2026-10-13)

    if (el.hidden || (session ? !groupsOf(session).includes(group) : group > 0)) {
      setHtml(el, '');
      el._on = null;
      continue;
    } // nothing drawn, nothing left over to be found

    const tip = two ? ' · drag it to another pane to move it there' : '';

    // each tab with its mark before its name (2026-10-08, as the agent apps' strips have them): Claude's burst, the
    // shell's prompt, a PR's or a page's, VS Code's; its × drawn over the mark, under the pointer (2026-10-11, Q1); the
    // page in front its own address, with ‹ › ↻ ↗ in it (Q5) and a copy of the address (2026-10-20) — a div, since it
    // holds buttons
    const tab = (key, label, title, closeTip, icon = '', cls = '', count = '') => {
      const close = closeTip ? `<span class="x" title="${esc(closeTip)}">${ICON.close}</span>` : '';

      if (cur === key && isBlankTab(key)) {
        return `<div class="ptab on addr blank" role="tab" aria-selected="true" data-tab="${esc(key)}" title="${esc(`A new tab — an address, a file, a PR, a port, or words to search${tip}`)}">${icon}<input class="paddr" type="text" placeholder="Address, file, PR, port, or words to search" aria-label="What to open" spellcheck="false" autocomplete="off" autocapitalize="off">${close}</div>`;
      }

      const editing = cur === key && addrEdit?.sid === session?.id && addrEdit.key === key; // a page's address, clicked: a box (2026-10-27)

      if (cur === key && isPaneTab(key)) {
        return (
          `<div class="ptab on pane addr${editing ? ' editing' : prName(paneUrl(key)) ? ' pr' : ''}" role="tab" aria-selected="true" tabindex="0" data-tab="${esc(key)}" title="${esc(title + tip)}">${icon}${shareMark(session, key)}${
            editing
              ? `<input class="pedit" type="text" data-key="${esc(key)}" aria-label="Address" spellcheck="false" autocomplete="off" autocapitalize="off">`
              : `<span class="purl" data-key="${esc(key)}" data-url="${esc(paneUrl(key))}" title="${esc(purlTip(key, paneUrl(key)))}">${addrHtml(key, paneUrl(key))}</span>`
          }<span class="navs">` +
          `<button class="nav" data-nav="back" title="Back">${ICON.back}</button><button class="nav" data-nav="forward" title="Forward">${ICON.forward}</button><button class="nav" data-nav="reload" title="Reload">${ICON.reload}</button><button class="nav pcopy" title="Copy this page's address">${ICON.copyAddr}${ICON.copied}</button><button class="nav" data-nav="external" title="Open this page in your browser">${ICON.external}</button>${pageLooks(key) ? `<button class="nav" data-nav="give" title="Give to Claude: a picture, its address and its last errors, seen first and not sent">${ICON.claude}</button>${trialOn('pages') ? `<button class="nav${pointsIn(key) ? ' on' : ''}" data-nav="point" aria-pressed="${pointsIn(key)}" title="Click a thing in the page, and Claude is told which one">${ICON.point}</button>` : ''}` : ''}</span>${close}${LOAD_LINE}</div>`
        );
      }

      const pr = isPageTab(key) ? prName(paneUrl(key)) : null;

      return `<button class="ptab${cur === key ? ' on' : ''}${isPaneTab(key) ? ' pane' : ''}${cls ? ` ${cls}` : ''}" role="tab" aria-selected="${cur === key}" data-tab="${esc(key)}" title="${esc(title + tip)}">${icon}${shareMark(session, key)}${pr && !pageTitles.has(key) ? prNameHtml(pr) : esc(label)}${count ? `<span class="tcount">${esc(count)}</span>` : ''}${close}${isPaneTab(key) ? LOAD_LINE : ''}</button>`;
    };

    // split, every pane's own + (2026-12-14): the header's list of kinds, its new tab landing in this pane (openHere)
    const plusHtml = `<button class="pnew" aria-haspopup="menu" aria-label="A new tab in this pane" title="A new tab in this pane — a ${shName()}, the changes, the timeline${inApp ? ', the editor, its PR, a page' : onVim() ? ', vim' : ''}; or a ${shName()} in a new pane beside or below">${ICON.plus}${CHEV}</button>`;

    // split, a pane fills the column from its own strip (2026-12-14, ⇧⌘⏎'s); filled, its strip says so and is the way back
    const panes = session ? groupsOf(session).length : 1;

    const fillHtml =
      session && zoomed.get(session.id) === group
        ? `<button class="pfill on" aria-label="Show all ${panes} panes" title="This pane fills the column, ${panes - 1} more behind it — a click shows them all · ⇧⌘⏎"><b>1 of ${panes}</b> · Show all<kbd>⇧⌘⏎</kbd></button>`
        : `<button class="pfill" aria-label="Fill the column" title="Fill the column with this pane, the rest kept behind it · ⇧⌘⏎">${ICON.fill}</button>`;

    // the pane's menu at the strip's end (2026-12-14; its ◫ ⨯ unfolded there before, Q5): a tab's right-click's rows for
    // the tab in front, in words — a glyph of its own, never ··· — and the layout is the header's
    const half = two
      ? `<button class="gmore" aria-haspopup="menu" aria-label="This pane’s menu" title="This pane: its tab in front closed or moved, a split with it, the column filled, one pane again">${ICON.pane}</button>`
      : '';

    const html = `${two ? PGRIP : ''}<div class="ptrack">${withGone(
      keys.map(key =>
        key === 'chat'
          ? tab(
              key,
              termLive(session) ? 'claude' : 'chat',
              `${termLive(session) ? 'The claude session' : 'The rendered chat'} · ⌥⌘C · it has no ×: the chat’s tab stays, ✓ Done ends the chat`,
              '',
              ICON.claude,
            )
          : isVimTab(session, key)
            ? tab(
                key,
                shLabel(session, key),
                `Vim in ${shellOfTab(session, key).cwd || session.cwd || 'its folder'} · ⌥⌘E`,
                'Quit vim — it stays, saying so, over unsaved work',
                ICON.vim,
              )
            : isShellTab(key)
              ? tab(
                  key,
                  shLabel(session, key),
                  shellOfTab(session, key)?.run
                    ? `${shellOfTab(session, key).run}, run in ${session.cwd || 'its folder'}: its tab goes when it ends well, and a ${shName()} stays when it fails`
                    : `A ${shName()} in ${session.cwd || 'its folder'} · ⌥⌘T · ⌘T another`,
                  'End this shell',
                  ICON.term,
                )
              : key === 'changes'
                ? tab(
                    key,
                    'changes',
                    `What this chat changed in ${session.cwd || 'its folder'} · ⇧⌘C`,
                    'Close the changes',
                    ICON.diff,
                  )
                : key === 'timeline'
                  ? tab(
                      key,
                      'timeline',
                      'This chat and its PRs in the order things happened · ⌥⌘J',
                      'Close the timeline',
                      ICON.timeline,
                    )
                  : key === 'agents'
                    ? tab(
                        key,
                        'sub-agents',
                        'Every agent this chat has run: its team, its rounds, their reports · ⇧⌘A',
                        'Close this tab — the agents carry on',
                        ICON.agents,
                      )
                    : kindOf(key)
                      ? (said => tab(key, said.t, said.tip, said.close, said.icon, said.cls, said.count))(
                          kindOf(key).label(session, key),
                        )
                      : isPageTab(key)
                        ? tab(
                            key,
                            pageTitles.get(key) || paneLabel(paneUrl(key)),
                            GH_PR.test(paneUrl(key)) ? `${paneUrl(key)} · ⌥⌘G` : paneUrl(key),
                            'Close this page',
                            GH_PR.test(paneUrl(key)) ? ICON.pr : slackSite(paneUrl(key)) ? ICON.thread : ICON.globe,
                          )
                        : isWaitTab(key)
                          ? (wait => tab(key, wait.label, wait.say, 'Stop waiting and close this tab', wait.icon))(
                              waitOf(session, key),
                            )
                          : isBlankTab(key)
                            ? tab(key, 'New tab', 'A new tab, nothing on it yet · ⌘T', 'Close this tab', ICON.globe)
                            : ideLabel(key)
                              ? tab(
                                  key,
                                  ideLabel(key),
                                  `${ideName(pageUrl(key))} — a worktree — in VS Code Web`,
                                  'Close the editor',
                                  ICON.vscode,
                                )
                              : tab(
                                  key,
                                  'VS Code',
                                  `${session.cwd} in VS Code Web · ⌥⌘E`,
                                  'Close the editor',
                                  ICON.vscode,
                                ),
      ),
      goneAt !== group ? null : goneAt === gone.g ? Math.min(gone.i, keys.length) : keys.length, // its own strip: where it stood
      goneAt === group ? goneHtml(gone) : '',
    ).join(
      '',
    )}${two && !keys.length ? '<span class="pdrop">drop a tab here</span>' : ''}</div>${two ? fillHtml + plusHtml : ''}${half}`;

    // the strip moves (2026-10-11): what it held is read before it is drawn anew, for tabMotion — only when it will be
    const prev =
      el._drawn !== html && el._sid === session?.id && !REDUCED.matches
        ? [...el.querySelectorAll('.ptab[data-tab]')].map(element => ({
            k: tabNow.get(element.dataset.tab) || element.dataset.tab, // one that became another is that one
            l: element.offsetLeft,
            w: element.offsetWidth,
            on: element.classList.contains('on'),
            html: element.innerHTML,
            grown: element.getAnimations().find(animation => animation.id === 'tabgrow')?.currentTime ?? null, // still growing in
          }))
        : null;

    const pill = prev && /** @type {HTMLElement} */ (el.querySelector('.ptabpill')); // on its way to the tab in front

    const box = el.querySelector('.ptab.blank .paddr, .ptab.editing .pedit');
    const typing = box && document.activeElement === box && [box.selectionStart, box.selectionEnd];

    const sl = el._drawn !== html ? el.querySelector('.ptrack')?.scrollLeft || 0 : 0; // the tabs' box is drawn anew: where it was scrolled to goes with it

    const drew = setHtml(el, html);
    const track = el.querySelector('.ptrack');

    if (drew && track) {
      trackFold(track);
      track.scrollLeft = sl;
    }

    const grow = drew && prev?.length ? tabMotion(el, prev, pill) : null; // a strip coming out of hiding just appears

    // the tab in front scrolled to when it is another (2026-10-30) — not on every draw, which would undo a swipe —,
    // once it has grown in if it is new: a box still growing is scrolled short of it (and may be drawn anew meanwhile)
    const on = track?.querySelector('.ptab.on[data-tab]');
    const at = `${session?.id} ${cur}`;
    const smooth = !!prev;

    if (on && el._on !== at) {
      el._on = at;

      const go = () => {
        const trackNow = el.querySelector('.ptrack');
        const front = trackNow?.querySelector('.ptab.on[data-tab]');

        if (front && el._on === at) revealTab(trackNow, front, smooth);
      };

      if (grow) grow.finished.then(go, go);
      else go();
    } else if (drew && track) trackEdges(track);
    // a blank tab's box keeps what was typed out of the markup, so typing redraws nothing — and is given it back when
    // something else redraws the strip, the keys and the caret too
    const nb = drew && el.querySelector('.ptab.blank .paddr, .ptab.editing .pedit'); // not a closed one's stand-in, folding

    if (nb) {
      nb.value = nb.matches('.pedit') ? addrEdit.q : blankOf(session, nb.closest('.ptab').dataset.tab)?.q || '';

      if (typing) {
        nb.focus();
        nb.setSelectionRange(...typing);
      }
    }

    if (el._drawn === html) fadeSoon();
    el._sid = session?.id;
  }

  if (addrEdit && !document.querySelector('.ptabs .ptab.editing')) addrEdit = null; // its tab gone from the front: let go
  tabNow.clear();
}

// Split, each strip's grip at its left (2026-12-14): a press there lifts the whole pane, no keys held — the ⌥⌘⇧ drag's
// (halves.js) — onto another's middle or tabs to join them, its outer quarter to go that side. The keys do the same.
const PGRIP = `<span class="pgrip" aria-hidden="true" title="Drag to move this pane: onto another pane's edge, or into its tabs · ⌥⌘⇧ and the arrows"><svg class="ic" viewBox="0 0 10 16">${[4, 8, 12].map(row => `<circle cx="3" cy="${row}" r="1.1"/><circle cx="7" cy="${row}" r="1.1"/>`).join('')}</svg></span>`;

const LOAD_LINE = '<i class="pload" aria-hidden="true"></i>'; // how much of its page is in (placeWaits)

/** A strip's tabs' markup, with a closed zsh's stand-in at `at` when this strip is where it says so. */
const withGone = (htmls, at, html) => (at === null ? htmls : [...htmls.slice(0, at), html, ...htmls.slice(at)]);

/** "zsh closed · Undo" (2026-12-14): never a .ptab, so tab counts count real ones. */
const goneHtml = gone =>
  `<span class="pundo" role="status"><span>${esc(gone.label)} closed</span><button type="button" class="pundo-b" title="${esc(`Bring the ${gone.label} back as it was : it runs on a few seconds after its close`)}">Undo</button></span>`;

// A strip that changed under the same chat moves rather than jumps (2026-10-11, Linear's and Arc's strips): the
// highlight slides from the tab that had it to the one that has it (a pill over the strip, the new tab plain until it
// lands), a new tab grows in from nothing, and a closed one folds where it stood (a stand-in, .ptabgone, not a .ptab:
// whatever counts the tabs counts the real ones). A key's switch of tab slides too: it is one move, not a walk.
// The tabs' box (.ptrack) is where all of it happens: the stand-ins and the pill go in it, to scroll with the tabs.
// Returns the tab in front's growing in, when it is new.
function tabMotion(el, prev, sliding) {
  const track = el.querySelector('.ptrack');

  const now = [...el.querySelectorAll('.ptab[data-tab]')];
  const had = new Set(prev.map(old => old.k));
  const has = new Set(now.map(element => element.dataset.tab));

  let grow = null;

  for (const element of now) {
    const grown = prev.find(old => old.k === element.dataset.tab)?.grown ?? null;

    if (!had.has(element.dataset.tab) || grown !== null) {
      const cs = getComputedStyle(element);
      const width = element.offsetWidth;

      const animation = element.animate(
        [
          { width: '0px', paddingLeft: '0px', paddingRight: '0px', opacity: 0 },
          { width: `${width}px`, paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight, opacity: 1 },
        ],
        { duration: 200, easing: EASE_OUT, id: 'tabgrow' },
      );

      if (grown !== null) animation.currentTime = grown;
      if (element.classList.contains('on')) grow = animation;
      noteMotion(element.dataset.tab, 'tabgrow');
    }
  }

  prev.forEach((old, index) => {
    if (has.has(old.k)) return;

    const after = prev
      .slice(index + 1)
      .map(later => now.find(element => element.dataset.tab === later.k))
      .find(Boolean);

    const gone = html2el(`<span class="ptabgone" aria-hidden="true">${old.html}</span>`);

    gone.querySelector('.x')?.remove();
    track.insertBefore(gone, after || track.querySelector('.pdrop'));

    gone.animate(
      [
        { width: `${old.w}px`, opacity: 1 },
        { width: '0px', paddingLeft: '0px', paddingRight: '0px', marginLeft: '-4px', opacity: 0 },
      ],
      { duration: 180, easing: EASE_OUT, fill: 'forwards', id: 'tabfold' },
    ).onfinish = () => gone.remove();

    noteMotion(old.k, 'tabfold');
  });

  const same = now.length === prev.length && now.every(element => had.has(element.dataset.tab));

  if (same && now.some((element, index) => element.dataset.tab !== prev[index].k)) {
    // the same tabs in another order: each slides from where it stood
    for (const element of now) {
      const from = prev.find(old => old.k === element.dataset.tab).l - element.offsetLeft;

      if (from) {
        element.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], {
          duration: 200,
          easing: EASE_OUT,
          id: 'tabmove',
        });
      }
    }
  }

  const was = prev.find(old => old.on);
  const on = el.querySelector('.ptab.on[data-tab]');

  if (was && on && was.k === on.dataset.tab && sliding) {
    track.append(sliding); // the strip drawn anew with the highlight on its way: it goes on
    on.classList.add('slid');
  }

  if (!was || !on || was.k === on.dataset.tab) return grow;

  const from = now.find(element => element.dataset.tab === was.k);
  const fl = from ? from.offsetLeft : was.l;
  const fw = from ? from.offsetWidth : was.w;

  const pill = html2el('<i class="ptabpill" aria-hidden="true"></i>');

  track.append(pill);
  on.classList.add('slid');
  noteMotion(on.dataset.tab, 'tabslide');

  pill
    .animate(
      [
        { transform: `translateX(${fl}px)`, width: `${fw}px` },
        { transform: `translateX(${on.offsetLeft}px)`, width: `${on.offsetWidth}px` },
      ],
      { duration: 200, easing: EASE_OUT, fill: 'forwards', id: 'tabslide' },
    )
    .finished.catch(() => {})
    .then(() => {
      pill.remove();
      el.querySelector('.ptab.slid')?.classList.remove('slid');
    });

  return grow;
}

/** The tab in front in sight (2026-10-30), clear of the box's fades (TRACK_FADE, the CSS's .ofl): scrolled the least that shows it
 *  whole — its start where it is wider than the box —, gliding when the strip moves (`smooth`), else at once. */
const TRACK_FADE = 24;

function revealTab(track, tab, smooth) {
  const start = tab.offsetLeft - TRACK_FADE;
  const end = tab.offsetLeft + tab.offsetWidth + TRACK_FADE;
  const scrolled = track.scrollLeft;
  const width = track.clientWidth;

  const to = start < scrolled ? start : end > scrolled + width ? Math.min(start, end - width) : null;

  if (to !== null) track.scrollTo({ left: Math.max(0, to), behavior: smooth && !REDUCED.matches ? 'smooth' : 'auto' });
  trackEdges(track);
}

// A half's strip up to this wide whose tabs do not fit folds those behind to their marks, a PR's to its number; a wider
// one scrolls them, and one they fit keeps every name. On a draw and a resize, never on a scroll.
const FOLD_MAX = 640;

function trackFold(track) {
  track.classList.remove('fold');
  const strip = track.parentElement.clientWidth;

  track.classList.toggle('fold', strip <= FOLD_MAX && track.scrollWidth > track.clientWidth + 1);
}

/** Which ends of the tabs' box have tabs past them, faded out: on a draw, a scroll and a resize of the strip. Its own
 *  padding is no tab: a strip at its end whose tabs then grow by a pixel is at its end still. */
const TRACK_PAD = 4; // the CSS's .ptrack

function trackEdges(track) {
  const scrolled = track.scrollLeft;
  const moreLeft = scrolled > TRACK_PAD;
  const moreRight = scrolled + track.clientWidth < track.scrollWidth - TRACK_PAD;

  track.classList.toggle('ofl', moreLeft);
  track.classList.toggle('ofr', moreRight);
}

// The shell's word: the chat's pages, the ones to show and where each one goes — a half's body, in CSS px
// (points in the app). The overlay covers the whole window and each web view is placed inside it, so the two
// halves can each have a page up. `show`/`left`/`top` repeat the first of them for a shell built before the
// split existed. Sent by syncTerm, and again whenever that geometry moves.
const groupRect = half => {
  const rect = $(GEL[half].body).getBoundingClientRect();

  return {
    left: Math.round(rect.left),
    top: Math.round(rect.top),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
};

// A dialog open puts the pane down for as long as it is up (2026-09-22): a
// native view over the chat column covers a dialog centred on the board, and the picker used to sidle into the
// strip of board still showing rather than fight it. Lowering the pane instead leaves the dialog where every
// dialog belongs — the middle of the window, over a dimmed board — and hands the keyboard back on the way down.
// Nothing reloads: the shell only hides the web view, and the tab comes back with the dialog's close — the settings
// are a dialog too since 2026-09-28; the status bar's usage panel, which rises into the column, too (2026-12-03); and the
// properties laid over the chat in a narrow window (2026-12-14, propsOver). A place has the chat's column (Skills,
// Loops, a plugin's: placeOpen): no page of the chat's over it — but the place's own (its `pages`: Loops', PRs'), and
// a plugin place's own, each over its box (xPanes), as those in a plugin's tab are.
function postPane(session, place = placeOf(session)) {
  if (!inApp) return;
  if (sharing.size) shareSweep();
  const lowered = !!document.querySelector('dialog[open], #sbPanel > *, #props.over, #fishBox.over:not([hidden])');
  const over = placeOpen('main');
  const own = over?.pages; // the open place's own pages

  const chats = placeHides()
    ? []
    : place
        .map((key, half) =>
          isPaneTab(key) && !editorAsleep(key) && !$(GEL[half].grp).hidden ? { key, ...groupRect(half) } : null,
        )
        .filter(Boolean); // not behind a half filling the column

  const panes = lowered ? [] : [...(own?.panes() || []), ...chats, ...xPanes()];

  // the page with the keys, or null when they are the board's — claude, a zsh, the changes — with a page beside them
  // (2026-10-14): the first page stood in for them, so the shell gave that page the keys on its next change, and as
  // the message did not change between the two, a move from claude back to the page was never posted
  // …the open place's page, or a plugin's once it is clicked; asked per page, since the first post comes before `xp` is
  const held = panes.find(pane => pane.key === (own?.keys() ?? xp.keys))?.key || null;

  const focus = lowered
    ? null
    : placeHolds()
      ? held
      : isPaneTab(place[focusG]) && panes.some(pane => pane.key === place[focusG])
        ? place[focusG]
        : held && xPageTab(xPages.get(held))?.dataset.tab === place[focusG] // …and its tab's half is the keys'
          ? held
          : null;

  if (!lowered) xKeysMark(focus);

  const msg = {
    type: 'pane',
    id: session?.id || null,
    keys: [...paneKeys(session), ...(own ? own.kept() : []), ...xPagesKept()], // kept, never let go of
    panes,
    lowered, // for a dialog: a program's picture leaves its box a still of it
    focus,
    show: focus || panes[0]?.key || null,
    left: panes[0]?.left || 0,
    top: panes[0]?.top || 0,
  };

  const sig = JSON.stringify(msg);

  // where each was, for a view made again: a tab brought back, or one let go of to make room. No news by itself
  for (const pane of msg.panes) if (isPageTab(pane.key) && paneUrls.has(pane.key)) pane.at = paneUrls.get(pane.key);

  if (sig === postPane.last) return; // syncTerm posts on every update of the open chat; the shell lays its views out again on each
  postPane.last = sig;
  post(msg);
}

const repostPane = () => postPane(state.sessions.get(state.current) || null);

if (inApp) {
  const repost = () => {
    const session = state.sessions.get(state.current);

    if (session && placeOf(session).some(key => isPaneTab(key) || kindOf(key))) postPane(session);
  };

  const ro = new ResizeObserver(repost);

  for (const id of ['#chat', '#groups']) ro.observe($(id));
  onGroup(tm => ro.observe($(tm.el.body)));
  window.addEventListener('resize', repost);
  for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close', repostPane); // the pane comes back up
}

// Both strips, one handler: which half a click landed in is the strip it came from.
$('#groups').addEventListener('click', event => {
  const strip = event.target.closest('.ptabs');

  if (!strip) return;
  const half = +strip.closest('.grp').dataset.g;
  const session = state.sessions.get(state.current);

  if (!session) return;
  const more = event.target.closest('.gmore');

  if (more) {
    if (!ctxJustShut(`pane${half}`)) ctxUnder(tabRows(session, placeOf(session)[half], half), more, `pane${half}`);
    return;
  } // its rows for the tab in front there

  if (event.target.closest('.pundo-b')) return void undoClose(session); // the zsh closed a moment ago, back

  if (event.target.closest('.pfill')) {
    focusGroup(half);
    return void toggleZoom(session);
  } // fill the column, or show them all

  const plus = event.target.closest('.pnew');

  if (plus) {
    if (!ctxJustShut(`plus${half}`)) newTabMenu(session, plus, half);
    return;
  } // a press on it with its list up only shuts the list

  const cp = event.target.closest('.pcopy');

  if (cp) {
    const tabKey = cp.closest('.ptab').dataset.tab;

    if (addrEdit) addrLeave(session);
    return copyPaneUrl(strip.querySelector(`.ptab[data-tab="${CSS.escape(tabKey)}"] .purl`), cp);
  } // the page's address, not what is typed over it

  if (event.target.closest('.pshare')) {
    const tabKey = event.target.closest('.ptab').dataset.tab;

    for (const [key, share] of sharing) if (share.tab === tabKey && share.chat === session?.id) unshare(key);
    return;
  } // the eye: Claude looks no more

  const nav = event.target.closest('.nav');

  if (nav) {
    focusGroup(half);
    if (addrEdit) addrLeave(session);
    if (nav.dataset.nav === 'give') return void givePageTab(nav.closest('.ptab').dataset.tab);
    if (nav.dataset.nav === 'point') return void pointPageTab(nav.closest('.ptab').dataset.tab);
    post({ type: 'nav', what: nav.dataset.nav });
    return;
  }

  const url = event.target.closest('.purl');

  if (url) return isPageTab(url.dataset.key) ? addrEditAt(session, url.dataset.key, half) : copyPaneUrl(url);
  if (event.target.closest('.paddr, .pedit')) return; // a blank tab's address, a page's being edited: typed into, not a tab to open
  const tab = event.target.closest('.ptab');

  if (!tab) return;
  const key = tab.dataset.tab;

  if (event.target.closest('.x')) {
    closeTab(session, key);
    return keysBack(); // the tab may have had them
  }

  openTab(session, key);
});

// A middle click on a tab closes it, as in a browser (2026-11-28): what its × does, on a tab that has one (the chat's
// has none and stays). Pressed and released on the same tab, by mousedown and mouseup, which every engine sends for
// that button — auxclick is not counted on in the app's WebKit —, the press kept from the browser (Windows'
// autoscroll); never over a box, where X's middle click pastes, nor the page's ‹ › ↻ ↗.
{
  let pressed = null;

  const tabAt = event =>
    event.button === 1 && !event.target.closest('.paddr, .pedit, .navs') ? event.target.closest('.ptabs .ptab') : null;

  $('#groups').addEventListener('mousedown', event => {
    const tab = tabAt(event);

    pressed = tab?.querySelector('.x') ? tab.dataset.tab : null;
    if (pressed) event.preventDefault();
  });

  $('#groups').addEventListener('mouseup', event => {
    const key = pressed;

    pressed = null;
    if (event.button !== 1 || !key || tabAt(event)?.dataset.tab !== key) return;
    const session = state.sessions.get(state.current);

    event.preventDefault();
    if (session && tabKeys(session).includes(key)) closeTab(session, key);
  });
}

// The tabs past the strip's ends (2026-10-30): a sideways swipe scrolls their box by itself; a wheel turned over the
// strip, or a swipe down it, scrolls it too — down is further along — rather than nothing. Each strip's own listener,
// non-passive: nothing else scrolls under it. The box is drawn anew with the strip, so its scroll is heard in capture.
const tabsWheel = event => {
  const track = event.currentTarget.querySelector('.ptrack');

  if (!track || track.scrollWidth <= track.clientWidth || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  event.preventDefault();
  track.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? track.clientWidth : 1);
};

const stripRo = new ResizeObserver(es => {
  for (const entry of es) {
    const track = entry.target.querySelector('.ptrack');

    if (!track) continue;
    const front = track.querySelector('.ptab.on[data-tab]');

    trackFold(track);
    if (front) revealTab(track, front);
    else trackEdges(track);
  }
});

onGroup(tm => {
  const el = $(tm.el.tabs);

  el.addEventListener('wheel', tabsWheel, { passive: false });

  el.addEventListener(
    'scroll',
    event => {
      if (event.target.classList?.contains('ptrack')) trackEdges(event.target);
    },
    { capture: true, passive: true },
  );

  stripRo.observe(el);
});

// A click anywhere in a half is being in it — the keys follow the pointer, as they do between editor groups.
// Not the strips: their own click already says which half, and re-rendering them under a mousedown would take
// the button out from under the click that followed it.
$('#groups').addEventListener(
  'mousedown',
  event => {
    if (event.target.closest('.ptabs')) return;
    const grp = event.target.closest('.grp');

    if (grp) focusGroup(+grp.dataset.g);
  },
  true,
);

// …and a click on a page in the pane, which the shell reports (2026-09-28): a native view over the half, so the page
// never saw it, and ⌘W and ⌥⌘W went on acting on the half the keys had been in before.
window.peixPaneFocus = key => {
  fishShut(false); // a press elsewhere, which its own listener never hears
  const session = state.sessions.get(state.current);
  const tab = xPageTab(xPages.get(key));

  if (xPages.has(key) && !tab) return xPageKeys(key); // a plugin place's page (2026-12-21)
  const own = placeOpen('main')?.pages;

  if (own?.kept().includes(key)) return own.pressed?.(key); // …or the open place's own
  placeOpen('main')?.chat?.take(); // one of the chat's it shows
  if (tab) xp.keys = key; // …or one in a tab of its: its half first, then its keys (postPane)
  const half = session ? placeOf(session).indexOf(tab?.dataset.tab || key) : -1;

  if (addrEdit) addrLeave(session);
  if (half >= 0) focusGroup(half);
  if (tab) repostPane();
}; // an address being edited is put back, as a click in a browser's page does

// …and ⌘W in VS Code Web with no editor open (2026-10-14), which the editor keeps from the Window menu: the shell
// hears it from the page and names the view's tab, which goes as ⌘W's would — by that key, not the half's.
window.peixPaneClose = key => {
  const session = state.sessions.get(state.current);

  if (session && tabKeys(session).includes(key)) dropTab(session, key);
};

// …and a new window a page asks for (2026-10-21): a link with target=_blank, VS Code Web's every link out — a tab of
// the chat's own, as a browser's new tab. The shell loaded it in the view it came from, and the editor's tab has no
// strip: GitHub filled its half with no address and no way back. False — a view not the open chat's, not a web
// page — and the shell loads it there still. A link ⌘-clicked (2026-12-10, `behind`): beside the page it was in,
// which stays in front, as a browser's; ⇧⌘ brings it forward as any new window. A site the board does not keep goes
// to the browser either way.
window.peixPaneOpen = (key, url, behind = false) => {
  if (IN_PANE.test(url) && placeOpen('main')?.pages?.open?.(key, url, behind)) return true; // the open place's own page's

  const session = state.sessions.get(state.current);

  const inTab = !!session && xPageTab(xPages.get(key))?.dataset.chat === session.id; // a page over a plugin's tab

  if (!session || !IN_PANE.test(url) || !(inTab || paneKeys(session).includes(key))) return false;
  if (behind && inBoard(url)) openBehind(session, key, url);
  else if (isLoggedTab(key)) openPageTab(session, pageTab(session, url, true) || pageKey(session, url, true));
  else openExternal(url, { s: session });
  return true;
}; // a logged-in page's new window, logged in as it is: a tab of the same kind, in its store (the shell's storeOpened)

/** A page on a tab of its own right after tab `from`, on its strip — with none, beside the chat — and nothing else moved: the tab in front stays,
 *  the keys too, and its view is made when it is first shown. A page on a tab already: that tab, left as it is. */
function openBehind(session, from, url) {
  const logged = isLoggedTab(from); // a logged-in page's, logged in too

  if (pageTab(session, url, logged)) return;

  const key = pageKey(session, url, logged);
  const pages = state.paneGh.get(session.id) || [];
  const at = pages.indexOf(from);

  state.paneGh.set(session.id, at < 0 ? [...pages, key] : [...pages.slice(0, at + 1), key, ...pages.slice(at + 1)]);

  if (isSplit(session)) {
    if (!homes.has(session.id)) homes.set(session.id, new Map());
    homes.get(session.id).set(key, from ? homeOf(session, from) : besideChat(session));
  }

  const order = tabOrder.get(session.id);

  if (order?.includes(from)) tabOrder.set(session.id, order.toSpliced(order.indexOf(from) + 1, 0, key));
  if (session.id === state.current) syncTerm(session);
}

// A tab's menu (2026-12-14): its right-click and its pane's control at the strip's end, one set of rows in words, each
// with its key — the tab closed, moved to another pane, split off with; the pane filling the column, the column one
// pane again, the pane closed. The launcher has them for the tab the keys are in (tabActions). `key` null: an empty
// pane's, the pane's rows alone.
const CHAT_STAYS = 'The chat’s tab stays: it has no × — ✓ Done ends the chat';

function tabRows(session, key, group) {
  const split = isSplit(session);
  const gs = groupsOf(session);
  const at = split ? group : 0;
  const now = () => state.sessions.get(session.id) || session;
  const rows = [];

  if (key) {
    if (pageLooks(key)) {
      rows.push(
        { t: 'Give to Claude', ic: ICON.claude, fn: () => givePageTab(key) },
        ...(trialOn('pages')
          ? [
              { t: 'Click a thing in it…', ic: ICON.point, fn: () => pointPageTab(key) },
              shareState(key)
                ? { t: 'Stop Claude looking at it', ic: EYE, fn: () => unshare(key) }
                : { t: 'Let Claude look at it by itself…', ic: EYE, fn: () => sharePageTab(key) },
            ]
          : []),
        { hr: true },
      );
    }

    rows.push(
      key === 'chat'
        ? { t: 'Close this tab', ic: ICON.close, k: '⌘W', off: true, tip: CHAT_STAYS }
        : { t: 'Close this tab', ic: ICON.close, k: '⌘W', fn: () => dropTab(now(), key) },
    );

    if (split && key !== 'chat') {
      const to = gs.length > 2 ? gs[(gs.indexOf(group) + 1) % gs.length] : gs.find(other => other !== group);

      rows.push({
        t: gs.length > 2 ? 'Move to the next pane' : 'Move to the other pane',
        ic: ICON.forward,
        fn: () => {
          moveTab(now(), key, to);
          tabLanded(now(), key);
        },
      });
    }

    const alone = keysIn(session, at).length < 2;

    rows.push({ hr: true });

    for (const [side, words, direction, glyph] of [
      ['right', 'Split right with this tab', 'row', ICON.side],
      ['bottom', 'Split below with this tab', 'col', ICON.over],
    ]) {
      const room = !alone && roomFor(session, at, direction);

      rows.push({
        t: words,
        ic: glyph,
        off: !room,
        ...(room
          ? {}
          : { tip: alone ? 'Its only tab here: a pane of its own already' : 'No room for another pane here' }),
        fn: () => {
          tabToSide(now(), key, at, side);
          tabLanded(now(), key);
        },
      });
    }
  }

  if (!split) return rows;
  const filled = zoomed.get(session.id) === group;

  return [
    ...rows,
    ...(rows.length ? [{ hr: true }] : []),
    {
      t: filled ? 'Show all panes' : 'Fill the column',
      ic: filled ? ICON.unfill : ICON.fill,
      k: '⇧⌘⏎',
      fn: () => {
        focusGroup(group);
        toggleZoom(now());
      },
    },
    {
      t: 'Back to one pane',
      ic: LAY.one,
      k: '⌘0',
      tip: 'This pane alone; the others’ tabs join it',
      fn: () => {
        focusGroup(group);
        hotOnlyHalf();
      },
    },
    { t: 'Close this pane', ic: ICON.close, tip: 'Its tabs join the pane beside it', fn: () => closeHalf(group) },
  ];
}

/** A tab moved by a row, or a drag: the column drawn again, the keys with it — a page keeps them, as on its own click. */
function tabLanded(session, key) {
  if (isPageTab(key)) shownPr.url = pageUrl(key);
  syncTerm(session);
  fitTerm();
  if (isPageTab(key)) return;
  renderHead(session);
  focusBoard();
  focusTerm();
}

/** The launcher's rows for the tab the keys are in: its menu's, but the ones it cannot take. */
const tabActions = (session, of) =>
  tabRows(session, tabOf(session) || null, focusG)
    .filter(row => row.fn && !row.off)
    .map(row => ({ name: row.t, sub: of, ...(row.k ? { hint: row.k } : {}), fn: row.fn }));

// A tab dragged (2026-09-25): along its strip it takes the place the line shows (tab-order.js), on another's too; onto
// another pane it moves there — the strips list only their own tabs, so this is how one goes across —, and held in a pane's outer quarter it is a pane of its own on that side (2026-11-25, with tiles about;
// any pane, one too, since 2026-12-14). Pointer events and not HTML drag and drop: the drop can land over the app's
// pane, a native view the page cannot see, and the board's web view keeps getting the drag's moves (AppKit sends them
// to the view the press started in) while elementFromPoint still names the pane underneath. A press that never travels
// 5 px is a click, and the click that follows a real drag is swallowed. The target says what a drop does (2026-12-14):
// "Move here" over another pane at once, "Split right" (left, above, below) at an edge only after EDGE_HOLD_MS there —
// Chrome's answer to splits made by accident —, on the target's strip too while a web page covers its body in the app;
// in the chat's colour (--tablit), never the accent.
{
  let drag = null;
  const EDGE_HOLD_MS = 450;
  const SPLIT_SAID = { left: 'Split left', right: 'Split right', top: 'Split above', bottom: 'Split below' };

  const halfAt = (clientX, clientY) => {
    const group = document.elementFromPoint(clientX, clientY)?.closest('.grp');

    return group ? +group.dataset.g : null;
  };

  const lit = half => {
    for (const tm of terms) $(tm.el.grp).classList.toggle('drop', half === tm.g && half !== drag?.from);
  };

  // a pane's edge: the outer quarter of its body that way is a pane of its own there — shown as the half it would take
  // (#tdrop) —, its middle or its strip the pane as ever. No room, or the tab alone in its own pane: no edge.
  const EDGE = 0.25;

  const edgeAt = (clientX, clientY) => {
    if (prefs.edgeDrops === false) return null; // turned off in Settings › Terminal: a drop moves a tab, never splits

    const el = document.elementFromPoint(clientX, clientY);
    const grp = el?.closest('.grp');

    if (!grp || el.closest('.ptabs')) return null;

    const group = +grp.dataset.g;
    const session = state.sessions.get(state.current);

    if (!session) return null;
    if (group === drag.from && keysIn(session, isSplit(session) ? group : 0).length < 2) return null; // its only tab: a pane of its own

    const rect = $(GEL[group].body).getBoundingClientRect();
    const fx = (clientX - rect.left) / rect.width;
    const fy = (clientY - rect.top) / rect.height;

    const [side, near] = /** @type {[string, number][]} */ ([
      ['left', fx],
      ['right', 1 - fx],
      ['top', fy],
      ['bottom', 1 - fy],
    ]).sort((first, second) => first[1] - second[1])[0];

    if (near > EDGE || near < 0 || !roomFor(session, group, side === 'left' || side === 'right' ? 'row' : 'col')) {
      return null;
    }

    const half =
      side === 'left'
        ? [rect.left, rect.top, rect.width / 2, rect.height]
        : side === 'right'
          ? [rect.left + rect.width / 2, rect.top, rect.width / 2, rect.height]
          : side === 'top'
            ? [rect.left, rect.top, rect.width, rect.height / 2]
            : [rect.left, rect.top + rect.height / 2, rect.width, rect.height / 2];

    return { g: group, side, half };
  };

  const zone = dropZone();

  const showZone = edge => {
    zone.hidden = !edge;
    if (drag) drag.zone = edge;
    if (!edge) return;

    Object.assign(zone.style, {
      left: `${edge.half[0]}px`,
      top: `${edge.half[1]}px`,
      width: `${edge.half[2]}px`,
      height: `${edge.half[3]}px`,
    });

    zone.dataset.side = edge.side;
    zone.textContent = SPLIT_SAID[edge.side];
  };

  /** What a drop would do, drawn: the edge once held there, else the pane under the pointer when it is another. */
  const draw = () => {
    const edge = drag.edge;
    const held = !!edge && !!drag.wait && performance.now() - drag.wait.since >= EDGE_HOLD_MS - 5;
    const over = held || !splitNow() ? null : halfAt(drag.px, drag.py);
    const target = held ? edge.g : over !== null && over !== drag.from ? over : null;

    drag.slot = slotAt(state.sessions.get(state.current), drag.k, drag.from, drag.px, drag.py);
    showSlot(drag.slot, drag.px);
    showZone(held ? edge : null);
    lit(over);
    dropSay(drag.slot ? null : target, held ? SPLIT_SAID[edge.side] : 'Move here'); // on a strip its line says it
  };

  const end = () => {
    if (!drag) return;
    clearTimeout(drag.hold);
    drag.ghost?.remove();
    drag.b.classList.remove('dragging');
    document.body.classList.remove('tabdrag');
    lit(null);
    showSlot(null);
    showZone(null);
    dropSay(null);
    drag = null;
  };

  $('#groups').addEventListener('pointerdown', event => {
    const tab = event.target.closest('.ptab');

    if (!tab || event.button !== 0 || event.target.closest('.x, .nav, .paddr, .pedit')) return; // a page's buttons and a box typed in are not the tab's handle

    drag = {
      k: tab.dataset.tab,
      from: +tab.closest('.grp').dataset.g,
      x: event.clientX,
      y: event.clientY,
      px: event.clientX,
      py: event.clientY,
      b: tab,
      ghost: null,
      zone: null,
      edge: null,
      slot: null,
      wait: null,
      hold: 0,
    };
  });

  window.addEventListener('pointermove', event => {
    if (!drag) return;

    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      drag.ghost = document.body.appendChild(drag.b.cloneNode(true));
      drag.ghost.classList.remove('on');
      drag.ghost.classList.add('ghost');
      drag.b.classList.add('dragging');
      document.body.classList.add('tabdrag');
      zone.style.setProperty('--tablit', getComputedStyle($('#chat')).getPropertyValue('--tablit')); // outside #chat: its colour lent
    }

    drag.ghost.classList.toggle('low', !!drag.slot);
    drag.ghost.style.left = `${event.clientX}px`;
    drag.ghost.style.top = `${event.clientY}px`;
    drag.px = event.clientX;
    drag.py = event.clientY;
    drag.edge = edgeAt(event.clientX, event.clientY);

    const edge = drag.edge;

    if (!edge) drag.wait = null;
    else if (!drag.wait || drag.wait.g !== edge.g || drag.wait.side !== edge.side) {
      const wait = { g: edge.g, side: edge.side, since: performance.now() };

      drag.wait = wait;
      clearTimeout(drag.hold);

      drag.hold = setTimeout(() => {
        if (drag?.wait === wait) draw();
      }, EDGE_HOLD_MS); // held there, the pointer still: the edge says so without another move
    }

    draw();
  });

  window.addEventListener('pointerup', event => {
    if (!drag) return;

    const { k: key, from, ghost, zone: edge, slot } = drag;
    const to = ghost ? halfAt(event.clientX, event.clientY) : null;

    end();
    if (!ghost) return;

    // the click this release makes, if it makes one — once: a page out of sight runs its timers a second apart, and a
    // swallow left for the timeout ate the next real click (the harness's, 2026-09-28)
    const swallow = ev => {
      ev.stopPropagation();
      ev.preventDefault();
    };

    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, true), 0);
    const session = state.sessions.get(state.current);

    if (!session || !tabKeys(session).includes(key)) return;

    if (edge) {
      haptic('generic');
      tabToSide(session, key, edge.g, edge.side);
    } else if (slot?.group === from) {
      // along its own strip: its place alone, the tab in front and the keys as they were
      if (slot.still) return;
      haptic('generic');
      orderTab(session, key, slot.before, from);
      return syncTerm(session);
    } else if (to === null || to === from || !splitNow()) return;
    else {
      moveTab(session, key, to);
      if (slot) orderTab(session, key, slot.before, to);
    }

    tabLanded(session, key);
  });

  window.addEventListener('pointercancel', end);
  window.addEventListener('blur', end);
}

/** The drop's half (#tdrop), the tabs' and the panes' drags' one: in the body, outside #chat — so it lends its colour. */
function dropZone() {
  return (
    $('#tdrop') ||
    document.body.appendChild(Object.assign(document.createElement('div'), { id: 'tdrop', hidden: true }))
  );
}

/** A drop's words on its target's strip too, while a web page covers that pane's body in the app — the page, a native
 *  view, is over whatever the page draws there. `group` null: none. */
function dropSay(group, words = '') {
  const session = state.sessions.get(state.current);
  const place = session ? placeOf(session) : [];

  for (const tm of terms) {
    const strip = $(tm.el.tabs);
    const want = inApp && group === tm.g && (isPaneTab(place[tm.g]) || !!xPageOver(drawnIn(tm.g)));

    strip.classList.toggle('saying', want);
    if (want) strip.dataset.say = words;
    else delete strip.dataset.say;
  }
}

/** The strip's address, clicked, or its copy button (`button`, 2026-10-20): the whole URL (scheme and all) to the
      clipboard. On the address a selection made by hand inside it wins — that is someone copying part of it
      themselves; the button copies the whole whatever is selected. The clipboard API wants a gesture and a focused
      document, which a click on the board gives it; the textarea is the fallback when it still says no. */
async function copyPaneUrl(el, button) {
  const url = el?.dataset.url || '';
  const sel = getSelection();

  if (!url || (!button && sel && !sel.isCollapsed && el.contains(sel.anchorNode))) return;

  try {
    await navigator.clipboard.writeText(url);
    return addrSay(el, 'Address copied');
  } catch {
    // the clipboard said no: the textarea's copy below
  }

  const ta = document.createElement('textarea');

  ta.value = url;
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;

  try {
    ok = document.execCommand('copy');
  } catch {
    // ok stays false: the address says to copy it by hand
  }

  ta.remove();
  addrSay(el, ok ? 'Address copied' : 'Could not copy — select it and ⌘C', !ok);
}

/** …and what it did, said in the address itself (2026-10-20): a note under the strip was under the page's own view
      in the app, where nobody saw it. The address rolls up and away, the words roll in (`.psaid`, a status), the
      button's sheets give way to a ✓ (`.copied`), and COPIED_MS later the address rolls back; a click meanwhile holds
      it. A redraw of the strip takes it all with it. */
const COPIED_MS = 1400;

function addrSay(el, text, err) {
  const tab = el.closest('.ptab.addr');

  if (!tab) return note(el, text, err);

  const left = el.offsetLeft;
  const wd = el.offsetWidth; // where the address is, read before anything is written

  let said = tab.querySelector(':scope > .psaid');

  if (!said) {
    said = document.createElement('span');
    said.className = 'psaid';
    said.setAttribute('role', 'status');
    el.after(said);
  }

  said.style.left = `${left}px`;
  said.style.width = `${wd}px`;
  said.textContent = text;
  tab.classList.toggle('cperr', !!err);
  tab.classList.add('copied');
  clearTimeout(tab._said);
  tab._said = setTimeout(() => tab.classList.remove('copied'), err ? 4000 : COPIED_MS);
}

/** A page's address, clicked (2026-10-27; a click copied it before, and the copy is its button's now): a browser's
      address bar — the whole URL in a box, selected; ⏎ goes where it says (an address, a bare host, else a search:
      typedPage) in that same view, its history kept, and the page has the keys again; esc puts the address back and
      gives the page the keys; the box left any other way puts it back too. What is typed is addrEdit's, not the
      markup's, so a redraw of the strip keeps it (renderTabs). In the app the board's view takes the keys from the page
      for it ({type: 'focus'}), and 'keys' gives them back. */
function addrEditAt(session, key, half) {
  focusGroup(half);
  post({ type: 'focus' });
  addrEdit = { sid: session.id, key, q: paneUrl(key) };
  renderTabs(session);
  const box = /** @type {HTMLInputElement} */ (document.querySelector('.ptabs .ptab.editing .pedit'));

  if (box) {
    box.value = addrEdit.q;
    box.focus();
    box.select();
  }
}

function addrLeave(session, keys) {
  const key = addrEdit?.key;

  addrEdit = null;
  if (session) renderTabs(session);
  if (key && keys) post({ type: 'nav', what: 'keys', key });
}

function addrGo(session, raw) {
  const key = addrEdit?.key;
  const url = raw.trim() && typedPage(raw.trim()).url;

  if (!url) return addrLeave(session, true);
  addrEdit = null;
  renderTabs(session);
  if (!IN_PANE.test(url)) return openExternal(url, { s: session });
  post({ type: 'nav', what: 'go', key, url });
}

{
  const at = () => state.sessions.get(state.current);

  $('#groups').addEventListener('input', event => {
    if (event.target.matches?.('.pedit') && addrEdit) addrEdit.q = event.target.value;
  });

  $('#groups').addEventListener('keydown', event => {
    if (
      !event.target.matches?.('.pedit') ||
      !addrEdit ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.isComposing
    ) {
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      addrGo(at(), event.target.value);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      addrLeave(at(), true);
    }
  });

  // a press elsewhere on the strips keeps the keys in the box, so what it presses is not drawn away under its click
  // (the box put back at the blur would redraw the strip): its click lets go of the box itself
  $('#groups').addEventListener('mousedown', event => {
    if (addrEdit && event.target.closest?.('.ptabs') && !event.target.closest('.pedit')) event.preventDefault();
  });

  // the box left: put back, unless a redraw of the strip has just given the keys to the box drawn in its place
  $('#groups').addEventListener('focusout', event => {
    if (!event.target.matches?.('.pedit')) return;

    setTimeout(() => {
      if (addrEdit && !document.activeElement?.matches?.('.pedit')) addrLeave(at());
    }, 0);
  });
}

/** A tab chosen — by a click or ⌥⌘←/→: it comes up in its own half, which becomes the one the keys are in.
      A page is shown as it stands, wherever it was followed to, and keeps the keys; the rest, the keyboard follows. */
function openTab(session, key) {
  setTab(session, key);

  if (isPageTab(key)) {
    shownPr.url = pageUrl(key);
    syncTerm(session);
  } else {
    syncTerm(session);
    focusBoard();
    focusTerm();
  }
}
