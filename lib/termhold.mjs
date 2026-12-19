#!/usr/bin/env node
// The holder: one small process per drawer that owns the PTY, so the chat in it survives the server.
//   node lib/termhold.mjs <termsDir> <id>       — the spec is <termsDir>/<id>.json, written by the server
// It spawns claude in a PTY (through an interactive login shell, as the server did), keeps the exact screen in a
// headless xterm, and listens on <termsDir>/<id>.sock. The server connects and speaks newline-delimited JSON:
//   → {t:'in', d}  {t:'resize', cols, rows}  {t:'snap'}  {t:'clear'}  {t:'kill'}  {t:'quit'}  {t:'meta', sessionId, claudePid?}
//   ← {t:'hello', …meta, cols, rows, seq}  {t:'out', d, seq}  {t:'snap', d, upto, cols, rows}  {t:'clear', seq}  {t:'exit', code}
// `seq` numbers every output message; a snapshot says `upto` which of them it already contains, so a page that
// attached while output was flowing gets the screen and then only what came after it. The meta file carries the
// PTY's pid (the pid the registry will report), the holder's own, and the exit code once there is one; after
// an exit the holder lingers TERM_LINGER_MS so the last screen can still be read, then removes its files.
// Spawned detached by the server (its own session), so `launchctl kickstart -k` on the server leaves it alone.
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

const [, , dir, id] = process.argv;

if (!dir || !id) {
  console.error('usage: termhold.mjs <termsDir> <id>');
  process.exit(2);
}

const specFile = join(dir, `${id}.json`);
const sockFile = join(dir, `${id}.sock`);

const spec = JSON.parse(readFileSync(specFile, 'utf8'));
// SPIKE: under Bun, node-pty's child dies at once (SIGHUP, no output); Bun.Terminal behind node-pty's shape instead
const bunPty = {
  spawn(file, args, { name, cols, rows, cwd, env }) {
    const decoder = new TextDecoder();
    const onData = [];
    const onExit = [];
    const child = Bun.spawn([file, ...args], {
      cwd,
      env: { ...env, TERM: name },
      terminal: {
        cols,
        rows,
        name,
        data(_term, bytes) {
          const text = decoder.decode(bytes, { stream: true });

          if (text) for (const fn of onData) fn(text);
        },
      },
    });

    child.exited.then(() => {
      for (const fn of onExit) fn({ exitCode: child.exitCode ?? 0, signal: child.signalCode });
    });

    return {
      pid: child.pid,
      onData: fn => onData.push(fn),
      onExit: fn => onExit.push(fn),
      write: data => child.terminal.write(data),
      resize: (cols, rows) => child.terminal.resize(cols, rows),
      kill: (signal = 'SIGHUP') => child.kill(signal),
    };
  },
};
const nodePty =
  typeof Bun === 'undefined' ? await import('node-pty').then(namespace => namespace.default ?? namespace) : bunPty;

const [{ Terminal }, { SerializeAddon }] = await Promise.all([
  import('@xterm/headless').then(namespace => namespace.default ?? namespace),
  import('@xterm/addon-serialize').then(namespace => namespace.default ?? namespace),
]);

const { refit } = await import('./refit.mjs');
const LINGER_MS = Number(process.env.TERM_LINGER_MS || 5 * 60_000);
const SCROLLBACK = Number(process.env.TERM_SCROLLBACK_LINES || 5000);

// the holder's own knobs are not the shell's (2026-10-14; the server keeps its own from every drawer, drawerEnv)
const ptyEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^TERM_(LINGER_MS|SCROLLBACK_LINES)$/.test(key)),
);

const clamp = (cols, rows) => [Math.min(500, Math.max(20, cols | 0)), Math.min(200, Math.max(5, rows | 0))];

const meta = { ...spec, holderPid: process.pid, pid: null, exited: null, exitedAt: null };

const save = () => {
  try {
    writeFileSync(specFile, JSON.stringify(meta));
  } catch (error) {
    console.error(`could not save ${specFile}: ${error.message}`);
  }
};

let proc;

// A socket path past macOS's 103 bytes cannot be listened on: found out after the PTY was up, the holder died with claude
// in it and nothing said why (2026-10-14). Said in the meta, before anything is spawned (the server checks it first too).
if (Buffer.byteLength(sockFile) > 103) {
  meta.error = `the socket path is too long: ${sockFile} is ${Buffer.byteLength(sockFile)} bytes, macOS takes 103`;
  save();
  console.error(meta.error);
  process.exit(1);
}

try {
  const [cols, rows] = clamp(spec.cols, spec.rows);
  // A shell holder (spec.shell) is the login shell itself, interactive, in the folder; the chat's runs claude through one,
  // and an editor's (spec.editor, 2026-10-21: vim) its editor. `sh` is the server's choice (the login shell, zsh or bash
  // for claude); a spec from before 2026-09-28 has none. `disclaim` (2026-11-23): claude through lib/disclaim.c, its own
  // responsible process to macOS — the same pid, so the registry's is still the PTY's.
  const run = spec.disclaim ? [spec.disclaim, spec.bin] : [spec.bin];

  proc = nodePty.spawn(
    spec.sh || '/bin/zsh',
    spec.shell && !spec.editor ? ['-l', '-i'] : ['-l', '-i', '-c', 'exec "$0" "$@"', ...run, ...(spec.args || [])],
    { name: 'xterm-256color', cols, rows, cwd: spec.cwd, env: ptyEnv },
  );

  meta.pid = proc.pid;
  meta.cols = cols;
  meta.rows = rows;
} catch (error) {
  meta.error = `could not start a terminal: ${error.message}`;
  save();
  console.error(meta.error);
  process.exit(1);
}

save();
const screen = new Terminal({ cols: meta.cols, rows: meta.rows, scrollback: SCROLLBACK, allowProposedApi: true });
const ser = new SerializeAddon();

screen.loadAddon(ser);

const clients = new Set();
let seq = 0;

const send = (client, message) => {
  if (!client.destroyed) client.write(`${JSON.stringify(message)}\n`);
};

const all = message => {
  const line = `${JSON.stringify(message)}\n`;

  for (const client of clients) if (!client.destroyed) client.write(line);
};

proc.onData(data => {
  seq++;
  toScreen(() => screen.write(data));
  all({ t: 'out', d: data, seq });
});

// The log is this process's own stdout, open until the exit: unlinked here it goes with the process (146 of them for 75
// drawers before, 2026-09-27); a holder that dies without coming here leaves its log for the server's boot to clear.
function quit() {
  for (const file of [sockFile, specFile, join(dir, `${id}.log`)]) {
    try {
      unlinkSync(file);
    } catch {
      // never made, or the server's boot cleared it already
    }
  }

  process.exit(0);
}

proc.onExit(({ exitCode }) => {
  meta.exited = exitCode ?? 0;
  meta.exitedAt = new Date().toISOString();
  save();
  all({ t: 'exit', code: meta.exited });
  setTimeout(quit, LINGER_MS);
});

// One resize at a time, to the newest size asked for: a grow parks the cursor behind the parser (refit), and a shrink
// that came meanwhile used to land first and be undone by it — the screen at one size, the PTY at another.
// A snapshot asked for meanwhile waits for the last of them: taken while a grow's cursor was parked, it carried the
// cursor `tail` rows too low — and the page that drew it was a line off for good.
// And while one runs, nothing else reaches the screen — output, a clear, a snapshot wait their turn in `held`, in order:
// output that came meanwhile was parsed between the parked cursor and its return, and the return then moved the cursor
// the output had just put in place — the app's own repaint after its SIGWINCH, most of all (2026-10-03).
let resizing = false;
let want = null;

const held = [];

const toScreen = job => {
  if (resizing) held.push(job);
  else job();
};

function resizeScreen() {
  if (resizing || !want) return;
  const [cols, rows] = want;

  want = null;
  resizing = true;

  refit(
    screen,
    rows,
    () => screen.resize(cols, rows),
    () => {
      resizing = false;
      for (const job of held.splice(0)) toScreen(job);
      resizeScreen();
    },
  );
}

// What the serialize addon leaves out of a snapshot (2026-10-14), read off the pinned xterm's core: the mouse's encoding
// — a page that attached reported the mouse in X10's, which it never sends, so the wheel and clicks went nowhere in a TUI
// that asked for SGR —, a hidden cursor, and the scroll region (between DECSC and DECRC: DECSTBM homes the cursor).
/**
 * The part of xterm's core read here: private to xterm, so in none of its types.
 * @typedef {object} XtermCore
 * @property {{ scrollTop: number, scrollBottom: number }} buffer
 * @property {{ activeEncoding: string }} coreMouseService
 * @property {{ isCursorHidden: boolean }} coreService
 */
function unserialized() {
  const core = /** @type {import('@xterm/headless').Terminal & { _core: XtermCore }} */ (screen)._core;
  const buffer = core.buffer;
  const enc = core.coreMouseService.activeEncoding;

  return (
    (enc === 'SGR' ? '\x1b[?1006h' : enc === 'SGR_PIXELS' ? '\x1b[?1016h' : '') +
    (core.coreService.isCursorHidden ? '\x1b[?25l' : '') +
    (buffer.scrollTop !== 0 || buffer.scrollBottom !== screen.rows - 1
      ? `\x1b7\x1b[${buffer.scrollTop + 1};${buffer.scrollBottom + 1}r\x1b8`
      : '')
  );
}

function handle(client, message) {
  if (message.t === 'in' && typeof message.d === 'string') {
    if (meta.exited === null) proc.write(message.d);
  } else if (message.t === 'resize' && message.cols > 0 && message.rows > 0) {
    const [cols, rows] = clamp(message.cols, message.rows);

    // refit, not resize: a screen that grows keeps what is on it anchored to the bottom (see lib/refit.mjs)
    try {
      if (meta.exited === null) proc.resize(cols, rows);
      want = [cols, rows];
      resizeScreen();
      meta.cols = cols;
      meta.rows = rows;
    } catch {
      // the pty closed under the resize: its exit is on its way
    }
  } else if (message.t === 'snap') {
    const upto = seq;

    toScreen(() =>
      screen.write('', () =>
        send(client, {
          t: 'snap',
          d: ser.serialize({ scrollback: SCROLLBACK }) + unserialized(),
          upto,
          cols: screen.cols,
          rows: screen.rows,
          exited: meta.exited,
        }),
      ),
    );
  }
  // ⌘K: the screen and its scrollback go here too, or the next attach serializes them straight back onto the page.
  // clear() keeps the prompt line and the modes the app set (bracketed paste, focus reporting) — reset() would not.
  // It is numbered like output so a page still waiting for its snapshot applies it in the right order, or not at all.
  // Numbered and sent now, between the output before it and the output after (2026-10-03: numbered in the callback,
  // output that came meanwhile went out ahead of it, and the pages wiped what the holder kept); and done here at the
  // same place in the parser's queue, through write('', cb) like the snapshot — a clear that jumps that queue wipes
  // only what has been parsed, and the rest lands afterwards and paints the screen back.
  else if (message.t === 'clear') {
    seq++;
    all({ t: 'clear', seq });
    toScreen(() => screen.write('', () => screen.clear()));
  } else if (message.t === 'meta') {
    if (typeof message.sessionId === 'string') {
      meta.sessionId = message.sessionId;
      if (Number.isInteger(message.claudePid)) meta.claudePid = message.claudePid;
      if (message.fork === null) delete meta.fork;
      save();
    }
  } // a new chat learnt its id from the registry (and, behind a launcher, claude's pid)
  else if (message.t === 'kill') {
    if (meta.exited === null) {
      try {
        proc.kill();
      } catch {
        // it exited meanwhile
      }
    }
  } else if (message.t === 'quit') {
    if (meta.exited === null) {
      try {
        proc.kill();
      } catch {
        // it exited meanwhile
      }
    }

    setTimeout(quit, 200);
  }
}

const server = createServer(client => {
  clients.add(client);
  send(client, { t: 'hello', ...meta, cols: screen.cols, rows: screen.rows, seq });
  client.setEncoding('utf8'); // a glyph split across two chunks decodes whole; `buf += chunk` on a Buffer decoded each alone (U+FFFD, silently)
  let buf = '';

  client.on('data', chunk => {
    buf += chunk;
    let end;

    while ((end = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, end);

      buf = buf.slice(end + 1);
      let message;

      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }

      handle(client, message);
    }
  });

  client.on('close', () => clients.delete(client));
  client.on('error', () => clients.delete(client));
});

try {
  unlinkSync(sockFile);
} catch {
  // no socket left from before
}

// a listen that fails for any other reason ends the PTY and says why — uncaught, it took the holder and claude down silently
server.on('error', error => {
  meta.error = `could not listen on ${sockFile}: ${error.message}`;
  save();
  console.error(meta.error);

  if (meta.exited === null) {
    try {
      proc.kill();
    } catch {
      // it exited meanwhile
    }
  }

  process.exit(1);
});

server.listen(sockFile, () => {
  meta.ready = true;
  save();
});

// A signal to the holder itself ends the chat too — that is a test cleaning up, or someone meaning it.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    if (meta.exited === null) {
      try {
        proc.kill();
      } catch {
        // it exited meanwhile
      }
    }

    setTimeout(quit, 300);
  });
}

process.on('SIGHUP', () => {});
