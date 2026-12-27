// Slack in the chat itself (2026-12-27). A drawer's terminal covers the board's transcript, and only Claude Code draws in
// it: so the claude of each drawer is given a plugin (lib/claude-mod, `--plugin-dir`), which draws the threads it read and
// the messages it drafted in its own chat, with Slack on. The plugin runs from a copy beside the state file, for
// Claude Code writes its types into the folder it loads, and follows it as it changes: a chat that runs has a new version
// at the server's next start. Nothing goes under ~/.claude, and a claude not of the board's has none of it.
// With Slack off it draws nothing, and is given all the same (2026-12-28): its first ask is how the board knows that a
// launcher handed its flags on, the gate among them (proveMod).
//
// Two ways, one wire: the plugin asks for its chat's news and is held until there is some (`chatNews`: what became of its
// drafts, a press on a Slack link in its terminal), and it asks for a send as the page does. An ask that stands is how the
// board knows the plugin is there (`term.inChat`): the line under the drawer goes, and a press on a link is the chat's.
import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { execFileP, ROOT, STATE_FILE } from '../env.mjs';
import { IS_LINUX } from '../../lib/platform.mjs';
import { boardUrl, KEY_FILE, privateDir } from '../key.mjs';
import { broadcast, overhear, schedulePush } from '../sse.mjs';
import { sessions } from '../state.mjs';
import { outSummary } from '../plugins.mjs';
import { terms } from '../terminals/terms.mjs';
import { toolsLent } from '../plugin-tools.mjs';
import { underNews, underTold } from '../terminals/under.mjs';
import { cardsFor, cardsNews, cardsTold, rowsHeard } from './cards.mjs';
import { draftsSaid } from './drafts.mjs';
import { slackLinks } from './read.mjs';
import { askThings, thingsFrom, thingsSaid, waitedFor } from './things.mjs';
import { slackOn } from './threads.mjs';

const SOURCE = join(ROOT, 'lib', 'claude-mod');
const LAID = join(dirname(STATE_FILE), 'claude-mod');
const OLDEST = [2, 1, 358]; // the Claude Code it was made on: an older one may know no such plugin
const HOLD_MS = 5 * 60_000; // an ask with nothing to hear is answered all the same
const GONE_MS = 40_000; // with no ask that long the plugin is not there: it was not loaded, or its claude is stuck
const PROOF_MS = Number(process.env.MOD_PROOF_MS || GONE_MS); // …and a launcher's that never asked was handed nothing
const GIVE_MAX = 20_000; // characters, as the page's own sheet
const THING_MS = 700; // between two looks at whether GitHub or Jira has answered
const THING_LOOKS = 40;
const TOOLS_MS = 300;
const SHOWN_MS = 1500; // what a press waits for the chat to say it shows the thread

const versions = new Map(); // a claude's file → its version, or null
const waiting = new Map(); // a drawer's id → the ask of its plugin that stands: {res, seen, timer}
const pressed = new Map(); // a drawer's id → the press its plugin has not heard yet
const asks = new Map(); // a press → what hears whether it shows

const FILES = ['.claude-plugin/plugin.json', 'hooks/hooks.json'];

/** Write a file of the copy if it says otherwise: written beside itself and renamed, for a claude may be reading it. */
function put(file, text) {
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.new`, text, { mode: 0o600 });
  renameSync(`${file}.new`, file);
}

/** The key it names, as a Linux's keyboard has it. */
const words = text => (IS_LINUX ? text.replaceAll('⌥-click', 'Alt-click') : text);

/** The copy as this server's code has it, and beside it the board's address, whether Slack is on and the tools its plugins
 *  lend, for a chat that has not heard of it yet: its first prompt has them. Its folder. */
export function layMod() {
  privateDir(LAID);
  const dir = join(LAID, 'peixairada');
  const scripts = readdirSync(join(SOURCE, 'hooks')).filter(name => name.endsWith('.mjs'));

  const board = { url: boardUrl(), keyFile: KEY_FILE, slack: slackOn(), tools: toolsLent() };

  put(join(LAID, 'board.json'), JSON.stringify(board));

  for (const file of [...scripts.map(name => `hooks/${name}`), ...FILES]) {
    put(join(dir, file), words(readFileSync(join(SOURCE, file), 'utf8')));
  }

  for (const name of readdirSync(join(dir, 'hooks'))) {
    if (name.endsWith('.mjs') && !scripts.includes(name)) rmSync(join(dir, 'hooks', name), { force: true });
  }

  return dir;
}

/** Which Claude Code a binary is, `[2, 1, 358]`: off its path, where the installer has it, else by asking it. */
async function versionOf(bin) {
  let real;
  let key;

  try {
    real = realpathSync(bin);
    key = `${real} ${statSync(real).mtimeMs}`; // npm updates it in place
  } catch {
    return null; // not there: the spawn says so
  }

  if (!versions.has(key)) {
    const inPath = /\/claude(?:-code)?(?:\/versions)?\/(\d+)\.(\d+)\.(\d+)(?=\/|$)/.exec(real);

    const said =
      inPath ||
      /^(\d+)\.(\d+)\.(\d+)/.exec(
        await execFileP(real, ['--version'], { timeout: 5000 }).then(
          ({ stdout }) => stdout,
          () => '', // no version said: too old to know of, or not claude's
        ),
      );

    versions.set(key, said ? said.slice(1, 4).map(Number) : null);
  }

  return versions.get(key);
}

const newEnough = version => {
  const at = version ? version.findIndex((part, index) => part !== OLDEST[index]) : -2;

  return at === -1 || (at >= 0 && version[at] > OLDEST[at]);
};

/** What a claude the board starts is given for it: nothing for one too old for it. `bin` is claude's own, never the
 *  launcher's that starts it. */
export async function modArgs(bin) {
  if (!bin || !newEnough(await versionOf(bin))) return [];

  try {
    return ['--plugin-dir', layMod()];
  } catch (error) {
    console.error(`[peixairada] the board's plugin is not in the chat: ${error.message}`); // the chat starts without it
    return [];
  }
}

/** The copy brought to this server's code, for the claudes that run it from before. */
export function refreshMod() {
  if (![...terms.values()].some(term => term.mod && term.exited === null)) return;

  try {
    layMod();
  } catch (error) {
    console.error(`[peixairada] the board's plugin stays as it was: ${error.message}`); // the last copy runs on
  }
}

// ---- whether a drawer's claude has it ----

function setInChat(term, on) {
  clearTimeout(term.inChatTimer);
  if (!on || !waiting.has(term.id)) term.inChatTimer = on ? setTimeout(() => setInChat(term, false), GONE_MS) : null;
  term.inChatTimer?.unref();
  if (!!term.inChat === on) return;
  term.inChat = on;
  const session = sessions.get(term.sessionId);

  if (session) schedulePush(session); // its summary has the drawer's
}

/** A drawer started with the plugin, or adopted: taken to have it till it has not asked for a while. */
export const expectMod = term => {
  if (term.mod && term.exited === null) setInChat(term, true);
};

/** A launcher's claude is up: its plugin asks at once, if the flags reached it. One that never does has neither the
 *  plugin nor the gate that went with it, whatever the Taskfile seemed to say. */
export function proveMod(term) {
  if (!term.task || !term.mod || term.modHeard) return;
  clearTimeout(term.proof);

  term.proof = setTimeout(() => {
    if (term.modHeard || term.exited !== null) return;
    Object.assign(term, { mod: false, gate: false });
    setInChat(term, false);
    console.error(`[peixairada] terminal ${term.id}: task ${term.task} did not hand the board's gate on to its claude`);
    const session = sessions.get(term.sessionId);

    if (session) schedulePush(session);
  }, PROOF_MS);

  term.proof.unref();
}

// ---- the news ----

function newsOf(term) {
  const session = sessions.get(term.sessionId);
  const on = slackOn();
  const bag = session?.slack;
  const link = bag && (bag.from || bag.links.at(-1));
  const drafts = ((on && session && draftsSaid(session)) || []).filter(draft => !draft.own);

  const news = {
    on,
    ws: link?.ws || null,
    dark: term.dark ?? null,
    things: on && term.things ? thingsSaid(term.things, session && outSummary(session)) : null, // null: not told of any, or not since this server began
    cards: cardsNews(term),
    tools: toolsLent(),
    under: underNews(term), // not Slack's: rows under a block of a reply
    drafts: drafts.map(({ words: _words, title: _title, ...draft }) => draft),
  };

  return { seen: createHash('sha256').update(JSON.stringify(news)).digest('hex').slice(0, 16), ...news };
}

function answer(term, news) {
  const ask = waiting.get(term.id);

  if (!ask) return;
  waiting.delete(term.id);
  clearTimeout(ask.timer);
  const press = pressed.get(term.id) || null;

  pressed.delete(term.id);
  ask.res.writeHead(200, { 'content-type': 'application/json' });
  ask.res.end(JSON.stringify({ ...news, ask: press }));
  setInChat(term, true); // …until it asks again
}

/** The ask that stands is answered once there is something to say. */
function look(term) {
  const ask = waiting.get(term.id);

  if (!ask) return;
  const news = newsOf(term);

  if (news.seen !== ask.seen || pressed.has(term.id)) answer(term, news);
}

/** A drawer's plugin asks for its chat's news: held till there is some past what it has seen. False: no such drawer. */
export function chatNews(id, seen, res) {
  const term = terms.get(id);

  if (!term || term.exited !== null) return false;

  if (term.task && !term.mod) Object.assign(term, { mod: true, gate: true }); // late, on a Mac under load: it is there

  // an ask of before, its plugin loaded anew since: that one is to ask no more, or the two would answer each other
  const before = waiting.get(id);

  if (before) {
    clearTimeout(before.timer);
    waiting.delete(id);
    before.res.writeHead(410, { 'content-type': 'application/json' });
    before.res.end(JSON.stringify({ error: 'another plugin asks for this chat' }));
  }

  overhear.add(heard); // the first ask of all
  term.modHeard = true;

  const ask = { res, seen, timer: setTimeout(() => answer(term, newsOf(term)), HOLD_MS) };

  ask.timer.unref();
  waiting.set(id, ask);

  res.on('close', () => {
    if (waiting.get(id) !== ask) return;
    clearTimeout(ask.timer);
    waiting.delete(id);
    setInChat(term, !!term.inChat);
  });

  setInChat(term, true);
  if (term.things && slackOn()) followThings(term);
  else look(term);
  return true;
}

/** The look of the page a drawer is shown in: its cards are drawn in it, by the page itself where it says so (cards.mjs);
 *  and `keeps`, the rows it needs on the ground of that look, in the same news: the chat is drawn again once. */
export function wears(term, ws, { dark, cards, keeps = null }) {
  term.dark = dark === true;
  cardsFor(term, ws, cards === true);
  if (keeps) underTold(term, ws, keeps);
  look(term);
}

/** The rows that page's own cards need. */
export function needsRows(term, rows) {
  rowsHeard(term, rows);
  look(term);
}

/** The rows a page needs under blocks of its replies. */
export function keepsRows(term, ws, keeps) {
  underTold(term, ws, keeps);
  look(term);
}

/** What a drawer's plugin has on its cards, for the page's own. */
export function noteCards(id, cards) {
  const term = terms.get(id);

  if (!term || term.exited !== null) return false;
  cardsTold(term, cards);
  return true;
}

/** What a drawer's threads name, as its plugin says it: asked about, and said in its news once known. */
export function noteThings(id, said) {
  const term = terms.get(id);

  if (!term || term.exited !== null) return false;
  term.things = thingsFrom(said);
  followThings(term);
  return true;
}

function followThings(term, looks = 0) {
  if (!looks) askThings(term.things);
  clearTimeout(term.thingsTimer);
  look(term);
  if (looks >= THING_LOOKS || term.exited !== null || !waitedFor(term.things)) return;
  term.thingsTimer = setTimeout(() => followThings(term, looks + 1), THING_MS);
  term.thingsTimer.unref();
}

/** Slack was switched, or its place: every chat's plugin hears of it. */
export const inChatLook = () => {
  for (const id of waiting.keys()) look(terms.get(id));
};

let newsTimer = null;

/** The tools plugins lend changed (plugin-tools.mjs): told once those of a start are all said. */
export function newsAgain() {
  clearTimeout(newsTimer);

  newsTimer = setTimeout(() => {
    refreshMod(); // for a chat started, or a claude started again, before it hears
    inChatLook();
  }, TOOLS_MS);

  newsTimer.unref();
}

function heard(event, data) {
  if (event !== 'session' && event !== 'terminal') return;

  for (const id of waiting.keys()) {
    const term = terms.get(id);

    if (term && (event === 'terminal' ? data.id === id : data.id === term.sessionId)) look(term);
  }
}

// ---- a press on a link ----

/** A Slack link pressed in a chat's terminal: whether the chat shows its thread, which it says itself. */
export function showInChat(session, url) {
  const [link] = slackLinks(url);
  const term = [...terms.values()].find(one => one.sessionId === session.id && one.inChat && one.exited === null);

  if (!link || !term) return Promise.resolve(false);
  const id = randomUUID();

  return new Promise(resolve => {
    const done = shown => {
      clearTimeout(timer);
      asks.delete(id);
      if (pressed.get(term.id)?.id === id) pressed.delete(term.id);
      resolve(shown);
    };

    const timer = setTimeout(() => done(false), SHOWN_MS);

    asks.set(id, done);
    pressed.set(term.id, { id, key: link.key, channel: link.channel, thread: link.thread });
    look(term);
  });
}

export function shownInChat(id, shown) {
  const done = asks.get(id);

  done?.(shown);
  return !!done;
}

/** A message of a thread, given to the chat's Claude from its card: the page shows the words whole, and types them unsent
 *  at your press (chat/give.js). */
export function giveFromChat(id, title, text) {
  const chat = terms.get(id)?.sessionId;

  if (!chat || !text.trim()) return false;
  broadcast('slackGive', { chat, title: title.slice(0, 80), text: text.slice(0, GIVE_MAX) });
  return true;
}

/** …and its Open in Slack: the page the press was made in opens it, as any Slack link. */
export function openBeside(id, url) {
  const [link] = slackLinks(url);
  const chat = terms.get(id)?.sessionId;
  const session = sessions.get(chat);
  const drafts = (session && draftsSaid(session)) || []; // where one stands is a conversation, no message in it

  if (!chat || !(link || drafts.some(draft => draft.url === url))) return false;
  broadcast('slackOpen', { chat, url: link?.url || url });
  return true;
}
