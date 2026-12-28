// Your one lasting talk with the fish (2026-12-24): kept in the board's database till you start over, its last SENT
// messages going to Claude with each question. A question asks Claude once, through the board's reader (runReader: no
// tool, no MCP server, none of your settings). What it would have done is words in the talk, and nothing sends them but
// your press. An answer comes in whether the box is open or not.
import { randomUUID } from 'node:crypto';
import { keepValue, keptValue, scrubDb } from '../db.mjs';
import { SCRATCH_DIR } from '../env.mjs';
import { isDir } from '../folders.mjs';
import { placeholder } from '../links.mjs';
import { runReader } from '../lunch.mjs';
import { deskRows } from '../prs/desk.mjs';
import { projectDir, sortedSummaries } from '../sessions.mjs';
import { sessions } from '../state.mjs';
import { cannotSay, sayTo } from '../terminals/say.mjs';
import { spawnTerm } from '../terminals/spawn.mjs';
import { planUsage } from '../usage.mjs';
import { answerOf, askWords, boardWords, folderNames, isCommand, onList, SCHEMA } from './brief.mjs';
import { tell } from './waits.mjs';

const TALK = 'fish:talk';
const SENT = 30;
const KEPT = 300;
const ASK_MAX = 4000;
const MODEL = 'sonnet';
const UNDO_MS = 10_000;
const TRIES = 3; // at reaching the API, some two seconds

/** @type {any[] | null} */
let said = null;
let asking = false;
let stopper = new AbortController(); // …of the question out
let answering = Promise.resolve();
let mark = 1;
let wiped = null; // { said, timer }: a talk started over, while it can be taken back
const going = new Set(); // the proposals on their way

function talk() {
  if (said) return said;

  try {
    said = JSON.parse(keptValue(TALK)?.value || '[]');
  } catch (error) {
    console.error(`[peixairada] the fish's talk could not be read: ${error.message}`);
    said = [];
  }

  // the board went down with a question out
  if (said.at(-1)?.role === 'user') {
    add('fish', { text: 'The board restarted before I could answer. Ask me again.', bad: true });
  }

  return said;
}

const add = (role, more) => {
  said.push({ id: randomUUID().slice(0, 8), role, at: new Date().toISOString(), ...more });
  said = said.slice(-KEPT);
};

function changed() {
  try {
    keepValue(TALK, JSON.stringify(said));
  } catch (error) {
    console.error(`[peixairada] the fish's talk could not be kept: ${error.message}`); // it goes on; lost at a restart
  }

  mark++;
  tell();
}

/** What a page needs to know of it to read it again; `failed`: the last question has no answer. */
export const talkMark = () => ({ v: mark, asking, failed: !asking && !!talk().at(-1)?.bad });

export const talkSaid = () => ({ said: talk(), v: mark, asking, undo: !!wiped });

/** The folders a new chat could start in: those the chats on the board work in, each by the name that tells it apart. */
const foldersOf = (chats, names) => {
  const out = new Map();

  for (const chat of chats) {
    const cwd = chat.cwd && projectDir(chat.cwd);

    if (cwd && cwd !== SCRATCH_DIR && !out.has(cwd) && isDir(cwd)) out.set(cwd, { name: names.get(cwd), cwd });
  }

  return [...out.values()];
};

async function planNow() {
  const late = new Promise(resolve => setTimeout(resolve, 1500, null).unref());
  const answer = /** @type {any} */ (await Promise.race([planUsage(), late]));

  return answer?.body?.windows || [];
}

const rowsOf = (list, ...keys) =>
  (Array.isArray(list) ? list : []).filter(row => row && keys.every(key => typeof row[key] === 'string'));

/** The board as it is now; `page`: what only the page knows, its settings, keys and places by name. */
async function boardNow(page) {
  const all = sortedSummaries().filter(chat => onList(chat));

  const folderOf = chat => (chat.cwd ? projectDir(chat.cwd) : '');
  const names = folderNames(all.map(folderOf).filter(Boolean));

  return boardWords({
    chats: all
      .filter(chat => !chat.done)
      .map(chat => ({ ...chat, project: names.get(folderOf(chat)) || chat.project })),
    rows: deskRows(),
    folders: foldersOf(all, names),
    plan: await planNow(),
    settings: rowsOf(page?.settings, 'id', 'name'),
    keys: rowsOf(page?.keys, 'keys', 'say'),
    places: rowsOf(page?.places, 'id', 'name'),
  });
}

/** A question put. Answers at once, with why not, if not; what Claude says comes into the talk. */
export function askFish(text, page) {
  const words = typeof text === 'string' ? text.trim() : '';
  const count = words.length.toLocaleString('en-US');

  if (!words) return 'say something';
  if (words.length > ASK_MAX) return `it is ${count} characters, and I read ${ASK_MAX.toLocaleString('en-US')} at most`;
  if (asking) return 'I am still on the last one';

  const before = talk()
    .filter(one => !one.bad)
    .slice(-SENT);

  dropWiped();
  add('user', { text: words });
  asking = true;
  changed();
  console.log('[peixairada] the fish asks Claude');

  stopper = new AbortController();
  const { signal } = stopper;

  answering = answerTo(before, words, page, signal)
    .then(answer => add('fish', answer))
    .catch(error => {
      if (signal.aborted) return add('fish', { text: 'Stopped.', bad: true });
      console.error(`[peixairada] the fish has no answer: ${error.message}`);
      add('fish', { text: `I could not answer that: ${error.message}. Ask me again.`, bad: true });
    })
    .finally(() => {
      asking = false;
      changed();
    });

  return null;
}

/** The question out ended early, at your press; an answer that came first stands. */
export async function stopAsking() {
  if (asking) stopper.abort();
  await answering;
}

async function answerTo(before, words, page, signal) {
  const board = await boardNow(page);

  signal.throwIfAborted();
  const prompt = askWords(board.text, before, words);

  const answer = await runReader({
    content: [{ type: 'text', text: prompt }],
    schema: SCHEMA,
    model: MODEL,
    timeout: 90_000,
    tries: TRIES,
    signal,
  });

  return answerOf(answer, board.things);
}

function dropWiped() {
  if (!wiped) return;
  clearTimeout(wiped.timer);
  wiped = null;
  scrubDb(); // what was said, off the disk too
}

/** Started over: the talk gone, for good once UNDO_MS is over. `undo`: back. */
export function startOver(undo) {
  if (asking) return 'I am still on the last one';

  if (undo) {
    if (!wiped) return 'too late to undo';
    clearTimeout(wiped.timer);
    said = wiped.said;
    wiped = null;
  } else {
    dropWiped();

    wiped = {
      said: talk(),
      timer: setTimeout(() => {
        dropWiped();
        mark++;
        tell();
      }, UNDO_MS),
    };

    said = [];
  }

  changed();
  return null;
}

/** Your press on what it wrote for a chat: `drop` leaves it unsent. Answers why it did not go, or the chat it is in.
 *  A chat that has gone on since is refused with where it stands `now`; pressed again with that as `seen`, it goes. */
export async function sendProposed(id, drop, seen) {
  const one = talk().find(message => message.id === id);
  const propose = one?.propose;

  if (!propose || propose.end) return { error: propose?.end ? 'that is settled already' : 'no such message' };
  if (going.has(id)) return { error: 'it is on its way' };

  if (drop) {
    propose.end = 'dropped';
    changed();
    return { chat: null };
  }

  if (isCommand(propose.words)) return { error: 'Claude Code would run it as a command' };
  going.add(id);

  try {
    const done = propose.chat ? await intoChat(propose, seen) : await intoNew(propose);

    if (done.error) return done;
    propose.end = propose.chat ? 'sent' : 'started';
    propose.chat = done.chat;
    changed();
    return done;
  } finally {
    going.delete(id);
  }
}

async function intoChat({ chat, at, asked, words }, seen = { at, asked }) {
  const session = sessions.get(chat);

  if (!session) return { error: 'that chat is gone' };

  const now = { at: session.lastReplyAt || null, asked: session.lastUserAt || null };

  if (now.at !== seen.at || now.asked !== seen.asked) return { error: 'the chat has gone on since', now };

  const no = cannotSay(session) || (await sayTo(session, words, { lands: true })).error;

  return no ? { error: no } : { chat };
}

async function intoNew({ cwd, words }) {
  const newId = randomUUID();
  const folder = cwd || SCRATCH_DIR;

  placeholder(newId, folder);
  const spawned = await spawnTerm({ cwd: folder, prompt: words, newId });

  if (spawned.code === 201) return { chat: newId };
  sessions.delete(newId);
  return { error: spawned.error || 'no chat could be started' };
}
