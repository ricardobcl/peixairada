#!/usr/bin/env node
// A stand-in for `claude` in tests: the shapes of the real thing that the board depends on, none of the cost.
//   fakeclaude.mjs [--resume <id> [--fork-session] | --session-id <uuid>] [--agent <name>] [-- <prompt>]      (what the server passes)
// It registers in $CLAUDE_DIR/sessions/<pid>.json like the CLI, appends user/assistant lines to the chat's
// transcript under $CLAUDE_DIR/projects/<slug>/<id>.jsonl, and draws a TUI the way Claude Code does: the
// transcript scrolls above, a live region sits at the bottom (rule · prompt · rule · three status lines), the
// status timer rewrites only its own cells every second, and a resize (SIGWINCH) repaints the whole region —
// which is exactly the behaviour behind the truncated-replay bug of 2026-09-20, and what the drawer tests need.
// FAKE_BOOT_MS is how long it takes to draw anything. FAKE_TUI=fullscreen draws as `tui: fullscreen` does instead (see paint). It refuses to run without CLAUDE_DIR set to
// something other than ~/.claude: it must never write the real one.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { homedir, userInfo } from 'node:os';
import { randomUUID } from 'node:crypto';
import { procStartOf } from '../../lib/platform.mjs';

// asked which it is: too old for the board's plugin (server/slack/inchat.mjs) unless a test says otherwise
if (process.argv[2] === '--version') {
  console.log(`${process.env.FAKE_VERSION || '1.0.0'} (Claude Code)`);
  process.exit(0);
}

const CLAUDE_DIR = process.env.CLAUDE_DIR;

// The real one by what it is, not how it is spelt (2026-10-03: a string compare let `~/.claude/`, `~/.Claude`, a
// symlink, a folder under it, and any run with $HOME pointed elsewhere — config.test does — write the real registry).
// Every folder from CLAUDE_DIR up is compared by device and inode with ~/.claude, for $HOME's home and the account's.
const inode = path => {
  try {
    const stats = statSync(path);

    return `${stats.dev}:${stats.ino}`;
  } catch {
    return null;
  }
};

const realClaude = new Set([homedir(), userInfo().homedir].map(home => inode(join(home, '.claude'))).filter(Boolean));

const underReal = dir => {
  for (let folder = resolve(dir); ; folder = dirname(folder)) {
    if (realClaude.has(inode(folder))) return true;
    if (dirname(folder) === folder) return false;
  }
};

if (!CLAUDE_DIR || underReal(CLAUDE_DIR)) {
  console.error('fakeclaude: CLAUDE_DIR must point at a fixture, never the real ~/.claude');
  process.exit(2);
}

// `--` and a prompt after it (2026-10-31, the board's Send to…): the first prompt, sent once the screen is up, as
// Claude Code does with its positional one
const all = process.argv.slice(2);
const dd = all.indexOf('--');

const args = dd >= 0 ? all.slice(0, dd) : all;
const firstPrompt = dd >= 0 ? all.slice(dd + 1).join(' ') : null;

const arg = flag => {
  const index = args.indexOf(flag);

  return index >= 0 ? args[index + 1] : null;
};

// `stop <job>` (2026-11-04): a background session ended by its id, as Claude Code does; the process is the registry's, whatever it is
const inRegistry = job => {
  const dir = join(CLAUDE_DIR, 'sessions');

  for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    if (!name.endsWith('.json')) continue;

    try {
      const entry = JSON.parse(readFileSync(join(dir, name), 'utf8'));

      if (entry.jobId === job) return { ...entry, file: join(dir, name) };
    } catch {
      // half written, or gone since the listing: not this job's
    }
  }

  return null;
};

if (args[0] === 'stop') {
  const entry = inRegistry(args[1]);

  if (!entry) {
    console.error(`no such session: ${args[1]}`);
    process.exit(1);
  }

  try {
    process.kill(entry.pid, 'SIGTERM');
  } catch {
    // it ended already
  }

  try {
    unlinkSync(entry.file);
  } catch {
    // gone already: the chat cleared its own on the way out
  }

  process.exit(0);
}

// `attach <job>` (2026-11-04): a background session on this terminal. The client registers nothing, and its end leaves the session running
const attached = args[0] === 'attach' ? inRegistry(args[1]) : null;

if (args[0] === 'attach' && !attached) {
  console.error(`no such session: ${args[1]}`);
  process.exit(1);
}

// `--session-id <uuid>` (2026-10-31): a new chat under the id the board picked, as Claude Code takes one; with --resume
// only beside --fork-session, as Claude Code refuses it otherwise
if (arg('--session-id') && arg('--resume') && !args.includes('--fork-session')) {
  console.error(
    'Error: --session-id can only be used with --continue or --resume if --fork-session is also specified.',
  );

  process.exit(1);
}

// `--resume <id> --fork-session [--session-id <uuid>]`: a copy of that chat under a new id, the chat itself untouched — its
// lines written into the copy's file with its first word, each under the new id and keeping its uuid (2026-11-04, measured:
// until that word there is no file; this wrote it at the start, and what that hid was a chat with no way back)
const forkOf = args.includes('--fork-session') ? arg('--resume') : null;

let sessionId =
  attached?.sessionId ||
  (forkOf ? arg('--session-id') || randomUUID() : arg('--resume') || arg('--session-id') || randomUUID());

const cwd = process.cwd();

// `--agent <name>` (2026-11-06): the chat as that agent, as Claude Code 2.1.319 takes it — one of the folder's (its
// `.claude/agents` and up, to its git root), yours, an enabled plugin's or its own, else it ends at once saying which there
// are; '' is none, over a folder's settings' own. The transcript's first line says it (`agent-setting`), the registry's
// `agent` the flag's. A resume keeps the transcript's.
const jsonAt = path => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};

const mdNames = dir => {
  try {
    return readdirSync(dir)
      .filter(name => name.endsWith('.md'))
      .map(name => (/^name:\s*(\S+)/m.exec(readFileSync(join(dir, name), 'utf8')) || [null, name.slice(0, -3)])[1]);
  } catch {
    return [];
  }
};

const agentFlag = args.includes('--agent') ? (arg('--agent') ?? '') : null;

const settings = [
  join(CLAUDE_DIR, 'settings.json'),
  join(cwd, '.claude', 'settings.json'),
  join(cwd, '.claude', 'settings.local.json'),
].map(jsonAt);

let agent =
  agentFlag ??
  (arg('--resume') && !args.includes('--fork-session')
    ? null
    : [2, 1, 0].map(index => settings[index]?.agent).find(value => typeof value === 'string' && value) || null);

if (agentFlag) {
  const known = [
    'claude',
    'Explore',
    'general-purpose',
    'Plan',
    'statusline-setup',
    ...mdNames(join(CLAUDE_DIR, 'agents')),
  ];

  for (let dir = cwd; dir !== homedir(); dir = dirname(dir)) {
    known.push(...mdNames(join(dir, '.claude', 'agents')));
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) break;
  }

  const plugins = jsonAt(join(CLAUDE_DIR, 'plugins', 'installed_plugins.json'))?.plugins || {};

  for (const [key, on] of Object.entries(Object.assign({}, ...settings.map(config => config?.enabledPlugins || {})))) {
    if (on === true && plugins[key]?.[0]?.installPath) {
      known.push(...mdNames(join(plugins[key][0].installPath, 'agents')).map(name => `${key.split('@')[0]}:${name}`));
    }
  }

  if (!known.includes(agentFlag)) {
    console.error(`--agent '${agentFlag}' not found. Available agents: ${known.join(', ')}`);
    process.exit(1);
  }
}

if (!agent) agent = null;
const slug = cwd.replace(/[/.]/g, '-');
const projDir = join(CLAUDE_DIR, 'projects', slug);
let file = join(projDir, `${sessionId}.jsonl`);

const sessDir = join(CLAUDE_DIR, 'sessions');
const regFile = join(sessDir, `${process.pid}.json`);

mkdirSync(projDir, { recursive: true });
mkdirSync(sessDir, { recursive: true });

// resumed in another folder than its own (2026-10-19, a chat whose folder is gone): Claude Code finds the transcript by
// its id in whichever project folder has it, one alone, and writes on there
const foundById = id =>
  readdirSync(join(CLAUDE_DIR, 'projects'))
    .map(dir => join(CLAUDE_DIR, 'projects', dir, `${id}.jsonl`))
    .filter(path => existsSync(path));

if (arg('--resume') && !forkOf && !existsSync(file)) {
  const found = foundById(sessionId);

  if (found.length === 1) file = found[0];
}

let owedCopy = !forkOf
  ? null
  : () => {
      const src = foundById(forkOf)[0];

      if (src) {
        appendFileSync(
          file,
          readFileSync(src, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map(jsonLine => {
              try {
                const entry = JSON.parse(jsonLine);

                if ('sessionId' in entry) entry.sessionId = sessionId;
                return `${JSON.stringify(entry)}\n`;
              } catch {
                return '';
              }
            })
            .join(''),
        );
      }
    };

const now = () => new Date().toISOString();
let parent = null;
let owedAgent = agent && !(arg('--resume') && !forkOf); // a new chat's agent, written with its first line

const line = entry => {
  if (owedCopy) {
    const copy = owedCopy;

    owedCopy = null;
    copy();
  }

  if (owedAgent) {
    owedAgent = false;
    appendFileSync(file, `${JSON.stringify({ type: 'agent-setting', agentSetting: agent, sessionId })}\n`);
  }

  appendFileSync(file, `${JSON.stringify(entry)}\n`);
};

function userLine(text) {
  const uuid = randomUUID();

  line({
    parentUuid: parent,
    isSidechain: false,
    type: 'user',
    message: { role: 'user', content: [{ type: 'text', text }] },
    uuid,
    timestamp: now(),
    userType: 'external',
    entrypoint: 'cli',
    cwd,
    sessionId,
    version: 'fake',
    gitBranch: 'main',
  });

  parent = uuid;
}

// An answer that is an error, written as Claude Code writes one of its own: a plan's limit, back FAKE_LIMIT_S later, or the
// API's (2026-12-31)
const errorOf = text =>
  /^You’ve hit your .*limit/.test(text)
    ? {
        ...{ isApiErrorMessage: true, error: 'rate_limit' },
        quotaLimits: {
          ...{ status: 'rejected', rateLimitType: 'five_hour' },
          resetsAt: Math.floor(Date.now() / 1000) + Number(process.env.FAKE_LIMIT_S || 7200),
        },
      }
    : /^API Error:/.test(text)
      ? { isApiErrorMessage: true, error: 'server_error' }
      : null;

function assistantLine(text, stop = 'end_turn') {
  const uuid = randomUUID();
  const error = errorOf(text);

  line({
    parentUuid: parent,
    isSidechain: false,
    type: 'assistant',
    message: {
      model: error ? '<synthetic>' : 'fake-1',
      id: `msg_${uuid.slice(0, 8)}`,
      type: 'message',
      role: 'assistant',
      content: [{ type: 'text', text }],
      stop_reason: error ? 'stop_sequence' : stop,
    },
    ...error,
    uuid,
    timestamp: now(),
    entrypoint: 'cli',
    cwd,
    sessionId,
    version: 'fake',
  });

  parent = uuid;
}

// FAKE_SCREEN's `replies` (2026-10-16, the README's clips): a prompt's own answer, for the one a clip types
// FAKE_LOOK=<file> (2026-12-23): what it answers to words the board typed into a chat that waits, by the file as it is
// then; none, that nothing is new
const looked = text => {
  if (!text.includes('[peixAIrada typed this')) return undefined;

  try {
    return readFileSync(process.env.FAKE_LOOK || '', 'utf8');
  } catch {
    return 'Nothing new. It still waits on its author.';
  }
};

const reply = text =>
  looked(text) ??
  SCREEN?.replies?.[text] ??
  `You said: ${text}\n\nThis is the fake claude — one paragraph, one code fence, done.\n\n\`\`\`sh\necho ${JSON.stringify(text)}\n\`\`\``;

// ---- interactive ----
// The registry file, rewritten on each change of state as the real one does: busy for a turn, idle between them.
// procStart as Claude Code writes it on this system (2026-10-14; lib/platform.mjs) — what the
// board holds a pid against before it signals one (sameProcess); without it every check took the no-procStart shortcut.
const t0reg = Date.now();

const procStart = procStartOf(process.pid);

const register = (status = 'idle', waitingFor) =>
  attached ||
  writeFileSync(
    regFile,
    JSON.stringify({
      pid: process.pid,
      procStart,
      sessionId,
      cwd,
      startedAt: t0reg,
      version: 'fake',
      kind: 'interactive',
      entrypoint: 'cli',
      name: `fake-${basename(cwd)}`,
      status,
      ...(waitingFor && { waitingFor }),
      statusUpdatedAt: Date.now(),
      ...(agentFlag && { agent: agentFlag }),
    }),
  );

// FAKE_TRUST=<file>, while that file is there (2026-12-31): the folder is not trusted, and the question stands before
// anything is registered, on No as Claude Code's starts: ⏎ ends it with its words, `1` goes on.
if (process.env.FAKE_TRUST && existsSync(process.env.FAKE_TRUST)) {
  process.stdin.setRawMode?.(true);
  process.stdin.setEncoding('utf8');

  process.stdout.write(
    `Do you trust the files in this folder?\r\n${cwd}\r\n\r\n  1. Yes, proceed\r\n❯ 2. No, exit\r\n`,
  );

  const key = await new Promise(pressed => {
    process.stdin.on('data', function heard(data) {
      if (!/[1\r]/.test(String(data))) return;
      process.stdin.off('data', heard);
      pressed(String(data));
    });
  });

  if (!key.includes('1')) {
    process.stdout.write('\r\nClaude Code did not start: this folder is not trusted.\r\n');
    process.exit(1);
  }

  process.stdout.write('\x1b[2J\x1b[H');
}

register();
if (process.env.FAKE_BOOT_MS) await new Promise(up => setTimeout(up, Number(process.env.FAKE_BOOT_MS)));

const bye = code => {
  try {
    unlinkSync(regFile);
  } catch {
    // gone already: a `stop` took it
  }

  out(`${FULL ? '\x1b[?1049l' : ''}\x1b[?2004l\x1b[?1004l\x1b[?25h\n`);
  process.exit(code);
};

for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => bye(sig === 'SIGHUP' ? 129 : 143));

// What is drawn waits behind an answer to a resize being written (FAKE_ANSWER, below): a chunk ends anywhere, in an escape.
let sink = null;

const out = text => {
  if (sink) sink.push(text);
  else process.stdout.write(text);
};

const cols = () => process.stdout.columns || 80;
const rows = () => process.stdout.rows || 24;

const LIVE = 6; // rule, prompt, rule, status ×3
// FAKE_TUI=fullscreen is Claude Code's `tui: fullscreen` (2026-10-11): the alternate screen, the transcript drawn from
// the top under a blank first row and the live region pinned to the bottom, the newest lines kept once it overflows,
// every change a whole repaint (paint). What say() put up since the last commit() the next say() replaces — a reply
// growing in place, as it does there, rather than each step of it scrolling away.
const FULL = process.env.FAKE_TUI === 'fullscreen';
// FAKE_SCREEN=<file.json> (2026-10-11, the README's drawer shot): `{ screen: [lines], status: [three lines] }` drawn in
// place of the banner and the history, and of the status lines under the prompt — the timer still; `replies` (2026-10-16)
// maps a prompt to its answer. In a scenario with FAKE_TUI=fullscreen: inline it is drawn once, for the size a drawer
// starts at, and a slow page is at its own by then (2026-12-26).
const SCREEN = process.env.FAKE_SCREEN ? JSON.parse(readFileSync(process.env.FAKE_SCREEN, 'utf8')) : null;

// How a resize is answered (2026-11-05). By default the whole region at once, in one write. FAKE_ANSWER=real as Claude
// Code 2.1.318 was measured to: its modes at once, then, FAKE_ANSWER_MS later (6-23 there), ESC[2J and the whole screen
// in chunks of 1020 bytes, FAKE_ANSWER_GAP_MS apart — wider than the real ones (under 1 ms), to land a frame in it.
// FAKE_ANSWER=silent, none at all. FAKE_STREAM_MS a line rewritten that often, however busy a turn can be. A prompt
// `fake real|silent|slow <ms>|stream <ms>` changes them mid-chat.
// FAKE_SIZE_MARK: the size the screen was drawn for on its first and last rows, `<<cols x rows>>`, so a frame says
// what it was drawn for (lib/framewatch.mjs): the wrong size is a stale screen, one mark alone a torn one.
let ANSWER = process.env.FAKE_ANSWER || '';
let ANSWER_MS = Number(process.env.FAKE_ANSWER_MS ?? 10);
let STREAM_MS = Number(process.env.FAKE_STREAM_MS || 0);

const ANSWER_GAP = Number(process.env.FAKE_ANSWER_GAP_MS || 0);
const SIZE_MARK = !!process.env.FAKE_SIZE_MARK;

const sizeMark = () => (SIZE_MARK ? `<<${cols()}x${rows()}>>` : '');

let shown = [];
let mark = 0;

const commit = () => {
  mark = shown.length;
};

const t0 = Date.now();

let input = '';
let lastSent = ''; // what ↑ brings back into an empty prompt
let cur = 0;
let tokens = 12300;
let dollars = 0; // the prompt's text and the cursor in it, in code points

const rule = () => '─'.repeat(cols());

const elapsed = () => {
  const seconds = Math.floor((Date.now() - t0) / 1000);

  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
};

const status2prefix = () =>
  `  ctx ${(tokens / 1000).toFixed(1)}K/1.0M ${'▓'.repeat(Math.max(1, Math.round(tokens / 100000)))}${'░'.repeat(10 - Math.max(1, Math.round(tokens / 100000)))} ${Math.round(tokens / 10000)}% | elapsed `;

const status2suffix = () => ` | cost $${dollars.toFixed(2)} | 🧩 fake`;
const at = (row, col) => `\x1b[${row};${col}H`;
let lastRows = 0;
let fresh = false; // nothing said yet but its opening

/** The live region erased, the cursor on the row it is drawn from, at the bottom of the screen. In another height the old
 *  region is where the terminal put it: a grow pulls down as much of the history as there is, a shrink drops the rows
 *  under the cursor and scrolls the rest. Its cursor went with it, still on the prompt's row, so the erase goes from the
 *  rule right over that, and the newlines scroll the transcript up where the region has no room left. A row counted from
 *  the old height was one of the transcript's after a grow, and its last lines went (2026-12-26). What a narrower screen
 *  wrapped of the old rules can stay above, as under any inline app. */
function clearLive() {
  if (lastRows && lastRows !== rows()) out(`\x1b[A\r\x1b[J${'\n'.repeat(LIVE - 1)}`);
  lastRows = rows();
  out(`${at(lastRows - LIVE + 1, 1)}\x1b[J`);
}

/** The live region, drawn whole at the bottom of the screen — what SIGWINCH and every turn end do. */
function drawLive() {
  const top = rows() - LIVE + 1;

  out('\x1b[?25l');
  clearLive();
  out(`\x1b[2m${rule()}\x1b[0m\n`);
  out(`\x1b[1m❯\x1b[0m ${promptText()}\n`);
  out(`\x1b[2m${rule()}\x1b[0m\n`);

  if (SCREEN) out([0, 1, 2].map(index => SCREEN.status?.[index] || '').join('\n'));
  else {
    out(
      `${fitW(
        `  📂 ${basename(cwd)} | 🌿 main | \x1b[32mFake 1\x1b[0m | 💪 \x1b[33mtest\x1b[0m | 🆔 \x1b[35m${sessionId.slice(0, 8)}\x1b[0m`,
      )}\n`,
    );

    out(`${fitW(`${status2prefix()}${elapsed()}\x1b[33m${status2suffix()}\x1b[0m`)}\n`);
    out(fitW(`${sizeMark()}  \x1b[33m⏵⏵ fake mode on\x1b[0m (shift+tab to cycle) · ← for agents`));
  }

  out(`${at(top + 1, 3 + cur)}\x1b[?25h`);
}

/** The prompt's text as its one row shows it: a newline (Shift+Enter) as ⏎ — the real one grows the box a row instead. */
const promptText = () => input.replace(/\n/g, '⏎');

/** The prompt's row alone, after an edit: the text, the rest of the row cleared, the cursor where it is in the text. */
function drawPrompt() {
  const top = rows() - LIVE + 1;

  out(`${at(top + 1, 1)}\x1b[2K\x1b[1m❯\x1b[0m ${promptText()}${at(top + 1, 3 + cur)}`);
}

/** A line of FAKE_SCREEN's wrapped at its words to the width, the rest under its text — after a ⏺, a >, a ⎿ or a list's
 *  dash —, as Claude Code wraps; its colours carry over, the terminal keeping them across the rows. */
const visible = text => [...text.replace(/\x1b\[[0-9;]*m/g, '')].length;

function wrapScreen(text, width) {
  if (visible(text) <= width) return [text];

  const ind = ' '.repeat(/^\s*(?:(?:⏺|>|⎿|-)\s+)?/.exec(text.replace(/\x1b\[[0-9;]*m/g, ''))[0].length);
  const out = [];

  let cur = null;

  for (const word of text.split(' ')) {
    if (cur !== null && visible(cur.trim()) && visible(cur) + 1 + visible(word) > width) {
      out.push(cur);
      cur = ind + word;
    } else cur = cur === null ? word : `${cur} ${word}`;
  }

  return [...out, cur];
}

/** Under the mark, a status line no wider than the screen: one that wraps scrolls the mark off the top. */
const fitW = text => (SIZE_MARK ? clipTo(text, cols() - 4) : text); // four for the wide glyphs, which count one here

/** A line cut at the width, its escapes all kept. */
function clipTo(text, width) {
  let count = 0;
  let clipped = '';

  for (const part of text.split(/(\x1b\[[0-9;]*m)/)) {
    if (part.startsWith('\x1b')) {
      clipped += part;
      continue;
    }

    for (const ch of part) {
      if (count < width) {
        clipped += ch;
        count++;
      }
    }
  }

  return clipped;
}

function paint() {
  // under the mark, every line within the width (2026-11-05): the real one never lets a line wrap, and an autowrapped row
  // drawn over is one the serialize addon brings back wrong, in the holder's snapshot the soak compares with
  const all = SCREEN
    ? shown.flatMap(text => wrapScreen(text, cols()))
    : SIZE_MARK
      ? shown.map(text => clipTo(text, cols()))
      : shown;

  const view = all.slice(Math.max(0, all.length - (rows() - LIVE - 1)));

  out(`\x1b[?25l\x1b[H\x1b[2J${sizeMark()}${view.map((text, index) => at(index + 2, 1) + text).join('')}`);
  lastRows = 0;
  drawLive();
}

/** Only the timer's cells — Claude Code's status bar does the same, so a replay that starts after the paint shows lone digits. */
function tick() {
  if (SCREEN) return;
  const col = status2prefix().length + 1;

  if (SIZE_MARK && col + 8 > cols() - 4) return; // its cells cut off the line: written past the edge, they would wrap onto the mark
  out(`\x1b7${at(rows() - 1, col)}${elapsed()}\x1b8`);
}

/** Transcript text goes above the live region: erase it, print, make room, draw it again at the bottom. */
function say(lines) {
  fresh = false;

  if (FULL) {
    shown.splice(mark, Infinity, ...lines);
    return paint();
  }

  clearLive();
  out(`${lines.join('\n')}\n${'\n'.repeat(LIVE - 1)}`);
  drawLive();
}

async function turn(text) {
  const knob = /^fake (real|silent|slow|stream)(?: (\d+))?$/.exec(text);

  if (knob) {
    const [, mode, ms] = knob;

    if (mode === 'stream') stream(Number(ms));
    else {
      ANSWER = mode === 'slow' ? 'real' : mode;
      if (mode === 'slow') ANSWER_MS = Number(ms);
      else ANSWER_MS = 10;
    }
  }

  register('busy');
  userLine(text);
  say([...text.split('\n').map((textLine, index) => `${index ? '  ' : '\x1b[36m>\x1b[0m '}${textLine}`), '']);
  commit();
  tokens += 900 + text.length * 7;
  dollars += 0.01;
  const answer = reply(text);
  const chunks = answer.split('\n');
  const acc = [];
  // `slow <s>` keeps the turn going that many seconds — a chat that stays clauding, for the tests
  const slow = /^slow (\d+)/.exec(text);

  if (slow) {
    say(['\x1b[2m✻ Working slowly…\x1b[0m']);
    await new Promise(res => setTimeout(res, Math.min(600, +slow[1]) * 1000));
  }

  for (const chunk of chunks) {
    acc.push(chunk);
    say(['\x1b[2m● fake is thinking…\x1b[0m', ...acc]);
    await new Promise(res => setTimeout(res, 60));
  }

  assistantLine(answer);
  register('idle');
  say([`\x1b[32m●\x1b[0m ${chunks[0]}`, ...chunks.slice(1), '', `\x1b[2m✻ Done in ${elapsed()}\x1b[0m`]);
  commit();
}

/** /compact, as Claude Code 2.1.28x writes it: the typed command as a plain prompt line first (no tags — it reads as a
 *  prompt), busy while it summarises, then the boundary, the summary, the command's own tagged lines — and no
 *  assistant line, so no end_turn (2026-09-29: the card stayed clauding after it). FAKE_COMPACT=unsaid: no prompt line,
 *  as 2.1.358 writes it (2026-12-24). */
async function compact() {
  register('busy');
  if (process.env.FAKE_COMPACT !== 'unsaid') userLine('/compact');
  say([`\x1b[36m>\x1b[0m /compact`, '\x1b[2m✻ Compacting conversation…\x1b[0m']);
  await new Promise(res => setTimeout(res, 600));

  const base = () => ({
    isSidechain: false,
    timestamp: now(),
    uuid: randomUUID(),
    userType: 'external',
    entrypoint: 'cli',
    cwd,
    sessionId,
    version: 'fake',
    gitBranch: 'main',
  });

  line({
    ...base(),
    parentUuid: null,
    type: 'system',
    subtype: 'compact_boundary',
    content: 'Conversation compacted',
    level: 'info',
  });

  line({
    ...base(),
    type: 'user',
    isCompactSummary: true,
    isVisibleInTranscriptOnly: true,
    message: {
      role: 'user',
      content: 'This session is being continued from a previous conversation that ran out of context.',
    },
  });

  line({
    ...base(),
    type: 'user',
    isMeta: true,
    message: {
      role: 'user',
      content:
        '<local-command-caveat>Caveat: The messages below were generated by the user while running local commands.</local-command-caveat>',
    },
  });

  line({
    ...base(),
    type: 'user',
    message: {
      role: 'user',
      content:
        '<command-name>/compact</command-name>\n            <command-message>compact</command-message>\n            <command-args></command-args>',
    },
  });

  line({
    ...base(),
    type: 'user',
    message: {
      role: 'user',
      content: '<local-command-stdout>Compacted (ctrl+o to see full summary)</local-command-stdout>',
    },
  });

  register('idle');
  say(['\x1b[2mCompacted (ctrl+o to see full summary)\x1b[0m', '']);
  commit();
}

process.stdin.setRawMode?.(true);
process.stdin.resume();
process.stdin.setEncoding('utf8');
// FAKE_FOLLOW: told of dark and light (mode 2031), it asks the ground again and prints the answer, as Claude Code's Auto
const FOLLOW = !!process.env.FAKE_FOLLOW;

if (FOLLOW) out('\x1b[?2031h');
out('\x1b[?2004h\x1b[?1004h'); // bracketed paste, focus reporting — the modes the real one sets; the snapshot must carry them
// History on resume: the transcript's last turns, the way Claude Code prints them back.
const history = [];

if (existsSync(file)) {
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    try {
      const entry = JSON.parse(raw);

      if (entry.type === 'agent-setting' && agentFlag === null) agent = entry.agentSetting || null;
      const text = entry.message?.content?.find?.(block => block.type === 'text')?.text;

      if (text && (entry.type === 'user' || entry.type === 'assistant')) {
        history.push(
          `${entry.type === 'user' ? '\x1b[36m>\x1b[0m' : '\x1b[32m●\x1b[0m'} ${text.split('\n')[0].slice(0, 200)}`,
        );
      }
    } catch {
      // a line that is not JSON (the last, half written): skipped, as Claude Code skips it
    }
  }
}

out(`${FULL ? '\x1b[?1049h' : ''}\x1b[2J\x1b[H`);

/** What it says as it starts. */
const opening = () =>
  SCREEN
    ? SCREEN.screen
    : [
        `\x1b[1mfake claude\x1b[0m · session ${sessionId}${forkOf ? ` (a branch of ${forkOf.slice(0, 8)})` : arg('--resume') ? ' (resumed)' : ''}${agent ? ` · as @${agent}` : ''} · ${cwd}`,
        ...history.slice(-8),
        '',
      ];

/** …said at the top of a clear screen. */
function open() {
  lastRows = 0;
  say(opening());
  fresh = true;
}

open();

commit();

/** /clear, as Claude Code does it: the same process goes on under a new session id — the registry file says so — with a
 *  fresh transcript and the screen started over. The board must follow the pid to the new chat (2026-09-20). The new
 *  transcript is written at once with the command's own lines — a caveat, the command, its empty output — which are
 *  no one's word (2026-09-28: the board took a chat with a file for one with a start, and the card sank to the bottom);
 *  the file comes before the registry says so, the order the board has to survive. */
function clearSession() {
  sessionId = randomUUID();
  file = join(projDir, `${sessionId}.jsonl`);
  parent = null;
  tokens = 12300;
  dollars = 0;
  owedAgent = !!agent; // /clear keeps the agent

  const base = () => ({
    isSidechain: false,
    timestamp: now(),
    uuid: randomUUID(),
    userType: 'external',
    entrypoint: 'cli',
    cwd,
    sessionId,
    version: 'fake',
    gitBranch: 'main',
  });

  line({
    ...base(),
    parentUuid: null,
    type: 'user',
    isMeta: true,
    message: {
      role: 'user',
      content:
        '<local-command-caveat>Caveat: The messages below were generated by the user while running local commands.</local-command-caveat>',
    },
  });

  line({
    ...base(),
    type: 'user',
    message: {
      role: 'user',
      content:
        '<command-name>/clear</command-name>\n            <command-message>clear</command-message>\n            <command-args></command-args>',
    },
  });

  line({
    ...base(),
    type: 'system',
    subtype: 'local_command',
    content: '<local-command-stdout></local-command-stdout>',
    level: 'info',
  });

  register();
  out('\x1b[2J\x1b[H');
  shown = [];
  mark = 0;
  say([`\x1b[1mfake claude\x1b[0m · session ${sessionId} (cleared) · ${cwd}`, '']);
  commit();
}

/** /resume <id> (2026-11-04): the same process goes on under that chat's id, and nothing refuses one already running elsewhere. */
function resumeSession(id) {
  const found = foundById(id)[0];

  if (!found) {
    say([`No conversation found with session ID: ${id}`, '']);
    commit();
    return;
  }

  sessionId = id;
  file = found;
  owedCopy = null;
  register();
  say([`\x1b[1mfake claude\x1b[0m · session ${sessionId} (resumed) · ${cwd}`, '']);
  commit();
}

setInterval(tick, 1000);
let answering = 0;

function answerResize() {
  const draw = FULL ? paint : drawLive;

  if (ANSWER === 'silent') return;

  // nothing said yet but the opening: all of it drawn again, as Claude Code draws its own (2026-12-24). A Linux has this
  // one painted before the page's first fit, and a grow then left the opening's rows where the region was erased
  if (!FULL && fresh) {
    out('\x1b[2J\x1b[H');
    return open();
  }

  if (!ANSWER) return draw();
  const gen = ++answering;

  out('\x1b[?2004h');

  setTimeout(() => {
    if (gen !== answering) return;
    const queued = sink || []; // behind the answer this one replaces

    sink = [];
    draw();
    const parts = [...sink, ...queued].join('').match(/[\s\S]{1,1020}/gu) || [];

    sink = [];

    const next = index => {
      if (gen !== answering) return;

      if (index === parts.length) {
        const held = sink;

        sink = null;
        for (const chunk of held) out(chunk);
        return;
      }

      process.stdout.write(parts[index]);
      if (ANSWER_GAP) setTimeout(next, ANSWER_GAP, index + 1);
      else setImmediate(next, index + 1);
    };

    next(0);
  }, ANSWER_MS);
}

process.stdout.on('resize', answerResize);

let streamed = 0;
/** @type {NodeJS.Timeout | number} */
let streamer = 0;

function stream(ms) {
  clearInterval(streamer);
  STREAM_MS = ms;
  if (ms) streamer = setInterval(() => out(`\x1b7${at(2, 1)}stream ${++streamed}\x1b8`), ms);
}

stream(STREAM_MS);

let ctrlC = 0;
let busy = false;
let focusView = false;

// The keys, read as a terminal app reads them (2026-10-14): escape sequences whole — focus reports, arrows and the
// edit keys, a bracketed paste —, Shift+Enter (the drawer's ESC CR) a newline in the prompt, the line-editing keys the
// drawer sends for the Mac's (⌃A ⌃E ⌃U ⌃K, ESC b / f / d, ESC DEL) acted on. Before, every ESC was dropped and the rest
// of its sequence typed — so a typed I, O or [ was dropped too, as the tail of a focus report, and ESC CR was Enter.
const cps = () => [...input];

const edit = (from, to, text = '') => {
  const chars = cps();

  chars.splice(from, to - from, ...text);
  input = chars.join('');
  cur = from + [...text].length;
};

const isWord = ch => /[\p{L}\p{N}_]/u.test(ch || '');

const lineStart = () => {
  const chars = cps();
  let index = cur;

  while (index > 0 && chars[index - 1] !== '\n') index--;
  return index;
};

const lineEnd = () => {
  const chars = cps();
  let index = cur;

  while (index < chars.length && chars[index] !== '\n') index++;
  return index;
};

const wordBack = () => {
  const chars = cps();
  let index = cur;

  while (index > 0 && !isWord(chars[index - 1])) index--;
  while (index > 0 && isWord(chars[index - 1])) index--;
  return index;
};

const wordAhead = () => {
  const chars = cps();
  let index = cur;

  while (index < chars.length && !isWord(chars[index])) index++;
  while (index < chars.length && isWord(chars[index])) index++;
  return index;
};

// every parameter byte (2026-11-25): an SGR mouse report, ESC [ < b ; x ; y M, is one sequence, not ESC [ and text typed
const CSI = /^\x1b\[([0-9:;<=>?]*)[\x20-\x2f]*([\x40-\x7e])/;

let pasting = false;
let dialog = false;

async function submit() {
  const text = input.trim();

  if (text) lastSent = text;
  input = '';
  cur = 0;
  if (text === '/exit' || text === '/quit') bye(0);
  if (text === '/clear') return clearSession();
  if (text.startsWith('/resume ')) return resumeSession(text.slice(8).trim());

  if (text === '/compact' && !busy) {
    busy = true;
    await compact();
    busy = false;
    return;
  }

  // /focus, the view toggle the board's header button types in (2026-09-20): the real one answers with exactly
  // this line, and the board reads it back off the screen to know which way it went.
  // /permission (2026-11-27): a permission dialog, as Claude Code's — the registry `waiting` on a `permission prompt`, and
  // the next ⏎ or digit its answer, said as `permission: approved` or `permission: refused` (the board's typed text
  // must never reach one: typed-text.mjs, terminals.test)
  if (text === '/permission') {
    dialog = true;
    register('waiting', 'permission prompt');
    say(['Do you want to proceed?', '\u276f 1. Yes', '  2. No', '']);
    commit();
    return;
  }

  if (text === '/focus') {
    focusView = !focusView;
    say([`\x1b[2mFocus view ${focusView ? 'enabled' : 'disabled'}\x1b[0m`, '']);
    commit();
    return;
  }

  if (text && !busy) {
    busy = true;
    await turn(text);
    busy = false;
  } else drawLive();
}

if (firstPrompt?.trim()) {
  setTimeout(async () => {
    busy = true;
    await turn(firstPrompt.trim());
    busy = false;
  }, 150);
}

process.stdin.on('data', async chunk => {
  const data = String(chunk); // a string already: stdin's encoding is utf8
  const was = input;
  const wasAt = cur;
  // read in one go with a ⏎ behind it, a text this long is a paste to Claude Code, and the ⏎ a new line (2026-12-26)
  const pasted = data.length > (data.includes('\x1b\r') ? 50 : 150);

  for (let offset = 0; offset < data.length;) {
    const rest = data.slice(offset);
    const ch = String.fromCodePoint(rest.codePointAt(0)); // a whole code point: an emoji is two halves

    if (pasting) {
      // a bracketed paste is text, its newlines too, up to its end
      const end = rest.indexOf('\x1b[201~');
      const text = (end < 0 ? rest : rest.slice(0, end)).replace(/\r\n?/g, '\n');

      edit(cur, cur, text);
      offset += end < 0 ? rest.length : end + 6;
      if (end >= 0) pasting = false;
      continue;
    }

    if (ch === '\x1b') {
      const csi = CSI.exec(rest);

      if (csi) {
        const [all, arg, fin] = csi;

        if (FOLLOW && fin === 'n' && /^\?997;[12]$/.test(arg)) out('\x1b]11;?\x1b\\');

        if (fin === 'A' && !input) edit(0, 0, lastSent);
        else if (fin === 'D') cur = Math.max(0, cur - 1);
        else if (fin === 'C') cur = Math.min(cps().length, cur + 1);
        else if (fin === 'H') cur = lineStart();
        else if (fin === 'F') cur = lineEnd();
        else if (fin === '~' && arg === '3') edit(cur, Math.min(cps().length, cur + 1));
        else if (fin === '~' && (arg === '1' || arg === '7')) cur = lineStart();
        else if (fin === '~' && (arg === '4' || arg === '8')) cur = lineEnd();
        else if (fin === '~' && arg === '200') pasting = true;
        offset += all.length;
        continue; // the rest — a focus report (I, O), a mouse report (M, m), down, a paste's end out of place — is nothing to the prompt
      }

      const ground = FOLLOW && /^\x1b\]11;(rgb:[\da-f/]+)(?:\x07|\x1b\\)/.exec(rest);

      if (ground) {
        say([`ground ${ground[1]}`, '']);
        commit();
        offset += ground[0].length;
        continue;
      }

      const next = rest[1];

      if (next === 'O' && rest.length > 2) {
        // SS3: the arrows in the application mode
        const fin = rest[2];

        if (fin === 'D') cur = Math.max(0, cur - 1);
        else if (fin === 'C') cur = Math.min(cps().length, cur + 1);
        else if (fin === 'H') cur = lineStart();
        else if (fin === 'F') cur = lineEnd();
        offset += 3;
        continue;
      }

      if (next === '\r') {
        edit(cur, cur, '\n');
      } // Shift+Enter, as the drawer sends it: a newline, not a send
      else if (next === '\x7f' || next === '\b') {
        edit(wordBack(), cur);
      } // ⌥⌫
      else if (next === 'b') cur = wordBack();
      else if (next === 'f') {
        cur = wordAhead();
      } // ⌥← ⌥→, Meta as readline has them
      else if (next === 'd') edit(cur, wordAhead()); // ⌥⌦
      offset += next === undefined ? 1 : 2;
      continue; // a lone ESC, or Meta with any other key: nothing
    }

    offset += ch.length;

    if (dialog) {
      // the dialog has the keys: ⏎ takes the highlighted Yes, a digit its option, any other key nothing
      if (ch !== '\r' && !/^[12]$/.test(ch)) continue;
      dialog = false;
      register('idle');
      say([`permission: ${ch === '2' ? 'refused' : 'approved'}`, '']);
      commit();
      continue;
    }

    if (ch === '\x03') {
      if (++ctrlC >= 2) bye(0);
      continue;
    }

    if (ch === '\x04') bye(0);

    if (ch === '\r' && pasted) {
      edit(cur, cur, '\n');
      continue;
    }

    if (ch === '\r' && cps()[cur - 1] === '\\') {
      edit(cur - 1, cur, '\n');
      continue;
    } // a \ before it: a new line, as Claude Code takes it

    if (ch === '\r' || ch === '\n') {
      await submit();
      continue;
    }

    if (ch === '\x01') {
      cur = lineStart();
      continue;
    } // ⌃A, ⌘← in the drawer

    if (ch === '\x05') {
      cur = lineEnd();
      continue;
    } // ⌃E, ⌘→

    if (ch === '\x15') {
      edit(lineStart(), cur);
      continue;
    } // ⌃U, ⌘⌫

    if (ch === '\x0b') {
      edit(cur, lineEnd());
      continue;
    } // ⌃K, ⌘⌦

    if (ch === '\x7f' || ch === '\b') {
      if (cur > 0) edit(cur - 1, cur);
      continue;
    }

    if (ch >= ' ') edit(cur, cur, ch);
  }

  if (input !== was || cur !== wasAt) drawPrompt();
});
