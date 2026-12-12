// Plugins (2026-11-27): code the board loads from folders the setup file names, for what has no place in its own repo —
// a workplace's tools, kept in a private repo of their own. A plugin is a folder with a `plugin.json` — {name, api,
// version?, description?, server?, page?, css?} —; a folder without one holds plugins one level down (a repo of several).
// Its server module's `start(ctx)` is handed the narrow context of lib/pluginhost.mjs and nothing else of the board's; its
// page script runs after the page's own and registers through `window.peix.ext` (public/js/plugins.js); its CSS follows
// the page's. Listed in the setup file alone (`plugins`, never a PUT: loading code is the file's owner's doing), loaded
// once, at boot, before the transcripts are read, so their text hooks see every line; a list changed since is said
// (`pending`) and takes a restart. Every folder and file it loads is this user's and no one else's to write.
// **Its server part runs in a process of its own** (2026-12-02; lib/pluginhost.mjs, its head the channel's words): this one
// imports none of it. One that fails — its manifest, its import or start (PLUGIN_START_MS for both), a throw nobody
// caught, its thread held past PLUGIN_BEATS beats — is ended and off till a restart, said in Settings › Plugins and in
// the log, and the board goes on without it.
import { fork } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { readPage } from '../lib/page.mjs';
import { ROOT, STATE_FILE } from './env.mjs';
import { findBin } from './bins.mjs';
import { json, jsonBody } from './http.mjs';
import { summary } from './sessions.mjs';
import { boardConfig, setup, tildePath } from './setup.mjs';
import { broadcast, schedulePush } from './sse.mjs';
import { sessions } from './state.mjs';
import { launchersFor } from './terminals/launchers.mjs';
import { drawerEnv } from './terminals/terms.mjs';

export const PLUGIN_API = 2; // what a plugin's `api` must say: a change to the context or the page's hooks moves it
export const PLUGIN_NAME = /^[a-z][a-z0-9-]{0,31}$/;
const HOST = join(ROOT, 'lib', 'pluginhost.mjs');
const START_MS = Number(process.env.PLUGIN_START_MS || 10_000); // its process, import and start, together, on a Mac still logging in: the boot waits no longer
const BEAT_MS = Number(process.env.PLUGIN_BEAT_MS || 5000);
const PLUGIN_BEATS = 3; // beats with no answer, and its process is ended
const ROUTE_MS = Number(process.env.PLUGIN_ROUTE_MS || 30_000);
const WORDS_MAX = 200; // a batch of words: so many, or so long
const WORDS_LONG = 1 << 18;
const SLIPS_SAID = 3; // a page part's errors logged, per plugin and kind; the rest only counted

export const plugins = []; // in the order the setup names them
let loadedKey = null; // the folders asked for at boot: the list since is `pending` when it differs

/** The folders the setup file names, each a plugin or a folder of them, as given. */
const wantedDirs = () => (Array.isArray(setup.plugins) ? setup.plugins : []);

/** `path` this user's and no one else's to write — or why not. */
function ownWhy(path) {
  let st;

  try {
    st = statSync(path);
  } catch {
    return `${tildePath(path)} is not there`;
  }

  if (st.uid !== process.getuid()) return `${tildePath(path)} is not this user's`;
  if (st.mode & 0o022) return `${tildePath(path)} can be written by others — chmod go-w`;
  return null;
}

/** The plugin folders under one the setup names: itself when it has a plugin.json, else its folders that do. */
function pluginFolders(dir) {
  const why = ownWhy(dir);

  if (why) return [{ dir, error: why }];

  try {
    statSync(join(dir, 'plugin.json'));
    return [{ dir }];
  } catch {
    // none here: a folder of plugins, read below
  }

  let names;

  try {
    names = readdirSync(dir, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
      .map(entry => entry.name)
      .sort();
  } catch (error) {
    return [{ dir, error: error.message }];
  }

  const found = names
    .filter(name => {
      try {
        return statSync(join(dir, name, 'plugin.json')).isFile();
      } catch {
        return false;
      }
    })
    .map(name => ({ dir: join(dir, name) }));

  return found.length ? found : [{ dir, error: `no plugin.json in ${tildePath(dir)} nor a folder of it` }];
}

/** A manifest's file, inside its folder and this user's alone — or a throw that says why. */
function partFile(plugin, field, value) {
  if (value == null) return null;
  if (typeof value !== 'string' || !value) throw new Error(`plugin.json: ${field} is not a file name`);
  const file = resolve(plugin.dir, value);

  if (!file.startsWith(`${plugin.dir}/`)) throw new Error(`plugin.json: ${field} is outside its folder`);
  const why = ownWhy(file);

  if (why) throw new Error(why);
  return file;
}

/** Every plugin the setup names, loaded: its manifest read, its parts checked, its server's process started — side by
 *  side, so the boot waits START_MS for all of them at the most. At boot, once. */
export async function loadPlugins() {
  loadedKey = JSON.stringify(wantedDirs());

  for (const { dir, error } of wantedDirs().flatMap(pluginFolders)) {
    const plugin = {
      name: null,
      dir,
      version: null,
      description: null,
      ok: false,
      error: error || null,
      errors: 0,
      slips: {},
      server: null,
      page: null,
      css: null,
      child: null, // its server's process, while it runs
      texts: false, // whether it reads the chats' words
      words: [], // …those it has not been sent
      busy: false, // …and a batch is out
      said: new Map(), // a chat → what its summary carries of it
      asks: new Map(), // a request → what waits for its answer
      setup: null, // its settings and the roots, as last told
      missed: 0,
    };

    plugins.push(plugin);
    if (error) continue;

    try {
      const why = ownWhy(dir) || ownWhy(join(dir, 'plugin.json')); // the folder too: one others can write to is theirs

      if (why) throw new Error(why);
      const manifest = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'));

      if (!manifest || typeof manifest !== 'object') throw new Error('plugin.json is not an object');
      if (!PLUGIN_NAME.test(manifest.name || '')) throw new Error('plugin.json: name must be a-z, 0-9 and -');

      if (plugins.some(other => other !== plugin && other.name === manifest.name)) {
        throw new Error(`another plugin is named ${manifest.name}`);
      }

      plugin.name = manifest.name;
      plugin.version = typeof manifest.version === 'string' ? manifest.version.slice(0, 40) : null;
      plugin.description = typeof manifest.description === 'string' ? manifest.description.slice(0, 200) : null;

      if (manifest.api !== PLUGIN_API) {
        throw new Error(`written for the plugin API ${manifest.api ?? '(none)'}, this board's is ${PLUGIN_API}`);
      }

      plugin.server = partFile(plugin, 'server', manifest.server);
      plugin.page = partFile(plugin, 'page', manifest.page);
      plugin.css = partFile(plugin, 'css', manifest.css);
    } catch (thrown) {
      refuse(plugin, thrown);
    }
  }

  await Promise.all(
    plugins
      .filter(plugin => !plugin.error)
      .map(async plugin => {
        try {
          if (plugin.server) await startHost(plugin);
          plugin.ok = true;

          console.log(
            `[peixairada] plugin ${plugin.name}${plugin.version ? ` ${plugin.version}` : ''} from ${tildePath(plugin.dir)}`,
          );
        } catch (thrown) {
          refuse(plugin, thrown);
        }
      }),
  );

  if (plugins.some(plugin => plugin.child)) setInterval(beat, BEAT_MS);
}

function refuse(plugin, thrown) {
  plugin.error = String(thrown?.message || thrown);
  console.error(`[peixairada] plugin ${plugin.name || tildePath(plugin.dir)} not loaded: ${plugin.error}`);
}

/** A part's error: counted, said a few times. */
function slip(plugin, what, error) {
  plugin.errors++;
  plugin.slips[what] = (plugin.slips[what] || 0) + 1;

  if (plugin.slips[what] <= SLIPS_SAID) {
    console.error(`[peixairada] plugin ${plugin.name} — ${what}:`, error?.stack || error);
  }
}

// ---- its server's process (lib/pluginhost.mjs) ----------------------------------------------------------------------
/** A plugin's server part started: resolved once it is up, a throw when it is not — and then its process is gone.
 *  @returns {Promise<void>} */
function startHost(plugin) {
  return new Promise((up, down) => {
    const child = fork(HOST, [plugin.name], {
      cwd: plugin.dir,
      env: drawerEnv(), // none of the board's own configuration, its port and its key's folder among it
      execArgv: [],
      serialization: 'json',
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });

    let started = false;
    let why = null;

    const timer = setTimeout(() => {
      why = `its start took over ${START_MS} ms`;
      child.kill('SIGKILL');
      down(new Error(why)); // now: the boot waits for no one's death
    }, START_MS);

    plugin.child = child;

    for (const { stream, say } of [
      { stream: child.stdout, say: console.log },
      { stream: child.stderr, say: console.error },
    ]) {
      stream.on('error', () => {});
      createInterface({ input: stream }).on('line', line => say(`[peixairada] ${plugin.name}: ${line}`));
    }

    const gone = (code, signal) => {
      clearTimeout(timer);
      if (plugin.child !== child) return;
      why ||= plugin.why || `its process ended (${signal || `code ${code}`})`;
      plugin.child = null;

      if (!started) return down(new Error(why));
      ended(plugin, why);
    };

    child.on('error', error => {
      why ||= error.message;
      if (!child.pid) gone(null, null); // never started: no exit follows
    });

    child.on('exit', gone);

    child.on('message', (/** @type {any} */ message) => {
      if (message?.t === 'failed' || message?.t === 'died') {
        why ||= String(message.error).split('\n')[0];
        if (message.t === 'died') console.error(`[peixairada] plugin ${plugin.name}:`, message.error);
        return;
      }

      if (message?.t === 'ready' && !started) {
        clearTimeout(timer);
        started = true;
        plugin.texts = message.texts === true;
        return up();
      }

      try {
        fromHost(plugin, message);
      } catch (error) {
        slip(plugin, `its ${String(message?.t)}`, error);
      }
    });

    plugin.setup = JSON.stringify(setupFor(plugin));

    tell(plugin, {
      t: 'init',
      dir: plugin.dir,
      file: plugin.server,
      api: PLUGIN_API,
      stateFile: join(dirname(STATE_FILE), 'plugins', `${plugin.name}.json`),
      setup: setupFor(plugin),
    });
  });
}

/** A plugin whose process ended after its start: off till a restart, and nothing of it left standing. */
function ended(plugin, why) {
  plugin.ok = false;
  plugin.error = `${why} — restart the board to start it again`;
  plugin.texts = false;
  plugin.words = [];
  console.error(`[peixairada] plugin ${plugin.name} is off: ${why}`);

  for (const ask of plugin.asks.values()) ask.settle({ error: why });
  const chats = [...plugin.said.keys()];

  plugin.said.clear();

  for (const id of chats) if (sessions.has(id)) schedulePush(sessions.get(id));
  broadcast('plugins', pluginState());
}

const setupFor = plugin => ({
  config: setup.x?.[plugin.name] ?? {},
  roots: boardConfig().roots.map(root => ({ ...root })),
});

/** A message to its process, its settings first when they changed since the last one. */
function tell(plugin, message) {
  if (!plugin.child?.connected) return;
  const now = setupFor(plugin);
  const key = JSON.stringify(now);

  if (key !== plugin.setup) {
    plugin.setup = key;
    plugin.child.send({ t: 'setup', setup: now }, () => {});
  }

  plugin.child.send(message, () => {}); // a channel gone is the exit's to say
}

// What a plugin may ask of the board, over its `ctx`.
const CALLS = {
  findBin: (plugin, name) => (/^[\w.-]{1,64}$/.test(name) ? findBin(name, `the ${plugin.name} plugin wants it`) : null),
  launchers: (plugin, cwd) => launchersFor(cwd),
  chat: (plugin, id) => (sessions.has(id) ? summary(sessions.get(id)) : null),
};

function fromHost(plugin, message) {
  switch (message?.t) {
    case 'pong':
      plugin.missed = 0;
      return;
    case 'said':
      plugin.busy = false;

      for (const [id, value] of message.sums) {
        if (value == null) plugin.said.delete(id);
        else plugin.said.set(id, value);

        if (sessions.has(id)) schedulePush(sessions.get(id));
      }

      return sendWords(plugin);

    case 'answer': {
      const ask = plugin.asks.get(message.n);

      return ask?.settle(message);
    }

    case 'event':
      return broadcast('x', { plugin: plugin.name, event: String(message.event), data: message.data });
    case 'slip':
      plugin.errors += message.count;
      if (message.error) console.error(`[peixairada] plugin ${plugin.name} — ${message.what}:`, message.error);
      return;
    case 'call':
      Promise.resolve()
        .then(() => {
          if (!Object.hasOwn(CALLS, message.what)) throw new Error(`the board has no ${message.what}`);
          return CALLS[message.what](plugin, message.arg);
        })
        .then(
          value => tell(plugin, { t: 'back', n: message.n, value: value ?? null }),
          error => tell(plugin, { t: 'back', n: message.n, error: String(error?.message || error) }),
        );
  }
}

/** Every plugin's process asked for a word: one that gave none for PLUGIN_BEATS beats holds its thread, and is ended. By
 *  beats, not by a clock: a board that slept or was busy itself counts one, and reads what waited before the next. */
function beat() {
  for (const plugin of plugins) {
    if (!plugin.child || !plugin.ok) continue;

    if (plugin.missed >= PLUGIN_BEATS) {
      plugin.why = `it answered nothing for ${Math.round((PLUGIN_BEATS * BEAT_MS) / 1000)} s`;
      plugin.child.kill('SIGKILL');
      continue;
    }

    plugin.missed++;
    tell(plugin, { t: 'ping' });
  }
}

// ---- the chats' words -----------------------------------------------------------------------------------------------
let anyText = false; // a quick no for the transcript's every line on a board with no text hook

/** Every word of a chat's, to the plugins that read them (beside noteTickets): from the transcript's fold. A null text
 *  is the chat read whole again, whatever was in it (indexFile). */
export function noteText(session, text, ts, by) {
  if (!anyText && !(anyText = plugins.some(plugin => plugin.texts))) return;

  for (const plugin of plugins) {
    if (!plugin.texts) continue;
    plugin.words.push([session.id, session.gen, text, ts, by]);
    if (plugin.words.length === 1 && !plugin.busy) setImmediate(sendWords, plugin);
  }
}

/** The words waiting, a batch at a time: the next goes once the one before was read (`said`). */
function sendWords(plugin) {
  if (plugin.busy || !plugin.words.length || !plugin.child) return;
  let count = 0;
  let long = 0;

  while (count < plugin.words.length && count < WORDS_MAX && long < WORDS_LONG) {
    long += plugin.words[count++][2]?.length ?? 0;
  }

  const words = plugin.words.splice(0, count);
  const cwds = {};

  for (const [id] of words) cwds[id] ??= sessions.get(id)?.live?.cwd || sessions.get(id)?.cwd || null;
  plugin.busy = true;
  tell(plugin, { t: 'texts', cwds, words });
}

/** What a chat's summary carries for the plugins, `{<name>: …}`, or null. */
export function pluginSummary(session) {
  let out = null;

  for (const plugin of plugins) {
    const value = plugin.said.get(session.id);

    if (value !== undefined) (out ||= {})[plugin.name] = value;
  }

  return out;
}

/** The plugins as Settings › Plugins says them, and whether the setup names other folders since the boot. */
export const pluginState = () => ({
  api: PLUGIN_API,
  pending: loadedKey !== null && JSON.stringify(wantedDirs()) !== loadedKey,
  plugins: plugins.map(plugin => ({
    name: plugin.name,
    dir: tildePath(plugin.dir),
    version: plugin.version,
    description: plugin.description,
    ok: plugin.ok,
    error: plugin.error,
    errors: plugin.errors,
    pid: plugin.child?.pid ?? null,
    server: !!plugin.server,
    page: !!plugin.page,
    css: !!plugin.css,
  })),
});

/** The setup file was read again: a list of plugins changed is said, for a restart to take. */
export function pluginsHeard() {
  if (loadedKey !== null) broadcast('plugins', pluginState());
}

// ---- the page: the board's, then each plugin's CSS and script -------------------------------------------------------
// Put in as the page is served, read again only when a file changed (as lib/page.mjs does the page's parts); each script
// its own inline block — hashed into the page's policy as the rest are (pageCsp) — after the page's, so a plugin that
// throws stops at its own block. A part that would end its block early is not put in, and said.
const BAD_PART = { css: /<\/style/i, page: /<\/script/i };
let partsMemo = { key: null, css: '', js: '' };

const stampOf = file => {
  try {
    const st = statSync(file);

    return `${st.ino}:${st.size}:${st.mtimeMs}`;
  } catch {
    return 'gone';
  }
};

function pageParts() {
  const live = plugins.filter(plugin => plugin.ok && (plugin.page || plugin.css));
  const key = live.map(plugin => `${stampOf(plugin.page)};${stampOf(plugin.css)}`).join('|');

  if (key === partsMemo.key) return partsMemo;
  let css = '';
  let js = '';

  for (const plugin of live) {
    for (const kind of ['css', 'page']) {
      if (!plugin[kind]) continue;
      let text;

      try {
        text = readFileSync(plugin[kind], 'utf8');
      } catch (error) {
        slip(plugin, kind, error);
        continue;
      }

      if (BAD_PART[kind].test(text)) {
        slip(plugin, kind, new Error(`its ${kind} closes its own block — left out`));
        continue;
      }

      if (kind === 'css') css += `<style data-plugin="${plugin.name}">\n${text}\n</style>\n`;
      else js += `<script>\n// the ${plugin.name} plugin's page\n${text}\n</script>\n`;
    }
  }

  return (partsMemo = { key, css, js });
}

/** The page as it is served: the board's own, then the plugins'. */
export function boardPage() {
  const html = readPage();

  if (!plugins.some(plugin => plugin.ok && (plugin.page || plugin.css))) return html;
  const { css, js } = pageParts();
  const head = html.indexOf('</head>');
  const body = html.lastIndexOf('</body>');

  if (head < 0 || body < 0) return html;
  return `${html.slice(0, head)}${css}${html.slice(head, body)}${js}${html.slice(body)}`;
}

/** A request under `/api/x/<name>/`, answered by that plugin's process: what was asked and the JSON with it, never the
 *  request itself nor the board's key. */
export async function pluginRoute(name, sub, req, res, url) {
  const plugin = plugins.find(candidate => candidate.ok && candidate.name === name);

  if (!plugin) return json(res, 404, { error: `no plugin ${name} running` });
  const none = { error: `the ${plugin.name} plugin has no ${sub}` };

  if (!plugin.server) return json(res, 404, none);
  const query = Object.fromEntries(url.searchParams);

  delete query.key;
  const body = req.method === 'GET' || req.method === 'HEAD' ? {} : await jsonBody(req);
  const answer = await askHost(plugin, { method: req.method, path: sub, query, body });

  if (answer.none) return json(res, 404, none);
  if (answer.error) return json(res, 500, { error: `the ${plugin.name} plugin: ${answer.error}` });
  json(res, answer.status, answer.body ?? null);
}

let lastAsk = 0;

function askHost(plugin, request) {
  return new Promise(res => {
    const num = ++lastAsk;

    const settle = answer => {
      clearTimeout(timer);
      plugin.asks.delete(num);
      res(answer);
    };

    const timer = setTimeout(() => settle({ error: `no answer in ${ROUTE_MS / 1000} s` }), ROUTE_MS);

    plugin.asks.set(num, { settle });
    if (!plugin.child) return settle({ error: 'its process ended' });
    tell(plugin, { t: 'route', n: num, request });
  });
}
