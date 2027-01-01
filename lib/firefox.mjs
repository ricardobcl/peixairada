// Headless Firefox for the scenarios (BROWSER=firefox; 2026-12-24), with lib/cdp.mjs's own shape: what a scenario asks of
// Chrome by the DevTools protocol — keys, the pointer, the media, the window's size, a script before the page's — is put
// into WebDriver BiDi's words here, so there is one set of scenarios. A command not below throws: a scenario that needs it
// is Chrome's alone and says so (`meta.chrome`).
// Firefox has no pipe to be driven by, only a port on the loopback that any account could reach before this takes its one
// session. So it is for a throwaway server alone (scripts/scenario.mjs), its board made up, and never handed the live
// board's key.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onNewPage, pageStart, sleep } from './cdp.mjs';
import { firstThere, IS_MAC } from './platform.mjs';

export const FIREFOX =
  process.env.FIREFOX ||
  (IS_MAC
    ? '/Applications/Firefox.app/Contents/MacOS/firefox'
    : firstThere([
        '/usr/lib64/firefox/firefox',
        '/usr/lib/firefox/firefox',
        '/opt/firefox/firefox',
        '/usr/bin/firefox',
      ]));

const PREFS = {
  'media.peerconnection.ice.loopback': true, // WebRTC to this machine too, or a page that leaks by it looks as if it did not
  'remote.active-protocols': 1, // BiDi alone
  'focusmanager.testmode': true, // the page has the keyboard, as Chrome's focus emulation has it
  'dom.events.testing.asyncClipboard': true, // the clipboard without a press, as a permission granted
  'ui.key.menuAccessKeyFocuses': false, // Alt let go by itself goes to no menu
  'browser.tabs.loadDivertedInBackground': true, // a link's new tab never in front of the board, whose frames would stop
  'browser.startup.page': 0,
  'browser.shell.checkDefaultBrowser': false,
  'browser.aboutwelcome.enabled': false,
  'datareporting.policy.dataSubmissionEnabled': false,
  'toolkit.telemetry.reportingpolicy.firstRun': false,
  'app.normandy.enabled': false,
  'media.volume_scale': '0.0',
  'webgl.disabled': true, // headless, it has none: said at once
  'ui.prefersReducedMotion': 0, // the harness's media, never the computer's
};

// ---- keys ----
/** @type {[number, string, string][]} */
const MODS = [
  [1, 'Alt', '\uE00A'],
  [2, 'Control', '\uE009'],
  [4, 'Meta', '\uE03D'],
  [8, 'Shift', '\uE008'],
];

const NAMED = {
  Enter: '\uE007',
  Escape: '\uE00C',
  Tab: '\uE004',
  Backspace: '\uE003',
  Delete: '\uE017',
  Space: ' ',
  ' ': ' ',
  ArrowLeft: '\uE012',
  ArrowUp: '\uE013',
  ArrowRight: '\uE014',
  ArrowDown: '\uE015',
  Home: '\uE011',
  End: '\uE010',
  PageUp: '\uE00E',
  PageDown: '\uE00F',
  Alt: '\uE00A',
  Control: '\uE009',
  Meta: '\uE03D',
  Shift: '\uE008',
};

const PRINTED = {
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
};

/** A DevTools key event's key, as WebDriver names it: by its code first, since a scenario's `key` can be a Mac's (π). */
export function keyValue({ code = '', key = '', text = '', modifiers = 0 }) {
  if (NAMED[key]) return NAMED[key];
  if (NAMED[code]) return NAMED[code];
  const side = /^(Alt|Control|Meta|Shift)(Left|Right)$/.exec(code)?.[1];

  if (side) return NAMED[side];
  if (/^F\d+$/.test(code || key)) return String.fromCharCode(0xe030 + Number((code || key).slice(1)));
  const letter = /^Key([A-Z])$/.exec(code)?.[1];

  if (letter) return modifiers & 8 ? letter : letter.toLowerCase();
  if ([...(text || '')].length === 1) return text;
  return /^Digit(\d)$/.exec(code)?.[1] || PRINTED[code] || ([...key].length === 1 ? key : null);
}

/** What script.evaluate answers with, as the value it stands for — Chrome's returnByValue. */
export function fromRemote(remote) {
  if (!remote) return undefined;
  const { type, value } = remote;

  if (type === 'number') return typeof value === 'string' ? Number(value) : value;
  if (type === 'bigint') return BigInt(value);
  if (type === 'null') return null;
  if (type === 'array') return (value || []).map(fromRemote);

  if (type === 'object') {
    // a field that is undefined is left out, as it is from Chrome, which hands values over as JSON
    return Object.fromEntries(
      (value || []).filter(([, held]) => held.type !== 'undefined').map(([key, held]) => [key, fromRemote(held)]),
    );
  }

  if (['string', 'boolean', 'date'].includes(type)) return value;
  return type === 'undefined' ? undefined : {}; // a node, a function: nothing by value, as Chrome has it
}

// the media asked for by a pref of the browser's own: BiDi has the colour scheme alone
const MEDIA_PREFS = {
  'prefers-reduced-motion': ['ui.prefersReducedMotion', 'reduce'],
  'prefers-reduced-transparency': ['ui.prefersReducedTransparency', 'reduce'],
  'prefers-contrast': ['ui.useAccessibilityTheme', 'more'],
};

// what Firefox's console says as an error though nothing threw: an EventSource or a WebSocket whose server went, a
// question about notifications asked by a click a scenario made, and what a page tried and was refused
const NOT_THROWN = new RegExp(
  `^(?:${[
    'Firefox can’t establish a connection',
    'The connection to \\S+ was interrupted',
    'The Notification permission may only',
    'Content-Security-Policy: ',
    'Cross-Origin Request Blocked: ',
    'Blocked attempt to navigate another window',
    'Loading script from \\S+ .*was blocked',
    'WebRTC: ICE failed',
  ].join('|')})`,
);

/** Launch a headless Firefox: what lib/cdp.mjs's launchChrome returns, for the options the scenarios give it. */
export async function launchFirefox({
  width = 1700,
  height = 1000,
  dark = false,
  prefs = {},
  tz = null,
  key = null,
} = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'peixairada-firefox-'));

  writeFileSync(
    join(profile, 'user.js'),
    Object.entries(PREFS)
      .map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`)
      .join(''),
  );

  const firefox = spawn(
    FIREFOX,
    ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port=0', 'about:blank'],
    // the browser's own side is asked for two things no protocol has: the timelines' pace and the motion media
    { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } },
  );

  let dead = null;
  let heard = '';
  let socket = null;
  const pending = new Map();

  const fail = why => {
    dead ||= new Error(why);
    for (const request of pending.values()) request.reject(dead);
    pending.clear();
  };

  firefox.on('error', error => fail(`Firefox did not start (FIREFOX=${FIREFOX}): ${error.message}`));
  firefox.on('exit', () => fail('Firefox is gone'));
  firefox.stderr.setEncoding('utf8');

  firefox.stderr.on('data', chunk => {
    heard = (heard + chunk).slice(-8000);
  });

  /** @returns {Promise<void>} */
  const close = async () => {
    const gone = () => firefox.exitCode !== null || firefox.signalCode !== null || !firefox.pid;

    socket?.close();
    if (!gone()) firefox.kill();
    for (let tries = 0; tries < 30 && !gone(); tries++) await sleep(100);
    if (!gone()) firefox.kill('SIGKILL');

    for (let tries = 0; tries < 10; tries++) {
      try {
        rmSync(profile, { recursive: true, force: true });
        break;
      } catch {
        await sleep(200); // its content processes' last writes
      }
    }
  };

  const exceptions = [];
  const consoleLines = [];
  const listeners = new Set();
  let id = 0;

  const raw = (method, params = {}, timeout = 60_000) => {
    if (dead) return Promise.reject(dead);
    const callId = ++id;
    const { promise, resolve, reject } = Promise.withResolvers();

    const timer = setTimeout(() => {
      pending.delete(callId);
      reject(new Error(`${method}: no answer in ${timeout} ms`));
    }, timeout);

    const settle = done => value => {
      clearTimeout(timer);
      done(value);
    };

    pending.set(callId, { resolve: settle(resolve), reject: settle(reject) });
    socket.send(JSON.stringify({ id: callId, method, params }));
    return promise;
  };

  const hear = message => {
    if (message.id) {
      const request = pending.get(message.id);

      pending.delete(message.id);
      if (message.type === 'error') request?.reject(new Error(`${message.error}: ${message.message}`));
      else request?.resolve(message.result);
      return;
    }

    const { method, params } = message;

    if (method === 'log.entryAdded') {
      const thrown = params.type === 'javascript' && params.level === 'error' && !NOT_THROWN.test(params.text);

      // a worker's is its own, as in Chrome: it has no page
      if (thrown && params.source?.context) {
        exceptions.push(params.text);
      } else consoleLines.push(`${params.method || params.level}: ${params.text}`);
    }

    for (const listener of listeners) listener(message);
  };

  const connect = async () => {
    let address = null;

    for (let tries = 0; tries < 200 && !address && !dead; tries++) {
      address = /BiDi listening on (ws:\S+)/.exec(heard)?.[1];
      if (!address) await sleep(100);
    }

    if (!address) throw dead || new Error(`Firefox never said where it listens: ${heard.slice(-400)}`);
    socket = new WebSocket(`${address}/session`);
    socket.addEventListener('message', event => hear(JSON.parse(event.data)));
    socket.addEventListener('close', () => fail('the session closed — Firefox is gone'));

    await new Promise((done, refuse) => {
      socket.addEventListener('open', done);
      socket.addEventListener('error', () => refuse(new Error('Firefox refused the session')));
    });

    await raw('session.new', { capabilities: {} });
    await raw('session.subscribe', { events: ['log.entryAdded'] });
    const [page] = (await raw('browsingContext.getTree')).contexts;
    const [window] = (await raw('browsingContext.getTree', { 'moz:scope': 'chrome' })).contexts;

    return { context: page.context, chrome: window.context };
  };

  /** @type {{ context: string, chrome: string }} */
  let at;

  try {
    at = await connect();
  } catch (error) {
    await close();
    throw error;
  }

  const { context } = at;

  const script = async (expression, target) => {
    const said = await raw('script.evaluate', { expression, target: { context: target }, awaitPromise: true });

    if (said.type === 'exception') throw new Error(said.exceptionDetails.text);
    return fromRemote(said.result);
  };

  const evaluate = expression => script(expression, context);
  const inBrowser = expression => script(expression, at.chrome);

  // ---- input ----
  let held = 0; // the modifiers down, as DevTools' mask

  const act = (type, more, actions) =>
    raw('input.performActions', { context, actions: [{ type, id: type, ...more, actions }] });

  const hold = async modifiers => {
    const actions = MODS.filter(([bit]) => (held ^ modifiers) & bit).map(([bit, , value]) => ({
      type: modifiers & bit ? 'keyDown' : 'keyUp',
      value,
    }));

    held = modifiers;
    if (actions.length) await act('key', {}, actions);
  };

  // WebDriver calls a press held only while the key is down since the one before: made the browser's own way, told so
  const again = ({ key, code, windowsVirtualKeyCode: keyCode }) =>
    inBrowser(`{
      const keys = Cc['@mozilla.org/text-input-processor;1'].createInstance(Ci.nsITextInputProcessor);

      keys.beginInputTransactionForTests(window);
      keys.keydown(new KeyboardEvent('', ${JSON.stringify({ key, code, keyCode, repeat: true })}));
    }`);

  const pressKey = async params => {
    const { type, modifiers = 0 } = params;
    const value = keyValue(params);

    if (type === 'char' && !value) return insert(params.text);
    if (!value) throw new Error(`no such key in Firefox: ${JSON.stringify(params)}`);
    const own = MODS.find(([, , mod]) => mod === value);

    if (params.autoRepeat) return again(params);
    if (own) return hold(type === 'keyUp' ? modifiers & ~own[0] : modifiers | own[0]);
    await hold(modifiers);
    if (type !== 'keyUp') await act('key', {}, [{ type: 'keyDown', value }]);
    // a Mac's ⌘Z, said by name: the key alone is nothing to a Linux text box
    for (const command of params.commands || []) await evaluate(`document.execCommand(${JSON.stringify(command)})`);

    if (type !== 'rawKeyDown' && type !== 'keyDown') {
      await act('key', {}, [{ type: 'keyUp', value }]);
      await hold(0);
    }
  };

  const insert = text => evaluate(`document.execCommand('insertText', false, ${JSON.stringify(text)})`);
  const BUTTONS = { left: 0, middle: 1, right: 2 };

  const GECKO_MODS = [1, 2, 8, 4]; // Alt, Control, Meta, Shift, in MODS' order

  // WebDriver counts every press as a first: a double click's second is made the browser's own way, which counts as told.
  // Never a move: after one of WebDriver's, the browser's own are dropped
  const countedPress = async (event, { x, y, button, modifiers, clickCount }) => {
    const mods = MODS.reduce((sum, [bit], index) => sum | (modifiers & bit ? GECKO_MODS[index] : 0), 0);
    const how = JSON.stringify({ button: BUTTONS[button] ?? 0, clickCount, modifiers: mods });

    await inBrowser(`{
      const box = gBrowser.selectedBrowser.getBoundingClientRect();
      window.synthesizeMouseEvent('${event}', box.left + ${Number(x)}, box.top + ${Number(y)}, ${how}, {});
    }`);
  };

  const MOUSE = {
    mouseMoved: [],
    mousePressed: ['mousedown', 'pointerDown'],
    mouseReleased: ['mouseup', 'pointerUp'],
  };

  // a modifier stays down until an event comes without it, as a hand has it: let go at once, the page would hear that too
  const pointer = async params => {
    const { type, x, y, button = 'left', modifiers = 0, clickCount = 1, deltaX = 0, deltaY = 0 } = params;
    const at = { x: Math.round(x), y: Math.round(y), duration: 0 };

    await hold(modifiers);
    if (type === 'mouseWheel') return act('wheel', {}, [{ type: 'scroll', ...at, deltaX, deltaY }]);
    const [event, action] = MOUSE[type];

    if (clickCount > 1 && event) return countedPress(event, { x, y, button, modifiers, clickCount });
    const then = action ? [{ type: action, button: BUTTONS[button] ?? 0 }] : [];

    return act('pointer', { parameters: { pointerType: 'mouse' } }, [{ type: 'pointerMove', ...at }, ...then]);
  };

  // ---- the page's surroundings ----
  const media = async ({ features = [] }) => {
    const asked = Object.fromEntries(features.filter(({ value }) => value).map(({ name, value }) => [name, value]));
    const strange = Object.keys(asked).filter(name => name !== 'prefers-color-scheme' && !MEDIA_PREFS[name]);

    if (strange.length) throw new Error(`Firefox cannot be asked for ${strange}`);

    await raw('emulation.setMediaFeaturesOverride', {
      contexts: [context],
      features: { 'prefers-color-scheme': asked['prefers-color-scheme'] || (dark ? 'dark' : 'light') },
    });

    await inBrowser(
      Object.entries(MEDIA_PREFS)
        .map(([name, [pref, on]]) => `Services.prefs.setIntPref('${pref}', ${asked[name] === on ? 1 : 0});`)
        .join('\n'),
    );

    // a pref reaches the page a moment later; one it never does is said by the check that wanted it
    const reached = Object.entries(MEDIA_PREFS)
      .map(([name, [, on]]) => `matchMedia('(${name}: ${on})').matches === ${asked[name] === on}`)
      .join(' && ');

    await evaluate(`new Promise(done => {
      const until = Date.now() + 1000;
      (function look() { ${reached} || Date.now() > until ? done(0) : setTimeout(look, 5); })();
    })`);
  };

  let window = [0, 0];

  // the window as large at least, or a press past its edge is on nothing
  const size = async ({ width: wide, height: high, deviceScaleFactor: scale }) => {
    if (wide > window[0] || high > window[1]) {
      window = [Math.max(wide, window[0]), Math.max(high, window[1])];
      await inBrowser(`window.resizeTo(${window[0] + 100}, ${window[1] + 200}); 0`);
    }

    await raw('browsingContext.setViewport', {
      context,
      viewport: { width: wide, height: high },
      devicePixelRatio: scale || null,
    });
  };

  /** @type {(() => Promise<unknown>) | null} */
  let unblock = null;

  /** Requests to these addresses fail, `*` anything, as DevTools has them: each request is held till it is judged. */
  const block = async ({ urls }) => {
    await unblock?.();
    unblock = null;
    if (!urls.length) return;

    const shut = urls.map(url => new RegExp(`^${url.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`));

    const judge = ({ method, params }) => {
      if (method !== 'network.beforeRequestSent' || !params.isBlocked) return;
      const { request, url } = params.request;
      const how = shut.some(one => one.test(url)) ? 'network.failRequest' : 'network.continueRequest';

      raw(how, { request }).catch(() => {}); // its page went meanwhile, and the request with it
    };

    listeners.add(judge);

    const { subscription } = await raw('session.subscribe', {
      events: ['network.beforeRequestSent'],
      contexts: [context],
    });

    const { intercept } = await raw('network.addIntercept', { phases: ['beforeRequestSent'], contexts: [context] });

    unblock = async () => {
      await raw('network.removeIntercept', { intercept });
      await raw('session.unsubscribe', { subscriptions: [subscription] });
      listeners.delete(judge);
    };
  };

  /** A tab or a window opened from here on, said as DevTools says it; the page's own is left out. */
  const discover = async () => {
    listeners.add(({ method, params }) => {
      if (method !== 'browsingContext.contextCreated' || params.context === context) return;
      const targetInfo = { type: params.parent ? 'iframe' : 'page', url: params.url };

      for (const listener of [...listeners]) listener({ method: 'Target.targetCreated', params: { targetInfo } });
    });

    await raw('session.subscribe', { events: ['browsingContext.contextCreated'] });
  };

  const COMMANDS = {
    'Input.dispatchKeyEvent': pressKey,
    'Input.dispatchMouseEvent': pointer,
    'Input.insertText': ({ text }) => insert(text),
    'Emulation.setEmulatedMedia': media,
    'Emulation.setDeviceMetricsOverride': size,
    'Emulation.clearDeviceMetricsOverride': () => size({ width, height, deviceScaleFactor: null }),
    // PREFS has the clipboard
    'Browser.grantPermissions': async ({ permissions, origin }) => {
      if (!permissions.includes('notifications')) return;
      await raw('permissions.setPermission', { descriptor: { name: 'notifications' }, state: 'granted', origin });
    },
    'Page.navigate': ({ url }) => raw('browsingContext.navigate', { context, url, wait: 'none' }),
    'Page.reload': () => raw('browsingContext.reload', { context, wait: 'none' }),
    'Page.addScriptToEvaluateOnNewDocument': async ({ source }) => ({
      identifier: (
        await raw('script.addPreloadScript', { functionDeclaration: `() => { ${source}\n }`, contexts: [context] })
      ).script,
    }),
    'Page.removeScriptToEvaluateOnNewDocument': ({ identifier }) =>
      raw('script.removePreloadScript', { script: identifier }),
    // it holds across a reload, as Chrome's does: the tab's own, not the document's
    'Animation.setPlaybackRate': ({ playbackRate }) =>
      inBrowser(
        `gBrowser.selectedBrowser.browsingContext.animationsPlayBackRateMultiplier = ${Number(playbackRate)}; 0`,
      ),
    'Network.enable': async () => {}, // nothing to turn on
    'Target.setDiscoverTargets': discover,
    'Network.setBlockedURLs': block,
    'Page.captureScreenshot': ({ clip }) =>
      raw('browsingContext.captureScreenshot', {
        context,
        ...(clip ? { clip: { type: 'box', x: clip.x, y: clip.y, width: clip.width, height: clip.height } } : {}),
      }),
  };

  /** A DevTools command, answered as Chrome answers it: `{ result }`. */
  const send = async (method, params = {}) => {
    if (!COMMANDS[method]) throw new Error(`${method}: no such thing in Firefox (lib/firefox.mjs)`);
    return { result: await COMMANDS[method](params) };
  };

  const on = (method, fn) => {
    const listener = message => {
      if (message.method === method) fn(message.params);
    };

    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  try {
    await size({ width, height, deviceScaleFactor: null });
    await media({});
    // headless, its window comes up without the keyboard: no focus, no blur, and a page that thinks itself behind
    await inBrowser(`window.focus(); gBrowser.selectedBrowser.focus();`);

    // it knows Etc/GMT-5, not Etc/GMT
    if (tz) {
      await raw('emulation.setTimezoneOverride', { timezone: tz === 'Etc/GMT' ? '+00:00' : tz, contexts: [context] });
    }

    for (const source of pageStart(prefs, key)) await send('Page.addScriptToEvaluateOnNewDocument', { source });
  } catch (error) {
    await close();
    throw error;
  }

  return {
    browser: 'firefox',
    chrome: firefox,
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
