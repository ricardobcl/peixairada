// A throwaway server for tests: its own state dir, a free port, notifications and the usage call off, and a
// stop() that ends the terminals it made — the ritual that used to be typed by hand (and forgotten).
// It imports Node's builtins and nothing of the board's: an update's pre-flight imports the new checkout's inside the
// server that runs (update.mjs), where a module it named would be the old one, kept from boot.
import { execFileSync, spawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A test's options when what it holds is one system's alone: skipped, and said so, on the other. */
export const ON_MAC = { skip: process.platform !== 'darwin' && 'a Mac’s' };
export const ON_LINUX = { skip: process.platform !== 'linux' && 'a Linux’s' };

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function freePort() {
  return new Promise((res, rej) => {
    const server = createServer();

    server.on('error', rej);

    server.listen(0, '127.0.0.1', () => {
      const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());

      server.close(() => res(port));
    });
  });
}

export const alive = pid => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** A temp dir that goes when this process does (2026-10-03: every test file and scenario left its own behind —
 *  a hundred of them in $TMPDIR). The exit hook is synchronous, as an exit hook has to be. */
export function tmpDir(prefix = 'peix-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));

  process.once('exit', () => {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // something still writing in it at the exit: a temp folder, left to the OS's sweep
    }
  });

  return dir;
}

/** Poll `fn` (sync or async) until it answers something truthy, and hand that back; a timeout is an error that says
 *  what was waited for — the tests used to count forty sleeps and assert on null (2026-09-27). The timeout is for what
 *  never comes, not a speed limit: `npm test` runs every file at once, and a drawer's fake claude that registers in
 *  1.2 s alone took over 6 s there (2026-10-13) — so 15 s, which a passing wait never spends. */
export async function waitFor(fn, { timeout = 15_000, every = 150, what = 'it' } = {}) {
  const t0 = Date.now();

  for (;;) {
    const value = await fn();

    if (value) return value;
    if (Date.now() - t0 > timeout) throw new Error(`timed out after ${timeout} ms waiting for ${what}`);
    await sleep(every);
  }
}

/** A server's clock a test moves, a Mac that slept say: `env` for the server, `on(minutes)`; from `start`, or now. */
export function movedClock(start = Date.now()) {
  const dir = tmpDir('peix-clock-');
  const at = join(dir, 'at');
  let ahead = start - Date.now();
  const set = () => writeFileSync(at, String(ahead));

  set();

  writeFileSync(
    join(dir, 'clock.mjs'),
    `import { readFileSync } from 'node:fs';
    const Real = Date;
    const now = () => Real.now() + Number(readFileSync(${JSON.stringify(at)}, 'utf8') || 0);
    globalThis.Date = class extends Real {
      constructor(...given) { super(...(given.length ? given : [now()])); }
      static now() { return now(); }
    };`,
  );

  return {
    env: { NODE_OPTIONS: `--import=${join(dir, 'clock.mjs')}` },
    on: minutes => {
      ahead += minutes * 60_000;
      set();
    },
  };
}

/**
 * Start server.mjs on a free port. `claudeDir`: the ~/.claude to read — a fixture; none is an empty one of its own
 * (2026-10-03: the real one before, and with it a real `gh` call for every PR in the user's chats on every `npm test`);
 * the real one only when named outright, read-only. `fake`: CLAUDE_BIN = scripts/fakes/fakeclaude.mjs, so drawers run the
 * stand-in; without it scripts/fakes/noclaude.mjs, which refuses (2026-10-14) — the real CLI only when named, `env: { CLAUDE_BIN }`.
 * `app`: a built app, whose own server runs, on its own Node and packages (scripts/app-check.mjs).
 * The state dir is short on purpose: the holders' Unix sockets live under it and macOS caps a socket path at
 * 104 bytes.
 */
export async function startTestServer({
  claudeDir = null,
  fake = false,
  app = null,
  env = {},
  port = null,
  dir = null,
  keep = false,
} = {}) {
  dir ||= mkdtempSync(join(tmpdir(), 'peix-'));
  const ownPort = !port; // a port of its own picking, which it may pick again; one the caller named is waited for

  port ||= await freePort();

  // Two things every test server wants and every scenario used to have to remember. **The clocks**: the registry
  // poll is what notices a pid that died, a chat that moved to a new session id and a background command that let
  // its output file go, and at the live 10 s a scenario either waits half a minute or races it. **The org
  // directory**: the setup's folders of repos otherwise, so anything that lists them would depend on what this Mac
  // happens to hold — it gets an empty one of its own here (and with it, no first-run welcome). `env` is spread last, so a scenario that means something else says so
  // (new-project points ORG_DIR at a tree it built; card-signals spells its own clocks out, because they are what
  // it is about).
  // **Nothing of this Mac's** (2026-10-03): `gh` is the fake (no PR file: GitHub shows nothing), the config, the
  // holders' folder and the XDG dirs are not inherited — a CONFIG_FILE exported in the shell had the config tests write
  // the user's own setup — and a drawer's zsh reads no rc files of the user's (ZDOTDIR: 0.5 s of them per shell); caffeinate
  // and pmset are fakes too, and Jira's token is a file of its own (2026-10-08); and the apps Zed is looked for among are a
  // folder of its own, with brew a fake and Launch Services left alone (2026-10-13).
  // **No real CLI by default** (2026-10-14): claude was the search's (~/.local/bin/claude, on the real ~/.claude, for any
  // test that reached a spawn without `fake`), `code serve-web` and `task` the real ones, and the update's checkout this
  // repo — a POST /api/update from a test would have fetched and fast-forwarded it. Now a claude that refuses, the fakes
  // of code (on a port of its own: 7332 is the live board's VS Code Web) and task, and an empty folder for a checkout.
  const org = join(dir, 'org');
  const claude = join(dir, 'claude');
  const zdot = join(dir, 'zdot');
  const apps = join(dir, 'apps');
  const checkout = join(dir, 'checkout');
  const fonts = join(dir, 'fonts');
  const downloads = join(dir, 'downloads');
  const power = join(dir, 'power');

  for (const folder of [org, claude, zdot, apps, checkout, fonts, downloads, power]) {
    mkdirSync(folder, { recursive: true });
  }

  writeFileSync(join(zdot, '.zshrc'), ''); // with none at all, a Linux's zsh opens its first-run questions

  /** @type {NodeJS.ProcessEnv} */
  const serverEnv = {
    ...process.env,
    PORT: String(port),
    STATE_FILE: join(dir, 'state.json'),
    NOTIFY: 'off',
    BOARD_OS: 'darwin', // the page's words and keys as they are written, on a Linux too (linux-keys.mjs says linux)
    USAGE: 'off',
    TRIALS: process.env.TRIALS ?? 'all', // what is on trial, on: a test that means a new board says ''
    REGISTRY_POLL_MS: '1200',
    AGENT_WORDS_MS: '0',
    TASK_GRACE_MS: '400',
    // and three clocks a scenario would sit out (2026-12-14): a running command asked about every 2 s at most, not once
    // a minute; the home's sea at rest after 3 s alone, not a minute; a page an update changed reloaded once left be for
    // 3 s, not 15 (perf and the README's board keep the sea's own: they show it moving)
    TASK_ASK_MAX_MS: '2000',
    SEA_REST_MS: '3000',
    RELOAD_IDLE_MS: '3000',
    CONFIG_POLL_MS: '200',
    POWER_POLL_MS: '1200',
    ORG_DIR: org,
    CLAUDE_DIR: claudeDir || claude,
    GH_BIN: join(ROOT, 'scripts', 'fakes', 'fakegh.mjs'),
    ZDOTDIR: zdot,
    EDITOR: '', // npm run's is vi, and zsh takes its keys from it: ⌃E was a letter there (2026-12-27)
    VISUAL: '',
    // keeping the Mac awake (2026-10-08): fakes, and pmset run as it is — no test holds this Mac awake or asks for a password
    CAFFEINATE_BIN: join(ROOT, 'scripts', 'fakes', 'fakecaffeinate.mjs'),
    PMSET_BIN: join(ROOT, 'scripts', 'fakes', 'fakepmset.mjs'),
    IOREG_BIN: join(ROOT, 'scripts', 'fakes', 'fakeioreg.mjs'), // somebody is at the Mac (2026-12-26)
    AWAKE_ADMIN: 'none',
    LOOP_BOX: 'off', // a Linux's box for a goal's round (goals/box.mjs), whose /tmp is not this one: a fake claude's needs none
    // …and what a Linux has for them: an inhibitor that inhibits nothing, supplies of the server's own (none: on AC), no
    // desktop to ask, no bus to read an idle time off
    SYSTEMD_INHIBIT_BIN: join(ROOT, 'scripts', 'fakes', 'fakeinhibit.sh'),
    POWER_SUPPLY_DIR: power,
    BUSCTL_BIN: '/usr/bin/false',
    XDG_CURRENT_DESKTOP: '',
    DISPLAY: process.env.DISPLAY || ':0', // its dialogs are a fake's, asked only where there is a display
    SYSTEMCTL_BIN: '/usr/bin/false',
    FAKE_PMSET_FILE: join(dir, 'pmset'),
    FAKE_PMSET_POWER: join(dir, 'pmset-power'),
    // Jira (2026-10-08): its token in a file of the server's own, never the keychain, and no jira-cli config to offer
    JIRA_TOKEN_FILE: join(dir, 'jira-token'),
    JIRA_CONFIG_FILE: join(dir, 'jira-cli.yml'),
    // VS Code Web kept on its newest build (2026-10-11): never from a test — no update service, no serve-web started
    VSWEB_FRESH_MS: '0',
    // the board's own update (2026-10-12): never by the clock — a test server looks at a checkout only when a test asks it to;
    // and no installed app to hold against it (2026-10-14) but one a test makes there
    UPDATE_EVERY_MS: '0',
    BOARD_APP: join(dir, 'peixAIrada.app'),
    // Zed, installed when picked (2026-10-13): into this server's own apps folder, by the fake — never brew, never /Applications
    APP_DIRS: apps,
    DOWNLOADS_DIR: downloads, // …and its Downloads, never yours
    FONT_DIRS: fonts, // the fonts installed here: none, but the ones a test puts there
    BREW_BIN: join(ROOT, 'scripts', 'fakes', 'fakebrew.mjs'),
    LSREGISTER_BIN: '/usr/bin/true',
    PEIX_TEST_PARENT: String(process.pid),
    CLAUDE_BIN: join(ROOT, 'scripts', 'fakes', fake ? 'fakeclaude.mjs' : 'noclaude.mjs'),
    CODE_BIN: join(ROOT, 'scripts', 'fakes', 'fakecode.mjs'),
    VSWEB_PORT: String(await freePort()),
    TASK_BIN: join(ROOT, 'scripts', 'fakes', 'faketask.mjs'),
    VIM_BIN: join(ROOT, 'scripts', 'fakes', 'fakevim.mjs'),
    UPDATE_DIR: checkout,
    // the board's key (2026-10-16): required from the first ask — every helper here sends it (`api`, `key`, `ws`), so
    // whatever forgets it fails here first —, and a tab with a ticket "opened" into a file, never a browser
    KEY_MODE: 'enforce',
    OSASCRIPT_BIN: join(ROOT, 'scripts', 'fakes', 'fakeopen.mjs'),
    XDG_OPEN_BIN: join(ROOT, 'scripts', 'fakes', 'fakexdgopen.mjs'), // Linux's
    ZENITY_BIN: join(ROOT, 'scripts', 'fakes', 'fakezenity.mjs'),
    SECRET_TOOL_BIN: '/usr/bin/false', // the keyring is never a test's
    FAKE_OPEN_LOG: join(dir, 'opened'),
    // …and a Slack link in Slack's app (2026-12-24)
    OPEN_BIN: join(ROOT, 'scripts', 'fakes', 'fakemacopen.mjs'),
    FAKE_MACOPEN_LOG: join(dir, 'macopen'),
    // the chat (2026-10-17): GitHub's REST API nowhere — a test hands its fake GitHub's address (scripts/fakes/fakegithub.mjs)
    GITHUB_API: 'http://127.0.0.1:9',
    // the goat (2026-12-16): Wikipedia nowhere — a test hands its fake's address (scripts/fakes/fakewiki.mjs)
    GOAT_API: 'http://127.0.0.1:9',
    // lunch (2026-10-18): Instagram and the menus' reader are fakes answering from files of the server's own, never Chrome
    // or a claude; its clock quick
    INSTAGRAM_BIN: join(ROOT, 'scripts', 'fakes', 'fakeinstagram.mjs'),
    FAKEIG_FILE: join(dir, 'instagram.json'),
    FAKEIG_LOG: join(dir, 'instagram.log'),
    READER_BIN: join(ROOT, 'scripts', 'fakes', 'fakereader.mjs'),
    FAKEREADER_FILE: join(dir, 'reader.json'),
    PICKUP_HOST: '127.0.0.1:1', // where a reply cut off looks for the network: none
    OUTBOX_MINUTE_MS: '20', // the outbox's five minutes, a tenth of a second
    FAKEREADER_LOG: join(dir, 'reader.log'),
    LUNCH_TICK_MS: '300',
    // the PRs place's reader (2026-12-22): GitHub asked when the place opens or a test says, never by its clock
    DESK_MS: '0',
    // a zsh closed from its tab ends at once (2026-12-14), as before its Undo: a test that means the hold names one
    UNDO_CLOSE_MS: '0',
    // a plugin's server part (2026-12-20): your login shell's environment from a stand-in, never this Mac's rc files
    // …and one that crashed stays off (2026-12-21): a test that means its next starts names their waits
    PLUGIN_RETRY_MS: '',
    PLUGIN_SHELL_BIN: join(ROOT, 'scripts', 'fakes', 'fakeshell.mjs'),
    FAKE_SHELL_FILE: join(dir, 'shell.json'),
    ...env,
  };

  for (const name of Object.keys(serverEnv)) if (/^CLAUDE(CODE|_CODE)/.test(name)) delete serverEnv[name]; // a test run from inside a Claude shell must not look like one to the server

  // DB_FILE (2026-12-03): the database beside the test's state file, never the one a shell's DB_FILE names
  for (const name of ['CONFIG_FILE', 'DB_FILE', 'TERMS_DIR', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME', 'JIRA_API_TOKEN']) {
    if (!(name in env)) delete serverEnv[name];
  }

  const code = app ? join(app, 'Contents', 'Resources') : ROOT;
  const log = join(dir, 'server.log');
  let url = `http://127.0.0.1:${port}/`;
  let proc = null;
  const gone = () => proc.exitCode !== null || proc.signalCode !== null; // a signal's death leaves exitCode null

  async function launch(move = false) {
    let stalled = false;

    for (let moves = 0; ; moves++) {
      const fd = openSync(log, 'a');
      const from = logText().length;

      // stdin a pipe, and PEIX_TEST_PARENT (2026-10-14): the pipe's end is this process gone, and the server goes with it
      // — a test killed or crashed before its stop() no longer leaves its server (and drawers) running for good —; and
      // its state dir on its command line, which the server never reads: what names it in `ps` (scripts/scenarios.mjs)
      try {
        proc = spawn(app ? join(code, 'node') : process.execPath, [join(code, 'server.mjs'), '--test-state', dir], {
          env: serverEnv,
          stdio: ['pipe', fd, fd],
        });
      } finally {
        closeSync(fd);
      } // the child has its own copy

      const t0 = Date.now();
      const heard = () => (logText().match(/\] listening on /g) || []).length;
      const before = heard();
      let heardAt = 0;
      let asks = 0;
      let last = 'none: its log never said it listens';

      for (;;) {
        // up is *this* process answering — its own log says it took the port — not whatever took it after freePort() let it go
        if (!heardAt && heard() > before) heardAt = Date.now();

        if (heardAt) {
          asks++;

          try {
            const answer = await fetch(`${url}api/alive`, { signal: AbortSignal.timeout(2000) });

            if (answer.ok) return;
            last = `HTTP ${answer.status}`;
          } catch (error) {
            last = error.name === 'TimeoutError' ? 'no answer in 2 s' : String(error.cause?.code || error.message);
          } // not answering yet: asked again till the wait runs out
        }

        if (gone()) {
          throw new Error(`test server exited (${proc.exitCode ?? proc.signalCode}):\n${logText().slice(-2000)}`);
        }

        // a port taken between freePort() and the listen (2026-10-14): the server waits for it, 3 s at a time, and this
        // gave up after 20 s — another free port is a moment away
        if (move && moves < 5 && logText().slice(from).includes(`port ${port} is busy`)) break;

        // a server that took its port, then answered nothing (2026-12-14: once in CI, its log silent from the end of its
        // boot on, 20 s of asks unanswered, the test files beside it running on): started again once, with a warning,
        // as a scenario passing on its second run is; a second in one launch fails the test
        if (heardAt && !stalled && Date.now() - heardAt > 10_000) {
          const said = `the test server on ${port} took its port and answered nothing for 10 s (${asks} asks, the last: ${last}): started again`;

          console.error(process.env.GITHUB_ACTIONS ? `::warning title=A test server stalled::${said}` : said);
          stalled = true;
          proc.kill('SIGKILL'); // what holds it may hold a SIGTERM's handler too
          break;
        }

        if (Date.now() - t0 > 20_000) {
          throw new Error(
            `test server did not answer on ${port} (${asks} asks, the last: ${last}):\n${logText().slice(-2000)}`,
          );
        }

        await sleep(120);
      }

      await killProc();
      if (!move) continue; // a port the caller named: the same again, the stalled server gone from it
      port = await freePort();
      serverEnv.PORT = String(port);
      url = `http://127.0.0.1:${port}/`;
    }
  }

  const logText = () => {
    try {
      return readFileSync(log, 'utf8');
    } catch {
      return '';
    }
  };

  /** The board's key, as its file has it now; `ws(path)` a drawer's socket's address with it. */
  const key = () => {
    try {
      return readFileSync(join(dir, 'key'), 'utf8').trim();
    } catch {
      return '';
    }
  };

  const ws = path => `${url.replace(/^http/, 'ws')}${path.replace(/^\//, '')}?key=${key()}`;

  const api = async (path, opts = {}) => {
    const response = await fetch(url + path.replace(/^\//, ''), {
      ...opts,
      headers: { 'x-peix-key': key(), ...opts.headers },
    });

    const text = await response.text();
    let body;

    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }

    return { status: response.status, ok: response.ok, body };
  };

  const post = (path, body) =>
    api(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const terminals = async () => (await api('api/terminals')).body?.terminals || [];

  const killTerminals = async () => {
    for (const term of await terminals()) {
      if (term.exited === null) {
        await api(`api/terminals/${term.id}`, { method: 'DELETE', signal: AbortSignal.timeout(3000) });
      }
    }
  };

  /** The holders under this state dir — they outlive the server by design, so a test has to end them itself. */
  const holders = () => {
    const termsDir = join(dir, 'terms');

    if (!existsSync(termsDir)) return [];
    return readdirSync(termsDir)
      .filter(file => file.endsWith('.json'))
      .map(file => {
        try {
          return JSON.parse(readFileSync(join(termsDir, file), 'utf8'));
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  };

  /** The pids a holder's file names, signalled only while they are still what it says (2026-10-14): the holder by its
   *  command line (termhold.mjs over this server's terms folder), its PTY's process only while it has not exited and is
   *  that holder's child — an exited one's pid, or a holder's from a file left behind, may be anyone's by now. */
  const ps = (pid, field) => {
    try {
      return execFileSync('/bin/ps', ['-ww', '-o', `${field}=`, '-p', String(pid)], { encoding: 'utf8' }).trim();
    } catch {
      return '';
    }
  };

  const ours = spec => {
    const holder =
      spec.holderPid && ps(spec.holderPid, 'command').includes(`termhold.mjs ${join(dir, 'terms')} `)
        ? spec.holderPid
        : null;

    return [
      holder && spec.exited === null && spec.pid && Number(ps(spec.pid, 'ppid')) === holder ? spec.pid : null,
      holder,
    ].filter(Boolean);
  };

  const killProc = async () => {
    if (!proc || gone()) return;
    proc.kill('SIGTERM');
    for (let attempt = 0; attempt < 50 && !gone(); attempt++) await sleep(100);
    if (!gone()) proc.kill('SIGKILL');
  };

  /** End the server only — the holders and their claudes stay, which is what `restart()` then proves. `between`: what is done to
   *  its files while it is down. */
  const restart = async (between = () => {}) => {
    await killProc();
    between();
    await launch();
  };

  const stop = async () => {
    try {
      await killTerminals();
    } catch {
      // the server already down: its holders are ended by pid below
    }

    await killProc();
    const left = () => holders().flatMap(ours);

    for (const pid of left()) {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // it ended meanwhile
      }
    }

    if (left().length) {
      await sleep(300);

      for (const pid of left()) {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          // it ended meanwhile
        }
      }
    }

    if (!keep) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // a holder still writing in it: a temp folder, left to the OS's sweep
      }
    }
  };

  // a server that never came up is ended too, and its dir removed: nobody is handed a stop() for it
  try {
    await launch(ownPort);
  } catch (err) {
    await killProc();

    if (!keep) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // a holder still writing in it: a temp folder, left to the OS's sweep
      }
    }

    throw err;
  }

  return {
    get url() {
      return url;
    },
    get port() {
      return port;
    },
    dir,
    log,
    env: serverEnv,
    get proc() {
      return proc;
    },
    get key() {
      return key();
    },
    ws,
    api,
    post,
    terminals,
    killTerminals,
    holders,
    restart,
    stop,
    logText,
  };
}
