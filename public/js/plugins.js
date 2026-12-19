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

// ---- Settings › Plugins (2026-11-27; installed from here since 2026-12-19) ------------------------------------------
// A source typed and looked at (nothing loaded), installed once the Mac's own dialog says yes (server/plugin-sources.mjs);
// then each entry of the setup's list: its plugins — what loaded, what did not and why —, its switch, a folder's watch,
// a GitHub one's news and Update…, the commit before, Remove; then each plugin's own section. A plugin whose page part
// is not the one this page was served with (`peix-plugins`) wants a reload, and says so.
const plug = { api: EXT_API, asking: null, entries: [], look: null, looking: false, checking: false }; // the server's (pluginState), and this pane's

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
}

/** The plugins whose page parts this page does not have as they are now: new, changed, or gone and still here. */
function plugStale() {
  const now = new Map(
    plug.entries
      .flatMap(entry => entry.plugins)
      .filter(plugin => plugin.ok && plugin.stamp)
      .map(plugin => [plugin.name, plugin.stamp]),
  );

  return [...new Set([...now.keys(), ...Object.keys(PLUG_SERVED)])].filter(name => now.get(name) !== PLUG_SERVED[name]);
}

const plugBtn = (act, label, more = '') =>
  `<button type="button" class="btn" data-xact="${act}"${more}>${label}</button>`;

/** A plugin's row: its name and version, what it is or why it did not load, where it lives; its state on the right. */
function plugRow(plugin, stale) {
  const parts = ['server', 'page', 'css'].filter(part => plugin[part]).join(' · ') || 'nothing to run';

  const say = plugin.ok
    ? `${esc(plugin.description || parts)}<br>${esc(plugin.dir)}`
    : `${esc(plugin.error || 'not loaded')}<br>${esc(plugin.dir)}`;

  const stat = !plugin.ok
    ? 'not loaded'
    : plugin.errors
      ? `${plugin.errors} error${plugin.errors > 1 ? 's' : ''}`
      : 'on';

  const acts = [
    stale.includes(plugin.name) ? plugBtn('reload', 'Reload to use it') : '',
    !plugin.ok && plugin.server ? plugBtn('restart', 'Start again', ` data-dir="${esc(plugin.dir)}"`) : '', // what its manifest refused, a start does not mend
  ].join('');

  return `<div class="srow set stat" data-kw="plugin ${esc(plugin.name || '')}"><span class="sl"><b>${esc(plugin.name || 'A plugin')}${plugin.version ? ` <span class="xver">${esc(plugin.version)}</span>` : ''}</b><small>${say}</small></span><span class="xacts">${acts}<span class="xstat${plugin.ok && !plugin.errors ? ' ok' : ' bad'}">${stat}</span></span></div>`;
}

/** What an entry from GitHub has past its commit, and the way to take it. */
function plugNewsRow(entry) {
  const news = entry.news;

  if (entry.kind !== 'github' || !news) return '';

  if (news.error) {
    return `<div class="srow set"><span class="sl"><b>Updates</b><small class="serr">${esc(news.error)}</small></span></div>`;
  }

  if (!news.count) {
    return `<div class="srow set"><span class="sl"><b>Up to date</b><small>Looked at ${esc(new Date(news.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</small></span></div>`;
  }

  const list = (news.commits || [])
    .slice(0, 6)
    .map(commit => `<li><code>${esc(commit.sha.slice(0, 7))}</code> ${esc(commit.subject)}</li>`)
    .join('');

  return `<div class="srow set"><span class="sl"><b>${news.count} new commit${news.count === 1 ? '' : 's'}</b><small${news.why ? ' class="serr"' : ''}>${news.why ? esc(news.why) : news.signed?.ok ? `signed by ${esc(news.signed.by)}` : 'its repo asks for no signature'}</small><ul class="xnews">${list}</ul></span><span class="xacts">${news.why ? '' : plugBtn('update', 'Update…')}</span></div>`;
}

/** An entry of the list: its source and switch, its plugins, its news, its watch, the commit before, Remove. */
function plugEntry(entry, stale) {
  const at = entry.commit ? ` <code>${esc(entry.commit.slice(0, 7))}</code>` : '';
  const off = entry.off ? 'Off — nothing of it runs, and its page part goes with the next reload' : '';

  return `<section class="sgrp xent" data-id="${esc(entry.id)}" data-kw="plugins plugin ${esc(entry.source)} ${esc(entry.plugins.map(plugin => plugin.name || '').join(' '))}"><h6 class="sgh">${esc(entry.source)}${at}</h6><div class="slist">
    <div class="srow set"><label class="sl" for="plugOn-${esc(entry.id)}"><b>${entry.kind === 'github' ? 'From GitHub' : 'A folder of yours'}</b><small>${off || (entry.kind === 'github' ? `Cloned in ${esc(entry.dir)}` : 'Used where it is')}</small></label><input type="checkbox" class="sw" role="switch" id="plugOn-${esc(entry.id)}" data-xact="on"${entry.off ? '' : ' checked'}></div>
    ${entry.off ? '' : entry.plugins.map(plugin => plugRow(plugin, stale)).join('')}
    ${plugNewsRow(entry)}
    ${entry.kind === 'folder' ? `<div class="srow set"><label class="sl" for="plugWatch-${esc(entry.id)}"><b>Watch it while you build it</b><small>A file saved there starts it again and reloads the board</small></label><input type="checkbox" class="sw" role="switch" id="plugWatch-${esc(entry.id)}" data-xact="watch"${entry.watch ? ' checked' : ''}></div>` : ''}
    <div class="srow set"><span class="sl"><b>${entry.prev ? 'The commit before, or none of it' : 'None of it'}</b><small>${entry.prev ? `Back to <code>${esc(entry.prev.slice(0, 7))}</code>, through the Mac’s dialog; or off the list${entry.kind === 'github' ? ', its clone deleted' : ''}` : `Off the list${entry.kind === 'github' ? ', its clone deleted' : ', the folder left as it is'}`}</small></span><span class="xacts">${entry.prev ? plugBtn('back', 'Back…') : ''}${plugBtn('remove', 'Remove', ' data-warn="1"')}</span></div>
  </div></section>`;
}

/** What a look found: its plugins, where from and at which commit, and Install… — or why not. */
function plugLookHtml() {
  if (plug.asking) {
    return `<section class="sgrp"><div class="slist"><div class="srow set"><span class="sl"><b class="xask">The Mac is asking you</b><small>${esc(plug.asking)} — answer its dialog</small></span></div></div></section>`;
  }

  const look = plug.look;

  if (!look) return '';
  if (look.error) return `<p class="sgf serr">${esc(look.error)}</p>`;

  const rows = look.plugins
    .map(
      plugin =>
        `<div class="srow set stat"><span class="sl"><b>${esc(plugin.name || 'A plugin')}${plugin.version ? ` <span class="xver">${esc(plugin.version)}</span>` : ''}</b><small>${plugin.error ? `<span class="serr">${esc(plugin.error)}</span>` : esc(plugin.description || plugin.parts.join(' · ') || 'nothing to run')}</small></span><span class="xstat${plugin.error ? ' bad' : ' ok'}">${plugin.error ? 'will not load' : plugin.parts.join(' · ') || '—'}</span></div>`,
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
  const stale = plugStale();
  const github = plug.entries.some(entry => entry.kind === 'github');

  setHtml($('#plugLook'), plugLookHtml());

  setHtml(
    $('#plugList'),
    `${
      stale.length
        ? `<section class="sgrp"><div class="slist"><div class="srow set"><span class="sl"><b>Reload to use the change</b><small>${esc(stale.join(', '))}: the page has ${stale.length === 1 ? 'its' : 'their'} page part as it was when it loaded</small></span><span class="xacts">${plugBtn('reload', 'Reload')}</span></div></div></section>`
        : ''
    }${plug.entries.map(entry => plugEntry(entry, stale)).join('')}${
      plug.entries.length
        ? `<p class="sgf">The list is the setup file’s <code>plugins</code>; each one’s settings are its <code>x.&lt;name&gt;</code> there.${github ? ` ${plugBtn('check', plug.checking ? 'Looking…' : 'Look for updates', plug.checking ? ' disabled' : '')}` : ''}</p>`
        : '<p class="sgf">None installed.</p>'
    }`,
  );

  const own = plug.entries
    .flatMap(entry => entry.plugins)
    .filter(plugin => plugin.ok && typeof exts.get(plugin.name)?.hooks.settings === 'function')
    .map(
      plugin =>
        `<section class="sgrp xset" data-plugin="${esc(plugin.name)}" data-kw="${esc(plugin.name)}"><h6 class="sgh">${esc(plugin.name)}</h6><div class="slist"></div></section>`,
    )
    .join('');

  if ($('#plugOwn')._drawn === own) return;
  $('#plugOwn').innerHTML = own;
  $('#plugOwn')._drawn = own;

  for (const section of $('#plugOwn').querySelectorAll('.xset')) {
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

$('#plugSet').addEventListener('click', async event => {
  const el = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('button[data-xact]'));

  if (!el) return;
  const id = /** @type {HTMLElement} */ (el.closest('[data-id]'))?.dataset.id;
  const act = el.dataset.xact;

  if (act === 'reload') return location.reload();

  if (act === 'install') {
    if (await plugCall('install', { look: plug.look?.id }, el)) {
      plug.look = null;
      /** @type {HTMLInputElement} */ ($('#plugSrc')).value = '';
      plugDraw();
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
  if (act === 'update' || act === 'back' || act === 'remove') return plugCall(act, { id }, el);
});

$('#plugSet').addEventListener('change', event => {
  const box = /** @type {HTMLInputElement} */ (event.target);
  const id = /** @type {HTMLElement} */ (box.closest('[data-id]'))?.dataset.id;

  if (box.dataset.xact === 'on') plugCall('set', { id, on: box.checked }, box);
  else if (box.dataset.xact === 'watch') plugCall('set', { id, watch: box.checked }, box);
});

/** A watched folder's file saved: the board again, with it. */
function pluginReload() {
  location.reload();
}
