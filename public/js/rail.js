// ---- the rail (2026-12-12): a slim column of places at the window's left ------------------------------------------
// Each place is a key the board already answers (runHotkey), so the rail holds no state of its own: Home — marked when
// something wants you —, Chats, Pinned — Focus, ⌥⌘U: there while something is pinned, pressed while on (2026-12-14) —,
// PRs — ⌥⌘Y: there while a chat holds an open PR of yours (2026-12-14) —, Skills, Loops and Find; a saved view of the list
// (list/bar.js) as a button of its initials;
// Space's switch over the two side columns'; the launcher and the settings. The fish on top is About and the link to
// the server (railLink). drawSides draws it, the list's bar (list/bar.js) and the open chat's properties
// (chat/props.js) as the board stands, after every draw of the board and when a place comes or goes; the core calls
// it when the column is left. The last part of the page before the stream and the boot, so the board's first draw
// finds all three parts read.

// The rail's glyphs: strokes on a 16 px grid, as the tab strip's are.
const railIcon = paths =>
  `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

// [what it is, its glyph, the key it presses (code, map), the place it lights for]
const RAIL = [
  [
    'Home — what wants you, and why · ⌥⌘0',
    '<path d="M2.5 7.2 8 2.6l5.500 4.600v6.300h-11z"/><path d="M6.500 13.500v-3.500h3v3.500"/>',
    'Digit0',
    'altcmd',
    'home',
  ],
  [
    'Chats — every chat of every project, by state, and from Home the chat you left; Space’s nodes when it has the list’s place',
    '<path d="M2.500 4h11M2.500 8h11M2.500 12h7"/>',
    '',
    '',
    'chats',
  ],
  [
    'Pinned — only the chats you pinned, the others quiet but for their questions · ⌥⌘U',
    '<path d="M5.250 2.500h5.500M6.500 2.500v3.750L4.250 9.500h7.500L9.500 6.250V2.500M8 9.500v4.250"/>',
    'KeyU',
    'altcmd',
    'pinned',
  ],
  [
    'PRs — every PR of yours on this Mac, by what it needs · ⌥⌘Y',
    '<circle cx="4.500" cy="3.750" r="1.750"/><circle cx="4.500" cy="12.250" r="1.750"/><circle cx="11.500" cy="12.250" r="1.750"/><path d="M4.500 5.500v5M11.500 10.500V7a2 2 0 0 0-2-2H7.500M9 3.200 7.300 5 9 6.800"/>',
    'KeyY',
    'altcmd',
    'prs',
  ],
  [
    'Skills — every skill your chats can reach, by where it lives · ⌥⌘A',
    '<path d="M8 4.200C6.600 3.100 4.600 2.800 2.500 3.100v9.400c2.100-.300 4.100 0 5.500 1.100 1.400-1.100 3.400-1.400 5.500-1.100V3.100c-2.100-.300-4.100 0-5.500 1.100Z"/><path d="M8 4.200v9.400"/>',
    'KeyA',
    'altcmd',
    'skills',
  ],
  [
    'Loops — every loop on this Mac, the board’s and the chats’ own · ⌥⌘Z',
    '<path d="M13 8a5 5 0 1 1-1.500-3.600"/><path d="M13 2.500v2.800h-2.800"/>',
    'KeyZ',
    'altcmd',
    'loops',
  ],
  [
    'Find — a chat in any project, or a skill · ⌥⌘K',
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
// flask in its corner.
const RAIL_SPACE = `<button type="button" data-rail="space" aria-pressed="false" title="Space — experimental: every chat as a node of its agents, in the list’s place · ⌥⌘X" aria-label="Space, experimental">${railIcon('<circle cx="8" cy="8" r="2.400"/><ellipse cx="8" cy="8" rx="6.500" ry="3" transform="rotate(-28 8 8)"/>')}<svg class="rexp" viewBox="0 0 8 8" aria-hidden="true"><path d="M3 .500h2M3.400 .500v2.300L1.200 7a.350.350 0 0 0 .300.500h5a.350.350 0 0 0 .300-.500L4.600 2.800V.500"/></svg></button>`;

// The two side columns' switches, one the other's mirror: the list at the left (⌥⌘B), the open chat's properties at the right.
const RAIL_SIDES = `${RAIL_SPACE}<button type="button" data-rail="list" aria-pressed="true" title="The chat list — show or hide it · ⌥⌘B" aria-label="The chat list">${railIcon('<rect x="2.500" y="2.500" width="11" height="11" rx="2"/><path d="M6 2.500v11"/>')}</button><button type="button" data-rail="props" aria-pressed="false" title="The open chat’s properties — show or hide them" aria-label="The open chat’s properties">${railIcon('<rect x="2.500" y="2.500" width="11" height="11" rx="2"/><path d="M10 2.500v11"/>')}</button>`;

/** A saved view's button says its name's first letters. */
const viewInitials = name =>
  name
    .replace(/[@·]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0].toUpperCase())
    .join('');

{
  const button = ([title, paths, code, mods, place]) =>
    `<button type="button" data-code="${code}" data-mods="${mods}"${place ? ` data-place="${place}"` : ''} title="${title}" aria-label="${title}">${railIcon(paths)}${place === 'home' || place === 'loops' ? '<i class="rdot" hidden></i>' : ''}</button>`;

  const rail = document.getElementById('rail');

  rail.innerHTML = `<button type="button" class="rlogo" aria-label="About peixAIrada">${railIcon('<path d="M1.500 8c2-3 4.400-4.500 6.900-4.500 2 0 3.600.9 4.600 2.400L14.500 4v8L13 10.100c-1 1.500-2.600 2.400-4.600 2.400-2.500 0-4.900-1.500-6.900-4.500Z"/><circle cx="5.600" cy="7.300" r=".5" fill="currentColor"/>')}</button>${RAIL.map(button).join('')}<span id="gviews"></span><span class="rgrow"></span>${RAIL_SIDES}<i class="rsep"></i>${RAIL_FOOT.map(button).join('')}`;

  rail.addEventListener('click', event => {
    const el = /** @type {Element} */ (event.target).closest('button');

    if (!el) return;

    if (skillsOn() && el.dataset.place && el.dataset.place !== 'skills') skillsToggle(); // another place leaves Skills (2026-12-12)
    if (loopsOn() && el.dataset.place && el.dataset.place !== 'loops') lpClose(); // …and Loops (2026-12-14)
    if (prsOn() && (el.dataset.view || (el.dataset.place && el.dataset.place !== 'prs'))) ppClose(); // …and PRs

    if (el.classList.contains('rlogo')) aboutOpen();
    else if (el.dataset.rail === 'space') runHotkey('KeyX', 'altcmd');
    else if (el.dataset.rail === 'list') toggleList();
    else if (el.dataset.rail === 'props') {
      prefs.gProps = !prefs.gProps;
      savePrefs();
    } else if (el.dataset.view) viewGo(prefs.gViews[+el.dataset.view]);
    else if (el.dataset.place === 'chats') {
      home.chats = true; // lit even with home still in the column: the list was beside it already
      viewGo({});
      homeBack();
    } // every chat: no project, filter or person, the list in sight — and, at home, the chat you left for it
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

// The fish on top is the board's own (2026-12-12, later): the About box, and the link to the server the status bar's
// fish said — the status bar has none since. Amber and belly-up while it tries again, red when the server turned it
// away (its CSS), and said in its name. The stream calls it as it opens or drops (sse.js).
function railLink() {
  const fish = /** @type {HTMLElement} */ (document.querySelector('#rail .rlogo'));
  const link = bar.conn ? 'on' : bar.lost ? 'lost' : 'off';

  if (fish.dataset.link === link) return;
  fish.dataset.link = link;

  fish.title = `peixAIrada — about the board; ${
    {
      on: 'connected to its server',
      off: 'its server is not answering, reconnecting',
      lost: 'its server turned the stream away',
    }[link]
  }`;
}

/** The rail's lit place, its views, Home's mark and Space's and the list's switches, as the board stands. */
function drawRail() {
  railLink();

  const saved = prefs.listHidden || prefs.space ? -1 : viewAt();

  const place = skillsOn()
    ? 'skills'
    : loopsOn()
      ? 'loops'
      : prsOn() && !prefs.listHidden
        ? 'prs'
        : saved >= 0
          ? 'view'
          : state.current || prefs.space || (home.chats && !prefs.listHidden)
            ? 'chats'
            : 'home';

  for (const el of document.querySelectorAll('#rail [data-place]')) {
    el.classList.toggle('on', el.dataset.place === place);
  }

  // Pinned is Focus's switch beside the places: there while a chat is pinned (or Focus is on, to leave it), pressed
  // while on, and its name says which
  const focus = prioFocus();
  const pinEl = /** @type {HTMLElement} */ (document.querySelector('#rail [data-place="pinned"]'));

  pinEl.hidden = !focus && !state.priority.some(id => state.sessions.has(id) && visible(state.sessions.get(id)));
  pinEl.setAttribute('aria-pressed', String(focus));

  pinEl.title = focus
    ? 'Pinned — on: only the chats you pinned, the others quiet but for their questions; again for every chat · ⌥⌘U'
    : RAIL.find(entry => entry[4] === 'pinned')[0];

  pinEl.setAttribute('aria-label', pinEl.title);

  // PRs: there while a chat holds an open PR of yours, or while it is where you are
  /** @type {HTMLElement} */ (document.querySelector('#rail [data-place="prs"]')).hidden = !prsOn() && !ppAny();

  const wants = [...state.sessions.values()].map(wantsWhy).filter(Boolean);
  const homeEl = /** @type {HTMLElement} */ (document.querySelector('#rail [data-place="home"]'));
  const dot = /** @type {HTMLElement} */ (homeEl.querySelector('.rdot'));

  dot.hidden = !wants.length;

  dot.classList.toggle(
    'ask',
    wants.some(why => why.k === 'ask'),
  );

  // Loops' dot: a run waits on you (2026-12-14)
  const waiting = lpWaiting();
  const loopsEl = /** @type {HTMLElement} */ (document.querySelector('#rail [data-place="loops"]'));

  /** @type {HTMLElement} */ (loopsEl.querySelector('.rdot')).hidden = !waiting.length;

  loopsEl.title = waiting.length
    ? `Loops — ${waiting.length === 1 ? 'a run waits' : `${waiting.length} runs wait`} on you · ⌥⌘Z`
    : RAIL.find(entry => entry[4] === 'loops')[0];

  homeEl.title = `Home — ${wants.length ? `${wants.length} want${wants.length === 1 ? 's' : ''} you` : 'nothing wants you'} · ⌥⌘0`;

  setHtml(
    document.getElementById('gviews'),
    (prefs.gViews || [])
      .map(
        (view, index) =>
          `<button type="button" class="rview${index === saved ? ' on' : ''}" data-view="${index}" title="${esc(`${view.name} — a saved view; right-click removes it`)}" aria-label="${esc(view.name)}">${esc(viewInitials(view.name))}</button>`,
      )
      .join(''),
  );

  document.querySelector('#rail [data-rail="space"]').setAttribute('aria-pressed', String(!!prefs.space));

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
