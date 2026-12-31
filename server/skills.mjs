// Skills (2026-12-12, night, later still): every skill a chat on the board can reach — where it lives, what it may run,
// whether Claude picks it, what its line in the listing costs, which agents preload it — and the one switch the board
// may throw, a skill's state in a project's own `.claude/settings.local.json`. Read where Claude Code reads them
// (code.claude.com/docs/en/skills): a project's `.claude/skills` in its folder and each above it to the repo's root,
// yours in `<CLAUDE_DIR>/skills`, claude.ai's synced beside them (`synced/<bucket>/`, called `anthropic-skills:<name>`),
// each installed plugin's `skills/` and `commands/` as `<plugin>:<name>`, or where its manifest says they are
// (…/plugins-reference), the old `.claude/commands/*.md` in both places, and Claude Code's own, which are only ever seen in the listing a transcript records (skills-usage.mjs). The board writes in a
// project's `.claude/` — a blank skill, a copy of one, a state, a skill's files edited — and under CLAUDE_DIR in one
// place only (2026-12-12, the editor): a skill of yours, `<CLAUDE_DIR>/skills/<name>/`, its files edited or one begun
// blank — never `synced/`, which claude.ai's sync rewrites. A move into your home, a copy there, a plugin: each is a
// chat the page starts, which you watch.
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { agentsIn } from './agents/library.mjs';
import { CLAUDE_DIR, inClaudeDir } from './env.mjs';
import { projectDir } from './sessions.mjs';
import { boardCwds } from './setup.mjs';
import { skillUsage } from './skills-usage.mjs';
import { snippet } from './transcript/text.mjs';

const SKILL_STATES = ['on', 'name-only', 'user-invocable-only', 'off']; // skillOverrides' values; on is no entry
const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/; // a new skill's folder: lowercase, digits and hyphens, as Claude Code names them
const CALL_NAME = /^[\w.-]{1,80}(?::[\w.-]{1,80})?$/; // a name a state is set for: a skill's, a plugin's `<plugin>:<name>`

const LISTING_DESC_MAX = 1536; // description and when_to_use together, cut there in the listing (the docs')
const SKILL_FILE_MAX = 256 * 1024; // a SKILL.md read past this is read this far
const FILES_MAX = 300; // a skill's files listed, past which it says how many more
const COPY_MAX = 20 * 1024 * 1024; // a copy into a project, at most
const SYNCED_PREFIX = 'anthropic-skills'; // claude.ai's skills, as the listing calls them
const SCRIPT_EXT = /\.(?:sh|bash|zsh|fish|py|js|mjs|cjs|ts|rb|pl|php|ps1|bat|cmd|exe|swift|go)$/i;

const jsonAt = path => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};

const YAML_ESCAPES = { n: '\n', r: '\r', t: '\t' };

/** A value out of its quotes, as YAML reads it (2026-12-26): `''` a quote in single ones, `\"` and the like in double. */
const unquote = value =>
  /^'[\s\S]*'$/.test(value) && value.length > 1
    ? value.slice(1, -1).replace(/''/g, "'")
    : /^"[\s\S]*"$/.test(value) && value.length > 1
      ? value
          .slice(1, -1)
          .replace(/\\(?:x([\da-fA-F]{2})|u([\da-fA-F]{4})|([\s\S]))/g, (all, two, four, one) =>
            one ? (YAML_ESCAPES[one] ?? one) : String.fromCharCode(parseInt(two || four, 16)),
          )
      : value;

/** A line of the header without the YAML comment at its end: after a space, and never inside quotes. */
const uncomment = line =>
  /^["'[]/.test(line)
    ? line.replace(/^("(?:\\[\s\S]|[^"\\])*"|'(?:''|[^'])*'|\[[^\]]*\])\s+#[\s\S]*$/, '$1')
    : line.replace(/(?:^|\s+)#.*$/, '');

/** A SKILL.md's frontmatter and body: `key: value`, going on over the indented lines under it, a `|` or `>` block, a list
 *  (`- item` lines or `[a, b]`), and a map (indented `key: value` lines, kept as its text). What it cannot read is left
 *  out, never guessed. */
export function skillFront(text) {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);

  if (!match) return { fields: null, body: text };

  const fields = {};
  const lines = match[1].split(/\r?\n/);
  const indented = index => index < lines.length && (/^\s/.test(lines[index]) || !lines[index].trim());

  for (let index = 0; index < lines.length; index++) {
    const kv = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(lines[index]);

    if (!kv) continue;
    /** @type {any} a line's text, a block's, a list, or a map kept as its text */
    let value = uncomment(kv[2].trim());
    const under = lines.slice(index + 1).find(line => line.trim()) || '';

    const text = /^\s/.test(under) && !/^\s*(?:-|[\w.-]+:|(["']).*?\1:)(?:\s|$)/.test(under); // no list, no map

    // a value going on over the indented lines under it, folded as YAML folds it: a space, or the breaks blank lines make
    if (value ? !/^[|>][+-]?$/.test(value) : text) {
      let gap = '';

      while (indented(index + 1)) {
        const raw = lines[++index].trim();
        const line = /^["'[]/.test(value) ? raw : uncomment(raw);

        if (line) value += (gap || (value && ' ')) + line;
        gap = line ? '' : `${gap}\n`;
      }

      value = uncomment(value);
    }

    if (/^[|>][+-]?$/.test(value)) {
      const body = [];

      while (indented(index + 1)) body.push(lines[++index].trim());
      value = body.join(value[0] === '>' ? ' ' : '\n').trim();
    } else if (!value && index + 1 < lines.length && /^\s*-\s/.test(lines[index + 1])) {
      value = [];

      while (index + 1 < lines.length && /^\s*-\s/.test(lines[index + 1])) {
        value.push(unquote(uncomment(lines[++index].replace(/^\s*-\s+/, '').trim())));
      }
    } else if (!value && indented(index + 1) && lines[index + 1]?.trim()) {
      const body = [];

      while (indented(index + 1)) body.push(lines[++index]);
      value = { text: body.join('\n') };
    } else if (/^\[.*\]$/.test(value)) {
      value = value
        .slice(1, -1)
        .split(',')
        .map(item => unquote(item.trim()))
        .filter(Boolean);
    } else value = unquote(value);

    fields[kv[1]] = value;
  }

  return { fields, body: text.slice(match[0].length) };
}

const listOf = value =>
  Array.isArray(value)
    ? value.map(String)
    : typeof value === 'string' && value
      ? value
          .split(/,(?![^(]*\))/)
          .map(item => item.trim())
          .filter(Boolean)
      : [];

/** A yes or a no of the header, in each way Claude Code takes one; `other` for anything else. */
export const flagOf = (value, other) => {
  const said = String(value ?? '').toLowerCase();

  return /^(?:true|yes|on|1)$/.test(said) || (/^(?:false|no|off|0)$/.test(said) ? false : other);
};

/** A skill's tools: a list, or a line of them apart by commas or spaces, those inside brackets a tool's own. */
export const toolsOf = value =>
  Array.isArray(value)
    ? value.map(String)
    : typeof value === 'string'
      ? value.match(/(?:\((?:[^()]|\([^()]*\))*\)|[^\s,])+/g) || []
      : [];

const stringOf = value => (typeof value === 'string' ? value : '');

/** A skill's files, by path inside its folder, a script said so — by its name or its execute bit. */
function filesOf(dir) {
  const out = [];
  let more = 0;

  const walk = (folder, depth) => {
    let names;

    try {
      names = readdirSync(folder, { withFileTypes: true }).sort((left, right) => left.name.localeCompare(right.name));
    } catch {
      return;
    }

    for (const entry of names) {
      if (entry.name.startsWith('.') && entry.name !== '.claude-plugin') continue;
      const path = join(folder, entry.name);

      if (entry.isDirectory()) {
        if (depth < 4) walk(path, depth + 1);
        continue;
      }

      if (out.length >= FILES_MAX) {
        more++;
        continue;
      }

      let stat;

      try {
        stat = lstatSync(path);
      } catch {
        continue;
      }

      out.push({
        path: relative(dir, path),
        size: stat.size,
        script: SCRIPT_EXT.test(entry.name) || (stat.isFile() && (stat.mode & 0o111) !== 0),
        link: stat.isSymbolicLink(),
      });
    }
  };

  walk(dir, 0);

  out.sort(
    (left, right) =>
      Number(right.path === 'SKILL.md') - Number(left.path === 'SKILL.md') || left.path.localeCompare(right.path),
  ); // its SKILL.md first

  return { files: out, more };
}

/** One skill's record — what the list, its page and its facts read. `scope` says where it lives; `call` is the name a
 *  chat calls it by. */
function skillAt(dir, file, scope, more = {}) {
  let text;
  let stat;

  try {
    stat = statSync(file);
    text = readFileSync(file, 'utf8').slice(0, SKILL_FILE_MAX);
  } catch {
    return null;
  }

  const { fields, body } = skillFront(text);
  const front = fields || {};
  const name = stringOf(front.name).trim() || more.name || basename(dir);
  const description = stringOf(front.description).trim();
  const when = stringOf(front.when_to_use).trim();
  const listed = [description, when].filter(Boolean).join(' ');
  const { files, more: moreFiles } = more.kind === 'command' ? { files: [], more: 0 } : filesOf(dir);
  const hooks = !!front.hooks;
  const shell = /!`[^`\n]+`/.test(body) || /^```!/m.test(body); // a line Claude Code runs before Claude reads it

  const problems = [
    !fields && 'no frontmatter: the folder’s name and the first paragraph stand in',
    fields && !description && 'no description: Claude has nothing to pick it by',
    listed.length > LISTING_DESC_MAX &&
      `its description runs ${listed.length} characters: the listing cuts it at ${LISTING_DESC_MAX}`,
    front.name &&
      stringOf(front.name).trim() !== basename(dir) &&
      more.kind !== 'command' &&
      `named ${front.name} in a folder called ${basename(dir)}`,
  ].filter(Boolean);

  return {
    id: dir,
    name,
    call: more.prefix ? `${more.prefix}:${name}` : name,
    scope,
    kind: more.kind || 'skill',
    dir,
    file,
    root: more.root || dirname(dir),
    plugin: more.plugin || null,
    on: more.on ?? true, // a plugin's: enabled for the folder asked about
    description: description || snippet(body.replace(/^#.*$/m, ''), 200),
    when,
    args: stringOf(front['argument-hint']),
    tools: toolsOf(front['allowed-tools']),
    denied: toolsOf(front['disallowed-tools']),
    model: stringOf(front.model),
    effort: stringOf(front.effort),
    context: stringOf(front.context),
    agent: stringOf(front.agent),
    paths: listOf(front.paths),
    auto: !flagOf(front['disable-model-invocation'], false), // Claude may pick it
    typed: flagOf(front['user-invocable'], true), // you may type it
    hooks,
    shell,
    scripts: files.some(entry => entry.script),
    lines: text.split('\n').length,
    bytes: stat.size,
    listing: `- ${name}: `.length + Math.min(listed.length, LISTING_DESC_MAX), // its line in the listing, as Claude Code cuts it
    files: files.length + moreFiles,
    problems,
    mtime: stat.mtimeMs,
    ...(more.source ? { source: more.source } : {}),
  };
}

/** Every skill folder in `root` (a `.claude/skills`, a plugin's `skills/`), each with its SKILL.md. */
function skillsIn(root, scope, more = {}) {
  let names;

  try {
    names = readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }

  const out = [];

  for (const entry of names.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.name.startsWith('.') || entry.name === 'synced') continue;
    const dir = join(root, entry.name);
    let isDir = entry.isDirectory();

    if (entry.isSymbolicLink()) {
      try {
        isDir = statSync(dir).isDirectory();
      } catch {
        continue;
      }
    }

    if (!isDir) continue;
    const file = join(dir, 'SKILL.md');

    if (!existsSync(file)) continue;
    const skill = skillAt(dir, file, scope, { ...more, root });

    if (skill) out.push(skill);
  }

  return out;
}

/** One of the old commands, a file called `name`, after its plugin's in `more`. */
function commandAt(path, name, scope, more) {
  const skill = skillAt(path, path, scope, { ...more, kind: 'command', name });

  return skill && { ...skill, name, call: more.prefix ? `${more.prefix}:${name}` : name };
}

/** The old commands — `.claude/commands/<name>.md`, a folder in it a namespace — which Claude Code lists with the skills. */
function commandsIn(root, scope, more = {}) {
  const out = [];

  const walk = (folder, prefix, depth) => {
    let names;

    try {
      names = readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of names.sort((left, right) => left.name.localeCompare(right.name))) {
      if (entry.name.startsWith('.')) continue;
      const path = join(folder, entry.name);

      if (entry.isDirectory() && depth < 3) walk(path, `${prefix}${entry.name}:`, depth + 1);
      else if (entry.isFile() && entry.name.endsWith('.md')) {
        const command = commandAt(path, `${prefix}${entry.name.slice(0, -3)}`, scope, { ...more, root });

        if (command) out.push(command);
      }
    }
  };

  walk(root, '', 0);
  return out;
}

/** The folders a chat in `cwd` reads a project's `.claude/` in: its own and each above, to the one with `.git` (a linked
 *  worktree's own root, as Claude Code stops there), never the home's — whose `.claude` is yours. */
export function projectRoots(cwd) {
  const home = homedir();
  const dirs = [];

  for (let dir = resolve(cwd); dir !== home && dir !== resolve(CLAUDE_DIR);) {
    dirs.push(dir);
    if (existsSync(join(dir, '.git'))) break;
    const up = dirname(dir);

    if (up === dir) break;
    dir = up;
  }

  return dirs;
}

const SETTINGS = cwd => [
  ['yours', join(CLAUDE_DIR, 'settings.json')],
  ['project', join(cwd, '.claude', 'settings.json')],
  ['local', join(cwd, '.claude', 'settings.local.json')],
];

/** What a folder's settings say of skills, lowest first: each one's state and the file that set it, the `Skill(…)` deny
 *  rules, Claude Code's own skills off, each plugin on or off. */
export function skillSettings(cwd) {
  const states = {};
  const deny = [];
  const plugins = {};
  let bundledOff = false;
  let unreadable = null;

  for (const [from, file] of SETTINGS(cwd)) {
    if (!existsSync(file)) continue;
    const config = jsonAt(file);

    if (!config) {
      if (from === 'local') unreadable = file;
      continue;
    }

    for (const [name, state] of Object.entries(config.skillOverrides || {})) {
      if (SKILL_STATES.includes(state)) states[name] = { state, from, file };
    }

    for (const rule of config.permissions?.deny || []) {
      const said = /^Skill(?:\(([^)\s]+)(?:\s+\*)?\))?$/.exec(String(rule));

      if (said) deny.push({ name: said[1] || '*', from });
    }

    if (config.disableBundledSkills === true) bundledOff = true;
    for (const [key, on] of Object.entries(config.enabledPlugins || {})) plugins[key] = on === true;
  }

  return { states, deny, bundledOff, plugins, unreadable };
}

/** The plugins installed, each with where it is and whether a folder's settings have it on. */
export function pluginsFor(settings) {
  const installed = jsonAt(join(CLAUDE_DIR, 'plugins', 'installed_plugins.json'))?.plugins || {};
  const out = [];

  for (const [key, installs] of Object.entries(installed)) {
    const at = (installs || []).find(install => typeof install?.installPath === 'string');

    if (at) {
      out.push({
        key,
        name: key.split('@')[0],
        market: key.split('@')[1] || '',
        at: at.installPath,
        version: at.version || '',
        on: settings.plugins[key] === true,
      });
    }
  }

  return out;
}

/** What a plugin brings that a chat calls by name: its `skills/` and the folders its manifest adds, or the one skill it is,
 *  a SKILL.md at its root with neither; and its commands, in `commands/` or where the manifest says instead. A path that
 *  leads out of the plugin is not followed, as Claude Code follows none. */
function pluginSkills({ at, name, key, on }) {
  const manifest = jsonAt(join(at, '.claude-plugin', 'plugin.json')) || {};
  const more = { prefix: name, plugin: key, on };

  const pathOf = said =>
    typeof said === 'string' && /^\.(?:\/|$)/.test(said) && !said.split('/').includes('..') ? resolve(at, said) : null;

  const pathsOf = said => [said].flat().map(pathOf).filter(Boolean);
  const own = join(at, 'skills');
  const added = manifest.skills === undefined && !existsSync(own) ? [at] : pathsOf(manifest.skills);

  const skills = [
    ...skillsIn(own, 'plugin', more),
    ...added.flatMap(dir => {
      const file = join(dir, 'SKILL.md');

      if (existsSync(file)) return skillAt(dir, file, 'plugin', more) || [];
      return dir === at ? [] : skillsIn(dir, 'plugin', more);
    }),
  ];

  const said = manifest.commands;

  const commands =
    said && typeof said === 'object' && !Array.isArray(said)
      ? Object.entries(said).map(([call, one]) => [pathOf(one?.source), call])
      : (said === undefined ? [join(at, 'commands')] : pathsOf(said)).map(path => [path, null]);

  const calls = new Set(skills.map(skill => skill.call)); // a skill over a command

  return [
    ...skills,
    ...commands
      .filter(([path]) => path)
      .flatMap(([path, call]) =>
        path.endsWith('.md')
          ? commandAt(path, call || basename(path, '.md'), 'plugin', more) || []
          : commandsIn(path, 'plugin', more),
      )
      .filter(command => !calls.has(command.call)),
  ];
}

/** claude.ai's skills, synced in: each bucket's folders, its manifest's word on where each came from. */
function syncedSkills() {
  const root = join(CLAUDE_DIR, 'skills', 'synced');
  const out = [];
  let buckets;

  try {
    buckets = readdirSync(root, { withFileTypes: true }).filter(
      entry => entry.isDirectory() && !entry.name.startsWith('.'),
    );
  } catch {
    return out;
  }

  for (const bucket of buckets) {
    const dir = join(root, bucket.name);
    const manifest = jsonAt(join(dir, 'manifest.json'));
    const sources = new Map((manifest?.skills || []).map(skill => [skill.name, skill.source]));

    for (const skill of skillsIn(dir, 'synced', { prefix: SYNCED_PREFIX })) {
      out.push({ ...skill, source: sources.get(skill.name) || '' });
    }
  }

  return out;
}

/** Every skill a chat in any of `cwds` can reach: each folder's own (`at` the folder asked about), yours, claude.ai's,
 *  the plugins'. A name a nearer one takes is `shadowed` by it, per folder: yours over the folder's, a skill over a
 *  command. Each says whether the board may write its files (`writeWhy`). `lean`: the skills and the folders' states
 *  alone — no agents, no Claude Code's own (a file's read and write, often). */
export function skillsFor(cwds, { lean = false } = {}) {
  const folders = [...new Set(cwds.filter(cwd => typeof cwd === 'string' && isAbsolute(cwd)).map(cwd => resolve(cwd)))];
  const byId = new Map();
  const projects = {};

  const add = (skill, at = null) => {
    const had = byId.get(skill.id);

    if (had) {
      if (at && !had.at.includes(at)) had.at.push(at);
      return;
    }

    byId.set(skill.id, { ...skill, at: at ? [at] : [] });
  };

  const personal = [
    ...skillsIn(join(CLAUDE_DIR, 'skills'), 'personal'),
    ...commandsIn(join(CLAUDE_DIR, 'commands'), 'personal'),
  ];

  for (const skill of personal) add(skill);
  for (const skill of syncedSkills()) add(skill);

  const anySettings = skillSettings(folders[0] || CLAUDE_DIR);

  for (const plugin of pluginsFor(anySettings)) for (const skill of pluginSkills(plugin)) add(skill);

  for (const cwd of folders) {
    const settings = skillSettings(cwd);
    const own = [];

    for (const dir of projectRoots(cwd)) {
      own.push(
        ...skillsIn(join(dir, '.claude', 'skills'), 'project'),
        ...commandsIn(join(dir, '.claude', 'commands'), 'project'),
      );
    }

    for (const skill of own) add(skill, cwd);

    // who wins a name here: yours over the folder's, a skill over a command, the nearest folder over one above it
    const reach = [...personal, ...own];
    const rank = skill => (skill.scope === 'personal' ? 0 : 2) + (skill.kind === 'command' ? 1 : 0);
    const winner = new Map();

    for (const skill of reach) {
      const had = winner.get(skill.call);

      if (!had || rank(skill) < rank(had)) winner.set(skill.call, skill);
    }

    const shadowed = {};

    for (const skill of reach) {
      const won = winner.get(skill.call);

      if (won && won.id !== skill.id) shadowed[skill.id] = won.id;
    }

    projects[cwd] = {
      roots: projectRoots(cwd).filter(dir => existsSync(join(dir, '.claude'))),
      states: settings.states,
      deny: settings.deny,
      bundledOff: settings.bundledOff,
      unreadable: settings.unreadable,
      plugins: Object.fromEntries(pluginsFor(settings).map(plugin => [plugin.key, plugin.on])),
      shadowed,
      agents: lean ? [] : agentsReaching(cwd),
      writable: writableFolder(cwd) === null,
    };
  }

  for (const skill of byId.values()) skill.writeWhy = skillWriteWhy(skill, projects);

  return {
    skills: [...byId.values()],
    builtins: lean
      ? []
      : builtinsFrom(new Set([...byId.values()].filter(skill => skill.scope !== 'project').map(skill => skill.call))),
    projects,
    personal: { dir: join(CLAUDE_DIR, 'skills'), agents: preloaders(agentsIn(join(CLAUDE_DIR, 'agents'), 'personal')) },
    plugins: pluginsFor(anySettings).map(({ key, name, market, version }) => ({ key, name, market, version })),
  };
}

/** Claude Code's own skills (2026-12-12): what a chat's listing named that nothing on disk is, where that chat ran — no
 *  folder's, yours, claude.ai's or a plugin's. A prefixed name is a plugin's, gone since: never one of its own. */
function builtinsFrom(reachable) {
  const own = new Map();
  const out = new Map();

  for (const listing of Object.values(skillUsage().listings)) {
    if (!listing.cwd) continue;

    if (!own.has(listing.cwd)) {
      own.set(
        listing.cwd,
        new Set(
          projectRoots(listing.cwd)
            .flatMap(dir => [
              ...skillsIn(join(dir, '.claude', 'skills'), 'project'),
              ...commandsIn(join(dir, '.claude', 'commands'), 'project'),
            ])
            .map(skill => skill.call),
        ),
      );
    }

    for (const [name, chars] of Object.entries(listing.chars)) {
      if (name.includes(':') || reachable.has(name) || own.get(listing.cwd).has(name)) continue;
      const had = out.get(name);

      if (!had || String(listing.at) > String(had.at)) {
        out.set(name, { name, words: listing.words[name] || '', chars, at: listing.at });
      }
    }
  }

  return [...out.values()].sort((left, right) => left.name.localeCompare(right.name));
}

/** The agents that preload skills (`skills:`), by name: a folder's, walking up, and yours. */
const preloaders = agents =>
  agents.map(({ name, call, file, scope, skills }) => ({ name: call || name, file, scope, skills }));

const agentsReaching = cwd =>
  preloaders(projectRoots(cwd).flatMap(dir => agentsIn(join(dir, '.claude', 'agents'), 'project')));

/** Why the board may not write a skill or a state in `cwd`, or null: a folder on the board (a chat's, a named project's, a
 *  pinned one — or the repo holding a chat's worktree), there, never in CLAUDE_DIR. */
export function writableFolder(cwd) {
  if (typeof cwd !== 'string' || !isAbsolute(cwd)) return 'no folder';
  const dir = resolve(cwd);

  if (inClaudeDir(dir)) return 'a folder in Claude Code’s own: the board writes nothing there';
  const known = [...boardCwds()].some(folder => folder === dir || projectDir(folder) === dir);

  if (!known) return 'not a folder on the board';

  try {
    if (!statSync(dir).isDirectory()) return 'not a folder';
  } catch {
    return 'not there';
  }

  return null;
}

const YOURS = () => resolve(CLAUDE_DIR, 'skills');

/** Why the board may not write a skill's files, or null (2026-12-12): a project's, in a folder on the board; or yours,
 *  a skill folder right in `<CLAUDE_DIR>/skills` — the one place under CLAUDE_DIR it writes. claude.ai's sync and a
 *  plugin's update rewrite theirs, and an old command of yours is in `commands/`, not there. */
function skillWriteWhy(skill, projects) {
  if (skill.scope === 'synced') return 'claude.ai’s sync rewrites it: change it on claude.ai';
  if (skill.scope === 'plugin') return 'its plugin’s update rewrites it';

  if (skill.scope === 'personal') {
    return skill.kind === 'skill' && dirname(resolve(skill.dir)) === YOURS()
      ? null
      : 'under ~/.claude the board writes your skills alone, in ~/.claude/skills';
  }

  if (inClaudeDir(skill.dir)) return 'a folder in Claude Code’s own';
  return skill.at.some(cwd => projects[cwd]?.writable) ? null : 'not a folder on the board';
}

/** A file written beside itself and renamed over, so no reader ever finds half of it; `mode` the one it had. */
export function writeOver(file, text, mode = null) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.peix-${process.pid}-${Date.now()}`;

  writeFileSync(tmp, text, mode === null ? {} : { mode }); // nobody reads it meanwhile who could not read the file
  if (mode !== null) chmodSync(tmp, mode);
  renameSync(tmp, file);
}

/** A skill's state in a folder (2026-12-12): one key of `skillOverrides` in its `.claude/settings.local.json` — the file
 *  Claude Code's /skills writes too —, read again just before, everything else in it kept, who may read it too (it can hold
 *  tokens), and one that is a link written where it leads. On is no entry. */
export function setSkillState(cwd, name, state) {
  const why = writableFolder(cwd);

  if (why) return { code: 400, error: `not set: ${why}` };
  if (!CALL_NAME.test(String(name || ''))) return { code: 400, error: 'not a skill’s name' };
  if (!SKILL_STATES.includes(state)) return { code: 400, error: `a state is one of ${SKILL_STATES.join(', ')}` };

  const file = join(resolve(cwd), '.claude', 'settings.local.json');
  const there = existsSync(file);
  const real = there ? realpathSync(file) : file;
  let config = {};

  if (there && lstatSync(file).isSymbolicLink() && inClaudeDir(real)) {
    return { code: 400, error: `not set: ${file} is a link into Claude Code’s own folder` };
  }

  if (there) {
    config = jsonAt(file);

    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      return { code: 409, error: `${file} does not parse: the board writes nothing over it` };
    }
  }

  const overrides = {
    ...(config.skillOverrides && typeof config.skillOverrides === 'object' ? config.skillOverrides : {}),
  };

  if (state === 'on') delete overrides[name];
  else overrides[name] = state;
  const next = { ...config, skillOverrides: overrides };

  if (!Object.keys(overrides).length) delete next.skillOverrides;
  writeOver(real, `${JSON.stringify(next, null, 2)}\n`, there ? statSync(real).mode & 0o7777 : null);
  return { code: 200, file, state };
}

const titleOf = name => name.replace(/-/g, ' ').replace(/^./, letter => letter.toUpperCase());

/** A skill begun in a folder (2026-12-12): its folder and a SKILL.md of two lines and a heading, for you to fill in —
 *  in a project's `.claude/skills`, or `where: 'yours'` in `<CLAUDE_DIR>/skills`. */
export function makeSkill(cwd, name, description, where = 'project') {
  const yours = where === 'yours';
  const why = yours ? null : writableFolder(cwd);

  if (why) return { code: 400, error: `not made: ${why}` };

  if (!SKILL_NAME.test(String(name || ''))) {
    return { code: 400, error: 'a skill’s name is lowercase letters, digits and hyphens, 64 at most' };
  }

  if (yours && name === 'synced') return { code: 400, error: 'synced is claude.ai’s folder' };

  const words = String(description || '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!words) return { code: 400, error: 'a skill needs a description: it is how Claude knows when to use it' };
  if (words.length > 1024) return { code: 400, error: 'a description of 1024 characters at most' };
  const dir = yours ? join(YOURS(), name) : join(resolve(cwd), '.claude', 'skills', name);

  if (existsSync(dir)) return { code: 409, error: `${name} is there already` };
  const file = join(dir, 'SKILL.md');

  writeOver(file, `---\nname: ${name}\ndescription: ${JSON.stringify(words)}\n---\n\n# ${titleOf(name)}\n\n`);
  return { code: 201, dir, file };
}

const sizeOf = dir => {
  let total = 0;

  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) {
      try {
        total += statSync(join(entry.parentPath ?? entry.path, entry.name)).size;
      } catch {
        // gone while counted: it adds nothing
      }
    }

    if (total > COPY_MAX) break;
  }

  return total;
};

/** A copy of a skill the board knows into a folder's `.claude/skills` (2026-12-12): yours, claude.ai's or a plugin's
 *  into a project, or one project's into another. Never over a folder there; never more than COPY_MAX. */
export function copySkill(fromDir, cwd) {
  const why = writableFolder(cwd);

  if (why) return { code: 400, error: `not copied: ${why}` };
  const known = skillsFor([cwd]).skills.find(skill => skill.kind === 'skill' && skill.dir === fromDir);

  const other =
    !known &&
    boardFolders()
      .map(folder => skillsFor([folder]).skills.find(skill => skill.kind === 'skill' && skill.dir === fromDir))
      .find(Boolean);

  const skill = known || other;

  if (!skill) return { code: 404, error: 'not a skill the board knows' };
  const dir = join(resolve(cwd), '.claude', 'skills', basename(skill.dir));

  if (skill.scope === 'project' && skill.at.includes(resolve(cwd))) {
    return { code: 409, error: 'it is this folder’s already' };
  }

  if (existsSync(dir)) return { code: 409, error: `${basename(skill.dir)} is there already` };

  if (sizeOf(skill.dir) > COPY_MAX) return { code: 413, error: 'over 20 MB: copy it by hand' };
  mkdirSync(dirname(dir), { recursive: true });
  // one that is a link to its folder: the folder, not the link, which is of use on this Mac alone (2026-12-26)
  cpSync(realpathSync(skill.dir), dir, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true });
  return { code: 201, dir, name: skill.name };
}

/** The folders on the board, each a repo's own (a worktree's chat counts as its repo's). */
export const boardFolders = () => [...new Set([...boardCwds()].map(projectDir))];

/** A skill's page: its SKILL.md whole, its frontmatter's fields as written, its files. Only a skill the board lists. */
export function skillPage(dir, cwds) {
  const skill = skillsFor(cwds.length ? cwds : boardFolders()).skills.find(known => known.dir === dir);

  if (!skill) return { code: 404, error: 'not a skill the board knows' };
  let text = '';

  try {
    text = readFileSync(skill.file, 'utf8').slice(0, SKILL_FILE_MAX);
  } catch {
    // gone since it was listed: the page says it has nothing
  }

  const { fields, body } = skillFront(text);

  return {
    code: 200,
    skill,
    body: body.replace(/^(?:[ \t]*\r?\n)+/, ''),
    fields: fields || {},
    files: skill.kind === 'command' ? { files: [], more: 0 } : filesOf(skill.dir),
    cut: text.length >= SKILL_FILE_MAX,
  };
}

// ---- a skill's files, read and written by the editor (2026-12-12) ------------------------------------------------
// One file of a skill the board lists, by its path inside the folder as the Files tab names it: never a link, never
// out of the folder as the disk has it. A save carries the hash of what was opened, and one over a change made since
// (a chat improved it, a pull) is refused with the text as it is now. Text alone, SKILL_FILE_MAX at most; written beside
// itself and renamed over, its mode kept, a file of CRLF lines kept so.
export const textHash = text => createHash('sha256').update(text).digest('hex');

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }); // a BOM is the file's, kept

function skillFileAt(dir, path) {
  const skill = skillsFor(boardFolders(), { lean: true }).skills.find(known => known.dir === dir);

  if (!skill) return { code: 404, error: 'not a skill the board knows' };
  const rel = skill.kind === 'command' ? basename(skill.file) : String(path || 'SKILL.md');

  const listed =
    skill.kind === 'command'
      ? !path || path === rel
      : filesOf(skill.dir).files.some(file => file.path === rel && !file.link);

  if (!listed) return { code: 404, error: 'not one of its files' };
  const file = skill.kind === 'command' ? skill.file : join(skill.dir, rel);

  try {
    const home = realpathSync(skill.kind === 'command' ? dirname(skill.file) : skill.dir);

    if (!realpathSync(file).startsWith(`${home}${sep}`)) return { code: 404, error: 'not inside its folder' };
  } catch {
    return { code: 404, error: 'not there' };
  }

  return { skill, file, path: rel };
}

/** What the disk has: its text unless it is past SKILL_FILE_MAX or not UTF-8 text. */
export function fileText(file) {
  const stat = statSync(file);

  if (!stat.isFile()) return { stat, big: false, binary: true };
  if (stat.size > SKILL_FILE_MAX) return { stat, big: true, binary: false };
  const bytes = readFileSync(file);

  if (bytes.includes(0)) return { stat, big: false, binary: true };

  try {
    return { stat, big: false, binary: false, text: utf8.decode(bytes) };
  } catch {
    return { stat, big: false, binary: true };
  }
}

/** A file to edit: its text and hash — or, `known` its hash still, that it is the same. */
export function readSkillFile(dir, path, known = '') {
  const at = skillFileAt(dir, path);

  if (at.error) return at;
  let read;

  try {
    read = fileText(at.file);
  } catch {
    return { code: 404, error: 'not there' };
  }

  const hash = read.text === undefined ? '' : textHash(read.text);

  if (known && hash === known) return { code: 200, same: true, hash };

  return {
    code: 200,
    path: at.path,
    file: at.file,
    hash,
    size: read.stat.size,
    mtime: read.stat.mtimeMs,
    big: read.big,
    binary: read.binary,
    script: SCRIPT_EXT.test(at.file) || (read.stat.mode & 0o111) !== 0,
    writeWhy: read.big
      ? `over ${SKILL_FILE_MAX / 1024} kB: open it in your editor`
      : read.binary
        ? 'not text: open it in your editor'
        : at.skill.writeWhy,
    ...(read.text === undefined ? {} : { text: read.text }),
  };
}

/** A file saved: only where the board may write, only text, only over the text `base` hashes. */
export function writeSkillFile(dir, path, text, base) {
  const at = skillFileAt(dir, path);

  if (at.error) return at;
  if (at.skill.writeWhy) return { code: 403, error: `not saved: ${at.skill.writeWhy}` };
  if (typeof text !== 'string' || text.includes('\0')) return { code: 400, error: 'not text' };
  if (Buffer.byteLength(text) > SKILL_FILE_MAX) return { code: 413, error: `over ${SKILL_FILE_MAX / 1024} kB` };
  let now;

  try {
    now = fileText(at.file);
  } catch {
    return { code: 404, error: 'not there' };
  }

  if (now.text === undefined) return { code: 400, error: 'not a text file the board edits' };

  if (textHash(now.text) !== base) {
    return { code: 409, error: 'it changed since you opened it', text: now.text, hash: textHash(now.text) };
  }

  const out = /\r\n/.test(now.text) && !text.includes('\r') ? text.replace(/\n/g, '\r\n') : text;

  writeOver(at.file, out, now.stat.mode & 0o7777);
  return { code: 200, hash: textHash(out), mtime: statSync(at.file).mtimeMs, size: Buffer.byteLength(out) };
}

// ---- the gallery: what the marketplaces you added offer (2026-12-12) ---------------------------------------------
// Read from their clones on disk (`known_marketplaces.json` → each `installLocation`'s `.claude-plugin/marketplace.json`),
// never fetched: a marketplace is as fresh as Claude Code last made it. A plugin whose source is in the clone says what
// it brings — its skills, agents, commands, hooks, MCP servers, scripts —, one elsewhere only its description.
const galleryRead = { key: '', value: null };

export function gallery() {
  const known = jsonAt(join(CLAUDE_DIR, 'plugins', 'known_marketplaces.json')) || {};
  const installed = jsonAt(join(CLAUDE_DIR, 'plugins', 'installed_plugins.json'))?.plugins || {};
  const stamps = [];

  for (const market of Object.values(known)) {
    try {
      stamps.push(statSync(join(market.installLocation, '.claude-plugin', 'marketplace.json')).mtimeMs);
    } catch {
      stamps.push(0);
    }
  }

  const key = `${JSON.stringify(Object.keys(known))}:${stamps.join(',')}:${Object.keys(installed).join(',')}`;

  if (galleryRead.key === key) return galleryRead.value;

  const markets = [];

  for (const [name, market] of Object.entries(known)) {
    const loc = typeof market?.installLocation === 'string' ? market.installLocation : null;
    const listing = loc && jsonAt(join(loc, '.claude-plugin', 'marketplace.json'));

    if (!listing) {
      markets.push({ name, plugins: [], missing: true });
      continue;
    }

    const plugins = (listing.plugins || [])
      .filter(plugin => typeof plugin?.name === 'string')
      .map(plugin => {
        const local =
          typeof plugin.source === 'string' && plugin.source.startsWith('./') ? resolve(loc, plugin.source) : null;

        const inside = local && local.startsWith(`${resolve(loc)}${sep}`) && existsSync(local) ? local : null;

        return {
          name: plugin.name,
          key: `${plugin.name}@${name}`,
          description: snippet(stringOf(plugin.description), 400),
          category: stringOf(plugin.category),
          author: stringOf(plugin.author?.name),
          homepage: /^https:\/\//.test(stringOf(plugin.homepage)) ? plugin.homepage : '',
          installed: !!installed[`${plugin.name}@${name}`],
          ...(inside ? { brings: bringsOf(inside) } : {}),
        };
      });

    markets.push({ name, plugins });
  }

  galleryRead.key = key;
  galleryRead.value = { markets };
  return galleryRead.value;
}

/** What a plugin in a clone would install: its parts, by name where they have one. */
function bringsOf(dir) {
  const count = (sub, test) => {
    try {
      return readdirSync(join(dir, sub), { withFileTypes: true }).filter(test).length;
    } catch {
      return 0;
    }
  };

  const skills = skillsIn(join(dir, 'skills'), 'plugin').map(skill => ({
    name: skill.name,
    description: snippet(skill.description, 200),
    scripts: skill.scripts,
    shell: skill.shell,
  }));

  return {
    skills,
    agents: count('agents', entry => entry.name.endsWith('.md')),
    commands: count('commands', entry => entry.name.endsWith('.md')),
    hooks: existsSync(join(dir, 'hooks')) || !!jsonAt(join(dir, '.claude-plugin', 'plugin.json'))?.hooks,
    mcp: existsSync(join(dir, '.mcp.json')) || !!jsonAt(join(dir, '.claude-plugin', 'plugin.json'))?.mcpServers,
    scripts: skills.some(skill => skill.scripts) || existsSync(join(dir, 'bin')) || existsSync(join(dir, 'scripts')),
  };
}
