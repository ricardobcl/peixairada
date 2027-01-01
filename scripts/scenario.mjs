#!/usr/bin/env node
// Run a multi-step browser scenario against the board — the harness for everything verify.mjs's one expression
// cannot do: attach a drawer, wait, act, measure, screenshot each step, restart the server under it.
//   node scripts/scenario.mjs scripts/scenarios/<name>.mjs [--url URL | --server] [--fake] [--fixture auto|<dir>]
//                              [--hash <id>] [--shots <dir>] [--keep] [--timeout <ms>] [-- <args for the scenario>]
// A scenario is an ES module: `export const meta = { server: true, fake: true, fixture: 'auto', env: {…} }` (its
// needs, so no flags are required — `env` goes to the throwaway server, for the ones it reads from its environment)
// and `export default async function (ctx) { … return result }`. `ctx` carries the page
// (evaluate, waitFor, send, on(event, fn), sleep, shot(name), key(code), openChat(id), reload(), screen(), fitted(half), type(text), fill(sel, text), settle(), watchFrames(g), frames()), the throwaway server when there
// is one (api, terminals, restart, holders, logText), the fixture's chats, `args`, `log` and node:assert as `assert`.
// Everything is cleaned up on exit — Chrome, the server, its terminals and holders, the temp dirs — unless --keep.
// The clock reads noon (2026-10-14): this process, the server and the page run in the Etc/GMT±N zone where it is about
// noon now, so a fixture minutes to hours old never straddles a midnight (a day line between its chats) nor a DST change;
// `meta.tz` names another zone, or `false` keeps the Mac's — from the setup on: the module's top level ran at noon.
// The page's media are the harness's, never the Mac's (2026-12-14, lib/cdp.mjs's MEDIA): light (DARK=1 dark), and no
// reduced motion, contrast or transparency asked for. A scenario's Emulation.setEmulatedMedia is laid over them; a feature
// it names with no value, or a call that names none, is back to the harness's.
// The page's policy holds (2026-11-06): a CSP violation on any document of the run fails it (`meta.csp: false` reads one).
// `TERM_GPU=1` (2026-12-12) runs any of them with the drawers drawn on the GPU (Settings › Terminal), a software one here;
// without it, as text. Named either way (2026-12-13), so no scenario rests on the page's own default (on), its one-time
// move to it (`gpuOn`) taken; a `meta.prefs` of its own wins, and a key set to undefined there is not named at all.
// What is on trial is on (`blockButtons` here, `TRIALS` in lib/testserver.mjs): trials.mjs has a board as it comes.
// `meta.newHeadless` (2026-11-23): Chrome's new headless only — under chrome-headless-shell (lib/cdp.mjs) the scenario is
// skipped, said so, exit 77: scenarios.mjs's SKIP, neither a pass nor a failure. `meta.mac`: skipped the same off a Mac.
// So is one that returns `{ skipped: '<why>' }`, what it checks not being here (2026-12-31).
// `BROWSER=firefox` (2026-12-24) runs any of them in Firefox (lib/firefox.mjs); one that needs what only Chrome can be asked
// for says why in `meta.chrome`, and is skipped there. `ctx.firefox` for the few steps that differ.
// Motion at ten times its pace (2026-12-14): the page's timelines run at MOTION_RATE (Animation.setPlaybackRate, which
// holds across a reload), so a slide, a fade or a dialog's rise is over in a tenth of its time, and settle() waits that
// much less. Timers keep the clock, and so does requestAnimationFrame: Chrome hands its callbacks the timeline's time,
// ten times as fast, so the harness hands them performance.now() (the home's sea, measuring one against the other,
// rested on its first frame). `meta.realMotion` keeps the real pace, for a scenario that measures motion or reads an
// animation in flight, held, or phased to the document's clock.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HEADLESS_SHELL, launchChrome, liveKey, openBoard, openChat, sleep, SOFT_GL } from '../lib/cdp.mjs';
import { launchFirefox } from '../lib/firefox.mjs';
import { startTestServer } from '../lib/testserver.mjs';
import { defaultFixture } from './fixture.mjs';
import { FRAME_WATCH } from '../lib/framewatch.mjs';

const argv = process.argv.slice(2);
const dd = argv.indexOf('--');
const scenarioArgs = dd >= 0 ? argv.splice(dd).slice(1) : [];

const opt = (name, dflt = null) => {
  const index = argv.indexOf(name);

  if (index < 0) return dflt;
  const value = argv[index + 1];

  argv.splice(index, 2);
  return value;
};

const flag = name => {
  const index = argv.indexOf(name);

  if (index < 0) return false;
  argv.splice(index, 1);
  return true;
};

const url = opt('--url');
const wantServer = flag('--server');
const fake = flag('--fake');
const fixtureOpt = opt('--fixture');
const hash = opt('--hash');

const shotsDir = opt('--shots');
const keep = flag('--keep');
const timeout = Number(opt('--timeout', 120_000));

const file = argv.find(argument => !argument.startsWith('--'));

if (!(timeout > 0)) {
  console.error('--timeout wants a number of ms');
  process.exit(2);
} // NaN was a bail 1 ms in

if (!file) {
  console.error(
    'usage: node scripts/scenario.mjs <scenario.mjs> [--server] [--fake] [--fixture auto|dir] [--url URL] [--hash id] [--shots dir] [--keep] [--timeout ms] [-- args]',
  );

  process.exit(2);
}

const macTz = process.env.TZ;

{
  const now = new Date();
  const offset = Math.round(12 - now.getUTCHours() - now.getUTCMinutes() / 60);

  process.env.TZ = offset ? `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}` : 'Etc/GMT';
} // Etc's signs are POSIX's: GMT-5 is five hours ahead

const mod = await import(pathToFileURL(resolve(file)).href);
const meta = { server: wantServer, fake, fixture: fixtureOpt, ...(mod.meta || {}) };

if (fixtureOpt) meta.fixture = fixtureOpt;
if (wantServer) meta.server = true;
if (fake) meta.fake = true;
if (meta.tz === false) {
  if (macTz === undefined) delete process.env.TZ;
  else process.env.TZ = macTz;
} else if (meta.tz) process.env.TZ = meta.tz;
const tz = meta.tz === false ? null : process.env.TZ;
const name = basename(file, '.mjs');

if (meta.mac && process.platform !== 'darwin') {
  console.error(`[${name}] SKIPPED: a Mac's alone`);
  process.exit(77);
}

if (process.env.BROWSER === 'firefox') {
  // its port is any account's to reach: a made-up board alone (lib/firefox.mjs)
  if (url) {
    console.error(`[${name}] BROWSER=firefox runs on a throwaway server, never --url`);
    process.exit(2);
  }

  if (meta.chrome) {
    console.error(`[${name}] SKIPPED: Chrome's alone: ${meta.chrome}`);
    process.exit(77);
  }
}

if (meta.newHeadless && HEADLESS_SHELL) {
  console.error(`[${name}] SKIPPED: needs Chrome's newer headless mode (CHROME is chrome-headless-shell)`);
  process.exit(77);
}

const shots = shotsDir || join(tmpdir(), 'peixairada-shots');

mkdirSync(shots, { recursive: true });
const log = (...args) => console.error(`[${name}]`, ...args);

const cleanups = [];
// One cleanup, which every way out waits on (2026-10-14): a second finish returned at once before — the bail closed
// Chrome first, the dead socket failed the scenario's own wait, its catch finished again and exited while the first
// cleanup was still in Chrome's close, and the server was never stopped (three left running since 2026-10-03).
let cleaning = null;

const cleanup = () =>
  (cleaning ||= (async () => {
    for (const step of cleanups.reverse()) {
      try {
        await step();
      } catch (error) {
        log('cleanup:', error.message);
      }
    }
  })());

/** End with `code`, cleaning up first — but never wait on a wedged server or Chrome for longer than 15 s. */
const finish = async code => {
  setTimeout(() => process.exit(code), 15_000).unref();
  await cleanup();
  process.exit(code);
};

// Every way out cleans up (2026-10-03; SIGINT alone before: a Bash tool's timeout is a SIGTERM, a closed terminal a
// SIGHUP, and a scenario's stray promise an unhandled rejection — each left Chrome, the server and its holders running).
for (const [sig, code] of /** @type {[NodeJS.Signals, number][]} */ ([
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
])) {
  process.on(sig, () => finish(code));
}

for (const ev of ['uncaughtException', 'unhandledRejection']) {
  process.on(ev, error => {
    log(`${ev}: ${error?.stack || error}`);
    finish(1);
  });
}

const onGpu = !!process.env.TERM_GPU;
const MOTION_RATE = 10;

const bail = setTimeout(() => {
  log(`timed out after ${timeout} ms`);
  finish(1);
}, timeout);

const IN_FIREFOX = process.env.BROWSER === 'firefox';
const launch = IN_FIREFOX ? launchFirefox : launchChrome;

let fixture = null;
let server = null;
let boardUrl = url;
let cdp;

try {
  // a server or a Chrome that does not come up: what did come up is ended, or it ran on after this exited (2026-09-27)
  if (meta.fixture) {
    const dir = meta.fixture === 'auto' ? mkdtempSync(join(tmpdir(), 'peix-fixture-')) : resolve(meta.fixture);

    if (meta.fixture === 'auto' && !keep) cleanups.push(() => rmSync(dir, { recursive: true, force: true })); // 1359 of them in $TMPDIR before this
    // The temp dir as claude reports it (/private/var/…, not /var/…): a fake started there registers its real path, and a
    // fixture chat under the other spelling would be another folder to the board — a second project named T.
    // Chat A's folder is a temp one of its own too, repo-a (2026-10-14): it was this checkout, so the board read its
    // colour, branch and changes, and a resume, a zsh or a worktree made from chat A acted on the real repo.
    let cwdA = null;

    if (meta.fixture === 'auto') {
      const repos = realpathSync(mkdtempSync(join(tmpdir(), 'peix-repo-')));

      cwdA = join(repos, 'repo-a');
      mkdirSync(cwdA);
      if (!keep) cleanups.push(() => rmSync(repos, { recursive: true, force: true }));
    }

    fixture =
      meta.fixture === 'auto' ? defaultFixture(dir, { cwdA, cwdB: realpathSync(tmpdir()) }) : { dir, chats: [] };

    log(
      `fixture ${dir}${fixture.chats.length ? ` — chats ${fixture.chats.map(chat => chat.id.slice(0, 8)).join(', ')}` : ''}`,
    );
  }

  if (meta.server || !boardUrl) {
    server = await startTestServer({ claudeDir: fixture?.dir || null, fake: !!meta.fake, env: meta.env || {}, keep });
    cleanups.push(() => server.stop());
    boardUrl = server.url;
    log(`server ${server.url} (state ${server.dir}${meta.fake ? ', fake claude' : ''})`);
  }

  // the board's key as the app hands it (2026-10-16): the test server's, the live board's from its file; `key: false`, none
  cdp = await launch({
    dark: !!process.env.DARK,
    prefs: { termGpu: onGpu, gpuOn: 1, blockButtons: true, ...meta.prefs },
    tz,
    key: meta.key === false ? null : server ? server.key : liveKey(),
    args: meta.gl || onGpu ? SOFT_GL : [],
  });

  cleanups.push(() => cdp.close());
  log(`${IN_FIREFOX ? 'firefox' : 'chrome'} profile ${cdp.profile}`); // what scripts/scenarios.mjs looks for leftovers by, with the server's state dir

  if (!meta.realMotion) {
    const fast = await cdp.send('Animation.setPlaybackRate', { playbackRate: MOTION_RATE });

    if (fast.error) throw new Error(`motion at ${MOTION_RATE}×: ${fast.error.message}`);

    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `{ const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = callback => raf(() => callback(performance.now())); }`,
    });
  }

  // the page's policy holds every scenario (2026-11-06): a violation is a console line, and the run fails on one
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `document.addEventListener('securitypolicyviolation', e => console.error('CSP violation: ' + e.effectiveDirective + ' ' + (e.blockedURI || '') + ' at ' + (e.sourceFile || '') + ':' + e.lineNumber + ' ' + (e.sample || '')));`,
  });

  await openBoard(cdp, boardUrl, { hash: hash || null });
} catch (error) {
  log(`setup failed: ${error.stack || error}`);
  clearTimeout(bail);
  await finish(1);
}

// The rows of a half's terminal, a string each, whichever renderer draws them (peix.screen): nothing while the page loads.
const ROWS = half => `(window.peix?.screen(${half}) || [])`;

const ctx = {
  url: boardUrl,
  server,
  fixture,
  args: scenarioArgs,
  log,
  assert,
  sleep,
  tz,
  profile: cdp.profile,
  settle: cdp.settle,
  firefox: IN_FIREFOX,
  evaluate: cdp.evaluate,
  waitFor: cdp.waitFor,
  send: cdp.send,
  on: cdp.on,
  reload: cdp.reload,
  exceptions: cdp.exceptions,
  console: cdp.console,
  shot: async (label, clip) => {
    const shotPath = join(shots, `${name}-${label}.png`);

    await cdp.shot(shotPath, clip);
    log(`screenshot → ${shotPath}`);
    return shotPath;
  },
  openChat: id => openChat(cdp, id),
  /** ⌥⌘ + a letter, as the page's hotkeys expect it (e.code; e.key is a symbol with ⌥ held on a Mac). */
  key: code =>
    cdp.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: 'π', metaKey: true, altKey: true, bubbles: true, cancelable: true }))`,
    ),
  /** ⌘ + a key on its own — the board's layout keys (CMDKEYS: ⌘1, ⌘2, ⌘0, ⌘W, ⌘,). */
  cmd: code =>
    cdp.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(code.replace(/^(?:Key|Digit)/, '').toLowerCase())}, metaKey: true, bubbles: true, cancelable: true }))`,
    ),
  /** The drawer's rows as text, trailing blanks trimmed, empty rows dropped. `half` is which half of the chat column:
      0 — the whole of it while nothing is split — or 1. */
  screen: (half = 0) => cdp.evaluate(`${ROWS(half)}.filter(Boolean)`),
  /** A half's drawer (peix.term) at its size, once the page is still. Read in the same breath as `rendering`: about a
      second after an attach it goes under the header, and until the claude's repaint its grid is the size before. */
  fitted: async (half = 0) => {
    await cdp.settle();

    const drawer = await cdp.waitFor(`window.peix.state().rendering ? '' : JSON.stringify(window.peix.term(${half}))`, {
      what: `half ${half}'s drawer at its size`,
    });

    return JSON.parse(drawer);
  },
  /** Type into a half's drawer as a hand would: the text as an InputEvent on xterm's textarea, then Enter as a keydown —
      what the drawer sends on as keystrokes (four scenarios each spelled this out until 2026-09-27). */
  type: async (text, half = 0) => {
    const box = `document.querySelector('#termBody${half ? 'B' : ''} textarea')`;

    await cdp.evaluate(
      `${box}.dispatchEvent(new InputEvent('input', { data: ${JSON.stringify(text)}, inputType: 'insertText', bubbles: true }))`,
    );

    await cdp.evaluate(
      `${box}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }))`,
    );
  },
  /** Put text in a box on the page — a picker's, Space's — and say so (`input`), as typing would. */
  fill: (selector, text) =>
    cdp.evaluate(
      `(() => { const q = document.querySelector(${JSON.stringify(selector)}); q.value = ${JSON.stringify(text)}; q.dispatchEvent(new Event('input', { bubbles: true })); })()`,
    ),
  /** Wait for a half's drawer to show a prompt line (the fake's or Claude's ❯). */
  waitPrompt: (timeout = 30_000, half = 0) =>
    cdp.waitFor(`${ROWS(half)}.some(row => row.includes('❯'))`, {
      timeout,
      every: 250,
      what: `the ❯ prompt in ${half ? 'the right half' : 'the drawer'}`,
    }),
  /** A drag through the browser's own input: a press at the middle of `from`, eight moves to the middle of `to`, a
      release there — the pointer events a hand makes. `mid` runs before the release, to look at the drag in flight;
      what it returns is what this returns. Selectors, or {x, y} points. */
  drag: async (from, to, mid = null) => {
    const at = target =>
      typeof target !== 'string'
        ? target
        : cdp.evaluate(
            `(r => ({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }))(document.querySelector(${JSON.stringify(target)}).getBoundingClientRect())`,
          );

    const start = await at(from);
    const end = await at(to);

    const mouse = (type, pointerX, pointerY, buttons) =>
      cdp.send('Input.dispatchMouseEvent', { type, x: pointerX, y: pointerY, button: 'left', buttons, clickCount: 1 });

    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: start.x, y: start.y });
    await mouse('mousePressed', start.x, start.y, 1);

    for (let step = 1; step <= 8; step++) {
      await mouse(
        'mouseMoved',
        Math.round(start.x + ((end.x - start.x) * step) / 8),
        Math.round(start.y + ((end.y - start.y) * step) / 8),
        1,
      );
    }

    const seen = mid ? await mid() : undefined;

    await mouse('mouseReleased', end.x, end.y, 0);
    return seen;
  },
  /** What each frame of a half's drawer showed, from now until `frames()` (lib/framewatch.mjs). */
  watchFrames: (half = 0) => cdp.evaluate(`window.__frames = ${FRAME_WATCH}(${half}); 0`),
  frames: () => cdp.evaluate(`JSON.stringify(window.__frames.stop())`).then(JSON.parse),
  /** A read-only look into the page's closure (window.peix). */
  peix: what => cdp.evaluate(`JSON.stringify(window.peix.${what})`).then(json => JSON.parse(json)),
};

let code = 0;

try {
  const result = await mod.default(ctx);

  if (cdp.exceptions.length) {
    log('page JS exceptions:', cdp.exceptions);
    code = 1;
  }

  const csp = cdp.console.filter(line => /CSP violation/.test(line));

  if (csp.length && meta.csp !== false) {
    log("the page's policy refused:", csp);
    code = 1;
  }

  console.log(JSON.stringify(result ?? { ok: true }, null, 1));

  if (!code && typeof result?.skipped === 'string') {
    log(`SKIPPED: ${result.skipped}`);
    code = 77;
  }
} catch (error) {
  code = 1;
  console.error(`[${name}] FAILED: ${error.stack || error}`);

  if (server) {
    console.error(`[${name}] server log tail:\n${server.logText().slice(-1500)}`);

    // the whole of it beside the failure's screenshot (2026-12-14): what CI keeps of a failed run, the server gone
    try {
      writeFileSync(join(shots, `${name}-server.log`), server.logText());
    } catch (writeError) {
      log(`the server's log not kept: ${writeError.message}`);
    }
  }

  try {
    await ctx.shot('failed');
  } catch {
    // the page itself gone: the failure is said above
  }
}

clearTimeout(bail);
await finish(code);
