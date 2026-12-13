const $ = selector => document.querySelector(selector);

// What some functions keep on themselves between calls (`fn.prop`: a frame or a timer asked for, what was last posted,
// drawn or held), set here, before any part runs: a function is hoisted, so a part before its own may call it at load,
// and a line beside it would reset what that call set.
applyList.top = null;
applySkin.worn = undefined;
applySplit.tiled = false;
chime.at = 0;
dividersSoon.f = 0;
drawCards.drawn = false;
drawCards.cue = null;
drawCards.lane = null;
drawCards.opening = null;
drawEdges.stick = null;
drawUsagePanel.up = false;
fadeSoon.f = 0;
fillAgents.t = 0;
fitHeadPrs.w = null;
floatH.cue = null;
followCard.id = null;
headDrop.c = null;
homeWatch.idle = false;
keepTabs.t = null;
layoutLights.at = null;
listChanged.queued = false;
listChanged.other = false;
makerWear.frame = 0;
muteSeg.h = null;
newsDone.asked = 0;
phaseAnims.queued = false;
postPane.last = null;
postState.last = null;
prEdgesSoon.raf = 0;
renderBoard.held = false;
renderBoard.owed = false;
renderBoardSoon.t = 0;
renderBoardSoon.raf = 0;
renderSessionList.zone = false;
rollSoon.f = 0;
tmImport.timer = 0;
tvHint.done = false;

// The board's hooks (2026-12-12): what a part outside the core hears, so the core names none of them and runs the same
// with them gone (test/graphite-apart.test.mjs holds that for Graphite). A hook is declared here or `hear` throws; a
// hearer registers as the page loads and must not draw the board at once (renderBoardSoon, never renderBoard: it may be
// called from inside a draw); one that throws is logged and the rest still hear. `emit` tells, `pass` hands a value
// through each hearer in turn, a hearer's `undefined` leaving it as it was.
//   board:drawn                    after every renderBoard
//   chat:opened (id)               the transcript's box was given another chat
//   chat:left                      the column has no chat
//   place:changed                  Space or the list came or went with no draw of the board
//   skin:changed (worn)            another theme is worn
//   list:items (items, view)       the list's items before they are drawn: `view` its { project, filter, query }
//   tick:hold (ms, id, {open, next})   a chat is being ticked done: how long the server holds off ending its claude
//   link:changed                   the stream to the server opened or dropped (bar.conn, bar.lost)
const HOOK_NAMES = [
  'board:drawn',
  'chat:opened',
  'chat:left',
  'place:changed',
  'skin:changed',
  'list:items',
  'tick:hold',
  'link:changed',
];

const HOOKS = new Map(HOOK_NAMES.map(name => [name, []]));

function hear(name, fn) {
  if (!HOOKS.has(name)) throw new Error(`no such hook: ${name}`);
  HOOKS.get(name).push(fn);
}

function emit(name, ...args) {
  for (const fn of HOOKS.get(name)) {
    try {
      fn(...args);
    } catch (error) {
      console.error(`hook ${name}`, error);
    }
  }
}

function pass(name, value, ...args) {
  let out = value;

  for (const fn of HOOKS.get(name)) {
    try {
      const next = fn(out, ...args);

      if (next !== undefined) out = next;
    } catch (error) {
      console.error(`hook ${name}`, error);
    }
  }

  return out;
}

// A script animation is let go of once it is done (2026-10-15). WebKit keeps every animation `animate()` made after it
// ends on the document timeline, which walks the finished ones on every frame (removeReplacedAnimations, the
// timeline's tick), and keeps any animation with a timeline alive, cancelled or not, its element with it, out of the
// page or not: a board open for hours spent its frames and its memory on thousands of them, and a reload made it cheap
// again. So each is cancelled once done and taken off its timeline: one that fills nothing, one cancelled by its own
// code, one that fills forwards once its element has left the page (a bubble, a folding card, a line that fell away:
// each removed at its end) or a later one replaced it; seconds after, so its own handlers ran.
const animate0 = Element.prototype.animate;
const ended = new Set();

let endTimer = 0;

function letGoEnded() {
  endTimer = 0;

  for (const animation of ended) {
    const fills =
      /forwards|both/.test(animation.effect?.getTiming().fill) &&
      animation.effect.target?.isConnected &&
      animation.replaceState !== 'removed';

    if (animation.playState === 'idle' || (animation.playState === 'finished' && !fills)) {
      ended.delete(animation);
      animation.cancel();
      animation.timeline = null;
    } else if (animation.playState !== 'finished') ended.delete(animation); // played again
  }

  if (ended.size) endTimer = setTimeout(letGoEnded, 5000); // one holding its last frame in the page: looked at again
}

const endSoon = animation => {
  ended.add(animation);
  endTimer ||= setTimeout(letGoEnded, 2000);
};

Element.prototype.animate = function (...args) {
  const animation = animate0.apply(this, args);

  animation.finished.then(
    () => endSoon(animation),
    () => endSoon(animation),
  );

  return animation;
};

const state = {
  voiceOver: false,
  sessions: new Map(),
  projects: [],
  paneGh: new Map(),
  paneIde: new Map(),
  paneWt: new Map(),
  paneVisible: false,
  paneLeft: 0,
  fill: false,
  fillHeard: false,
  notch: null,
  lights: null, // the window's lights on the top row, their size (peixLights, 2026-11-27)
  pins: [],
  hidden: [],
  repos: {},
  current: null,
  unread: new Map(),
  entries: [],
  notifications: true,
  autoIcons: false, // Settings' Icons from titles, the server's (2026-12-11)
  tracking: {}, // what is tracked of your usage, the server's (2026-12-01)
  usagePoll: 2, // how often the board asks Claude for it, minutes (2026-12-01)
  serverNotify: false,
  about: {},
  config: { roots: [], quick: null, projects: {} },
  titleEdit: null,
  prsFor: null,
  snapshots: 0,
  awake: { awake: false, lid: false, idleSleep: null, power: null },
  lidAsking: false,
  clones: new Map(),
  update: null,
  editors: null,
  key: null,
  chat: { on: false, repo: null, room: null, unread: 0, invites: [] },
  lunch: /** @type {Lunch} */ ({ on: false, set: false, places: [] }),
  priority: [],
};

const prefs = {
  space: false,
  spaceAt: 0.52,
  spZoom: 1,
  spLanes: true,
  spOff: ['idle', 'done'],
  spWin: 30,
  spSky: true,
  spTwinkle: true,
  spFalls: 'some',
  spVisits: true,
  spAnswer: true,
  spFade: true,
  spLinks: true,
  spArrange: 'state',
  spCard: true,
  spBusy: false,
  spNames: 'zoom',
  agentCards: {},
  gProps: true, // Graphite's properties column beside the chat (2026-12-12)
  gViews: [], // …and its saved views: a name over a project, a filter and a person
  skShut: ['builtin'], // Skills' groups folded (2026-12-12): Claude Code's own at first
  skTab: 'skills', // Skills' tab: its skills or its agents, the one used last
  skView: 'write', // the skill editor's Write · Split · Preview (2026-12-12)
  skForm: true, // the skill editor's header as a form, over the text
  cardPartsSeen: 0,
  mutedAt: 0,
  fishing: null,
  laneSchool: false,
  laneBed: false,
  project: 'all',
  lastProject: null,
  lanesShut: ['done', 'idle'],
  lanesIdle: false,
  listFilter: null,
  sessionsWidth: 380,
  headDetails: false,
  chatZoom: 1,
  listHidden: false,
  splitAt: 0.5,
  stackAt: 0.5,
  prsOpen: false,
  prsSettle: 'day', // merged and closed PRs off the squares (2026-12-07): 'day' after they close, 'now', 'never'
  prsGoneOpen: false,
  cards: 'compact',
  cardsByLane: false,
  cardsMoved: false,
  optMeta: true,
  termFont: null, // the drawers' font (2026-11-28): a family by its name, the board's stack behind it; none, the board's
  termGpu: true, // the drawers drawn on the GPU (2026-12-12, term-gpu.js), on at first (2026-12-13)
  gpuOn: 0, // …and turned on once on a board saved before that, which held it off whether turned or not
  termReader: false,
  pageZoom: 1,
  fullSpace: false,
  person: null,
  cardsEven: false,
  cardsSnipOne: false,
  clauding: 'ring',
  sounds: false,
  barStats: ['cpu', 'mem'],
  peopleCompact: true,
  changesScope: 'turn',
  editor: 'vscode',
  inEditor: 'vscode',
  pagesOut: true,
  linksMoved: false,
  boardSites: ['github.com'],
  cardParts: ['prs', 'rounds', 'tickets', 'faces'],
  prsHeight: null,
  theme: 'own',
  themesMade: {}, // the setup's themes as last heard (2026-11-28): a reload's first paint wears yours before the snapshot
  themeEdits: {}, // the setup's edits of the board's themes as last heard (2026-11-28), for the same first paint
  skinFollow: true,
  look: null,
  darkFrame: false,
  fillHints: 0,
  tvSeen: false,
  tvHints: 0,
  toured: false,
  newsSeen: [],
  newsLater: 0,
  releaseSeen: '', // the newest release whose notes What's new showed (2026-11-27; none: 0.1, the last before any)
  settingsPane: 'general',
  prChips: 'matrix',
  agentFor: {},
  emojiRecent: [], // the chat's emoji you used last, newest first (2026-11-25): the picker's first row
  iconRecent: [], // the icons you gave chats last, newest first (2026-12-11): the icon popover's Recent
  skinTone: 0, // the one skin tone its emoji wear, 0 none to 5 (2026-12-11)
  prAgent: null,
  prio: true,
  pinned: 0,
  autoTile: false,
  mornings: 9,
  zzLane: 0,
  focusSince: 0,
  usageView: {}, // a usage graph's view per window kind (2026-12-02): { span: 'far' | 'whole', fit: true | false }
};

try {
  Object.assign(prefs, JSON.parse(localStorage.getItem('peixairada-prefs') || '{}'));
} catch {
  // none kept, or not JSON, or storage refused: the defaults above
}

// Compact is the cards' default (2026-10-12; large before), and a board saved with large — the old default — moves to it
// once; one that chose medium keeps it.
if (!prefs.cardsMoved) {
  if (prefs.cards === 'large') prefs.cards = 'compact';
  prefs.cardsMoved = true;
}

// Pages but GitHub's open in the browser by default (2026-10-21, later; the board's own that morning) — and once on a
// board saved before, whichever it said; what is picked after stays.
if (!prefs.linksMoved) {
  prefs.pagesOut = true;
  prefs.linksMoved = true;
}

// Idle folds to begin with (2026-10-12) — and once on a board saved with Done alone folded, the default it had; one
// that opened Done (the harness opens every lane) keeps what it chose.
if (!prefs.lanesIdle) {
  if (Array.isArray(prefs.lanesShut) && prefs.lanesShut.includes('done') && !prefs.lanesShut.includes('idle')) {
    prefs.lanesShut.push('idle');
  }

  prefs.lanesIdle = true;
}

// keys from the lane board (before 2026-09-19): harmless, but no reason to carry them
for (const key of [
  'groupByRepo',
  'compact',
  'chatVisible',
  'chatSide',
  'chatWidth',
  'collapsed',
  'repoCollapsed',
  'tight',
  'showTools',
]) {
  delete prefs[key];
}

delete prefs.projectsCompact; // the projects column's strip or full width — there is no column since 2026-09-24
// the switches nothing set since the cog was pared down (2026-09-21): a saved value was the only way to flip them;
// and the code's fold, the settings' and each chat's, since long code is always folded, and how a date is written,
// day first again (both 2026-09-28)
for (const key of ['sound', 'showAll', 'toolsMode', 'foldCode', 'foldBy', 'dates']) delete prefs[key];
// the one-of-four filter (before 2026-09-20) becomes the set of states shown; 'all' was every state
// the state chips went (2026-10-11, later) — the lanes fold instead (lanesShut, Done shut to begin with); a filter
// saved before is dropped, or a state switched off then would be hidden with nothing left to bring it back
delete prefs.filter;
delete prefs.filters;

// the list folded to a rail (sessionsCompact) became the list hidden (2026-10-25): a folded one is hidden
if ('sessionsCompact' in prefs) {
  prefs.listHidden = !!prefs.sessionsCompact;
  delete prefs.sessionsCompact;
}

delete prefs.peopleFold; // the faces folded to a count (2026-10-09, off by default) became peopleCompact (2026-10-11, later): folded by default

// the experimental switches pared (2026-10-14): what they chose is now the only way, or gone
for (const key of [
  'simpleColors',
  'simpleColor',
  'skinExact',
  'autoResume',
  'edgeLight',
  'ringsInStep',
  'cardSpot',
  'tileStack',
  'wallFollow',
  'tiles',
  'headFloat',
  'statusBar',
  'layout',
  'sidebarStyle',
]) {
  delete prefs[key];
} // layout: Tiles · Sidebar, sidebarStyle: Ring · Glass, until 2026-11-01

if (!Array.isArray(prefs.lanesShut)) prefs.lanesShut = ['done', 'idle'];
prefs.lanesShut = prefs.lanesShut.filter(lane => lane !== 'move' && lane !== 'replied'); // lanes for a morning (2026-10-12), filters since
if (typeof prefs.listFilter !== 'string' || prefs.listFilter === 'move') prefs.listFilter = null; // 'move' till 2026-11-25; any other key is held against FILTERS when read (listFilter, 2026-12-12)

// the Snoozed lane folded to begin with (2026-11-24, round XXX's W1), as Idle and Done are, on a board that had prefs before it
if (!prefs.zzLane) {
  if (!prefs.lanesShut.includes('snoozed')) prefs.lanesShut.push('snoozed');
  prefs.zzLane = 1;
}

// Top priority became Pinned, on by default (2026-11-25): on once on a board that had prefs before
if (!prefs.pinned) {
  prefs.prio = true;
  prefs.pinned = 1;
}

// The drawers on the GPU by default (2026-12-13): on once on a board saved before; what is picked after stays
if (!prefs.gpuOn) {
  prefs.termGpu = true;
  prefs.gpuOn = 1;
}

// what the status bar adds (sbStats, none by default until 2026-10-09, then CPU and memory as barStats): a pick carries
// over; the empty default every saved prefs held does not, or nobody would see the new one
if ('sbStats' in prefs) {
  if (Array.isArray(prefs.sbStats) && prefs.sbStats.length) prefs.barStats = prefs.sbStats;
  delete prefs.sbStats;
}

// a card's parts chosen before it had agents to show (2026-11-02), before every part was one (2026-11-03: shown, as they
// were), before the snooze's mark and the pin were on by default (2026-11-25: on, once), and before the tokens and the
// limit (2026-11-29: on, once)
if (Array.isArray(prefs.cardParts)) {
  if (!prefs.cardPartsSeen) prefs.cardParts.push('agents');

  if (prefs.cardPartsSeen < 2) {
    prefs.cardParts.push('tab', 'branch', 'where', 'fable', 'unread', 'move', 'live');
  }

  if (prefs.cardPartsSeen < 3 && !prefs.cardParts.includes('nap')) prefs.cardParts.push('nap');
  if (prefs.cardPartsSeen < 4 && !prefs.cardParts.includes('pin')) prefs.cardParts.push('pin');

  if (prefs.cardPartsSeen < 5) {
    for (const part of ['tokens', 'limit']) if (!prefs.cardParts.includes(part)) prefs.cardParts.push(part);
  } // a chat's output tokens and a plan limit's "back at" (2026-11-29): on, once
}

prefs.cardPartsSeen = 5;

const savePrefs = () => {
  try {
    localStorage.setItem('peixairada-prefs', JSON.stringify(prefs));
  } catch {
    // storage refused (full, or a private window): the prefs last as long as the page
  }
};
