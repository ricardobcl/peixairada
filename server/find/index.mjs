// ⇧⌘F, every chat's words (2026-12-21): the board's side of the index. A thread of its own holds it (worker.mjs) in
// `db/find.db`: what you and Claude said in the chats the board has, read from the transcripts as they are written. It is
// a second copy of those words on this Mac, so a switch in Settings (state's `findIndex`, on at first) turns it off, and
// off deletes the file.
import { existsSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { DB_FILE } from '../db.mjs';
import { hiddenRun } from '../loops/store.mjs';
import { broadcast } from '../sse.mjs';
import { findIndex, isRemoved, saveState, sessions, setFindIndex } from '../state.mjs';

export const FIND_FILE = join(dirname(DB_FILE), 'find.db');

const TOUCH_MS = 1200; // what a chat wrote is read this long after its first line since
const ANSWER_MS = 20_000;

/** @type {{ thread: Worker, ready: Promise<boolean>, left: number | null } | null} */
let held = null;
let failed = '';
let again = false; // a file that would not open was deleted, and begun anew once
let asked = 0;
const asks = new Map();
const touched = new Set();
let timer = null;

const kept = session => !!session?.file && !isRemoved(session) && !hiddenRun(session.id);

const dropFile = () => {
  for (const end of ['', '-wal', '-shm']) rmSync(FIND_FILE + end, { force: true });
};

/** How it stands, for Settings and an answer: whether it is on, the chats still to read, its size, why it is not there. */
export function findState() {
  let bytes = 0;

  for (const end of ['', '-wal']) {
    if (existsSync(FIND_FILE + end)) bytes += statSync(FIND_FILE + end).size;
  }

  return { on: findIndex, left: held?.left ?? null, bytes, failed };
}

function ended(why) {
  held = null;
  for (const ask of asks.values()) ask.reject(new Error(why));
  asks.clear();
}

export function startFind() {
  if (held || !findIndex) return;
  const thread = new Worker(new URL('./worker.mjs', import.meta.url), { workerData: { file: FIND_FILE } });
  const { promise, resolve } = /** @type {PromiseWithResolvers<boolean>} */ (Promise.withResolvers());
  const mine = { thread, ready: promise, left: null };

  held = mine;
  failed = '';

  thread.on('message', message => {
    if (message.ask) {
      const ask = asks.get(message.ask);

      asks.delete(message.ask);
      if (message.error) ask?.reject(new Error(message.error));
      else ask?.resolve(message.answer);
    } else if (message.ready) {
      const files = new Map([...sessions.values()].filter(kept).map(session => [session.id, session.file]));

      mine.left = files.size;
      thread.postMessage({ do: 'keep', with: files });

      resolve(true);
    } else if (message.failed) {
      failed = message.failed;
      console.error(`[peixairada] the chats' words are not indexed — ${failed}`);
      resolve(false);
    } else if ('left' in message) {
      const was = mine.left;

      mine.left = message.left;
      if (was && !message.left) broadcast('findIndex', findState());
    } else if (message.said) console.error(`[peixairada] the chats' words: ${message.said}`);
  });

  thread.on('error', error => {
    failed = error.message;
    console.error('[peixairada] the index of the chats’ words ended:', error);
  });

  thread.on('exit', () => {
    resolve(false);
    if (held === mine) ended(failed || 'the index has ended');
  });

  thread.unref();

  // a file that will not open is only a copy: deleted and read again, once
  promise.then(ready => {
    if (ready || held !== mine || again) return;
    again = true;

    stopFind().then(() => {
      dropFile();
      startFind();
    });
  });
}

/** The thread ended and its file closed. */
async function stopFind() {
  const mine = held;

  if (!mine) return;
  ended('the index was turned off');
  const gone = new Promise(resolve => mine.thread.once('exit', resolve));

  mine.thread.postMessage({ end: true });
  await Promise.race([gone, new Promise(resolve => setTimeout(resolve, 3000))]);
  await mine.thread.terminate();
}

/** Settings' switch: on, it is read from the start; off, it is deleted. */
export async function switchFind(on) {
  setFindIndex(on);
  saveState();

  if (on) {
    again = false;
    startFind();
  } else {
    await stopFind();
    dropFile();
    failed = '';
  }

  broadcast('findIndex', findState());
}

/** A transcript written to (the folder's watch): `<slug>/<id>.jsonl`. */
export function findTouched(rel) {
  if (!findIndex || !/^[^/]+\/[\w-]+\.jsonl$/.test(rel)) return;
  touched.add(rel.split('/')[1].slice(0, -6));

  timer ??= setTimeout(() => {
    timer = null;

    const files = new Map(
      [...touched]
        .map(id => sessions.get(id))
        .filter(kept)
        .map(session => [session.id, session.file]),
    );

    touched.clear();
    if (files.size) held?.thread.postMessage({ do: 'read', with: files });
  }, TOUCH_MS);
}

/** A chat taken off the board, its words with it; put back, they are read again. */
export function findDropped(id) {
  held?.thread.postMessage({ do: 'drop', with: id });
}

export function findBack(id) {
  const session = sessions.get(id);

  if (kept(session)) held?.thread.postMessage({ do: 'read', with: new Map([[id, session.file]]) });
}

/** Where a word was said: `{chats: [{id, total, hits: [{at, who, before, hit, after}]}], total, more, left}`. */
export async function findSaid(search) {
  if (!findIndex) return { off: true, chats: [], total: 0 };
  startFind();
  if (!(await held.ready) || !held) throw new Error(failed || 'the index is not there');
  const id = ++asked;
  const { promise, resolve, reject } = /** @type {PromiseWithResolvers<any>} */ (Promise.withResolvers());

  asks.set(id, { resolve, reject });
  held.thread.postMessage({ ask: id, search });

  const late = setTimeout(() => {
    asks.delete(id);
    reject(new Error('the index did not answer'));
  }, ANSWER_MS);

  try {
    const answer = await promise;

    return { ...answer, chats: answer.chats.filter(chat => kept(sessions.get(chat.id))), left: held?.left || 0 };
  } finally {
    clearTimeout(late);
  }
}
