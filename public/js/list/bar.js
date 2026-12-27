// ---- the list's bar (2026-12-12): where you are, what narrows the list, how it is drawn ----------------------------
// #gbar atop the list: its name — a saved view's, else Chats — and how many it holds; what narrows it as chips, each
// with its × (the project, the filter, a person on the chats' PRs); + Filter's menu, its + alone beside a chip, which has
// the room first; Save view, which keeps them under a name as a button on the rail (prefs.gViews, this browser's), in
// that menu too since a narrow bar leaves it out; Display, how a chat is drawn, by the setters Settings
// › Chat list calls; and a new chat's +. Drawn by drawListBar, from drawSides (rail.js).

const GLYPH = {
  display:
    '<path d="M2.500 4.500h6M11.500 4.500h2M2.500 11.500h2M7.500 11.500h6"/><circle cx="10" cy="4.500" r="1.500"/><circle cx="6" cy="11.500" r="1.500"/>',
  find: '<circle cx="7" cy="7" r="4.200"/><path d="m10.200 10.200 3.300 3.300"/>',
  plus: '<path d="M8 3.500v9M3.500 8h9"/>',
};

// ---- views: what narrows the list, kept under a name --------------------------------------------------------------
const viewNow = () => ({
  project: prefs.project === ALL ? null : prefs.project,
  filter: listFilter() && !listFilter().scope ? prefs.listFilter : null, // a filter of the project in view, not a place of its own
  person: prefs.person || null,
});

const viewSame = (left, right) =>
  (left.project || null) === (right.project || null) &&
  (left.filter || null) === (right.filter || null) &&
  (left.person || null) === (right.person || null);

const viewProject = key => projectList().find(project => project.key === key) || null;

const viewName = view =>
  [viewProject(view.project)?.name, FILTERS[view.filter]?.name, view.person ? `@${view.person}` : '']
    .filter(Boolean)
    .join(' · ');

const viewAt = () => (prefs.gViews || []).findIndex(view => viewSame(view, viewNow()));

/** Whether what narrows the list is a view to save: none yet, and more than the pinned, which have their own button. */
const toSave = () => {
  const { project, filter, person } = viewNow();

  return !listFilter()?.scope && !!(viewProject(project) || (filter && filter !== 'prio') || person) && viewAt() < 0;
};

function viewGo(view) {
  showList(!!(view.project || view.filter || view.person)); // a view is the list's, out of Space; every chat keeps Space if it is on
  prefs.person = view.person || null;
  if ((view.project || ALL) !== prefs.project) scopeTo(viewProject(view.project) ? view.project : ALL);
  setFilter(view.filter || null);

  const session = openChat();

  if (session) renderHead(session);
}

// ---- the bar ------------------------------------------------------------------------------------------------------
const barChip = (kind, label, mark, tip, said = '') =>
  `<span class="gchip"><button type="button" class="gct" data-bar="${kind}" title="${esc(tip)}">${mark}<span class="gcn">${esc(label)}</span>${said ? `<span class="vh">, ${esc(said)}</span>` : ''}</button><button type="button" class="gcx" data-x="${kind}" title="Let it go" aria-label="${esc(`Let go of ${label}`)}">${ICON.close}</button></span>`;

// How many chats the list holds as it is narrowed — folded lanes too, done and snoozed chats not.
function barCount() {
  const filter = listFilter();

  if (filter?.scope) return (viewProject(ALL)?.sessions || []).filter(filter.test).length; // over every project, done ones too

  return (viewProject(prefs.project)?.sessions || []).filter(
    session =>
      !session.done &&
      !asleep(session) &&
      (!filter || filter.test(session)) &&
      (!prefs.person || hasPerson(session, prefs.person)),
  ).length;
}

/** A filter's chip: its short name and mark when it has them, and what the mark means in words for a reader. */
const filterChip = filter =>
  barChip('filter', filter.chip || filter.name, filter.mark || '', filter.tip, filter.said || '');

/** The magnifier of what the list's column shows. */
const barFind = kind =>
  `<button type="button" class="gbb" data-bar="find" title="${esc(kind.hint)} · ⌘F" aria-label="${esc(kind.hint)}" aria-pressed="${find.on && find.kind === kind}">${railIcon(GLYPH.find)}</button>`;

function barHtml() {
  // a place in the list's column (2026-12-14, PRs': ⌥⌘Y): its name and how many it lists, and the way back to the chats
  const at = placeBar();

  if (at) {
    const { title, count, key } = at.bar();

    return `<b class="gbt">${esc(title)}</b>${count == null ? '' : `<span class="gbn">${count}</span>`}<span class="gchips"><button type="button" class="gbb add" data-bar="chats" title="Back to the chats${key ? ` · ${key}` : ''}">Chats</button></span>${at.find && !at.find.own ? `<span class="grow"></span>${barFind(at.find)}` : ''}`;
  }

  const count = barCount();
  const display = `<button type="button" class="gbb" data-bar="display" title="Display — how a chat is drawn in the list" aria-label="Display" aria-haspopup="menu">${railIcon(GLYPH.display)}</button>`;

  // a new chat is the list's, as a new skill is Skills' (2026-12-13: it was a place on the rail); quiet as Display
  // beside it, since a filled one drew the eye on every glance at the list
  const add = `<button type="button" class="gbb" data-bar="new" title="New chat — the project in view first · ⌥⌘N" aria-label="New chat">${railIcon(GLYPH.plus)}</button>`;

  const view = viewNow();
  const saved = viewAt();
  const project = viewProject(view.project);
  const color = project && projColor(project);

  // a filter over every project (`scope`) is all that narrows the list: neither the project nor a person does then
  const wide = listFilter()?.scope ? listFilter() : null;

  const chips = wide
    ? filterChip(wide)
    : (project
        ? barChip(
            'project',
            project.name,
            `<i class="gppj" style="${color ? `--repo:${esc(color)}` : ''}"></i>`,
            'Another project · ⌥⌘P',
          )
        : '') +
      (view.filter && view.filter !== 'prio' ? filterChip(FILTERS[view.filter]) : '') +
      (view.person ? barChip('person', `@${view.person}`, '', 'Chats whose PRs this person had a hand in') : '');

  // the pinned, one click away (2026-12-16): the pin and how many, pressed while the list is them alone — the filter's chip
  const pinsOn = prioFocus();
  const pinned = secList().length;

  const pins =
    pinned || pinsOn
      ? `<button type="button" class="gbb gpin${pinsOn ? ' on' : ''}" data-bar="pins" aria-pressed="${pinsOn}" title="${pinsOn ? 'Every chat again' : 'Only the chats you pinned, in your order'} · ⌥⌘U">${ICON.prio}<span>${pinned}</span></button>`
      : '';

  return `<b class="gbt">${saved >= 0 && !wide ? esc(prefs.gViews[saved].name) : 'Chats'}</b><span class="gbn">${count}</span><span class="gchips">${pins}${chips}<button type="button" class="gbb add" data-bar="add" title="Narrow the list" aria-label="Filter" aria-haspopup="menu">${railIcon(GLYPH.plus)}${chips ? '' : 'Filter'}</button>${toSave() ? '<span class="gsave"><button type="button" class="gbb" data-bar="save" title="Keep these filters as a view on the rail">Save view</button></span>' : ''}</span><span class="grow"></span>${barFind(LIST_FIND)}${display}${add}`;
}

const drawListBar = () => setHtml(document.getElementById('gbar'), barHtml());

function saveView() {
  prefs.gViews = [...(prefs.gViews || []), { ...viewNow(), name: viewName(viewNow()) }];
  savePrefs();
  drawSides();
}

function filterMenu(anchor) {
  const flt = listFilter();
  const every = allLanes();

  // whom the list can be narrowed to: on a card it shows (renderSessionList lets go of anyone else)
  const here = (viewProject(prefs.project)?.sessions || []).filter(
    session => !session.done && (!flt || flt.test(session)) && (every || !laneShut(rankOf(session))),
  );

  const people = peopleOf(here).slice(0, 8);

  const flip = key => () => setFilter(prefs.listFilter === key ? null : key);

  const person = login => () => {
    prefs.person = prefs.person === login ? null : login;
    savePrefs();
    renderBoard();
  };

  const box = anchor.getBoundingClientRect();

  ctxShow(
    [
      { t: 'Project…', n: '⌥⌘P', fn: () => runHotkey('KeyP', 'altcmd') },
      { hr: true },
      ...filterList()
        .filter(([, filter]) => !filter.scope)
        .map(([key, filter]) => ({
          t: filter.name,
          sub: filter.tip,
          ...(filter.keys ? { n: filter.keys } : {}),
          on: prefs.listFilter === key,
          check: true,
          fn: flip(key),
        })),
      ...(people.length ? [{ hr: true }] : []),
      ...people.map(one => ({
        t: `@${one.login}`,
        n: one.chats.size,
        on: prefs.person === one.login,
        check: true,
        fn: person(one.login),
      })),
      ...(toSave()
        ? [{ hr: true }, { t: 'Save view', sub: 'these filters, as a button on the rail', fn: saveView }]
        : []),
    ],
    box.left,
    box.bottom + 4,
    'gbar-filter',
  );
}

/** Display: how a chat is drawn, by the setters Settings › Chat list calls (card-lab.js), a switch off where it is off
 *  there; the menu drawn again after each. */
function displayMenu(left, top, focus = -1) {
  const pressed = { index: -1 };

  const again = fn => () => {
    fn();
    displayMenu(left, top, pressed.index);
  };

  const parts = (document.getElementById('sessions').dataset.hide || '').split(' ');
  const offs = cardSwitchesOff();

  const flip = (key, name) => ({
    t: name,
    on: !!prefs[key] && !offs[key],
    check: true,
    off: offs[key],
    fn: again(() => setCardSwitch(key, !prefs[key])),
  });

  const rows = [
    ...['Large', 'Medium', 'Compact', 'One line'].map((name, index) => ({
      t: name,
      on: CARD_SIZES.indexOf(prefs.cards) === index,
      fn: again(() => setCards(index)),
    })),
    { hr: true },
    flip('cardsEven', 'Same height'),
    flip('cardsSnipOne', 'Its words on one line'),
    flip('cardsByLane', 'Larger when a chat needs you'),
    { hr: true },
    ...CARD_PARTS.map(part => ({
      t: part === 'tick' ? 'The ✓ for done' : CARD_PART[part][1],
      on: !parts.includes(part),
      check: true,
      fn: again(() => flipCardPart(part)),
    })),
    { hr: true },
    { t: 'More in Settings…', fn: () => settingsAt('list') },
  ];

  // each row says which it is as it is pressed, so the menu drawn again leaves the keys on it
  rows.forEach((row, index) => {
    const fn = row.fn;

    if (fn) {
      row.fn = () => {
        pressed.index = index;
        fn();
      };
    }
  });

  ctxShow(rows, left, top, 'gbar-display');
  if (focus >= 0) document.querySelector(`#ctxm button[data-i="${focus}"]`)?.focus({ preventScroll: true });
}

document.getElementById('gbar').addEventListener('click', event => {
  const el = /** @type {Element} */ (event.target).closest('button');

  if (!el) return;

  const drop = el.dataset.x;
  const act = el.dataset.bar;
  const menu = document.getElementById('ctxm');

  // a press on the button whose menu it just closed leaves it closed
  if (
    (act === 'display' || act === 'add') &&
    menu._from === (act === 'display' ? 'gbar-display' : 'gbar-filter') &&
    performance.now() - (menu._shut || 0) < 400
  ) {
    return;
  }

  if (drop === 'project') selectProject(ALL);
  else if (drop === 'filter') setFilter(null);
  else if (drop === 'person') {
    prefs.person = null;
    savePrefs();
    renderBoard();
  } else if (act === 'pins') setFilter(prioFocus() ? null : 'prio');
  else if (act === 'chats') placeBar()?.shut();
  else if (act === 'find') {
    if (find.on && find.kind === findPlaceKind()) findShut();
    else findOpen(findPlaceKind());
  } else if (act === 'project') runHotkey('KeyP', 'altcmd');
  else if (act === 'new') runHotkey('KeyN', 'altcmd');
  else if (act === 'filter' || act === 'person' || act === 'add') filterMenu(el);
  else if (act === 'save') saveView();
  else if (act === 'display') {
    const box = el.getBoundingClientRect();

    displayMenu(box.left, box.bottom + 4);
  }
});
