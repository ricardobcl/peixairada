// ---- plugins, the page's half (2026-11-27; on the board's slots since 2026-12-19) ------------------------------------
// What a plugin's page script reaches is `window.peix.ext`: `register(name, hooks)`, which puts its hooks in the board's
// slots (core.js) and hands back a handle bound to its name, and nothing else of this function's. API 3:
//   rows(chat, where)        [{t, sub?, off?, warn?, fn({at})} | {hr: true}]: a chat's menus — `card`, its
//                            right-click; `launcher`, the open chat's actions (`at`: where a menu of its own goes)
//   links                    [{re, href(match), title?(match)}]: links in the transcript, http(s) alone
//   settings(box, handle)    its section of Settings › Plugins, drawn into `box` (or its markup, returned)
// The handle: api(method, sub, body) — its own routes, /api/x/<name>/… —, on(event, fn) — its server part's events —,
// menu(rows, at), note(text, bad), store (its corner of localStorage), startChat({cwd, task, prompt, send}), open(id),
// chat(id), chats(), current(), relink() — the transcript drawn again, its links as they are now —, config(), esc.
// The plugins' scripts run after this page's, each its own block (server/plugins.mjs); a hook that throws is the
// plugin's, said in the console, and the menu, the transcript or the pane goes on without it.
const exts = new Map(); // name → {hooks, links, on: Map(event → [fn])}
const EXT_NAME = /^[a-z][a-z0-9-]{0,31}$/;
const EXT_API = 3; // the server's PLUGIN_API
const extSlip = (name, what, error) => console.error(`[peixairada] the ${name} plugin — ${what}:`, error);
const extSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Under the chat header's middle: where a menu goes that no click placed. */
function extHeadAt() {
  const rect = $('#shead').getBoundingClientRect();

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
            warn: !!row.warn,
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

// the transcript's links: each plugin's matchers over a run of text, http(s) alone
slot('chat:links', text => {
  const out = [];

  for (const [name, ext] of exts) {
    for (const link of ext.links) {
      try {
        for (const match of text.matchAll(link.re)) {
          const href = link.href(match);

          if (typeof href !== 'string' || !/^https?:\/\//i.test(href)) continue;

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

  if (!started?.terminal || !prompt) return started || null;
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
  const why = await drawerType(chat, prompt, send);

  if (why) note($('#shead'), `${name}: the words were not typed — ${why}`, true);
  return { ...started, sessionId: chat.id };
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

const extApi =
  name =>
  (method, sub = '/', body) =>
    api(method, `/api/x/${name}${String(sub).startsWith('/') ? sub : `/${sub}`}`, body);

/** Register a plugin's page: its hooks in, its handle back. */
function extRegister(name, hooks = {}) {
  if (!EXT_NAME.test(String(name))) throw new Error(`peix.ext.register: "${name}" is not a plugin's name`);

  const links = (Array.isArray(hooks.links) ? hooks.links : [])
    .filter(link => link?.re instanceof RegExp && typeof link.href === 'function')
    .map(link => ({
      ...link,
      re: link.re.flags.includes('g') ? link.re : new RegExp(link.re.source, `${link.re.flags}g`),
    }));

  const ext = { hooks, links, on: new Map() };

  exts.set(name, ext);
  plugDraw();

  return Object.freeze({
    name,
    api: extApi(name),
    on: (event, fn) => {
      if (typeof fn !== 'function') return;
      ext.on.set(String(event), [...(ext.on.get(String(event)) || []), fn]);
    },
    menu: (rows, at) => {
      const [left, top] = Array.isArray(at) && at.length >= 2 ? at : extHeadAt();

      ctxShow(
        extRowsOf(name, rows, () => [left, top]),
        left,
        top,
        null,
      );
    },
    note: (text, bad = false) => note($('#shead'), String(text), bad),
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
  });
}

window.peix.ext = Object.freeze({ register: extRegister, api: EXT_API });

// ---- Settings › Plugins: what loaded, what did not and why, and each one's own section ------------------------------
const plug = { api: EXT_API, pending: false, plugins: [] }; // the server's (pluginState)

/** The server's word on the plugins: the snapshot's, and each change. */
function pluginsNews(data) {
  Object.assign(plug, data);
  plugDraw();
}

function plugDraw() {
  const rows = plug.plugins
    .map(plugin => {
      const parts = ['server', 'page', 'css'].filter(part => plugin[part]).join(' · ') || 'nothing to run';

      const say = plugin.ok
        ? `${esc(plugin.description || parts)}<br>${esc(plugin.dir)}`
        : `${esc(plugin.error || 'not loaded')}<br>${esc(plugin.dir)}`;

      const stat = !plugin.ok
        ? 'not loaded'
        : plugin.errors
          ? `${plugin.errors} error${plugin.errors > 1 ? 's' : ''}`
          : 'on';

      return `<div class="srow set stat" data-kw="plugin ${esc(plugin.name || '')}"><span class="sl"><b>${esc(plugin.name || 'A plugin')}${plugin.version ? ` <span class="xver">${esc(plugin.version)}</span>` : ''}</b><small>${say}</small></span><span class="xstat${plugin.ok && !plugin.errors ? ' ok' : ' bad'}">${stat}</span></div>`;
    })
    .join('');

  const own = plug.plugins
    .filter(plugin => plugin.ok && typeof exts.get(plugin.name)?.hooks.settings === 'function')
    .map(
      plugin =>
        `<section class="sgrp xset" data-plugin="${esc(plugin.name)}" data-kw="${esc(plugin.name)}"><h6 class="sgh">${esc(plugin.name)}</h6><div class="slist"></div></section>`,
    )
    .join('');

  const html = `<section class="sgrp" data-kw="plugins plugin private"><h6 class="sgh">Loaded</h6><div class="slist">${rows || '<div class="srow set stat"><span class="sl"><b>None</b><small>No plugin is named in the setup file</small></span></div>'}</div><p class="sgf">${plug.pending ? '<b>The setup file names other plugins since the board started: restart it to load them.</b> ' : ''}Folders the setup file names under <code>plugins</code>, loaded at start — code that runs as you, so added there by hand. Each one’s settings are its <code>x.&lt;name&gt;</code> in the same file.</p></section>${own}`;

  if ($('#plugSet')._drawn === html) return;
  $('#plugSet').innerHTML = html;
  $('#plugSet')._drawn = html;

  for (const section of $('#plugSet').querySelectorAll('.xset')) {
    const name = /** @type {HTMLElement} */ (section).dataset.plugin;
    const box = /** @type {HTMLElement} */ (section.querySelector('.slist'));
    const hooks = exts.get(name).hooks;

    Promise.resolve()
      .then(() => hooks.settings(box, Object.freeze({ name, api: extApi(name), esc })))
      .then(
        drawn => {
          if (typeof drawn === 'string') box.innerHTML = drawn;
        },
        error => extSlip(name, 'settings', error),
      );
  }
}
