// ---- plugins (2026-11-27) ------------------------------------------------------------------------------------------
// What a plugin's page script reaches, `window.peix.ext`: `register(name, hooks)` and nothing of this function's own.
// Its hooks — `rows(chat, where)` for a chat's menus (the card's right-click, `card`; the launcher's actions for the open
// chat, `launcher`), `links` for the transcript ({re, href(match), title?(match)}), `settings(handle)` for its section of
// Settings › Plugins — and back a handle bound to its name: its own routes (/api/x/<name>/…), its events (`on`), a menu,
// a note, a chat started in a folder or a launcher with words typed into its claude, its corner of localStorage, the
// transcript drawn again once its links would change (`relink`). The
// plugins' scripts run after this page's, each its own block (server/plugins.mjs); a hook that throws is the plugin's,
// said in the console, and the menu or the transcript goes on without it.
const exts = new Map(); // name → {hooks, on: Map(event → [fn])}
const EXT_NAME = /^[a-z][a-z0-9-]{0,31}$/;
const extSlip = (name, what, error) => console.error(`[peixairada] the ${name} plugin — ${what}:`, error);
const extSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The plugins' rows for a chat: each `{t, sub?, off?, warn?, fn(ctx)}` or `{hr: true}`, `fn` handed where to put a
 *  menu of its own (`ctx.at`: where this one was). */
function extRows(session, where) {
  const rows = [];

  for (const [name, ext] of exts) {
    if (typeof ext.hooks.rows !== 'function') continue;
    let given;

    try {
      given = ext.hooks.rows(session, where) || [];
    } catch (error) {
      extSlip(name, 'rows', error);
      continue;
    }

    for (const row of given) {
      if (row?.hr) rows.push({ hr: true });
      else if (row && typeof row.t === 'string' && typeof row.fn === 'function') {
        rows.push({
          t: row.t,
          ...(row.sub ? { sub: String(row.sub) } : {}),
          off: !!row.off,
          warn: !!row.warn,
          fn: () => {
            try {
              row.fn({ at: where === 'card' ? $('#ctxm')._at?.slice(0, 2) : extHeadAt() });
            } catch (error) {
              extSlip(name, row.t, error);
            }
          },
        });
      }
    }
  }

  return rows;
}

/** Under the chat header's middle: where a menu goes that no click placed. */
function extHeadAt() {
  const rect = $('#shead').getBoundingClientRect();

  return [rect.left + rect.width / 2 - 120, rect.bottom + 4];
}

/** The card's right-click: the plugins' rows after a line. */
function extCtxRows(session) {
  const rows = extRows(session, 'card');

  return rows.length ? [{ hr: true }, ...rows] : [];
}

/** The launcher's actions for the open chat. */
function extActions(session) {
  return extRows(session, 'launcher')
    .filter(row => !row.hr && !row.off)
    .map(row => ({ name: row.t, sub: row.sub ? ` — ${row.sub}` : '', fn: row.fn }));
}

/** The plugins' links in a run of the transcript's text: `[{start, end, href, web, title}]`, http(s) alone. */
function extLinks(text) {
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
            web: true,
            title: link.title ? String(link.title(match) || '') : '',
          });
        }
      } catch (error) {
        extSlip(name, 'links', error);
      }
    }
  }

  return out;
}

/** Whether any plugin's link could be in the text: the transcript's walker skips the text nodes none could. */
function extLinkable(text) {
  for (const ext of exts.values()) {
    for (const link of ext.links) {
      link.re.lastIndex = 0;
      if (link.re.test(text)) return true;
    }
  }

  return false;
}

/** A plugin's event from the server's stream ({plugin, event, data}). */
function extEvent({ plugin, event, data }) {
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

/** A menu of the plugin's own rows at `at` ([x, y]), else under the chat header. */
function extMenu(name, rows, at) {
  const shown = rows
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
                row.fn();
              } catch (error) {
                extSlip(name, row.t, error);
              }
            },
          },
    );

  const [left, top] = Array.isArray(at) && at.length >= 2 ? at : extHeadAt();

  ctxShow(shown, left, top, null);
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

  return {
    get: (field, fallback = null) => read()[field] ?? fallback,
    set: (field, value) => {
      try {
        localStorage.setItem(key, JSON.stringify({ ...read(), [field]: value }));
      } catch {
        // no storage to be had, or it is full: the plugin's default again next time
      }
    },
  };
}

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
  renderPlugins();

  return Object.freeze({
    name,
    api: (method, sub = '/', body) => api(method, `/api/x/${name}${sub.startsWith('/') ? sub : `/${sub}`}`, body),
    on: (event, fn) => {
      if (typeof fn !== 'function') return;
      ext.on.set(String(event), [...(ext.on.get(String(event)) || []), fn]);
    },
    menu: (rows, at) => extMenu(name, rows, at),
    note: (text, bad = false) => note($('#shead'), String(text), bad),
    store: extStore(name),
    startChat: options => extStartChat(name, options),
    open: id => openSession(id),
    chat: id => state.sessions.get(id) || null,
    chats: () => [...state.sessions.values()],
    current: () => state.current,
    /** The open chat's transcript drawn again: its links as the plugin's matchers find them now. */
    relink: () => {
      if (!state.sessions.has(state.current)) return;
      logView.arr = null;
      renderLog();
    },
    config: () => ({ roots: (state.config.roots || []).map(root => ({ ...root })) }),
    esc,
  });
}

window.peix.ext = Object.freeze({ register: extRegister, api: 2 });

// ---- Settings › Plugins: what loaded, what did not and why, and each one's own section ---------------------------
function renderPlugins() {
  const plug = state.plugins;
  const any = plug.plugins.length > 0;

  // no plugin, no pane (2026-12-02): the settings of a board without one have nothing of it, their tab list, arrows and
  // search included
  if (!any) {
    if (!$('#spPlugins')) return;
    $('#stPlugins').remove();
    $('#spPlugins').remove();
    if (sset.tab === 'plugins') settingsTab('general');
    return;
  }

  if (!$('#spPlugins')) for (const part of [$('#plugTab'), $('#plugPane')]) part.after(part.content.cloneNode(true));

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

  const html = `<section class="sgrp" data-kw="plugins plugin private"><h6 class="sgh">Loaded</h6><div class="slist">${rows}</div><p class="sgf">${plug.pending ? '<b>The setup file names other plugins since the board started: restart it to load them.</b> ' : ''}Folders the setup file names under <code>plugins</code>, loaded at start — code that runs as you, so added there by hand. Each one’s settings are its <code>x.&lt;name&gt;</code> in the same file.</p></section>${own}`;

  if ($('#plugSet')._drawn === html) return;
  $('#plugSet').innerHTML = html;
  $('#plugSet')._drawn = html;

  for (const section of $('#plugSet').querySelectorAll('.xset')) {
    const name = section.dataset.plugin;
    const ext = exts.get(name);

    Promise.resolve()
      .then(() =>
        ext.hooks.settings(
          Object.freeze({ name, api: (method, sub, body) => api(method, `/api/x/${name}${sub}`, body), esc }),
        ),
      )
      .then(
        html => {
          section.querySelector('.slist').innerHTML = typeof html === 'string' ? html : '';
        },
        error => extSlip(name, 'settings', error),
      );
  }
}
