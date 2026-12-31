// The holder protocol: newline-delimited JSON over a holder's socket (see lib/termhold.mjs).
import { connect as netConnect } from 'node:net';
import { join } from 'node:path';
import { broadcast, schedulePush } from '../sse.mjs';
import { sessions } from '../state.mjs';
import { TERM_LINGER_MS, terms, TERMS_DIR, termSummary } from './terms.mjs';

// ---- the holder protocol: newline-delimited JSON over the holder's socket (see lib/termhold.mjs) ----
export const holderSend = (term, message) => {
  if (term.sock && !term.sock.destroyed) {
    term.sock.write(`${JSON.stringify(message)}\n`);
    return true;
  }

  return false;
};

/** The screen as it stands, with `upto`: the seq of the last output message it already contains. Null when the holder is gone. */
export const requestSnap = term =>
  new Promise(res => {
    if (!holderSend(term, { t: 'snap' })) return res(null);
    term.snapQ.push(res);
  });
const LINE_MS = 1000;
let lineN = 0;

/** Whether a shell's line is free for a command the board types (the holder's lineBusy): null, or why not. A holder
 *  that does not answer — one older than the question — is taken as busy. */
export const requestLine = term =>
  new Promise(res => {
    const serial = ++lineN;
    const asks = (term.lineAsks ||= new Map());

    const done = why => {
      clearTimeout(timer);
      asks.delete(serial);
      res(why);
    };

    const timer = setTimeout(() => done('its holder did not say what is on its line'), LINE_MS);

    asks.set(serial, done);
    if (!holderSend(term, { t: 'line', n: serial })) done('its holder is gone');
  });
const HELLO_MS = 5000;

/** The holder's socket, once it has said hello — which a stopped or wedged holder never does, though the kernel still
 *  accepts the connection: no hello in HELLO_MS is a failure (2026-10-03: one such holder held the boot, and the port
 *  with it, for good). Until the hello the socket is not the drawer's, and its close is no exit. */
export function connectHolder(term) {
  return new Promise((resolve, reject) => {
    const sock = netConnect(join(TERMS_DIR, `${term.id}.sock`));

    sock.setEncoding('utf8'); // a glyph split across two chunks decodes whole; `buf += chunk` on a Buffer decoded each alone

    let buf = '';
    let helloed = false;

    sock.setTimeout(HELLO_MS, () => sock.destroy(new Error(`no hello in ${HELLO_MS / 1000} s`)));

    sock.on('data', chunk => {
      buf += chunk;
      let index;

      while ((index = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, index);

        buf = buf.slice(index + 1);
        let message;

        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }

        if (!helloed && message.t === 'hello') {
          helloed = true;
          sock.setTimeout(0);
          term.sock = sock;

          Object.assign(term, {
            pid: message.pid,
            holderPid: message.holderPid,
            exited: message.exited,
            ran: message.ran ?? null, // a run's command's end (lib/termhold.mjs RUN_SH)
            cols: message.cols,
            rows: message.rows,
            cwd: message.cwd,
            resume: !!message.resume,
            startedAt: message.startedAt,
            sessionId: term.sessionId ?? message.sessionId ?? null,
            engine: message.engine ?? 'xterm', // a holder from before 2026-12-19 says none: xterm's, all it had
          });

          resolve(message);
        } else if (helloed) onHolderMsg(term, message);
      }
    });

    sock.on('error', error => {
      if (!helloed) reject(error);
    });

    sock.on('close', () => {
      if (term.sock === sock) {
        term.sock = null;
        onHolderGone(term);
      }

      if (!helloed) reject(new Error('the holder closed before saying hello'));
    });
  });
}

function onHolderMsg(term, message) {
  if (message.t === 'out') {
    const buf = Buffer.from(message.d, 'utf8');

    // A page still waiting for its snapshot gets what arrives meanwhile afterwards, in order and only what the
    // snapshot does not already contain (see attachTermSocket).
    for (const ws of term.clients) {
      if (ws.readyState !== 1) continue;
      if (ws.hold) ws.hold.push({ seq: message.seq, buf });
      else ws.send(buf);
    }
  } else if (message.t === 'clear') {
    // The holder cleared its screen: every page on this drawer drops its own, in the same place in the stream.
    const msg = JSON.stringify({ t: 'clear' });

    for (const ws of term.clients) {
      if (ws.readyState !== 1) continue;
      if (ws.hold) ws.hold.push({ seq: message.seq, buf: msg });
      else ws.send(msg);
    }
  } else if (message.t === 'sized') {
    const msg = JSON.stringify({ t: 'sized', cols: message.cols, rows: message.rows });

    // a page still waiting for its snapshot has no grid of its own to change yet
    for (const ws of term.clients) if (ws.readyState === 1 && !ws.hold) ws.send(msg);
  } else if (message.t === 'snap') {
    const waiter = term.snapQ.shift();

    term.lastSnap = message.d.length;
    if (waiter) waiter(message);
  } else if (message.t === 'line') term.lineAsks?.get(message.n)?.(message.busy ?? null);
  else if (message.t === 'ran') termRan(term, message.code);
  else if (message.t === 'exit') termExited(term, message.code);
}

/** A run's command ended, its shell maybe still up (a failed one's stays, yours): said with the code. */
function termRan(term, code) {
  if (term.ran != null) return;
  term.ran = Number.isInteger(code) ? code : 1;
  broadcast('terminal', termSummary(term));
  const session = term.sessionId && sessions.get(term.sessionId);

  if (session) schedulePush(session);
}

// A claude that fails this soon after its start never got going: what it printed is why. So is one that ends before its
// chat has a session, however long its first question stood (2026-12-31).
const SOON_MS = 15_000;
const WHY_ROWS = 6;
const WHY_MAX = 600;

/** The last rows of a screen as it is saved, as plain text. */
export const lastRows = screen =>
  String(screen || '')
    .replace(/\x1b[P\]][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[\d*C/g, ' ') // a gap, as the serializer writes one
    .replace(/\x1b(?:\[[\d;:?<=>]*[ -/]*[@-~]|[()][A-Z0-9]|[ -~])/g, '')
    .split(/\r?\n/)
    .map(row => row.replace(/[\x00-\x1f\x7f]/g, '').trimEnd())
    .filter(row => row.trim())
    .slice(-WHY_ROWS)
    .join('\n')
    .slice(-WHY_MAX);

/** What an ended drawer had on its screen, off its holder, which lingers: '' for nothing. Its last output may come in just
 *  after its end. */
async function lastWords(term) {
  for (let look = 0; look < 4; look++) {
    const snap = await requestSnap(term);
    const said = lastRows(snap?.d);

    if (said || !snap) return said;
    await new Promise(resolve => setTimeout(resolve, 80));
  }

  return '';
}

/** The process ended. A claude that failed as it started says why on a screen nobody sees any more: that goes with the
 *  news of its end (`why`), which waits for it. The log has the code alone. */
function termExited(term, code) {
  if (term.exited !== null) return;
  term.exited = code ?? 0;
  console.log(`[peixairada] terminal ${term.id}: ended, exit ${term.exited}`);

  const failed =
    term.exited > 0 &&
    term.exited < 128 && // a signal's: ended by someone
    !term.shell &&
    !term.editor &&
    (!term.sessionId || Date.now() - Date.parse(term.startedAt) < SOON_MS);

  term.untold = failed;

  term.ending = (failed ? lastWords(term) : Promise.resolve(null)).then(why => {
    term.why = why;
    term.untold = false;
    if (failed) sayExited(term);
  });

  if (!failed) sayExited(term);

  setTimeout(() => {
    if (terms.get(term.id) === term) {
      terms.delete(term.id);
      term.sock?.destroy();
    }
  }, TERM_LINGER_MS).unref();
}

/** One that ended before its holder could say hello, which carries the code alone. */
export function endedByHello(term) {
  const code = term.exited;

  if (code === null) return;
  term.exited = null;
  termExited(term, code);
}

function sayExited(term) {
  const msg = JSON.stringify({ t: 'exit', code: term.exited, why: term.why ?? null });

  for (const ws of term.clients) if (ws.readyState === 1) ws.send(msg);
  broadcast('terminal', termSummary(term));
  const session = term.sessionId && sessions.get(term.sessionId);

  if (session) schedulePush(session);
}

/** The socket closed: the holder ended (after its linger, or killed). A live PTY dies with its holder — its master closed — so 129. */
function onHolderGone(term) {
  for (const waiter of term.snapQ.splice(0)) waiter(null);
  for (const done of [...(term.lineAsks?.values() || [])]) done('its holder is gone');
  if (term.exited === null) termExited(term, 129);
  else terms.delete(term.id);
}
