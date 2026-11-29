// A chat's tokens (2026-11-29): exact sums of what each reply's `usage` says — input, cache writes, cache reads, output —
// counted once per message id (Claude Code writes a line per content block, each with the same usage), a chat's helper
// agents (`<id>/subagents/*.jsonl`) into it. No weights and nothing worked out: four counts per chat since a time the
// page names, the plan's week. Read on its own, apart from the chats' folding: the boot reads only a transcript's tail,
// and a week's count wants every reply. So every transcript touched in the last TOKENS_KEEP_MS is read once, a file at a
// time after the boot, and from then on only what the folder's watch says was appended, on the registry's poll.
import { closeSync, openSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { PROJECTS_DIR } from './env.mjs';
import { readLines } from './transcript/read.mjs';

export const TOKENS_KEEP_MS = 8 * 86_400_000; // a week's window, whenever in it the board starts

const files = new Map(); // a transcript, relative to PROJECTS_DIR → { chat, offset, dec, rest }
const dirty = new Set();
const chats = new Map(); // chat id → [[ms, input, cache writes, cache reads, output]]
const seen = new Map(); // message id → ms
let ready = false;
let prunedAt = 0;

/** The chat a transcript counts for: `<slug>/<id>.jsonl`, or one of its agents' `<slug>/<id>/subagents/*.jsonl`. */
const chatOf = rel => {
  const parts = String(rel).split('/');

  if (parts.length === 2 && parts[1].endsWith('.jsonl')) return parts[1].slice(0, -6);
  if (parts.length === 4 && parts[2] === 'subagents' && parts[3].endsWith('.jsonl')) return parts[1];
  return null;
};

const count = value => (Number.isFinite(value) && value > 0 ? value : 0);

function noteLine(chat, line) {
  if (!line.includes('"output_tokens"')) return;
  let row;

  try {
    row = JSON.parse(line);
  } catch {
    return;
  }

  const message = row?.message;
  const usage = message?.usage;

  if (row.type !== 'assistant' || !usage || message.model === '<synthetic>') return;
  const at = Date.parse(row.timestamp);

  if (!(at > Date.now() - TOKENS_KEEP_MS)) return;
  const id = message.id || row.requestId || row.uuid;

  if (!id || seen.has(id)) return;
  seen.set(id, at);

  if (!chats.has(chat)) chats.set(chat, []);

  chats
    .get(chat)
    .push([
      at,
      count(usage.input_tokens),
      count(usage.cache_creation_input_tokens),
      count(usage.cache_read_input_tokens),
      count(usage.output_tokens),
    ]);
}

/** What a transcript gained since its last read; one that shrank is read again (its replies already counted stay once). */
function readFile(rel) {
  const chat = chatOf(rel);

  if (!chat) return;
  const path = join(PROJECTS_DIR, rel);
  let size;

  try {
    size = statSync(path).size;
  } catch {
    files.delete(rel);
    return;
  }

  let file = files.get(rel);

  if (!file || size < file.offset) {
    file = { chat, offset: 0, dec: new StringDecoder('utf8'), rest: '' };
    files.set(rel, file);
  }

  if (size === file.offset) return;
  let fd;

  try {
    fd = openSync(path, 'r');
    let first = true;

    const tail = readLines(
      fd,
      file.offset,
      size,
      line => {
        noteLine(chat, first ? file.rest + line : line);
        first = false;
      },
      file.dec,
    );

    file.rest = first ? file.rest + tail : tail;
    file.offset = size;
  } catch (error) {
    console.error('[peixairada] tokens', rel, error.message);
  } finally {
    if (fd != null) closeSync(fd);
  }
}

/** The folder's watch: a transcript written to. */
export function tokensTouched(rel) {
  if (chatOf(rel)) dirty.add(String(rel)); // during the first read too: a file's offset keeps a reply from counting twice
}

/** The registry's poll: what was appended since, and the replies older than the window forgotten. */
export function tallyTokens(now = Date.now()) {
  for (const rel of dirty) readFile(rel);
  dirty.clear();
  if (now - prunedAt < 60_000) return;
  prunedAt = now;
  const old = now - TOKENS_KEEP_MS;

  for (const [chat, replies] of chats) {
    const kept = replies.filter(reply => reply[0] > old);

    if (kept.length) chats.set(chat, kept);
    else chats.delete(chat);
  }

  for (const [id, at] of seen) if (at <= old) seen.delete(id);
}

/** Once, after the boot: every transcript touched within the window, a file a turn. */
export function scanTokens() {
  const todo = [];
  const since = Date.now() - TOKENS_KEEP_MS;

  const recent = path => {
    try {
      return statSync(path).mtimeMs >= since;
    } catch {
      return false;
    }
  };

  const list = dir => {
    try {
      return readdirSync(dir, { withFileTypes: true });
    } catch {
      return [];
    }
  };

  for (const slug of list(PROJECTS_DIR)) {
    if (!slug.isDirectory()) continue;

    for (const entry of list(join(PROJECTS_DIR, slug.name))) {
      if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        const rel = `${slug.name}/${entry.name}`;

        if (recent(join(PROJECTS_DIR, rel))) todo.push(rel);
      } else if (entry.isDirectory()) {
        for (const agent of list(join(PROJECTS_DIR, slug.name, entry.name, 'subagents'))) {
          const rel = `${slug.name}/${entry.name}/subagents/${agent.name}`;

          if (agent.isFile() && agent.name.endsWith('.jsonl') && recent(join(PROJECTS_DIR, rel))) todo.push(rel);
        }
      }
    }
  }

  const next = () => {
    const rel = todo.shift();

    if (rel === undefined) {
      ready = true;
      return;
    }

    readFile(rel);
    setImmediate(next);
  };

  next();
}

/** Each chat's four counts from `since` on, and whether the first read is done (till then, the counts are partial). */
export function tokensSince(since) {
  const out = {};

  for (const [chat, replies] of chats) {
    const sum = [0, 0, 0, 0];

    for (const reply of replies) {
      if (reply[0] < since) continue;
      for (let index = 0; index < 4; index++) sum[index] += reply[index + 1];
    }

    if (sum.some(Boolean)) out[chat] = sum;
  }

  return { ready, since: new Date(since).toISOString(), chats: out };
}
