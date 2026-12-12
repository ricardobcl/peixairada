// What chats did with skills (2026-12-12, night, later still), read from every transcript under PROJECTS_DIR — the
// board's own edge: one place that sees every chat. Three kinds of line, as Claude Code 2.1 writes them (measured on
// this Mac; undocumented, so read defensively):
//   · Claude's pick: an assistant `tool_use` named `Skill`, `input.skill` the name it called; its folder comes after, in
//     a meta user line `Base directory for this skill: <dir>` whose `sourceToolUseID` is the call's id. The same call
//     can be written twice: one id, one use.
//   · yours: `<command-name>/<name></command-name>` in a user line, then the same meta line with no `sourceToolUseID`.
//   · the listing the model saw: an `attachment` of type `skill_listing` — `names`, and `content`, a `- name: words`
//     line each, after Claude Code's cut. The newest initial one of a chat is its listing.
// Read once whole, then from where it stopped as a file grows (a file that shrank is read again); a line no marker
// names is never parsed. A chat's copies (/branch, /fork) carry its lines: a call's id, or a typed use's moment, counts
// once. Sub-agents' transcripts are their chat's.
import { open, readdir, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { CLAUDE_DIR, PROJECTS_DIR } from './env.mjs';

const CHUNK = 4 * 1024 * 1024;
const MARKS = ['"name":"Skill"', 'Base directory for this skill', '<command-name>/', '"skill_listing"'];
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

const files = new Map(); // path → { size, mtimeMs, offset, chat, sub, first, events, byTool, command, listing }
const scan = { running: null, at: 0, took: 0 };

function newFile(path) {
  const sub = basename(dirname(path)) === 'subagents';

  return {
    size: 0,
    mtimeMs: 0,
    offset: 0,
    chat: sub ? basename(dirname(dirname(path))) : basename(path, '.jsonl'),
    sub,
    first: null,
    events: [],
    byTool: new Map(),
    command: null,
    listing: null,
  };
}

/** The `- name: words` lines of a listing, each one's length. */
function listingOf(attachment, at, cwd) {
  const chars = {};
  const words = {};

  for (const line of String(attachment.content || '').split('\n')) {
    const match = /^- ([^:\s][^:]*?(?::[^:\s]+)?):\s?(.*)$/.exec(line);

    if (!match) continue;
    chars[match[1]] = line.length;
    words[match[1]] = match[2].slice(0, 300);
  }

  for (const name of Array.isArray(attachment.names) ? attachment.names : []) chars[name] ??= name.length + 4;
  return { at, cwd, chars, words, total: Object.values(chars).reduce((sum, count) => sum + count + 1, 0) };
}

function noteLine(file, text) {
  if (!MARKS.some(mark => text.includes(mark))) return;
  let line;

  try {
    line = JSON.parse(text);
  } catch {
    return;
  }

  const at = line.timestamp || null;
  const cwd = typeof line.cwd === 'string' ? line.cwd : null;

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
      if (block?.type !== 'tool_use' || block.name !== 'Skill' || typeof block.input?.skill !== 'string') continue;
      if (file.byTool.has(block.id)) continue;
      const event = { name: block.input.skill, dir: null, at, chat: file.chat, how: 'claude', cwd, id: block.id };

      file.byTool.set(block.id, event);
      file.events.push(event);
    }

    return;
  }

  if (line.type !== 'user') return;

  const raw =
    typeof content === 'string' ? content : blocks.map(block => (block?.type === 'text' ? block.text : '')).join('\n');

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

async function readOn(path, file, size) {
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

      const text = chunk.subarray(0, end).toString('utf8');

      rest = chunk.subarray(end + 1);

      for (const line of text.split('\n')) {
        if (!file.first && line.includes('"timestamp":"')) file.first = /"timestamp":"([^"]+)"/.exec(line)?.[1] || null;
        noteLine(file, line);
      }
    }

    file.offset = offset - rest.length; // an unfinished last line is read again with its end
  } finally {
    await handle.close();
  }
}

async function transcripts() {
  const out = [];
  let slugs;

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
        try {
          for (const agent of await readdir(join(dir, entry.name, 'subagents'))) {
            if (agent.endsWith('.jsonl')) out.push(join(dir, entry.name, 'subagents', agent));
          }
        } catch {
          // a chat with no sub-agents has no such folder
        }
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

/** One chat's: the skills it called and the listing it had. */
export function chatSkills(id) {
  const usage = skillUsage();

  return {
    uses: usage.uses.filter(use => use.chat === id),
    listing: usage.listings[id] || null,
    scanning: usage.scanning,
  };
}
