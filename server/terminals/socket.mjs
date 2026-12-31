// A page attached to a drawer over a WebSocket: the screen, then only what followed it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocketServer } from 'ws';
import { SESSIONS_DIR } from '../env.mjs';
import { keyWant } from '../key.mjs';
import { foreign } from '../origin.mjs';
import { keepsRows, needsRows, wears } from '../slack/inchat.mjs';
import { draftIn, noteKeys, promptIn } from './draft.mjs';
import { holderSend, requestLine, requestSnap } from './holder.mjs';
import { terms } from './terms.mjs';
import { lookIn, typedIn } from '../transcript/text.mjs';
import { setLastTouchAt } from '../update.mjs';

// One WebSocket per attached page. Binary frames carry output — first the screen as it stands (the holder's
// headless terminal serialized: scrollback, cells, cursor, modes), then the PTY's bytes as they come; text frames
// are JSON in both directions: {t:'in', d}, {t:'type', d, send, empty, n}, {t:'resize', cols, rows} and {t:'clear'} up,
// {t:'snap', cols, rows, exact} (just before the snapshot: Ghostty's save is `exact`), {t:'clear'}, {t:'typed', n, why},
// {t:'sized', cols, rows} (where among the output the PTY took a size) and {t:'exit', code} down. Output that arrives
// while the snapshot is on its way waits in `ws.hold` and follows it, minus what the snapshot already contains (`upto`),
// so the page sees the screen and then, in order, only what came after it. A clear rides in that same queue — it is
// numbered like output, and wipes the page in its place.
const wss = new WebSocketServer({ noServer: true, maxPayload: 8 << 20 }); // a page sends keys, a paste at most
// What the board types for you into a claude — a banner's reply, a review, a handoff, /focus — is `type`, never `in`
// (2026-11-27, the external audit's lead 5): typed, and ⏎ after it when `send`, only while that claude asks nothing,
// its registry file read at that moment, not the last poll's. A permission dialog takes keys as its answer — ⏎ the
// highlighted Yes, a digit its option — so a stale banner's *thanks* ran the tool call it was asking about. A dialog
// up (`waiting`, `dialog open` too) refuses the words; one come up between them and the ⏎ leaves them typed, unsent.
// `typed` says which, by the page's `n`; `empty` asks for a prompt with no words of yours in it (typeAlone). Your own keys
// stay `in`. Into a zsh, only onto a line of its own (requestLine). The ⏎ goes once the words stand in the prompt
// (2026-12-26): a claude held up for longer than a set wait read both at once, a paste to it, and the ⏎ was a new line.
const TYPE_GAP_MS = Number(process.env.TYPE_GAP_MS || 60);
const SHOWN_MS = 2000; // with the gap, under the 3 s the page waits for an answer (typeIn)
const ASKS = 'it is asking you something — answer it first';

const DRAFT = 'there’s a draft of yours in it';
const NO_PROMPT = 'its prompt is not up yet'; // none read, and no key of yours in it: starting, most often
const LEFT = 'what the board typed last is still in it, unsent';
const LEFT_MS = 30_000; // how long a claude held up has to draw it, before the board types again

// No file is a claude still starting, which asks nothing; one that does not read is one being rewritten, read again,
// and taken as asking if it still does not.
function claudeWaits(term) {
  if (term.shell) return false;
  const file = join(SESSIONS_DIR, `${term.claudePid || term.pid}.json`);

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return JSON.parse(readFileSync(file, 'utf8')).status === 'waiting';
    } catch (error) {
      if (error.code === 'ENOENT') return false;
    }
  }

  return true;
}

/** Its prompt waited for, till `test` holds of the words in it. */
async function promptTo(term, test) {
  for (const until = Date.now() + SHOWN_MS; term.exited === null && Date.now() < until;) {
    if (test(await promptIn(term))) return true;
    await new Promise(resolve => setTimeout(resolve, 40));
  }

  return false;
}

/** Whether the words typed stand in its prompt, waited for. A `!` or a `#` first makes it another prompt, not read. */
const shown = (term, text) => /^[!#]/.test(text) || promptTo(term, words => !!words);

/** Text, already made typable, typed into a drawer, then ⏎ when `send`: never while its claude asks, into a zsh only
 *  onto a line of its own. Null once typed, else why not. The page's `type` and a plugin's startChat (plugins.mjs). */
export const typeTerm = (term, text, send) => typeNow(term, text, send, false);

async function typeNow(term, text, send, alone) {
  if (claudeWaits(term)) return ASKS;

  // a zsh's line (2026-12-20): a command typed after one unrun, or into what runs there, would join it
  if (term.shell) {
    const busy = await requestLine(term);

    if (busy) return busy;
  }

  if (send && !term.shell) text = text.replace(/^(?:\x1b\r|\s)+/, ''); // no empty first line
  holderSend(term, { t: 'in', d: text });
  if (!term.shell) term.draft = true; // till its ⏎
  term.left = alone && send ? { text, at: Date.now() } : null; // the same
  setLastTouchAt(Date.now());
  if (!send) return null;
  await new Promise(resolve => setTimeout(resolve, TYPE_GAP_MS));
  const taken = term.shell || (await shown(term, text));

  if (term.exited !== null) return 'its claude has ended — typed, not sent';
  if (claudeWaits(term)) return `${ASKS} — typed, not sent`;
  if (!taken) return 'its prompt did not show the words — typed, not sent';
  holderSend(term, { t: 'in', d: '\r' });
  if (!term.shell) term.draft = false;
  term.left = null;
  return null;
}

/** One at a time: two asked at once would both find the line free, or the prompt empty. */
function inTurn(term, type) {
  const turn = (term.typing || Promise.resolve()).then(type);

  term.typing = turn.catch(() => {}); // its own asker hears of it
  return turn;
}

const plain = text => text.replaceAll('\x1b\r', '\n');
const oneLine = text => text.replace(/\s+/g, ' ').trim();

/** What the board typed and could not send (`term.left`), when it is the board's to take back: words of its own, or these
 *  again. Yours, from a box or a banner, are a draft of yours; so is all of it once you press a key (noteKeys). */
function leftIn(term, text) {
  const had = term.left && plain(term.left.text);

  return had && (had === plain(text) || lookIn(had) || typedIn(had)) ? term.left : null;
}

/** That taken out of its prompt again, a ⌫ for each character: a claude too slow for its ⏎ kept it (2026-12-31). */
async function takeBack(term, left) {
  const words = oneLine((await promptIn(term)) || '');
  const first = oneLine(plain(left.text).split('\n')[0]);

  // a row of it as wide as its box; a long one is drawn as a paste, one taller than the box without its first row
  const stands =
    words && (first.startsWith(words) || words.startsWith(first) || /^(?:\[Pasted text #|─+ ↑)/.test(words));

  if (!stands || term.left !== left) return false; // or a key of yours meanwhile
  holderSend(term, { t: 'in', d: '\x7f'.repeat([...plain(left.text)].length) });
  if (!(await promptTo(term, now => now === '')) || term.left !== left) return false;
  term.left = null;
  term.draft = false;
  return true;
}

/** The same into a claude, only while its prompt holds nothing of yours: what the board says by itself, or for you. */
export const typeAlone = (term, text, send) =>
  inTurn(term, async () => {
    if (claudeWaits(term)) return ASKS;
    const left = leftIn(term, text);

    if (await draftIn(term)) {
      if (!left) return term.draft ? DRAFT : NO_PROMPT;
      if (!(await takeBack(term, left))) return term.left ? LEFT : DRAFT;
    } else if (left && Date.now() - left.at < LEFT_MS) return LEFT; // not drawn yet: typed again, it would stand there twice

    return typeNow(term, text, send, true);
  });

/** The same after a draft of yours in it, if there is one, and apart from it: Claude Code takes an `@path` for a file only
 *  after a space. Of several lines, on a line of its own. */
const typeApart = (term, text) =>
  inTurn(term, async () => {
    if (claudeWaits(term)) return ASKS;
    const gap = (await draftIn(term)) ? (text.includes('\x1b\r') ? '\x1b\r' : ' ') : '';

    return typeTerm(term, gap + text, false);
  });

async function typeInto(term, ws, { d: text, send, empty, apart, n: serial }) {
  const type = () => (apart ? typeApart(term, text) : inTurn(term, () => typeTerm(term, text, send)));
  const why = await (empty ? typeAlone(term, text, send) : type());

  if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'typed', n: serial, why }));
}

export function attachTermSocket(req, socket, head) {
  const why = foreign(req);

  if (why) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }

  const url = new URL(req.url || '/', 'http://localhost');

  if (keyWant(req, url)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }

  const match = url.pathname.match(/^\/api\/terminals\/([\w-]+)\/ws$/);
  const term = match && terms.get(match[1]);

  if (!term) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, ws => {
    ws.keyed = !!(req.headers['x-peix-key'] || url.searchParams.get('key'));
    term.clients.add(ws);
    ws.hold = [];

    requestSnap(term).then(async snap => {
      await term.ending; // ended already: why is on its way
      if (ws.readyState !== 1) return;

      // its size and whether it is the screen drawn, so the page nudges a repaint only when it is not (snapStands)
      if (snap?.d) {
        ws.send(JSON.stringify({ t: 'snap', cols: snap.cols, rows: snap.rows, exact: term.engine === 'ghostty' }));
        ws.send(Buffer.from(snap.d, 'utf8'));
      }

      for (const held of ws.hold) if (!snap || held.seq > snap.upto) ws.send(held.buf);
      ws.hold = null;
      if (term.exited !== null) ws.send(JSON.stringify({ t: 'exit', code: term.exited, why: term.why ?? null }));

      if (snap) {
        console.log(
          `[peixairada] terminal ${term.id}: a page attached — screen snapshot ${snap.d.length} chars, ${snap.cols}×${snap.rows}`,
        );
      }
    });

    ws.on('message', data => {
      if (term.exited !== null) return;
      let msg;

      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }

      if (msg.t === 'in' && typeof msg.d === 'string') {
        holderSend(term, { t: 'in', d: msg.d });
        if (!term.shell) noteKeys(term, msg.d);
        setLastTouchAt(Date.now());
      } // typing: no update until it rests
      else if (msg.t === 'type' && typeof msg.d === 'string') {
        typeInto(term, ws, msg).catch(error =>
          console.error(`[peixairada] terminal ${term.id}: typing: ${error.message}`),
        );
      } else if (msg.t === 'resize' && msg.cols > 0 && msg.rows > 0) {
        const cols = Math.min(500, msg.cols | 0);
        const rows = Math.min(200, msg.rows | 0);

        term.cols = cols;
        term.rows = rows;
        holderSend(term, { t: 'resize', cols, rows });
        const size = JSON.stringify({ t: 'size', cols, rows });

        // a page that only reads this drawer (mountMini) follows its size, after a snapshot it still waits for
        for (const other of term.clients) {
          if (other === ws || other.readyState !== 1) continue;
          if (other.hold) other.hold.push({ seq: Infinity, buf: size });
          else other.send(size);
        }
      } else if (msg.t === 'clear') holderSend(term, { t: 'clear' });
      else if (msg.t === 'look') wears(term, ws, msg);
      else if (msg.t === 'rows') needsRows(term, msg.rows);
      else if (msg.t === 'under') keepsRows(term, ws, msg.keeps);
    });

    ws.on('close', () => {
      term.clients.delete(ws);
      if (ws.cards) wears(term, ws, { dark: term.dark, cards: false });
      if (term.under?.ws === ws) keepsRows(term, ws, []);
      term.leftAt = Date.now(); // idle from now on, whatever its chat's last word (idle.mjs)
    });

    // a bad frame (unmasked, not UTF-8, over maxPayload) is an 'error' on the socket — and an 'error' nobody listens
    // for ends the server, every drawer's page and the board's stream with it (2026-10-03)
    ws.on('error', error => console.error(`[peixairada] terminal ${term.id}: a page's socket: ${error.message}`));
  });
}
