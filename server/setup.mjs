// The setup, the user's CONFIG_FILE (2026-09-28): roots, quick, projects, jira, slack, chat, lunch, colors, icon, loops, plugins and
// their settings (x) — read, shaped (cleanSetup), written, read again on a hand edit.
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { APP_ICONS, iconOf } from '../lib/app-icon.mjs';
import { autoOf, cleanAuto, cleanRule } from './auto.mjs';
import { CONFIG_FILE } from './env.mjs';
import { chatReset } from './chat.mjs';
import { cleanFish, fishOf } from './fish/model.mjs';
import { folderCache, isDir } from './folders.mjs';
import { jiraReset } from './jira.mjs';
import { cleanLunch, lunchSetupChanged } from './lunch.mjs';
import { sayLoops } from './loops/engine.mjs';
import { cleanLoops, cleanRules, DEFAULT_RULES } from './loops/model.mjs';
import { cleanPluginEntry, PLUGIN_NAME, PLUGINS_MAX, pluginsHeard, pluginsSetup, savedEntry } from './plugins.mjs';
import { slackReset } from './slack/switch.mjs';
import { broadcast } from './sse.mjs';
import { pinned, projects, sessions } from './state.mjs';
import { wearIcon } from './update.mjs';

// The board's setup — the settings' Setup (2026-09-28), see cleanSetup below. What was set and nothing else: a key never
// set is the default, worked out when asked (boardConfig). Kept in CONFIG_FILE.
export let setup = {};

export function setSetup(value) {
  setup = value;
  pluginsSetup(); // each server part's part of it, told at once
} // for the modules that write it: an import is read-only

// ---- the board's setup: CONFIG_FILE, the settings' Setup ------------------------------------------------------------
// What had been written into this file and the page for one Mac — the directory the repos live in and the GitHub org
// they come from, ⌥⌘O's folder, the short names and colours given by hand — is the settings' since the board went to
// colleagues (2026-09-28), and the server's, so the app and every browser agree: in CONFIG_FILE of its own. A key
// never set is the default: the roots are ORG_DIR / ORG's when either is in the environment (the tests', a server run
// by hand), else none — and the page asks, once (`ask`); no ⌥⌘O folder; no names or colours of the board's own. A
// root's org is what ＋ clone asks GitHub for — a root without one lists its folders and clones nothing.
export const ORG_NAME = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/; // GitHub's rule for an account's name
export const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/; // …and a repo's, as owner/name
export const expandHome = path => path.trim().replace(/^~(?=\/|$)/, homedir());

/**
 * The setup as the config file or a PUT hands it over, down to what the board uses. `strict` (a PUT) says what is wrong
 * instead of dropping it, and asks whether each root is a folder here; the file's are only shaped, so a folder
 * gone for a while (an unplugged disk) is not forgotten. Only the keys given come back: a PUT replaces those alone.
 * `toMake`: folders a PUT is to make (`create`), taken for there — made only once the whole of it holds (2026-11-27).
 */
export function cleanSetup(config, strict = false, toMake = new Set()) {
  const out = {};
  const fail = error => ({ setup: null, error });

  if (!config || typeof config !== 'object') {
    return strict ? fail('expected {roots?, quick?, projects?, jira?}') : { setup: out };
  }

  if ('roots' in config) {
    if (!Array.isArray(config.roots)) {
      if (strict) return fail('roots: expected a list of {dir, org}');
    } else {
      out.roots = [];

      for (const root of config.roots.slice(0, 20)) {
        const dir = typeof root?.dir === 'string' ? expandHome(root.dir) : '';
        const org = typeof root?.org === 'string' ? root.org.trim() : '';

        const bad = !dir.startsWith('/')
          ? `"${root?.dir ?? ''}" is not a path — /… or ~/…`
          : org && !ORG_NAME.test(org)
            ? `"${org}" is not a GitHub org`
            : strict && !isDir(dir) && !toMake.has(resolve(dir))
              ? `${dir} ${existsSync(dir) ? 'is a file, not a folder' : 'is not a folder here'}`
              : '';

        if (bad) {
          if (strict) return fail(bad);
          continue;
        }

        const at = resolve(dir);

        if (!out.roots.some(kept => kept.dir === at)) out.roots.push({ dir: at, org });
      }
    }
  }

  if ('quick' in config) {
    const quick = typeof config.quick === 'string' ? config.quick.trim() : '';

    if (quick.length > 200 || quick.includes('/')) {
      if (strict) return fail("quick: a project's name, not a path");
    } else out.quick = quick || null;
  }

  if ('projects' in config) {
    if (!config.projects || typeof config.projects !== 'object' || Array.isArray(config.projects)) {
      if (strict) return fail('projects: expected {name: {abbr?, color?}}');
    } else {
      out.projects = {};

      for (const [name, project] of Object.entries(config.projects).slice(0, 200)) {
        const abbr = typeof project?.abbr === 'string' ? project.abbr.trim() : '';
        const color = typeof project?.color === 'string' ? project.color.trim().toLowerCase() : '';

        const bad =
          !name.trim() || name.length > 200
            ? 'a project needs a name'
            : abbr.length > 6
              ? `${name}: a short name is 6 letters at most`
              : color && !/^#[0-9a-f]{6}$/.test(color)
                ? `${name}: a colour is #rrggbb`
                : '';

        if (bad) {
          if (strict) return fail(bad);
          continue;
        }

        if (abbr || color) out.projects[name] = { ...(abbr && { abbr }), ...(color && { color }) };
      }
    }
  }

  if ('jira' in config) {
    // the Jira Cloud site and your login there (2026-10-08) — the token is kept apart, never in this file
    const jira = config.jira;
    const site = jiraSite(jira?.site);
    const email = typeof jira?.email === 'string' ? jira.email.trim() : '';

    if (jira === null || (!site && !email && (!jira || typeof jira === 'object'))) out.jira = null;
    else if (!site) {
      if (strict) return fail(`"${jira?.site ?? ''}" is not a Jira site — https://acme.atlassian.net`);
    } else if (!/^[^\s"\\@]+@[^\s"\\@]+$/.test(email)) {
      if (strict) return fail(`"${email}" is not an email — the one you sign in to Jira with`);
    } else out.jira = { site, email };
  }

  if ('chat' in config) {
    // the chat's repo (2026-10-17): owner/name — or its address — or null, no chat
    const chat = config.chat;

    const repo =
      typeof chat?.repo === 'string'
        ? chat.repo
            .trim()
            .replace(/^(https?:\/\/)?github\.com\//i, '')
            .replace(/(\.git)?\/*$/, '')
        : '';

    if (chat === null || (chat && typeof chat === 'object' && !repo)) out.chat = null;
    else if (!REPO_RE.test(repo)) {
      if (strict) return fail(`"${chat?.repo ?? ''}" is not a GitHub repo — owner/name`);
    } else out.chat = { repo };
  }

  if ('lunch' in config) {
    // lunch (2026-10-18): when, which days, the places and where their menus are read — or null, none
    const lunch = config.lunch;

    if (lunch === null) out.lunch = null;
    else {
      const cleaned = cleanLunch(lunch);

      if (cleaned.error) {
        if (strict) return fail(`lunch: ${cleaned.error}`);
      } else out.lunch = cleaned.lunch;
    }
  }

  if ('colors' in config) {
    // the board's colours (2026-12-13): an accent and a ground over Graphite's, each #rrggbb, either left out for
    // Graphite's own — or null, none
    const colors = config.colors;

    if (colors === null) out.colors = null;
    else if (!colors || typeof colors !== 'object' || Array.isArray(colors)) {
      if (strict) return fail('colors: expected {accent, ground}');
    } else {
      const stray = Object.keys(colors).find(key => !COLOR_KEYS.includes(key));

      if (strict && stray !== undefined) return fail(`colors.${stray}: not one of ${COLOR_KEYS.join(', ')}`);
      const kept = {};

      for (const key of COLOR_KEYS) {
        if (colors[key] == null) continue;
        const hex = typeof colors[key] === 'string' ? colors[key].trim().toLowerCase() : '';

        if (/^#[0-9a-f]{6}$/.test(hex)) kept[key] = hex;
        else if (strict) return fail(`colors.${key}: a colour is #rrggbb`);
      }

      out.colors = Object.keys(kept).length ? kept : null;
    }
  }

  if ('icon' in config) {
    // the app's icon (2026-12-21): one of lib/app-icon.mjs's — or null, the first
    if (config.icon === null || APP_ICONS.includes(config.icon)) out.icon = config.icon;
    else if (strict) return fail(`icon: one of ${APP_ICONS.join(', ')}`);
  }

  if ('loops' in config) {
    // the board's loops (2026-12-14): a list of {name, when, do, land, …} (server/loops/model.mjs) — or null, the recipes'
    if (config.loops === null) out.loops = null;
    else {
      const cleaned = cleanLoops(config.loops, strict);

      if (cleaned.error) return fail(cleaned.error);
      out.loops = cleaned.loops;
    }
  }

  if ('prs' in config) {
    // PRs (2026-12-14): whether a reader is asked where the rules cannot place a PR on a chat (prs/opinion.mjs), and
    // which model reads — {opinion, model} — or null, never asked; `review` the skill a review pressed for in the PRs place
    // goes by (2026-12-22), none for the board's own few words
    const prs = config.prs;

    if (prs === null) out.prs = null;
    else if (!prs || typeof prs !== 'object' || Array.isArray(prs)) {
      if (strict) return fail('prs: expected {opinion, model, review}');
    } else {
      const model = typeof prs.model === 'string' ? prs.model.trim() : '';
      const review = typeof prs.review === 'string' ? prs.review.trim().replace(/^\//, '') : '';

      if (model && !/^[\w.[\]-]{1,60}$/.test(model)) {
        if (strict) return fail(`prs.model: "${model}" is not a model — haiku, sonnet`);
      } else if (review && !/^\w[\w:.-]{0,79}$/.test(review)) {
        if (strict) return fail(`prs.review: "${review}" is not a skill’s name`);
      } else out.prs = { opinion: prs.opinion === true, ...(model && { model }), ...(review && { review }) };
    }
  }

  if ('slack' in config) {
    // Slack (2026-12-24): {open: app | side, watch, cards} — where a link of it opens, whether the threads chats came
    // from are looked at for news (slack/watch.mjs), and whether the page draws its own cards over a chat's
    // (slack/cards.mjs) — or null, off: nothing of Slack is said or opened by the board
    const slack = config.slack;

    if (slack === null) out.slack = null;
    else if (!slack || typeof slack !== 'object' || Array.isArray(slack)) {
      if (strict) return fail('slack: expected {open, watch, cards}, or null');
    } else {
      out.slack = {
        open: slack.open === 'side' ? 'side' : 'app',
        watch: slack.watch === true,
        cards: slack.cards === true,
      };
    }
  }

  if ('fish' in config) {
    // the status bar's fish as an agent (2026-12-24): {prs, back}, which of its lines it says — or null, off
    const cleaned = cleanFish(config.fish);

    if (!cleaned.error) out.fish = cleaned.fish;
    else if (strict) return fail(cleaned.error);
  }

  if ('loopRules' in config) {
    // the limits every loop obeys (2026-12-14): paused, usageLine, quiet, perDay
    const cleaned = cleanRules(config.loopRules, strict);

    if (cleaned.error) return fail(cleaned.error);
    out.loopRules = cleaned.rules;
  }

  if ('auto' in config) {
    // what the board does by itself (2026-12-23, server/auto.mjs)
    const cleaned = cleanAuto(config.auto, strict);

    if (cleaned.error) return fail(cleaned.error);
    out.auto = cleaned.auto;
  }

  // The plugins (2026-11-27): the folders whose code the board loads — never a PUT's: what runs as this user is written
  // there by hand, or by Settings › Plugins once the Mac's own dialog said yes (server/plugin-sources.mjs). Each a path,
  // `~/…` too, or {dir, …} (cleanPluginEntry).
  if ('plugins' in config) {
    if (strict) return fail('plugins: not by a PUT — Settings › Plugins installs one, or the setup file by hand');

    out.plugins = (Array.isArray(config.plugins) ? config.plugins : [])
      .map(cleanPluginEntry)
      .filter(Boolean)
      .slice(0, PLUGINS_MAX);
  }

  // …and each plugin's own settings, `x.<name>`: an object each, the whole under 64 KB
  if ('x' in config) {
    const own = config.x;

    const fits =
      own &&
      typeof own === 'object' &&
      !Array.isArray(own) &&
      Object.entries(own).every(
        ([name, value]) => PLUGIN_NAME.test(name) && value && typeof value === 'object' && !Array.isArray(value),
      ) &&
      JSON.stringify(own).length <= 65_536;

    if (fits) out.x = own;
    else if (strict) return fail('x: expected {<plugin>: {…}}, 64 KB at most');
  }

  return { setup: out };
}

const COLOR_KEYS = ['accent', 'ground'];

// ---- what the board does not take of the file -------------------------------------------------------------------------
// The file is written by hand too, and a loop with a field amiss, a colour in three letters or a kind of a newer board's
// is dropped as it is read. It stays in the file (2026-12-26): a save writes the keys that changed and no other, and one
// that writes a list puts back what of it was not taken. Settings › Projects and the log say each, and why.
const LISTS = {
  roots: root => !cleanSetup({ roots: [root] }).setup.roots.length,
  loops: loop => !cleanLoops([loop]).loops.length,
  plugins: entry => !cleanPluginEntry(entry),
};

const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const listOf = value => (Array.isArray(value) ? value : []);
const whyNot = (key, value) => cleanSetup({ [key]: value }, true).error;
const badRule = rule => !!cleanRule(rule).error;

/** The keys to write, with what the file has in them that the board did not take. */
function withRefused(out, was) {
  for (const [key, bad] of Object.entries(LISTS)) {
    if (out[key]) out[key] = [...out[key], ...listOf(was[key]).filter(bad)];
  }

  for (const key of ['projects', 'auto']) {
    if (!out[key] || !plain(was[key])) continue;
    const taken = cleanSetup({ [key]: was[key] }).setup[key];
    const left = Object.entries(was[key]).filter(([name]) => !(name in taken) && !(name in out[key]));

    out[key] = { ...out[key], ...Object.fromEntries(left) };
  }

  const rules = listOf(was.auto?.always).filter(badRule);

  if (out.auto && rules.length) out.auto = { ...out.auto, always: [...listOf(out.auto.always), ...rules] };
  return out;
}

/** What of a file's setup is not taken, a line each: `{ key, why }`. */
function refusedIn(config) {
  const out = [];

  for (const [key, value] of Object.entries(config)) {
    if (key === 'plugins') {
      if (listOf(value).some(LISTS.plugins)) out.push({ key, why: 'an entry that is no folder’s path' });
    } else if (key in LISTS && Array.isArray(value)) {
      for (const one of value.filter(LISTS[key])) {
        out.push({ key, why: (whyNot(key, [one]) || 'not one the board takes').replace(/^loops: /, '') });
      }
    } else if (key === 'projects' && plain(value)) {
      for (const [name, project] of Object.entries(value)) {
        const why = whyNot(key, { [name]: project });

        if (why) out.push({ key, why });
      }
    } else {
      const why = value !== null && whyNot(key, value);

      if (why) out.push({ key, why });
    }
  }

  return out;
}

let refused = []; // of the file as last read or written

function sayRefused(config) {
  const was = new Set(refused.map(one => one.why));

  refused = refusedIn(config);

  for (const { key, why } of refused) {
    if (!was.has(why)) console.error(`[peixairada] ${tildePath(CONFIG_FILE)}: ${key}, not taken — ${why}`);
  }
}

/** A Jira site as its origin — https://acme.atlassian.net — or null; http only on this Mac (a test's fake). */
export function jiraSite(input) {
  if (typeof input !== 'string' || !input.trim()) return null;
  let url;

  try {
    url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch {
    return null;
  }

  return url.protocol === 'https:' || (url.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(url.hostname))
    ? url.origin
    : null;
}

const envRoots = () =>
  process.env.ORG_DIR || process.env.ORG
    ? [
        {
          dir: resolve(expandHome(process.env.ORG_DIR || join(homedir(), process.env.ORG))),
          org: process.env.ORG || '',
        },
      ]
    : [];

/** The setup the board runs on: what was set, the defaults for the rest — and, for the page, the file it lives in,
 *  why that file cannot be read (while it cannot), and whether the repos' folder was never answered (`ask`: the
 *  welcome). The three ride along on every answer and event; a PUT that hands them back is not read for them. */
export const boardConfig = () => ({
  roots: setup.roots ?? envRoots(),
  quick: setup.quick ?? null,
  projects: setup.projects ?? {},
  jira: setup.jira ?? null,
  chat: setup.chat ?? null,
  lunch: setup.lunch ?? null,
  colors: setup.colors ?? null,
  icon: iconOf(setup.icon),
  loops: setup.loops ?? null, // null: never named, the recipes' (loops/engine.mjs boardLoops)
  loopRules: { ...DEFAULT_RULES, ...(setup.loopRules || {}) },
  auto: autoOf(setup), // what the board does by itself (2026-12-23, server/auto.mjs)
  slack: setup.slack ?? null, // null: Slack is off
  fish: fishOf(setup), // on till you turn it off; null: the bar's fish only swims
  prs: setup.prs ?? null, // null: Haiku is never asked about a PR (prs/opinion.mjs)
  file: CONFIG_FILE,
  error: configError,
  ...(configUnread && { unread: true }), // …since the board started: the defaults stand, and what runs by itself is held
  ...(refused.length && { refused }), // what of the file is not taken, and why
  ask: !configError && setup.roots === undefined && !envRoots().length,
});
export const tildePath = path =>
  path === homedir() || path.startsWith(`${homedir()}/`) ? `~${path.slice(homedir().length)}` : path;
// The file is the user's as much as the board's: written with two spaces and `~/…` for a folder under the home, so it
// reads by hand and travels with dotfiles; into the file as it stands, so a key the board does not know — a note, a
// newer board's — stays (2026-10-14: a save wrote the board's four alone); beside its real path and renamed over it, so a
// symlink into a dotfiles repo stays one and a write cut short leaves the file whole (2026-10-14: in place before). A
// file that does not parse is said in the Setup and never written over — the board keeps what it had until it reads.
export let configError = null;
export let configUnread = false; // …nor has it since the board started, which has nothing of yours to keep: the defaults
let configStamp = 0; // its mtime as last read or written: the poll's news is a change of it
let stood = {}; // each key as the file last had it, as text: a save writes those that changed since

export const CONFIG_POLL_MS = Number(process.env.CONFIG_POLL_MS || 2000); // a test server's is 200 ms

function stampNow() {
  try {
    return statSync(CONFIG_FILE).mtimeMs;
  } catch {
    return 0; // no file, or one deleted to start over
  }
}

function readConfigFile() {
  let txt;

  try {
    txt = readFileSync(CONFIG_FILE, 'utf8');
  } catch (error) {
    return error.code === 'ENOENT' ? { missing: true } : { error: `${tildePath(CONFIG_FILE)}: ${error.message}` };
  }

  try {
    const config = JSON.parse(txt);

    if (config && typeof config === 'object' && !Array.isArray(config)) return { setup: config };
  } catch (error) {
    return { error: `${tildePath(CONFIG_FILE)} does not parse — ${error.message}` };
  }

  return { error: `${tildePath(CONFIG_FILE)} is not a JSON object` };
}

/** The setup as the file has it: only what was set. */
function fileKeys({ plugins = false } = {}) {
  const out = {};

  if (setup.roots) out.roots = setup.roots.map(root => ({ dir: tildePath(root.dir), org: root.org }));
  if ('quick' in setup) out.quick = setup.quick;
  if (setup.projects) out.projects = setup.projects;
  if ('jira' in setup) out.jira = setup.jira;
  if ('chat' in setup) out.chat = setup.chat;
  if ('lunch' in setup) out.lunch = setup.lunch;
  if ('colors' in setup) out.colors = setup.colors;
  if ('icon' in setup) out.icon = setup.icon;
  if ('loops' in setup) out.loops = setup.loops;
  if ('loopRules' in setup) out.loopRules = setup.loopRules;
  if ('auto' in setup) out.auto = setup.auto;
  if ('prs' in setup) out.prs = setup.prs;
  if ('slack' in setup) out.slack = setup.slack;
  if ('fish' in setup) out.fish = setup.fish;
  if ('x' in setup) out.x = setup.x;
  if (plugins) out.plugins = (setup.plugins || []).map(savedEntry); // only the plugins' own sources write their list
  return out;
}

const asText = keys => Object.fromEntries(Object.entries(keys).map(([key, value]) => [key, JSON.stringify(value)]));

export function saveConfig({ plugins = false } = {}) {
  const keys = fileKeys({ plugins });
  const text = asText(keys);
  const seen = stampNow() === configStamp; // a hand edit since is kept in the file, and read at the next poll
  const read = readConfigFile();

  // a file that broke since it was read (a hand edit) is never written over (2026-11-27): its keys would go with it
  if (read.error) return read.error;
  const was = read.setup || {};
  // a file that is gone is written whole again
  const changed = Object.fromEntries(Object.entries(keys).filter(([key]) => read.missing || text[key] !== stood[key]));
  const next = { ...was, ...withRefused(changed, was) };

  let real = CONFIG_FILE; // a symlink's target, a dangling one's too

  try {
    real = realpathSync(CONFIG_FILE);
  } catch {
    try {
      real = resolve(dirname(CONFIG_FILE), readlinkSync(CONFIG_FILE));
    } catch {
      // no file and no link: written where it is named
    }
  }

  const tmp = `${real}.${process.pid}.tmp`;

  try {
    mkdirSync(dirname(real), { recursive: true });
    writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`);

    try {
      chmodSync(tmp, statSync(real).mode & 0o7777);
    } catch {
      // the file's own mode, where there was one
    }

    renameSync(tmp, real);
    if (seen) configStamp = stampNow();
    stood = { ...stood, ...text };
    sayRefused(next);
    return null;
  } catch (error) {
    try {
      rmSync(tmp, { force: true });
    } catch {
      // the save's own error is the one said
    }

    console.error('[peixairada] could not save the setup', error.message);
    return error.message;
  }
}

/** At boot, and only then: the setup from CONFIG_FILE. */
export function loadConfig() {
  const read = readConfigFile();

  if (read.setup) {
    setup = cleanSetup(read.setup).setup;
    stood = asText(fileKeys({ plugins: true }));
    sayRefused(read.setup);
  } else if (read.error) {
    setup = {};
    configError = read.error;
    configUnread = true;
    console.error(`[peixairada] ${read.error} — the setup waits for it to read, and nothing runs by itself till then`);
  }

  try {
    configStamp = statSync(CONFIG_FILE).mtimeMs;
  } catch {
    // no file: the stamp stays, so reloadConfig sees one appear
  }
}

/** CONFIG_FILE changed under the board — a hand edit, a dotfiles checkout, a delete to start over: every page follows
 *  within seconds (a `config` event); a file that stopped parsing leaves the board as it was and says why. */
export function reloadConfig() {
  const at = stampNow(); // 0, no file: read below as an empty setup

  if (at === configStamp) return;
  configStamp = at;

  const before = JSON.stringify(boardConfig());
  const jiraWas = JSON.stringify(setup.jira ?? null);
  const chatWas = setup.chat?.repo ?? null;
  const lunchWas = JSON.stringify(setup.lunch ?? null);
  const slackWas = JSON.stringify(setup.slack ?? null);
  const iconWas = iconOf(setup.icon);
  const pluginsWas = JSON.stringify(setup.plugins ?? null);
  const unreadWas = configUnread;
  const read = readConfigFile();

  if (read.error) {
    if (read.error !== configError) console.error(`[peixairada] ${read.error}`);
    configError = read.error;
  } else {
    setup = read.setup ? cleanSetup(read.setup).setup : {};
    stood = asText(fileKeys({ plugins: true }));
    sayRefused(read.setup || {});
    configError = null;
    configUnread = false;
  }

  if (JSON.stringify(boardConfig()) !== before) {
    folderCache.clear();
    broadcast('config', boardConfig());
  }

  if (JSON.stringify(setup.jira ?? null) !== jiraWas) jiraReset(); // a root or a colour is no new site (2026-10-14)
  if ((setup.chat?.repo ?? null) !== chatWas) chatReset();
  if (JSON.stringify(setup.lunch ?? null) !== lunchWas) lunchSetupChanged(lunchWas);
  if (JSON.stringify(setup.slack ?? null) !== slackWas) slackReset();
  if (iconOf(setup.icon) !== iconWas) wearIcon();
  if (configUnread !== unreadWas) sayLoops(); // yours again, and held no more
  if (JSON.stringify(setup.plugins ?? null) !== pluginsWas) pluginsHeard(); // loaded at boot: the list says a restart is wanted
  pluginsSetup(); // each server part's part of it, told at once: x.<name> and the roots
}

/** Every folder the board knows: its chats', its named projects' and its pinned ones. */
export function boardCwds() {
  const out = new Set();

  for (const session of sessions.values()) {
    const cwd = session.live?.cwd || session.cwd;

    if (cwd) out.add(cwd);
  }

  for (const project of Object.values(projects)) for (const cwd of project.cwds || []) out.add(cwd);
  for (const key of pinned) if (key.startsWith('/')) out.add(key);
  return out;
}
