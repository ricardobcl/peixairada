const $ = selector => document.querySelector(selector);

// What some functions keep on themselves between calls (`fn.prop`: a frame or a timer asked for, what was last posted,
// drawn or held), set here, before any part runs: a function is hoisted, so a part before its own may call it at load,
// and a line beside it would reset what that call set.
applyList.top = null;
applySplit.chat = null;
applySplit.tiled = false;
chime.at = 0;
dividersSoon.f = 0;
drawBarPanel.up = false;
drawCards.drawn = false;
drawCards.lane = null;
drawCards.opening = null;
drawEdges.stick = null;
fadeSoon.f = 0;
fillAgents.t = 0;
fitBar.key = '';
fitHeadPrs.w = null;
followCard.id = null;
headDrop.c = null;
homeWatch.idle = false;
keepTabs.t = null;
listChanged.queued = false;
listChanged.other = false;
newsDone.asked = 0;
phaseAnims.queued = false;
postPane.last = null;
postState.last = null;
prEdgesSoon.raf = 0;
quietSeg.h = null;
renderBoard.held = false;
renderBoard.owed = false;
renderBoardSoon.t = 0;
renderBoardSoon.raf = 0;
rollSoon.f = 0;
tvHint.done = false;

// The board's hooks (2026-12-12): what a part hears of the board without the code that tells naming it — Skills, the
// rail and the arrival's motion, and an add-on would. A hook is declared here or `hear` throws; a hearer registers as
// the page loads and must not draw the board at once (renderBoardSoon, never renderBoard: it may be called from inside
// a draw); one that throws is logged and the rest still hear. A part of the core that one place calls is called there.
//   board:drawn                    after every renderBoard
//   chat:opened (id)               the transcript's box was given another chat
//   chat:current (id | null)       the open chat is another, or none (state.current), before its transcript comes
//   place:changed                  Space, the list or Skills came or went with no draw of the board
//   offers:changed (id | null)     what can be done with a block came later, or with every one (chat/blocks.js)
const HOOK_NAMES = ['board:drawn', 'chat:opened', 'chat:current', 'place:changed', 'offers:changed'];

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

// The board's slots (2026-12-19): where a part outside the core adds to what the core draws, as cardSlot does to a card
// (list/card.js). Each is a function of what is drawn that returns a list; one that throws is logged, and the rest
// are drawn. A slot is declared here or `slot` throws.
//   chat:rows (chat, where)        a chat's menu rows, {t, sub?, off?, caution?, ic?, fn} or {hr}: `where` is `card`
//                                  (its right-click), `launcher` (the open chat's actions), `head` (the header's ···)
//   chat:links (text)              links in a run of the transcript's text, {start, end, href, title?}: http(s) alone;
//                                  one over the whole of a board link wins it (chatLinks)
//   chat:head (chat)               marks in the open chat's header, where its work is (chat/head-mark.js): {plugin, marks,
//                                  words, label, tone?: 'warn' | 'news', old, open(box, shut)}
//   chat:props (chat)              sections of the open chat's properties, {title, items: [{t, sub?, href?, fn?}]}
//   bar ()                         segments on the status bar's right, {text, tip?, tone?: 'warn' | 'ok', fn?}: never
//                                  red, which is a chat asking; the first to give way when the bar is narrow
//   chat:blocks (block, chat)      what can be done with a block of a reply, or a selection (chat/blocks.js): {label, tip?,
//                                  tone?: 'production', icon?, fn(block)} or a promise of one; the first is its button's
const SLOT_NAMES = ['chat:rows', 'chat:links', 'chat:head', 'chat:props', 'chat:blocks', 'bar'];

const SLOTS = new Map(SLOT_NAMES.map(name => [name, []]));

function slot(name, fn) {
  if (!SLOTS.has(name)) throw new Error(`no such slot: ${name}`);
  SLOTS.get(name).push(fn);
}

/** What every part put in a slot, as one list. */
function fill(name, ...args) {
  return SLOTS.get(name).flatMap(fn => {
    try {
      return fn(...args) || [];
    } catch (error) {
      console.error(`slot ${name}`, error);
      return [];
    }
  });
}

// The tab kinds a part outside the core adds to a chat (2026-12-19, a plugin's: plugins.js), each by its keys' prefix.
// Which of them a chat has is the core's, kept as its other tabs are (xTabs, tabs.js); what one is, the kind's:
//   {prefix, id? (what its tabs are counted as), label(chat, key) → {t, tip, icon, close, cls?, count? (how far it is, quiet after its name)}, place(chat, place) (after every syncTerm), close(chat, key),
//    plus(chat) → ＋'s rows, {t, ic, fn},
//    was?(chat, key) → what of it ⇧⌘T needs besides its key, and again?(chat, key, was) that takes it back (tab-back.js)}
const TAB_KINDS = [];

function tabKind(spec) {
  TAB_KINDS.push(spec);
}

/** The kind a tab's key is of, when a part added it. */
const kindOf = key => (key ? TAB_KINDS.find(spec => key.startsWith(spec.prefix)) : null) || null;

// The schemes parts claim (2026-12-20, a plugin's `schemes`): a link of one — in a transcript, on a card — is its part's
// to open (openClaimed), kept by the transcript's sanitiser (mdPurify), and never handed to the system.
const CLAIMS = new Map(); // scheme → {name, open(url, {chat})}

/** The claim a link's scheme is under, or null. */
const claimOf = href => {
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(String(href ?? ''));

  return (match && CLAIMS.get(match[1].toLowerCase())) || null;
};

// The places (2026-12-19): what has the list's column (`list`: PRs, Space) or the list's and the chat's (`main`:
// Skills, Loops) in turn — and a plugin's. Each registers as its part loads; opening one shuts whichever else is open
// (placeShut, from its own open), so no place names another; the rail draws a button for each with a `rail` (rail.js).
//   {id, area, on(), shut(), open?() (a rail button with no key, and after a reload), rail?: {tip, icon, code?, mods?}, shown?(),
//    mark?() → {n, asks, tip} | null, back?() → true when it stepped back within itself (Esc),
//    bar?() → {title, count, key?} (the list's bar names it), find?: how ⌘F searches it (find/find.js),
//    under?: the place whose button it stands under, order? among those there, says?(): its words in that menu (rail-menu.js),
//    beside?: one of area `main` that leaves the chat list in sight beside it (Loops),
//    pages?: the web pages it shows itself, one of area `main` (Loops, PRs): {panes() → the ones up, each over its box,
//      kept() → the keys never let go of, keys() → the one that has the keys, shut() → true when ⌘W closed one,
//      open?(key, url, behind) → true when it took a new window of its page's, pressed?(key), moved?(key)},
//    chat?: one of area `main` that shows the open chat itself (PRs, beside a PR): {seen() → whether it does now,
//      keys() → whether the keys are there, take() → they are, a key of the chat's pressed},
//    hot?(code, mods) → true when a key is its own while it is open,
//    byProject?: what it shows is the project in view's, so picking one there stays (Skills)}
/** @type {any[]} */
const PLACES = [];

function place(spec) {
  PLACES.push(spec);
}

// The web pages plugins' places and tabs hold (2026-12-21, plugins.js's pageIn): key → {name, box, onUrl, surface}. Here, not there: in the
// app the pane is posted while the page's script still loads (applySpace), and it says every key it keeps.
const xPages = new Map();
// the pages a chat's Claude may look at by itself (chat/page-share.js): key → { id, chat, tab, until, looking, draw }
const sharing = new Map();

/** The open place, of `area` when given; null for none. */
const placeOpen = (area = null) => PLACES.find(spec => (!area || spec.area === area) && spec.on()) || null;

/** The open place that has the chat's column to itself; null when there is none, or it shows the chat (PRs). */
const placeHides = () => (placeOpen('main')?.chat?.seen() ? null : placeOpen('main'));

/** …and null too only when the keys are in the chat it shows. */
const placeHolds = () => (placeHides() || !placeOpen('main')?.chat.keys() ? placeOpen('main') : null);

/** The chat in sight, for what opens in it: the place over it gives its column back. */
function chatInSight() {
  if (placeHides()) placeShut(null, 'main');
}

/** Whether a place covers the chat list too, so nothing done to the list would be seen. */
const listCovered = () => !!placeOpen('main') && !placeOpen('main').beside;

/** Every open place shut but `keep`, those of `area` alone when given. */
function placeShut(keep = null, area = null) {
  for (const spec of PLACES) if (spec.id !== keep && (!area || spec.area === area) && spec.on()) spec.shut();
}

/** Esc on the open place that has both columns: a step back within it, else out of it. */
function placeBack() {
  const spec = placeOpen('main');

  if (!spec) return false;
  if (!spec.back?.()) spec.shut();
  return true;
}

/** The open place the list's bar names, in the list's column. */
const placeBar = () => PLACES.find(spec => spec.bar && spec.on()) || null;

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
  goals: [], // the goals under way, each with its parts and decisions (goal/state.js)
  projects: [],
  paneGh: new Map(),
  paneIde: new Map(),
  paneWt: new Map(),
  paneVisible: false,
  paneLeft: 0,
  fill: false,
  fillHeard: false,
  notch: null,
  lights: null, // the window's lights on the top row: their size and where (peixLights, 2026-11-27)
  pins: [],
  hidden: [],
  repos: {},
  current: null,
  unread: new Map(),
  entries: [],
  notifications: true,
  refused: false, // macOS lets the app post no notification (peixNotify, the shell's word)
  gather: false, // the replies that ask nothing in one banner (server/gather.mjs)
  trials: {}, // the parts on trial, each on or off: the server's (settings/trials.js)
  findIndex: { on: true, left: null, bytes: 0, failed: '' }, // ⇧⌘F's index, the server's (2026-12-21)
  autoIcons: false, // Settings' Icons from titles, the server's (2026-12-11)
  tracking: {}, // what is tracked of your usage, the server's (2026-12-01)
  blind: null, // why GitHub is not read, of what kind and since when (prs/status.mjs's prBlind)
  jiraRefused: null, // Jira's words as it refuses the login (server/jira.mjs)
  unsaved: null, // why the server's state file takes no save, while it takes none
  planOn: null, // whether the plan's usage is asked for at all, the server's; null: not said yet (2026-12-31)
  lost: null, // its state file did not read: `{ file, unread }` or `{ file, at }` (lostState, server/state.mjs)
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
  fish: null, // the status bar's fish as an agent, null while it is off: {waits, talk: {v, asking}} (fish/bar.js)
  desk: null, // the PRs that wait on you, as the stream says: {v, at, waits, any, reading, error} (2026-12-22)
  editors: null,
  key: null,
  chat: { on: false, repo: null, room: null, unread: 0, invites: [] },
  lunch: /** @type {Lunch} */ ({ on: false, set: false, places: [] }),
  slackLook: null, // Home's Slack catch-up, as the stream says (home/slack.js)
  priority: [],
};

/** Whether a part on trial is on: `goals`, `talk`, `pages`, `lunch` or `space` (Settings › Experimental). */
const trialOn = kind => state.trials[kind] === true;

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
  gProps: true, // the open chat's properties, a column beside it (2026-12-12, chat/props.js)
  gpDone: false, // …its PRs merged or closed listed, not folded (2026-12-14)
  gViews: [], // the list's saved views: a name over a project, a filter and a person (list/bar.js)
  skShut: ['builtin'], // Skills' groups folded (2026-12-12): Claude Code's own at first
  skTab: 'skills', // Skills' tab: its skills or its agents, the one used last
  skView: 'write', // the skill editor's Write · Split · Preview (2026-12-12)
  skForm: true, // the skill editor's header as a form, over the text
  mutedAt: 0,
  fishing: null,
  fishHad: null, // the fish's two lines as they were when you turned it off: {prs, back} (fish/box.js)
  laneBed: false,
  project: 'all',
  lastProject: null,
  lanesShut: ['done', 'idle', 'snoozed'],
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
  prsBy: 'step', // Your turn's order in PRs (2026-12-28): by what there is to do, or 'person', by who waits
  prsPond: false, // the pond, PRs' other look (2026-12-28, prs/pond.js): offered at the place's head…
  prsLook: 'list', // …and which of the two is shown: 'list' or 'pond'
  cards: 'compact',
  cardsByLane: false,
  optMeta: true,
  termFont: null, // the drawers' font (2026-11-28): a family by its name, the board's stack behind it; none, the board's
  termSize: null, // the last drawer's {cols, rows}: what a drawer started before any xterm exists asks for (termSize())
  termGpu: true, // the drawers drawn on the GPU (2026-12-12, term-gpu.js), on at first (2026-12-13)
  blockButtons: false, // the button on a query or a command, over Claude's terminal too: on trial (2026-12-24, block-button.js)
  gpuOn: 0, // …and turned on once on a board saved before that, which held it off whether turned or not
  termReader: false,
  pageZoom: 1,
  fullSpace: false,
  person: null,
  cardsEven: false,
  cardsSnipOne: false,
  sounds: false,
  barStats: ['cpu', 'mem'],
  goat: true, // Ronaldo's goals to go on the status bar (2026-12-16, goat.js)
  peopleCompact: true,
  changesScope: 'turn',
  editor: 'vscode',
  inEditor: 'vscode',
  pagesOut: true,
  boardSites: ['github.com'],
  slackTeams: {}, // a Slack workspace's id by its name (2026-12-24, slackSide): read off its page's address, once signed in
  cardParts: [
    'prs',
    'rounds',
    'tickets',
    'agents',
    'tab',
    'branch',
    'where',
    'fable',
    'unread',
    'move',
    'live',
    'pin',
    'nap',
    'tokens',
    'limit',
  ], // every part but the age and the ✓, which come under the pointer
  cardSquare: true, // the project's square on a card (2026-12-17), a part of its own switch: a cardParts saved before never names it
  cardPartsOff: [], // the labels beside the name left out (2026-12-18): the launcher, the agent, the mute, a message (CARD_PARTS_LATE)
  prsHeight: null,
  colors: null, // the setup's accent and ground as last heard (2026-12-13): a reload's first paint wears them
  skinFollow: true,
  look: null,
  darkFrame: false,
  fillHints: 0,
  tvSeen: false,
  tvHints: 0,
  toured: false,
  newsSeen: [],
  newsLater: 0,
  releaseSeen: '', // the newest release whose notes What's new showed (2026-11-27; none: 0.1, the last before any; a new page's, the one it began on)
  settingsPane: 'general',
  trialsTold: false, // the server was told what this page had used of what is on trial (settings/trials.js)
  agentFor: {},
  emojiRecent: [], // the chat's emoji you used last, newest first (2026-11-25): the picker's first row
  iconRecent: [], // the icons you gave chats last, newest first (2026-12-11): the icon popover's Recent
  skinTone: 0, // the one skin tone its emoji wear, 0 none to 5 (2026-12-11)
  prAgent: null,
  loopNo: [], // the chats whose offer to become a loop you let go, the newest last (2026-12-14)
  autoTile: false,
  edgeDrops: true, // a tab held at a pane's edge splits it there (2026-12-14; Settings › Terminal)
  railOff: [], // the plugins' places kept off the rail, by id, `x:<plugin>:<id>` (2026-12-20; Settings › Plugins)
  railPins: [], // …and the ones that stand under another's button, put on the rail all the same, the last pinned last (rail-menu.js)
  cardsOff: [], // the plugins that say nothing on cards, by name (2026-12-22; Settings › Plugins)
  mornings: 9,
  usageView: {}, // a usage graph's view per window kind (2026-12-02): { span: 'far' | 'whole', fit: true | false }
};

// Only what the literal above declares is kept (2026-12-13): a pref gone, or a key a one-time move once left, is dropped as
// the saved prefs are read, so nothing reads a key no part of the page sets any more.
const PREF_KEYS = new Set(Object.keys(prefs));
const PREFS_FIRST = JSON.parse(JSON.stringify(prefs)); // as a new page has them

let newHere = true; // nothing kept yet: somebody new, or a browser that never had the board (2026-12-27; news.js)

try {
  const kept = localStorage.getItem('peixairada-prefs');

  newHere = !kept;
  Object.assign(prefs, JSON.parse(kept || '{}'));
} catch {
  // none kept, or not JSON, or storage refused: the defaults above
}

const prefsGone = Object.keys(prefs).filter(key => !PREF_KEYS.has(key));

for (const key of prefsGone) delete prefs[key];
if (!Array.isArray(prefs.lanesShut)) prefs.lanesShut = ['done', 'idle', 'snoozed'];
if (!Array.isArray(prefs.cardPartsOff)) prefs.cardPartsOff = [];
if (!Array.isArray(prefs.railOff)) prefs.railOff = [];
if (!Array.isArray(prefs.railPins)) prefs.railPins = [];
if (!Array.isArray(prefs.cardsOff)) prefs.cardsOff = [];
if (typeof prefs.listFilter !== 'string') prefs.listFilter = null; // a key is held against FILTERS when read (listFilter, 2026-12-12)

// The drawers on the GPU by default (2026-12-13): on once on a board saved before; what is picked after stays
if (!prefs.gpuOn) {
  prefs.termGpu = true;
  prefs.gpuOn = 1;
}

const savePrefs = () => {
  try {
    localStorage.setItem('peixairada-prefs', JSON.stringify(prefs));
  } catch {
    // storage refused (full, or a private window): the prefs last as long as the page
  }
};

if (prefsGone.length) savePrefs(); // and from storage too, once
