// The board's own state: every chat it knows (`sessions`), and what it decides — ticks, titles, pins, Pinned,
// snoozes, … — kept in STATE_FILE (loadState, saveState).
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  constants,
  existsSync,
  ftruncateSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { readKept } from '../lib/keptfile.mjs';
import { IS_LINUX } from '../lib/platform.mjs';
import { findBin } from './bins.mjs';
import { PKG, PORT, STATE_FILE } from './env.mjs';
import { keepBefore } from './last-version.mjs';
import { LINK_KINDS, setLinkIdx } from './links.mjs';
import { broadcast, schedulePush } from './sse.mjs';

/** @typedef {ReturnType<typeof import('./sessions.mjs').newSession>} Session */

/** @type {Map<string, Session>} keyed by session id */
export const sessions = new Map();
/** @type {Map<string, string>} transcript path -> session id */
export const fileToSession = new Map();
export let indexing = true; // suppress notifications while doing the initial scan

export function setIndexing(value) {
  indexing = value;
} // for the modules that write it: an import is read-only

// "Done" marks: sessionId -> ISO time it was marked. A mark only counts while nothing newer has
// happened in the session, so a new prompt/reply automatically pulls the card back onto the board.
export let doneMarks = {};
// Done for good (2026-10-11): sessionId -> the done mark it came with. While that tick stands the chat's PRs are
// forgotten — a move on one neither un-ticks it, ranks it, alerts on it nor has it asked about (`forgotten`). A tick of
// any other kind, a word in the chat or ↩ ends it.
export let forGoodMarks = {};
// Off the board (2026-11-04): sessionId -> the done mark it came with, a tick for good that also hides the chat, while it
// stands and no claude runs in it (isRemoved). The transcript stays: nothing under ~/.claude is ever written.
export let removedMarks = {};
// PRs taken off a chat (2026-10-11): sessionId -> { PR url: when }. ⌥-click on its chip in the header, or its row: a PR
// the chat only mentioned in passing — a review's other PR, the one it follows — leaves the chat, and its lines do not
// bring it back, a re-read included (notePr); a word of yours naming it after does.
export let unlinked = {};
// A PR's home made by hand (2026-12-14): PR url -> the chat's id — a square's menu, *Make this chat its home* —, over
// whatever the chats did to it (server/prs/ties.mjs), while that chat still holds the PR.
export let prHomes = {};
// When the board last showed a chat (2026-10-12): sessionId -> ISO time — the page says so when it opens one, and when a
// reply lands on the chat it shows (POST /api/sessions/:id/seen). A reply after it is a new one: the list's New replies
// filter. A chat never shown counts from `seenSince`, the moment the board first kept this, so nothing from before it is
// new.
export let seen = {};
export let seenSince = null;

export function setSeenSince(value) {
  seenSince = value;
}

// The branch moved under a chat, and you said you know (2026-10-13): sessionId -> the move (`from→to`) — the header's chip
// clicked. It lasts until that move is gone (driftNews): the next one shows again.
export let driftAcks = {};
// Chats you muted (2026-11-02): sessionId -> when. An alert of one still reaches every page, for its card's own count, but
// `quiet` and `muted`: no banner, no sound, and nothing that calls you counts it. Questions too, till you unmute it. By
// the chat's id, so a /clear or a branch starts loud: that is another chat.
export let mutedChats = {};
export let favChats = {}; // starred in Space, first in its grid (2026-11-18, v11): id → when starred
// Top priority (2026-11-24, round XXX): the chats lifted to the head of the list, in the order you put them — one order
// for the whole board, kept as the project pins are. By the chat's id: a /clear or /resume in the same claude carries the
// slot to the chat it went on in (carryPriority), a chat deleted from the board leaves it.
export let priority = [];

export function setPriority(value) {
  priority = value;
}

// Snoozed chats (2026-11-24, round XXX): sessionId -> { at, until?, on?, pr? } — put away until a time, or an event of its
// own (`on`: `pr` that PR come round to you, `ci` its checks done, `reply` Claude's reply, `mon` its monitors ended),
// whichever comes first. A snoozed chat calls you on nothing (hushOf); your word, a tick, a question or its deletion ends
// it with no mark (wakeWhy).
export let snoozed = {};
// Snoozes that ended by themselves (2026-11-24, round XXX): sessionId -> { at, why }. The chat comes back marked, its
// `at` a word for the list's order (wordAt), with one alert (`back`) — the reply's own when it was Claude's reply.
export let woke = {};
// Chats that wait on somebody (2026-12-23, waits.mjs): sessionId -> its switch and words where they are its own, and what
// its PRs were like as the wait began; and when the board first kept this: a turn ended before it looks at nothing.
export let waits = {};
export let waitsFrom = null;
// What each chat's claude is set to wake for (2026-12-27, wakes-kept.mjs): sessionId -> { jobs, told?, old? }, `told` when it
// was said that no claude runs them any more, `old` for those from before the board kept them (`wakesFrom`), which it asks
// you about (`asked`) till you let them go (`left`).
/** @type {Record<string, import('./wakes-kept.mjs').Kept>} */
export let wakesKept = {};
export let wakesFrom = null;
// The chats that keep going (2026-12-27, keep/keeps.mjs): sessionId -> at what, what each may do alone, its rounds, and
// when it was stopped.
/** @type {Record<string, import('./keep/keeps.mjs').Keep>} */
export let keeps = {};

// Slack (2026-12-24), the board's own words alone, nothing Slack said: `sent` a draft's call -> { at, link }, once sent
// from the board; `lookedAt` when Home's catch-up last looked in full; `seen` a thread's key -> the ts you have seen it up to;
// `told` a chat and its thread -> when its last word there was sent or put away; `away` a draft's call -> when its line
// under the drawer was; `maybe` a draft's call, or a last word's chat and thread -> when a send of it began whose end is
// not known, taken off once it is.
/** @type {{ sent: Record<string, object>, seen: Record<string, string>, told: Record<string, string>,
 *    away: Record<string, string>, maybe: Record<string, string>, lookedAt: string | null }} */
export let slackKept = { sent: {}, seen: {}, told: {}, away: {}, maybe: {}, lookedAt: null };
const SLACK_KEPT_MAX = 200; // of each, the latest

export const PRIORITY_MAX = 200;
export const SNOOZE_MAX_MS = 366 * 86_400_000;
export const SNOOZE_ON = new Set(['pr', 'ci', 'reply', 'mon']);
// Custom projects: id -> { id, name, cwds, createdAt }. A name over one or more folders — multi-repo
// work, an investigation. Folders themselves need no record: they come from the sessions' cwds.
export let projects = {};
// Titles typed on the board: sessionId -> string. Kept here because the board never writes under
// ~/.claude; they beat every title the transcript carries (PR, custom-title, ai-title).
export let titles = {};
// A chat's own look, set on the board (2026-12-11): sessionId -> { color?: '#rrggbb', icon?: one emoji or character, a
// person's `@login` with their GitHub avatar's address in `face`, or '' for none on purpose }. Its colour beats its
// project's wherever the chat is painted, its icon goes before its title (server/looks.mjs). By the chat's id: a /clear
// starts a chat with none, as with a title.
export let chatLooks = {};
// Settings' Icons from titles (2026-12-11, round XXXIV's F5): a chat with no icon of its own wears the one its title's
// words call for (iconHints). Off until turned on.
export let autoIcons = false;

export function setAutoIcons(value) {
  autoIcons = value;
}

// Settings' Search every chat (2026-12-21): whether the board keeps an index of what was said in its chats, for ⇧⌘F
// (server/find/index.mjs); turned off, the index is deleted.
export let findIndex = true;

export function setFindIndex(value) {
  findIndex = value;
}

// Pinned projects, in the order they sit at the top of the column: folder cwds and `c:<id>` keys. A
// `colors` key (board-set project colours, 2026-09-20 only) is ignored and dropped on the next save.
export let pinned = [];

export function setPinned(value) {
  pinned = value;
}

// Projects taken off the board: the same keys the pins use — a folder cwd, or `c:<id>` for a named project.
// The board lists the org's folders as well as its own projects now, so the ⌥⌘N step grew a tail of repos
// nobody works in; ✕ on a row puts its key here and every list the board draws skips it (2026-09-22). Nothing
// is deleted and no chat is touched: the cog hands the row back.
export let hiddenProjects = [];

export function setHiddenProjects(value) {
  hiddenProjects = value;
}

// The environment a chat was started in: sessionId -> the launcher's name (`task production-workload`…). The
// terminal carries it, but only while it runs, and the env outlives the drawer — it is what the chat *is* about
// (2026-09-21, so ⌥⌘O can list oracle's open chats under the environment they belong to). Recorded when the pid
// ties the terminal to its session, kept here because the board never writes under ~/.claude.
export let envs = {};
// System notifications on or off — the cog's switch (2026-09-23). Off, an alert still reaches every page (the unread
// badges, the Dock's count) but goes out `quiet`: nothing posts a banner for it, the app, a browser or osascript here.
export let notificationsOn = true;

export function setNotificationsOn(value) {
  notificationsOn = value;
}

// …and whether the replies that ask nothing are gathered into one banner (2026-12-24, gather.mjs): off at first.
export let gatherOn = false;

export function setGatherOn(value) {
  gatherOn = value;
}

// What the board keeps of your usage (2026-12-01), each off until you turn it on in Settings › Usage: `usage` the plan's
// limits polled over time (and the server polling for them with no page open), `tokens` each reply's four counts and
// its chat, and with it `names` each chat's name, `projects` its folder and project and `model` each reply's model;
// `uses` how often each kind of thing is opened or pressed (server/uses.mjs).
export const TRACKING_KINDS = ['usage', 'tokens', 'names', 'projects', 'model', 'uses'];
export let tracking = Object.fromEntries(TRACKING_KINDS.map(kind => [kind, false]));

// what hangs off the tokens: on only with them
const TOKEN_DETAILS = ['names', 'projects', 'model'];

export function setTracking(value) {
  const on = Object.fromEntries(TRACKING_KINDS.map(kind => [kind, value?.[kind] === true]));

  // the tokens off turn their details off too (2026-12-01): on again, each is off till asked for — a PUT, a page, a
  // state file alike
  if (!on.tokens) for (const kind of TOKEN_DETAILS) on[kind] = false;
  tracking = on;
}

// What is on trial (2026-12-31): parts that may still change or go, each off until you turn it on in Settings ›
// Experimental. `goals`, a goal and its parts; `talk`, the fish's; `pages`, a thing pointed at in a page and a tab shared
// with Claude; `lunch`; `space`. Null: a board from before the switches, or a new one, not looked at yet (trials.mjs).
export const TRIAL_KINDS = ['goals', 'talk', 'pages', 'lunch', 'space', 'kinds'];
/** @type {Record<string, boolean> | null} */
export let trials = null;

export function setTrials(value) {
  trials =
    value && typeof value === 'object'
      ? Object.fromEntries(TRIAL_KINDS.map(kind => [kind, value[kind] === true]))
      : null;
}

export const trialOn = kind => trials?.[kind] === true;

// Whether the plan's usage is asked for at all (2026-12-31): the call goes with Claude Code's own login, read from the
// keychain, so a new board waits for your yes (Settings › Usage, or its first question). One from before the switch has
// had your *Always Allow*, and goes on.
export let planOn = false;

export function setPlanOn(value) {
  planOn = value === true;
}

// When VS Code Web was last opened here, by its day (2026-12-31): its builds are fetched ahead only for who opens it.
export let vswebDay = null;

export function setVswebDay(day) {
  vswebDay = typeof day === 'string' && !Number.isNaN(Date.parse(day)) ? day : null;
}

// How often the board asks Claude for the plan's usage (2026-12-01, Settings › Usage), in minutes: the server's own
// poll, how long an answer is kept for every page, and the graph's gap rule (three of them). Two at the least
// (2026-12-03): the endpoint is Claude Code's own, and every Mac on the board asks it; a state file's 1 reads as 2.
export const USAGE_POLL_CHOICES = [2, 5, 10, 15, 30, 60];
export let usagePollMin = 2;

export function setUsagePoll(minutes) {
  usagePollMin = USAGE_POLL_CHOICES.includes(minutes) ? minutes : 2;
}

/** On, and — for what hangs off the tokens — the tokens on too. */
export const tracked = kind => tracking[kind] === true && (!TOKEN_DETAILS.includes(kind) || tracking.tokens === true);

// Whose move each PR you wrote or reviewed was at, and since when the board has known it: url -> { key, at }
// (2026-09-28). A PR come round to you un-ticks the chats that mention it (isDone), weighed by `at` — kept here so a
// restart does not hand a move the board had already shown back to GitHub's own clock (moveTurn).
export let prTurns = {};
// Each PR's history, its rounds and events (2026-10-15; every PR a chat shows since 2026-10-17 — see prEvents and
// noteRounds): url -> { ev, r, v, older?, seen? }.
export let prLogs = {}; // url -> { ev: [{ id, k, w, a, n?, s?, f?, x?, c? }], r: [{ from, why, let?, end?, how?, them? }], v: changes, older: 1?, seen: a day }
// Keep the Mac awake — the chat header menu's switch (2026-10-08): a `caffeinate -i` of the server's own while it is
// on, and on again after a restart. The lid's setting is the system's and is read from it, never kept here (keepAwake).
export let awakeOn = false;

export function setAwakeOn(value) {
  awakeOn = value;
}

// …and with the lid closed, on Linux alone: there it is an inhibitor of the board's own (server/linux/awake.mjs), held
// again after a restart as the other is, not a setting of the system's.
export let lidOn = false;

export function setLidOn(value) {
  lidOn = value;
}

// The board's own code, kept up to date from its checkout (2026-10-12; see checkUpdate): the switch (off: the new commits
// are said, not taken — 2026-10-13), the last update made (`updated`: {at, from, to, count, parts}), a commit held back
// because it did not start here ({to, why, at}) and the app's last rebuild by the board (`appBuild`: {pid, at, source,
// icon, what, done, ok, why} — 2026-10-14, the update's own `build` before); and what it follows (2026-11-27, `updateChannel`):
// `releases` or `main`, every commit — null, never picked, the server's default (UPDATE_CHANNEL, else releases).
export let autoUpdate = false;
export let updateLast = null;
export let updateHeld = null;
export let appBuild = null;
export let updateChannel = null;

export function setAutoUpdate(value) {
  autoUpdate = value;
}

// The plugins' updates (2026-12-21): the switch that takes a signed one once the board rests (plugin-auto.mjs; off at
// first), and what the last look found past each source's commit, so a restart says it before it has looked again: an
// entry's id → what checkPlugins found, `from` the commit it was weighed at (newsOf).
export let pluginAuto = false;
export let pluginNews = {};

export function setPluginAuto(value) {
  pluginAuto = value;
}

export function setUpdateChannel(value) {
  updateChannel = value;
}

export function setUpdateLast(value) {
  updateLast = value;
}

export function setUpdateHeld(value) {
  updateHeld = value;
}

export function setAppBuild(value) {
  appBuild = value;
}

// The working trees the board made for a branch (2026-10-13; ensureWorktree): path -> { repo (its main tree), branch
// (null: detached), pr, prState (its PR's state as it was made, then as the sweep last saw it open — 2026-10-14), head
// (the commit it was made at), linked (node_modules a link of ours, until 2026-12-31), at }. Only these are ever removed, and only by
// sweepWorktrees.
export let worktreesMade = {};
export let keyEnforced = false; // the board's key required of every ask (2026-10-16; see keyWant): once on, for good

export function setKeyEnforced(value) {
  keyEnforced = value;
}

export let jiraTokenSite = null; // the Jira site the kept token was saved for (2026-11-06; jiraToken)

export function setJiraTokenSite(value) {
  jiraTokenSite = value;
}

// The chat (2026-10-17; see chatTick): `owner/repo#room` -> the newest message shown there — after it, someone else's are
// unread; and the chat repos whose GitHub mails were turned off (chatBoot), once each.
export let chatSeen = {};
export let chatQuiet = [];
// Chats tied by a hand of yours (2026-10-31; see addLink): [{ k, from, to, at }] — `merge`, a chat merged into a new one;
// `fold`, one folded into another; `branch`, a chat's copy (from the chat, to its copy). Claude Code keeps no such record
// (a fork's transcript names no origin), and the board never writes under ~/.claude, so the board keeps it.
export let chatLinks = [];

export function setChatLinks(value) {
  chatLinks = value;
}

// Lunch (2026-10-18; see lunchTick): the day's menus and what you did about lunch — Going, In 15 min, back.
export let lunchDay = {
  day: null,
  menus: {},
  went: 0,
  snooze: 0,
  back: 0,
  alerted: 0,
  looked: [],
  slacked: [],
  readAt: 0,
};

export function setLunchDay(value) {
  lunchDay = value;
}

const LOCK_FILE = `${STATE_FILE}.lock`; // the port of the server that holds it
const O_EXLOCK = 0x20; // macOS's: locked as it is opened, until the process that did is gone
const LOCK_TRIES = 10;

/** LOCK_FILE open and held, or a throw, EAGAIN while another has it. Linux has no such flag, and Node no flock(2): the
 *  tool of its name locks the file as this process has it open, so the lock stays when the tool is gone. */
function openLocked() {
  const flags = constants.O_RDWR | constants.O_CREAT | constants.O_NONBLOCK;

  if (!IS_LINUX) return openSync(LOCK_FILE, flags | O_EXLOCK, 0o600);
  const flock = findBin('flock', 'two servers on one state file would not be told apart');
  const fd = openSync(LOCK_FILE, flags, 0o600);

  if (!flock) return fd;

  const { status, error } = spawnSync(flock, ['-xn', '3'], {
    stdio: ['ignore', 'ignore', 'ignore', fd],
    timeout: 5000,
  });

  if (!status && !error) return fd;
  closeSync(fd);
  throw error || Object.assign(new Error(`flock: exit ${status}`), { code: status === 1 ? 'EAGAIN' : 'ENOLCK' });
}

/** The state file is one server's. The port keeps two apart only where both want the same one: a second on another saved
 *  the whole file as it had read it, over every tick and pin the first had kept since. One just ended is waited out. */
export async function holdState() {
  for (let tries = 1; ; tries++) {
    try {
      const fd = openLocked();

      ftruncateSync(fd);
      writeSync(fd, String(PORT)); // and left open: closed, it would hold nothing
      return;
    } catch (error) {
      if (error.code !== 'EAGAIN') {
        console.error(`[peixairada] the state file could not be locked — ${error.message}`); // a disk with no locks
        return;
      }

      if (tries === LOCK_TRIES) {
        throw new Error(
          `the board on port ${readFileSync(LOCK_FILE, 'utf8')} keeps its state in ${STATE_FILE} — give this one a STATE_FILE of its own`,
          { cause: error },
        );
      }
    }

    await new Promise(resolve => setTimeout(resolve, 300));
  }
}

// The state file is read once the port is ours (2026-10-14; at import before): a server that waited behind another for
// the port — the agent behind the app's own, an `npm start` beside the agent — booted on the copy it had read at its
// start and saved it over everything the live one had kept meanwhile. Imported (the tests), the module reads nothing and
// saves nothing: six test files import it with no STATE_FILE of their own, and read this Mac's real files.
let stateRead = false;

// A state file that did not read (2026-12-31), as every page's bar says it: `{ file, unread: true }`, left as it is while
// nothing is saved over it; or `{ file, at }`, one that did not parse, where it was set aside. That one is in the new
// state file till you put it away or the file is gone: what the switches off delete waits, the switches not being yours.
/** @type {{ file: string, unread?: boolean, at?: string } | null} */
export let lostState = null;

// The file's keys this version does not know, a newer one's, are written back as they were (2026-12-31): going back a
// version loses none of them, so **a key whose shape changes gets a new name**. Not the names of old, which no version
// reads any more: one that goes is added here.
const RETIRED_KEYS = ['autoUpdate', 'config', 'lunchIds', 'peacockMoved', 'pins'];
let othersKeys = {};

/** What a save writes: this version's own keys, then the file's others. */
function withOthers(own) {
  for (const key of Object.keys(own)) delete othersKeys[key];
  return { ...own, ...othersKeys };
}

export function setLostState(value) {
  lostState = value;
}

export function loadState() {
  const { value: st, unread, bad, why } = readKept(STATE_FILE);

  if (unread) {
    if (!lostState?.unread) {
      console.error(
        `[peixairada] the state file could not be read (${why}) — left as it is, and nothing saved over it`,
      );
    }

    lostState = { file: STATE_FILE, unread };
  } else if (bad) {
    lostState = { file: bad, at: new Date().toISOString() };
    console.error(`[peixairada] the state file does not read (${why}) — kept as ${bad}, starting afresh`);
  } else lostState = st?.lost && existsSync(String(st.lost.file)) ? { file: st.lost.file, at: st.lost.at } : null;

  othersKeys = { ...st };
  for (const key of [...RETIRED_KEYS, 'lost']) delete othersKeys[key];

  if (st) {
    if (st.board !== PKG.version) keepBefore(PKG.version); // none before 1.0

    doneMarks = st.done || {}; // files from before 2026-09-19 also carry a `pins` key — ignored, gone on the next save
    forGoodMarks = st.forGood && typeof st.forGood === 'object' ? st.forGood : {};
    removedMarks = st.removed && typeof st.removed === 'object' ? st.removed : {};
    unlinked = st.unlinked && typeof st.unlinked === 'object' ? st.unlinked : {};
    prHomes = st.prHomes && typeof st.prHomes === 'object' ? st.prHomes : {};
    seen = st.seen && typeof st.seen === 'object' ? st.seen : {};
    seenSince = typeof st.seenSince === 'string' ? st.seenSince : null;
    driftAcks = st.driftAcks && typeof st.driftAcks === 'object' ? st.driftAcks : {};
    mutedChats = st.mutedChats && typeof st.mutedChats === 'object' ? st.mutedChats : {};
    favChats = st.favChats && typeof st.favChats === 'object' ? st.favChats : {};

    priority = Array.isArray(st.priority)
      ? [...new Set(st.priority.filter(id => typeof id === 'string' && /^[\w-]+$/.test(id)))].slice(0, PRIORITY_MAX)
      : [];

    snoozed = Object.fromEntries(
      Object.entries(st.snoozed && typeof st.snoozed === 'object' ? st.snoozed : {}).filter(
        ([, snooze]) => typeof snooze?.at === 'string',
      ),
    );

    woke = Object.fromEntries(
      Object.entries(st.woke && typeof st.woke === 'object' ? st.woke : {}).filter(
        ([, woken]) => typeof woken?.at === 'string',
      ),
    );

    waits = st.waits && typeof st.waits === 'object' ? st.waits : {};
    waitsFrom = typeof st.waitsFrom === 'string' ? st.waitsFrom : null;

    wakesKept = Object.fromEntries(
      Object.entries(st.wakes && typeof st.wakes === 'object' ? st.wakes : {}).filter(
        ([, kept]) => Array.isArray(kept?.jobs) && kept.jobs.length && kept.jobs.every(job => job?.key && job.at > 0),
      ),
    );

    wakesFrom = typeof st.wakesFrom === 'string' ? st.wakesFrom : null;

    keeps = Object.fromEntries(
      Object.entries(st.keeps && typeof st.keeps === 'object' ? st.keeps : {}).filter(
        ([, keep]) => Array.isArray(keep?.repos) && Array.isArray(keep.rounds) && keep.at && keep.known,
      ),
    );

    const kept = st.slack && typeof st.slack === 'object' ? st.slack : {};

    slackKept = {
      sent: kept.sent && typeof kept.sent === 'object' ? kept.sent : {},
      seen: kept.seen && typeof kept.seen === 'object' ? kept.seen : {},
      told: kept.told && typeof kept.told === 'object' ? kept.told : {},
      away: kept.away && typeof kept.away === 'object' ? kept.away : {},
      maybe: kept.maybe && typeof kept.maybe === 'object' ? kept.maybe : {},
      lookedAt: typeof kept.lookedAt === 'string' ? kept.lookedAt : null,
    };

    // one with no name or folders stopped the boot (2026-12-31)
    projects = Object.fromEntries(
      Object.entries(st.projects && typeof st.projects === 'object' ? st.projects : {}).filter(
        ([, project]) =>
          typeof project?.name === 'string' &&
          Array.isArray(project.cwds) &&
          project.cwds.every(cwd => typeof cwd === 'string'),
      ),
    );

    titles = st.titles || {};
    chatLooks = st.chatLooks && typeof st.chatLooks === 'object' ? st.chatLooks : {};
    autoIcons = st.autoIcons === true;
    findIndex = st.findIndex !== false;
    pinned = Array.isArray(st.pinned) ? st.pinned.filter(key => typeof key === 'string') : [];
    hiddenProjects = Array.isArray(st.hidden) ? st.hidden.filter(key => typeof key === 'string') : [];
    envs = st.envs || {};
    notificationsOn = st.notifications !== false;
    gatherOn = st.gather === true;
    setTrials(st.trials);
    setTracking(st.tracking);
    setPlanOn(st.plan !== false);
    setVswebDay(st.vswebDay);
    setUsagePoll(st.usagePoll);
    prTurns = st.prTurns && typeof st.prTurns === 'object' ? st.prTurns : {};
    prLogs = st.prLogs && typeof st.prLogs === 'object' ? st.prLogs : {};
    awakeOn = st.awake === true;
    lidOn = st.lid === true;
    autoUpdate = st.selfUpdate === true; // files from 2026-10-12 carry `autoUpdate`, the old default's true written on every save — ignored, gone on the next one
    updateLast = st.updated && typeof st.updated === 'object' ? st.updated : null;
    updateHeld = st.updateHeld && typeof st.updateHeld === 'object' ? st.updateHeld : null;
    appBuild = st.appBuild && typeof st.appBuild === 'object' ? st.appBuild : null;
    updateChannel = ['releases', 'main'].includes(st.updateChannel) ? st.updateChannel : null;
    pluginAuto = st.pluginAuto === true;
    pluginNews = st.pluginNews && typeof st.pluginNews === 'object' ? st.pluginNews : {};
    worktreesMade = st.worktrees && typeof st.worktrees === 'object' ? st.worktrees : {};
    keyEnforced = st.keyEnforced === true;
    jiraTokenSite = typeof st.jiraTokenSite === 'string' ? st.jiraTokenSite : null;
    chatSeen = st.chatSeen && typeof st.chatSeen === 'object' ? st.chatSeen : {};
    chatQuiet = Array.isArray(st.chatQuiet) ? st.chatQuiet.filter(repo => typeof repo === 'string') : [];

    chatLinks = Array.isArray(st.links)
      ? st.links.filter(link => LINK_KINDS.has(link?.k) && typeof link.from === 'string' && typeof link.to === 'string')
      : [];

    setLinkIdx(null);

    // A chat folded into another is done for good (2026-12-10): its work, PRs and all, goes on there. One folded before
    // was ticked plainly, and a move on one of its PRs brought it back: the fold's own tick (a minute of the tie at most)
    // is made one for good. A tick of yours later is yours, as it was given.
    for (const link of chatLinks) {
      const tick = Date.parse(doneMarks[link.from]) - Date.parse(link.at);

      if (link.k === 'fold' && tick >= 0 && tick < 60_000) forGoodMarks[link.from] = doneMarks[link.from];
    }

    if (st.lunch && typeof st.lunch === 'object' && typeof st.lunch.day === 'string') {
      lunchDay = {
        ...lunchDay,
        ...st.lunch,
        menus: st.lunch.menus && typeof st.lunch.menus === 'object' ? st.lunch.menus : {},
      };
    }
  }

  waitsFrom ??= new Date().toISOString();
  wakesFrom ??= new Date().toISOString();
  stateRead = !unread;
  if (bad) saveState(); // what became of it is kept at once: a boot ended here would find no file, and no word of one
}

/** One of Slack's kept, the latest last. @param {'sent' | 'seen' | 'told' | 'away' | 'maybe'} what */
export function keepSlack(what, key, value) {
  const kept = slackKept[what];

  delete kept[key];
  kept[key] = value;
  const keys = Object.keys(kept);

  for (const old of keys.slice(0, Math.max(0, keys.length - SLACK_KEPT_MAX))) delete kept[old];
  saveState();
}

export function dropSlack(what, key) {
  delete slackKept[what][key];
  saveState();
}

const SAVE_AGAIN_MS = Number(process.env.SAVE_AGAIN_MS || 60_000);

const SAVE_WHY = {
  ENOSPC: 'the disk is full',
  EACCES: 'its folder can’t be written',
  EPERM: 'its folder can’t be written',
  EROFS: 'its folder can’t be written',
};

let saveTimer = null;

export let unsaved = null; // why what you decide is in this process alone, while the state file takes no save

/** How a save went. A route answers for what it changed, not for the disk: while saves fail every page's bar says so, and
 *  one is tried again each minute, so what was ticked meanwhile is kept as soon as it can be. */
function saveEnded(error = null) {
  const why = error && (SAVE_WHY[error.code] || error.message);

  clearTimeout(saveTimer);
  saveTimer = error ? setTimeout(saveState, SAVE_AGAIN_MS).unref() : null;
  if (why === unsaved) return;
  unsaved = why;
  if (error) console.error('[peixairada] could not save state', error.message);
  else console.log('[peixairada] the state is saved again');
  broadcast('unsaved', { why });
}

/** @type {WeakMap<object[], { v: number, text: string }>} */
const eventTexts = new WeakMap(); // a ledger's events → their JSON as of its count, which moves with them (bumpLog)

/** A ledger's JSON, its events' made again only once they changed: nearly all of the file is theirs, and every save
 *  writes the whole of it. The rounds and the rest are read each time: a round let go twice in a second moves no count. */
function logText(log) {
  if (!Array.isArray(log?.ev)) return JSON.stringify(log);
  const { ev, ...rest } = log;
  let made = eventTexts.get(ev);

  if (!made || made.v !== log.v) {
    made = { v: log.v, text: JSON.stringify(ev) };
    eventTexts.set(ev, made);
  }

  const others = JSON.stringify(rest).slice(1);

  return `{"ev":${made.text}${others === '}' ? '' : ','}${others}`;
}

/** Written beside itself and renamed over (2026-10-03; in place before): a full disk or a kill mid-write left a
 *  truncated file, which the next boot read as no state at all. */
export function saveState() {
  if (!stateRead) return; // never over a file this process has not read: an import, a boot still waiting for the port

  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true });
    const tmp = `${STATE_FILE}.${process.pid}.tmp`;

    const body = JSON.stringify(
      withOthers({
        board: PKG.version, // who kept it last (last-version.mjs)
        done: doneMarks,
        forGood: forGoodMarks,
        removed: removedMarks,
        unlinked,
        prHomes,
        seen,
        seenSince,
        driftAcks,
        mutedChats,
        favChats,
        priority,
        snoozed,
        woke,
        waits,
        waitsFrom,
        wakes: wakesKept,
        wakesFrom,
        keeps,
        slack: slackKept,
        projects,
        titles,
        chatLooks,
        autoIcons,
        findIndex,
        pinned,
        hidden: hiddenProjects,
        envs,
        notifications: notificationsOn,
        gather: gatherOn,
        trials,
        tracking,
        plan: planOn,
        vswebDay,
        usagePoll: usagePollMin,
        prTurns,
        prLogs: {},
        awake: awakeOn,
        lid: lidOn || undefined, // no key of a Mac's, where the setting is the system's
        selfUpdate: autoUpdate,
        updated: updateLast,
        updateHeld,
        appBuild,
        updateChannel,
        pluginAuto,
        pluginNews,
        worktrees: worktreesMade,
        keyEnforced,
        jiraTokenSite,
        chatSeen,
        chatQuiet,
        links: chatLinks,
        lunch: lunchDay,
        ...(lostState && { lost: lostState }),
      }),
      null,
      1,
    );

    // a PR's ledger on one line (2026-10-17): up to LOG_EV_MAX events each, a quarter fewer bytes than laid out
    const logs = Object.entries(prLogs).map(([url, log]) => `  ${JSON.stringify(url)}: ${logText(log)}`);

    writeFileSync(
      tmp,
      logs.length ? body.replace('\n "prLogs": {},', () => `\n "prLogs": {\n${logs.join(',\n')}\n },`) : body,
      { mode: 0o600 },
    );

    renameSync(tmp, STATE_FILE);
    saveEnded();
  } catch (error) {
    saveEnded(error);
  }
}

// A tick lasts until something newer happens in the chat — or on one of its PRs, once that PR has come round to you
// (a push since your review, a reply, a review on yours: prTurn), which is what a tick after a review waits for. Not
// a tick for good: its PRs are forgotten. Nor a PR whose home is another chat (2026-12-14, `pr.home`, prs/ties.mjs):
// its move is said there.
const forGood = session => !!doneMarks[session.id] && forGoodMarks[session.id] === doneMarks[session.id];

/** A PR's move is this chat's to hear: at your move, and the chat its home. */
export const callsChat = pr => !!pr.turn?.you && !!pr.home && !pr.held; // held: the board looks at it first (waits.mjs)

export const isDone = session => {
  const at = doneMarks[session.id];

  return (
    !!at &&
    at >= (session.lastActivity || '') &&
    (forGood(session) || session.prs.every(pr => !callsChat(pr) || at >= pr.turn.movedAt))
  );
};

/** Done for good, and still done: its PRs move nothing of the chat's. */
export const forgotten = session => forGood(session) && isDone(session);
/** Deleted from the board, and it stands: a word in it ends that, as any tick's, and so does a claude started on it. */
export const removing = new Set(); // the chats whose claudes are being ended, or will be once a delete's hold is over
export const removeHolds = new Map(); // chat → the delete that can still be taken back: its timer, the marks it had before
export const doneHolds = new Map(); // chat → the timer of a tick whose ending is held back
/** Ticked or deleted, and it can be taken back still: what goes with that goes once it stands (2026-12-31). */
export const inHold = id => doneHolds.has(id) || removeHolds.has(id);
export const isRemoved = session =>
  !!removedMarks[session.id] &&
  removedMarks[session.id] === doneMarks[session.id] &&
  (removing.has(session.id) || (isDone(session) && !session.alive)); // what its claude writes till it ends is no word

export const markRemoved = session => {
  doneMarks[session.id] = forGoodMarks[session.id] = removedMarks[session.id] = new Date().toISOString();
};

/** A delete's hold let go, the delete standing or not: what it kept, if there was one. */
export function dropRemoveHold(id) {
  const held = removeHolds.get(id);

  clearTimeout(held?.timer);
  removeHolds.delete(id);
  return held;
}

export function putBackOnBoard(session) {
  dropRemoveHold(session.id);
  removing.delete(session.id);
  delete doneMarks[session.id];
  delete forGoodMarks[session.id];
  delete removedMarks[session.id];
  saveState();
  schedulePush(session);
}

/** The top-priority slot, and snoozes and marks, of chats the board no longer has; true when any went. */
export function pruneChatMarks() {
  const here = priority.filter(id => sessions.has(id));
  let gone = here.length < priority.length;

  priority = here;

  for (const marks of [snoozed, woke, waits, wakesKept, keeps]) {
    for (const id of Object.keys(marks)) {
      if (sessions.has(id)) continue;
      delete marks[id];
      gone = true;
    }
  }

  return gone;
}

/** A /clear or /resume in the same claude: the chat it left had a top-priority slot, the chat it went on in takes it. */
export function carryPriority(from, to) {
  const index = priority.indexOf(from.id);

  if (index < 0 || priority.includes(to.id)) return;
  priority = priority.with(index, to.id);
  saveState();
  broadcast('priority', { priority });
}
