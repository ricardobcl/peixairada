// ---- the rail (2026-12-12): a slim column of places at the window's left ------------------------------------------
// The rail holds no state of its own: Home, the fish on top — and the link to the server (railLink) —, Chats, the
// board's places (core.js' PLACES, 2026-12-19: PRs, Skills, Loops),
// each a key the board already answers (runHotkey) or its own open, and Find; a saved view of the list (list/bar.js)
// as a button of its initials; the plugins' places, a group of their own in the rail's middle (#rplugs, 2026-12-20);
// Space's switch over the list's; the launcher and the settings. drawSides draws it, the list's bar (list/bar.js) and the open chat's properties
// (chat/props.js) as the board stands, after every draw of the board and when a place comes or goes; the core calls
// it when the column is left. The last part of the page before the stream and the boot, so the board's first draw
// finds all three parts read.

// The rail's glyphs: strokes on a 16 px grid, as the tab strip's are.
const railIcon = paths =>
  `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

// [what it is, its glyph, the key it presses (code, map), what it lights for]; Home is the fish, apart. The board's
// places (PLACES: PRs, Skills, Loops) come between Chats and Find, in the order they registered (railPlaces).
const RAIL = [
  [
    'Chats — every chat of every project, by state, and from Home the chat you left; Space’s nodes when it has the list’s place',
    '<path d="M2.500 4h11M2.500 8h11M2.500 12h7"/>',
    '',
    '',
    'chats',
  ],
  [
    'Find — a chat in any project · ⌥⌘K',
    '<circle cx="7" cy="7" r="4.300"/><path d="m10.300 10.300 3.200 3.200"/>',
    'KeyK',
    'altcmd',
    '',
  ],
];

// The launcher is the foot's question mark; the settings a cog.
const RAIL_FOOT = [
  [
    'Anything — chats, projects, skills, PRs, actions, every key · ⌥⌘L',
    '<circle cx="8" cy="8" r="6"/><path d="M6.200 6.300a1.900 1.900 0 0 1 3.650.750c0 1.250-1.850 1.500-1.850 2.650"/><circle cx="8" cy="11.450" r=".550" fill="currentColor" stroke="none"/>',
    'KeyL',
    'altcmd',
  ],
  [
    'Settings · ⌘,',
    '<path d="M6.94 3.22L7.15 1.56A6.5 6.5 0 0 1 8.85 1.56L9.06 3.22A4.9 4.9 0 0 1 10.63 3.87L11.96 2.84A6.5 6.5 0 0 1 13.16 4.04L12.13 5.37A4.9 4.9 0 0 1 12.78 6.94L14.44 7.15A6.5 6.5 0 0 1 14.44 8.85L12.78 9.06A4.9 4.9 0 0 1 12.13 10.63L13.16 11.96A6.5 6.5 0 0 1 11.96 13.16L10.63 12.13A4.9 4.9 0 0 1 9.06 12.78L8.85 14.44A6.5 6.5 0 0 1 7.15 14.44L6.94 12.78A4.9 4.9 0 0 1 5.37 12.13L4.04 13.16A6.5 6.5 0 0 1 2.84 11.96L3.87 10.63A4.9 4.9 0 0 1 3.22 9.06L1.56 8.85A6.5 6.5 0 0 1 1.56 7.15L3.22 6.94A4.9 4.9 0 0 1 3.87 5.37L2.84 4.04A6.5 6.5 0 0 1 4.04 2.84L5.37 3.87A4.9 4.9 0 0 1 6.94 3.22Z"/><circle cx="8" cy="8" r="2"/>',
    'Comma',
    'cmd',
  ],
];

// Space's switch (2026-12-14; Settings › Space's and ⌥⌘X alone for two days): over the list's, whose place Space takes,
// so one of the two is pressed, or neither with the list hidden. Experimental, and it says so: in its name and by the
// flask in its corner; not there at all till Settings › Experimental has it on.
const RAIL_SPACE = `<button type="button" data-rail="space" aria-pressed="false" title="Space — experimental: every chat as a node of its agents, in the list’s place · ⌥⌘X" aria-label="Space, experimental">${railIcon('<circle cx="8" cy="8" r="2.400"/><ellipse cx="8" cy="8" rx="6.500" ry="3" transform="rotate(-28 8 8)"/>')}<svg class="rexp" viewBox="0 0 8 8" aria-hidden="true"><path d="M3 .500h2M3.400 .500v2.300L1.200 7a.350.350 0 0 0 .300.500h5a.350.350 0 0 0 .300-.500L4.600 2.800V.500"/></svg></button>`;

// The list's switch (⌥⌘B), the column it shows and hides at the rail's side; the open chat's properties have theirs at
// the chat header's right end, over their column (propsCtl, 2026-12-14).
const RAIL_SIDES = `<button type="button" data-rail="list" aria-pressed="true" title="The chat list — show or hide it · ⌥⌘B" aria-label="The chat list">${railIcon('<rect x="2.500" y="2.500" width="11" height="11" rx="2"/><path d="M6 2.500v11"/>')}</button>`;

/** A saved view's button says its name's first letters. */
const viewInitials = name =>
  name
    .replace(/[@·]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0].toUpperCase())
    .join('');

const railButton = ([title, paths, code, mods, place]) =>
  `<button type="button" data-code="${code}" data-mods="${mods}"${place ? ` data-place="${place}"` : ''} title="${esc(title)}" aria-label="${esc(title)}">${railIcon(paths)}${place === 'chats' ? '<i class="rdot" hidden></i>' : ''}</button>`;

/** A plugin's place, `x:<plugin>:<id>` (plugins.js): on the rail apart from the board's own. */
const railPlugin = spec => spec.id.startsWith('x:');

/** A place pressed, on its button or on its row in the launcher: opened, or shut again. */
function placePress(spec, from) {
  if (spec.on()) return spec.shut();
  usedPlace(spec, from);
  spec.open();
}

/** The board's places' buttons, or the plugins' (`plugins`), each with the mark it may carry (a dot, or a count). */
const railPlaces = (plugins = false) =>
  PLACES.filter(spec => spec.rail && railPlugin(spec) === plugins)
    .map(
      spec =>
        `<button type="button" data-code="${spec.rail.code || ''}" data-mods="${spec.rail.mods || ''}" data-place="${esc(spec.id)}" title="${esc(spec.rail.tip)}" aria-label="${esc(spec.rail.tip)}">${railIcon(spec.rail.icon)}${spec.mark ? '<i class="rdot" hidden></i>' : ''}</button>`,
    )
    .join('');

/** The rail's buttons, as the places stand: at load, and again when a plugin's place comes or goes. The plugins' are a
 *  group of their own, between hairlines in the middle of the room the rail has left, so the board's places stay where
 *  they are however many come; short of room, the group scrolls and the foot stays in sight (2026-12-20). */
function railBuild() {
  const [chats, find] = RAIL.map(railButton);

  document.getElementById('rail').innerHTML =
    `<button type="button" class="rlogo" data-code="Digit0" data-mods="altcmd" data-place="home" aria-label="Home">${railIcon('<path d="M1.500 8c2-3 4.400-4.500 6.900-4.500 2 0 3.600.9 4.600 2.400L14.500 4v8L13 10.100c-1 1.500-2.600 2.400-4.600 2.400-2.500 0-4.900-1.500-6.900-4.500Z"/><circle cx="5.600" cy="7.300" r=".5" fill="currentColor"/>')}</button>${chats}${railPlaces()}${find}<span id="gviews"></span><span class="rgrow"></span><span id="rplugs" role="group" aria-label="The plugins’ places" hidden><i class="rsep"></i><span class="rplist">${railPlaces(true)}</span><i class="rsep"></i></span><span class="rgrow"></span>${trialOn('space') ? RAIL_SPACE : ''}${RAIL_SIDES}<i class="rsep"></i>${RAIL_FOOT.map(railButton).join('')}`;
}

{
  const rail = document.getElementById('rail');

  railBuild();

  rail.addEventListener('click', event => {
    const el = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('button'));

    if (!el) return;
    const spec = PLACES.find(entry => entry.rail && entry.id === el.dataset.place);

    if (spec && railPlugin(spec) && railUnder(spec).length) return railMenu(el, spec); // the place open stays till a row is pressed

    // another place, Chats or a saved view leaves the open one (Space's is its own switch, below)
    if (el.dataset.view || (el.dataset.place && !spec?.on())) placeShut('space');

    if (el.dataset.rail === 'space') runHotkey('KeyX', 'altcmd');
    else if (el.dataset.rail === 'list') toggleList();
    else if (el.dataset.view) viewGo(prefs.gViews[+el.dataset.view]);
    else if (el.dataset.place === 'chats') {
      home.chats = true; // lit even with home still in the column: the list was beside it already
      viewGo({});
      homeBack();
    } // every chat: no project, filter or person, the list in sight — and, at home, the chat you left for it
    else if (spec && !spec.rail.code) placePress(spec, 'rail');
    else runHotkey(el.dataset.code, el.dataset.mods);

    drawSides();
  });

  // a saved view's own menu; the page's (ctxRows) knows nothing of the rail
  rail.addEventListener('contextmenu', event => {
    const el = /** @type {Element} */ (event.target).closest('button[data-view]');

    if (!el) return;
    event.preventDefault();
    event.stopPropagation();

    ctxShow(
      [
        {
          t: 'Remove this view',
          sub: 'the chats stay as they are',
          fn: () => {
            prefs.gViews = prefs.gViews.filter((_, index) => index !== +el.dataset.view);
            savePrefs();
            drawSides();
          },
        },
      ],
      event.clientX,
      event.clientY,
      'rail',
    );
  });
}

// The fish on top is Home (2026-12-16; About until then, Settings' last pane since): what wants you, said in its name
// and with no dot, since something nearly always does — and the link to the server the status bar's fish said
// (2026-12-12). Amber and belly-up while it
// tries again, red when the server turned it away (its CSS), and said in its name. The stream calls it as it opens or
// drops (sse.js), the rail's draw with what wants you.
function railLink(wants = [...state.sessions.values()].filter(wantsWhy).length) {
  const fish = /** @type {HTMLElement} */ (document.querySelector('#rail .rlogo'));
  const link = bar.conn ? 'on' : bar.lost ? 'lost' : 'off';

  const said = {
    on: wants ? `${wants} want${wants === 1 ? 's' : ''} you` : 'nothing wants you',
    off: 'its server is not answering, reconnecting',
    lost: 'its server turned the stream away',
  }[link];

  if (fish.dataset.link !== link) fish.dataset.link = link;
  fish.title = `Home — ${said} · ⌥⌘0`;
}

/** A button's mark, or none: a dot, a count, red while it asks (`asks`), in the unread colour for new replies (`fresh`);
 *  what it counts is said in the button's name. */
function railMark(el, mark, tip, under = 0) {
  const dot = /** @type {HTMLElement} */ (el.querySelector('.rdot'));
  const said = mark?.n ? String(mark.n > 99 ? '99+' : mark.n) : '';

  dot.hidden = !mark;
  if (dot.textContent !== said) dot.textContent = said;
  dot.classList.toggle('n', !!said);
  dot.classList.toggle('asks', !!mark?.asks);
  dot.classList.toggle('fresh', !!mark?.fresh);
  const name = `${mark?.tip || tip}${under ? ` · and ${under} more place${under === 1 ? '' : 's'}` : ''}`;

  el.title = name;
  if (el.getAttribute('aria-label') !== name) el.setAttribute('aria-label', name);
}

/** Chats' count (2026-12-21): the chats with a new reply, in every project, whatever narrows the list — the ones whose
 *  card has the unread edge (`freshReply`), folded lanes' too, but a muted one's, which calls you nowhere. */
function railNew() {
  const count = [...state.sessions.values()].filter(
    session => !session.muted && visible(session) && freshReply(session),
  ).length;

  const [tip] = RAIL[0];

  return count ? { n: count, fresh: true, tip: tip.replace(' — ', ` — ${count} with a new reply · `) } : null;
}

/** The rail's lit place, its views, the places' marks and Space's and the list's switches, as the board stands. */
function drawRail() {
  const saved = prefs.listHidden || prefs.space ? -1 : viewAt();
  const open = PLACES.find(spec => spec.rail && spec.on() && (spec.area === 'main' || !prefs.listHidden));

  const place = open
    ? open.id
    : PLACES.some(spec => spec.rail?.lit?.())
      ? PLACES.find(spec => spec.rail?.lit?.()).id // a filter of the list its button presses (Loops', 2026-12-27)
      : saved >= 0
        ? 'view'
        : state.current || prefs.space || (home.chats && !prefs.listHidden)
          ? 'chats'
          : 'home';

  railLink();
  railMark(document.querySelector('#rail [data-place="chats"]'), railNew(), RAIL[0][0]);

  // a place there only now and then (`shown`), and its mark: PRs' dot while one waits on you, Loops' when a run waits on
  // you or a loop asks, a plugin's count. A plugin's place kept off the rail
  // (Settings › Plugins, prefs.railOff) is on it while it is open, and while it asks you: its red count is a question,
  // and a question is never hidden. One that stands under another's button (rail-menu.js) is there pinned or asking alone;
  // open, the button over it is lit. The plugins' group, hairlines and all, goes while none of theirs is on the rail
  let plugins = 0;
  let lit = place;

  railOrder();

  for (const spec of PLACES) {
    const el = /** @type {HTMLElement} */ (document.querySelector(`#rail [data-place="${CSS.escape(spec.id)}"]`));

    if (!el) continue;
    const mark = spec.mark ? spec.mark() : null;
    const over = railOver(spec);
    const off = !railOn(spec) && !mark?.asks;
    const under = railPlugin(spec) ? railUnder(spec) : [];
    const up = $('#ctxm').open && $('#ctxm')._from === railFrom(spec);

    el.hidden = (off || (!!spec.shown && !spec.shown())) && (!!over || !spec.on());
    if (railPlugin(spec) && !el.hidden) plugins++;
    if (el.hidden && place === spec.id && over) lit = over.id;
    if (spec.mark) railMark(el, mark, spec.rail.tip, under.length);

    const said = under.length ? String(up) : null; // its menu up, or not; null for a button with none

    if (el.getAttribute('aria-expanded') !== said) {
      if (said) el.setAttribute('aria-expanded', said);
      else el.removeAttribute('aria-expanded');
      if (said) el.setAttribute('aria-haspopup', 'menu');
      else el.removeAttribute('aria-haspopup');
    }
  }

  for (const el of document.querySelectorAll('#rail [data-place]')) {
    el.classList.toggle('on', el.dataset.place === lit);
  }

  railMenuFresh();

  document.getElementById('rplugs').hidden = !plugins;

  setHtml(
    document.getElementById('gviews'),
    (prefs.gViews || [])
      .map(
        (view, index) =>
          `<button type="button" class="rview${index === saved ? ' on' : ''}" data-view="${index}" title="${esc(`${view.name} — a saved view; right-click removes it`)}" aria-label="${esc(view.name)}">${esc(viewInitials(view.name))}</button>`,
      )
      .join(''),
  );

  document.querySelector('#rail [data-rail="space"]')?.setAttribute('aria-pressed', String(!!prefs.space));

  document
    .querySelector('#rail [data-rail="list"]')
    .setAttribute('aria-pressed', String(!prefs.listHidden && !prefs.space));
}

/** What sits round the list and the chat: the rail, the list's bar and the open chat's properties. */
function drawSides() {
  drawRail();
  drawListBar();
  drawProps();
}

// a draw of the board, and Space, the list or Skills come or gone with none
hear('board:drawn', drawSides);
hear('place:changed', drawSides);
