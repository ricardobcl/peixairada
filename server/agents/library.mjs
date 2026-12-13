// Agents: every custom agent a chat on the board can reach, read where Claude Code reads them
// (code.claude.com/docs/en/sub-agents): a project's `.claude/agents` in its folder and each above it to the repo's root,
// yours in `<CLAUDE_DIR>/agents`, each installed plugin's `agents/` as `<plugin>:<name>` (a subfolder of a plugin's is
// part of the name, `<plugin>:<sub>:<name>`); each folder read to three levels down. Who wins a name is the reverse of
// skills: the nearest folder's, then yours, then a plugin's. Claude Code's own are only ever seen in the listing a chat's
// transcript records (skills-usage.mjs). One reader for the library, Skills' "Preloaded by", the new chat's @ chip and
// `--agent`, and a card's agent colour.
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { CLAUDE_DIR, inClaudeDir } from '../env.mjs';
import {
  boardFolders,
  fileText,
  pluginsFor,
  projectRoots,
  skillFront,
  skillSettings,
  textHash,
  writableFolder,
  writeOver,
} from '../skills.mjs';
import { agentUsage } from '../skills-usage.mjs';
import { snippet } from '../transcript/text.mjs';

export const AGENT_NAME = /^\w[\w.-]{0,79}(?::[\w.-]{1,80}){0,3}$/; // a word's character first: never one CLI parsing away from an option
export const AGENT_FILE_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/; // a new agent's: lowercase letters, digits and hyphens, as the docs ask
export const AGENT_COLORS = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'];
export const AGENT_FILE_MAX = 256 * 1024;

// the keys Claude Code documents for an agent's frontmatter; another is said, never refused
export const AGENT_KEYS = [
  'name',
  'description',
  'tools',
  'disallowedTools',
  'model',
  'effort',
  'color',
  'permissionMode',
  'skills',
  'memory',
  'isolation',
  'background',
  'omitClaudeMd',
  'hooks',
  'mcpServers',
  'maxTurns',
];

const PLUGIN_IGNORES = ['hooks', 'mcpServers', 'permissionMode']; // the docs: a plugin's agent may not set these, and they are ignored
const SAME_KEY = { allowedtools: 'tools' }; // a skill's key for the same thing
const loose = key => key.toLowerCase().replace(/[-_]/g, '');

// Claude Code's own, as the picker offered them before any chat's listing was read; `claude` is left out on purpose: as
// the chat itself it is the background job's prompt, not Claude as it starts
const AGENTS_OWN = [
  { name: 'Plan', description: 'Software architect: plans the change step by step, edits nothing' },
  { name: 'Explore', description: 'Read-only search across many files, the conclusion back' },
  { name: 'general-purpose', description: 'Researches, searches code and runs multi-step tasks' },
  { name: 'statusline-setup', description: 'Sets up Claude Code’s status line' },
];

const PICKER_SKIPS = new Set(['claude', 'fork']);
const stringOf = value => (typeof value === 'string' ? value : '');
const flag = value => value === true || value === 'true';

const listOf = value =>
  Array.isArray(value)
    ? value.map(String)
    : typeof value === 'string' && value
      ? value
          .split(/,(?![^(]*\))/)
          .map(item => item.trim())
          .filter(Boolean)
      : [];

const jsonAt = path => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};

/** An agent file's frontmatter, as skills' is read (lists, blocks, maps as their text); null with none. */
export const agentFront = text => skillFront(text).fields;

/** What a list row says of an agent: its description's first paragraph, before any examples. */
export const agentWords = description =>
  snippet(
    String(description || '')
      .split(/\n\s*\n|\bExamples?:|<example>/i)[0]
      .replace(/\\n/g, ' '),
    200,
  );

/** The tools part of an agent's line in the listing, as Claude Code writes it: its tools, all but some, or all. */
const toolsSaid = (tools, denied) =>
  tools.length ? tools.join(', ') : denied.length ? `All tools except ${denied.join(', ')}` : '*';

/** What the board can say is off in an agent's file, before it knows where else the name is. */
function agentProblems(fields, file, scope) {
  const own = stringOf(fields.name).trim();
  const color = stringOf(fields.color).trim();
  const out = [];

  if (!stringOf(fields.description).trim()) out.push('no description: Claude has nothing to pick it by');
  if (!own) out.push(`no name: the docs ask for one, and the board shows the file’s, ${basename(file, '.md')}`);
  else if (!AGENT_FILE_NAME.test(own)) out.push(`named ${own}: a name is lowercase letters, digits and hyphens`);
  if (own && !AGENT_NAME.test(own)) out.push('a name --agent cannot take');

  for (const key of Object.keys(fields)) {
    if (AGENT_KEYS.includes(key)) continue;
    const meant = SAME_KEY[loose(key)] || AGENT_KEYS.find(known => loose(known) === loose(key));

    out.push(meant ? `${key}: Claude Code reads ${meant}` : `${key}: not one of the keys Claude Code documents`);
  }

  if (color && !AGENT_COLORS.includes(color)) out.push(`colour ${color}: Claude Code knows ${AGENT_COLORS.join(', ')}`);

  if (scope === 'plugin') {
    for (const key of PLUGIN_IGNORES.filter(ignored => ignored in fields)) {
      out.push(`${key}: Claude Code ignores it in a plugin’s agent`);
    }
  }

  return out;
}

/** One agent's record: what the list, its page and its facts read. `scope` says where it lives; `call` is the name a
 *  chat runs it by. */
function agentAt(file, scope, more = {}) {
  let text;
  let stat;

  try {
    stat = statSync(file);
    text = readFileSync(file, 'utf8').slice(0, AGENT_FILE_MAX);
  } catch {
    return null;
  }

  const { fields, body } = skillFront(text);

  if (!fields) return null; // no frontmatter: a note beside the agents, not one of them
  const name = stringOf(fields.name).trim() || basename(file, '.md');
  const description = stringOf(fields.description).trim();
  const tools = listOf(fields.tools);
  const denied = listOf(fields.disallowedTools);
  const call = more.prefix ? `${more.prefix}:${more.sub || ''}${name}` : name;
  const color = stringOf(fields.color).trim();

  return {
    id: file,
    name,
    call,
    scope,
    kind: 'agent',
    file,
    root: more.root || dirname(file),
    plugin: more.plugin || null,
    on: more.on ?? true, // a plugin's: enabled for the folder asked about
    description,
    words: agentWords(description),
    tools,
    denied,
    model: stringOf(fields.model),
    effort: stringOf(fields.effort),
    color: AGENT_COLORS.includes(color) ? color : null,
    colorSaid: color,
    permissionMode: stringOf(fields.permissionMode),
    skills: listOf(fields.skills),
    memory: stringOf(fields.memory),
    isolation: stringOf(fields.isolation),
    background: flag(fields.background),
    omitClaudeMd: flag(fields.omitClaudeMd),
    maxTurns: stringOf(fields.maxTurns),
    hooks: !!fields.hooks,
    mcp: !!fields.mcpServers,
    keys: Object.keys(fields),
    listing: `- ${call}: ${description} (Tools: ${toolsSaid(tools, denied)})`.length, // its line, as Claude Code writes it
    lines: text.split('\n').length,
    bodyLines: body.split('\n').filter(line => line.trim()).length,
    bytes: stat.size,
    problems: agentProblems(fields, file, scope),
    mtime: stat.mtimeMs,
  };
}

/** Every agent file in `root` (a `.claude/agents`, a plugin's `agents/`) and its folders, three deep; a plugin's
 *  subfolder is part of its agents' names. */
export function agentsIn(root, scope, more = {}, sub = '', depth = 0) {
  let names;

  try {
    names = readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }

  const out = [];

  for (const entry of names.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.name.startsWith('.')) continue;
    const path = join(root, entry.name);
    let isDir = entry.isDirectory();

    if (entry.isSymbolicLink()) {
      try {
        isDir = statSync(path).isDirectory();
      } catch {
        continue;
      }
    }

    if (isDir) {
      if (depth < 3) out.push(...agentsIn(path, scope, more, `${sub}${entry.name}:`, depth + 1));
      continue;
    }

    if (!entry.name.endsWith('.md')) continue;
    const agent = agentAt(path, scope, { ...more, root: more.root || root, sub: more.prefix ? sub : '' });

    if (agent) out.push(agent);
  }

  return out;
}

/** A folder's own agents, nearest folder first, each with the folder it is in (`near`: 0 the folder itself). */
const folderAgents = cwd =>
  projectRoots(cwd).flatMap((dir, near) =>
    agentsIn(join(dir, '.claude', 'agents'), 'project', { root: join(dir, '.claude', 'agents') }).map(agent => ({
      ...agent,
      near,
      folder: dir,
    })),
  );

/** What a folder's settings say of agents: the `Agent(…)` (or `Task(…)`) deny rules and the agent every chat there
 *  starts as (`agent`: local over the folder's over yours). Read, never written. */
export function agentSettings(cwd) {
  const files = [
    ['yours', join(CLAUDE_DIR, 'settings.json')],
    ['project', join(cwd, '.claude', 'settings.json')],
    ['local', join(cwd, '.claude', 'settings.local.json')],
  ];

  const deny = [];
  let setting = null;

  for (const [from, file] of files) {
    const config = existsSync(file) ? jsonAt(file) : null;

    if (!config) continue;

    for (const rule of config.permissions?.deny || []) {
      const said = /^(?:Agent|Task)(?:\(([^)\s]+)\))?$/.exec(String(rule));

      if (said) deny.push({ name: said[1] || '*', from, file, rule: String(rule) });
    }

    if (typeof config.agent === 'string' && config.agent) setting = { name: config.agent, from, file };
  }

  return { deny, setting };
}

/** Claude Code's own agents, as the newest listing that named each said it: its words and its line's length. */
export function builtinAgents() {
  const out = new Map();

  for (const listing of Object.values(agentUsage().listings)) {
    for (const name of listing.builtin) {
      const had = out.get(name);

      if (!had || String(listing.at) > String(had.at)) {
        const line = listing.lines[name] || '';

        out.set(name, {
          name,
          line,
          words: line.replace(/^- [^:]+:\s?/, '').replace(/\s*\(Tools: [^)]*\)\s*$/, ''),
          tools: /\(Tools: ([^)]*)\)\s*$/.exec(line)?.[1] || '',
          chars: line.length,
          at: listing.at,
        });
      }
    }
  }

  return [...out.values()].sort((left, right) => left.name.localeCompare(right.name));
}

const YOURS = () => resolve(CLAUDE_DIR, 'agents');

/** Why the board may not write an agent's file, or null: a project's, in a folder on the board; or yours, under
 *  `<CLAUDE_DIR>/agents` — with skills', the one place under CLAUDE_DIR it writes. A plugin's update rewrites its own. */
function agentWriteWhy(agent, projects) {
  if (agent.scope === 'plugin') return 'its plugin’s update rewrites it';

  if (agent.scope === 'personal') {
    return resolve(agent.file).startsWith(`${YOURS()}${sep}`)
      ? null
      : 'under ~/.claude the board writes your agents alone, in ~/.claude/agents';
  }

  if (inClaudeDir(agent.file)) return 'a folder in Claude Code’s own';
  return agent.at.some(cwd => projects[cwd]?.writable) ? null : 'not a folder on the board';
}

/** Every agent a chat in any of `cwds` can reach: each folder's own (`at` the folders asked about), yours, the plugins',
 *  and Claude Code's own from the listings. Per folder: who wins each name (`shadowed`: loser → winner), two files of
 *  one folder with one name (`twins`), its deny rules and default agent. Each says whether the board may write it. */
export function agentLibrary(cwds) {
  const folders = [...new Set(cwds.filter(cwd => typeof cwd === 'string' && isAbsolute(cwd)).map(cwd => resolve(cwd)))];
  const byId = new Map();
  const projects = {};

  const add = (agent, at = null) => {
    const had = byId.get(agent.id);

    if (had) {
      if (at && !had.at.includes(at)) had.at.push(at);
      return;
    }

    const { near, folder, ...rest } = agent;

    byId.set(agent.id, { ...rest, at: at ? [at] : [] });
  };

  const personal = agentsIn(YOURS(), 'personal');

  for (const agent of personal) add(agent);
  const anySettings = skillSettings(folders[0] || CLAUDE_DIR);
  const plugins = pluginsFor(anySettings);

  for (const plugin of plugins) {
    for (const agent of agentsIn(join(plugin.at, 'agents'), 'plugin', { prefix: plugin.name, plugin: plugin.key })) {
      add({ ...agent, on: plugin.on });
    }
  }

  const builtins = builtinAgents();
  const builtinNames = new Set(builtins.map(builtin => builtin.name));

  for (const cwd of folders) {
    const own = folderAgents(cwd);

    for (const agent of own) add(agent, cwd);

    // who wins a name here: the nearest folder's, then yours, then a plugin's (named apart, so seldom)
    const reach = [...own, ...personal.map(agent => ({ ...agent, near: 1000 }))];
    const winner = new Map();

    for (const agent of reach) {
      const had = winner.get(agent.call);

      if (!had || agent.near < had.near) winner.set(agent.call, agent);
    }

    const shadowed = {};
    const twins = {};

    for (const agent of reach) {
      const won = winner.get(agent.call);

      if (won && won.id !== agent.id) {
        if (won.near === agent.near) twins[agent.id] = won.id;
        else shadowed[agent.id] = won.id;
      }
    }

    const settings = agentSettings(cwd);

    projects[cwd] = {
      roots: projectRoots(cwd).filter(dir => existsSync(join(dir, '.claude'))),
      shadowed,
      twins,
      deny: settings.deny,
      setting: settings.setting,
      plugins: Object.fromEntries(pluginsFor(skillSettings(cwd)).map(plugin => [plugin.key, plugin.on])),
      writable: writableFolder(cwd) === null,
    };
  }

  const agents = [...byId.values()];

  for (const agent of agents) {
    agent.writeWhy = agentWriteWhy(agent, projects);
    if (builtinNames.has(agent.call)) agent.sameAsBuiltin = true;
  }

  return {
    agents,
    builtins,
    projects,
    personal: { dir: YOURS() },
    plugins: plugins.map(({ key, name, market, version }) => ({ key, name, market, version })),
  };
}

/** Every agent a chat in `cwd` can start as, nearest first — a name taken once —, and the agent its settings start it
 *  as: the new chat's @ chip and `--agent`. A plugin's only while it is on there; Claude Code's own as the listings name
 *  them (but `claude`), or the four it always had. */
export function agentsFor(cwd) {
  const list = [];
  const seen = new Set();

  const add = agent => {
    if (!seen.has(agent.name)) {
      seen.add(agent.name);
      list.push(agent);
    }
  };

  const row = (agent, source, more = {}) => ({
    name: agent.call,
    description: agent.words,
    model: agent.model,
    color: agent.color,
    source,
    ...more,
  });

  const usable = agent => !agent.name.includes(':') && AGENT_NAME.test(agent.call);

  for (const agent of folderAgents(cwd).filter(usable)) add(row(agent, 'folder', { at: agent.folder }));
  for (const agent of agentsIn(YOURS(), 'personal').filter(usable)) add(row(agent, 'user'));

  for (const plugin of pluginsFor(skillSettings(cwd)).filter(plugin => plugin.on)) {
    agentsIn(join(plugin.at, 'agents'), 'plugin', { prefix: plugin.name, plugin: plugin.key })
      .filter(usable)
      .forEach(agent => add(row(agent, 'plugin', { plugin: plugin.name })));
  }

  const listed = builtinAgents().filter(builtin => !PICKER_SKIPS.has(builtin.name));
  const own = listed.length ? listed.map(builtin => ({ name: builtin.name, description: builtin.words })) : AGENTS_OWN;

  for (const agent of own) {
    add({ ...agent, description: agentWords(agent.description), model: '', color: null, source: 'builtin' });
  }

  const { setting } = agentSettings(cwd);

  return {
    agents: list,
    setting: setting && {
      name: setting.name,
      from: { yours: 'user', project: 'folder', local: 'local' }[setting.from],
    },
  };
}

/** The colour Claude Code draws a chat's agent in, for its card (looked up again a minute on). */
const agentLook = new Map();

export function agentColor(cwd, name) {
  if (!cwd || !name) return null;

  const key = `${cwd}\0${name}`;
  const hit = agentLook.get(key);

  if (hit && Date.now() - hit.at < 60_000) return hit.color;
  let color = null;

  try {
    color = agentsFor(cwd).agents.find(agent => agent.name === name)?.color || null;
  } catch {
    // the folder's agents do not read: no colour
  }

  if (agentLook.size > 500) agentLook.clear();
  agentLook.set(key, { at: Date.now(), color });
  return color;
}

/** An agent's page: its file whole, its frontmatter's fields as written. Only an agent the board lists. */
export function agentPage(file, cwds) {
  const agent = agentLibrary(cwds.length ? cwds : boardFolders()).agents.find(known => known.file === file);

  if (!agent) return { code: 404, error: 'not an agent the board knows' };
  let text = '';

  try {
    text = readFileSync(agent.file, 'utf8').slice(0, AGENT_FILE_MAX);
  } catch {
    // gone since it was listed: the page says it has nothing
  }

  const { fields, body } = skillFront(text);

  return {
    code: 200,
    agent,
    body: body.replace(/^(?:[ \t]*\r?\n)+/, ''),
    fields: fields || {},
    cut: text.length >= AGENT_FILE_MAX,
    rel: agent.scope === 'plugin' ? relative(agent.root, agent.file) : basename(agent.file),
  };
}

// ---- an agent's file, read and written by the editor ----------------------------------------------------------------
// As a skill's are (skills.mjs): only a file the library lists, never through a link, never out of its folder as the
// disk has it; a save carries the hash of what was opened, and one over a change made since is refused with the text as
// it is now. Text alone, AGENT_FILE_MAX at most, written beside itself and renamed over, its mode and CRLF kept.
function agentFileAt(file) {
  const agent = agentLibrary(boardFolders()).agents.find(known => known.file === file);

  if (!agent) return { code: 404, error: 'not an agent the board knows' };
  let link;

  try {
    link = lstatSync(file).isSymbolicLink();

    if (!link && !realpathSync(file).startsWith(`${realpathSync(agent.root)}${sep}`)) {
      return { code: 404, error: 'not inside its folder' };
    }
  } catch {
    return { code: 404, error: 'not there' };
  }

  return { agent, writeWhy: link ? 'a link: open it in your editor' : agent.writeWhy };
}

/** An agent's file to edit: its text and hash — or, `known` its hash still, that it is the same. */
export function readAgentFile(file, known = '') {
  const at = agentFileAt(file);

  if (at.error) return at;
  let read;

  try {
    read = fileText(file);
  } catch {
    return { code: 404, error: 'not there' };
  }

  const hash = read.text === undefined ? '' : textHash(read.text);

  if (known && hash === known) return { code: 200, same: true, hash };

  return {
    code: 200,
    path: basename(file),
    file,
    hash,
    size: read.stat.size,
    mtime: read.stat.mtimeMs,
    big: read.big,
    binary: read.binary,
    script: false,
    writeWhy: read.big
      ? `over ${AGENT_FILE_MAX / 1024} kB: open it in your editor`
      : read.binary
        ? 'not text: open it in your editor'
        : at.writeWhy,
    ...(read.text === undefined ? {} : { text: read.text }),
  };
}

/** An agent's file saved: only where the board may write, only text, only over the text `base` hashes. */
export function writeAgentFile(file, text, base) {
  const at = agentFileAt(file);

  if (at.error) return at;
  if (at.writeWhy) return { code: 403, error: `not saved: ${at.writeWhy}` };
  if (typeof text !== 'string' || text.includes('\0')) return { code: 400, error: 'not text' };
  if (Buffer.byteLength(text) > AGENT_FILE_MAX) return { code: 413, error: `over ${AGENT_FILE_MAX / 1024} kB` };
  let now;

  try {
    now = fileText(file);
  } catch {
    return { code: 404, error: 'not there' };
  }

  if (now.text === undefined) return { code: 400, error: 'not a text file the board edits' };

  if (textHash(now.text) !== base) {
    return { code: 409, error: 'it changed since you opened it', text: now.text, hash: textHash(now.text) };
  }

  const out = /\r\n/.test(now.text) && !text.includes('\r') ? text.replace(/\n/g, '\r\n') : text;

  writeOver(file, out, now.stat.mode & 0o7777);
  return { code: 200, hash: textHash(out), mtime: statSync(file).mtimeMs, size: Buffer.byteLength(out) };
}

// ---- an agent begun or copied (a describe or a chat's draft is a chat the page starts, which you watch) -------------
const titleOf = name => name.replace(/-/g, ' ').replace(/^./, letter => letter.toUpperCase());

/** An agent begun blank: `<name>.md` with its name, your words and a heading, for you to write — in a project's
 *  `.claude/agents`, or `where: 'yours'` in `<CLAUDE_DIR>/agents`. */
export function makeAgent(cwd, name, description, where = 'project') {
  const yours = where === 'yours';
  const why = yours ? null : writableFolder(cwd);

  if (why) return { code: 400, error: `not made: ${why}` };

  if (!AGENT_FILE_NAME.test(String(name || ''))) {
    return { code: 400, error: 'an agent’s name is lowercase letters, digits and hyphens, 64 at most' };
  }

  const words = String(description || '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!words) {
    return { code: 400, error: 'an agent needs a description: it is how Claude knows when to hand work to it' };
  }

  if (words.length > 1024) return { code: 400, error: 'a description of 1024 characters at most' };
  const file = join(yours ? YOURS() : join(resolve(cwd), '.claude', 'agents'), `${name}.md`);

  if (existsSync(file)) return { code: 409, error: `${name} is there already` };
  writeOver(file, `---\nname: ${name}\ndescription: ${JSON.stringify(words)}\n---\n\n# ${titleOf(name)}\n\n`);
  return { code: 201, file };
}

/** A copy of an agent the board knows into a folder's `.claude/agents`: yours or a plugin's into a project, or one
 *  project's into another. Never over a file there; never a plugin's that sets what a plugin's agent may not, which
 *  would come alive in a project. */
export function copyAgent(file, cwd) {
  const why = writableFolder(cwd);

  if (why) return { code: 400, error: `not copied: ${why}` };
  const agent = agentLibrary([cwd, ...boardFolders()]).agents.find(known => known.file === file);

  if (!agent) return { code: 404, error: 'not an agent the board knows' };

  if (agent.scope === 'project' && agent.at.includes(resolve(cwd)) && ownFolder(agent, cwd)) {
    return { code: 409, error: 'it is this folder’s already' };
  }

  const alive = agent.scope === 'plugin' ? PLUGIN_IGNORES.filter(key => agent.keys.includes(key)) : [];

  if (alive.length) {
    return { code: 409, error: `it sets ${alive.join(', ')}, which a project’s agent would run: copy it by hand` };
  }

  const to = join(resolve(cwd), '.claude', 'agents', basename(agent.file));

  if (existsSync(to)) return { code: 409, error: `${basename(agent.file)} is there already` };
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(agent.file, to);
  return { code: 201, file: to, name: agent.call };
}

/** Whether a project's agent is in `cwd`'s own `.claude/agents`, not one above it. */
const ownFolder = (agent, cwd) => resolve(agent.root) === join(resolve(cwd), '.claude', 'agents');
