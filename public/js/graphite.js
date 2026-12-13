// ---- Graphite: what the look needs beyond its stylesheet (2026-12-12) ----------------------------------------------
// Three things, all of them only while the theme is worn (graphiteWorn; public/css/graphite.css hides both columns
// under any other): the motion a stylesheet cannot start — the board arriving, a chat coming up as it opens —; the
// rail (#rail), a slim column of places at the window's left, each a key the board already answers (runHotkey), so
// it holds no state of its own; and the properties (#props), the open chat's facts in a column at its right — state,
// project, folder, branch, model, its PRs with their checks and whose move, tickets, agents, what runs behind the turn
// — drawn from the summary by graphiteSync, which renderBoard and leaveChat call. A row that opens something says so
// in data-open (openExternal); a value that can change is a button with its own menu (data-val), the context menu's rows.
// Since the same day, later: Home's mark on the rail when something wants you (the inbox, a rail place and a filter
// of the list for some hours, is home itself since: home.js); the list's bar (#gbar: what narrows the list as chips, a saved view a rail button, the
// Display menu — the settings' own controls, pressed); a chat's branches as rows under it (graphiteSubs); a chat's own
// checklist in its properties; and a tick's place saying Done · Undo for a moment (graphiteTicked, graphiteUndone).
// The last part of the page before the stream and the boot, and the core names nothing here (2026-12-12, later): it hears
// the board's hooks (core.js), and fills the cards' slots (card.js) as the page loads,
// so the board runs the same with this file gone — test/graphite-apart.test.mjs.
function graphiteWorn() {
  return (skinOn() || '').startsWith('graphite');
}

const graphiteMoves = () => graphiteWorn() && !matchMedia('(prefers-reduced-motion: reduce)').matches;

if (graphiteMoves()) {
  document.documentElement.dataset.gin = '';
  setTimeout(() => delete document.documentElement.dataset.gin, 900); // the last row's delay and its rise, no longer: a card that moves after is the list's to slide
}

hear('chat:opened', id => {
  if (!id || !graphiteMoves() || 'gin' in document.documentElement.dataset) return;

  document.getElementById('log').animate(
    [
      { opacity: 0, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', id: 'graphite-open' },
  );
});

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
    'Chats — every chat of every project, by state; Space’s nodes when it has the list’s place',
    '<path d="M2.500 4h11M2.500 8h11M2.500 12h7"/>',
    '',
    '',
    'chats',
  ],
  [
    'Skills — every skill your chats can reach, by where it lives · ⌥⌘A',
    '<path d="M8 4.200C6.600 3.100 4.600 2.800 2.500 3.100v9.400c2.100-.300 4.100 0 5.500 1.100 1.400-1.100 3.400-1.400 5.500-1.100V3.100c-2.100-.300-4.100 0-5.500 1.100Z"/><path d="M8 4.200v9.400"/>',
    'KeyA',
    'altcmd',
    'skills',
  ],
  [
    'Find — a chat in any project, or a skill · ⌥⌘K',
    '<circle cx="7" cy="7" r="4.300"/><path d="m10.300 10.300 3.200 3.200"/>',
    'KeyK',
    'altcmd',
    '',
  ],
];

// Space is no place on the rail (2026-12-12, night, later): a switch in Settings › Space, and ⌥⌘X. The launcher is the
// foot's question mark; the settings a cog, the sun that was there read as the theme.
const RAIL_FOOT = [
  [
    'Anything — chats, projects, skills, PRs, actions, every key · ⌥⌘L',
    '<circle cx="8" cy="8" r="6"/><path d="M6.200 6.300a1.900 1.900 0 0 1 3.650.750c0 1.250-1.850 1.500-1.850 2.650"/><circle cx="8" cy="11.450" r=".550" fill="currentColor" stroke="none"/>',
    'KeyL',
    'altcmd',
  ],
  [
    'Theme · ⌥⌘Y',
    '<circle cx="8" cy="8" r="5.500"/><path d="M8 2.500v11" /><path d="M8 2.500a5.500 5.500 0 0 1 0 11Z" fill="currentColor" stroke="none"/>',
    'KeyY',
    'altcmd',
  ],
  [
    'Settings · ⌘,',
    '<path d="M6.94 3.22L7.15 1.56A6.5 6.5 0 0 1 8.85 1.56L9.06 3.22A4.9 4.9 0 0 1 10.63 3.87L11.96 2.84A6.5 6.5 0 0 1 13.16 4.04L12.13 5.37A4.9 4.9 0 0 1 12.78 6.94L14.44 7.15A6.5 6.5 0 0 1 14.44 8.85L12.78 9.06A4.9 4.9 0 0 1 12.13 10.63L13.16 11.96A6.5 6.5 0 0 1 11.96 13.16L10.63 12.13A4.9 4.9 0 0 1 9.06 12.78L8.85 14.44A6.5 6.5 0 0 1 7.15 14.44L6.94 12.78A4.9 4.9 0 0 1 5.37 12.13L4.04 13.16A6.5 6.5 0 0 1 2.84 11.96L3.87 10.63A4.9 4.9 0 0 1 3.22 9.06L1.56 8.85A6.5 6.5 0 0 1 1.56 7.15L3.22 6.94A4.9 4.9 0 0 1 3.87 5.37L2.84 4.04A6.5 6.5 0 0 1 4.04 2.84L5.37 3.87A4.9 4.9 0 0 1 6.94 3.22Z"/><circle cx="8" cy="8" r="2"/>',
    'Comma',
    'cmd',
  ],
];

// The two side columns' switches, one the other's mirror: the list at the left (⌥⌘B), the open chat's properties at the right.
const RAIL_SIDES = `<button type="button" data-rail="list" aria-pressed="true" title="The chat list — show or hide it · ⌥⌘B" aria-label="The chat list">${railIcon('<rect x="2.500" y="2.500" width="11" height="11" rx="2"/><path d="M6 2.500v11"/>')}</button><button type="button" data-rail="props" aria-pressed="false" title="The open chat’s properties — show or hide them" aria-label="The open chat’s properties">${railIcon('<rect x="2.500" y="2.500" width="11" height="11" rx="2"/><path d="M10 2.500v11"/>')}</button>`;

const GLYPH = {
  display:
    '<path d="M2.500 4.500h6M11.500 4.500h2M2.500 11.500h2M7.500 11.500h6"/><circle cx="10" cy="4.500" r="1.500"/><circle cx="6" cy="11.500" r="1.500"/>',
  plus: '<path d="M8 3.500v9M3.500 8h9"/>',
};

// a working chat's own checklist, as how full its glyph is — only here, so another theme's card is not made again by it
const planOn = session => graphiteWorn() && session.status === 'working' && !!session.todo;

cardSlot('class', session => (planOn(session) ? ' plan' : ''));

cardSlot('style', session =>
  planOn(session) ? `;--gp:${Math.round((session.todo.done / session.todo.total) * 100)}%` : '',
);

// ---- a chat's branches, as rows under it --------------------------------------------------------------------------
/** The chats branched from this one, or that it went on as (the server's links, out), each a row on the agents' tree
 *  line that opens it; nothing under another theme. */
function graphiteSubs(session) {
  if (!graphiteWorn()) return '';

  const subs = (session.links || [])
    .filter(link => link.dir === 'out' && (link.k === 'branch' || link.k === 'continued'))
    .map(link => [link, state.sessions.get(link.id)])
    .filter(([, chat]) => chat && visible(chat));

  if (!subs.length) return '';

  return `<div class="gsub">${subs
    .map(
      ([link, chat]) =>
        `<button type="button" class="gsr" data-chat="${esc(chat.id)}" title="${esc(`${link.k === 'branch' ? 'Its branch' : 'Went on as'} — open it`)}"><i class="gpst" data-rank="${esc(rankOf(chat))}"></i><span>${esc(chat.title || '')}</span><small>${link.k === 'branch' ? 'branch' : 'went on'}</small></button>`,
    )
    .join('')}</div>`;
}

cardSlot('under', graphiteSubs);

// ---- a tick's place says Done · Undo ------------------------------------------------------------------------------
// The tick is the server's at once, but what it ends — the chat's claude, its drawer — waits out the line (tick:hold),
// so Undo gives back the chat as it was, still running.
const UNDO_MS = 4000;
const gUndo = new Map(); // chat → the cards it stood between, whether it was the open one and what was opened for it, its timer

/** @param {string} id @param {{ open: boolean, next: string | null }} how — `next` filled in once the move is made */
function graphiteTicked(id, how) {
  if (!graphiteWorn() || prefs.space) return 0;

  const card = document.querySelector(`#slist > .card[data-id="${CSS.escape(id)}"]`);

  if (!card || card.classList.contains('inprio')) return 0; // pinned, it stays where it is, dimmed

  const near = step => {
    for (let el = card[step]; el; el = el[step]) if (el.matches('.card[data-id]')) return el.dataset.id;
    return null;
  };

  clearTimeout(gUndo.get(id)?.timer);

  gUndo.set(id, {
    before: near('nextElementSibling'),
    after: near('previousElementSibling'),
    how,
    timer: setTimeout(() => {
      gUndo.delete(id);
      renderBoardSoon();
    }, UNDO_MS),
  });

  return UNDO_MS;
}

hear('tick:hold', (ms, id, how) => Math.max(ms, graphiteTicked(id, how)));

/** The list's items, with a line where each chat just ticked stood — once the server has it done, so never both; where
 *  neither neighbour is left (the only card, a query's one match), at the top. */
function graphiteUndone(items) {
  if (!graphiteWorn()) return;

  for (const [id, undo] of gUndo) {
    const session = state.sessions.get(id);

    if (!session?.done) continue;

    const next = items.findIndex(item => item.id === undo.before);
    const prev = items.findIndex(item => item.id === undo.after);
    let index = next >= 0 ? next : prev >= 0 ? prev + 1 : 0;

    if (next >= 0 && items[index - 1]?.key?.startsWith('day:')) index--; // over the next card's day, not under it

    items.splice(index, 0, {
      key: `undo:${id}`,
      html: `<div class="gsep gundo" data-undo="${esc(id)}" role="status"><i aria-hidden="true"></i><span><b>Done</b>${esc(session.title || '')}</span><button type="button">Undo</button></div>`,
    });
  }
}

hear('list:items', graphiteUndone);

document.getElementById('slist').addEventListener(
  'click',
  event => {
    const undo = /** @type {Element} */ (event.target).closest('.gundo button')?.closest('.gundo');
    const sub = /** @type {Element} */ (event.target).closest('.gsr[data-chat]');

    if (!undo && !sub) return;
    event.stopImmediatePropagation();
    event.preventDefault();

    if (sub) return openSession(sub.dataset.chat, { locate: true });

    const id = undo.dataset.undo;
    const was = gUndo.get(id);

    clearTimeout(was?.timer);
    gUndo.delete(id);
    tickDone(id, false, undo);
    if (was?.how.open && state.current === was.how.next) openSession(id); // back to it, unless you have gone elsewhere since
    renderBoard();
  },
  true,
);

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

function viewGo(view) {
  showList(!!(view.project || view.filter || view.person)); // a view is the list's, out of Space; every chat keeps Space if it is on
  prefs.person = view.person || null;
  if ((view.project || ALL) !== prefs.project) scopeTo(viewProject(view.project) ? view.project : ALL);
  setFilter(view.filter || null);

  const session = openChat();

  if (session) renderHead(session);
}

const viewInitials = name =>
  name
    .replace(/[@·]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0].toUpperCase())
    .join('');

// ---- the rail -----------------------------------------------------------------------------------------------------
{
  const button = ([title, paths, code, mods, place]) =>
    `<button type="button" data-code="${code}" data-mods="${mods}"${place ? ` data-place="${place}"` : ''} title="${title}" aria-label="${title}">${railIcon(paths)}${place === 'home' ? '<i class="rdot" hidden></i>' : ''}</button>`;

  const rail = document.getElementById('rail');

  rail.innerHTML = `<button type="button" class="rlogo" aria-label="About peixAIrada">${railIcon('<path d="M1.500 8c2-3 4.400-4.500 6.900-4.500 2 0 3.600.9 4.600 2.400L14.500 4v8L13 10.100c-1 1.500-2.600 2.400-4.600 2.400-2.500 0-4.900-1.500-6.900-4.500Z"/><circle cx="5.600" cy="7.300" r=".5" fill="currentColor"/>')}</button>${RAIL.map(button).join('')}<span id="gviews"></span><span class="rgrow"></span>${RAIL_SIDES}<i class="rsep"></i>${RAIL_FOOT.map(button).join('')}`;

  rail.addEventListener('click', event => {
    const el = /** @type {Element} */ (event.target).closest('button');

    if (!el) return;

    if (skillsOn() && el.dataset.place && el.dataset.place !== 'skills') skillsToggle(); // another place leaves Skills (2026-12-12)

    if (el.classList.contains('rlogo')) aboutOpen();
    else if (el.dataset.rail === 'list') toggleList();
    else if (el.dataset.rail === 'props') {
      prefs.gProps = !prefs.gProps;
      savePrefs();
    } else if (el.dataset.view) viewGo(prefs.gViews[+el.dataset.view]);
    else if (el.dataset.place === 'chats') {
      viewGo({});
    } // every chat: no project, filter or person, the list in sight
    else runHotkey(el.dataset.code, el.dataset.mods);

    graphiteSync();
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
            graphiteSync();
          },
        },
      ],
      event.clientX,
      event.clientY,
      'rail',
    );
  });
}

// ---- the list's bar: where you are, what narrows it, how it is drawn ----------------------------------------------
const gChip = (kind, label, mark, tip) =>
  `<span class="gchip"><button type="button" class="gct" data-bar="${kind}" title="${esc(tip)}">${mark}${esc(label)}</button><button type="button" class="gcx" data-x="${kind}" title="Let it go" aria-label="${esc(`Let go of ${label}`)}">${ICON.close}</button></span>`;

// How many chats the list holds as it is narrowed — folded lanes too, done chats not.
function barCount() {
  const filter = listFilter();

  return (viewProject(prefs.project)?.sessions || []).filter(
    session =>
      !session.done && (!filter || filter.test(session)) && (!prefs.person || hasPerson(session, prefs.person)),
  ).length;
}

function barHtml() {
  const count = barCount();
  const display = `<button type="button" class="gbb" data-bar="display" title="Display — how a chat is drawn in the list" aria-label="Display" aria-haspopup="menu">${railIcon(GLYPH.display)}</button>`;

  // a new chat is the list's, as a new skill is Skills' (2026-12-13: it was a place on the rail); quiet as Display
  // beside it, since a filled one drew the eye on every glance at the list
  const add = `<button type="button" class="gbb" data-bar="new" title="New chat — the project in view first · ⌥⌘N" aria-label="New chat">${railIcon(GLYPH.plus)}</button>`;

  const view = viewNow();
  const saved = viewAt();
  const project = viewProject(view.project);
  const color = project && projColor(project);

  const chips =
    (project
      ? gChip(
          'project',
          project.name,
          `<i class="gppj" style="${color ? `--repo:${esc(color)}` : ''}"></i>`,
          'Another project · ⌥⌘P',
        )
      : '') +
    (view.filter ? gChip('filter', FILTERS[view.filter].name, '', FILTERS[view.filter].tip) : '') +
    (view.person ? gChip('person', `@${view.person}`, '', 'Chats whose PRs this person had a hand in') : '');

  return `<b class="gbt">${saved >= 0 ? esc(prefs.gViews[saved].name) : 'Chats'}</b><span class="gbn">${count}</span><span class="gchips">${chips}<button type="button" class="gbb add" data-bar="add" title="Narrow the list" aria-haspopup="menu">${railIcon(GLYPH.plus)}Filter</button>${chips && saved < 0 ? '<button type="button" class="gbb" data-bar="save" title="Keep these filters as a view on the rail">Save view</button>' : ''}</span><span class="grow"></span>${display}${add}`;
}

function filterMenu(anchor) {
  const here = viewProject(prefs.project)?.sessions || [];
  const people = peopleOf(here.filter(session => !session.done)).slice(0, 8);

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
    ],
    box.left,
    box.bottom + 4,
    'gbar-filter',
  );
}

/** Display: the settings' own controls, pressed (Settings › Chat list has them too), the menu drawn again after each. */
function displayMenu(left, top, focus = -1) {
  const pressed = { index: -1 };

  const again = fn => () => {
    fn();
    displayMenu(left, top, pressed.index);
  };

  const press = sel => again(() => document.querySelector(sel).click());
  const parts = (document.getElementById('sessions').dataset.hide || '').split(' ');
  const compact = prefs.cards === 'compact';

  const rows = [
    ...['Large', 'Medium', 'Compact', 'One line'].map((name, index) => ({
      t: name,
      on: CARD_SIZES.indexOf(prefs.cards) === index,
      fn: press(`#cardsSize [data-v="${index}"]`),
    })),
    { hr: true },
    { t: 'Same height', on: !!prefs.cardsEven && compact, check: true, off: !compact, fn: press('#cardsEven') },
    { t: 'Its words on one line', on: !!prefs.cardsSnipOne, check: true, fn: press('#cardsSnipOne') },
    {
      t: 'Larger when a chat needs you',
      on: !!prefs.cardsByLane,
      check: true,
      off: prefs.cards === 'line',
      fn: press('#cardsByLane'),
    },
    { hr: true },
    ...CARD_PARTS.map(part => ({
      t: part === 'tick' ? 'The ✓ for done' : CARD_PART[part][1],
      on: !parts.includes(part),
      check: true,
      fn: again(() => cardLabFlip({ dataset: { part } })),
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

  // a press on the button whose menu it just closed leaves it closed, as the funnel's does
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
  } else if (act === 'project') runHotkey('KeyP', 'altcmd');
  else if (act === 'new') runHotkey('KeyN', 'altcmd');
  else if (act === 'filter' || act === 'person' || act === 'add') filterMenu(el);
  else if (act === 'save') {
    prefs.gViews = [...(prefs.gViews || []), { ...viewNow(), name: viewName(viewNow()) }];
    savePrefs();
    graphiteSync();
  } else if (act === 'display') {
    const box = el.getBoundingClientRect();

    displayMenu(box.left, box.bottom + 4);
  }
});

// ---- the properties -----------------------------------------------------------------------------------------------
// What a PR's checks and its turn say in a line under it.
const gpPrSub = pr =>
  [
    pr.state || '',
    pr.checks && (pr.state === 'open' || pr.state === 'draft')
      ? { pass: 'checks passed', fail: 'checks failing', pending: 'checks running' }[pr.checks]
      : '',
    pr.turn?.you ? `your move · ${pr.turn.why || ''}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** A PR's round in a line: the one open, else the one before and how it ended. */
const gpRound = (pr, session) => {
  const round = roundOf(pr);
  const said = round?.cur || round?.prev;

  return said ? `<small class="rnd">${esc(prevWords(said, session))}</small>` : '';
};

const gpRow = (label, value, title = '') =>
  value ? `<dt>${label}</dt><dd${title ? ` title="${esc(title)}"` : ''}>${value}</dd>` : '';

// a value with a menu of its own
const gpVal = (key, label, said, html, tip) =>
  `<button type="button" class="gpv" data-val="${key}" title="${esc(tip)}" aria-label="${esc(`${label}: ${said}`)}" aria-haspopup="menu">${html}</button>`;

/** @param {string} label @param {number | string} [count] @param {string} [more] */
const gpHead = (label, count = 0, more = '') => `<h3>${label}${count ? `<i>${count}</i>` : ''}${more}</h3>`;

function propsHtml(session) {
  const rank = rankOf(session);
  const color = repoColor(session.cwd);
  const branch = session.worktree?.branch || session.gitBranch || '';
  const prs = session.prs || [];
  const tickets = session.tickets || [];
  const agents = (session.agentRows || []).filter(row => !row.old);
  const tasks = session.tasks || [];
  const plan = session.todo;
  const folder = (session.cwd || '').split('/').filter(Boolean).slice(-2).join('/');

  const runs = session.alive ? (session.terminal ? 'in a drawer here' : 'outside the board') : 'not running';

  return `<header><b>Properties</b><button type="button" data-act="hide" title="Hide the properties" aria-label="Hide the properties">${ICON.close}</button></header>
    <dl>
      ${gpRow('Status', gpVal('status', 'Status', LANES[rank]?.[0] || rank, `<i class="gpst" data-rank="${esc(rank)}"></i>${esc(LANES[rank]?.[0] || rank)}`, 'Done, snooze, pin, mute'))}
      ${gpRow('Project', gpVal('project', 'Project', session.project || '', `<i class="gppj" style="${repoStyle(color)}"></i>${esc(session.project || '')}`, 'Show only this project’s chats, or every project’s'))}
      ${gpRow('Folder', gpVal('folder', 'Folder', folder, esc(folder), session.cwd || ''))}
      ${gpRow('Branch', branch && branch !== 'HEAD' ? gpVal('branch', 'Branch', branch, esc(branch), 'Its changes, or copy the name') : '')}
      ${gpRow('Model', esc((session.model || '').replace(/^claude-/, '')))}
      ${gpRow('Runs', gpVal('runs', 'Runs', runs, runs, session.alive && session.terminal ? 'Go to its drawer · ⌥⌘C' : session.alive ? 'Take it over here · ⌥⌘C' : 'Resume it here · ⌥⌘C'))}
      ${gpRow('Started', session.startedAt ? `<time data-at="${esc(session.startedAt)}"></time>` : '')}
      ${gpRow('Last word', session.lastActivity ? `<time data-at="${esc(session.lastActivity)}"></time>` : '')}
    </dl>
    ${
      plan?.items.length
        ? `${gpHead('Plan', `${plan.done}/${plan.total}`)}<div class="gplist plan">${plan.items
            .map(
              item =>
                `<div class="gpitem" data-st="${esc(item.st)}"><i class="gptd"></i><span>${esc(item.text)}</span></div>`,
            )
            .join('')}</div>`
        : ''
    }
    ${
      prs.length
        ? `${gpHead('Pull requests', prs.length, '<button type="button" class="gpmore" data-act="timeline" title="The chat and its PRs in one order · ⌥⌘J">Timeline</button>')}<div class="gplist">${prs
            .map(
              pr =>
                `<button type="button" class="gpitem" data-open="${esc(pr.url)}" title="${esc(pr.url)}"><i class="gpsq" data-state="${esc(pr.state || '')}"></i><span><b>${esc(pr.label || '')}</b> ${esc(pr.title || '')}<small${pr.turn?.you ? ' class="you"' : ''}>${esc(gpPrSub(pr))}</small>${gpRound(pr, session)}</span></button>`,
            )
            .join('')}</div>`
        : ''
    }
    ${
      tickets.length
        ? `${gpHead('Tickets', tickets.length)}<div class="gplist">${tickets
            .map(
              ticket =>
                `<button type="button" class="gpitem" data-open="${esc(ticket.url)}" title="${esc(ticket.url)}"><i class="gpsq tk" data-cat="${esc(ticket.cat || '')}"></i><span><b>${esc(ticket.key)}</b> ${esc(ticket.summary || '')}<small>${esc(ticket.status || '')}</small></span></button>`,
            )
            .join('')}</div>`
        : ''
    }
    ${
      agents.length
        ? `${gpHead('Agents', agents.length)}<div class="gplist tree">${agents
            .map(
              row =>
                `<div class="gpitem" data-st="${esc(row.st || '')}"><span><b>${esc(row.name || row.type || 'agent')}</b> ${esc(row.asked || '')}<small>${esc(AG_SAID[row.st] || row.st || '')}</small></span></div>`,
            )
            .join('')}</div>`
        : ''
    }
    ${gpSkills(session)}
    ${
      tasks.length
        ? `${gpHead('Behind the turn', tasks.length)}<div class="gplist">${tasks
            .map(
              task =>
                `<div class="gpitem"><i class="gpst" data-rank="watching"></i><span><b>${task.kind === 'monitor' ? 'Monitor' : 'Running'}</b> ${esc(task.what || '')}</span></div>`,
            )
            .join('')}</div>`
        : ''
    }`;
}

/** The skills this chat used, and how many its listing had (2026-12-12): each opens its page in Skills. */
function gpSkills(session) {
  const data = skillsOfChat(session.id, graphiteSync);

  if (!data) return '';
  const used = new Map();

  for (const use of data.uses) {
    const row = used.get(use.name) || { name: use.name, dir: null, claude: 0, you: 0 };

    row[use.how === 'claude' ? 'claude' : 'you']++;
    row.dir ||= use.dir;
    used.set(use.name, row);
  }

  const listed = data.listing ? Object.keys(data.listing.chars).length : 0;

  if (!used.size && !listed) return '';

  return `${gpHead('Skills', used.size, listed ? `<button type="button" class="gpmore" data-act="skills" title="What its listing held — every skill it could reach, and their cost">${listed} listed</button>` : '')}<div class="gplist">${
    used.size
      ? [...used.values()]
          .map(
            row =>
              `<button type="button" class="gpitem" data-skill="${esc(row.name)}"${row.dir ? ` data-skd="${esc(row.dir)}"` : ''} title="Its page in Skills"><i class="gpsk">${ICON.book}</i><span><b>${esc(row.name)}</b><small>${[row.claude && `Claude picked it ${row.claude}×`, row.you && `you typed it ${row.you}×`].filter(Boolean).join(' · ')}</small></span></button>`,
          )
          .join('')
      : '<div class="gpitem"><span><small>none used yet</small></span></div>'
  }</div>`;
}

const gpCopy = (text, anchor) =>
  navigator.clipboard.writeText(text).then(
    () => note(anchor, 'Copied'),
    () => note(anchor, 'Could not copy it', true),
  );

/** A value's menu, under it. */
function propsMenu(key, session, anchor) {
  const box = anchor.getBoundingClientRect();
  const at = [box.left, box.bottom + 4];
  const card = document.querySelector(`#slist > .card[data-id="${CSS.escape(session.id)}"]`) || anchor;
  const mine = projectList().find(project => project.key !== ALL && project.sessions.includes(session));

  if (key === 'runs') return runHotkey('KeyC', 'altcmd');

  const rows = {
    status: () => [
      ...(session.done
        ? [{ t: 'Bring back', sub: 'untick it', fn: () => tickDone(session.id, false, card) }]
        : canTick(session)
          ? [{ t: 'Mark done', sub: 'it comes back on new activity', fn: () => tickDone(session.id, true, card) }]
          : [{ t: 'Mark done', sub: 'not while it is at work', off: true }]),
      asking(session)
        ? { t: 'Snooze…', sub: 'it is asking you — a question wakes a snooze', off: true }
        : { t: asleep(session) ? 'Snoozed — change it…' : 'Snooze…', n: '⌥⌘S', fn: () => snoozeMenu(session, ...at) },
      ...(prioOn()
        ? [{ t: inPrio(session) ? 'Unpin' : 'Pin', n: '⌥⌘I', fn: () => prioPut(session, !inPrio(session), null, card) }]
        : []),
      {
        t: session.muted ? 'Unmute' : 'Mute',
        sub: 'no banner, sound or count',
        fn: () => setMuted(session.id, !session.muted),
      },
    ],
    project: () => [
      mine && prefs.project !== mine.key
        ? { t: `Only ${mine.name}`, sub: 'narrow the list to it', fn: () => selectProject(mine.key) }
        : { t: 'Every project', sub: 'the list as a whole', off: prefs.project === ALL, fn: () => selectProject(ALL) },
      { t: 'Another project…', n: '⌥⌘P', fn: () => runHotkey('KeyP', 'altcmd') },
    ],
    folder: () => [
      { t: 'Open in the editor', n: '⌥⌘V', fn: () => runHotkey('KeyV', 'altcmd') },
      { t: 'A zsh there', n: '⌥⌘T', fn: () => runHotkey('KeyT', 'altcmd') },
      { t: 'Copy its path', fn: () => gpCopy(session.cwd || '', anchor) },
    ],
    branch: () => [
      { t: 'Its changes', n: '⌥⌘D', fn: () => runHotkey('KeyD', 'altcmd') },
      { t: 'Copy its name', fn: () => gpCopy(session.worktree?.branch || session.gitBranch || '', anchor) },
    ],
  }[key];

  if (rows) ctxShow(rows(), ...at, 'props');
}

// The fish on top is the board's own (2026-12-12, later): the About box, and the link to the server the status bar's
// fish says under the other themes — this one has none down there. Amber and belly-up while it tries again, red when
// the server turned it away (graphite.css), and said in its name.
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

/** The rail's lit place, its views and Home's mark; the list's bar; the open chat's properties — as the board
 *  stands, and nothing under another theme. */
function graphiteSync() {
  if (!graphiteWorn()) return;
  railLink();

  const saved = prefs.listHidden || prefs.space ? -1 : viewAt();
  const place = skillsOn() ? 'skills' : saved >= 0 ? 'view' : state.current || prefs.space ? 'chats' : 'home';

  for (const el of document.querySelectorAll('#rail [data-place]')) {
    el.classList.toggle('on', el.dataset.place === place);
  }

  const wants = [...state.sessions.values()].map(wantsWhy).filter(Boolean);
  const homeEl = /** @type {HTMLElement} */ (document.querySelector('#rail [data-place="home"]'));
  const dot = /** @type {HTMLElement} */ (homeEl.querySelector('.rdot'));

  dot.hidden = !wants.length;

  dot.classList.toggle(
    'ask',
    wants.some(why => why.k === 'ask'),
  );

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

  setHtml(document.getElementById('gbar'), barHtml());

  const props = document.getElementById('props');
  const session = openChat();
  const show = !!session && !!prefs.gProps && !skillsOn(); // Skills has the chat's column (2026-12-12)

  if (props.classList.contains('show') !== show) props.classList.toggle('show', show);

  document
    .querySelector('#rail [data-rail="list"]')
    .setAttribute('aria-pressed', String(!prefs.listHidden && !prefs.space));

  // pressed is what shows: a window too narrow for the column has it away whatever the switch says
  document
    .querySelector('#rail [data-rail="props"]')
    .setAttribute('aria-pressed', String(show && getComputedStyle(props).display !== 'none'));

  if (!show) return;
  setHtml(props, propsHtml(session));
  fillAges(props);
}

document.getElementById('props').addEventListener('click', event => {
  const session = openChat();
  const opens = /** @type {Element} */ (event.target).closest('[data-open]');
  const value = /** @type {Element} */ (event.target).closest('[data-val]');
  const act = /** @type {Element} */ (event.target).closest('[data-act]')?.dataset.act;

  if (opens && session) return openExternal(opens.dataset.open, { s: session });
  const skill = /** @type {Element} */ (event.target).closest('[data-skill]');

  if (skill && session) return skillsAt(skill.dataset.skd || null, skill.dataset.skill, session.cwd);
  if (value && session) return propsMenu(value.dataset.val, session, value);
  if (!act) return;

  if (act === 'hide') {
    prefs.gProps = false;
    savePrefs();
  } else if (act === 'timeline') hotTimeline();
  else if (act === 'skills') skOpen('budget');

  graphiteSync();
});

// What the board tells it: a draw, a chat left, Space or the list come or gone; and another theme worn, when the list is
// drawn again — its rows say things only this theme draws.
hear('board:drawn', graphiteSync);
hear('link:changed', railLink);
hear('chat:left', graphiteSync);
hear('place:changed', graphiteSync);
hear('skin:changed', renderBoardSoon);
