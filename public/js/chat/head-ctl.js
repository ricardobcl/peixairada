// ---- the header's own controls (2026-12-14) ---------------------------------------------------------------------------
// Every action of the open chat lived under ··· from 2026-09-24; since 2026-12-14 a few fixed ones stand in the row,
// between its news and ···, in the same order whatever the chat's state: ＋ a new tab while the column is one pane, the
// layout, ✓ Done; and after ···, last, the properties' switch, over their column. Borderless icons as ··· is; Done alone
// carries its word while the row has room, and what gives way when it is short is fitHeadPrs's. In the app the
// header's bare ground is the title bar (onBar): each control is a button, so it takes its own press.

/** Why the chat cannot be ticked: at work — a turn, or a question to you — or nothing to tick yet; '' when it can. */
function doneWhy(session) {
  if (session.done || canTick(session)) return '';
  if (asking(session)) return 'Not while it asks you — answer it first';
  if (session.alive && session.status !== 'idle') return 'Not while it is at work — Done would end it mid-turn';
  return 'Nothing to tick yet — it has said nothing';
}

const DONE_ALT = '⌥-click deletes it from the board: its claude ends, the transcript stays';

// ↩: a done chat's slot brings it back
const BACK_GLYPH =
  '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.5 2.5 6.5l3 3"/><path d="M2.5 6.5h6.75a3.5 3.5 0 0 1 0 7H7.5"/></svg>';

/** ✓ Done, or ↩ Bring back on a done chat: the card's tick, in the row. Greyed while the chat is at work, saying why. */
function doneCtl(session) {
  if (session.done) {
    return `<button type="button" class="hctl hdone back" id="doneBtn" aria-label="Bring back" title="${esc(`Bring it back — untick it, as the card's ↩ · ${DONE_ALT}`)}">${BACK_GLYPH}${ICON.forget}<span class="hw">Bring back</span></button>`;
  }

  const why = doneWhy(session);
  const ends = why ? '' : watchEnds(session);

  const tip = why
    ? `${why} · ${DONE_ALT}`
    : `${ends ? `Tick it done — it ends ${endsIts(session)}, so it asks once more` : 'Tick it done — it comes back on new activity'}; the next chat to do opens · ${DONE_ALT}`;

  return `<button type="button" class="hctl hdone${why ? ' off' : ''}" id="doneBtn" aria-label="Done"${why ? ' aria-disabled="true"' : ''} title="${esc(tip)}">${ICON.tick}${ICON.forget}<span class="hw">Done</span></button>`;
}

// ---- ＋, a new tab (2026-12-14): one short list of every kind the chat can open ----------------------------------------
// In the header while the column is one pane; split, each pane's strip has its own (renderTabs), whose new tab lands in
// that pane (openHere). The list is #ctxm's (a small non-modal dialog, so in the app it shows over a web page), each
// kind with its key: the + is where a pointer meets ⌥⌘T.
const CHEV = '<svg class="ic st chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>';

/** The kinds of tab the chat can open where it runs — a browser has no page, PR or VS Code Web tab (inApp) —, each with
 *  its key. `group`: a pane's own (its + or an empty pane's buttons), whose new tab is that pane's; none, each row is
 *  its key's own path. Rows for ctxShow. */
function tabKinds(session, group = null) {
  const here = group !== null;

  const at = fn => () => (here ? openHere(session, group, fn) : fn()); // a pane's +: the tab lands in that pane

  const zsh = shellLive(session);
  const sh = shName();
  const ed = inApp || onVim();
  const gh = inApp && (!!session.prs?.length || !!(session.cwd && state.repos[session.cwd]));

  return [
    ...(session.cwd
      ? [
          {
            t: zsh ? `Another ${sh}` : `A ${sh}`,
            ic: ICON.term,
            k: here ? '⌥⌘⇧T' : zsh ? '⌘T' : '⌥⌘T',
            fn: at(() => (here ? startShell(session, true, 'here') : zsh ? startShell(session, true) : hotShell())),
          },
          { t: 'Changes', ic: ICON.diff, k: '⇧⌘C', fn: at(() => hotDiff()) },
        ]
      : []),
    { t: 'Timeline', ic: ICON.timeline, k: '⌥⌘J', fn: at(hotTimeline) },
    ...(hasAgents(session) ? [{ t: 'Sub-agents', ic: ICON.agents, k: '⇧⌘A', fn: at(hotAgents) }] : []),
    ...(ed && session.cwd
      ? [{ t: inEdName(), ic: onVim() ? ICON.vim : ICON.vscode, k: '⌥⌘E', fn: at(hotVsCode) }]
      : []),
    ...(gh
      ? [{ t: session.prs?.length ? 'Its PR on GitHub' : 'Its repo on GitHub', ic: ICON.pr, k: '⌥⌘G', fn: at(hotGh) }]
      : []),
    ...(inApp
      ? [{ t: 'A web page', ic: ICON.globe, k: '⌘T', fn: at(() => openBlank(session, here ? 'here' : undefined)) }]
      : []),
    ...TAB_KINDS.flatMap(spec => spec.plus(session)).map(row => ({ ...row, k: row.k || '', fn: at(row.fn) })), // a plugin's (2026-12-19)
  ];
}

const PLUS_BLOCKS = 6; // the last reply's, before the list is about nothing else

/** The last reply's queries and commands, a row each with its first line: what its block's button does (pick-block.js),
 *  for when it has scrolled away. */
function plusOffers(session, at) {
  const offered = offeredBlocks(session);

  if (!offered.length) return [];
  const more = offered.length - PLUS_BLOCKS;

  return [
    { head: 'In the last reply' },
    ...offerRows(offered.slice(0, PLUS_BLOCKS), 'bar').map(row => ({ ...row, fn: at(row.fn) })),
    ...(more > 0 ? [{ info: `${more} more in it: select one and press ⌥⌘⏎` }] : []),
    { hr: true },
  ];
}

/** ＋'s list: the last reply's queries and commands, the kinds, then a zsh in a new pane beside or below. */
function newTabRows(session, group = null) {
  const at = fn => () => (group !== null ? openHere(session, group, fn) : fn());
  const sh = shName();
  const back = reopenRow(session);

  return [
    ...plusOffers(session, at),
    { head: group !== null ? 'A new tab in this pane' : 'A new tab' },
    ...tabKinds(session, group),
    ...(session.cwd
      ? [
          { hr: true },
          { t: `A ${sh} in a new pane beside`, ic: ICON.side, k: '⌘D', fn: at(() => hotSplitTile('row')) },
          { t: `A ${sh} in a new pane below`, ic: ICON.over, k: '⇧⌘D', fn: at(() => hotSplitTile('col')) },
        ]
      : []),
    ...(back ? [{ hr: true }, back] : []), // in the pane it was in, whichever ＋ this is
  ];
}

/** The list under `anchor`, its right edge at the anchor's: the header's ＋, or a strip's (with its pane's `group`). */
function newTabMenu(session, anchor, group = null) {
  ctxUnder(newTabRows(session, group), anchor, group === null ? 'plus' : `plus${group}`);
  plusUp = { sid: session.id, anchor, group };
}

// An offer that came late, a plugin having asked its server first: the list drawn again under the pointer it opened at,
// the keys on the row they were on.
let plusUp = null;

hear('offers:changed', () => {
  const menu = $('#ctxm');
  const session = state.sessions.get(plusUp?.sid);

  if (!session || !menu.open || !/^plus/.test(menu._from) || !plusUp.anchor.isConnected) return;
  const said = row => `${row?.t} ${row?.sub || ''}`;
  const on = said(menu._rows[+(/** @type {HTMLElement} */ (document.activeElement).dataset.i ?? -1)]);

  newTabMenu(session, plusUp.anchor, plusUp.group);
  const index = menu._rows.findIndex(row => said(row) === on);

  if (index >= 0)
  /** @type {HTMLElement} */ {
    menu.querySelector(`[data-i="${index}"]`)?.focus({ preventScroll: true });
  }
});

/** A list of ctxShow's under a control, its right edge at the control's (kept in the window). */
function ctxUnder(rows, anchor, from) {
  const box = anchor.getBoundingClientRect();
  const menu = $('#ctxm');

  ctxShow(rows, box.left, box.bottom + 4, from);
  menu.style.left = `${Math.max(8, Math.round(box.right - menu.offsetWidth))}px`;
}

/** Whether a press on a control whose list `from` it was would only shut it: the press's pointerdown did already. */
const ctxJustShut = from => $('#ctxm')._from === from && performance.now() - ($('#ctxm')._shut || 0) < 400;

/** What the row's controls show of the column's layout; the header is drawn again when a split or a turn changes it
 *  (applySplit, which every one goes through). */
const headLay = session =>
  `${isSplit(session)} ${stacked.has(session.id)} ${groupsOf(session).length} ${session.id === state.current && tileKeysOn()}`;

// ---- the layout (2026-12-14): one control whose icon is the column's layout, its list a picture of each ------------------
// One, Side by side, Stacked — the current one ticked, each with its key; past two panes its icon a grid. Tidy is in the
// list while there are tiles, and a line saying the arrows walk the panes here (tileKeysOn). Every change is one step, no pane's size eased.
const LAY = {
  one: '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/></svg>',
  side: ICON.side,
  over: ICON.over,
  grid: '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M8 2.5v11M2.5 8h11"/></svg>',
};

/** The column's layout: one pane, two side by side or stacked, or a grid of more. */
const layOf = session =>
  !isSplit(session) ? 'one' : groupsOf(session).length > 2 ? 'grid' : stacked.has(session.id) ? 'over' : 'side';

const LAY_SAID = { one: 'one pane', side: 'two panes side by side', over: 'two panes, stacked', grid: 'panes' };

const layCtl = session => {
  const lay = layOf(session);
  const said = lay === 'grid' ? `${groupsOf(session).length} panes` : LAY_SAID[lay];

  return `<button type="button" class="hctl hlay" id="layoutBtn" data-lay="${lay}" aria-haspopup="menu" aria-label="Layout: ${said}" title="Layout — ${said} now: one, side by side or stacked · ⌘0 ⌘2 ⌥⌘2">${LAY[lay]}${CHEV}</button>`;
};

/** The picker's rows: the three layouts with their keys, the current one ticked; past two panes, Tidy and the arrows. */
function layRows(session) {
  const lay = layOf(session);
  const panes = groupsOf(session).length;

  // a layout picked: one pane keeps the one the keys are in (⌘0); two of either kind turn into the other (⌘2, ⌥⌘2)
  const pick = stack => () => {
    const now = state.sessions.get(session.id) || session;

    if (!isSplit(now)) return splitOn(stack);
    if (stacked.has(now.id) !== stack || isTiled(now)) stackSplit(now, stack);
    focusBoard();
    focusTerm();
  };

  return [
    { head: lay === 'grid' ? `Layout · ${panes} panes` : 'Layout' },
    { t: 'One', ic: LAY.one, k: '⌘0', on: lay === 'one', fn: () => (lay === 'one' ? null : hotOnlyHalf()) },
    { t: 'Side by side', ic: LAY.side, k: '⌘2', on: lay === 'side', fn: pick(false) },
    { t: 'Stacked', ic: LAY.over, k: '⌥⌘2', on: lay === 'over', fn: pick(true) },
    ...(lay === 'grid' || (tilesOn(session) && isSplit(session))
      ? [
          {
            t: 'Tidy',
            ic: ICON.tidy,
            tip: 'Every pane back in order: Claude’s on the left, the bigger ones left and up',
            fn: hotTidy,
          },
        ]
      : []),
    ...(session.id === state.current && tileKeysOn()
      ? [{ info: '⌥⌘ and the arrows go between the panes in this chat' }]
      : []),
  ];
}

/** The layout's picker under `anchor`. */
const layoutMenu = (session, anchor) => ctxUnder(layRows(session), anchor, 'layout');

/** ＋ in the row: one pane only — split, the strips add their own tabs. */
const plusCtl = session =>
  isSplit(session)
    ? ''
    : `<button type="button" class="hctl hplus" id="plusBtn" aria-haspopup="menu" aria-label="A new tab" title="A new tab — a ${shName()}, the changes, the timeline${inApp ? ', the editor, its PR, a page' : onVim() ? ', vim' : ''}; or a ${shName()} in a new pane beside or below">${ICON.plus}${CHEV}</button>`;

// ---- the properties' switch (2026-12-14; the rail's foot had it, the window's other corner) -------------------------
// Last in the row, beside the column it shows and hides, pressed while it shows. The column gives way to the chat
// under 1280 px, or 1600 px beside a split chat (props.css); there the switch lays it over the chat's right side, under
// the header, till a click elsewhere (`pover`, page state) — and in the app the native pane goes down meanwhile, as for
// a dialog (postPane). Pressed is what shows, whatever prefs.gProps says.
const PROPS_ROOM = matchMedia('(min-width: 1280px)');
const PROPS_ROOM_SPLIT = matchMedia('(min-width: 1600px)');
const pover = { on: false }; // the column laid over the chat, in a window with no room for it

/** Whether the window has room for the column beside the chat, as props.css has it. */
const propsRoom = () => (splitNow() ? PROPS_ROOM_SPLIT : PROPS_ROOM).matches;

/** Whether the properties lie over the chat now. */
const propsOver = () => pover.on && !propsRoom();

/** Whether the open chat's properties show — beside it or over it —, nothing else having the chat's column. */
const propsShown = () =>
  !!openChat() && (propsRoom() ? !!prefs.gProps : propsOver()) && !placeOpen('main') && !prefs.space;

const PROPS_GLYPH =
  '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M10 2.5v11"/></svg>';

/** The switch: none in Space, which has no properties. */
const propsCtl = () =>
  prefs.space
    ? ''
    : `<button type="button" class="hctl hprops${propsShown() ? ' on' : ''}" id="propsBtn" aria-pressed="${propsShown()}" aria-label="The properties" title="The open chat’s properties — show or hide them${propsRoom() ? '' : ', over the chat: the window is narrow'} · ⌥⌘F">${PROPS_GLYPH}</button>`;

/** The switch as the column stands: its draw asks, and a header drawn before it changed is drawn again. */
function propsSync(session) {
  const button = $('#propsBtn');

  if (button && button.getAttribute('aria-pressed') !== String(propsShown())) {
    drawn.head = null;
    renderHead(session);
  }
}

/** Where the column lies over the chat: its right side, under the header, down to the foot's bar (Resume, Take over)
 *  or the sheet's foot. Every read, then the writes. */
function propsPlace(props) {
  const chat = $('#chat').getBoundingClientRect();
  const head = $('#shead').getBoundingClientRect();
  const foot = $('#resume').hidden ? null : $('#resume').getBoundingClientRect();
  const bottom = foot?.height ? foot.top : chat.bottom;

  props.style.setProperty('--pv-top', `${Math.round(head.bottom)}px`);
  props.style.setProperty('--pv-right', `${Math.round(innerWidth - chat.right)}px`);
  props.style.setProperty('--pv-bottom', `${Math.round(innerHeight - bottom)}px`);
}

/** ⌥⌘F (2026-12-14): the switch's press, from anywhere. */
function hotProps() {
  if (!openChat()) return noChat();
  if (prefs.space) return note($('#shead'), 'Space has no properties');
  propsToggle();
  return true;
}

function propsToggle() {
  if (propsRoom()) {
    prefs.gProps = !propsShown();
    savePrefs();
  } else pover.on = !propsOver();

  drawSides();
  repostPane(); // over the chat, the pane goes down
}

/** The column off the chat again: a click elsewhere, room come back. */
function propsAway() {
  if (!pover.on) return;
  pover.on = false;
  drawSides();
  repostPane();
}

for (const query of [PROPS_ROOM, PROPS_ROOM_SPLIT]) {
  query.addEventListener('change', () => (pover.on ? propsAway() : drawSides()));
} // room come or gone

// a press anywhere but on the column, its switch or a menu it opened puts it away
document.addEventListener(
  'pointerdown',
  event => {
    if (!propsOver() || !(event.target instanceof Element)) return;
    if (!event.target.closest('#props, #propsBtn, dialog[open]')) propsAway();
  },
  true,
);

addEventListener('resize', () => {
  if (propsOver()) propsPlace($('#props'));
});

/** The controls' presses, bound on every draw of the header as its other buttons' are: they act on the chat as it is. */
function wireHeadCtls(session) {
  const props = $('#propsBtn');

  if (props) props.onclick = propsToggle;
  const lay = $('#layoutBtn');

  if (lay) {
    lay.onclick = () => {
      if (!ctxJustShut('layout')) layoutMenu(state.sessions.get(session.id) || session, lay);
    };
  }

  const plus = $('#plusBtn');

  if (plus) {
    plus.onclick = () => {
      if (!ctxJustShut('plus')) newTabMenu(state.sessions.get(session.id) || session, plus);
    };
  }

  const done = /** @type {HTMLButtonElement} */ ($('#doneBtn'));

  if (done) {
    done.onclick = event => {
      const cur = state.sessions.get(session.id) || session;

      if (event.altKey) return removeChat(cur.id, done);
      if (cur.done) tickDone(cur.id, false, done);
      else if (doneWhy(cur)) return note(done, doneWhy(cur));
      else tickDone(cur.id, true, done); // the card's own path: the page's copy first, and the next chat opens

      const now = state.sessions.get(session.id);

      if (now && state.current === now.id) renderHead(now); // still open (brought back, or a watch armed): its slot says so
    };
  }
}
