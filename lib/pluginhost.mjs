#!/usr/bin/env node
// A plugin's server part, in a process of its own (2026-12-02): server/plugins.mjs forks one per plugin that has one, so
// that code which throws late, rejects unheard, hangs as it is imported or spins takes this process and not the board.
//   node lib/pluginhost.mjs <name>      — everything else comes over the fork's channel, JSON both ways:
//   → init {dir, file, api, stateFile, dataDir, socket, setup: {config, roots}}   setup {setup} (as it changes)   ping
//     back {n, value | error}
//     texts {cwds: {id: cwd}, words: [[id, gen, text, ts, by]]} (a null text: the chat was read, whatever was in it)
//     route {n, request: {method, path, query, body}}   use {n, what: 'ask' | 'run', name, input, at} (a tool it lends Claude)
//     pressed {id, action, chat} (a button of an alert of its own)   chats {put: [brief], gone: [id]} (once it follows)
//   ← ready {texts}   failed {error}   died {error}   pong   call {n, what, arg}   event {event, data}   alert {alert}
//     gate {rules} (what kubectl may change unasked)   tool {tool} (one it lends Claude)
//     said {sums: [[id, value]]} (the batch is done)   tell {id, value}   out {id, said: {url: words} | null}
//     answer {n, status, body | none | error}
//     slip {what, error?, count}
// It is no sandbox: a plugin runs as you. It goes when the board does — the channel's end, and were this thread stuck
// just then, a second thread that sees the parent change. **What it started goes with it**: the board forks it as the
// leader of a process group of its own, and every end of it signals that group (`leave`, and the board's `endHost`),
// but for a process the plugin put in a session of its own (`detached`), which outlives a restart on purpose.
import { chmodSync, lstatSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { Worker } from 'node:worker_threads';
import { readKept } from './keptfile.mjs';

const WATCH_MS = 1000;
const SAID_MAX = 1 << 22; // one message to the board, in characters of JSON
const SUM_MAX = 8192; // what a chat's summary carries of a plugin, in characters of JSON
const OUT_WORDS = 40; // …and of where one of its PRs is out
const OUT_PRS = 40; // a chat holds no more PRs than that
const SLIPS_SAID = 3; // a hook's errors told in full, per hook; the rest are only counted

if (!process.send) {
  console.error('lib/pluginhost.mjs is started by the board (server/plugins.mjs)');
  process.exit(2);
}

const channel = process.send.bind(process);
const name = process.argv[2];

// the group this process leads; ESRCH when it leads none (not forked by the board), and then its own pid alone
new Worker(
  `const was = process.ppid;
  const end = () => {
    try {
      process.kill(-process.pid, 'SIGKILL');
    } catch {
      process.kill(process.pid, 'SIGKILL');
    }
  };
  setInterval(() => process.ppid === was || end(), ${WATCH_MS});`,
  { eval: true, stdout: false, stderr: false },
).unref();

let stateUnread = false; // its own file is there and could not be opened (readState)

const LEAVE_MS = 500;
let leaving = false;

/** This process's end, and its group's: SIGTERM to what the plugin started, this process deaf to its own, then, a
 *  moment later, SIGKILL to the group, this process with it — a child that traps SIGTERM does not outlive it. */
function leave(code) {
  if (leaving) return;
  leaving = true;
  process.on('SIGTERM', () => {});

  try {
    process.kill(-process.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error; // ESRCH: it leads no group (not forked by the board), nothing else to end
    process.exit(code);
  }

  setTimeout(() => {
    process.kill(-process.pid, 'SIGKILL');
    process.exit(code); // not reached: the group's end is this process's
  }, LEAVE_MS);
}

process.on('disconnect', () => leave(0));

/** A message to the board, if it is plain and not too long: a throw is the plugin's to hear. */
function send(message) {
  const text = JSON.stringify(message);

  if (text.length > SAID_MAX) throw new Error(`too long for the board: ${text.length} characters`);
  if (process.connected) channel(message, () => {});
}

const told = error => String(error?.stack || error).slice(0, 4000);
let over = false;

// Anything nobody caught — a timer's throw, a promise's rejection — is this process's end, said first.
process.on('uncaughtException', error => {
  if (over) return;
  over = true;
  setTimeout(() => leave(1), 500);
  channel({ t: 'died', error: told(error) }, () => leave(1));
});

const slips = new Map(); // a hook → its errors so far
const unsaid = new Map(); // …of them, those counted and not yet told
let unsaidTimer = null;

/** A hook's error: the first few told, the rest counted, once a second. */
function slip(what, error) {
  const count = (slips.get(what) || 0) + 1;

  slips.set(what, count);
  if (count <= SLIPS_SAID) return send({ t: 'slip', what, error: told(error), count: 1 });
  unsaid.set(what, (unsaid.get(what) || 0) + 1);

  unsaidTimer ||= setTimeout(() => {
    unsaidTimer = null;
    for (const [hook, more] of unsaid) send({ t: 'slip', what: hook, count: more });
    unsaid.clear();
  }, 1000);
}

// ---- what a plugin's start is handed --------------------------------------------------------------------------------
const calls = new Map(); // n → {resolve, reject}: what the board was asked
const texts = [];
const sums = [];
const routes = [];
const tools = new Map(); // a tool it lends Claude → {ask, run}
const presses = [];
const configs = []; // its onConfig hearers
let lastCall = 0;
let setup = { config: {}, roots: [] };

const call = (what, arg) =>
  new Promise((resolveCall, reject) => {
    const num = ++lastCall;

    send({ t: 'call', n: num, what, arg });
    calls.set(num, { resolve: resolveCall, reject });
  });

/** A folder of the plugin's own, and the one it is in, made if they are not there: this user's, 0700, no link. */
function ownFolder(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });

  for (const folder of [dirname(path), path]) {
    const st = lstatSync(folder);

    if (!st.isDirectory() || st.uid !== process.getuid()) throw new Error(`${folder} is not a folder of this user's`);
    if (st.mode & 0o077) chmodSync(folder, 0o700);
  }

  return path;
}

const contextFor = ({ dir, api, stateFile, dataDir, socket }) =>
  Object.freeze({
    name,
    dir,
    api,
    /** A folder of its own in the board's state folder, for what it keeps — a cache, a database, a clone —: made the
     *  first time it is read, this user's alone (0700). Its own folder, `dir`, is its code's. */
    get dataDir() {
      return ownFolder(dataDir);
    },
    /** Where it may serve HTTP of its own — `http.createServer(…).listen(ctx.socketPath)` —, the board passing the
     *  page's requests and WebSockets under /x/<name>/ to it, its key checked: a live view, a stream. Null for none. */
    socketPath: socket ?? null,
    log: (...args) => console.log(...args), // the board's log, under the plugin's name
    /** Its part of the setup file: `x.<name>`, a copy — current: the board tells it as the setup changes (API 6). */
    config: () => structuredClone(setup.config),
    /** `fn(config)` with its part of the setup, `x.<name>` (a copy), each time a change of the setup — the file edited,
     *  or the board saving it — changed that part (API 6); not for a change elsewhere in it, the roots' among them.
     *  `config()` and `roots()` say the new setup by then. */
    onConfig: fn => {
      if (typeof fn === 'function') configs.push(fn);
    },
    /** The setup's roots, {dir, org} each. */
    roots: () => structuredClone(setup.roots),
    home: path =>
      resolve(
        String(path)
          .trim()
          .replace(/^~(?=\/|$)/, homedir()),
      ),
    /** Where a command is, as the board finds its own: a promise, null for none. */
    findBin: bin => call('findBin', String(bin)),
    /** The Taskfile tasks of `cwd` that launch claude, as ⌥⌘N offers them: a promise of [{name, desc}]. */
    launchers: cwd => call('launchers', String(cwd)),
    /** A new chat in `cwd`, a folder under the setup's roots — through `task`, one of `launchers(cwd)`, when it names
     *  one (API 6) —, its `text` typed once its claude is up — never sent —: only in answer to a press of one of its
     *  alerts, one chat a press (API 5). A promise of {terminal, sessionId, typed, why}.
     *  @param {{ cwd?: string, text?: string, task?: string | null }} [options] */
    startChat: ({ cwd = '', text = '', task = null } = {}) =>
      call('startChat', {
        cwd: String(cwd),
        text: String(text),
        task: task == null || task === '' ? null : String(task),
      }),
    /** Claude asked once (API 9): `prompt` in, a promise of an answer as `schema` says (a JSON schema of an object), or a
     *  rejection in words. It has no tool, no MCP server and no folder: what it should read goes in the prompt. For a
     *  press, never a timer: each uses your plan. One at a time, ended with the plugin.
     *  @param {{ prompt?: string, schema?: any, timeout?: number, model?: string }} [options] */
    reader: ({ prompt = '', schema = null, timeout, model } = {}) =>
      call('reader', { prompt: String(prompt), schema, timeout, model }),
    /** A chat as the page sees it: a promise, null for none. */
    chat: id => call('chat', String(id)),
    /** Every chat on the board, briefly — where, what, how it stands, its PRs and tickets, `x` what this plugin's
     *  summary says —, nothing of its transcript but its title: a promise of the list, at once; asked as the board
     *  boots, those read so far. */
    chats: () => call('chats'),
    /** `fn(chats, {changed, gone})` with every chat, as `chats()` gives them, and again each time one changes or goes
     *  (the ids of those), half a second at most after the board hears it; first at once, with what the board has read
     *  (at its boot, before it has read them all: the rest follow as changed). */
    onChats: fn => {
      if (typeof fn !== 'function') return;
      followers.push(fn);
      if (followers.length > 1) return briefs.size && tellFollower(fn, [...briefs.keys()], []);

      call('follow').then(
        all => {
          for (const brief of all) briefs.set(brief.id, brief);
          for (const each of followers) tellFollower(each, [...briefs.keys()], []);
        },
        error => slip('onChats', error),
      );
    },
    /** `fn({method, path, query, body})` for `/api/x/<name>/…` → `{status?, body}`, plain JSON; nothing for none of its own. */
    route: fn => void routes.push(fn),
    /** `fn(bag, text, {ts, by})` on every word of yours and Claude's: `bag` its own per chat, begun again when the chat is
     *  read again. */
    onText: fn => void texts.push(fn),
    /** `fn(bag, {id, cwd})` → what a chat's summary carries as `x.<name>`: small, plain, null for nothing; asked once
     *  words of the chat came. */
    summarize: fn => void sums.push(fn),
    /** What a chat's summary carries as `x.<name>`, set now, not only from `summarize` (API 5): small and plain, null
     *  for nothing. The later of the two wins, until the other says something new. */
    tell: (id, value) => {
      const text = JSON.stringify(value ?? null);

      if (typeof id !== 'string' || !id) throw new Error('tell: a chat id');
      if (text === undefined) throw new Error('tell: plain JSON');
      if (text.length > SUM_MAX) throw new Error(`tell: what it says of a chat is ${text.length} characters long`);
      send({ t: 'tell', id, value: JSON.parse(text) });
    },
    /** What `kubectl` may change in a chat of the board's without a question (API 13): `free`, the clusters by the name
     *  a context has, `*` for any letters in one. With a list said, one that changes any other, or a cluster the command
     *  does not name, asks you first in Claude Code's own dialog; where no plugin says one, the board asks nothing.
     *  @param {{ kubectl: { free: string[] } }} rules */
    gate: rules => {
      const free = rules?.kubectl?.free;

      if (!Array.isArray(free) || !free.every(cluster => typeof cluster === 'string' && /[^*\s]/.test(cluster))) {
        throw new Error('gate: { kubectl: { free: [a cluster’s name, …] } }');
      }

      send({ t: 'gate', rules: { kubectl: { free } } });
    },
    /** Something Claude may ask of the plugin (API 13): a tool in the chats the board starts. `ask` says whether a call puts
     *  a question to you first, null for none; the answers are the board's. `run` answers it: `{columns, rows}`, or
     *  `text`. What either throws, Claude reads.
     *  @param {any} spec */
    tool: spec => {
      const { name: short, title, description, input, ask, run } = spec || {};

      if (typeof run !== 'function' || (ask && typeof ask !== 'function')) {
        throw new Error('tool: { name, title, description, input, ask?(input, at), run(input, at) }');
      }

      tools.set(String(short), { ask, run });
      send({ t: 'tool', tool: { name: String(short), title, description, input } });
    },
    /** Where a chat's PRs are out (API 13), `[{url, words}]`, said after a PR's name wherever the board writes one in full —
     *  'merged · not on sandbox' —: 40 characters each, null for nothing. Kept until it says something else, or ends. */
    out: (id, said) => {
      if (typeof id !== 'string' || !id) throw new Error('out: a chat id');
      if (said !== null && !Array.isArray(said)) throw new Error('out: a list of {url, words}, or null');

      const fits = one =>
        typeof one?.url === 'string' && typeof one.words === 'string' && one.words.length <= OUT_WORDS;

      if (said && !(said.length <= OUT_PRS && said.every(fits))) {
        throw new Error(`out: {url, words} each, ${OUT_WORDS} characters of words, ${OUT_PRS} PRs at most`);
      }

      const words = (said || []).filter(one => one.words.trim()).map(one => [one.url, one.words.trim()]);

      send({ t: 'out', id, said: words.length ? Object.fromEntries(words) : null });
    },
    /** `fn()` every `ms` (a second at least); its errors are the plugin's. Returns a stop. */
    every: (ms, fn) => {
      const timer = setInterval(
        async () => {
          try {
            await fn();
          } catch (error) {
            slip('every', error);
          }
        },
        Math.max(1000, Number(ms) || 0),
      );

      return () => clearInterval(timer);
    },
    /** An event to every page: its handlers on `on(event)`. */
    broadcast: (event, data) => send({ t: 'event', event: String(event), data }),
    /** A notification, as the board's own are — quiet when they are off, or the chat is muted —: {id?, title, body,
     *  chat?, actions?: [{id, title}]} (three buttons at most, a press asking for the Mac unlocked); a press comes back
     *  to `onAlert`. A click on it opens its chat, or what `open` says: {place} of its own, or {tab, arg} on its chat. */
    alert: alert => send({ t: 'alert', alert }),
    /** `fn({id, action, chat})` when a button of one of its alerts is pressed. */
    onAlert: fn => void presses.push(fn),
    /** Its own file in the state folder. */
    readState: () => {
      const { value = null, bad, unread, why } = readKept(stateFile, () => true);

      stateUnread = !!unread;
      if (why) console.error(`its file not read (${why}) — ${bad ? `kept as ${bad}` : 'left as it is, and not saved'}`);
      return value;
    },
    writeState: value => {
      if (stateUnread) return; // what is in it may be whole: read again, it is its own once more
      const tmp = `${stateFile}.${process.pid}.tmp`;

      mkdirSync(dirname(stateFile), { recursive: true, mode: 0o700 });
      writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
      renameSync(tmp, stateFile);
    },
  });

async function init(message) {
  setup = message.setup;

  try {
    const mod = await import(pathToFileURL(message.file).href);

    if (typeof mod.start === 'function') await mod.start(contextFor(message));
    send({ t: 'ready', texts: texts.length + sums.length > 0 });
  } catch (error) {
    channel({ t: 'failed', error: String(error?.message || error).slice(0, 4000) }, () => leave(1));
  }
}

// ---- the setup, as it changes (ctx.onConfig) ------------------------------------------------------------------------
function setupSaid(next) {
  const was = setup.config;

  setup = next;
  if (isDeepStrictEqual(was, next.config)) return;

  for (const fn of configs) {
    Promise.resolve()
      .then(() => fn(structuredClone(next.config)))
      .catch(error => slip('onConfig', error));
  }
}

// ---- the chats, followed (ctx.onChats) -------------------------------------------------------------------------------
const followers = [];
const briefs = new Map(); // a chat → as the board last said it

function tellFollower(fn, changed, gone) {
  Promise.resolve()
    .then(() =>
      fn(
        [...briefs.values()].map(brief => structuredClone(brief)),
        { changed, gone },
      ),
    )
    .catch(error => slip('onChats', error));
}

function chatsSaid({ put, gone }) {
  for (const brief of put) briefs.set(brief.id, brief);
  for (const id of gone) briefs.delete(id);

  for (const fn of followers) {
    tellFollower(
      fn,
      put.map(brief => brief.id),
      gone,
    );
  }
}

// ---- a chat's words, and what the summary says of them --------------------------------------------------------------
const bags = new Map(); // a chat → {gen, bag, said}

function heard({ cwds, words }) {
  const touched = new Set();

  for (const [id, gen, text, ts, by] of words) {
    let chat = bags.get(id);

    if (chat?.gen !== gen) bags.set(id, (chat = { gen, bag: {}, said: chat?.said ?? 'null' }));
    touched.add(id);
    if (text === null) continue;

    for (const fn of texts) {
      try {
        fn(chat.bag, text, { ts, by });
      } catch (error) {
        slip('onText', error);
      }
    }
  }

  const said = [];

  for (const id of touched) {
    const chat = bags.get(id);
    let value = null;

    for (const fn of sums) {
      try {
        value = fn(chat.bag, { id, cwd: cwds[id] ?? null }) ?? value;
      } catch (error) {
        slip('summarize', error);
      }
    }

    const text = JSON.stringify(value) ?? 'null';

    if (text === chat.said) continue;

    if (text.length > SUM_MAX) {
      slip('summarize', new Error(`what it says of a chat is ${text.length} characters long`));
      continue;
    }

    chat.said = text;
    said.push([id, value]);
  }

  send({ t: 'said', sums: said });
}

// ---- a request under /api/x/<name>/ ---------------------------------------------------------------------------------
async function answer({ n, request }) {
  try {
    for (const fn of routes) {
      const done = await fn(structuredClone(request));

      if (done == null) continue;
      const status = Number.isInteger(done.status) && done.status >= 200 && done.status < 600 ? done.status : 200;

      return send({ t: 'answer', n, status, body: done.body ?? null });
    }

    send({ t: 'answer', n, none: true });
  } catch (error) {
    slip('route', error);
    send({ t: 'answer', n, error: String(error?.message || error).slice(0, 4000) });
  }
}

// ---- a tool it lends Claude (ctx.tool) ------------------------------------------------------------------------------
async function use({ n, what, name: short, input, at }) {
  try {
    const { ask, run } = tools.get(short);
    const body = what === 'ask' ? await ask?.(structuredClone(input), at) : await run(structuredClone(input), at);

    send({ t: 'answer', n, status: 200, body: body ?? null });
  } catch (error) {
    send({ t: 'answer', n, error: String(error?.message || error).slice(0, 4000) }); // no slip: its words may be a row's
  }
}

process.on('message', (/** @type {any} */ message) => {
  switch (message?.t) {
    case 'init':
      return void init(message);
    case 'setup':
      return setupSaid(message.setup);
    case 'ping':
      return send({ t: 'pong' });
    case 'texts':
      return heard(message);
    case 'route':
      return void answer(message);
    case 'use':
      return void use(message);
    case 'chats':
      return chatsSaid(message);
    case 'pressed':
      for (const fn of presses) {
        Promise.resolve()
          .then(() => fn({ id: message.id, action: message.action, chat: message.chat }))
          .catch(error => slip('onAlert', error));
      }

      return;

    case 'back': {
      const asked = calls.get(message.n);

      calls.delete(message.n);
      if (message.error) asked?.reject(new Error(message.error));
      else asked?.resolve(message.value);
    }
  }
});
