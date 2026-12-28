// Headless Chrome over the DevTools protocol — the plumbing scripts/verify.mjs and scripts/scenario.mjs share.
// Why not `chrome --dump-dom`: it dumps on `load`, before the SSE snapshot and fetch fill the page in, and
// `--virtual-time-budget` never expires while the SSE stream is in flight. So: drive Chrome, wait for the DOM.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { firstThere, IS_MAC, stateDir } from './platform.mjs';

// On Linux the browser itself, not the distribution's wrapper script, which does not hand the protocol's pipe on.
export const CHROME =
  process.env.CHROME ||
  (IS_MAC
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : firstThere([
        '/opt/google/chrome/chrome',
        '/usr/lib64/chromium-browser/chromium-browser',
        '/usr/lib/chromium/chromium',
        '/usr/bin/google-chrome',
      ]));
// chrome-headless-shell (2026-11-23): Chrome's old headless, one binary that opens no window — CHROME on a Mac whose
// Google Chrome is blocked. It runs the tests and all scenarios but one: with focus emulation off its page keeps the
// keys (focus-seen). That one says `meta.newHeadless`, and the runner skips it under it.
export const HEADLESS_SHELL = /(^|\/)chrome-headless-shell$/.test(CHROME);
// WebGL in a headless Chrome is a software one, and only if asked (2026-11-01): a scenario's `meta.gl`.
export const SOFT_GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const WITH_MOUSE =
  '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4';

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The live board's key (2026-10-16): KEY, else the file beside its state file (STATE_FILE, else this system's default) —
 *  what `npm run verify` and `npm run webkit` hand the page they open, as the app does. Empty when there is none. */
export function liveKey() {
  if (process.env.KEY) return process.env.KEY;
  const state = process.env.STATE_FILE || join(stateDir(), 'state.json');

  try {
    return readFileSync(join(dirname(state), 'key'), 'utf8').trim();
  } catch {
    return '';
  }
}

/** What runs in the harness's page before its own script, on every document of it. */
export const pageStart = (prefs, key) => [
  // `prefs`: what a scenario starts from (its meta.prefs, 2026-10-09 — the status bar off for one about the list's foot)
  // — and every lane open (2026-10-11, later: the board folds Done to begin with; the scenarios that tick a chat look
  // for its card among the done ones, and the one about folding asks for the board's own default) — and large cards
  // (2026-10-12: compact is the board's default since; the scenarios read the words on the cards, and card-sizes.mjs
  // asks for the board's own) — and the theme following the system's appearance (2026-10-12: the board keeps its own
  // since; DARK=1 and a scenario's emulated colour scheme are how the harness turns it, and appearance.mjs asks for
  // the board's own) — and the tour taken (2026-10-14: it comes up once after the first run's question, which welcome.mjs
  // answers; tour.mjs asks for it untaken) — and the timeline seen (2026-10-17: its word comes up on a chat with PRs
  // until it has; timeline-tab.mjs asks for it unseen) — and every page in the board (2026-10-21: the board sends all but
  // GitHub's to the browser since, and the pane's scenarios open pages of every kind; links-out.mjs asks for its own) —
  // and every release's notes seen (2026-12-24: their answer, a moment after the first snapshot, saves the page's prefs,
  // over what a scenario had just written there; release-notes.mjs asks for them unseen)
  `try { const k = 'peixairada-prefs', p = JSON.parse(localStorage.getItem(k) || '{}'); for (const [x, v] of Object.entries(${JSON.stringify(prefs)})) if (!(x in p)) p[x] = v; if (!('toured' in p)) p.toured = true; if (!('tvSeen' in p)) p.tvSeen = true; if (!('newsSeen' in p)) p.newsSeen = ['space', 'panes']; if (!('releaseSeen' in p)) p.releaseSeen = '999.0'; if (!('lanesShut' in p)) p.lanesShut = []; if (!('skinFollow' in p)) p.skinFollow = true; if (!('cards' in p)) p.cards = 'large'; if (!('pagesOut' in p)) p.pagesOut = false; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage, or prefs that do not read: the page starts from its own defaults */ }`,
  // the board's key (2026-10-16), handed to the page before its script runs, as the app does — none, and the page is a
  // browser's that has not got it yet (board-key.mjs)
  ...(key ? [`window.PEIX_KEY = ${JSON.stringify(key)};`] : []),
];

// between two documents: Chrome's words for it, and Firefox's (lib/firefox.mjs)
const NO_DOCUMENT =
  /context was destroyed|Cannot find context|target navigated|no such frame|AbortError|Actor .*destroyed/i;

/** What a driven page is asked for, whichever browser it is in: a picture, a wait, a reload. */
export function onNewPage({ evaluate, send, isDead }) {
  /** PNG to `file`; `clip` = {x, y, width, height} in CSS px for a part of the page. */
  const shot = async (file, clip) => {
    const png = await send('Page.captureScreenshot', {
      format: 'png',
      ...(clip ? { clip: { scale: 1, ...clip } } : {}),
    });

    if (!png.result?.data) throw new Error(`no screenshot: ${png.error?.message || '?'}`);
    writeFileSync(file, Buffer.from(png.result.data, 'base64'));
    return file;
  };

  /** Poll `expr` until truthy. A page between two documents (a reload, a navigation) is a falsy answer, not an error:
   *  gone before the call, or under it. */
  const waitFor = async (expr, { timeout = 10_000, every = 100, what = expr.slice(0, 80) } = {}) => {
    const t0 = Date.now();

    for (;;) {
      let value;

      try {
        value = await evaluate(expr);
      } catch (error) {
        if (isDead() || !NO_DOCUMENT.test(error.message)) throw error;
      }

      if (value) return value;
      if (Date.now() - t0 > timeout) throw new Error(`timed out after ${timeout} ms waiting for ${what}`);
      await sleep(every);
    }
  };

  // The board moves (2026-09-27, night): a card that arrived or changed rank slides for up to 220 ms, a dialog rises
  // as it opens, and a rectangle read meanwhile is mid-move — the pointer then lands on the neighbour, a box measures
  // off-centre. Measure after this: it waits for every finite animation to end — the named slides (flip · enter ·
  // leave · pop), the CSS transitions — and leaves alone the endless ones (the ring, the blink, the spinner) and the
  // scroll-driven ones (the splitter's black, which runs as long as the list can scroll). And the list drawn: what the
  // stream says is drawn once a frame (renderBoardSoon), so a chat's state can be ahead of its card for that long — and
  // what a draw queues for the next frame (2026-10-14: the counts' roll, the fades, the list's ends, the rings' phase).
  // Two frames first (2026-11-05): what an action changes, a body's observer and the drawer's fit see on the next frame —
  // the grid waits for its repaint from there (`rendering` says so), and a settle read before it began saw nothing to wait for.
  // And looked at again a frame on (2026-12-26): an animation reads as over before its `finish` is heard, and what hears it
  // takes the old word out of the page, or starts the next move.
  const settle = async (timeout = 4000) => {
    await waitFor('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');

    await waitFor(
      `(async () => {
        const moves = () => window.peix?.state().rendering || document.getAnimations().some(a => a.playState === 'running' && a.timeline === document.timeline && a.effect?.getTiming?.().iterations !== Infinity);
        if (moves()) return false;
        await new Promise(requestAnimationFrame);
        return !moves();
      })()`,
      { timeout, every: 40, what: 'the board to settle' },
    );
  };

  /** Reload the page and wait for the new document's first SSE snapshot (2026-10-03: a reload and a fixed sleep before,
   *  in fifteen places — too short, and the next wait was answered by the old page). */
  const reload = async ({ timeout = 15_000 } = {}) => {
    await evaluate('window.__peixOld = 1');
    await send('Page.reload');

    await waitFor('!window.__peixOld && window.peix?.state().snapshots > 0', {
      timeout,
      what: "the reloaded page's snapshot",
    });
  };

  return { shot, waitFor, settle, reload };
}

/**
 * Launch a headless Chrome and connect to its first page. Returns the protocol primitives plus a few
 * conveniences. `focus` (default on) makes the page believe it has the keyboard: Claude Code stops
 * rendering while its terminal reports focus lost, and a headless page's focus() is not a focus without it —
 * the repaint never comes and the status timer freezes (2026-09-20, an hour lost).
 * Not the board (2026-10-18, lib/instagram.mjs): `harness: false` hands the pages none of the board's prefs or key,
 * `profile` is a folder that outlives the run (a login kept in it), `headless: false` a window to use, `url` the
 * first page and `args` more of Chrome's switches.
 */
export async function launchChrome({
  width = 1700,
  height = 1000,
  dark = false,
  focus = true,
  prefs = {},
  tz = null,
  key = null,
  harness = true,
  profile: keep = null,
  headless = true,
  url = 'about:blank',
  args = [],
} = {}) {
  const profile = keep || mkdtempSync(join(tmpdir(), 'peixairada-chrome-'));

  // The protocol goes over a pipe, never a port (2026-11-06): Chrome reads it on fd 3 and answers on fd 4, a message
  // a NUL-terminated JSON. A debugging port (0, Chrome's pick, read back from DevToolsActivePort, before) answered any
  // client on this Mac with no key at all — another account, a container reaching the host's loopback: it could open a
  // file:// page and read any file as the user (the board's key among them), take the lunch profile's Instagram
  // cookies, or drive the page the harness had handed the live board's key. A pipe is this process's alone.
  // A page nobody looks at runs at full speed (2026-10-14): Chrome holds a page it counts as in the background to a timer
  // a second and its renderer to a low priority. Measured without these the harness's page was visible and unthrottled
  // (a setTimeout(0) ~13 ms on a loaded Mac, a 16 ms interval ~33 ms, with or without them); they keep it so.
  if (keep) rmSync(join(profile, 'DevToolsActivePort'), { force: true }); // a kept profile's, from when there was a port

  // A Chrome nobody looks at makes no sound (2026-11-01): it plays to the Mac's speakers as any other.
  // --disable-audio-output never opens the device, an AudioContext's clock running as ever; --mute-audio alone holds it open.
  const chrome = spawn(
    CHROME,
    [
      ...(headless ? ['--headless=new', '--disable-gpu', '--disable-audio-output', '--mute-audio'] : []),
      // a computer with no mouse plugged in, as a container is: the page would be a touch screen's
      ...(IS_MAC ? [] : [WITH_MOUSE]),
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--remote-debugging-pipe',
      `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`,
      ...args,
      url,
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );

  let failed = null; // a CHROME that cannot be spawned is an 'error' event, and one nobody listens for ends this process

  chrome.once('error', error => {
    failed = error;
  });

  /** Chrome ended, then its profile removed — after the exit, not in the same tick (2026-09-27: a Chrome still writing
   *  its profile as it shut down won that race, and $TMPDIR held 1504 of them), and after its helpers too (2026-10-03:
   *  the network service outlives the browser by a moment and wrote two files back). SIGKILL after three seconds. */
  const helpers = () => {
    try {
      execFileSync('/usr/bin/pgrep', ['-f', profile], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };

  /** @returns {Promise<void>} */
  const close = () =>
    new Promise(res => {
      const done = async () => {
        for (let attempt = 0; attempt < 30 && helpers(); attempt++) await sleep(100);

        if (!keep) {
          try {
            rmSync(profile, { recursive: true, force: true });
          } catch {
            // Chrome's last writes racing the delete: a temp folder, left to the OS's sweep
          }
        }

        res();
      };

      if (failed || chrome.exitCode !== null || chrome.signalCode !== null) return done();

      const timer = setTimeout(() => {
        try {
          chrome.kill('SIGKILL');
        } catch {
          // it exited meanwhile
        }
      }, 3000);

      chrome.once('exit', () => {
        clearTimeout(timer);
        done();
      });

      try {
        chrome.kill();
      } catch {
        clearTimeout(timer);
        done();
      }
    });

  // A command is answered, or fails: when the pipe closes or the page crashes every one waiting is rejected, and one
  // with no answer in `timeout` ms gives up (2026-10-03: a Chrome that died left every evaluate — and the failure
  // path's screenshot — waiting for the scenario's whole bail, twice over with the suite's retry).
  let id = 0;
  let dead = null;
  let session = null;
  let buf = '';

  const pending = new Map();
  const exceptions = [];
  const consoleLines = [];
  const listeners = new Set();

  const fail = why => {
    dead ||= new Error(why);
    for (const request of pending.values()) request.reject(dead);
    pending.clear();
  };

  const toChrome = /** @type {import('node:stream').Writable} */ (chrome.stdio[3]);
  const fromChrome = /** @type {import('node:stream').Readable} */ (chrome.stdio[4]);

  // a write to a Chrome gone is an EPIPE on the pipe, and an 'error' nobody listens for ends this process
  for (const pipe of [toChrome, fromChrome]) pipe?.on('error', () => fail('the devtools pipe failed — Chrome is gone'));
  fromChrome?.setEncoding('utf8'); // a character split across two reads is decoded whole
  fromChrome?.on('close', () => fail('the devtools pipe closed — Chrome is gone'));

  /** The browser's messages and, flattened into the same stream, the page's: a page's carries its `sessionId`. Only the
   *  page attached below is heard — what its own socket was, before: none of another target's, or the browser's. */
  const hear = message => {
    if (message.id && pending.has(message.id)) {
      pending.get(message.id).resolve(message);
      pending.delete(message.id);
      return;
    }

    if (!message.sessionId) {
      if (message.method === 'Target.detachedFromTarget' && session && message.params?.sessionId === session) {
        fail('the page is gone');
      }

      return;
    }

    if (message.sessionId !== session) return;

    if (message.method === 'Inspector.targetCrashed') fail('the page crashed');
    else if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(
        message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text || 'exception',
      );
    } else if (message.method === 'Runtime.consoleAPICalled') {
      consoleLines.push(
        `${message.params.type}: ${message.params.args.map(arg => arg.value ?? arg.description ?? '').join(' ')}`,
      );
    }

    if (message.method) for (const listener of listeners) listener(message);
  };

  fromChrome?.on('data', chunk => {
    buf += chunk;

    for (let end; (end = buf.indexOf('\0')) !== -1;) {
      const line = buf.slice(0, end);

      buf = buf.slice(end + 1);
      let message;

      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }

      hear(message);
    }
  });

  const raw = (method, params, sid, timeout) => {
    if (dead) return Promise.reject(dead);
    if (!toChrome?.writable) return Promise.reject(new Error(`${method}: Chrome is gone`));

    const callId = ++id;
    const { promise, resolve, reject } = Promise.withResolvers();

    const timer = setTimeout(() => {
      pending.delete(callId);
      reject(new Error(`${method}: no answer in ${timeout} ms`));
    }, timeout);

    pending.set(callId, {
      resolve: message => {
        clearTimeout(timer);
        resolve(message);
      },
      reject: error => {
        clearTimeout(timer);
        reject(error);
      },
    });

    toChrome.write(`${JSON.stringify({ id: callId, method, params, ...(sid ? { sessionId: sid } : {}) })}\0`);
    return promise;
  };

  /** Hear the protocol's events (2026-10-16, the README's clips: Page.screencastFrame) — `fn(params)` for each `method`;
   *  returns what stops it. */
  const on = (method, fn) => {
    const listener = message => {
      if (message.method === method) fn(message.params);
    };

    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  // The board's page sees the harness's media features, never the Mac's (2026-12-14): a GitHub runner asks for reduced
  // motion, and every scenario that measures a slide or a turning glyph failed there; this Mac's appearance turned the
  // theme. So motion, contrast and transparency ask for nothing, and the scheme is light (`dark`: dark). Chrome takes
  // each setEmulatedMedia whole, so a scenario's own is laid over these: a feature it names wins, and one it names with
  // no value — or a call with none, a scenario lifting its own — is back to the harness's, not to the Mac's.
  const MEDIA = {
    'prefers-color-scheme': dark ? 'dark' : 'light',
    'prefers-reduced-motion': 'no-preference',
    'prefers-contrast': 'no-preference',
    'prefers-reduced-transparency': 'no-preference',
  };

  const media = ({ features = [], ...rest }) => {
    const asked = Object.fromEntries(
      features.filter(feature => feature.value).map(feature => [feature.name, feature.value]),
    );

    return { ...rest, features: Object.entries({ ...MEDIA, ...asked }).map(([name, value]) => ({ name, value })) };
  };

  /** A command to the page — `Browser.…` and `Target.…` to the browser, which owns them (Browser.close, grantPermissions).
   *  On the board's page, Emulation.setEmulatedMedia is laid over the harness's features (MEDIA). */
  const send = (method, params = {}, { timeout = 60_000 } = {}) =>
    raw(
      method,
      harness && method === 'Emulation.setEmulatedMedia' ? media(params) : params,
      /^(Browser|Target)\./.test(method) ? null : session,
      timeout,
    );

  // the first page, attached in the flat mode: one stream, a session id on each of its messages
  for (let attempt = 0; attempt < 80 && !session && !failed && !dead; attempt++) {
    try {
      const page = (await raw('Target.getTargets', {}, null, 5000)).result?.targetInfos?.find(
        target => target.type === 'page',
      );

      if (page) {
        session =
          (await raw('Target.attachToTarget', { targetId: page.targetId, flatten: true }, null, 5000)).result
            ?.sessionId || null;
      }
    } catch {
      // Chrome not answering yet: asked again, and said below if it never does
    }

    if (!session) await sleep(150);
  }

  if (!session) {
    const why = failed?.message || dead?.message;

    await close();
    throw new Error(`Chrome devtools never came up (CHROME=${CHROME}${why ? `: ${why}` : ''})`);
  }

  /** Evaluate in the page; a promise is awaited; the value comes back by value. Throws on a page exception. */
  const evaluate = async expr => {
    const response = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });

    if (response.result?.exceptionDetails) {
      throw new Error(response.result.exceptionDetails.exception?.description || response.result.exceptionDetails.text);
    }

    if (response.error) throw new Error(response.error.message);
    return response.result?.result?.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Inspector.enable');

  // a kept profile is closed as Chrome closes itself (Browser.close): a signal ends it before it writes its cookies down
  const shut = async () => {
    if (keep && !dead) {
      await send('Browser.close', {}, { timeout: 5000 }).catch(() => {});

      for (let attempt = 0; attempt < 50 && chrome.exitCode === null && chrome.signalCode === null; attempt++) {
        await sleep(100);
      }
    }

    return close();
  };

  if (!harness) return { chrome, profile, send, on, evaluate, sleep, exceptions, console: consoleLines, close: shut };
  await send('Emulation.setEmulatedMedia', { features: [] }); // the harness's own (MEDIA)
  if (focus) await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (tz) await send('Emulation.setTimezoneOverride', { timezoneId: tz }); // `tz`: the page's zone, an IANA name (the scenarios' noon, 2026-10-14)

  for (const source of pageStart(prefs, key)) await send('Page.addScriptToEvaluateOnNewDocument', { source });

  return {
    chrome,
    profile,
    send,
    on,
    evaluate,
    sleep,
    exceptions,
    console: consoleLines,
    close,
    ...onNewPage({ evaluate, send, isDead: () => !!dead }),
  };
}

/** Open the board and wait for its first SSE snapshot — drawn as it lands, the cards with it; with `hash`, open that
 *  chat and wait for its transcript. The snapshot, not a card (2026-10-14): an empty board has no card, and a scenario
 *  that starts from one (restart-page) sat out 12 s on a warning first. */
export async function openBoard(cdp, url, { hash = null } = {}) {
  await cdp.send('Page.navigate', { url });

  const snap = await cdp
    .waitFor('window.peix?.state().snapshots > 0 || document.querySelector("#lock")?.open', {
      timeout: 12_000,
      what: "the board's first snapshot, or its lock",
    })
    .catch(() => false); // no key: the lock (2026-10-16)

  if (!snap) console.error(`warning: no snapshot from the board — is the server running at ${url}?`);
  if (hash) await openChat(cdp, hash);
  return cdp.evaluate(`document.querySelectorAll('.card').length`);
}

/** Switch to a chat by id and wait for *its* transcript — `#log` drawn for that chat (2026-10-03: any `.text.md` or the
 *  page's own placeholder answered before, so the wait waited for nothing). */
export async function openChat(cdp, id) {
  await cdp.evaluate(`location.hash = ${JSON.stringify(id)}`);
  const sid = JSON.stringify(id);

  await cdp.waitFor(
    `window.peix?.state().current === ${sid} && document.querySelector('#log')?.dataset.sid === ${sid}`,
    { timeout: 8000, what: `chat ${id.slice(0, 8)} to open` },
  );
}
