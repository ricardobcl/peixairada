// Whose words began the turn at work (2026-12-27): yours, or nobody's — the board's look, a watch of the chat's own, a
// clock, another chat. Read off the transcript from its end, as Claude Code writes it.
import { closeSync, existsSync, fstatSync, openSync, readSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { ofWatch } from '../../server/keep/words.mjs';

const PIECE = 256 * 1024;
const MOST = 32 * 1024 * 1024; // a turn longer than this began with nobody

/** A file's lines from its last to its first. */
function* linesBack(path) {
  const file = openSync(path, 'r');

  try {
    let end = fstatSync(file).size;
    const stop = Math.max(0, end - MOST);
    let rest = Buffer.alloc(0);

    while (end > stop) {
      const size = Math.min(PIECE, end - stop);
      const piece = Buffer.alloc(size);

      readSync(file, piece, 0, size, end - size);
      end -= size;
      const whole = Buffer.concat([piece, rest]);
      const first = end > 0 ? whole.indexOf(10) : -1;

      if (end > 0 && first < 0) {
        rest = whole;
        continue;
      }

      rest = end > 0 ? whole.subarray(0, first) : Buffer.alloc(0);

      yield* whole
        .subarray(first + 1)
        .toString('utf8')
        .split('\n')
        .reverse();
    }
  } finally {
    closeSync(file);
  }
}

const textOf = content =>
  typeof content === 'string'
    ? content
    : (Array.isArray(content) ? content : [])
        .filter(block => block?.type === 'text')
        .map(block => block.text || '')
        .join('\n');

/** Whose a prompt is, by its words: the board marks its own. */
function whoseWords(text) {
  if (/^<task-notification>/.test(text)) return ofWatch(text) ? 'alone' : null; // an agent's end goes on with its turn
  const typed = /\[peixAIrada typed this: ([^\n]*)\]$/.exec(text)?.[1];

  if (!typed) return 'yours';
  if (/begin your answer with “Nothing new”|^this chat was set to wake on /.test(typed)) return 'alone';
  return /^the (?:Mac slept|connection)/.test(typed) ? null : 'yours'; // a reply picked up is the turn it was
}

/** What a line says of the turn: `yours`, `alone`, or null for one that began none. */
export function begins(line) {
  if (line.type === 'attachment') {
    const { type, commandMode, origin, prompt } = line.attachment || {};
    const yours = type === 'queued_command' && commandMode === 'prompt' && origin?.kind === 'human';

    return yours && whoseWords(textOf(prompt).trim()) === 'yours' ? 'yours' : null;
  }

  if (line.type !== 'user' || line.isSidechain || line.isCompactSummary) return null;
  if (line.turnOrigin === 'scheduled' || line.origin?.kind === 'peer') return 'alone';
  const content = line.message?.content;

  if (line.isMeta || (Array.isArray(content) && content.some(block => block?.type === 'tool_result'))) return null;

  const text = textOf(content)
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
    .trim();

  return !text || /^(?:\[Request interrupted|<local-command|<bash-(?:stdout|stderr))/.test(text)
    ? null
    : whoseWords(text);
}

/** Whether no word of yours began the turn at work, or came into it. One that cannot be told is nobody's. */
export function aloneIn(path, id) {
  // an agent's own transcript lies in a folder of its chat's
  const inside = basename(dirname(path || '')) === 'subagents' && `${dirname(dirname(path))}.jsonl`;
  const chat = inside && existsSync(inside) ? inside : join(dirname(path || '/'), `${id}.jsonl`);

  for (const raw of linesBack(existsSync(chat) ? chat : path)) {
    if (!raw.startsWith('{')) continue;
    let whose;

    try {
      whose = begins(JSON.parse(raw));
    } catch {
      continue; // a line half written
    }

    if (whose) return whose === 'alone';
  }

  return true;
}
