// Whose words began the turn at work (2026-12-27): yours, or nobody's — the board's look, a watch of the chat's own, a
// clock, another chat. Read off the transcript from its end, as Claude Code writes it.
import { closeSync, existsSync, fstatSync, openSync, readSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ofWatch } from '../../server/keep/words.mjs';
import { argsIn, cleanPrompt, FROM_AGENT_RE } from '../../server/transcript/text.mjs';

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

/** What the board says of words it typed itself, or undefined. */
const typedBy = text => /\[peixAIrada typed this: ([^\n]*)\]$/.exec(text)?.[1];

/** Whose a prompt is, by its words: the board marks its own. */
function whoseWords(text) {
  if (/^<task-notification>/.test(text)) return ofWatch(text) ? 'alone' : null; // an agent's end goes on with its turn
  if (FROM_AGENT_RE.test(text)) return null; // …and so does what one says to it
  const typed = typedBy(text);

  if (!typed) return 'yours';
  if (/begin your answer with “Nothing new”|^this chat was set to wake on /.test(typed)) return 'alone';
  return /^the (?:(?:Mac|computer) slept|connection)/.test(typed) ? null : 'yours'; // a reply picked up is the turn it was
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

const WRITTEN_MS = 1000;
const TAIL = 512 * 1024;

/** The transcript once it has the prompt at work: Claude Code writes a prompt a tenth of a second after it is sent, and a
 *  quick answer's first call came before it (2026-12-28), read as the turn before's. */
function awaitPrompt(path, prompt) {
  const pause = new Int32Array(new SharedArrayBuffer(4));

  for (const from = Date.now(); Date.now() - from < WRITTEN_MS; Atomics.wait(pause, 0, 0, 40)) {
    const file = openSync(path, 'r');

    try {
      const { size } = fstatSync(file);
      const tail = Buffer.alloc(Math.min(TAIL, size));

      readSync(file, tail, 0, tail.length, size - tail.length);
      if (tail.includes(`"promptId":"${prompt}"`)) return;
    } finally {
      closeSync(file);
    }
  }
}

/** A chat's lines from its last to its first, once the prompt at work is among them. `prompt`: its id, as Claude Code tells
 *  its hooks. */
function* turnBack(path, id, prompt) {
  // an agent's own transcript lies in a folder of its chat's
  const inside = basename(dirname(path || '')) === 'subagents' && `${dirname(dirname(path))}.jsonl`;
  const own = inside && existsSync(inside) ? inside : join(dirname(path || '/'), `${id}.jsonl`);
  const chat = existsSync(own) ? own : path;

  if (prompt) awaitPrompt(chat, prompt);

  for (const raw of linesBack(chat)) {
    if (!raw.startsWith('{')) continue;
    let line;

    try {
      line = JSON.parse(raw);
    } catch {
      continue; // a line half written
    }

    yield line;
  }
}

/** Whether no word of yours began the turn at work, or came into it. One that cannot be told is nobody's. */
export function aloneIn(path, id, prompt = '') {
  for (const line of turnBack(path, id, prompt)) {
    const whose = begins(line);

    if (whose) return whose === 'alone';
  }

  return true;
}

const ANSWERED_RE = /^(?:Your questions have been answered|User has answered your questions):\s*/;

/** What you answered a question Claude put up, by what Claude Code tells it of that. */
const answerIn = text =>
  [...text.matchAll(/"="((?:[^"\\]|\\.)*)"/g)].map(([, answer]) => answer).join('; ') || text.replace(ANSWERED_RE, '');

const blocksOf = line => (Array.isArray(line.message?.content) ? line.message.content : []);

/** Your own words in the turn at work, `{ said, at }`: those it began with or that came into it, or your answer to a
 *  question it put up. Null where it has none: the board's are not yours, a brief and a standing yes among them. */
export function wordOf(path, id, prompt = '') {
  const answers = new Map(); // a call's id → what it was answered, till the call is seen to be a question

  for (const line of turnBack(path, id, prompt)) {
    for (const block of blocksOf(line)) {
      if (block?.type === 'tool_result' && !block.is_error && ANSWERED_RE.test(textOf(block.content))) {
        answers.set(block.tool_use_id, { said: answerIn(textOf(block.content)), at: line.timestamp || '' });
      } else if (block?.type === 'tool_use' && block.name === 'AskUserQuestion' && answers.has(block.id)) {
        return answers.get(block.id);
      }
    }

    const whose = begins(line);

    if (!whose) continue;
    const text = cleanPrompt(textOf(line.attachment?.prompt ?? line.message?.content));

    if (/^<bash-input>/.test(text)) continue; // a command of yours, said to nobody
    if (whose === 'alone' || typedBy(text) !== undefined) return null;
    const command = /<command-name>([^<]+)<\/command-name>/.exec(text)?.[1];

    return { said: command ? `${command} ${argsIn(text)}`.trim() : text, at: line.timestamp || '' };
  }

  return null;
}

// asked by the server for a tool of a plugin's (server/plugin-tools.mjs) or a goal's (server/goal/tools.mjs), whose thread
// is not to wait
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , path, id, prompt, what] = process.argv;

  process.stdout.write(
    what === 'words' ? JSON.stringify(wordOf(path, id, prompt)) : aloneIn(path, id, prompt) ? 'alone' : 'yours',
  );
}
