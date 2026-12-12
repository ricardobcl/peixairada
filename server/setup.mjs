// The setup, the user's CONFIG_FILE (2026-09-28): roots, quick, projects, jira, chat, lunch, themes, plugins and their
// settings (x) — read, shaped (cleanSetup), written, read again on a hand edit; Peacock's colours moved into it once (2026-10-15).
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { CONFIG_FILE } from './env.mjs';
import { chatReset } from './chat.mjs';
import { folderCache, isDir } from './folders.mjs';
import { jiraReset } from './jira.mjs';
import { cleanLunch, lunchSetupChanged } from './lunch.mjs';
import { PLUGIN_NAME, pluginsHeard } from './plugins.mjs';
import { projectDir } from './sessions.mjs';
import { broadcast } from './sse.mjs';
import { pinned, projects, saveState, sessions } from './state.mjs';

// The board's setup — the settings' Setup (2026-09-28), see cleanSetup below. What was set and nothing else: a key never
// set is the default, worked out when asked (boardConfig). Kept in CONFIG_FILE since 2026-10-01; the state file's
// `config` is read once more, to move it there.
export let setup = {};

export function setSetup(value) {
  setup = value;
} // for the modules that write it: an import is read-only

// ---- the board's setup: CONFIG_FILE, the settings' Setup ------------------------------------------------------------
// What had been written into this file and the page for one Mac — the directory the repos live in and the GitHub org
// they come from, ⌥⌘O's folder, the short names and colours given by hand — is the settings' since the board went to
// colleagues (2026-09-28), and the server's, so the app
// and every browser agree: in the state file's `config` at first, in CONFIG_FILE of its own since 2026-10-01. A key
// never set is the default: the roots are ORG_DIR / ORG's when either is in the environment (the tests', a server run
// by hand), else none — and the page asks, once (`ask`); no ⌥⌘O folder; no names or colours of the board's own. A
// root's org is what ＋ clone asks GitHub for — a root without one lists its folders and clones nothing.
export const ORG_NAME = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/; // GitHub's rule for an account's name
export const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/; // …and a repo's, as owner/name
export const expandHome = path => path.trim().replace(/^~(?=\/|$)/, homedir());

/**
 * The setup as the state file or a PUT hands it over, down to what the board uses. `strict` (a PUT) says what is wrong
 * instead of dropping it, and asks whether each root is a folder here; the state file's are only shaped, so a folder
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
              ? `${dir} is not a folder here`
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

  if ('themes' in config) {
    // your themes (2026-11-28), under one key (2026-11-29): `custom`, those made in the board, {id: {name, dark, light,
    // seed?}}; `edits`, the board's as you changed them, {family: {dark?, light?}}, only the colours changed — either
    // null or missing, none, and `themes` null, none
    const themes = config.themes;
    const isMap = value => !!value && typeof value === 'object' && !Array.isArray(value);

    if (themes === null) out.themes = { custom: {}, edits: {} };
    else if (!isMap(themes)) {
      if (strict) return fail('themes: expected {custom, edits}');
    } else {
      const { custom, edits } = themes;
      const stray = Object.keys(themes).find(key => !['custom', 'edits'].includes(key));

      if (strict && stray !== undefined) return fail(`themes.${stray}: not one of themes' keys`);
      out.themes = { custom: {}, edits: {} };

      if (custom != null && !isMap(custom)) {
        if (strict) return fail('themes.custom: expected {id: {name, dark, light}}');
      } else {
        const all = Object.entries(custom ?? {});

        // over the cap, a PUT is refused rather than cut short (2026-12-02); the file's are read up to it
        if (strict && all.length > THEMES_MAX) return fail(`themes.custom: ${THEMES_MAX} themes at most`);

        for (const [id, theme] of all.slice(0, THEMES_MAX)) {
          const cleaned = cleanTheme(id, theme);

          if (cleaned.error) {
            if (strict) return fail(`themes.custom: ${cleaned.error}`);
            continue;
          }

          out.themes.custom[id] = cleaned.theme;
        }
      }

      if (edits != null && !isMap(edits)) {
        if (strict) return fail('themes.edits: expected {theme: {dark, light}}');
      } else {
        const all = Object.entries(edits ?? {});

        if (strict && all.length > EDITS_MAX) return fail(`themes.edits: ${EDITS_MAX} at most`);

        for (const [family, edit] of all.slice(0, EDITS_MAX)) {
          const cleaned = cleanEdit(family, edit);

          if (cleaned.error) {
            if (strict) return fail(`themes.edits: ${cleaned.error}`);
            continue;
          }

          if (cleaned.edit) out.themes.edits[family] = cleaned.edit;
        }
      }
    }
  }

  // The plugins (2026-11-27): the folders whose code the board loads — the file's alone, never a PUT's: what runs as this
  // user is written there by this user, by hand (server/plugins.mjs). Each a path, `~/…` too, or {dir}.
  if ('plugins' in config) {
    if (strict) return fail('plugins: the setup file’s alone — add a folder there by hand, then restart the board');

    out.plugins = (Array.isArray(config.plugins) ? config.plugins : [])
      .map(entry => (typeof entry === 'string' ? entry : entry?.dir))
      .filter(dir => typeof dir === 'string' && dir.trim())
      .slice(0, 20)
      .map(dir => resolve(expandHome(dir)));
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

// A theme of your own (2026-11-28): a name, a dark half and a light half — either null, the board's own there —, each
// every colour a half of the board's themes has (public/js/themes.js's SKINS), and what it was made from (`seed`, the
// maker's From colours) to open on again. Nothing else is kept: a half's colours are the whole of it.
export const THEMES_MAX = 40;
const THEME_NAME_MAX = 40; // a name's letters: the page's THEME_NAME_MAX, as THEMES_MAX is its THEMES_MAX
const THEME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const HEX = /^#[0-9a-f]{6}$/;

export const THEME_KEYS = [
  'bg',
  'panel',
  'raise',
  'crust',
  'ink',
  'muted',
  'line',
  'accent',
  'working',
  'idle',
  'needs',
  'watch',
  'spend',
  'code',
];
const THEME_LISTS = { hl: [8, 8], proj: [1, 12], ansi: [16, 16] };
const CONTRASTS = ['soft', 'balanced', 'crisp'];

const hexIn = value =>
  typeof value === 'string' && HEX.test(value.trim().toLowerCase()) ? value.trim().toLowerCase() : null;

function cleanHalf(half, where) {
  if (half === null || half === undefined) return { half: null };
  if (typeof half !== 'object' || Array.isArray(half)) return { error: `${where}: expected its colours` };
  const out = {};

  for (const key of THEME_KEYS) {
    out[key] = hexIn(half[key]);
    if (!out[key]) return { error: `${where}.${key}: a colour is #rrggbb` };
  }

  for (const [key, [least, most]] of Object.entries(THEME_LISTS)) {
    const list = Array.isArray(half[key]) ? half[key].map(hexIn) : [];

    if (list.length < least || list.length > most || list.includes(null)) {
      return { error: `${where}.${key}: ${least === most ? least : `${least} to ${most}`} colours, each #rrggbb` };
    }

    out[key] = list;
  }

  return { half: out };
}

/** A theme of the board's as you changed it (2026-11-28): each half only the colours changed — a key of THEME_KEYS, a
 *  list whole — over the board's copy, which the page holds (public/js/themes.js); no half changed, no edit. */
export const EDITS_MAX = 64;

function cleanEdit(family, edit) {
  if (!THEME_ID.test(family) || family.startsWith('my-')) return { error: `"${family}" is not a theme of the board's` };
  if (!edit || typeof edit !== 'object' || Array.isArray(edit)) return { error: `${family}: expected {dark, light}` };
  const out = {};

  for (const half of ['dark', 'light']) {
    const part = edit[half];

    if (part === null || part === undefined) continue;
    if (typeof part !== 'object' || Array.isArray(part)) return { error: `${family}.${half}: expected its colours` };
    const kept = {};

    for (const [key, value] of Object.entries(part)) {
      if (THEME_KEYS.includes(key)) {
        kept[key] = hexIn(value);
        if (!kept[key]) return { error: `${family}.${half}.${key}: a colour is #rrggbb` };
      } else if (key in THEME_LISTS) {
        const [least, most] = THEME_LISTS[key];
        const list = Array.isArray(value) ? value.map(hexIn) : [];

        if (list.length < least || list.length > most || list.includes(null)) {
          return {
            error: `${family}.${half}.${key}: ${least === most ? least : `${least} to ${most}`} colours, each #rrggbb`,
          };
        }

        kept[key] = list;
      } else return { error: `${family}.${half}.${key}: not one of a theme's colours` };
    }

    if (Object.keys(kept).length) out[half] = kept;
  }

  return { edit: Object.keys(out).length ? out : null };
}

function cleanTheme(id, theme) {
  if (!THEME_ID.test(id)) return { error: `"${id}" is not a theme's id — a-z, 0-9 and -` };
  const name = typeof theme?.name === 'string' ? theme.name.trim() : '';

  if (!name || name.length > THEME_NAME_MAX) {
    return { error: `${id}: a theme needs a name, ${THEME_NAME_MAX} letters at most` };
  }

  const dark = cleanHalf(theme.dark, `${id}.dark`);
  const light = cleanHalf(theme.light, `${id}.light`);
  const error = dark.error || light.error || (!dark.half && !light.half && `${id}: a dark half, a light one or both`);

  if (error) return { error };
  const seed = theme.seed;
  const out = { name, dark: dark.half, light: light.half };

  if (seed && typeof seed === 'object' && hexIn(seed.ground) && hexIn(seed.accent)) {
    out.seed = {
      ground: hexIn(seed.ground),
      accent: hexIn(seed.accent),
      accent2: hexIn(seed.accent2) || hexIn(seed.accent),
      contrast: CONTRASTS.includes(seed.contrast) ? seed.contrast : 'balanced',
    };
  }

  return { theme: out };
}

/** A patch of the themes (2026-12-03; the page sent its whole map, so two pages, or a hand edit between, wrote over each
 *  other): `{custom: {id: theme | null}, edits: {theme: edit | null}}`, each id given its theme or edit, null to delete
 *  it, the rest as the setup holds them. `{themes}` merged, or `{error}`. */
export function patchThemes(patch) {
  const isMap = value => !!value && typeof value === 'object' && !Array.isArray(value);

  if (!isMap(patch)) return { error: 'expected {custom, edits}' };
  const stray = Object.keys(patch).find(key => !['custom', 'edits'].includes(key));

  if (stray !== undefined) return { error: `${stray}: not one of themes' keys` };
  const custom = { ...setup.themes?.custom };
  const edits = { ...setup.themes?.edits };

  if (patch.custom != null && !isMap(patch.custom)) return { error: 'custom: expected {id: theme or null}' };
  if (patch.edits != null && !isMap(patch.edits)) return { error: 'edits: expected {theme: edit or null}' };

  for (const [id, theme] of Object.entries(patch.custom ?? {})) {
    const cleaned = theme === null ? null : cleanTheme(id, theme);

    if (cleaned?.error) return { error: `themes.custom: ${cleaned.error}` };
    if (cleaned) custom[id] = cleaned.theme;
    else delete custom[id];
  }

  for (const [family, edit] of Object.entries(patch.edits ?? {})) {
    const cleaned = edit === null ? null : cleanEdit(family, edit);

    if (cleaned?.error) return { error: `themes.edits: ${cleaned.error}` };
    if (cleaned?.edit) edits[family] = cleaned.edit;
    else delete edits[family];
  }

  if (Object.keys(custom).length > THEMES_MAX) return { error: `themes.custom: ${THEMES_MAX} themes at most` };
  if (Object.keys(edits).length > EDITS_MAX) return { error: `themes.edits: ${EDITS_MAX} at most` };
  return { themes: { custom, edits } };
}

// The themes and edits the board holds as it last read or wrote the file (2026-12-03): a save writes over those alone.
const heldOf = themes => ({
  custom: new Set(Object.keys(themes?.custom ?? {})),
  edits: new Set(Object.keys(themes?.edits ?? {})),
});

let themesHeld = heldOf(null);

/** The themes to write (2026-12-03; 2026-12-02 kept only the ones that did not read): the board's over the file as it
 *  stands. A theme or an edit the board does not hold — one it could not read, one past the cap, one written by hand
 *  since it last read — stays as written; one it held and holds no more is gone; a key it does not know stays, under
 *  `themes`, in a theme and in a half. */
function themesOut(themes, was) {
  const isMap = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const file = isMap(was) ? was : {};
  const halfKeys = [...THEME_KEYS, ...Object.keys(THEME_LISTS)];

  // what the file has under a key the board does not write, then the board's
  const over = (written, board, known) =>
    isMap(written) && isMap(board)
      ? { ...Object.fromEntries(Object.entries(written).filter(([key]) => !known.includes(key))), ...board }
      : board;

  const theme = (written, board) => {
    const out = { ...over(written, board, ['name', 'dark', 'light', 'seed']) };

    for (const half of ['dark', 'light']) out[half] = over(written?.[half], board[half], halfKeys);
    return out;
  };

  const merge = (written, board, held, take) => {
    const out = {};

    for (const [id, value] of Object.entries(isMap(written) ? written : {})) {
      if (id in board) out[id] = take(value, board[id]);
      else if (!held.has(id)) out[id] = value;
    }

    for (const [id, value] of Object.entries(board)) if (!(id in out)) out[id] = value;
    return out;
  };

  return {
    ...file,
    custom: merge(file.custom, themes.custom ?? {}, themesHeld.custom, theme),
    edits: merge(file.edits, themes.edits ?? {}, themesHeld.edits, (written, board) =>
      over(written, board, ['dark', 'light']),
    ),
  };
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
  themes: setup.themes ?? { custom: {}, edits: {} },
  file: CONFIG_FILE,
  error: configError,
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
let configStamp = 0; // its mtime as last read or written: the poll's news is a change of it

export const CONFIG_POLL_MS = Number(process.env.CONFIG_POLL_MS || 2000); // a test server's is 200 ms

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

export function saveConfig() {
  const out = {};

  if (setup.roots) out.roots = setup.roots.map(root => ({ dir: tildePath(root.dir), org: root.org }));
  if ('quick' in setup) out.quick = setup.quick;
  if (setup.projects) out.projects = setup.projects;
  if ('jira' in setup) out.jira = setup.jira;
  if ('chat' in setup) out.chat = setup.chat;
  if ('lunch' in setup) out.lunch = setup.lunch;
  if ('x' in setup) out.x = setup.x; // `plugins` never: the file's own, kept as it stands
  const read = readConfigFile();

  // a file that broke since it was read (a hand edit) is never written over (2026-11-27): its keys would go with it
  if (read.error) return read.error;
  const was = read.setup || {};

  if ('themes' in setup) out.themes = themesOut(setup.themes, was.themes);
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
    writeFileSync(tmp, `${JSON.stringify({ ...was, ...out }, null, 2)}\n`);

    try {
      chmodSync(tmp, statSync(real).mode & 0o7777);
    } catch {
      // the file's own mode, where there was one
    }

    renameSync(tmp, real);
    configStamp = statSync(CONFIG_FILE).mtimeMs;
    themesHeld = heldOf(setup.themes);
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

/** At boot, and only then: the setup from CONFIG_FILE — moved there from the state file the first time. Never on an
 *  import: test/agents.test.mjs imports this module with no STATE_FILE of its own, and ran the move against this
 *  Mac's real files the first time it was written at the top level. */
export function loadConfig() {
  const read = readConfigFile();

  if (read.setup) {
    setup = cleanSetup(read.setup).setup;
    themesHeld = heldOf(setup.themes);
  } else if (read.error) {
    setup = {};
    configError = read.error;
    console.error(`[peixairada] ${read.error} — the setup waits for it to read`);
  } else if (Object.keys(setup).length && !saveConfig()) {
    console.log(`[peixairada] moved the setup to ${CONFIG_FILE}`);
    saveState();
  } // out of the state file, for good

  try {
    configStamp = statSync(CONFIG_FILE).mtimeMs;
  } catch {
    // no file: the stamp stays, so reloadConfig sees one appear
  }
}

/** CONFIG_FILE changed under the board — a hand edit, a dotfiles checkout, a delete to start over: every page follows
 *  within seconds (a `config` event); a file that stopped parsing leaves the board as it was and says why. */
export function reloadConfig() {
  let at = 0;

  try {
    at = statSync(CONFIG_FILE).mtimeMs;
  } catch {
    // no file (deleted to start over): 0, read below as an empty setup
  }

  if (at === configStamp) return;
  configStamp = at;

  const before = JSON.stringify(boardConfig());
  const jiraWas = JSON.stringify(setup.jira ?? null);
  const chatWas = setup.chat?.repo ?? null;
  const lunchWas = JSON.stringify(setup.lunch ?? null);
  const pluginsWas = JSON.stringify(setup.plugins ?? null);
  const read = readConfigFile();

  if (read.error) {
    if (read.error !== configError) console.error(`[peixairada] ${read.error}`);
    configError = read.error;
  } else {
    setup = read.setup ? cleanSetup(read.setup).setup : {};
    themesHeld = heldOf(setup.themes);
    configError = null;
  }

  if (JSON.stringify(boardConfig()) !== before) {
    folderCache.clear();
    broadcast('config', boardConfig());
  }

  if (JSON.stringify(setup.jira ?? null) !== jiraWas) jiraReset(); // a root or a colour is no new site (2026-10-14)
  if ((setup.chat?.repo ?? null) !== chatWas) chatReset();
  if (JSON.stringify(setup.lunch ?? null) !== lunchWas) lunchSetupChanged(lunchWas);
  if (JSON.stringify(setup.plugins ?? null) !== pluginsWas) pluginsHeard(); // loaded at boot: the list says a restart is wanted
}

// ---- Peacock's colours, moved into the setup once (2026-10-15) ------------------------------------------------------
// A project's colour was Peacock's until 2026-10-15 — the nearest .vscode/settings.json at or above a folder, stat'ed
// every 3 s and written by the header's square — and the setup's only where Peacock gave none; now it is the setup's
// alone (`projects[name].color`). The first boot since reads Peacock once for every folder the board knows and writes
// what it finds into the setup under the project's shown name, over the setup's own (Peacock's won on the page), so a
// board keeps the colours it showed; `peacockMoved` in the state file says it is done.
const HOME = homedir();

/** The text with its comments blanked to spaces, every offset kept: a key inside a comment is not read (2026-10-03: a
 *  commented-out colour won over the live one). A regex, not JSON.parse: settings.json allows comments and trailing
 *  commas. */
const bareJsonc = txt =>
  txt.replace(
    /("(?:[^"\\\n]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (match, str) => str ?? match.replace(/[^\n]/g, ' '),
  );

/** Peacock's colour for a folder: the nearest settings file at or above it, short of the home folder — "peacock.color",
 *  else the activity-bar colour Peacock derives from it. Null for none. */
function peacockOf(cwd) {
  for (let dir = cwd; dir && dir !== HOME && dir !== '/' && dir !== '.'; dir = dirname(dir)) {
    let txt;

    try {
      txt = bareJsonc(readFileSync(join(dir, '.vscode', 'settings.json'), 'utf8'));
    } catch {
      continue;
    }

    const match =
      txt.match(/"peacock\.color"\s*:\s*"(#[0-9a-fA-F]{6})/) ||
      txt.match(/"activityBar\.background"\s*:\s*"(#[0-9a-fA-F]{6})/);

    return match ? match[1].toLowerCase() : null;
  }

  return null;
}

/** The setup's projects with Peacock's colours in: each folder under its project's shown name (the summary's
 *  `project`), the folder itself before a worktree of it, the first colour found for a name. Null when nothing changes. */
export function movePeacock(cwds, projs = {}) {
  const out = { ...projs };
  const named = new Set();
  const own = cwd => (projectDir(cwd) === cwd ? 0 : 1);

  for (const cwd of [...cwds].sort((left, right) => own(left) - own(right))) {
    const name = basename(projectDir(cwd) || '');

    if (!name || named.has(name)) continue;
    const color = peacockOf(cwd);

    if (!color) continue;
    named.add(name);
    if (out[name]?.color !== color) out[name] = { ...out[name], color };
  }

  return Object.keys(out).some(name => out[name] !== projs[name]) ? out : null;
}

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
