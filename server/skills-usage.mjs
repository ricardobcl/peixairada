// What chats did with skills (2026-12-12, night, later still), read from every transcript under PROJECTS_DIR — the
// board's own edge: one place that sees every chat. Three kinds of line, as Claude Code 2.1 writes them (measured on
// this Mac; undocumented, so read defensively):
//   · Claude's pick: an assistant `tool_use` named `Skill`, `input.skill` the name it called; its folder comes after, in
//     a meta user line `Base directory for this skill: <dir>` whose `sourceToolUseID` is the call's id. The same call
//     can be written twice: one id, one use.
//   · yours: `<command-name>/<name></command-name>` in a user line, then the same meta line with no `sourceToolUseID`.
//   · the listing the model saw: an `attachment` of type `skill_listing` — `names`, and `content`, a `- name: words`
//     line each, after Claude Code's cut. The newest initial one of a chat is its listing.
// And what they did with agents, in the same pass:
//   · a run: an assistant `tool_use` named `Agent` (`Task` before), `input.subagent_type` its type (none: the default,
//     general-purpose; `fork` is a mode, kept as a type), `description` what it was asked; its result's `toolUseResult`
//     (`agentType`, `agentId`, `resolvedModel`, and run in the foreground `totalTokens`, `totalDurationMs`,
//     `totalToolUseCount`); a background run's totals in the `<usage>` of the `<task-notification>` it sends the chat
//     (`<subagent_tokens>…` or `subagent_tokens: …` lines). One taken in mid-turn is an attachment, not read here, so
//     a run with neither is summed from its own transcript: its last call's tokens, its tool calls, its first and last moment.
//   · the agents the model was told of: `agent_listing_delta` attachments — `addedTypes` with their `addedLines`,
//     `builtInTypes` (Claude Code's own), `removedTypes` —, folded per chat; an initial one starts it over.
// Read once whole, then from where it stopped as a file grows (a file that shrank is read again); a line no marker
// names is never parsed, but a sub-agent's, whose totals are counted from cheap matches. A chat's copies (/branch,
// /fork) carry its lines: a call's id, or a typed use's moment, counts once. Sub-agents' transcripts are their chat's, a
// workflow's too.
import { open, readdir, readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { CLAUDE_DIR, PROJECTS_DIR } from './env.mjs';

const CHUNK = 4 * 1024 * 1024;

// one expression, not a search for each: they are looked for in gigabytes (markedLines)
const MARKS =
  /"name":"(?:Skill|Agent|Task)"|Base directory for this skill|<command-name>\/|"skill_listing"|"agent_listing_delta"|"totalTokens"|<task-notification>/g;

const BASE_RE = /^Base directory for this skill:\s*(\S[^\n]*)/;
const COMMAND_RE = /<command-name>\/([^<\s]+)<\/command-name>/;
const STALE_MS = 4000; // a scan asked again within this is the last one's

// Claude Code's own count of each skill's uses, lifetime, in its config (`skillUsage`) — read, never written; another
// CLAUDE_DIR's config is beside it, as Claude Code places it
const CLAUDE_JSON =
  process.env.CLAUDE_JSON ||
  (resolve(CLAUDE_DIR) === join(homedir(), '.claude')
    ? join(homedir(), '.claude.json')
    : join(CLAUDE_DIR, '.claude.json'));

const files = new Map(); // path → { path, size, mtimeMs, offset, chat, sub, first, events, byTool, command, listing, runs, notes, agents, meta, own }
const scan = { running: null, at: 0, took: 0 };

/** The chat's folder a sub-agent's transcript is in, a workflow's a run's folder further down; null for a chat's own. */
function leadOf(path) {
  const dir = dirname(path);
  const agents = basename(dirname(dir)) === 'workflows' ? dirname(dirname(dir)) : dir;

  return basename(agents) === 'subagents' ? dirname(agents) : null;
}

function newFile(path) {
  const lead = leadOf(path);

  return {
    path,
    size: 0,
    mtimeMs: 0,
    offset: 0,
    chat: lead ? basename(lead) : basename(path, '.jsonl'),
    sub: !!lead,
    first: null,
    events: [],
    byTool: new Map(),
    command: null,
    listing: null,
    runs: new Map(), // an Agent call's id → its run
    notes: new Map(), // a call's id → what its notice said
    agents: null, // the agents the model was told of
    meta: null, // a sub-agent's .meta.json: its type and the call that started it
    own: { tokens: 0, tools: 0, last: null }, // a sub-agent's totals, from its own lines
  };
}

const NOTE_TOOL = /<tool-use-id>([^<]+)<\/tool-use-id>/;
const NOTE_STATUS = /<status>([^<]+)<\/status>/;
const NOTE_USAGE = /<usage>([\s\S]*?)<\/usage>/;

/** A number a notice's usage block says, in either way Claude Code has written it. */
const usageSaid = (block, key) => {
  const said = new RegExp(`<${key}>(\\d+)</${key}>|${key}:\\s*(\\d+)`).exec(block);

  return said ? Number(said[1] ?? said[2]) : null;
};

/** The agents of a listing line, folded into what the chat had: an initial one starts it over. */
function noteAgentListing(file, attachment, at, cwd) {
  if (attachment.isInitial || !file.agents) file.agents = { at, cwd, lines: {}, builtin: new Set() };
  const types = Array.isArray(attachment.addedTypes) ? attachment.addedTypes : [];
  const lines = Array.isArray(attachment.addedLines) ? attachment.addedLines : [];

  types.forEach((type, index) => {
    if (typeof type === 'string') file.agents.lines[type] = String(lines[index] || `- ${type}`).slice(0, 4000);
  });

  for (const type of Array.isArray(attachment.builtInTypes) ? attachment.builtInTypes : []) {
    if (typeof type === 'string') file.agents.builtin.add(type);
  }

  for (const type of Array.isArray(attachment.removedTypes) ? attachment.removedTypes : []) {
    delete file.agents.lines[type];
    file.agents.builtin.delete(type);
  }

  file.agents.at = at;
  file.agents.cwd = cwd || file.agents.cwd;
}

/** The same words in memory of their own. V8 keeps a regex's match as a pointer into the string it was found in, so one
 *  kept from a transcript's line holds its whole chunk (4 MB, 8 in two-byte text) for as long as `files` has it. The way
 *  through bytes is what makes it a copy. */
const detachedCopy = text => Buffer.from(text).toString();

/** A sub-agent's own line, by cheap matches: when, its tool calls, its last call's tokens (what Claude Code's totals
 *  count). `last` still points into the chunk: readOn copies it once the chunk's lines are read. */
function noteOwnLine(file, text) {
  const at = /"timestamp":"([^"]+)"/.exec(text)?.[1];

  if (at) file.own.last = at;
  if (!text.includes('"type":"assistant"')) return;
  file.own.tools += text.split('"type":"tool_use"').length - 1;
  const from = text.lastIndexOf('"usage":{');

  if (from < 0) return;
  const usage = text.slice(from, from + 600);
  const count = key => Number(new RegExp(`"${key}":(\\d+)`).exec(usage)?.[1] || 0);

  file.own.tokens =
    count('input_tokens') +
    count('cache_creation_input_tokens') +
    count('cache_read_input_tokens') +
    count('output_tokens');
}

/** The `- name: words` lines of a listing, each one's length. */
function listingOf(attachment, at, cwd) {
  const chars = {};
  const words = {};

  for (const line of String(attachment.content || '').split('\n')) {
    const match = /^- ([^:\s][^:]*?(?::[^:\s]+)?):\s?(.*)$/.exec(line);

    if (!match) continue;
    chars[match[1]] = line.length;
    words[match[1]] = detachedCopy(match[2].slice(0, 300));
  }

  for (const name of Array.isArray(attachment.names) ? attachment.names : []) chars[name] ??= name.length + 4;
  return { at, cwd, chars, words, total: Object.values(chars).reduce((sum, count) => sum + count + 1, 0) };
}

function noteLine(file, text) {
  let line;

  try {
    line = JSON.parse(text);
  } catch {
    return;
  }

  const at = line.timestamp || null;
  const cwd = typeof line.cwd === 'string' ? line.cwd : null;

  if (line.attachment?.type === 'agent_listing_delta') {
    if (!file.sub) noteAgentListing(file, line.attachment, at, cwd);
    return;
  }

  if (line.attachment?.type === 'skill_listing') {
    if (!line.attachment.isInitial && file.listing) {
      const more = listingOf(line.attachment, at, cwd);

      Object.assign(file.listing.chars, more.chars);
      Object.assign(file.listing.words, more.words);
      file.listing.total += more.total;
      file.listing.at = at;
    } else file.listing = listingOf(line.attachment, at, cwd);

    return;
  }

  const content = line.message?.content;
  const blocks = Array.isArray(content) ? content : [];

  if (line.type === 'assistant') {
    for (const block of blocks) {
      if (block?.type === 'tool_use' && (block.name === 'Agent' || block.name === 'Task') && block.id) {
        if (file.runs.has(block.id)) continue;
        const input = block.input || {};

        file.runs.set(block.id, {
          id: block.id,
          type: typeof input.subagent_type === 'string' && input.subagent_type ? input.subagent_type : null,
          asked: typeof input.description === 'string' ? input.description.slice(0, 200) : '',
          at,
          chat: file.chat,
          cwd,
          bg: input.run_in_background === true || input.run_in_background === 'true',
          agent: null,
          model: null,
          tokens: null,
          ms: null,
          tools: null,
          status: null,
        });

        continue;
      }

      if (block?.type !== 'tool_use' || block.name !== 'Skill' || typeof block.input?.skill !== 'string') continue;
      if (file.byTool.has(block.id)) continue;
      const event = { name: block.input.skill, dir: null, at, chat: file.chat, how: 'claude', cwd, id: block.id };

      file.byTool.set(block.id, event);
      file.events.push(event);
    }

    return;
  }

  if (line.type !== 'user') return;
  const result = line.toolUseResult;

  if (result && typeof result === 'object') {
    for (const block of blocks) {
      const run = block?.type === 'tool_result' && file.runs.get(block.tool_use_id);

      if (!run) continue;
      if (typeof result.agentType === 'string' && result.agentType) run.type = result.agentType;
      if (typeof result.agentId === 'string') run.agent = result.agentId;
      if (typeof result.resolvedModel === 'string') run.model = result.resolvedModel;
      if (result.isAsync === true) run.bg = true;
      if (Number.isFinite(result.totalTokens)) run.tokens = result.totalTokens;
      if (Number.isFinite(result.totalDurationMs)) run.ms = result.totalDurationMs;
      if (Number.isFinite(result.totalToolUseCount)) run.tools = result.totalToolUseCount;
      if (typeof result.status === 'string' && result.status !== 'async_launched') run.status = result.status;
    }
  }

  const raw =
    typeof content === 'string' ? content : blocks.map(block => (block?.type === 'text' ? block.text : '')).join('\n');

  if (raw.includes('<task-notification>')) {
    const tool = NOTE_TOOL.exec(raw)?.[1];

    if (tool) {
      const usage = NOTE_USAGE.exec(raw)?.[1] || '';

      file.notes.set(tool, {
        status: NOTE_STATUS.exec(raw)?.[1] || null,
        tokens: usageSaid(usage, 'subagent_tokens') ?? usageSaid(usage, 'total_tokens'),
        tools: usageSaid(usage, 'tool_uses'),
        ms: usageSaid(usage, 'duration_ms'),
        at,
      });
    }

    return;
  }

  const command = COMMAND_RE.exec(raw);

  if (command && !line.isMeta) {
    file.command = { name: command[1], at };
    return;
  }

  const base = line.isMeta && BASE_RE.exec(raw.trimStart());

  if (!base) return;
  const dir = base[1].trim();

  if (line.sourceToolUseID) {
    const event = file.byTool.get(line.sourceToolUseID);

    if (event) event.dir = dir;
    return;
  }

  const name = file.command?.name || basename(dir);

  file.command = null;
  file.events.push({ name, dir, at, chat: file.chat, how: 'you', cwd, id: null });
}

/** The lines a mark stands in, each decoded by itself: nearly all of a transcript is in none, and is only looked through.
 *  `bytes`: the same lines as latin1, so a place in it is a place in `lines`. */
function* markedLines(lines, bytes) {
  for (let from = 0, mark; ;) {
    MARKS.lastIndex = from;
    mark = MARKS.exec(bytes);
    if (!mark) return;
    const end = bytes.indexOf('\n', mark.index);

    from = end < 0 ? bytes.length : end;
    yield lines.toString('utf8', bytes.lastIndexOf('\n', mark.index) + 1, from);
  }
}

/** A sub-agent's .meta.json, read until it is there: its type and the call that started it. */
async function readMeta(path, file) {
  try {
    const meta = JSON.parse(await readFile(`${path.slice(0, -'.jsonl'.length)}.meta.json`, 'utf8'));

    file.meta = {
      type: typeof meta.agentType === 'string' ? meta.agentType : null,
      tool: typeof meta.toolUseId === 'string' ? meta.toolUseId : null,
    };
  } catch {
    // not written yet, or not one Claude Code wrote: asked again as the transcript grows
  }
}

async function readOn(path, file, size) {
  if (file.sub && !file.meta) await readMeta(path, file);
  const handle = await open(path, 'r');

  try {
    let offset = file.offset;
    let rest = Buffer.alloc(0);

    while (offset < size) {
      const buffer = Buffer.alloc(Math.min(CHUNK, size - offset));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);

      if (!bytesRead) break;
      offset += bytesRead;
      const chunk = rest.length ? Buffer.concat([rest, buffer.subarray(0, bytesRead)]) : buffer.subarray(0, bytesRead);
      const end = chunk.lastIndexOf(0x0a);

      if (end < 0) {
        rest = chunk;
        continue;
      }

      const lines = chunk.subarray(0, end);
      const bytes = lines.toString('latin1'); // a character a byte: what is looked for in it is all ASCII

      rest = chunk.subarray(end + 1);

      if (!file.first) {
        const first = /"timestamp":"([^"]+)"/.exec(bytes)?.[1];

        if (first) file.first = detachedCopy(first);
      }

      if (file.sub) for (const line of bytes.split('\n')) noteOwnLine(file, line);
      for (const line of markedLines(lines, bytes)) noteLine(file, line);
      if (file.own.last) file.own.last = detachedCopy(file.own.last);
    }

    file.offset = offset - rest.length; // an unfinished last line is read again with its end
  } finally {
    await handle.close();
  }
}

async function transcripts() {
  const out = [];
  let slugs;

  /** What a folder holds; nothing for one that is not there: a chat with no sub-agents, or no workflow, has none. */
  const inside = dir => readdir(dir).catch(() => []);

  const agentsIn = async dir => {
    for (const name of await inside(dir)) if (name.endsWith('.jsonl')) out.push(join(dir, name));
  };

  try {
    slugs = await readdir(PROJECTS_DIR, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const slug of slugs) {
    if (!slug.isDirectory()) continue;
    const dir = join(PROJECTS_DIR, slug.name);
    let names;

    try {
      names = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of names) {
      if (entry.isFile() && entry.name.endsWith('.jsonl')) out.push(join(dir, entry.name));
      else if (entry.isDirectory()) {
        const agents = join(dir, entry.name, 'subagents');

        await agentsIn(agents);
        for (const run of await inside(join(agents, 'workflows'))) await agentsIn(join(agents, 'workflows', run));
      }
    }
  }

  return out;
}

async function scanAll() {
  const started = Date.now();
  const seen = new Set();

  for (const path of await transcripts()) {
    seen.add(path);
    let info;

    try {
      info = await stat(path);
    } catch {
      continue;
    }

    let file = files.get(path);

    if (file && file.size === info.size && file.mtimeMs === info.mtimeMs) continue;
    if (!file || info.size < file.offset) files.set(path, (file = newFile(path)));

    try {
      await readOn(path, file, info.size);
    } catch {
      continue;
    }

    file.size = info.size;
    file.mtimeMs = info.mtimeMs;
  }

  for (const path of files.keys()) if (!seen.has(path)) files.delete(path); // a transcript Claude Code let go (its 30 days)

  scan.took = Date.now() - started;
}

/** Start a scan unless one runs or ran a moment ago; resolves when it is done. */
export function scanSkills() {
  if (scan.running) return scan.running;
  if (Date.now() - scan.at < STALE_MS) return Promise.resolve();

  scan.running = scanAll()
    .catch(error => console.error('[peixairada] skills: reading the transcripts failed:', error?.message || error))
    .finally(() => {
      scan.running = null;
      scan.at = Date.now();
    });

  return scan.running;
}

function claudeCounts() {
  try {
    const usage = JSON.parse(readFileSync(CLAUDE_JSON, 'utf8')).skillUsage || {};

    return Object.fromEntries(
      Object.entries(usage)
        .filter(([, value]) => value && typeof value === 'object')
        .map(([name, value]) => [
          name,
          { count: Number(value.usageCount) || 0, last: Number(value.lastUsedAt) || null },
        ]),
    );
  } catch {
    return {};
  }
}

/** Every use the transcripts hold, once each, oldest first; each chat's newest listing; the window they cover; Claude
 *  Code's own counts. `scanning` while a read is under way (what is known so far comes with it). */
export function skillUsage() {
  const uses = [];
  const once = new Set();
  const listings = {};
  let since = null;

  for (const file of files.values()) {
    if (file.first && (!since || file.first < since)) since = file.first;

    for (const event of file.events) {
      const key = event.id || `${event.name}|${event.at}`;

      if (once.has(key)) continue;
      once.add(key);
      uses.push({ ...event, sub: file.sub || undefined });
    }

    if (
      file.listing &&
      !file.sub &&
      (!listings[file.chat] || String(file.listing.at) > String(listings[file.chat].at))
    ) {
      listings[file.chat] = file.listing;
    }
  }

  uses.sort((left, right) => String(left.at).localeCompare(String(right.at)));

  return {
    scanning: !!scan.running,
    scanned: scan.at ? new Date(scan.at).toISOString() : null,
    took: scan.took,
    transcripts: files.size,
    since,
    uses,
    listings,
    counts: claudeCounts(),
  };
}

/** Each chat's agents as its model was last told of them: the newest listing of its files. Apart from the runs, as the
 *  agent library and the new chat's picker want these alone. */
export function agentListings() {
  const listings = {};

  for (const file of files.values()) {
    if (!file.agents || file.sub || (listings[file.chat] && String(file.agents.at) <= String(listings[file.chat].at))) {
      continue;
    }

    const lines = { ...file.agents.lines };

    listings[file.chat] = {
      at: file.agents.at,
      cwd: file.agents.cwd,
      lines,
      builtin: [...file.agents.builtin].filter(type => type in lines),
      total: Object.values(lines).reduce((sum, line) => sum + line.length + 1, 0),
    };
  }

  return listings;
}

/** Every agent run the transcripts hold, once each, oldest first, its totals from wherever Claude Code wrote them (`from`:
 *  `result`, `notice`, or `transcript`, summed from its own lines); each chat's agents as its model was last told of
 *  them. `scanning` while a read is under way. */
export function agentUsage() {
  const notes = new Map();
  const own = new Map(); // a call's id → its sub-agent's file
  let since = null;

  for (const file of files.values()) {
    if (file.first && (!since || file.first < since)) since = file.first;

    for (const [tool, note] of file.notes) {
      if (!notes.has(tool) || String(note.at) > String(notes.get(tool).at)) notes.set(tool, note);
    }

    if (file.sub && file.meta?.tool) own.set(file.meta.tool, file);
  }

  const listings = agentListings();

  const runs = [];
  const once = new Set();

  for (const file of files.values()) {
    for (const run of file.runs.values()) {
      if (once.has(run.id)) continue;
      once.add(run.id);
      const note = notes.get(run.id);
      const sub = own.get(run.id);

      const out = {
        ...run,
        type: run.type || sub?.meta?.type || 'general-purpose',
        from: null,
        sub: file.sub || undefined,
      };

      if (run.tokens !== null) out.from = 'result';
      else if (note?.tokens != null) {
        Object.assign(out, { tokens: note.tokens, tools: note.tools, ms: note.ms, from: 'notice' });
      } else if (sub && sub.own.tokens) {
        Object.assign(out, {
          tokens: sub.own.tokens,
          tools: sub.own.tools,
          ms: sub.first && sub.own.last ? Math.max(0, Date.parse(sub.own.last) - Date.parse(sub.first)) : null,
          from: 'transcript',
        });
      }

      out.status = run.status || note?.status || null;
      if (sub && !out.agent) out.agent = basename(sub.path || '', '.jsonl').replace(/^agent-/, '') || null;
      runs.push(out);
    }
  }

  runs.sort((left, right) => String(left.at).localeCompare(String(right.at)));

  return {
    scanning: !!scan.running,
    scanned: scan.at ? new Date(scan.at).toISOString() : null,
    since,
    runs,
    listings,
  };
}

/** One chat's: the skills it called and the listing it had. */
export function chatSkills(id) {
  const usage = skillUsage();

  return {
    uses: usage.uses.filter(use => use.chat === id),
    listing: usage.listings[id] || null,
    scanning: usage.scanning,
  };
}
