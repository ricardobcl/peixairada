// Plugins (2026-11-27): code the board loads from the folders the setup file names, for what has no place in its own
// repo — a workplace's tools, kept in a private repo of their own. A plugin is a folder with a `plugin.json` — {name,
// api, version?, description?, server?, page?, css?} —; a folder without one holds plugins one level down (a repo of
// several). Its server module's `start(ctx)` is handed the narrow context of lib/pluginhost.mjs and nothing else of the
// board's; its page script runs after the page's own and registers through `window.peix.ext` (public/js/plugins.js);
// its CSS follows the page's. Every folder and file it loads is this user's and no one else's to write.
// **The setup file's `plugins` is the list** (2026-12-19): each a folder, or one cloned from GitHub into the state folder
// (server/plugin-sources.mjs), on or off, written by Settings › Plugins only once the Mac's own dialog said yes, or by
// hand. It is followed live: a plugin turned on, installed, updated or edited in the file starts at once and one off
// or gone ends (syncPlugins); its page part comes with the page's next load. A folder's may be watched while you build
// it: a file saved there starts it again and reloads every page.
// **Its server part runs in a process of its own** (2026-12-02; lib/pluginhost.mjs, its head the channel's words): this one
// imports none of it. One that fails — its manifest, its import or start (PLUGIN_START_MS for both), a throw nobody
// caught, its thread held past PLUGIN_BEATS beats — is ended, said in Settings › Plugins and in the log, and the board
// goes on without it. One that crashed, or was slow to start, is started again by itself (2026-12-21, retrySoon): three
// times in ten minutes, each later than the one before; then, or at once for what its own code or manifest refused, it
// is off till it is started again by hand.
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, watch } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { readPage } from '../lib/page.mjs';
import { linuxPage } from '../lib/page-linux.mjs';
import { apiWhy, PLUGIN_API, PLUGIN_API_MIN } from '../lib/plugin-range.mjs';
import { IS_LINUX } from '../lib/platform.mjs';
import { execFileP, inClaudeDir, ROOT, STATE_FILE } from './env.mjs';
import { findBin } from './bins.mjs';
import { booted as boardBooted, json, jsonBody } from './http.mjs';
import { summary } from './sessions.mjs';
import { kubeOnly, kubeSays } from './keep/kube.mjs';
import { privateDir } from './key.mjs';
import { nativeNotify } from './notify.mjs';
import { byYouAlone } from './plugin-git.mjs';
import { linesOnce } from './plugin-lines.mjs';
import { setUseTool, toolSaid, toolsOf, toolsOnly } from './plugin-tools.mjs';
import { askReader, endReader } from './plugin-reader.mjs';
import { boardConfig, expandHome, setup, tildePath } from './setup.mjs';
import { loginEnv } from './shell-env.mjs';
import { broadcast, overhear, schedulePush } from './sse.mjs';
import { held } from './stalls.mjs';
import { mergedAtOf } from './prs/ledger.mjs';
import { ownWork } from './prs/ties.mjs';
import { mutedChats, notificationsOn, pluginAuto, pluginNews, sessions, snoozed } from './state.mjs';
import { launchersFor, launcherWhy } from './terminals/launchers.mjs';
import { typeTerm } from './terminals/socket.mjs';
import { spawnTerm } from './terminals/spawn.mjs';
import { cleanEnv, terms } from './terminals/terms.mjs';
import { forClaude } from './terminals/typable.mjs';
import { lastWords } from './transcript/whole.mjs';

export const PLUGIN_NAME = /^[a-z][a-z0-9-]{0,31}$/;
export const PLUGINS_MAX = 20; // entries in the setup's list
const HOST = join(ROOT, 'lib', 'pluginhost.mjs');
const START_MS = Number(process.env.PLUGIN_START_MS || 10_000); // its process, import and start, together, on a Mac still logging in: the boot waits no longer
const BEAT_MS = Number(process.env.PLUGIN_BEAT_MS || 5000);
const PLUGIN_BEATS = 3; // beats with no answer, and its process is ended
const ROUTE_MS = Number(process.env.PLUGIN_ROUTE_MS || 75_000); // a call's answer: a long read, such as a 60 s query, with room to say how it ended
const RETRY_MS = (process.env.PLUGIN_RETRY_MS ?? '2000,15000,60000').split(',').map(Number).filter(Boolean); // how long after each failure it is started again; none, never
const RETRY_WINDOW_MS = 10 * 60_000; // …so many times in this long, then no more
const STOP_MS = 2000; // a process asked to go, then ended
const WATCH_MS = Number(process.env.PLUGIN_WATCH_MS || 400); // a watched folder's saves, taken together
const WORDS_MAX = 200; // a batch of words: so many, or so long
const WORDS_LONG = 1 << 18;
const KEPT_WORDS = 120; // a chat's last words, kept for a plugin started after them: so many…
const KEPT_LONG = 1 << 16; // …or so long
const SLIPS_SAID = 3; // a page part's errors logged, per plugin and kind; the rest only counted
const SOCKS_DIR = join(dirname(STATE_FILE), 'xs'); // each plugin's own socket, short: macOS caps a socket's path at 104 bytes

export const plugins = []; // in the order the setup names them
let booted = false;

// ---- the setup's list -----------------------------------------------------------------------------------------------
const GH_REPO = /^[\w.-]{1,100}\/[\w.-]{1,100}$/;
const SUB_PATH = /^(?!.*(?:^|\/)\.\.?(?:\/|$))[\w.@ -]{1,100}(?:\/[\w.@ -]{1,100}){0,7}$/;
const GIT_REF = /^(?!-)(?!.*\.\.)[\w./-]{1,100}$/;
const SHA = /^[0-9a-f]{40}$/;

/** @typedef {{dir: string, off?: boolean, without?: string[], watch?: boolean, github?: string, clone?: string, path?: string, ref?: string,
 *    commit?: string, prev?: string, keys?: string, held?: string}} PluginEntry */

/** An entry of the setup's `plugins`, as read: a folder (a path, `~/…` too, or {dir}), on unless `off`, but for the
 *  plugins of it `without` names, watched with `watch`; one from GitHub says where — `github` (owner/repo), `path` in it, `ref` —, its clone, the commit it is at,
 *  the one before, `keys`, the commit whose list of keys its updates must be signed by one of, and `held`, the one you
 *  went back from. Anything else is dropped. */
export function cleanPluginEntry(entry) {
  const raw = typeof entry === 'string' ? { dir: entry } : entry;

  if (!raw || typeof raw !== 'object' || typeof raw.dir !== 'string' || !raw.dir.trim()) return null;
  const out = { dir: resolve(expandHome(raw.dir)) };

  if (raw.off === true) out.off = true;

  const without = (Array.isArray(raw.without) ? raw.without : []).filter(
    name => typeof name === 'string' && PLUGIN_NAME.test(name),
  );

  if (without.length) out.without = [...new Set(without)].slice(0, 100);

  if (typeof raw.github === 'string' && GH_REPO.test(raw.github) && typeof raw.clone === 'string') {
    out.github = raw.github;
    out.clone = resolve(expandHome(raw.clone));
    if (typeof raw.path === 'string' && SUB_PATH.test(raw.path)) out.path = raw.path;
    if (typeof raw.ref === 'string' && GIT_REF.test(raw.ref)) out.ref = raw.ref;
    if (typeof raw.commit === 'string' && SHA.test(raw.commit)) out.commit = raw.commit;
    if (typeof raw.prev === 'string' && SHA.test(raw.prev)) out.prev = raw.prev;
    if (typeof raw.keys === 'string' && SHA.test(raw.keys)) out.keys = raw.keys;
    if (typeof raw.held === 'string' && SHA.test(raw.held)) out.held = raw.held;
  } else if (raw.watch === true) out.watch = true; // a folder's alone: a clone changes by an update

  return out;
}

/** An entry as the file keeps it: a bare folder as its path, the rest with their homes as `~`. */
export const savedEntry = entry =>
  Object.keys(entry).length === 1
    ? tildePath(entry.dir)
    : { ...entry, dir: tildePath(entry.dir), ...(entry.clone ? { clone: tildePath(entry.clone) } : {}) };

/** The setup's list.
 *  @returns {PluginEntry[]} */
export const pluginEntries = () => (Array.isArray(setup.plugins) ? setup.plugins : []);

/** An entry's id, as Settings › Plugins names it: its source. */
export const entryId = entry => (entry.github ? `gh:${entry.github}${entry.path ? `/${entry.path}` : ''}` : entry.dir);

// ---- loading --------------------------------------------------------------------------------------------------------
/** `path` this user's and no one else's to write — or why not. */
export function ownWhy(path) {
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

/** The plugin folders under one: itself when it has a plugin.json, else its folders that do. */
export function pluginFolders(dir) {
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
function partFile(dir, field, value) {
  if (value == null) return null;
  if (typeof value !== 'string' || !value) throw new Error(`plugin.json: ${field} is not a file name`);
  const file = resolve(dir, value);

  if (!file.startsWith(`${dir}/`)) throw new Error(`plugin.json: ${field} is outside its folder`);
  const why = ownWhy(file);

  if (why) throw new Error(why);
  return file;
}

/** A plugin folder's manifest, read and checked: what it is and the files it runs — or a throw that says why. */
export function readManifest(dir) {
  const why = ownWhy(dir) || ownWhy(join(dir, 'plugin.json')); // the folder too: one others can write to is theirs

  if (why) throw new Error(why);
  const manifest = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'));

  if (!manifest || typeof manifest !== 'object') throw new Error('plugin.json is not an object');
  if (!PLUGIN_NAME.test(manifest.name || '')) throw new Error('plugin.json: name must be a-z, 0-9 and -');

  const out = {
    name: manifest.name,
    version: typeof manifest.version === 'string' ? manifest.version.slice(0, 40) : null,
    description: typeof manifest.description === 'string' ? manifest.description.slice(0, 200) : null,
    api: manifest.api ?? null,
  };

  const unfit = apiWhy(manifest.api);

  if (unfit) throw Object.assign(new Error(unfit), { manifest: out });

  return {
    ...out,
    server: partFile(dir, 'server', manifest.server),
    page: partFile(dir, 'page', manifest.page),
    css: partFile(dir, 'css', manifest.css),
  };
}

const plainPlugin = (dir, entry) => ({
  name: null,
  dir,
  entry: entryId(entry),
  at: entry.commit || null, // the commit it was loaded at, for a GitHub one: another is another start
  version: null,
  description: null,
  ok: false,
  off: false, // switched off alone, its source on (the entry's `without`): read, never started
  error: null,
  errors: 0,
  slips: {},
  unsettled: false, // refused for its clone's commit (settleClones): looked at again at the next sync
  namesake: false, // …and for its name, another's: that one may be off or gone by then (2026-12-31)
  api: null, // the plugin API it asks for
  server: null,
  page: null,
  css: null,
  child: null, // its server's process, while it runs
  texts: false, // whether it reads the chats' words
  words: [], // …those it has not been sent
  busy: false, // …and a batch is out
  said: new Map(), // a chat → what its summary carries of it
  outs: new Map(), // a chat → where its PRs are out, as this plugin says it: {url: words} (ctx.out, API 13)
  asks: new Map(), // a request → what waits for its answer
  streams: new Set(), // what a page has open on its own socket (server/plugin-socket.mjs): a live screen, a log's tail
  setup: null, // its settings and the roots, as last told
  missed: 0,
  why: null,
  socket: null, // where its server part may serve its own HTTP (server/plugin-socket.mjs)
  gates: false, // whether it said what kubectl may change unasked (ctx.gate)
  tools: [], // the names of what it lends Claude (ctx.tool)
  follows: false, // whether it follows the chats (ctx.onChats)
  briefs: new Map(), // …a chat → what it was last told of it, as JSON
  owed: new Map(), // …and what it is owed: a chat → its brief, null for gone
  chatsTimer: null,
  tries: [], // when it was last started again by itself (retrySoon)
  retryAt: null, // …and when it will be
  retryTimer: null,
  press: 0, // when a button of one of its alerts was last pressed, 0 once a chat was started on it (startChat)
});

/** The name a folder's plugin gives itself, or null: whether it loads is readManifest's to say. */
function nameIn(dir) {
  try {
    const { name } = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'));

    return typeof name === 'string' ? name : null;
  } catch {
    return null;
  }
}

/** The plugins the setup names, as they should run: each on entry's folders, by folder and commit; `off` for one its
 *  entry is without. */
function wanted() {
  const out = [];

  for (const entry of pluginEntries()) {
    if (entry.off) continue;
    const why = unsettled.get(entry.clone);

    if (why) out.push({ dir: entry.dir, error: why, unsettled: true, entry });
    else {
      for (const folder of pluginFolders(entry.dir)) {
        const off = !folder.error && !!entry.without?.length && entry.without.includes(nameIn(folder.dir));

        out.push({ ...folder, off, entry });
      }
    }
  }

  return out;
}

const keyOf = (dir, at, off) => `${dir}@${at || ''}${off ? ' off' : ''}`;
const folderKey = folder => keyOf(folder.dir, folder.entry.commit, folder.off);
const pluginKey = plugin => keyOf(plugin.dir, plugin.at, plugin.off);

/** What one switched off is, for Settings: its manifest's words, whether or not it would load. */
function describe(plugin) {
  try {
    const { name, version, description, api } = readManifest(plugin.dir);

    Object.assign(plugin, { name, version, description, api });
  } catch (error) {
    Object.assign(plugin, error.manifest || { name: nameIn(plugin.dir) });
  }
}

/** One plugin's folder read and its server part started: resolved either way, its error said on it. */
async function startPlugin(plugin) {
  try {
    const manifest = readManifest(plugin.dir);

    if (plugins.some(other => other !== plugin && other.name === manifest.name && !other.error && !other.off)) {
      plugin.namesake = true;
      throw Object.assign(new Error(`another plugin is named ${manifest.name}`), { manifest });
    }

    Object.assign(plugin, manifest);
    if (plugin.server) await startHost(plugin, await hostEnv());
    plugin.ok = true;
    if (!plugin.gates) kubeSays(plugin.name, null); // a version of it that says no list any more
    toolsOnly(plugin.name, plugin.tools);

    console.log(
      `[peixairada] plugin ${plugin.name}${plugin.version ? ` ${plugin.version}` : ''} from ${tildePath(plugin.dir)}`,
    );

    if (plugin.texts) {
      hearKept(plugin).catch(error => console.error(`[peixairada] plugin ${plugin.name}: the chats' words:`, error));
    }
  } catch (thrown) {
    if (thrown?.manifest) Object.assign(plugin, thrown.manifest, { server: null, page: null, css: null });
    refuse(plugin, thrown);
    if (thrown?.again) retrySoon(plugin, plugin.error);
  }
}

/** A plugin that crashed or was slow to start, started again by itself in a while: a Mac still logging in, a throw once
 *  in a day. False when it has been, as often as RETRY_MS says in RETRY_WINDOW_MS: what fails each time is not mended by
 *  another start. */
function retrySoon(plugin, why) {
  const now = Date.now();

  plugin.tries = plugin.tries.filter(at => now - at < RETRY_WINDOW_MS);
  const wait = RETRY_MS[plugin.tries.length];

  plugin.error = plugin.tries.length && !wait ? `${why} — and again each time it was started` : why;
  if (!wait) return false;
  plugin.tries.push(now);
  plugin.retryAt = now + wait;

  plugin.retryTimer = setTimeout(() => {
    inTurn(async () => {
      if (!plugins.includes(plugin) || !plugin.retryAt) return; // off the list, or started by hand, while it waited its turn
      const { tries } = plugin;

      await startAgain(plugin, () => {
        plugin.tries = tries;
      });
    }).catch(error => console.error(`[peixairada] plugin ${plugin.name} not started again:`, error));
  }, wait);

  return true;
}

/** A plugin's process asked to go, and ended if it does not; nothing of it left standing. */
function stopPlugin(plugin, why = 'turned off') {
  const child = plugin.child;

  plugin.ok = false;
  plugin.child = null;
  plugin.texts = false;
  plugin.words = [];
  plugin.follows = false;
  plugin.briefs.clear();
  plugin.owed.clear();
  clearTimeout(plugin.chatsTimer);
  plugin.chatsTimer = null;
  clearTimeout(plugin.retryTimer);
  plugin.retryAt = null;
  for (const ask of plugin.asks.values()) ask.settle({ error: why });
  endReader(plugin);
  const chats = new Set([...plugin.said.keys(), ...plugin.outs.keys()]);

  plugin.said.clear();
  plugin.outs.clear();
  for (const id of chats) if (sessions.has(id)) schedulePush(sessions.get(id));
  if (plugin.socket) rmSync(plugin.socket, { force: true });
  plugin.socket = null;
  if (!child) return;

  if (child.connected) {
    child.disconnect();
  } // its host's end (lib/pluginhost.mjs)
  else endHost(child, 'SIGTERM');
  setTimeout(() => endHost(child, 'SIGKILL'), STOP_MS).unref();
}

/** A plugin's process ended by the board, and what it started with it: it leads a process group of its own (startHost's
 *  `detached`), and the group is signalled — only while the process is not yet reaped, when its pid, and so the group's
 *  id, cannot be anyone else's (what sameProcess checks of a registry's pid). A process the plugin put in a session of
 *  its own is in no group of its, and lives on. */
function endHost(child, signal) {
  if (child.exitCode !== null || child.signalCode !== null) return;

  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
    child.kill(signal); // no group of its: not started as its leader
  }
}

/** What a plugin's process left as it ended by itself — an exit of its own, an abort, out of memory: it is reaped, so
 *  endHost signals nothing, and what it had started would live on beside what its next start starts. The system gives a
 *  group's id to no process while the group has one in it; so what is there is the plugin's, unless none was left and
 *  the id is another's by now. Nothing is signalled where a process has the ended one's pid, or started before it did
 *  (`since`), as sameProcess asks of a registry's pid.
 *  @param {number} pid the ended process's, its group's id @param {number} since when it was started, in ms */
export async function endLeft(pid, since) {
  const there = () => {
    try {
      return process.kill(-pid, 0);
    } catch {
      return false; // no such group, or one of the dead alone: nothing to end
    }
  };

  if (!there()) return 0;
  const ps = findBin('ps', 'what an ended plugin leaves running stays');

  if (!ps) return 0;

  const { stdout } = await execFileP(ps, ['-axo', 'pid=,pgid=,stat=,lstart='], {
    env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' }, // lstart as procStarts reads it
    maxBuffer: 1 << 24,
    timeout: 5000,
  });

  const left = stdout
    .split('\n')
    .map(line => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\S.*?)\s*$/.exec(line))
    .filter(match => match && Number(match[2]) === pid && !match[3].startsWith('Z'));

  const from = (Math.floor(since / 1000) - (IS_LINUX ? 1 : 0)) * 1000; // its ps counts from a boot known to the second
  const its = match => Number(match[1]) !== pid && Date.parse(`${match[4]} UTC`) >= from;

  if (!left.length || !left.every(its) || !there()) return 0;
  process.kill(-pid, 'SIGKILL');
  return left.length;
}

// One thing at a time over the plugins (2026-12-21): a sync, a plugin started again, a clone moved with its entry
// (server/plugin-sources.mjs) — so no sync ever sees a clone at a commit its entry does not name yet.
let turns = Promise.resolve();

/** `work` once what was asked before it is done; what it throws is its caller's, and the next one's turn comes.
 *  @template T
 *  @param {() => T | Promise<T>} work
 *  @returns {Promise<T>} */
export function inTurn(work) {
  const turn = turns.then(work);

  turns = turn.then(
    () => {},
    () => {},
  );

  return turn;
}

// Your login shell's environment is read again for the next server part to start once the setup changed, or once one
// is started again by hand (shell-env.mjs) — not for each file a watched folder saves.
let envStale = true;

function hostEnv() {
  const env = loginEnv(envStale);

  envStale = false;
  return env;
}

// ---- a clone at the commit its entry names --------------------------------------------------------------------------
// The setup's list is what you said yes to; what runs is the clone's files. A board ended between a clone's move and the
// list's write, or a checkout made in the clone by hand, leaves the two apart: put back at a sync, before anything of it
// is read. One that cannot be — a file changed in it — is not run under a commit it is not at.
const unsettled = new Map(); // a clone → why it is not at its entry's commit

/** A detached HEAD read off the disk, no git run: what a clone of ours has. Null for a branch checked out in it. */
function headOf(clone) {
  try {
    const head = readFileSync(join(clone, '.git', 'HEAD'), 'utf8').trim();

    return SHA.test(head) ? head : null;
  } catch {
    return null; // no clone there: its folder's own error says so
  }
}

async function settleClones() {
  unsettled.clear();

  for (const entry of pluginEntries()) {
    if (entry.off || !entry.clone || !entry.commit || !existsSync(join(entry.clone, '.git'))) continue;
    if (headOf(entry.clone) === entry.commit) continue;
    const bin = findBin('git', 'a plugin’s clone cannot be put at its commit');

    if (!bin) continue; // nothing here can move it, nor say where it is

    const git = args =>
      execFileP(...byYouAlone(bin, ['-C', entry.clone, ...args]), { timeout: 60_000, env: cleanEnv() });

    try {
      const { stdout } = await git(['status', '--porcelain', '--untracked-files=no']);

      if (stdout.trim()) throw new Error('files are changed in it');
      await git(['checkout', '--quiet', '--detach', entry.commit]);

      console.log(
        `[peixairada] plugins: ${tildePath(entry.clone)} put back at ${entry.commit.slice(0, 7)}, its entry's`,
      );
    } catch (error) {
      const why = String(error?.stderr || error?.message || error)
        .trim()
        .split('\n')
        .pop();

      unsettled.set(entry.clone, `its clone is not at ${entry.commit.slice(0, 7)}, the commit you installed: ${why}`);
    }
  }
}

/** The plugins running as the setup's list says: those gone, off or at another commit ended, the new started — side by
 *  side, so the boot waits for all of them PLUGIN_SHELL_MS (your login shell read, shell-env.mjs) and START_MS at the
 *  most. One that failed stays as it is until its entry changes or it is started again by hand (restartPlugin). One
 *  sync at a time (inTurn), each clone put at its entry's commit first (settleClones). */
export function syncPlugins() {
  return inTurn(async () => {
    envStale = true;
    await settleClones();
    const want = wanted();
    const keys = new Set(want.map(folderKey));

    for (const plugin of [...plugins]) {
      if (keys.has(pluginKey(plugin)) && !plugin.unsettled && !plugin.namesake) continue;
      stopPlugin(plugin);
      plugins.splice(plugins.indexOf(plugin), 1);
    }

    const fresh = [];

    for (const folder of want) {
      if (plugins.some(plugin => pluginKey(plugin) === folderKey(folder))) continue;
      const plugin = { ...plainPlugin(folder.dir, folder.entry), unsettled: !!folder.unsettled, off: !!folder.off };

      plugins.push(plugin);
      if (folder.error) refuse(plugin, new Error(folder.error));
      else if (folder.off) describe(plugin);
      else fresh.push(plugin);
    }

    // in the setup's order, so Settings, the rail and the menus keep it
    const order = want.map(folderKey);

    plugins.sort((left, right) => order.indexOf(pluginKey(left)) - order.indexOf(pluginKey(right)));
    await Promise.all(fresh.map(startPlugin));
    // the clusters of a plugin switched off or gone; with one that could not be read, all stay as they were said
    const on = plugins.filter(plugin => !plugin.off);

    if (on.every(plugin => plugin.name)) kubeOnly(on.map(plugin => plugin.name));
    toolsOf(on.map(plugin => plugin.name));
    pushLaunched();
    watchFolders();
    if (plugins.some(plugin => plugin.child)) beatSoon();
    broadcast('plugins', pluginState());
  });
}

/** An entry's clone moved to another commit, in the turn that moved it: the plugins it leaves as they were (`names`,
 *  server/plugin-reach.mjs) are at it without another start. One that is not running starts again all the same. */
export function runsOn(entry, to, names) {
  for (const plugin of plugins) {
    if (plugin.ok && plugin.entry === entryId(entry) && names.includes(plugin.name)) plugin.at = to;
  }
}

/** At boot, once: while the transcripts are read, whose every word is kept meanwhile, so their text hooks see each. */
export async function loadPlugins() {
  boardBooted.promise.then(() => {
    trimmed = true;
    for (const list of kept.values()) keepLast(list);
  });

  await syncPlugins();
  booted = true;
}

/** A plugin started again: what it read of the chats handed to it again (replayWords); by hand (`afresh`), with your
 *  login shell read again. */
export function restartPlugin(dir, afresh = false) {
  if (plugins.some(plugin => plugin.dir === dir && plugin.unsettled)) return syncPlugins(); // its clone looked at again

  return inTurn(async () => {
    const plugin = plugins.find(candidate => candidate.dir === dir);

    if (!plugin || plugin.off) return;
    if (afresh) envStale = true;
    await startAgain(plugin);
  });
}

/** A plugin ended and started from nothing, in a turn of its caller's; `kept` puts back what is to outlive it. */
async function startAgain(plugin, kept = () => {}) {
  stopPlugin(plugin, 'started again');
  Object.assign(plugin, plainPlugin(plugin.dir, entryOf(plugin)));
  kept();
  await startPlugin(plugin);
  if (plugin.child) beatSoon();
  broadcast('plugins', pluginState());
}

const entryOf = plugin => pluginEntries().find(entry => entryId(entry) === plugin.entry) || { dir: plugin.dir };

function refuse(plugin, thrown) {
  plugin.ok = false;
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

// ---- a folder watched while you build it ----------------------------------------------------------------------------
const watchers = new Map(); // a folder → its watcher

/** The folders whose entries say `watch`, watched; the rest let go. A save there starts its plugins again and reloads
 *  every page (`pluginReload`). */
function watchFolders() {
  const want = new Set(
    pluginEntries()
      .filter(entry => entry.watch && !entry.off && !entry.github)
      .map(entry => entry.dir),
  );

  for (const [dir, watcher] of watchers) {
    if (want.has(dir)) continue;
    watcher.close();
    watchers.delete(dir);
  }

  for (const dir of want) {
    if (watchers.has(dir)) continue;
    let timer = null;

    try {
      const watcher = watch(dir, { recursive: true }, (event, file) => {
        if (
          String(file || '')
            .split('/')
            .some(part => part.startsWith('.') || part === 'node_modules')
        ) {
          return;
        }

        clearTimeout(timer);
        timer = setTimeout(() => saved(dir), WATCH_MS);
      });

      watcher.on('error', error => console.error(`[peixairada] plugin watch ${tildePath(dir)}: ${error.message}`));
      watchers.set(dir, watcher);
    } catch (error) {
      console.error(`[peixairada] plugin watch ${tildePath(dir)}: ${error.message}`);
    }
  }
}

async function saved(dir) {
  for (const plugin of plugins.filter(candidate => candidate.dir === dir || candidate.dir.startsWith(`${dir}/`))) {
    await restartPlugin(plugin.dir);
  }

  broadcast('pluginReload', { dir: tildePath(dir) });
}

// ---- its server's process (lib/pluginhost.mjs) ----------------------------------------------------------------------
/** A plugin's server part started: resolved once it is up, a throw when it is not — and then its process is gone.
 *  @param {Record<string, string>} env what it starts with (loginEnv)
 *  @returns {Promise<void>} */
function startHost(plugin, env) {
  return new Promise((up, down) => {
    const since = Date.now();

    const child = fork(HOST, [plugin.name], {
      cwd: plugin.dir,
      env, // your login shell's, none of the board's own configuration among it: its port and its key's folder
      detached: true, // the leader of a group of its own, so that what it starts ends with it (endHost)
      execArgv: [],
      serialization: 'json',
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });

    const built = pluginEntries().some(entry => entry.watch && entryId(entry) === plugin.entry); // each line wanted as it comes
    let started = false;
    let why = null;
    let threw = false; // its import or its start(ctx), in its own words: another start would say the same

    const timer = setTimeout(() => {
      why = `its start took over ${START_MS} ms`;
      endHost(child, 'SIGKILL');
      down(Object.assign(new Error(why), { again: true })); // now: the boot waits for no one's death
    }, START_MS);

    plugin.child = child;
    plugin.why = null;

    for (const { stream, say } of [
      { stream: child.stdout, say: console.log },
      { stream: child.stderr, say: console.error },
    ]) {
      const write = line => say(`[peixairada] ${plugin.name}: ${line}`);

      stream.on('error', () => {});
      createInterface({ input: stream }).on('line', built ? write : linesOnce(write));
    }

    const gone = (code, signal) => {
      clearTimeout(timer);
      const mine = plugin.child === child; // not, when it was stopped on purpose (stopPlugin)

      why ||= plugin.why || `its process ended (${signal || `code ${code}`})`;
      if (mine) plugin.child = null;
      if (!started) return down(Object.assign(new Error(why), { again: !threw }));
      if (mine) ended(plugin, why);
    };

    child.on('error', error => {
      why ||= error.message;
      if (!child.pid) gone(null, null); // never started: no exit follows
    });

    child.on('exit', (code, signal) => {
      endLeft(child.pid, since).then(
        count => {
          if (count) console.log(`[peixairada] plugin ${plugin.name}: ${count} of its processes ended after it`);
        },
        error => console.error(`[peixairada] plugin ${plugin.name}: what it left was not ended: ${error.message}`),
      );

      gone(code, signal);
    });

    child.on('message', (/** @type {any} */ message) => {
      if (message?.t === 'failed' || message?.t === 'died') {
        why ||= String(message.error).split('\n')[0];
        if (message.t === 'died') console.error(`[peixairada] plugin ${plugin.name}:`, message.error);
        else threw = true;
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
    plugin.socket = socketFor(plugin);

    tell(plugin, {
      t: 'init',
      dir: plugin.dir,
      file: plugin.server,
      api: PLUGIN_API,
      stateFile: join(dirname(STATE_FILE), 'plugins', `${plugin.name}.json`),
      dataDir: join(dirname(STATE_FILE), 'plugin-data', plugin.name),
      socket: plugin.socket,
      setup: setupFor(plugin),
    });
  });
}

/** Its own socket's path, the one before gone — null where the state folder's path is too long for one. */
function socketFor(plugin) {
  const path = join(SOCKS_DIR, `${plugin.name}.sock`);

  if (Buffer.byteLength(path) > 103) return null;
  privateDir(SOCKS_DIR);
  rmSync(path, { force: true });
  return path;
}

/** A plugin whose process ended after its start: nothing of it left standing, and started again by itself (retrySoon), or
 *  off till you do. */
function ended(plugin, why) {
  stopPlugin(plugin, why);
  const again = retrySoon(plugin, why);

  console.error(
    `[peixairada] plugin ${plugin.name} is off: ${why}${again ? ` — started again in ${Math.round((plugin.retryAt - Date.now()) / 1000)} s` : ''}`,
  );

  broadcast('plugins', pluginState());
}

const setupFor = plugin => ({
  config: setup.x?.[plugin.name] ?? {},
  roots: boardConfig().roots.map(root => ({ ...root })),
});

/** Its settings and the roots told to its process, if they changed since it was last told them. */
function sendSetup(plugin) {
  const now = setupFor(plugin);
  const key = JSON.stringify(now);

  if (key === plugin.setup) return;
  plugin.setup = key;
  plugin.child.send({ t: 'setup', setup: now }, () => {}); // a channel gone is the exit's to say
}

/** A message to its process, its settings first when they changed since the last one. */
function tell(plugin, message) {
  if (!plugin.child?.connected) return;
  sendSetup(plugin);
  plugin.child.send(message, () => {}); // a channel gone is the exit's to say
}

/** The setup changed — its file edited, or the board saved it —: each server part told its part of it and the roots at
 *  once (API 6), not with its next message, so its `config()` is current and its `onConfig` hears it. One whose part
 *  and roots are as they were is told nothing. */
export function pluginsSetup() {
  for (const plugin of plugins) if (plugin.child?.connected) sendSetup(plugin);
}

// What a plugin may ask of the board, over its `ctx`.
const CALLS = {
  // The board's PATH, then your login shell's: launchd's is bare, and what mise or Homebrew add is only a shell's, as
  // the plugin's own process has it (hostEnv)
  findBin: async (plugin, name) =>
    /^[\w.-]{1,64}$/.test(name)
      ? findBin(name, `the ${plugin.name} plugin wants it`, (await loginEnv()).PATH || '')
      : null,
  launchers: (plugin, cwd) => launchersFor(cwd),
  chat: (plugin, id) => (sessions.has(id) ? summary(sessions.get(id)) : null),
  // At once, with what is read so far: a plugin starts while the chats are read, and the boot waits for its start
  // (loadPlugins), so a start that waited for the boot would hold it for START_MS and be ended. Followed, the rest are
  // told once the boot has read them (chatsAll).
  chats: plugin => allBriefs(plugin),
  follow: plugin => {
    plugin.follows = true;
    overhear.add(chatsHeard);
    for (const brief of allBriefs(plugin)) plugin.briefs.set(brief.id, JSON.stringify(brief));

    boardBooted.promise
      .then(() => chatsAll(plugin))
      .catch(error => console.error(`[peixairada] plugin ${plugin.name}: its chats: ${error.message}`));

    return [...plugin.briefs.values()].map(text => JSON.parse(text));
  },
  startChat: (plugin, arg) => startChat(plugin, arg),
  reader: (plugin, arg) => askReader(plugin, arg, Math.max(1000, ROUTE_MS - 5000)),
};

// ---- a chat started by a server part (2026-12-20, API 5: ctx.startChat) ---------------------------------------------
// For an alert's button pressed with no page to start the chat: claude in a folder, its words typed once it is up and
// waiting on nothing — never sent, as the page's new-chat flow types them. A server part runs as you already (no
// sandbox), so this hands it nothing the Mac would not; what it borrows is the board's drawer — words in a prompt you
// read as the board's, a ⏎ away — and a claude a call. So it is bounded: only in answer to a press of one of its own
// alerts, within PRESS_MS, one chat a press (a second call is refused, as the page's one press makes one chat); in a
// folder that is there, under one of the setup's roots and not in CLAUDE_DIR (no clone, no agent, no first prompt);
// the words typable text (typable.mjs), START_TEXT_MAX at most, typed through the drawer's own guard (typeTerm: never
// while it asks). Its claude given START_UP_MS to come up, inside a call's ROUTE_MS; then the chat stands with nothing
// typed, and the answer says so.
// `task` (API 6): through one of the folder's launchers, as the page's new chat starts one — what such a task sets up
// (a cluster's credentials) is what the work wants — on the new-chat route's own terms (launcherWhy: a task its
// Taskfile lists, which it lists only where Claude Code trusts the folder; no name task would read as an option).
const PRESS_MS = 60_000;
const START_TEXT_MAX = 4000;
const START_UP_MS = 60_000;

/** Whether `dir` is a folder under one of the setup's roots, as the disk has it (links followed). */
function underRoot(dir) {
  let real;

  try {
    real = realpathSync(dir);
    if (!statSync(real).isDirectory()) return false;
  } catch {
    return false; // not there: no folder of the setup's
  }

  return (boardConfig().roots || []).some(root => {
    try {
      const top = realpathSync(root.dir);

      return real === top || real.startsWith(`${top}/`);
    } catch {
      return false; // a root not on this Mac holds nothing
    }
  });
}

const ONCE_A_PRESS = 'startChat: only in answer to a press of one of its alerts, once a press';

async function startChat(plugin, arg) {
  const cwd = typeof arg?.cwd === 'string' ? resolve(expandHome(arg.cwd)) : '';
  const text = typeof arg?.text === 'string' ? arg.text : '';
  const task = typeof arg?.task === 'string' && arg.task ? arg.task : null;
  const press = plugin.press;

  if (!press || Date.now() - press > PRESS_MS) throw new Error(ONCE_A_PRESS);

  if (!cwd || !underRoot(cwd) || inClaudeDir(cwd)) {
    throw new Error(`startChat: ${cwd ? tildePath(cwd) : 'no folder'} is no folder under the setup's roots`);
  }

  if (text.length > START_TEXT_MAX) {
    throw new Error(`startChat: ${text.length} characters to type, ${START_TEXT_MAX} at most`);
  }

  const notLaunched = task && (await launcherWhy(cwd, task));

  if (notLaunched) throw new Error(`startChat: ${notLaunched}`);
  if (plugin.press !== press) throw new Error(ONCE_A_PRESS); // another call took the press while the launchers were asked
  plugin.press = 0; // one press, one chat
  const started = await spawnTerm({ cwd, task });

  if (started.code !== 201 || !('terminal' in started)) {
    throw new Error(`startChat: ${started.error || 'its claude did not start'}`);
  }

  const id = started.terminal.id;
  const words = forClaude(text);
  const until = Date.now() + START_UP_MS;
  let term = terms.get(id);

  while (Date.now() < until && !(term?.sessionId && sessions.get(term.sessionId)?.alive)) {
    if (term?.exited != null) break;
    await new Promise(resolveWait => setTimeout(resolveWait, 300));
    term = terms.get(id);
  }

  const sessionId = term?.sessionId || null;

  console.log(
    `[peixairada] plugin ${plugin.name}: a chat started in ${tildePath(cwd)}${task ? ` by task ${task}` : ''} on a press of its alert`,
  );

  if (!sessionId) return { terminal: id, sessionId, typed: false, why: 'its claude did not come up in time' };
  if (!words.trim()) return { terminal: id, sessionId, typed: false, why: null };

  for (;;) {
    await new Promise(resolveWait => setTimeout(resolveWait, 400)); // its prompt drawn before the words come
    const why = term.exited === null ? await typeTerm(term, words, false) : 'its claude has ended';

    if (!why) return { terminal: id, sessionId, typed: true, why: null };
    if (Date.now() >= until) return { terminal: id, sessionId, typed: false, why };
  }
}

// ---- the chats, for a server part (2026-12-20, API 4: ctx.chats, ctx.onChats) ----------------------------------------
// What the page's handle gives of a chat, less every word of its transcript: where it is, what it is called, how it
// stands, its PRs and tickets, what this plugin's summary says of it. Followed, a change is told within CHATS_MS, a
// chat gone too; only what changed.
const CHATS_MS = 500;

/** A chat as a server part is told it, from its summary: no prompt, no reply, nothing of the transcript but its title. */
const briefOf = (plugin, said) => ({
  id: said.id,
  cwd: said.cwd || null,
  project: said.project || null,
  branch: said.gitBranch || null,
  title: said.title || '',
  status: said.status || 'unknown',
  asking: !!said.ask || said.status === 'waiting',
  alive: !!said.alive,
  done: !!said.done,
  muted: !!said.muted,
  snoozed: !!said.snooze,
  lastActivity: said.lastActivity || null,
  prs: (said.prs || []).map(pr => pr.url).filter(url => typeof url === 'string'),
  // …and of those, its own work (2026-12-28, API 13): the repo as GitHub names it, how each stands, when it was merged
  own: ownWork(said.prs || []).map(({ url, state }) => ({
    url,
    repo: /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\//.exec(url)?.[1] ?? '',
    state: state === 'draft' ? 'open' : (state ?? null),
    mergedAt: state === 'merged' ? mergedAtOf(url) : null,
  })),
  tickets: (said.tickets || []).map(ticket => ticket.key).filter(Boolean),
  x: said.x?.[plugin.name] ?? null,
});

const shownChat = said => !said.removed;

function allBriefs(plugin) {
  return [...sessions.values()]
    .map(session => summary(session))
    .filter(shownChat)
    .map(said => briefOf(plugin, said));
}

/** A chat's summary, as the pages are told it: owed to each plugin that follows, if what it is told changed. */
function chatsHeard(event, said) {
  if (event !== 'session' || !said?.id) return;

  for (const plugin of plugins) {
    if (!plugin.follows) continue;
    const brief = shownChat(said) ? briefOf(plugin, said) : null;

    if ((brief ? JSON.stringify(brief) : null) === (plugin.briefs.get(said.id) ?? null)) {
      plugin.owed.delete(said.id); // back as it was told, before the change in between went out
      continue;
    }

    plugin.owed.set(said.id, brief);
    chatsSoon(plugin);
  }
}

/** Every chat against what a follower was told: what the boot read after it began to follow, owed. */
function chatsAll(plugin) {
  if (!plugin.follows) return;

  for (const brief of allBriefs(plugin)) {
    if (JSON.stringify(brief) === plugin.briefs.get(brief.id)) {
      plugin.owed.delete(brief.id);
      continue;
    }

    plugin.owed.set(brief.id, brief);
    chatsSoon(plugin);
  }

  chatsGone(plugin);
}

/** Chats gone from the board, owed as gone: looked for on the beat. */
function chatsGone(plugin) {
  for (const id of plugin.briefs.keys()) {
    if (!sessions.has(id) && !plugin.owed.has(id)) {
      plugin.owed.set(id, null);
      chatsSoon(plugin);
    }
  }
}

function chatsSoon(plugin) {
  plugin.chatsTimer ||= setTimeout(() => {
    plugin.chatsTimer = null;
    if (!plugin.follows || !plugin.owed.size) return;
    const put = [];
    const gone = [];

    for (const [id, brief] of plugin.owed) {
      if (brief) {
        plugin.briefs.set(id, JSON.stringify(brief));
        put.push(brief);
      } else if (plugin.briefs.delete(id)) gone.push(id);
    }

    plugin.owed.clear();
    if (put.length || gone.length) tell(plugin, { t: 'chats', put, gone });
  }, CHATS_MS);
}

/** The chats of a launcher, said again: whether the board's gate is missed there goes by the rules there are (terms.mjs). */
function pushLaunched() {
  for (const { task, sessionId } of terms.values()) {
    if (task && sessions.has(sessionId)) schedulePush(sessions.get(sessionId));
  }
}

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

    case 'tell': // a chat's x.<name> set when the plugin says (ctx.tell, API 5), not from a batch of its words
      if (typeof message.id !== 'string' || !sessions.has(message.id)) return;
      if (message.value == null) plugin.said.delete(message.id);
      else plugin.said.set(message.id, message.value);
      return schedulePush(sessions.get(message.id));

    case 'gate': // what kubectl may change unasked (ctx.gate, API 13)
      plugin.gates = true;
      kubeSays(plugin.name, message.rules);
      return pushLaunched();

    case 'tool': // something it lends Claude (ctx.tool, API 13)
      try {
        toolSaid(plugin.name, message.tool);
        plugin.tools.push(message.tool.name);
      } catch (error) {
        slip(plugin, 'tool', error.message);
      }

      return;

    case 'out': // where a chat's PRs are out (ctx.out, API 13): for the board to say after a PR's name
      if (typeof message.id !== 'string' || !sessions.has(message.id)) return;
      if (message.said) plugin.outs.set(message.id, message.said);
      else plugin.outs.delete(message.id);
      return schedulePush(sessions.get(message.id));

    case 'answer': {
      const ask = plugin.asks.get(message.n);

      return ask?.settle(message);
    }

    case 'event':
      return broadcast('x', { plugin: plugin.name, event: String(message.event), data: message.data });
    case 'alert':
      return pluginAlert(plugin, message.alert);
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

const ALERT_ID = /^[\w.:-]{1,64}$/;
const ALERT_ARG = 2000; // characters of what a banner hands the place it opens
const ALERT_TAB = /^(?:[a-z][a-z0-9-]{0,31}:)?[a-z][a-z0-9-]{0,31}$/; // a tab kind, its own or `<plugin>:<kind>`

/** What a click on a plugin's banner opens (2026-12-20, API 4): one of its places, or a tab on its chat; else nothing,
 *  and the click opens its chat, as before. */
function alertOpen(given, chat) {
  if (!given || typeof given !== 'object') return null;

  if (typeof given.place === 'string' && PLUGIN_NAME.test(given.place)) {
    // …with something in hand for its `open` (2026-12-22, API 9): plain JSON and short, a banner's
    const arg = given.arg === undefined ? null : JSON.stringify(given.arg);

    return arg && arg.length <= ALERT_ARG ? { place: given.place, arg: JSON.parse(arg) } : { place: given.place };
  }

  if (chat && typeof given.tab === 'string' && ALERT_TAB.test(given.tab)) {
    return { tab: given.tab, arg: given.arg == null ? null : String(given.arg).slice(0, 200) };
  }

  return null;
}

/** A plugin's notification (2026-12-19), said to every page as the board's alerts are, quiet when they are off or its
 *  chat is muted or snoozed: its words plain and short, three buttons at most, each by an id of its own. */
function pluginAlert(plugin, given) {
  if (!given || typeof given !== 'object' || !given.title) {
    return slip(plugin, 'alert', new Error('an alert wants a title'));
  }

  const chat = typeof given.chat === 'string' && sessions.has(given.chat) ? given.chat : '';
  const session = chat && sessions.get(chat);

  const actions = (Array.isArray(given.actions) ? given.actions : [])
    .filter(act => act && ALERT_ID.test(String(act.id)) && act.title)
    .slice(0, 3)
    .map(act => ({ id: String(act.id), title: String(act.title).slice(0, 32) }));

  const evt = {
    kind: 'plugin',
    plugin: plugin.name,
    id: ALERT_ID.test(String(given.id)) ? String(given.id) : String(Date.now()),
    heading: String(given.title).slice(0, 120),
    title: session ? session.title || '' : '',
    snippet: String(given.body || '').slice(0, 400),
    sessionId: chat,
    actions,
    open: alertOpen(given.open, chat),
    ts: new Date().toISOString(),
    quiet: !notificationsOn || !!(chat && (mutedChats[chat] || snoozed[chat])),
  };

  broadcast('alert', evt);
  if (!evt.quiet) nativeNotify(evt.heading, evt.title, evt.snippet, evt.sessionId);
}

/** A button of a plugin's alert pressed, on a banner or a page: told to its server part. */
export function alertPressed(name, id, action, chat) {
  const plugin = plugins.find(candidate => candidate.ok && candidate.name === name);

  if (!plugin?.child) return false;
  plugin.press = Date.now(); // what lets its server part start one chat (startChat)
  tell(plugin, { t: 'pressed', id: String(id), action: String(action), chat: typeof chat === 'string' ? chat : null });
  return true;
}

let beating = null;

const beatSoon = () => {
  beating ||= setInterval(beat, BEAT_MS);
};

/** Every plugin's process asked for a word: one that gave none for PLUGIN_BEATS beats holds its thread, and is ended. By
 *  beats, not by a clock: a board that slept or was busy itself counts one, and reads what waited before the next. */
function beat() {
  for (const plugin of plugins) {
    if (!plugin.child || !plugin.ok) continue;
    if (plugin.follows) chatsGone(plugin);

    if (plugin.missed >= PLUGIN_BEATS) {
      plugin.why = `it answered nothing for ${Math.round((PLUGIN_BEATS * BEAT_MS) / 1000)} s`;
      endHost(plugin.child, 'SIGKILL');
      continue;
    }

    plugin.missed++;
    tell(plugin, { t: 'ping' });
  }
}

// ---- the chats' words -----------------------------------------------------------------------------------------------
const kept = new Map(); // a chat → its last words, [text, ts, by], for a plugin started after them
let trimmed = false; // …only the last: not before the boot is over, as its plugins come up while the chats are read
let missed = false; // …let go with no plugin named: read again for the first there is (readBack)
let back = Promise.resolve(); // …that reading, once there was one

/** Every word of a chat's, to the plugins that read them (beside noteTickets): from the transcript's fold. A null text
 *  is the chat read whole again, whatever was in it (indexFile). With a plugin named, a chat's last words are kept too,
 *  for one that starts later (replayWords); with none they are not, some 23 MB of them on a board of 318 chats. */
export function noteText(session, text, ts, by) {
  if (session.heldWords) {
    session.heldWords.push([text, ts, by]);
    return;
  } // a transcript being read: told together at its end (settleRead), after the word that it was read again

  if (session.aside) return; // words they have had (transcript/whole.mjs)

  if (!pluginEntries().length) {
    missed = true;
    kept.clear();
    return;
  }

  if (text === null) kept.delete(session.id);
  else {
    const list = kept.get(session.id) || [];

    list.push([text, ts, by]);
    if (trimmed) keepLast(list);
    kept.set(session.id, list);
  }

  for (const plugin of plugins) {
    if (!plugin.texts) continue;
    plugin.words.push([session.id, session.gen, text, ts, by]);
    if (plugin.words.length === 1 && !plugin.busy) setImmediate(sendWords, plugin);
  }
}

/** Those of a chat's words there is room for: the last. */
function keepLast(list) {
  let long = list.reduce((sum, [said]) => sum + said.length, 0);

  while (list.length > KEPT_WORDS || (long > KEPT_LONG && list.length > 1)) long -= list.shift()[0].length;
}

/** The chats' last words read again, a chat a turn: what the board let go while its setup named no plugin, for the first
 *  one added, whose cards said nothing till each chat spoke again or the board restarted (2026-12-26). */
async function readBack() {
  for (const id of [...sessions.keys()]) {
    const session = sessions.get(id);

    if (!session?.file) continue; // gone meanwhile, or no transcript yet

    try {
      const list = held("a chat's last words, for a plugin", () => lastWords(session));

      keepLast(list);
      kept.set(id, list);
    } catch (error) {
      console.error(`[peixairada] ${session.file}: its last words, for a plugin: ${error.message}`);
    }

    await new Promise(resolve => setImmediate(resolve));
  }
}

/** A plugin that comes up is told what was said before it. */
async function hearKept(plugin) {
  if (missed) {
    missed = false;
    back = readBack();
  }

  await back;
  if (plugin.texts) replayWords(plugin); // off again meanwhile: nothing to tell
}

/** Each chat's last words, as if it had been there. */
function replayWords(plugin) {
  for (const [id, list] of kept) {
    const session = sessions.get(id);

    if (!session) continue;
    plugin.words.push([id, session.gen, null], ...list.map(([text, ts, by]) => [id, session.gen, text, ts, by]));
  }

  sendWords(plugin);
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

/** Where a chat's PRs are out, as the plugins say, `{url: words}`, or null: of two that say it of one PR, the first. */
export function outSummary(session) {
  let out = null;

  for (const plugin of plugins) {
    const said = plugin.outs.get(session.id);

    if (said) out = { ...said, ...out };
  }

  return out;
}

// ---- what Settings › Plugins says -----------------------------------------------------------------------------------
const API_RANGE = `${PLUGIN_API_MIN}-${PLUGIN_API}`;

/** What was found past an entry's commit (server/plugin-updates.mjs), said of the commit it is at: kept over a restart,
 *  so by a board that may have had other APIs, or for an entry moved since. */
export const newsOf = entry => {
  const news = pluginNews[entryId(entry)];

  return news && news.from === entry.commit && news.apis === API_RANGE ? news : null;
};

/** …and kept, for the entry as it was looked at. */
export function noteNews(entry, news) {
  pluginNews[entryId(entry)] = { from: entry.commit, apis: API_RANGE, ...news };
}

export const pluginWaits = new Map(); // an entry → what its update, taken by itself, waits for (server/plugin-auto.mjs)
let asking = null; // what the Mac's dialog asks now

export const setAsking = value => {
  asking = value;
};

/** The setup's list and what runs of each: Settings › Plugins, the snapshot's `plugins`. */
export const pluginState = () => ({
  api: PLUGIN_API,
  apiMin: PLUGIN_API_MIN,
  asking,
  auto: pluginAuto,
  entries: pluginEntries().map(entry => ({
    id: entryId(entry),
    kind: entry.github ? 'github' : 'folder',
    source: entry.github
      ? `${entry.github}${entry.path ? `/${entry.path}` : ''}${entry.ref ? `@${entry.ref}` : ''}`
      : tildePath(entry.dir),
    dir: tildePath(entry.dir),
    off: !!entry.off,
    watch: !!entry.watch,
    commit: entry.commit || null,
    prev: entry.prev || null,
    news: newsOf(entry),
    waits: pluginWaits.get(entryId(entry)) || null,
    plugins: plugins
      .filter(plugin => plugin.entry === entryId(entry))
      .map(plugin => ({
        name: plugin.name,
        dir: tildePath(plugin.dir),
        version: plugin.version,
        description: plugin.description,
        ok: plugin.ok,
        off: plugin.off,
        error: plugin.error,
        errors: plugin.errors,
        retryAt: plugin.retryAt,
        pid: plugin.child?.pid ?? null,
        server: !!plugin.server,
        page: !!plugin.page,
        css: !!plugin.css,
        stamp: plugin.ok ? partsStamp(plugin) : '',
      })),
  })),
});

export const sayPlugins = () => broadcast('plugins', pluginState());

/** The plugins running here that a board with this range of APIs would leave out: its updater says so before it is
 *  taken (server/update.mjs). */
export const leftOutBy = range =>
  plugins.filter(plugin => plugin.ok && apiWhy(plugin.api, range)).map(plugin => plugin.name);

/** The setup file was read again: its list followed. */
export function pluginsHeard() {
  if (booted) syncPlugins();
}

// ---- the page: the board's, then each plugin's CSS and script -------------------------------------------------------
// Put in as the page is served, read again only when a file changed (as lib/page.mjs does the page's parts); each script
// its own inline block — hashed into the page's policy as the rest are (pageCsp) — after the page's, so a plugin that
// throws stops at its own block. A part that would end its block early is not put in, and said. The page is told which
// plugins' parts it was served with (`peix-plugins`), so Settings says which want a reload.
const BAD_PART = { css: /<\/style/i, page: /<\/script/i };
const texts = new Map(); // a file → {stamp, text}

const stampOf = file => {
  try {
    const st = statSync(file);

    return `${st.ino}:${st.size}:${st.mtimeMs}`;
  } catch {
    return 'gone';
  }
};

/** A part's text, read again only when its file changed; null for one that cannot be put in. */
function partText(plugin, kind) {
  const file = plugin[kind];
  const stamp = stampOf(file);
  const memo = texts.get(file);

  if (memo?.stamp === stamp) return memo.text;
  let text;

  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    slip(plugin, kind, error);
    text = null;
  }

  if (text !== null && BAD_PART[kind].test(text)) {
    slip(plugin, kind, new Error(`its ${kind} closes its own block — left out`));
    text = null;
  }

  texts.set(file, { stamp, text });
  return text;
}

/** What a plugin's page parts are now, in a word: another one wants a reload. */
function partsStamp(plugin) {
  if (!plugin.page && !plugin.css) return '';
  const hash = createHash('sha1');

  for (const kind of ['css', 'page']) if (plugin[kind]) hash.update(`${kind}\0${partText(plugin, kind) ?? ''}\0`);
  return hash.digest('hex').slice(0, 12);
}

// BOARD_OS: the system the page speaks to, this one unless a test says another
const PAGE_OS = process.env.BOARD_OS || process.platform;
const linux = { of: null, html: '' }; // the page last rewritten, and as what

/** The board's own page, its keys and words this system's. */
function ownPage() {
  const html = readPage();

  if (PAGE_OS !== 'linux') return html;
  if (linux.of !== html) Object.assign(linux, { of: html, html: linuxPage(html) });
  return linux.html;
}

/** The page as it is served: the board's own, then the plugins'. */
export function boardPage() {
  const html = ownPage();
  const live = plugins.filter(plugin => plugin.ok && (plugin.page || plugin.css));
  const head = html.indexOf('</head>');
  const body = html.lastIndexOf('</body>');

  if (!live.length || head < 0 || body < 0) return html;
  let css = '';
  let js = '';

  for (const plugin of live) {
    const style = plugin.css && partText(plugin, 'css');
    const script = plugin.page && partText(plugin, 'page');

    if (style) css += `<style data-plugin="${plugin.name}">\n${style}\n</style>\n`;

    // named (2026-12-31), so that an error in it says whose it is: one in its syntax said a line of the board's page
    if (script) {
      js += `<script>\n// the ${plugin.name} plugin's page\n${script}\n//# sourceURL=${plugin.name}/page.js\n</script>\n`;
    }
  }

  const served = Object.fromEntries(live.map(plugin => [plugin.name, partsStamp(plugin)]));
  const meta = `<meta name="peix-plugins" content="${JSON.stringify(served).replaceAll('"', '&quot;')}">\n`;

  return `${html.slice(0, head)}${meta}${css}${html.slice(head, body)}${js}${html.slice(body)}`;
}

// ---- a request under /api/x/<name>/ ---------------------------------------------------------------------------------
/** Answered by that plugin's process: what was asked and the JSON with it, never the request itself nor the board's
 *  key. */
export async function pluginRoute(name, sub, req, res, url) {
  const plugin = plugins.find(candidate => candidate.ok && candidate.name === name);

  if (!plugin) return json(res, 404, { error: `no plugin ${name} running` });
  const none = { error: `the ${plugin.name} plugin has no ${sub}` };

  if (!plugin.server) return json(res, 404, none);
  const query = Object.fromEntries(url.searchParams);

  delete query.key;
  const body = req.method === 'GET' || req.method === 'HEAD' ? {} : await jsonBody(req);
  const answer = await askHost(plugin, { t: 'route', request: { method: req.method, path: sub, query, body } });

  if (answer.none) return json(res, 404, none);
  if (answer.error) return json(res, 500, { error: `the ${plugin.name} plugin: ${answer.error}` });
  json(res, answer.status, answer.body ?? null);
}

let lastAsk = 0;

// a tool of its, asked for or run (plugin-tools.mjs): what it throws is for Claude to read, and in no log
setUseTool(async (name, message) => {
  const plugin = plugins.find(candidate => candidate.ok && candidate.name === name);

  if (!plugin) {
    const due = plugins.some(candidate => candidate.name === name && candidate.retryAt);

    throw new Error(
      `the ${name} plugin is not running: ${due ? 'try again in a minute' : 'the user has to start it again in Settings › Plugins, so do not try it again'}`,
    );
  }

  const answer = await askHost(plugin, message);

  if (answer.error) throw new Error(answer.error);
  return answer.body;
});

function askHost(plugin, message) {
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
    tell(plugin, { ...message, n: num });
  });
}
