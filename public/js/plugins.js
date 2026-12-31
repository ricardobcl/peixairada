// ---- plugins, the page's half (2026-11-27; on the board's slots since 2026-12-19) ------------------------------------
// What a plugin's page script reaches is `window.peix.ext`: `register(name, hooks)`, which puts its hooks in the board's
// slots (core.js) and hands back a handle bound to its name, and nothing else of this function's. API 5:
//   rows(chat, where)        [{t, sub?, off?, tone?, fn({at})} | {hr: true}]: a chat's menus — `card`, its
//                            right-click; `launcher`, the open chat's actions (`at`: where a menu of its own goes)
//   links                    [{re, href(match), title?(match)}]: links in the transcript, http(s) or a scheme it
//                            claims (`schemes`, below)
//   settings(box, handle)    its section of Settings › Plugins, drawn into `box` (or its markup, returned)
//   current(chat, handle)    the open chat changed: it, or null when none is (API 5); not called at register
//   blocks(block, chat)      what it can do with a block of a reply, or a selection (API 12, below)
//   head(chat)               a mark in the open chat's header, and the box under it (API 13, below)
// The handle: api(method, sub, body) — its own routes, /api/x/<name>/… —, on(event, fn) — its server part's events —,
// menu(rows, at), note(text, bad), store (its corner of localStorage), startChat({cwd, task, prompt, send}), open(id),
// chat(id), chats(), current(), relink() — the transcript drawn again, its links as they are now —, config(), esc,
// openPage(chatId, url, {title, cookies}) — a web page on a tab of the chat's, logged in (below) —, typeInShell(chatId,
// cmd) and typeInChat(chatId, text) — typed, never sent —, resumeChat(chatId) — a drawer here (API 6, below) —,
// runInTab(chatId, cmd, {title}) — run, in a tab of its own (API 7, below) —, pageIn(box, url, {title, cookies}) — a web
// page in its open place or its tab, over a box of it, logged in (API 8, below) —, surfaceIn(box, {onShow, onEnd,
// onPaste}) — what a program of its own draws, over a box of either (API 11, plugin/surface.js).
// The plugins' scripts run after this page's, each its own block (server/plugins.mjs); a hook that throws is the
// plugin's, said in the console and the server's log, and the menu, the transcript or the pane goes on without it; a box
// it was to draw says so (extDraws).
const exts = new Map(); // name → {hooks, links, on: Map(event → [fn]), handle, kinds: Map(kind → its tab kind)}
const EXT_NAME = /^[a-z][a-z0-9-]{0,31}$/;
const EXT_API = 13; // the server's PLUGIN_API

// …counted beside its server part's, in Settings › Plugins (2026-12-31)
const plugSlips = Object.assign(new Map(), { soon: /** @type {ReturnType<typeof setTimeout> | 0} */ (0) });

function plugSlipsSay() {
  plugSlips.soon = 0;
  plugDraw();
}

/** A plugin's own fault: said in the console, and in the server's log, as the app's web view has no inspector. */
function extSlip(name, what, error) {
  plugSlips.set(name, (plugSlips.get(name) || 0) + 1);
  plugSlips.soon ||= setTimeout(plugSlipsSay, 500); // a hook may throw at every draw
  console.error(`[peixairada] the ${name} plugin — ${what}:`, error);
  pageSay('plugin', `the ${name} plugin — ${what}: ${error?.message || error}`, '', error?.stack);
}

const HEAD_TALL = 48; // a place's head, near enough
const extSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** What a plugin's words hang under: the chat's header, or the top of the place that has its column. */
function extUnder() {
  const head = $('#shead');

  if (head.getClientRects().length) return head;
  const { left, top, width } = $($('#main').classList.contains('xmain') ? '#xmain' : '#main').getBoundingClientRect();

  return { getBoundingClientRect: () => new DOMRect(left + 12, top, width - 24, HEAD_TALL) };
}

/** Under its middle: where a menu goes that no click placed. */
function extHeadAt() {
  const rect = extUnder().getBoundingClientRect();

  return [rect.left + rect.width / 2 - 120, rect.bottom + 4];
}

/** A plugin's rows as the menus take them: plain fields, each press the plugin's own to fail. */
function extRowsOf(name, given, at) {
  return (Array.isArray(given) ? given : [])
    .filter(row => row?.hr || (row && typeof row.t === 'string'))
    .map(row =>
      row.hr
        ? { hr: true }
        : {
            t: row.t,
            ...(row.sub ? { sub: String(row.sub) } : {}),
            off: !!row.off || typeof row.fn !== 'function',
            caution: !!row.warn || row.tone === 'warn', // amber, never the board's red (API 5)
            ...(row.icon
              ? { ic: `<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true">${extIcon(row.icon)}</svg>` }
              : {}),
            fn: () => {
              try {
                row.fn({ at: at() });
              } catch (error) {
                extSlip(name, row.t, error);
              }
            },
          },
    );
}

// a chat's menus: each plugin's rows, after the board's
slot('chat:rows', (session, where) => {
  const at = () => (where === 'card' ? $('#ctxm')._at?.slice(0, 2) : extHeadAt());
  const rows = [];

  for (const [name, ext] of exts) {
    if (typeof ext.hooks.rows !== 'function') continue;

    try {
      rows.push(...extRowsOf(name, ext.hooks.rows(session, where), at));
    } catch (error) {
      extSlip(name, 'rows', error);
    }
  }

  return rows;
});

/** Each plugin's hook of that name, called with `args`: what it gave, by plugin — a throw said, and left out. */
function extEach(hook, ...args) {
  const out = [];

  for (const [name, ext] of exts) {
    if (typeof ext.hooks[hook] !== 'function') continue;
    const given = extCall(name, hook, () => ext.hooks[hook](...args));

    if (given != null && given !== false && given !== '') out.push([name, given]);
  }

  return out;
}

const extText = (value, most) => String(value ?? '').slice(0, most);

// ---- links a plugin claims (2026-12-20, API 4: `schemes: [{scheme, open(url, {chat})}]`) ----------------------------
// `acmeapp:` links in the transcript (a reply's own, or its `links` matchers'), on its card lines: kept by the sanitiser,
// and a click is its `open`, never the system's. Not the web's, mail, files, a script's or an editor's; one plugin a
// scheme, the first to claim it.
const SCHEME_NAME = /^[a-z][a-z0-9+.-]{1,31}$/;

const SCHEMES_KEPT = new Set([
  'http',
  'https',
  'mailto',
  'file',
  'javascript',
  'data',
  'blob',
  'about',
  'vbscript',
  'ws',
  'wss',
  'ftp',
  'tel',
  'sms',
  'vscode',
  'vscode-insiders',
  'zed',
  'x-github-client',
]);

function extSchemes(name, hooks) {
  for (const given of Array.isArray(hooks.schemes) ? hooks.schemes : []) {
    const scheme = String(given?.scheme ?? '').toLowerCase();

    if (!SCHEME_NAME.test(scheme) || SCHEMES_KEPT.has(scheme) || typeof given.open !== 'function') {
      extSlip(name, 'schemes', new Error(`"${scheme}:" is not a scheme a plugin may claim`));
    } else if (CLAIMS.has(scheme) && CLAIMS.get(scheme).name !== name) {
      extSlip(name, 'schemes', new Error(`"${scheme}:" is the ${CLAIMS.get(scheme).name} plugin's`));
    } else CLAIMS.set(scheme, { name, open: given.open });
  }
}

/** A link a plugin gives: a web page, or a scheme it claims itself; else null. */
const extHref = (name, href) =>
  /^https?:\/\//i.test(href) || claimOf(href)?.name === name ? String(href).slice(0, 2000) : null;

/** A link clicked, if its scheme is claimed: its plugin's to open, with the chat it was in. True when it was one. */
function openClaimed(href, session) {
  const claim = claimOf(href);

  if (!claim) return false;

  extCall(claim.name, `${String(href).split(':')[0]}: open`, () =>
    claim.open(String(href), { chat: session ? xChatOf(session) : null }),
  );

  return true;
}

// a mark in the open chat's header (API 13): `head(chat)` → {marks, words, label, tone?, old?, open(box, at)}, null while
// there is no news. The board draws the marks (chat/head-mark.js) and holds the box; what stands in it is the plugin's.
const HEAD_MARKS = new Set(['on', 'part', 'off', 'broke', 'gate', 'unknown']);
const HEAD_LEGS = new Set(['gone', 'road', 'guess']);
const HEAD_MOST = 6;
const HEAD_WORDS = 24;

function extHead(name, given, session) {
  const marks = (Array.isArray(given.marks) ? given.marks : []).slice(0, HEAD_MOST);
  const words = extText(given.words, HEAD_WORDS).trim();

  if (!marks.length || !marks.every(mark => HEAD_MARKS.has(mark?.mark)) || !words || typeof given.open !== 'function') {
    extSlip(name, 'head', new Error('head gives {marks, words, label, open}, each mark one of the six'));
    return [];
  }

  return {
    plugin: name,
    marks: marks.map(({ mark, level, now, shut, lead, leg }) => ({
      mark,
      level: MARK_PART.includes(level) ? level : null,
      now: !!now,
      shut: !!shut,
      lead: !!lead,
      leg: HEAD_LEGS.has(leg) ? leg : null,
    })),
    words,
    label: extText(given.label || words, 300),
    tone: given.tone === 'warn' || given.tone === 'news' ? given.tone : null,
    old: !!given.old,
    open: (box, shut) => {
      const { handle } = exts.get(name);

      const drawn = extDraws(name, 'head: open', box, () =>
        given.open(box, { chat: state.sessions.get(session.id) || session, handle, shut }),
      );

      return () => extEnds(name, 'head: close', drawn);
    },
  };
}

slot('chat:head', session => extEach('head', session).flatMap(([name, given]) => extHead(name, given, session)));

// a section of the open chat's properties: `props(chat)` → {title?, items: [{t, sub?, href?, tip?, fn?}]} or the items
slot('chat:props', session =>
  extEach('props', session).map(([name, given]) => ({
    title: extText(given.title || name, 60),
    items: (Array.isArray(given) ? given : given.items || [])
      .filter(item => item && item.t != null)
      .slice(0, 20)
      .map(item => ({
        t: extText(item.t, 120),
        sub: extText(item.sub, 200),
        tip: extText(item.tip, 400),
        href: typeof item.href === 'string' && /^https?:\/\//i.test(item.href) ? item.href : null,
        fn: typeof item.fn === 'function' ? () => extCall(name, `${item.t}`, () => item.fn()) : null,
      })),
  })),
);

// a segment on the status bar's right: `bar()` → [{text, tip?, tone?, key?, keep?, fn?}]; a press is `fn({at, rect})`,
// `rect` the segment's and `at` where the handle's menu goes for it — above it, the bar being the window's foot
// (2026-12-20). Each carries its plugin's name and its `key` (a tab kind's kind of name) for the plugin's CSS to style
// by, and `keep` gives way last, as a warning does, in no colour of its own.
slot('bar', () =>
  extEach('bar').flatMap(([name, given]) =>
    (Array.isArray(given) ? given : [given])
      .filter(seg => seg && seg.text != null)
      .slice(0, 3)
      .map(seg => ({
        text: extText(seg.text, 40),
        tip: extText(seg.tip || `the ${name} plugin’s`, 400),
        tone: seg.tone === 'warn' || seg.tone === 'ok' ? seg.tone : null,
        plugin: name,
        key: EXT_KIND.test(String(seg.key)) ? seg.key : null,
        kept: seg.keep === true || seg.tone === 'warn',
        fn:
          typeof seg.fn === 'function'
            ? (/** @type {DOMRect} */ box) =>
                extCall(name, `bar ${seg.text}`, () =>
                  seg.fn({
                    at: [box.left, box.top - 4, true],
                    rect: { left: box.left, top: box.top, width: box.width, height: box.height },
                  }),
                )
            : null,
      })),
  ),
);

// the transcript's links: each plugin's matchers over a run of text, http(s) alone
slot('chat:links', text => {
  const out = [];

  for (const [name, ext] of exts) {
    for (const link of ext.links) {
      try {
        for (const match of text.matchAll(link.re)) {
          const given = link.href(match);
          const href = typeof given === 'string' ? extHref(name, given) : null;

          if (!href) continue;

          out.push({
            start: match.index,
            end: match.index + match[0].length,
            href,
            title: link.title ? String(link.title(match) || '') : '',
          });
        }
      } catch (error) {
        extSlip(name, 'links', error);
      }
    }
  }

  return out;
});

// what can be done with a block of a reply (API 12): each plugin's `blocks(block, chat)` → {label, tip?, tone?, icon?,
// fn(block)}, null for none, or a promise of either. The block is a copy, and the plugin's to read alone. With `answer(box,
// block, at)` the press says what it found under the block (API 13, chat/answers.js), and `fn` is a second way, not run.
const EXT_LABEL = 48;
const EXT_FIRST = 12; // rows it asks with

function extOfferOf(name, given, session) {
  const answers = typeof given?.answer === 'function'; // API 13

  if (typeof given?.label !== 'string' || !(answers || typeof given.fn === 'function')) return null;

  return {
    label: extText(given.label, EXT_LABEL),
    tip: extText(given.tip, 300),
    tone: given.tone === 'production' ? 'production' : null,
    ...(given.icon ? { icon: extIcon(given.icon) } : {}),
    plugin: name,
    ...(typeof given.fn === 'function' && { fn: block => given.fn({ ...block }) }),
    ...(answers && {
      answer: (box, block, at) =>
        given.answer(box, { ...block }, { ...at, chat: xChatOf(session), handle: exts.get(name)?.handle }),
    }),
    ...(Array.isArray(given.first) && {
      first: given.first
        .slice(0, EXT_FIRST)
        .filter(row => row?.t && row.id != null)
        .map(row => ({ t: extText(row.t, 80), sub: extText(row.sub, 120), id: String(row.id) })),
    }),
  };
}

slot('chat:blocks', (block, session) =>
  extEach('blocks', { ...block }, session).map(([name, given]) =>
    typeof given.then === 'function'
      ? given.then(
          offer => extOfferOf(name, offer, session),
          error => extSlip(name, 'blocks', error),
        )
      : extOfferOf(name, given, session),
  ),
);

/** A plugin's event from the server's stream ({plugin, event, data}). */
function pluginEvent({ plugin, event, data }) {
  for (const fn of exts.get(plugin)?.on.get(event) || []) {
    try {
      fn(data);
    } catch (error) {
      extSlip(plugin, `on ${event}`, error);
    }
  }
}

/** A new chat in `cwd` — through a launcher of its Taskfile when `task` — and, once its claude is up and asks nothing,
 *  `prompt` typed into it: sent with `send`, else left in its box for you to finish. The chat comes up as ⌥⌘N's does.
 *  @param {string} name
 *  @param {{cwd?: string, task?: string | null, prompt?: string, send?: boolean}} [options] */
async function extStartChat(name, { cwd, task = null, prompt = '', send = false } = {}) {
  const started = await newChat(cwd, task);

  return started?.terminal && prompt ? extTyped(name, started, prompt, send) : started || null;
}

/** Words typed into a chat just started, once its claude is up and waits on nothing. With words of yours in its prompt by
 *  then they go on a line after those, and are not sent: ⏎ would send both. */
async function extTyped(name, started, prompt, send) {
  const termId = started.terminal.id;
  const until = Date.now() + 180_000;
  let chat = null;

  while (Date.now() < until && !chat) {
    chat = [...state.sessions.values()].find(
      session => session.terminal?.id === termId && session.alive && session.status !== 'working' && !asking(session),
    );

    if (!chat) await extSleep(300);
  }

  if (!chat) {
    note($('#shead'), `${name}: its claude did not come up in 3 minutes — nothing typed`, true);
    return started;
  }

  await extSleep(400); // its box drawn before the words come
  let why = await drawerType(chat, prompt, send, { empty: send });
  const after = send && /draft of yours/.test(why || ''); // the server's word for it (DRAFT, terminals/socket.mjs)

  if (after) why = await drawerType(chat, `\n${prompt}`, false, {});
  if (why) note($('#shead'), `${name}: the words were not typed — ${why}`, true);
  else if (after) note($('#shead'), `${name}: typed after your own words, not sent — ⏎ sends both`);
  return { ...started, sessionId: chat.id };
}

// A chat resumed here for a plugin (2026-12-20, API 6: handle.resumeChat(chatId)): one that runs nowhere gets a drawer as
// the board's Resume starts it (resumeDrawer: its folder cloned or put back first), and the promise waits for its claude
// to be up and waiting on nothing, so the plugin's typeInChat can type into it next; one already in a drawer here is
// waited for the same way. Nothing is sent and the chat is not opened. Refused, saying why: a chat not on the board, one
// asking you, one running elsewhere (VS Code, another terminal, the background: a take-over or an attach is yours to
// choose, on the board), one with nothing to resume (the server's word).
const RESUME_UP_MS = 60_000;

async function extResumeChat(id) {
  const session = state.sessions.get(id);

  if (!session) throw new Error('resumeChat: it is not on the board');
  if (asking(session)) throw new Error(`resumeChat: ${ASKS_FIRST}`);
  let termId = drawerOf(session)?.id || null;
  const resumed = !termId;

  if (resumed && session.alive) {
    const where = inVsCode(session)
      ? 'in VS Code'
      : inBackground(session)
        ? 'in the background'
        : 'in another terminal';

    throw new Error(`resumeChat: it runs ${where} — take it over or attach it on the board`);
  }

  if (resumed) {
    try {
      const result = await resumeDrawer(session);

      termId = result.terminal.id;
      if (state.current === id) saidBack(result.back);
    } catch (error) {
      throw new Error(`resumeChat: ${error.message}`, { cause: error });
    }
  }

  const until = Date.now() + RESUME_UP_MS;

  for (;;) {
    const now = state.sessions.get(id);

    if (!now || (now.terminal?.id === termId && now.terminal.exited != null)) {
      throw new Error('resumeChat: its claude has ended');
    }

    if (asking(now)) throw new Error(`resumeChat: ${ASKS_FIRST}`);
    if (now.alive && drawerOf(now)?.id === termId) return { terminal: termId, resumed };
    if (Date.now() > until) throw new Error('resumeChat: its claude did not come up in a minute');
    await extSleep(300);
  }
}

// A run (API 7, runInTab, 2026-12-20): a plugin's command in a tab of its own on the chat, in front — run, not typed: the
// press that asked for it was the go. Through the shell a drawer's claude goes through, so with your login shell's PATH;
// the command in that shell's environment, never its argv (lib/termhold.mjs RUN_SH). Its end is the server's word
// (`ran`) or the shell's exit, read off the chat's shells as the snapshots bring them, so a reload loses the promise
// alone. `{code}`: 0, or 130 for ⌃C, and the tab went with it; another code, and a zsh stays on its output; null when the
// tab was closed first. The same run while it runs is shown again and waited for, never started twice.
const RUN_SEEN_MS = 10_000; // a run's tab not yet in the chat's snapshot: waited for this long

async function extRunInTab(id, command, options) {
  const session = state.sessions.get(id);

  if (!session?.cwd) throw new Error('runInTab: no chat with a folder to run in');
  if (typeof command !== 'string' || !command.trim()) throw new Error('runInTab: a command to run');
  const title = typeof options?.title === 'string' ? options.title : '';

  if (state.current !== id) await openSession(id);
  let shell;

  try {
    shell = await startShell(state.sessions.get(id) || session, true, undefined, { command, title });
  } catch (error) {
    throw new Error(`runInTab: ${error.message}`, { cause: error });
  }

  if (!shell) throw new Error('runInTab: its tab did not start');
  const until = Date.now() + RUN_SEEN_MS;
  let seen = false;

  for (;;) {
    const term = (state.sessions.get(id)?.shells || []).find(one => one.id === shell.id);

    if (term?.ran != null) return { code: term.ran };
    if (term?.exited != null) return { code: term.closing ? null : term.exited };
    if (term) seen = true;
    else if (seen || Date.now() > until) return { code: null };
    await extSleep(1000);
  }
}

/** A plugin's corner of localStorage: `peixairada-x-<name>`, a JSON object; none to be had is the default. */
function extStore(name) {
  const key = `peixairada-x-${name}`;

  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(key) || '{}') || {};
    } catch {
      return {};
    }
  };

  return Object.freeze({
    get: (field, fallback = null) => read()[field] ?? fallback,
    set: (field, value) => {
      try {
        localStorage.setItem(key, JSON.stringify({ ...read(), [field]: value }));
      } catch {
        // no storage to be had, or it is full: the plugin's default again next time
      }
    },
  });
}

// A plugin's page, opened logged in (2026-12-20, API 4: handle.openPage(chatId, url, {title, cookies})). In the app, a
// page tab of that chat's, as a PR's is, its cookies set by the shell in the page's own store — for the URL's host alone,
// in memory — before it loads (Pane.swift's pageCookies, which checks them again); in a browser, which cannot set another
// site's cookies, a new window without them. An https address, or http on this Mac's own names. A cookie's value goes
// to the shell alone: never into a key, the page's storage, a log or an error (which say a cookie by its place).
const PAGE_HTTP = new Set(['localhost', '127.0.0.1', '[::1]']);
const PAGE_COOKIES_MAX = 20; // the shell's pageCookiesMax
const COOKIE_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/; // a token
const COOKIE_VALUE = /^[\x20-\x3a\x3c-\x7e]*$/; // printable ASCII but `;`
const COOKIE_PATH = /^\/[\x21-\x3a\x3c-\x7e]{0,1023}$/;
const SAME_SITE = ['Lax', 'Strict', 'None'];
const PAGE_WAIT_MS = 10_000;
const pageWaits = new Map(); // seq → what the shell's answer settles
let pageSeq = 0;

/** The address a plugin's page is opened at, as the URL parser writes it, or a throw saying why not. */
function extPageUrl(url) {
  let parsed;

  try {
    parsed = new URL(String(url));
  } catch {
    throw new Error('openPage: not an address');
  }

  if (parsed.username || parsed.password) throw new Error('openPage: an address with a login in it');
  if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && PAGE_HTTP.has(parsed.hostname))) return parsed;
  throw new Error('openPage: https, or http on localhost, 127.0.0.1 or [::1] alone');
}

/** The cookies as the shell takes them, every field said, `secure` the address's https unless given — or a throw
 *  naming the cookie by its place, never its value. */
function extCookies(given, secureAt) {
  if (given == null) return [];
  if (!Array.isArray(given)) throw new Error('openPage: cookies is a list');
  if (given.length > PAGE_COOKIES_MAX) throw new Error(`openPage: ${PAGE_COOKIES_MAX} cookies at most`);

  return given.map((cookie, at) => {
    const wrong = what => new Error(`openPage: cookie ${at + 1}: ${what}`);

    if (!cookie || typeof cookie !== 'object') throw wrong('not a cookie');
    const { name, value, path = '/', secure = secureAt, httpOnly = false, sameSite = null, expires = null } = cookie;

    if (typeof name !== 'string' || !COOKIE_NAME.test(name)) throw wrong('its name is not a cookie name');

    if (typeof value !== 'string' || !COOKIE_VALUE.test(value)) {
      throw wrong('its value has a character a cookie cannot carry');
    }

    if (name.length + value.length > 4096) throw wrong('over 4096 characters, name and value');
    if (typeof path !== 'string' || !COOKIE_PATH.test(path)) throw wrong('its path is not one');

    if (typeof secure !== 'boolean' || typeof httpOnly !== 'boolean') {
      throw wrong('secure and httpOnly are true or false');
    }

    if (sameSite !== null && !SAME_SITE.includes(sameSite)) throw wrong('sameSite is Lax, Strict or None');
    if (expires !== null && !(Number.isFinite(expires) && expires > 0)) throw wrong('expires is a time, in ms');
    return { name, value, path, secure, httpOnly, sameSite, expires };
  });
}

/** The shell's word that a page's cookies are set (Pane.swift's pageCookies), or why not. */
window.peixPageReady = (seq, error) => pageWaits.get(seq)?.(error);

/** The cookies to the shell, for the store of the page `key` names: settled once it has set them all. */
function shellSetsCookies(key, url, cookies, { shut = false, looks = false } = {}) {
  const seq = ++pageSeq;

  return /** @type {Promise<void>} */ (
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pageWaits.delete(seq);
        reject(new Error('openPage: the app set no cookies — an app older than the board: update it'));
      }, PAGE_WAIT_MS);

      pageWaits.set(seq, error => {
        clearTimeout(timer);
        pageWaits.delete(seq);
        if (error) reject(new Error(`openPage: ${error}`));
        else resolve();
      });

      post({ type: 'pageCookies', seq, key, url, cookies, ...(shut && { shut }), ...(looks && { looks }) });
    })
  );
}

/** handle.openPage: no await before the window a browser opens, so a click's leave to open one holds. */
function extOpenPage(id, url, opts = {}) {
  const session = state.sessions.get(id);

  if (!session) return Promise.reject(new Error(`openPage: no chat ${id}`));

  let parsed;
  let cookies;

  try {
    parsed = extPageUrl(url);
    cookies = extCookies(opts?.cookies, parsed.protocol === 'https:');
  } catch (error) {
    return Promise.reject(error);
  }

  const title = String(opts?.title ?? '')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .trim()
    .slice(0, 80);

  if (!inApp) {
    window.open(parsed.href, '_blank', 'noopener');
    return Promise.resolve({ shown: 'window' });
  }

  const logged = cookies.length > 0; // a tab of its own kind, ghk: (tabs.js isLoggedTab)
  const key = pageTab(session, parsed.href, logged) || pageKey(session, parsed.href, logged);

  return (cookies.length ? shellSetsCookies(key, parsed.href, cookies) : Promise.resolve()).then(() => {
    if (title) pageTitles.set(key, title);
    openPageTab(state.sessions.get(id) || session, key);
    return { shown: 'tab' };
  });
}

// A web page inside a plugin's place (API 8, 2026-12-21: handle.pageIn(box, url, {title, cookies})): over `box`, an
// element of its `main` place, wherever that is drawn, for as long as it shows — the app's own web view, as Loops' page
// is over its column, so no chat has it on a tab. Each call is a page of its own, in a store of its own with these cookies
// alone (a key never used before): a login never meets what an older one left. It stays loaded while the place is shut or
// its box is hidden, up again when the box is; `put(box)` moves it, or says its box moved without a change of size;
// `nav` is a browser's buttons, `go(url)` another address of the same site in it, `close()` its end. In a browser, a
// window without the cookies, as openPage.
// In a tab of its own in a chat too (API 12, 2026-12-24): up while the tab is in front, ended as the tab closes. It has
// the keys once it is clicked, or once you go to its tab with it there already; one that comes later takes none. The
// four at once are a place's: a chat's tab has one at most of its kind, and the app lets go of the longest unseen.
// `xPages` (core.js) has them, key → {name, box, onUrl, surface}.
const XPAGES_MAX = 4; // a plugin's place's at once: each is a web view kept alive
let xPageSeq = Date.now(); // never a key the shell has a store for, the board reloaded or not

const xPageSight = 'ResizeObserver' in window ? new ResizeObserver(() => repostPane()) : null;

/** A page's box followed: its own size, and that of all it is in, since a box may move and stay as large. */
function xPageFollow(box) {
  for (let el = box; el && el.id !== 'xmain' && el.id !== 'groups'; el = el.parentElement) xPageSight?.observe(el);
}

/** A box's rounded corner in pixels: its style's own, a share of its width as well. */
function cornerOf(box, width) {
  const said = getComputedStyle(box).borderTopLeftRadius;
  const size = parseFloat(said) || 0;

  return Math.round(said.split(' ')[0].endsWith('%') ? (size / 100) * width : size);
}

/** The chat's tab a page is drawn in, or null for a place's. */
function xPageTab(page) {
  return /** @type {HTMLElement | null} */ (page?.box.closest('.xtab, .fview') || null);
}

/** Whether a page's box is where it may be seen: its plugin's place, open, or a tab of its, with no place over it. */
function xPageUp(page) {
  const tab = xPageTab(page);

  if (tab) {
    const own = tab.matches('.fview') ? 'file:' : `x:${page.name}:`; // a file's tab, the board's own (file/page.js)

    return tab.isConnected && !tab.hidden && !placeHides() && tab.dataset.tab.startsWith(own);
  }

  return !!xp.on?.startsWith(`x:${page.name}:`) && $('#xmain').contains(page.box);
}

/** The plugins' pages on show, each where its box is: the open place's, or those of the tabs in front. */
function xPanes() {
  const out = [];

  for (const [key, page] of xPages) {
    if (!xPageUp(page)) continue;
    const rect = page.box.getBoundingClientRect();

    if (rect.width < 1 || rect.height < 1) continue; // hidden: kept loaded, not shown

    out.push({
      key,
      left: Math.round(rect.left),
      top: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      ...(page.surface && { corner: cornerOf(page.box, rect.width) }),
    });
  }

  return out;
}

/** The pages the app is to keep while they are out of sight: a place's, the open chat's tabs', every program's picture.
 *  Another chat's may go when there are many, as its own pages may: made again, in its login, once it is looked at. */
function xPagesKept() {
  return [...xPages]
    .filter(([, page]) => page.surface || !xPageTab(page) || xPageTab(page).dataset.chat === state.current)
    .map(([key]) => key);
}

/** Whose the keys are: a plugin's page's, clicked (the shell says so), or the board's. Told by postPane, which knows
 *  whether it is on show. */
function xPageKeys(key) {
  if (xp.keys === key) return;
  xp.keys = key;
  repostPane();
}

/** A program's picture says in its box that it has the keys. */
function xKeysMark(focus) {
  for (const [each, page] of xPages) if (page.surface) page.box.toggleAttribute('data-keys', each === focus);
}

/** The page on show over a tab's box, its key, or null. */
const xPageOver = tab =>
  (tab && [...xPages].find(([, page]) => xPageTab(page) === tab && page.box.getBoundingClientRect().width > 0)?.[0]) ||
  null;

/** The keys to the page over that tab's box, one that is there: false when there is none. */
function xTabKeys(tab) {
  const key = xPageOver(tab);

  if (!key) return false;
  if (xp.keys === key) xPageKeys(null); // said anew: the board took them for the press that came here
  xPageKeys(key);
  return true;
}

/** Whether a page over the tab in front, in the half the keys are in, has them. */
const xTabHeld = session => !!xp.keys && xPageTab(xPages.get(xp.keys))?.dataset.tab === tabOf(session);

document.addEventListener('pointerdown', () => xp.keys && xPageKeys(null), true); // a click on the board is the board's

/** How many pages a plugin's place holds. */
const xPlacePages = name =>
  [...xPages.values()].filter(page => page.name === name && !page.surface && !xPageTab(page)).length;

/** handle.pageIn: no await before the window a browser opens, as openPage's. */
function extPageIn(name, box, url, opts = {}) {
  let parsed;
  let cookies;

  try {
    if (!(box instanceof HTMLElement)) throw new Error('openPage: a box of its place, or of its tab');
    parsed = extPageUrl(url);
    cookies = extCookies(opts?.cookies, parsed.protocol === 'https:');

    if (!box.closest('.xtab, .fview') && xPlacePages(name) >= XPAGES_MAX) {
      throw new Error(`openPage: ${XPAGES_MAX} pages at once: close one`);
    }
  } catch (error) {
    return Promise.reject(new Error(error.message.replace(/^openPage/, 'pageIn')));
  }

  if (!inApp) {
    window.open(parsed.href, '_blank', 'noopener');

    return Promise.resolve(
      Object.freeze({
        ...{ shown: 'window', looks: false, url: () => parsed.href, put() {}, nav() {}, go() {}, close() {} },
        picture: () => Promise.reject(new Error('picture: a browser shows the page in a window of its own')),
        give: () => Promise.reject(new Error('give: a browser shows the page in a window of its own')),
        point: () => Promise.reject(new Error('point: a browser shows the page in a window of its own')),
        share: () => Promise.reject(new Error('share: a browser shows the page in a window of its own')),
        shared: () => '',
      }),
    );
  }

  const key = `ghk${++xPageSeq}:${parsed.href}`;
  const tab = box.closest('.xtab, .fview');
  const looks = opts?.looks === 'yours' ? 'yours' : opts?.looks === true;

  return shellSetsCookies(key, parsed.href, cookies, { shut: opts?.shut === true, looks: !!looks }).then(
    () => {
      if (tab && !tab.isConnected) throw new Error('pageIn: its tab closed meanwhile');
      const page = { name, box, looks, onUrl: typeof opts?.onUrl === 'function' ? opts.onUrl : null };

      const end = () => {
        if (!xPages.delete(key)) return;
        xPageSight?.unobserve(page.box);
        paneUrls.delete(key);
        if (xp.keys === key) xp.keys = null;
        repostPane();
        post({ type: 'nav', what: 'end', key }); // its view and its login: nobody can come back to it
      };

      const close = tab ? extKeep(box, end) : end; // a place's stays loaded while the place is shut

      xPages.set(key, page);
      xPageFollow(box);
      repostPane();

      return Object.freeze({
        shown: tab ? 'tab' : 'place',
        url: () => paneUrl(key),
        put: next => {
          if (!xPages.has(key) || !(next instanceof HTMLElement)) return;
          if (next !== page.box) xPageSight?.unobserve(page.box);
          page.box = next;
          xPageFollow(next);
          repostPane();
        },
        nav: what => {
          if (xPages.has(key) && ['back', 'forward', 'reload', 'external'].includes(what)) {
            post({ type: 'nav', what, key });
          }
        },
        go: next => {
          const to = extPageUrl(next);

          if (to.host !== parsed.host) throw new Error('pageIn: go is for its own site — another is a page of its own');
          if (xPages.has(key)) post({ type: 'nav', what: 'go', key, url: to.href });
        },
        // for a chat's Claude (chat/page-give.js), of a page opened with `looks`
        looks: !!pageLooks(key),
        picture: () =>
          lookAtPage(key).then(
            ({ picture }) => ({ ...picture }),
            error => {
              throw new Error(`picture: ${error.message}`, { cause: error });
            },
          ),
        give: (chat, given = {}) =>
          givePage(key, { chat: String(chat), title: String(given?.title ?? '') }).catch(error => {
            throw new Error(`give: ${error.message}`, { cause: error });
          }),
        point: (chat, { title = '', onPoint = null } = {}) =>
          pointPage(key, {
            ...{ chat: String(chat), title: String(title) },
            draw: () => typeof onPoint === 'function' && onPoint(pointsIn(key)),
          }).catch(error => {
            throw new Error(`point: ${error.message}`, { cause: error });
          }),
        share: (chat, { title = '', onShare = null } = {}) =>
          sharePage(key, {
            ...{ chat: String(chat), title: String(title) },
            draw: () => typeof onShare === 'function' && onShare(shareState(key)),
          }).catch(error => {
            throw new Error(`share: ${error.message}`, { cause: error });
          }),
        shared: () => shareState(key),
        close,
      });
    },
    error => {
      throw new Error(error.message.replace(/^openPage/, 'pageIn'));
    },
  );
}

/** handle.openTab (API 4): a kind of its own, or of another plugin on the board (2026-12-20) — a plugin of simulators
 *  opening its screen beside another's environments. */
function extOpenTab(name, id, kind, arg) {
  const session = state.sessions.get(id);
  const parts = String(kind).split(':');
  const [owner, own] = parts.length === 2 ? parts : [name, parts[0]];

  if (!session) return Promise.reject(new Error(`openTab: no chat ${id}`));
  if (parts.length > 2 || !EXT_KIND.test(own)) return Promise.reject(new Error(`openTab: "${kind}" is not a tab kind`));
  if (!exts.has(owner)) return Promise.reject(new Error(`openTab: the ${owner} plugin is not on the board`));

  if (!exts.get(owner).kinds.has(own)) {
    return Promise.reject(new Error(`openTab: the ${owner} plugin has no tab ${own}`));
  }

  const waits = offerWaits(name, id);

  if (waits) return waits.then(() => extOpenTab(name, id, kind, arg));
  const key = xKey(owner, own, arg);

  openXTab(session, key);
  return Promise.resolve(key);
}

// WebKit opens six connections to one server, and the board's stream keeps one: five slow plugin answers out held every
// other, and a chat pressed said "Reading this chat…" till one came (2026-12-26). So so many of the plugins' requests are
// out at once, the page over, and fewer of them reads: what you press for finds a place, or is the next to have one.
const EXT_OUT = 3;
const EXT_READS = 2;
const extOut = { all: 0, reads: 0 };
const extWaits = { presses: [], reads: [] }; // those not sent yet, each kind in its order

/** The next of those waiting sent, while there is a place: a press before any read. */
function extSend() {
  while (extOut.all < EXT_OUT) {
    const go = extWaits.presses.shift() || (extOut.reads < EXT_READS && extWaits.reads.shift());

    if (!go) return;
    go();
  }
}

/** handle.api: a request to its server part, sent in its turn. */
const extApi =
  name =>
  async (method, sub = '/', body) => {
    const read = /^get$/i.test(method);

    await /** @type {Promise<void>} */ (
      new Promise(resolve => {
        extWaits[read ? 'reads' : 'presses'].push(() => {
          extOut.all++;
          extOut.reads += Number(read);
          resolve();
        });

        extSend();
      })
    );

    try {
      return await api(method, `/api/x/${name}${String(sub).startsWith('/') ? sub : `/${sub}`}`, body);
    } finally {
      extOut.all--;
      extOut.reads -= Number(read);
      extSend();
    }
  };

/** Register a plugin's page: its hooks in, its handle back. */
function extRegister(name, hooks = {}) {
  if (!EXT_NAME.test(String(name))) throw new Error(`peix.ext.register: "${name}" is not a plugin's name`);

  const links = (Array.isArray(hooks.links) ? hooks.links : [])
    .filter(link => link?.re instanceof RegExp && typeof link.href === 'function')
    .map(link => ({
      ...link,
      re: link.re.flags.includes('g') ? link.re : new RegExp(link.re.source, `${link.re.flags}g`),
    }));

  const ext = { hooks, links, on: new Map(), handle: null, kinds: extKinds(hooks) };

  exts.set(name, ext);
  extSchemes(name, hooks);
  if (hooks.blocks) offersAnew();

  ext.handle = Object.freeze({
    name,
    api: extApi(name),
    on: (event, fn) => {
      if (typeof fn !== 'function') return;
      ext.on.set(String(event), [...(ext.on.get(String(event)) || []), fn]);
    },
    menu: (rows, at) => {
      const [left, top, above = false] = Array.isArray(at) && at.length >= 2 ? at : extHeadAt();

      ctxShow(
        extRowsOf(name, rows, () => [left, top]),
        left,
        top,
        null,
        above === true,
      );
    },
    note: (text, bad = false) => note(extUnder(), String(text), bad),
    store: extStore(name),
    startChat: options => extStartChat(name, options),
    open: id => openSession(id),
    chat: id => state.sessions.get(id) || null,
    chats: () => [...state.sessions.values()],
    current: () => state.current,
    relink: () => {
      if (!state.sessions.has(state.current)) return;
      logView.arr = null;
      renderLog();
    },
    config: () => ({ roots: (state.config.roots || []).map(root => ({ ...root })) }),
    esc,
    /** What it draws on the board — its places' counts, a card's line, its rows, its tabs' names — changed: the board
     *  drawn again. */
    redraw: () => {
      renderBoardSoon();
      xNamesSoon();
    },
    /** One of its places opened — its `id`, or another plugin's as `<plugin>:<id>` (API 5), the open place shut as any
     *  opening shuts it — with something in hand (`arg`, plain JSON, API 9), told to the one already open by its `again`;
     *  or the open one shut: whether there was such a place. */
    openPlace: (id, arg) => {
      const [owner, own] = String(id).includes(':') ? String(id).split(':', 2) : [name, String(id)];
      const spec = PLACES.find(place => place.id === `x:${owner}:${own}`);

      const given = extPlain('openPlace', arg);

      usedPlace(spec, 'plugin');
      spec?.open(given);
      return !!spec;
    },
    closePlace: () => xp.on?.startsWith(`x:${name}:`) && placeShut(),
    /** A command typed into a chat's zsh — its tab opened or shown, a fresh one when that one's line is not free —,
     *  never run: ⏎ is yours. A rejection when nothing took it. */
    typeInShell: async (id, cmd) => {
      const session = state.sessions.get(id);

      if (!session?.cwd) return note($('#shead'), `${name}: no chat with a folder to type into`, true);
      if (state.current !== id) await openSession(id);
      const why = await typeInShell(state.sessions.get(id) || session, String(cmd), $('#shead'));

      if (why) throw new Error(`typeInShell: ${why}`);
    },
    /** Words typed into a chat's claude in its drawer here, unsent (API 5): the board's own typing (drawerType) — text,
     *  never keys (forClaude); never while the registry says it waits on you, so never into a dialog. The chat is not
     *  opened. A rejection when nothing took them. */
    typeInChat: async (id, text) => {
      const session = state.sessions.get(id);
      const why = session ? await drawerType(session, String(text ?? ''), false) : 'it is not on the board';

      if (why) throw new Error(`typeInChat: ${why}`);
    },
    /** A text of its own for a chat's claude, shown whole and yours to change, typed unsent at your press (API 12,
     *  chat/give.js): true once typed, false when dropped, a rejection in words where it could not be. `seen`: the values
     *  it gives, each with the element that shows it; all whole on screen, there is no sheet (API 13). */
    giveToChat: (id, given) =>
      giveToChat(String(id), {
        title: String(given?.title ?? ''),
        text: String(given?.text ?? ''),
        seen: Array.isArray(given?.seen) ? given.seen : null,
      }).catch(error => {
        throw new Error(`giveToChat: ${error.message}`, { cause: error });
      }),
    /** A chat that runs nowhere resumed in a drawer here, as the board's Resume does it (API 6) — never sent, not
     *  opened —: `{terminal, resumed}` once its claude is up and waits on nothing (`resumed` false for one already
     *  here), so typeInChat can type into it; a rejection saying why (it asks you, runs elsewhere, has nothing to
     *  resume). */
    resumeChat: id => extResumeChat(String(id)),
    /** A command run in a tab of its own on the chat, in front, titled (API 7): `{code}` once it ends (extRunInTab). */
    runInTab: (id, cmd, options) => extRunInTab(String(id), cmd, options),
    /** A web page on a tab of the chat's, logged in by the cookies given (in a browser, a window without them). */
    openPage: (id, url, opts) => extOpenPage(id, url, opts),
    /** A web page in its open place or a tab of its (API 12), over a box of it, logged in by the cookies given (API 8):
     *  `{shown, url, put, nav, close}`, `shown` `window` in a browser, which opens one without them. */
    pageIn: (box, url, opts) => extPageIn(name, box, url, opts),
    /** What a program of its own draws, in its open place or a tab of its, over a box of it, in the app alone (API 11,
     *  plugin/surface.js): `{name, word, put, close}`, the first two for that program. */
    surfaceIn: (box, opts) => extSurfaceIn(name, box, opts),
    /** One of another plugin's `offers`, asked for (API 9): its answer, or a rejection in words. */
    ask: (what, args) => extAsk(name, what, args),
    /** The row a tab has under the strip, in a box of its tab or its place, as the board's own have it (API 12,
     *  plugin/bar.js): `{set(spec), close()}`. */
    bar: (box, spec) => extBar(name, box, spec),
    /** A row of choices in a box of its place or its tab, shared by its id across plugins (API 9, plugin/choices.js). */
    choices: (box, options) => extChoices(name, box, options),
    /** An editor in a box, fetched the first time (API 9, plugin/editor.js). */
    editor: (box, options) => extEditor(name, box, options),
    /** A value as a tree in a box, to read, search and copy from (API 9, plugin/json.js). */
    json: (box, value, options) => extJson(name, box, value, options),
    /** Text as escaped, coloured markup, for a `pre` (API 9). */
    highlight: (text, lang) => extHighlight(text, lang),
    /** A tab kind opened on a chat — its own `kind`, or `<plugin>:<kind>` of another plugin's (its argument, when the
     *  kind takes one) —, or put on show: its key, or a rejection saying why not. */
    openTab: (id, kind, arg = null) => extOpenTab(name, id, kind, arg),
    /** An address of its own server's, under /x/<name>/, with the board's key: for a picture, a stream, a fetch. */
    url: (sub = '/') => keyed(`/x/${name}${String(sub).startsWith('/') ? sub : `/${sub}`}`),
    /** …the same for a WebSocket. */
    wsUrl: (sub = '/') =>
      keyed(`${location.origin.replace(/^http/, 'ws')}/x/${name}${String(sub).startsWith('/') ? sub : `/${sub}`}`),
  });

  extPlaces(name, ext);
  plugDraw();
  return ext.handle;
}

window.peix.ext = Object.freeze({ register: extRegister, api: EXT_API });

// ---- a plugin's places (2026-12-19): a button on the rail, the list's column or both --------------------------------
// `places: [{id, title, icon, area, open(box, handle), close?(), back?(), count?(), asks?(), shown?()}]`: each joins the board's
// places (core.js' PLACES) as `x:<plugin>:<id>`, on the rail in the plugins' group (rail.js), and in the launcher.
// `area` is `list` — the list's column, as PRs, the list's bar naming it and its count, the open chat beside it — or
// `main`, both columns, as Skills, a sheet. Its box (#xlist, #xmain) is the plugin's to draw while it is open; it is emptied when it
// shuts. `icon` is a 16 px stroke drawing as the rail's own, SVG shapes alone. Its count is on its button; red only
// when `asks` says it asks you, the board's rule for red. Esc in a `main` one gives the keys back from a page of its own
// (pageIn), then is its `back`'s to step back within it (true when it did, API 8), then shuts it.
const xp = { on: null, keys: null }; // the plugin's place open, its id; the page of its own with the keys
const EXT_PLACE = /^[a-z][a-z0-9-]{0,31}$/;
const EXT_UNDER = /^[a-z][a-z0-9-]{0,31}:[a-z][a-z0-9-]{0,31}$/; // a place's `under`
const EXT_SHAPES = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'g']);

const EXT_SHAPE_ATTRS = new Set([
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'width',
  'height',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'transform',
  'fill',
  'stroke',
  'stroke-width',
  'opacity',
]);

/** A plugin's glyph: its SVG shapes and their geometry, nothing else; a square when none is left. Read as plain XML,
 *  in no namespace: an SVG element parsed with an `onclick` is held against the page's policy as it is made — refused,
 *  and reported as a violation — where one in no namespace has no handlers to refuse. */
function extIcon(markup) {
  const doc = new DOMParser().parseFromString(`<svg>${String(markup || '')}</svg>`, 'application/xml');

  const walk = node =>
    [...node.children]
      .filter(el => EXT_SHAPES.has(el.localName))
      .map(
        el =>
          `<${el.localName}${[...el.attributes]
            .filter(attr => EXT_SHAPE_ATTRS.has(attr.name) && !/[<>"&]/.test(attr.value))
            .map(attr => ` ${attr.name}="${attr.value}"`)
            .join('')}>${walk(el)}</${el.localName}>`,
      )
      .join('');

  return (
    (doc.querySelector('parsererror') ? '' : walk(doc.documentElement)) ||
    '<rect x="3" y="3" width="10" height="10" rx="2"/>'
  );
}

/** A plugin place's own call: its throw said, the board going on. */
function extCall(name, what, fn, fallback = null) {
  try {
    return fn();
  } catch (error) {
    extSlip(name, what, error);
    return fallback;
  }
}

/** A box a plugin draws, its place's or its tab's: one it fails to, at once or later, says so where it
 *  would be blank, over what it drew before. `still`: the box is still this one's. */
function extDraws(name, what, box, fn, still = () => true) {
  const failed = error => {
    extSlip(name, what, error);
    if (!still()) return;
    const line = Object.assign(document.createElement('p'), { className: 'xnone' });

    line.textContent = `The ${name} plugin could not open this: ${error?.message || error}`;
    box.prepend(line);
  };

  try {
    const drawn = fn();

    if (typeof drawn?.then === 'function') drawn.then(undefined, failed);
    return drawn ?? null;
  } catch (error) {
    failed(error);
    return null;
  }
}

/** The end of what a plugin drew: `close` of what it gave, at once, or as soon as it answers when it was shut before. */
async function extEnds(name, what, drawn) {
  const isLate = typeof drawn?.then === 'function';
  const life = isLate ? await drawn.then(undefined, () => null) : drawn; // it failed: extDraws has said so

  try {
    if (typeof life?.close === 'function') await life.close();
  } catch (error) {
    extSlip(name, what, error);
  }
}

let extRailDue = false;

/** The rail with the places of those that just registered, once each has the handle `register` gives back: its count and
 *  its `asks`, asked for here, may name it (2026-12-31). */
function extRailSoon() {
  if (extRailDue) return;
  extRailDue = true;

  queueMicrotask(() => {
    extRailDue = false;
    railBuild();
    drawSides();
  });
}

function extPlaces(name, ext) {
  for (const given of Array.isArray(ext.hooks.places) ? ext.hooks.places : []) {
    if (!EXT_PLACE.test(String(given?.id)) || typeof given.open !== 'function') continue;
    const id = `x:${name}:${given.id}`;
    const area = given.area === 'main' ? 'main' : 'list';
    const title = String(given.title || given.id);
    const box = () => /** @type {HTMLElement} */ ($(area === 'main' ? '#xmain' : '#xlist'));
    let visit = 0;

    /** its count: a positive whole number, or none — 0, a fraction, a negative or not a number draws no figure */
    const extCount = () => {
      const said =
        typeof given.count === 'function' ? extCall(name, `${given.id}: count`, () => given.count(), null) : null;

      return Number.isInteger(said) && said > 0 ? said : null;
    };

    const spec = {
      id,
      area,
      title,
      launcher: true,
      on: () => xp.on === id,
      /** Opened with something in hand (API 9), or without; open already, it is told by its `again`, one that has none
       *  being opened anew. */
      open: (arg = undefined) => {
        if (xp.on === id) {
          if (arg === undefined) return;
          if (typeof given.again === 'function') return extCall(name, `${given.id}: again`, () => given.again(arg));
          spec.shut();
        }

        placeShut(id); // one place at a time
        if (area === 'list') showList(true); // the list's column in sight
        xp.on = id;
        $(area === 'main' ? '#main' : '#sessions').classList.add(area === 'main' ? 'xmain' : 'xlist');
        box().hidden = false;
        box().dataset.place = id;
        box().setAttribute('aria-label', title);
        emit('place:changed');
        const here = ++visit;

        extDraws(
          name,
          `${given.id}: open`,
          box(),
          () => given.open(box(), ext.handle, arg),
          () => xp.on === id && visit === here,
        );

        if (area === 'main') repostPane(); // the chat's pages go: its column is the place's now
        drawSides();
      },
      shut: () => {
        if (xp.on !== id) return;
        if (typeof given.close === 'function') extCall(name, `${given.id}: close`, () => given.close());
        extLetGo(box());
        choiceStood.clear(); // a visit ends here
        xp.on = xp.keys = null;
        $(area === 'main' ? '#main' : '#sessions').classList.remove(area === 'main' ? 'xmain' : 'xlist');
        box().hidden = true;
        box().replaceChildren();
        delete box().dataset.place;
        emit('place:changed');
        const session = state.sessions.get(state.current);

        if (area === 'main' && session) {
          drawn.head = null;
          renderHead(session);
          syncTerm(session);
        } else if (area === 'main') repostPane();
      },
      back: () => {
        if (xp.keys) {
          xPageKeys(null);
          return true;
        }

        return typeof given.back === 'function' && !!extCall(name, `${given.id}: back`, () => given.back());
      },
      shown:
        typeof given.shown === 'function' ? () => !!extCall(name, `${given.id}: shown`, () => given.shown()) : null,
      mark: () => {
        const count = extCount();
        const asks = typeof given.asks === 'function' && !!extCall(name, `${given.id}: asks`, () => given.asks());

        if (!count && !asks) return null;
        return {
          n: count || null,
          asks,
          tip: `${title} — ${[count && `${count}`, asks && 'asks you'].filter(Boolean).join(', ')}`,
        };
      },
      bar: area === 'list' ? () => ({ title, count: extCount() }) : null,
      rail: { tip: `${title} — the ${name} plugin’s`, icon: extIcon(given.icon) },
    };

    // under another's button (API 13, rail-menu.js), and what it says there
    if (EXT_UNDER.test(String(given.under))) {
      spec.under = `x:${given.under}`;
      spec.order = Number.isFinite(given.order) ? given.order : Number.MAX_SAFE_INTEGER;
    }

    if (typeof given.says === 'function') {
      spec.says = () =>
        String(extCall(name, `${given.id}: says`, () => given.says()) ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 40)
          .trimEnd();
    }

    if (!spec.shown) delete spec.shown;
    if (!spec.bar) delete spec.bar;
    place(spec);
  }

  extRailSoon();
}

// ---- a plugin's tabs in a chat (2026-12-19) -------------------------------------------------------------------------
// `tabs: [{kind, title, icon, label?(chat, arg), plus?(chat), mount(box, tab) → {show?, hide?, resize?, close?}}]`: a
// tab of the chat's as its zsh tabs are — its key `x:<plugin>:<kind>[:<arg>]`, kept over a reload, moved between panes,
// closed by its × —, listed in ＋ (unless `plus` says not for that chat; words of its are the row's) and opened by the
// handle's openTab. Its box is the plugin's to draw: mounted once, the first time it shows, with `tab` = {key, arg, chat:
// {id, cwd, branch, title}, handle, asked} — `asked`: opened by a press, not brought back by a reload —; told when it
// shows, hides, changes size ({width, height}) and closes. Each chat's tab its own box.
const EXT_KIND = /^[a-z][a-z0-9-]{0,31}$/;
const xKey = (name, kind, arg) => `x:${name}:${kind}${arg == null || arg === '' ? '' : `:${arg}`}`;

/** A key's parts: its plugin, its kind and its argument. */
function xParts(key) {
  const [, name, kind, ...rest] = String(key).split(':');

  return { name, kind, arg: rest.length ? rest.join(':') : null };
}

function extKinds(hooks) {
  const kinds = new Map();

  for (const given of Array.isArray(hooks.tabs) ? hooks.tabs : []) {
    if (EXT_KIND.test(String(given?.kind)) && typeof given.mount === 'function') kinds.set(given.kind, given);
  }

  return kinds;
}

const xBoxes = new Map(); // `<chat id> <key>` → {box, life, shown, size, ro}
const xAsked = new Set(); // …of one a press opens now (openXTab), till it is mounted: `tab.asked`

const xChatOf = session => ({
  id: session.id,
  cwd: session.cwd || null,
  branch: session.gitBranch || null,
  title: session.title || '',
});

/** A box's own call into its plugin's lifecycle: its throw said, the tab going on. */
function xLife(name, entry, what, ...args) {
  if (typeof entry.life?.[what] === 'function') extCall(name, `tab ${what}`, () => entry.life[what](...args));
}

/** The tab's box, mounted the first time it is wanted. */
function xBox(session, key) {
  const id = `${session.id} ${key}`;

  if (xBoxes.has(id)) return xBoxes.get(id);
  const { name, kind, arg } = xParts(key);
  const ext = exts.get(name);
  const given = ext?.kinds.get(kind);
  const box = Object.assign(document.createElement('div'), { className: 'xtab', hidden: true });

  box.dataset.tab = key;
  box.dataset.chat = session.id;
  const entry = { box, life: null, shown: false, size: '', ro: null };

  xBoxes.set(id, entry);

  if (!given) {
    box.innerHTML = `<p class="xnone">${esc(`The ${name} plugin is not on the board — Settings › Plugins`)}</p>`;
    return entry;
  }

  entry.life = extDraws(name, `${kind}: mount`, box, () =>
    given.mount(box, Object.freeze({ key, arg, chat: xChatOf(session), handle: ext.handle, asked: xAsked.delete(id) })),
  );

  entry.ro = new ResizeObserver(() => {
    if (!entry.shown) return;
    const size = { width: box.clientWidth, height: box.clientHeight };

    if (`${size.width}x${size.height}` === entry.size) return;
    entry.size = `${size.width}x${size.height}`;
    xLife(name, entry, 'resize', size);
  });

  entry.ro.observe(box);
  return entry;
}

function xDrop(id) {
  const entry = xBoxes.get(id);

  if (!entry) return;
  xBoxes.delete(id);
  entry.ro?.disconnect();
  xLife(xParts(id.slice(id.indexOf(' ') + 1)).name, entry, 'close');
  extLetGo(entry.box);
  entry.box.remove();
}

let xNamesDue = 0;

/** The strips drawn again on the next frame when the open chat has a plugin's tab: its name is the plugin's to change. */
function xNamesSoon() {
  xNamesDue ||= requestAnimationFrame(() => {
    const session = state.sessions.get(state.current);

    xNamesDue = 0;
    if (session && tabKeys(session).some(key => key.startsWith('x:'))) renderTabs(session);
  });
}

tabKind({
  prefix: 'x:',
  label: (session, key) => {
    const { name, kind, arg } = xParts(key);
    const given = exts.get(name)?.kinds.get(kind);
    const title = given ? String(given.title || kind) : kind;

    const said =
      given && typeof given.label === 'function'
        ? extCall(name, `${kind}: label`, () => given.label(xChatOf(session), arg))
        : null;

    return {
      t: String(said || title),
      tip: given
        ? `${title}${arg ? ` · ${arg}` : ''} — the ${name} plugin’s`
        : `The ${name} plugin is not on the board`,
      close: 'Close this tab',
      icon: `<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true">${extIcon(given?.icon)}</svg>`,
    };
  },
  // each half showing one of them gets its box, moved there; the rest hide — those of no chat's tabs now are let go
  place: (session, place) => {
    const want = new Set([...xTabs].flatMap(([id, keys]) => keys.map(key => `${id} ${key}`))); // another part's keys have no box here

    for (const id of [...xBoxes.keys()]) if (!want.has(id)) xDrop(id);
    const showing = new Map();

    place.forEach((key, half) => {
      if (session && key?.startsWith('x:') && GEL[half]) showing.set(`${session.id} ${key}`, half);
    });

    for (const [id, half] of showing) {
      const entry = xBox(session, id.slice(id.indexOf(' ') + 1));
      const host = $(GEL[half].body);

      if (entry.box.parentElement !== host) host.insertBefore(entry.box, host.firstChild);
      entry.box.hidden = false;

      if (!entry.shown) {
        entry.shown = true;
        entry.size = '';
        xLife(xParts(id.slice(id.indexOf(' ') + 1)).name, entry, 'show');
      }
    }

    for (const [id, entry] of xBoxes) {
      if (showing.has(id) || !entry.shown) continue;
      entry.shown = false;
      entry.box.hidden = true;
      xLife(xParts(id.slice(id.indexOf(' ') + 1)).name, entry, 'hide');
    }
  },
  close: (session, key) => xDrop(`${session.id} ${key}`),
  plus: session =>
    [...exts].flatMap(([name, ext]) =>
      [...ext.kinds.values()]
        .map(given => ({
          given,
          said:
            typeof given.plus !== 'function' ||
            extCall(name, `${given.kind}: plus`, () => given.plus(xChatOf(session)), false),
        }))
        .filter(({ said }) => said)
        .map(({ given, said }) => ({
          t: typeof said === 'string' ? extText(said, 100) : String(given.title || given.kind),
          ic: `<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true">${extIcon(given.icon)}</svg>`,
          fn: () => openXTab(session, xKey(name, given.kind, null)),
        })),
    ),
});

// ---- a plugin's notifications (2026-12-19) --------------------------------------------------------------------------
// Its server part's `ctx.alert`, as the board's own alerts come: its chat counted, heard in front, a banner behind —
// the app's with its buttons (a category made of them, Notifications.swift), a browser's without. A press goes back to
// the plugin (`ctx.onAlert`), the Mac unlocked first; a click opens its chat — or, the alert saying so (API 4, `open`),
// one of the plugin's places, or a tab of its chat's (peixPluginOpen, kept by the banner's `hash` for a while).
const alertOpens = new Map(); // `<plugin>:<id>` → {place} | {tab, arg}, the last ALERT_OPENS
const ALERT_OPENS = 50;

/** A click on a plugin's banner: what its alert said to open, opened, the chat it is on first; false for nothing. */
function alertOpened(hash, chat) {
  const open = alertOpens.get(hash);
  const name = String(hash).slice(0, String(hash).indexOf(':'));

  if (!open || !exts.has(name)) return false;

  if (open.place) {
    const spec = PLACES.find(candidate => candidate.id === `x:${name}:${open.place}`);

    if (!spec) return false;
    usedPlace(spec, 'banner');
    spec.open(open.arg ?? undefined);
    return true;
  }

  extOpenTab(name, chat, open.tab, open.arg).catch(error => extSlip(name, 'its banner', error));
  return true;
}

window.peixPluginOpen = (hash, chat = '') => alertOpened(String(hash), String(chat));

const alertViewed = alert =>
  alert.sessionId === state.current && document.visibilityState === 'visible' && document.hasFocus();

function pluginAlert(alert) {
  const session = state.sessions.get(alert.sessionId);

  if (fishing.until && !alert.quiet) {
    fishingHolds(alert);
    alert = { ...alert, quiet: true };
  } // gone fishing: it counts, and is said when you are back

  if (!inApp && !alert.quiet && document.visibilityState === 'visible' && document.hasFocus()) chime('reply'); // the app's banner has a sound

  if (alert.sessionId && !alertViewed(alert) && !(session && asleep(session))) {
    state.unread.set(alert.sessionId, (state.unread.get(alert.sessionId) || 0) + 1);
  } // a snoozed chat counted nowhere

  renderBoard();

  alertOpens.delete(`${alert.plugin}:${alert.id}`); // an earlier one of its id's is not this one's to open

  if (alert.open) {
    alertOpens.set(`${alert.plugin}:${alert.id}`, alert.open);
    if (alertOpens.size > ALERT_OPENS) alertOpens.delete(alertOpens.keys().next().value);
  }

  pluginBanner(alert);
}

/** Its banner: the app's, else a browser's; none for a quiet one. With the board in front too (`front`, 2026-12-27): what
 *  it says is nowhere on the board, but for a catch's, which its line says. */
function pluginBanner(alert, front = true) {
  if (inApp) {
    post({
      type: 'alert',
      kind: 'plugin',
      heading: alert.heading || '',
      project: '',
      title: alert.title || '',
      snippet: alert.snippet || '',
      sessionId: alert.sessionId || '',
      hash: `${alert.plugin}:${alert.id}`,
      actions: alert.actions || [],
      serverNotify: !!state.serverNotify,
      quiet: !!alert.quiet,
      drawer: false,
      front,
    });
  }

  if (alert.quiet || (!front && alertViewed(alert)) || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const notification = new Notification(alert.heading, {
    body: [alert.title, alert.snippet].filter(Boolean).join('\n'),
    tag: `${alert.plugin}:${alert.id}`,
  });

  notification.onclick = () => {
    window.focus();

    if (!alertOpened(`${alert.plugin}:${alert.id}`, alert.sessionId) && alert.sessionId) {
      openSession(alert.sessionId, { locate: true });
    }

    notification.close();
  };
}

/** A button of a plugin's banner, pressed (the app's peixPluginAct): told to the plugin. */
window.peixPluginAct = (hash, action, chat = '') => {
  const at = String(hash).indexOf(':');

  api('POST', '/api/plugins/pressed', {
    plugin: String(hash).slice(0, at),
    id: String(hash).slice(at + 1),
    action: String(action),
    chat,
  }).catch(error => console.error('[peixairada] a plugin’s button:', error));
};

// the open chat changed (API 5): each plugin's `current(chat, handle)`, the chat as the page has it or null, so a bar
// segment or a place need not look on every draw; it draws by its handle's redraw
hear('chat:current', id => {
  const chat = (id && state.sessions.get(id)) || null;

  for (const [name, ext] of exts) {
    if (typeof ext.hooks.current !== 'function') continue;

    try {
      ext.hooks.current(chat, ext.handle);
    } catch (error) {
      extSlip(name, 'current', error);
    }
  }
});

// a main place gives the chat's column back when a chat opens, as Skills does
hear('chat:opened', () => {
  if (xp.on && placeOpen('main')?.id === xp.on) placeShut();
});

// ---- Settings › Plugins (2026-11-27; installed from here since 2026-12-19) ------------------------------------------
// What wants you first, then a line each (2026-12-21; every plugin's words, folder and settings one after another before,
// Remove below them all): what is not running and why (#plugBad); what the ones from GitHub have new, a plugin at a time,
// with one button, Look or Update (plugUpdHtml, in Updates & access too); each source, Back…, Remove and its switch on
// its first row, its plugins under it, a line and a switch each; and a source typed and looked at (nothing loaded),
// installed once the Mac's own dialog says yes (server/plugin-sources.mjs). A click on a plugin's line unfolds the rest:
// its words and folder, its places' switches for the rail, its own settings — drawn once, when the page loads, so that
// the settings' search finds them folded too (settingsFind, `.sfold`), and the row's node kept, wherever it stands.
// A plugin whose page part is not the one this page was served with (`peix-plugins`) wants a reload: the page takes it by
// itself, as it does the board's own (plugReload).
const plug = {
  api: EXT_API,
  asking: null,
  auto: false,
  entries: [],
  look: null,
  looking: false,
  checking: false,
  moving: null,
}; // the server's (pluginState), and this pane's

/** The page parts this page was served with: a plugin's name → their stamp. */
const PLUG_SERVED = (() => {
  try {
    return JSON.parse(document.querySelector('meta[name="peix-plugins"]')?.getAttribute('content') || '{}');
  } catch {
    return {}; // none put in
  }
})();

/** The server's word on the plugins: the snapshot's, and each change. */
function pluginsNews(data) {
  Object.assign(plug, data);
  plugDraw();
  renderBar();
  plugReload();
}

/** The plugins whose page parts this page does not have as they are now: new, changed, or turned off or gone and still
 *  here. One that failed is none of them: its part is what is on disk, and what it wants is a start. */
function plugStale() {
  const listed = plug.entries.flatMap(entry => entry.plugins);
  const now = new Map(listed.filter(plugin => plugin.ok && plugin.stamp).map(plugin => [plugin.name, plugin.stamp]));
  const failed = new Set(listed.filter(plugDown).map(plugin => plugin.name));

  return [...new Set([...now.keys(), ...Object.keys(PLUG_SERVED)])]
    .filter(name => now.get(name) !== PLUG_SERVED[name] && !failed.has(name))
    .map(name => ({ name, stamp: now.get(name) || null }));
}

// The page loaded again for its plugins' parts (2026-12-21), by the board's own way (reloadSoon): at once when the update
// was asked for here, else once the page is left be. It was a button — and until it was pressed the page went on with the
// old part, talking to the new server's. Once for each change: a page still without it after that says so and stays.
const PLUG_RELOADED = 'peix-plug-reloaded';

function plugReload() {
  if (plug.moving) return; // the answer is on its way, and the sync's end told before it
  const stale = plugStale();
  const kept = reload.want === 'plugins';

  if (!stale.length) {
    sessionStorage.removeItem(PLUG_RELOADED);
    if (!kept) return;
    clearTimeout(reload.t);
    Object.assign(reload, { want: null, why: null });
    return renderBar();
  }

  const change = JSON.stringify(stale);

  if ((reload.want && !kept) || sessionStorage.getItem(PLUG_RELOADED) === change) return;
  if (!kept) reload.since = Date.now();
  reload.want = 'plugins';
  reloadSoon(() => sessionStorage.setItem(PLUG_RELOADED, change));
}

/** What an entry's news brings, a plugin at a time: `login 0.3.0 → 0.4.0`, one whose version stands said as changed. */
const plugMoves = news =>
  (news?.plugins || []).map(({ name, from, to, how }) =>
    how === 'new'
      ? `${name}${to ? ` ${to}` : ''}, new`
      : how === 'gone'
        ? `${name}, taken out`
        : from !== to && to
          ? `${name} ${from ? `${from} → ` : ''}${to}`
          : `${name}${to ? ` ${to}` : ''}, changed`,
  );

/** Whether an entry's news is one the switch takes by itself (server/plugin-auto.mjs, `takes`). */
const plugTakesItself = news => plug.auto && !news.asks && !!news.signed?.ok && !news.failed;

/** The plugins that should run and do not, no start of theirs due (2026-12-31): their buttons and their alerts are gone,
 *  and Settings alone said so. A click opens them. */
function plugOffSeg() {
  const down = plug.entries
    .filter(entry => !entry.off)
    .flatMap(entry => entry.plugins.map(plugin => ({ ...plugin, name: plugin.name || entry.source })))
    .filter(plugin => plugDown(plugin) && plugin.error && !plugin.retryAt);

  if (!down.length) return '';
  const word = down.length === 1 ? `${down[0].name} is not running` : `${down.length} plugins not running`;

  return `<button class="seg xoff" title="${esc(`${down.map(plugin => `${plugin.name}: ${plugin.error}`).join(' · ')} — click for Settings › Plugins`)}">${BANG}<span class="wd">${esc(word)}</span></button>`;
}

/** The plugins' updates on the status bar (2026-12-21): only one that is there to be taken, by you, and that changes a
 *  plugin — not one its board is too old for, nor the one you went back from, nor what the switch takes by itself. A
 *  click opens them. Quiet: words among the machine's news, down to a glyph when the bar is full. */
function plugSeg() {
  const due = plug.entries.filter(
    ({ off, news }) =>
      !off && news?.count && !news.why && !news.held && (news.plugins?.length || news.shared) && !plugTakesItself(news),
  );

  if (!due.length) return '';
  const moves = due.flatMap(entry => entry.news.plugins);
  const [one] = moves;
  const word = moves.length === 1 ? `${one.name} ${one.to && one.to !== one.from ? one.to : 'update'}` : '';

  return `<button class="seg upg new xnew" title="${esc(`${due.flatMap(entry => plugMoves(entry.news)).join(' · ') || 'What the plugins share changed'} — click for Settings › Plugins`)}">${ICON.download}<span class="wd">${esc(word || (moves.length ? `${moves.length} plugin updates` : 'a plugin update'))}</span></button>`;
}

const plugBtn = (act, words, more = '') =>
  `<button type="button" class="btn" data-xact="${act}"${more}>${words}</button>`;

const plugTime = at => esc(new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

/** So many said, the rest counted. */
const plugFew = (words, most = 3) =>
  words.length > most ? `${words.slice(0, most).join(' · ')} and ${words.length - most} more` : words.join(' · ');

/** An entry's news in a line: what it brings, a plugin at a time. */
function plugNewsWord(entry) {
  const { news } = entry;

  if (!news) return 'Not looked at yet';

  if (news.count) {
    return (
      plugFew(plugMoves(news)) || (news.shared ? 'What its plugins share, changed' : 'New commits, no plugin changed')
    );
  }

  if (news.error) return 'Could not look';
  if (!entry.off && !entry.plugins.some(plugin => plugin.ok)) return 'None of it is running';
  return 'Up to date';
}

/** …and the line under it: where from, whose signature, what stands in the way or is waited for. */
function plugNewsSay(entry) {
  const { news } = entry;
  const from = esc(entry.source);

  if (!news) return from;
  const trouble = news.error || (news.count ? news.why || news.failed : null);
  const looked = news.at ? ` · looked at ${plugTime(news.at)}` : '';

  if (trouble) return `${from} — <span class="serr">${esc(trouble)}</span>`;

  if (!news.count) {
    const took = news.took && plugFew(plugMoves(news.took));

    return `${from}${took ? ` · ${esc(took)} taken at ${plugTime(news.took.at)}${news.took.auto ? ', by itself' : ''}` : ''}${looked}`;
  }

  return [
    from,
    news.signed?.ok ? `, signed by ${esc(news.signed.by)}` : '',
    news.held ? ', the one you went back from' : '',
    news.asks ? ` — the Mac asks first: ${esc(news.asks)}` : '',
    entry.waits ? ` — taken by itself once this is over: ${esc(entry.waits)}` : '',
    looked,
  ].join('');
}

/** An entry's one button: what it can do next. */
function plugNewsBtn(entry) {
  const { news } = entry;

  if (plug.moving === entry.id) return plugBtn('update', 'Updating…', ' disabled');
  if (news?.count && !news.why) return plugBtn('update', news.asks ? 'Update…' : 'Update');
  if (news?.board) return plugBtn('board', 'The board’s update');
  return plugBtn('check', plug.checking ? 'Looking…' : 'Look for updates', plug.checking ? ' disabled' : '');
}

/** Every entry from GitHub, what its last look found past its commit, and the switch that takes it by itself: near the
 *  top of the pane, and in Updates & access beside the board's own (2026-12-20). */
function plugUpdHtml(heading) {
  const github = plug.entries.filter(entry => entry.kind === 'github');

  if (!github.length) return '';

  const rows = github
    .map(entry => {
      const { news } = entry;
      const moves = news?.count ? plugMoves(news) : [];

      const list = [
        ...(moves.length > 3 ? moves.map(move => `<li>${esc(move)}</li>`) : []),
        ...(news?.commits || []).map(
          commit => `<li><code>${esc(commit.sha.slice(0, 7))}</code> ${esc(commit.subject)}</li>`,
        ),
      ].join('');

      const more = list
        ? `<details class="xnews"><summary>${news.count} commit${news.count === 1 ? '' : 's'}</summary><ul>${list}</ul></details>`
        : '';

      return `<div class="srow set stat" data-id="${esc(entry.id)}" data-kw="plugins plugin updates update new commits ${esc(entry.source)}"><span class="sl"><b>${esc(plugNewsWord(entry))}</b><small>${plugNewsSay(entry)}</small>${more}</span><span class="xacts">${plugNewsBtn(entry)}</span></div>`;
    })
    .join('');

  const auto = `<div class="srow set"><label class="sl" for="plugAuto-${heading}"><b>Update automatically</b><small>Only what the keys you said yes to signed, once the board and its plugins are at rest</small></label><input type="checkbox" class="sw" role="switch" id="plugAuto-${heading}" data-xact="auto"${plug.auto ? ' checked' : ''}></div>`;

  return `<section class="sgrp" data-kw="plugins plugin updates update automatically auto look check new commits"><h6 class="sgh">${heading}</h6><div class="slist">${rows}${auto}</div></section>`;
}

/** What the page is waiting for, above all else: an answer to the Mac's dialog, or to be loaded again. */
function plugNowHtml() {
  const rows = [];
  const stale = plugStale();

  if (plug.asking) {
    rows.push(
      `<div class="srow set"><span class="sl"><b class="xask">The Mac is asking you</b><small>${esc(plug.asking)} — answer its dialog</small></span></div>`,
    );
  }

  if (stale.length) {
    rows.push(
      `<div class="srow set"><span class="sl"><b>The page loads again once you close this</b><small>${esc(plugFew(stale.map(plugin => plugin.name)))}: changed since it was loaded</small></span><span class="xacts">${plugBtn('reload', 'Reload now')}</span></div>`,
    );
  }

  return rows.length ? `<section class="sgrp"><div class="slist">${rows.join('')}</div></section>` : '';
}

/** What a place's switch says of it off: where it is still to be found. */
function plugRailSay(spec) {
  const over = railOver(spec);

  if (over) return `Off, it is in ${over.title}’s menu and in ⌥⌘L, and on the rail while it asks you`;

  return PLACES.some(one => one.under === spec.id)
    ? 'Off, it is still in ⌥⌘L, and the places in its menu have buttons of their own'
    : 'Off, it is still in ⌥⌘L, and on the rail while it is open or asks you';
}

/** Every such switch as the rail stands, where it is: one place's button moves another's (rail-menu.js). */
function plugRails() {
  for (const box of /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll('[data-xact="rail"]'))) {
    const spec = PLACES.find(one => one.id === box.dataset.xplace);

    if (!spec) continue;
    box.checked = railOn(spec);
    box.closest('.xplace').querySelector('small').textContent = plugRailSay(spec);
  }
}

/** A plugin's places, each with its switch for the rail (prefs.railOff, 2026-12-20): twelve plugins' buttons crowd it.
 *  One kept off is still in the launcher and opened by a plugin, and on the rail while it is open or asks you. */
const plugPlaceRows = plugin =>
  PLACES.filter(spec => spec.id.startsWith(`x:${plugin.name}:`))
    .map(
      spec =>
        `<div class="srow set xplace" data-kw="rail place ${esc(plugin.name)} ${esc(spec.title)}"><label class="sl" for="plugRail-${esc(spec.id)}"><b>${railIcon(spec.rail.icon)}${esc(spec.title)} on the rail</b><small>${esc(plugRailSay(spec))}</small></label><input type="checkbox" class="sw" role="switch" id="plugRail-${esc(spec.id)}" data-xact="rail" data-xplace="${esc(spec.id)}"${railOn(spec) ? ' checked' : ''}></div>`,
    )
    .join('');

/** …and the one for its words and its mark on cards (prefs.cardsOff, 2026-12-22), for a plugin that has either. */
function plugCardRow({ name }) {
  const hooks = exts.get(name)?.hooks;
  const words = typeof hooks?.under === 'function';
  const mark = typeof hooks?.mark === 'function';

  if (!words && !mark) return '';
  const id = `plugCard-${esc(name)}`;

  const say = !mark
    ? 'What it says of a chat, under its title'
    : words
      ? 'What it says of a chat, under its title, and its mark'
      : 'Its mark in the top row';

  return `<div class="srow set" data-kw="cards card list words mark ${esc(name)}"><label class="sl" for="${id}"><b>On cards</b><small>${say}</small></label><input type="checkbox" class="sw" role="switch" id="${id}" data-xact="cards"${prefs.cardsOff.includes(name) ? '' : ' checked'}></div>`;
}

const plugKept = new Map(); // a source, or a plugin by its folder → its node: drawn into, never drawn anew

/** The node kept for `key`, made of `html` the first time. */
function plugNode(key, html) {
  if (!plugKept.has(key)) {
    const box = document.createElement('div');

    box.innerHTML = html;
    plugKept.set(key, box.firstElementChild);
  }

  return /** @type {HTMLElement} */ (plugKept.get(key));
}

/** `parent`'s children made these nodes, in this order; one already in its place is not moved, so it keeps its focus. */
function plugPut(parent, nodes) {
  nodes.forEach((node, index) => {
    if (parent.children[index] !== node) parent.insertBefore(node, parent.children[index] || null);
  });

  while (parent.children.length > nodes.length) parent.lastElementChild.remove();
}

/** A plugin that should run and does not, one to be started again in a moment among them. */
const plugDown = plugin => !plugin.ok && !plugin.off;

/** One whose page part this page has, and which did not start (2026-12-31): its syntax, or a throw before `register`. It
 *  read as running, and showed nothing. */
const plugMute = plugin =>
  plugin.ok &&
  plugin.page &&
  document.readyState === 'complete' &&
  PLUG_SERVED[plugin.name] === plugin.stamp &&
  !exts.has(plugin.name);

addEventListener('load', () => plugDraw());

const PLUG_ROW = `<div class="sfold xplug"><div class="srow set xline"><button type="button" class="sl xopen" data-xact="open" aria-expanded="false"></button><span class="xacts"></span><input type="checkbox" class="sw" role="switch" data-xact="plugin"></div><div class="sfolded"><div class="xabout"></div><div class="xrail"></div><div class="xset" hidden><div class="slist"></div></div></div></div>`;

/** A plugin's line, and what a click on it unfolds. */
function plugRow(entry, plugin) {
  const name = plugin.name || entry.source;
  const node = plugNode(`${entry.id}\0${plugin.dir}`, PLUG_ROW);
  const at = sel => /** @type {HTMLElement} */ (node.querySelector(sel));
  const down = plugDown(plugin);
  const mute = plugMute(plugin);
  const errors = plugin.errors + (plugSlips.get(plugin.name) || 0);
  const parts = ['server', 'page', 'css'].filter(part => plugin[part]).join(' · ');

  const again = plugin.server ? plugBtn('restart', 'Start again', ` data-dir="${esc(plugin.dir)}"`) : ''; // what its manifest refused, a start does not mend

  node.dataset.id = entry.id;
  node.dataset.name = plugin.name || '';
  node.classList.toggle('off', plugin.off);
  at('.xline').dataset.kw = `plugin ${name}`;

  setHtml(
    at('.xopen'),
    `${ICON.forward}<b>${esc(name)}${plugin.version ? ` <span class="xver">${esc(plugin.version)}</span>` : ''}</b><small${down || mute ? ' class="serr"' : ''}>${esc(down ? plugin.error || 'not loaded' : mute ? `Its page part did not start: ${SERVER_LOG} says why` : plugin.description || parts)}</small>`,
  );

  const stat = plugin.retryAt
    ? '<span class="xstat warn">starting again</span>'
    : errors && plugin.ok
      ? `<span class="xstat warn">${errors} error${errors > 1 ? 's' : ''}</span>`
      : ''; // one that is not running is under those words

  setHtml(at('.xline > .xacts'), `${down && !plugin.retryAt ? again : ''}${stat}`);
  const box = /** @type {HTMLInputElement} */ (at('.xline > .sw'));

  box.checked = !plugin.off;
  box.setAttribute('aria-label', name);
  box.hidden = !plugin.name || (entry.plugins.length === 1 && !plugin.off); // the only one of its source: the source's switch is its own

  setHtml(
    at('.xabout'),
    `<div class="srow set" data-kw="plugin ${esc(name)} folder"><span class="sl"><small>${esc(plugin.description || 'It says nothing of itself.')}<br>${esc(plugin.dir)}${parts ? ` · ${parts}` : ''}</small></span><span class="xacts">${plugin.ok ? again : ''}</span></div>`,
  );

  setHtml(at('.xrail'), plugin.off ? '' : plugPlaceRows(plugin) + plugCardRow(plugin));
  if (plugin.ok) plugOwn(at('.xset'), plugin.name);
  return node;
}

/** A plugin's own settings, drawn by its page part into its row, once. */
function plugOwn(place, name) {
  const hooks = exts.get(name)?.hooks;

  if (!place.hidden || typeof hooks?.settings !== 'function') return;
  const box = /** @type {HTMLElement} */ (place.querySelector('.slist'));

  place.hidden = false;
  place.dataset.plugin = name;

  Promise.resolve()
    .then(() => hooks.settings(box, Object.freeze({ name, api: extApi(name), esc })))
    .then(
      drawn => {
        if (typeof drawn === 'string') box.innerHTML = drawn;
      },
      error => extSlip(name, 'settings', error),
    );
}

const PLUG_SOURCE = `<section class="sgrp xent"><h6 class="sgh"></h6><div class="slist"><div class="xhead"></div><div class="xplugs"></div><div class="xfoot"></div></div></section>`;

/** A source of the list: Back…, Remove and its switch on its first row, then its plugins but those not running, which
 *  are above, and a folder's watch. */
function plugEntry(entry) {
  const node = plugNode(entry.id, PLUG_SOURCE);
  const at = sel => /** @type {HTMLElement} */ (node.querySelector(sel));
  const github = entry.kind === 'github';
  const should = entry.plugins.filter(plugin => !plugin.off);
  const running = should.filter(plugin => plugin.ok).length;
  const off = entry.plugins.length - should.length;
  const all = running === should.length;
  const word = `${running}${all ? ` plugin${running === 1 ? '' : 's'}` : ` of ${should.length} running`}${off ? `, ${off} off` : ''}`;
  const say = github ? 'From GitHub' : 'A folder of yours, used where it is';

  const back = entry.prev
    ? plugBtn('back', 'Back…', ` title="To the commit before, ${esc(entry.prev.slice(0, 7))}: the Mac asks you"`)
    : '';

  const remove = plugBtn(
    'remove',
    'Remove',
    ` title="Off the list${github ? ', its clone deleted' : ', the folder left as it is'}"`,
  );

  node.dataset.id = entry.id;
  node.dataset.kw = `plugins plugin ${entry.source}`;
  setHtml(at('.sgh'), `${esc(entry.source)}${entry.commit ? ` <code>${esc(entry.commit.slice(0, 7))}</code>` : ''}`);

  setHtml(
    at('.xhead'),
    `<div class="srow set" data-kw="remove back"><label class="sl" for="plugOn-${esc(entry.id)}"${github ? ` title="Cloned in ${esc(entry.dir)}"` : ''}><b>${entry.off ? 'Off' : word}</b><small>${say}</small></label><span class="xacts">${back}${remove}</span><input type="checkbox" class="sw" role="switch" id="plugOn-${esc(entry.id)}" data-xact="on"${entry.off ? '' : ' checked'}></div>`,
  );

  plugPut(
    at('.xplugs'),
    entry.plugins.filter(plugin => !plugDown(plugin)).map(plugin => plugRow(entry, plugin)),
  );

  setHtml(
    at('.xfoot'),
    github
      ? ''
      : `<div class="srow set"><label class="sl" for="plugWatch-${esc(entry.id)}"><b>Watch it while you build it</b><small>A file saved there starts it again and reloads the board</small></label><input type="checkbox" class="sw" role="switch" id="plugWatch-${esc(entry.id)}" data-xact="watch"${entry.watch ? ' checked' : ''}></div>`,
  );

  return node;
}

/** What a look found: its plugins, where from and at which commit, and Install… — or why not. */
function plugLookHtml() {
  const look = plug.look;

  if (!look) return '';
  if (look.error) return `<p class="sgf serr">${esc(look.error)}</p>`;

  const rows = look.plugins
    .map(
      plugin =>
        `<div class="srow set stat"><span class="sl"><b>${esc(plugin.name || 'A plugin')}${plugin.version ? ` <span class="xver">${esc(plugin.version)}</span>` : ''}</b><small>${plugin.error ? `<span class="serr">${esc(plugin.error)}</span>` : esc(plugin.description || plugin.parts.join(' · ') || 'nothing to run')}</small></span><span class="xstat${plugin.error ? ' bad' : ''}">${plugin.error ? 'will not load' : plugin.parts.join(' · ') || '—'}</span></div>`,
    )
    .join('');

  const commit = look.commit
    ? `Commit <code>${esc(look.commit.sha.slice(0, 7))}</code> — ${esc(look.commit.subject)} (${esc(dayOf(Date.parse(look.commit.at)))})${look.signed ? (look.signed.ok ? `, signed by ${esc(look.signed.by)}` : '') : ', not signed'}. `
    : '';

  return `<section class="sgrp" data-kw="plugins install"><h6 class="sgh">In ${esc(look.source)}</h6><div class="slist">${rows}
    <div class="srow set"><span class="sl xfound"><b>${look.installable ? 'Install it?' : 'Not to be installed'}</b><small>${commit}${look.installable ? 'It runs as you, with your files and your logins. The Mac asks you once more.' : `<span class="serr">${esc(look.why)}</span>`}</small></span><span class="xacts">${look.installable ? plugBtn('install', 'Install…') : ''}</span></div>
  </div></section>`;
}

function plugDraw() {
  setHtml($('#plugNow'), plugNowHtml());
  setHtml($('#plugUpd'), plugUpdHtml('Updates'));
  setHtml($('#updPlug'), plugUpdHtml('Plugins'));
  setHtml($('#plugLook'), plugLookHtml());

  const down = plug.entries.flatMap(entry =>
    entry.off ? [] : entry.plugins.filter(plugDown).map(plugin => plugRow(entry, plugin)),
  );

  $('#plugBad').hidden = !down.length;
  plugPut($('#plugBad .xplugs'), down);
  plugPut($('#plugList'), plug.entries.map(plugEntry));
  plugRails();

  const kept = new Set(
    plug.entries.flatMap(entry => [entry.id, ...entry.plugins.map(plugin => `${entry.id}\0${plugin.dir}`)]),
  );

  for (const key of plugKept.keys()) if (!kept.has(key)) plugKept.delete(key);
  if ($('#settings').classList.contains('finding')) settingsFind(); // what was drawn anew, held to the words typed
}

/** A call of the pane's: its answer the plugins' state, its failure said where it was pressed. */
async function plugCall(path, body, el) {
  try {
    const answer = await api('POST', `/api/plugins/${path}`, body);

    if (answer?.entries) pluginsNews(answer);
    return answer;
  } catch (error) {
    note(el, error.message, true);
    return null;
  }
}

async function plugLook() {
  const source = /** @type {HTMLInputElement} */ ($('#plugSrc')).value.trim();

  if (!source || plug.looking) return;
  plug.looking = true;
  $('#plugLookBtn').textContent = 'Looking…';

  try {
    plug.look = (await api('POST', '/api/plugins/look', { source })).look;
  } catch (error) {
    plug.look = { error: error.message };
  } finally {
    plug.looking = false;
    $('#plugLookBtn').textContent = 'Look';
  }

  plugDraw();
}

$('#plugLookBtn').addEventListener('click', plugLook);

$('#plugSrc').addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  plugLook();
});

/** A button of the pane's pressed, or of its updates' copy in Updates & access. */
async function plugClick(event) {
  const el = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('button[data-xact]'));

  if (!el) return;
  const id = /** @type {HTMLElement} */ (el.closest('[data-id]'))?.dataset.id;
  const act = el.dataset.xact;

  if (act === 'reload') return location.reload();
  if (act === 'board') return updatesOpen();

  if (act === 'open') {
    const open = el.closest('.sfold').classList.toggle('open');

    return el.setAttribute('aria-expanded', String(open));
  }

  if (act === 'install') {
    if (await plugCall('install', { look: plug.look?.id }, el)) {
      plug.look = null;
      /** @type {HTMLInputElement} */ ($('#plugSrc')).value = '';
      plugDraw();
      plugReloadNow();
    }

    return;
  }

  if (act === 'check') {
    plug.checking = true;
    plugDraw();
    await plugCall('check', {}, el);
    plug.checking = false;
    return plugDraw();
  }

  if (act === 'restart') return plugCall('restart', { dir: el.dataset.dir }, el);
  if (act === 'remove') return plugRemove(id, el);
  if (act === 'update' || act === 'back') return plugMove(act, id, el);
}

/** Remove asks once more on the button itself, as Discard does (discardReview): it is beside the switch, and takes every
 *  plugin of its source. */
function plugRemove(id, el) {
  if (el.dataset.armed) return plugCall('remove', { id }, el);
  const count = plug.entries.find(entry => entry.id === id)?.plugins.length || 0;

  el.dataset.armed = '1';
  el.textContent = count > 1 ? `Remove all ${count}?` : 'Remove it?';

  setTimeout(() => {
    delete el.dataset.armed;
    el.textContent = 'Remove';
  }, 4000);
}

/** A clone moved, as asked for here: the page loaded again at once when a part of it changed, as an update of the
 *  board's own asked for here does (updAsked). */
async function plugMove(act, id, el) {
  if (plug.moving) return;
  plug.moving = id;
  plugDraw();
  const moved = await plugCall(act, { id }, el);

  plug.moving = null;
  plugDraw();
  if (moved) plugReloadNow();
  else plugReload();
}

/** The page's own reload for something asked for here: at once, the settings open or not. */
function plugReloadNow() {
  if (plugStale().length) updAsked = Date.now();
  plugReload();
}

$('#plugSet').addEventListener('click', plugClick);
$('#updPlug').addEventListener('click', plugClick);

/** A list of what is kept off, without `one` once it is `on`, with it else. */
const plugKeep = (off, one, on) => [...off.filter(kept => kept !== one), ...(on ? [] : [one])];

/** A switch of the pane's, or of its updates' copy in Updates & access. */
function plugSwitch(event) {
  const box = /** @type {HTMLInputElement} */ (event.target);
  const id = /** @type {HTMLElement} */ (box.closest('[data-id]'))?.dataset.id;

  if (box.dataset.xact === 'auto') plugCall('auto', { on: box.checked }, box);
  else if (box.dataset.xact === 'on') plugCall('set', { id, on: box.checked }, box);
  else if (box.dataset.xact === 'plugin') {
    const { name } = /** @type {HTMLElement} */ (box.closest('.xplug')).dataset;

    plugCall('set', { id, plugin: name, on: box.checked }, box);
  } else if (box.dataset.xact === 'watch') plugCall('set', { id, watch: box.checked }, box);
  else if (box.dataset.xact === 'rail') {
    const place = box.dataset.xplace;

    railPut(
      PLACES.find(spec => spec.id === place),
      box.checked,
    );
  } else if (box.dataset.xact === 'cards') {
    const { name } = /** @type {HTMLElement} */ (box.closest('.xplug')).dataset;

    prefs.cardsOff = plugKeep(prefs.cardsOff, name, box.checked);
    savePrefs();
    renderBoard();
  }
}

$('#plugSet').addEventListener('change', plugSwitch);
$('#updPlug').addEventListener('change', plugSwitch);

/** A watched folder's file saved: the board again, with it. */
function pluginReload() {
  location.reload();
}
