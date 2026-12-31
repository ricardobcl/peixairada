// A page beside a chat its Claude may look at by itself (2026-12-24), once you shared that tab with a press and for an hour
// at most. Its leave is a file of its own (`<state dir>/shares/<id>`, this user's alone): the address to ask and a word
// for it, which scripts/page-look.mjs reads there, so it is never in a command. A look is asked of the board's page that
// shares it, on its stream, and only that page answers: what it sees is what Give to Claude would have shown. Its leave
// goes when you stop, as its tab closes, when that page is gone or the hour is over; a server started finds none.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT, SHARE_MS, STATE_FILE } from './env.mjs';
import { privateDir } from './key.mjs';
import { overhear, sayTo, sseClients } from './sse.mjs';
import { trialOn } from './state.mjs';

const SHARES_DIR = join(dirname(STATE_FILE), 'shares');
const SHARES_MAX = 8;
const LOOK_MS = 20_000;
const BACK_MS = 8000; // a stream dropped and up again is the same page
const NAME = /^[0-9a-f]{16}$/;
const GONE = 'this page is not shared with you, or no longer';

const shares = new Map(); // id → { id, chat, page, token, file, until, timer, asked: { seq, settle } | null }
let looks = 0;

const word = text => (/^[\w./@%+=:,-]+$/.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`);

function letGo(file) {
  try {
    unlinkSync(file);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(`[peixairada] a page's leave was not taken away: ${error.message}`);
  }
}

const heard = event => {
  if (event !== 'trials' || trialOn('pages')) return;
  for (const id of [...shares.keys()]) endShare(id, 'it was switched off');
};

/** At boot: the leaves an ended server left behind go, for nobody answers for them. */
export function wipeShares() {
  let names = [];

  overhear.add(heard);

  try {
    names = readdirSync(SHARES_DIR);
  } catch {
    // nothing was ever shared
  }

  for (const name of names.filter(one => NAME.test(one))) letGo(join(SHARES_DIR, name));
}

/** A page shared: its id, until when, and the command its Claude looks with. `base` is this server's own address. */
export function startShare({ chat, page, base }) {
  if (!trialOn('pages')) throw new Error('it is off: Settings › Experimental');
  if (shares.size >= SHARES_MAX) throw new Error(`${SHARES_MAX} pages are shared already: stop one first`);
  const id = randomBytes(8).toString('hex');
  const token = randomBytes(32).toString('hex');
  const file = join(privateDir(SHARES_DIR), id);
  const until = Date.now() + SHARE_MS;

  writeFileSync(file, JSON.stringify({ url: `${base}/api/shares/${id}/look`, token }), { mode: 0o600, flag: 'wx' });
  const timer = setTimeout(() => endShare(id, 'its hour is over'), SHARE_MS);

  timer.unref();
  shares.set(id, { id, chat, page, token, file, until, timer, asked: null });

  return {
    ...{ id, until },
    command: [process.execPath, join(ROOT, 'scripts/page-look.mjs'), file].map(word).join(' '),
  };
}

/** Its leave taken back, whoever ended it; the page that shares it hears. */
export function endShare(id, why) {
  const share = shares.get(id);

  if (!share) return false;
  shares.delete(id);
  clearTimeout(share.timer);
  letGo(share.file);
  share.asked?.settle({ status: 404, body: { error: GONE } });
  sayTo(share.page, 'share', { id, ended: why });
  return true;
}

/** What a page of the board's still shares, by id. */
export const sharesOf = page => (page ? [...shares.values()].filter(one => one.page === page).map(one => one.id) : []);

/** A page's stream closed: gone for good unless it is back in a moment. */
export function pageLeft(page) {
  if (!sharesOf(page).length) return;

  setTimeout(() => {
    if ([...sseClients].some(client => client.page === page)) return;
    for (const id of sharesOf(page)) endShare(id, 'the board’s window closed');
  }, BACK_MS).unref();
}

/** A look asked with a leave's word: the page's answer, or why there is none. One at a time. */
export function lookAtShare(id, given) {
  const share = shares.get(id);
  const [mine, theirs] = [Buffer.from(share?.token || ''), Buffer.from(String(given || ''))];

  if (!share || mine.length !== theirs.length || !timingSafeEqual(mine, theirs)) {
    return Promise.resolve({ status: 404, body: { error: GONE } });
  }

  if (share.asked) return Promise.resolve({ status: 429, body: { error: 'a look at it is on its way already' } });

  return new Promise(res => {
    const seq = ++looks;

    const timer = setTimeout(
      () => share.asked?.settle({ status: 504, body: { error: 'the page gave no answer' } }),
      LOOK_MS,
    );

    share.asked = {
      seq,
      settle: answer => {
        clearTimeout(timer);
        share.asked = null;
        res(answer);
      },
    };

    if (!sayTo(share.page, 'share', { id, look: seq })) {
      share.asked.settle({ status: 503, body: { error: 'the board’s window is not there to look' } });
    }
  });
}

/** What the page saw, for the look that asked. */
export function answerShare(id, { look, error, address, title, errors, picture }) {
  const share = shares.get(id);

  if (!share?.asked || share.asked.seq !== look) return false;

  share.asked.settle(
    error
      ? { status: 409, body: { error: String(error).slice(0, 300) } }
      : { status: 200, body: { address, title, errors, picture, until: share.until } },
  );

  return true;
}
