#!/usr/bin/env node
// The holder: one small process per drawer that owns the PTY, so the chat in it survives the server.
//   node lib/termhold.mjs <termsDir> <id>       — the spec is <termsDir>/<id>.json, written by the server
// It spawns claude in a PTY (through an interactive login shell, as the server did), keeps the exact screen
// (lib/holdscreen.mjs: libghostty-vt, or xterm's if that will not load or TERM_ENGINE=xterm says so), and listens on
// <termsDir>/<id>.sock. The server connects and speaks newline-delimited JSON:
//   → {t:'in', d}  {t:'resize', cols, rows}  {t:'snap'}  {t:'clear'}  {t:'kill'}  {t:'quit'}  {t:'meta', sessionId, claudePid?}  {t:'line', n}
//   ← {t:'hello', …meta (engine too), cols, rows, seq}  {t:'out', d, seq}  {t:'snap', d, upto, cols, rows}  {t:'clear', seq}  {t:'exit', code}
//     {t:'line', n, busy} (lineBusy)  {t:'ran', code} (a run's command ended: RUN_SH)  {t:'sized', cols, rows} (the size asked
//     for, its place among the output that of the PTY's: what came before was drawn for the one before)
// `seq` numbers every output message; a snapshot says `upto` which of them it already contains, so a page that
// attached while output was flowing gets the screen and then only what came after it. The meta file carries the
// PTY's pid (the pid the registry will report), the holder's own, and the exit code once there is one; after
// an exit the holder lingers TERM_LINGER_MS so the last screen can still be read, then removes its files.
// Spawned detached by the server (its own session), so `launchctl kickstart -k` on the server leaves it alone.
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  constants,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  unlinkSync,
  write,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { basename, join } from 'node:path';
import { FALLBACK_SHELL, IS_LINUX, SOCK_PATH_MAX } from './platform.mjs';

const [, , dir, id] = process.argv;

if (!dir || !id) {
  console.error('usage: termhold.mjs <termsDir> <id>');
  process.exit(2);
}

const specFile = join(dir, `${id}.json`);
const sockFile = join(dir, `${id}.sock`);

const spec = JSON.parse(readFileSync(specFile, 'utf8'));
const nodePty = await import('node-pty').then(namespace => namespace.default ?? namespace);

const { openScreen } = await import('./holdscreen.mjs');
const LINGER_MS = Number(process.env.TERM_LINGER_MS || 5 * 60_000);
const SCROLLBACK = Number(process.env.TERM_SCROLLBACK_LINES || 5000);

// the holder's own knobs are not the shell's (2026-10-14; the server keeps its own from every drawer, drawerEnv)
const ptyEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^TERM_(LINGER_MS|SCROLLBACK_LINES|ENGINE)$/.test(key)),
);

const clamp = (cols, rows) => [Math.min(500, Math.max(20, cols | 0)), Math.min(200, Math.max(5, rows | 0))];

const meta = { ...spec, holderPid: process.pid, pid: null, exited: null, exitedAt: null, ran: null };

// A run (spec.run, 2026-12-20: a plugin's runInTab): its command in the shell a drawer's claude goes through, in that
// shell's environment and never its argv, which `ps` shows anyone. Its line is said first, dim. Its end is marked in the
// output with its code behind RUN_MARK, a token the command cannot read (unset before it runs); the holder finds it and
// says `ran`, and a terminal draws no OSC it does not know. Ended well, or by ⌃C, the shell ends and its tab goes with
// it; failed, an interactive shell takes the tab over below its output, yours to read it and run it again.
const RUN_MARK = randomBytes(12).toString('hex');
const RUN_RAN = new RegExp(`\\x1b\\]6973;${RUN_MARK};(\\d+)\\x07`);
const RUN_TAIL = 256; // a run's last output kept, for a mark split across two chunks

const RUN_SH = String.raw`peix_run=$PEIXAIRADA_RUN peix_mark=$PEIXAIRADA_RUN_MARK
unset PEIXAIRADA_RUN PEIXAIRADA_RUN_MARK
printf '\033[2m$ %s\033[0m\n' "$peix_run"
eval "$peix_run"
peix_code=$?
printf '\033]6973;%s;%d\007' "$peix_mark" "$peix_code"
{ [ "$peix_code" -eq 0 ] || [ "$peix_code" -eq 130 ]; } && exit "$peix_code"
printf '\n\033[31mexit %d\033[0m: this shell is yours now, and exit closes it\n' "$peix_code"
exec "$0" -l -i`;

let runTail = '';

// written beside itself and renamed over: in place, a full disk left it empty, and the next server found no drawer in it
const save = () => {
  const tmp = `${specFile}.tmp`;

  try {
    writeFileSync(tmp, JSON.stringify(meta));
    renameSync(tmp, specFile);
  } catch (error) {
    console.error(`could not save ${specFile}: ${error.message}`);
    rmSync(tmp, { force: true });
  }
};

let proc;

// A socket path past the system's limit (103 bytes on macOS) cannot be listened on: found out after the PTY was up, the
// holder died with claude in it and nothing said why (2026-10-14). Said in the meta, before anything is spawned (the
// server checks it first too).
if (Buffer.byteLength(sockFile) > SOCK_PATH_MAX) {
  meta.error = `the socket path is too long: ${sockFile} is ${Buffer.byteLength(sockFile)} bytes, this system takes ${SOCK_PATH_MAX}`;
  save();
  console.error(meta.error);
  process.exit(1);
}

const [cols, rows] = clamp(spec.cols, spec.rows);

// The screen before the PTY (2026-12-19): what the PTY says before anyone listens is lost, and loading the WebAssembly
// is a wait. Which engine keeps it is said in the meta, so the server's hello carries it, and why, when it fell back.
const { screen, why } = await openScreen({ cols, rows, history: SCROLLBACK, engine: process.env.TERM_ENGINE });

meta.engine = screen.engine;
if (why) console.error(`the screen is xterm's: ${why}`);

try {
  // A shell holder (spec.shell) is the login shell itself, interactive, in the folder; the chat's runs claude through one,
  // and an editor's (spec.editor, 2026-10-21: vim) its editor. `sh` is the server's choice (the login shell, zsh or bash
  // for claude); a spec from before 2026-09-28 has none. `disclaim` (2026-11-23): claude through lib/disclaim.c, its own
  // responsible process to macOS — the same pid, so the registry's is still the PTY's. A run's (spec.run) is RUN_SH.
  const launch = spec.disclaim ? [spec.disclaim, spec.bin] : [spec.bin];
  const sh = spec.sh || FALLBACK_SHELL;

  proc = nodePty.spawn(
    sh,
    spec.run
      ? ['-l', '-i', '-c', RUN_SH, sh]
      : spec.shell && !spec.editor
        ? ['-l', '-i']
        : ['-l', '-i', '-c', 'exec "$0" "$@"', ...launch, ...(spec.args || [])],
    {
      name: 'xterm-256color',
      cols,
      rows,
      cwd: spec.cwd,
      env: spec.run ? { ...ptyEnv, PEIXAIRADA_RUN: String(spec.run.command), PEIXAIRADA_RUN_MARK: RUN_MARK } : ptyEnv,
    },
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
  if (spec.run && meta.ran === null) heardRun(data);
});

/** A run's output, looked through for its end's mark (RUN_SH): its code kept in the meta and said. */
function heardRun(data) {
  const text = runTail + data;
  const found = RUN_RAN.exec(text);

  runTail = text.slice(-RUN_TAIL);
  if (!found) return;
  meta.ran = Number(found[1]);
  save();
  all({ t: 'ran', code: meta.ran });
}

// The log is this process's own stdout, open until the exit: unlinked here it goes with the process (146 of them for 75
// drawers before, 2026-09-27); a holder that dies without coming here leaves its log for the server's boot to clear.
// By a signal, not `process.exit`: Node's own way out can wait for good on a compile thread that waits on it
// (nodejs/node#67596), and two holders with no drawer were found standing days later. All is saved and said by here.
function quit() {
  for (const file of [sockFile, specFile, join(dir, `${id}.log`)]) {
    try {
      unlinkSync(file);
    } catch {
      // never made, or the server's boot cleared it already
    }
  }

  process.kill(process.pid, 'SIGKILL');
}

proc.onExit(({ exitCode }) => {
  meta.exited = exitCode ?? 0;
  meta.exitedAt = new Date().toISOString();
  save();
  all({ t: 'exit', code: meta.exited });
  setTimeout(quit, LINGER_MS);
});

// One resize at a time, to the newest size asked for: xterm's grow parks the cursor behind the parser (refit), and a shrink
// that came meanwhile used to land first and be undone by it — the screen at one size, the PTY at another. (Ghostty's
// resize is done on return, so none of this waits there.)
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

  screen.resize(cols, rows, () => {
    resizing = false;
    for (const job of held.splice(0)) toScreen(job);
    resizeScreen();
  });
}

// What is typed, on its way to the PTY. A program that does not read leaves the terminal's queue full at about 1 KB, and
// the PTY then refuses every byte: node-pty's own write asks again on every turn of the event loop, a whole core for as
// long as the program ran, so the writes are made here and wait longer each time.
const typedQ = [];
const ASK_MS = [5, 100];
let askMs = ASK_MS[0];
let asking = null; // the timer of the next try
let writing = false;

function toPty(data) {
  if (meta.exited !== null || !data) return;
  // Linux takes more than its queue holds, and a ⌃C waits its turn behind it: nothing here tells, so each one is asked
  if (data === '\x03' && (typedQ.length || IS_LINUX) && signals()) dropTyped();
  typedQ.push(Buffer.from(data, 'utf8'));
  if (!writing && !asking) writeOn();
}

function writeOn() {
  asking = null;
  if (meta.exited !== null) typedQ.length = 0;
  if (!typedQ.length) return;
  const part = typedQ[0];

  writing = true;

  write(proc.fd, part, (error, count) => {
    writing = false;

    if (error?.code === 'EAGAIN') {
      asking = setTimeout(writeOn, askMs);
      askMs = Math.min(ASK_MS[1], askMs * 2);
      return;
    }

    if (error) {
      typedQ.length = 0; // the PTY closed: its exit is on its way
      return;
    }

    askMs = ASK_MS[0];

    if (typedQ[0] === part) {
      if (count < part.length) typedQ[0] = part.subarray(count);
      else typedQ.shift();
    }

    writeOn();
  });
}

/** Whether ⌃C is the terminal's to act on (its `isig`), or a key as any other, a program's in raw mode. Asked of stty
 *  only when it would wait behind what a program does not read. */
function signals() {
  const said = spawnSync('/bin/stty', ['-a'], { stdio: [proc.fd, 'pipe', 'ignore'], encoding: 'utf8', timeout: 1000 });

  return /(?:^|\s)isig\b/.test(said.stdout || '');
}

/** What was typed and not read, gone, as a terminal does at ⌃C: here, and in the PTY's own queue, whose lines are read off
 *  its other end, or the ⌃C is refused as well, the program goes on, and the lines run in the shell after it. */
function dropTyped() {
  clearTimeout(asking);
  asking = null;
  typedQ.length = 0;
  let end = null;

  try {
    end = openSync(proc.ptsName, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY);
    const line = Buffer.alloc(4096);

    while (readSync(end, line, 0, line.length, null) > 0);
  } catch {
    // nothing more to read (EAGAIN), or no other end to open: the ⌃C goes in as it can
  } finally {
    if (end !== null) closeSync(end);
  }
}

// What the holder knows of a shell's line (2026-12-20), for a command the board types there (typeInShell): not zsh's
// buffer — the screen holds cells, and nothing in them tells a prompt from a typed word — but every key that reached
// the PTY, and which process has its foreground. `typed`: a key since the last ⏎ or ⌃C, the terminal's own answers
// (a cursor report, device attributes, a colour, focus) aside, a line break inside a bracketed paste part of the line.
let typed = false;
let pasting = false;

const ANSWERS = /\x1b\[[?>]?[\d;]*[Rcn]|\x1b\[[IO]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1bP[^\x1b]*\x1b\\/g;

function heard(data) {
  for (const part of data.replace(ANSWERS, '').split(/(\x1b\[20[01]~)/)) {
    if (part === '\x1b[200~' || part === '\x1b[201~') pasting = part === '\x1b[200~';
    else if (part && pasting) typed = true;
    else if (part) {
      const end = Math.max(part.lastIndexOf('\r'), part.lastIndexOf('\n'), part.lastIndexOf('\x03'));

      typed = end < part.length - 1;
    }
  }
}

/** Why a command typed now would not stand on a line of its own: a key typed and not yet run, or a program in the
 *  foreground (`git commit`'s editor, a build) — null when the shell itself waits on an empty line. */
function lineBusy() {
  if (meta.exited !== null) return 'it has ended';
  const own = basename(spec.sh || FALLBACK_SHELL);
  let running;

  try {
    running = basename(proc.process || own); // a Linux gives the path it was run by
  } catch (error) {
    running = `a program not named (${error.message})`; // taken as busy, never as free
  }

  if (running !== own && running !== `-${own}`) return `${running} is running in it`;
  return typed ? `something is typed on its line, unrun` : null;
}

function handle(client, message) {
  if (message.t === 'in' && typeof message.d === 'string') {
    toPty(message.d);
    heard(message.d);
  } else if (message.t === 'line') {
    send(client, { t: 'line', n: message.n, busy: lineBusy() });
  } else if (message.t === 'resize' && message.cols > 0 && message.rows > 0) {
    const [cols, rows] = clamp(message.cols, message.rows);

    try {
      if (meta.exited === null) {
        proc.resize(cols, rows);
        all({ t: 'sized', cols: message.cols, rows: message.rows });
      }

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
      screen.parsed(() =>
        send(client, {
          t: 'snap',
          d: screen.save(),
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
  // same place in the parser's queue, through parsed() like the snapshot — a clear that jumps that queue wipes
  // only what has been parsed, and the rest lands afterwards and paints the screen back.
  else if (message.t === 'clear') {
    seq++;
    all({ t: 'clear', seq });
    toScreen(() => screen.parsed(() => screen.clear()));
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
