// One agent's transcript, read a piece at a time from where the last read stopped: its entries, for the page's view of it,
// and what it came to (`agentDigest`), for a list of them. A file is 2 MB at the median and 28 MB at most here (API requests
// in it), so the entries of only what is looked at are held, six agents' at most; a digest holds its words alone.
import { closeSync, existsSync, openSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { agentPrompt } from './rows.mjs';
import { runDirs } from './runs.mjs';
import { agentsDir } from './subagents.mjs';
import { pstr } from '../peers.mjs';
import { PR_ONE } from '../prs/mentions.mjs';
import { held } from '../stalls.mjs';
import { TASK_NOTE_RE } from '../tasks.mjs';
import { readLines } from '../transcript/read.mjs';
import { cut, resultText, summarizeToolInput, SYNTHETIC_RE, textOf, toolResultSnippet } from '../transcript/text.mjs';

const agentLogs = new Map(); // a transcript → its log, entries and all
const AGENT_LOGS = 6;
const digests = new Map(); // a transcript → its log without its entries
const DIGESTS = 4000; // more than one chat has: the list reads its agents a few an answer, and one let go is read again
const SLICE = 1 << 20; // a few ms of reading and folding

const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const TO_LEAD = new Set(['team-lead', 'main']);
const FILES_MAX = 200;
const TOLD_MAX = 40;
const REPORT_MAX = 60_000;

const newLog = entries => ({
  file: null,
  offset: 0,
  whole: false,
  rest: '',
  dec: new StringDecoder('utf8'),
  entries,
  tools: 0,
  tokens: 0,
  model: null,
  prompt: null,
  report: null, // what it handed back
  said: null, // its last word: the report of one that handed nothing back
  told: [], // a teammate's messages to the chat: { ts, text }
  prs: [], // the PRs its own `gh pr create` opened, by URL
  files: new Map(), // the files it wrote, by path → whether it made them; what a command wrote is not in it
  handed: new Set(),
  creating: new Set(),
  writing: new Map(),
});

/** What a call says it did, before its result: a report, a message to the chat, a PR on its way, a file. */
function foldCall(log, block, ts) {
  const input = block.input || {};

  if (block.name === 'SubagentHandback') {
    log.handed.add(block.id);
    const report = String(input.message || '').trim();

    if (report) log.report = cut(report, REPORT_MAX);
    return;
  }

  if (block.name === 'SendMessage' && TO_LEAD.has(input.to || input.recipient)) {
    const text = String(pstr(input.message) || pstr(input.content) || '').trim();

    if (!text) return;
    log.handed.add(block.id);
    log.told.push({ ts, text: cut(text, REPORT_MAX) });
    if (log.told.length > TOLD_MAX) log.told.shift();
  } else if (block.name === 'Bash' && /\bgh\s+pr\s+create\b/.test(String(input.command || ''))) {
    log.creating.add(block.id);
  } else if (EDITS.has(block.name)) {
    const path = pstr(input.file_path) || pstr(input.notebook_path);

    if (path) log.writing.set(block.id, path);
  }
}

function foldResult(log, block, result) {
  if (log.creating.delete(block.tool_use_id) && !block.is_error) {
    const url = PR_ONE.exec(resultText(block))?.[0];

    if (url && !log.prs.includes(url)) log.prs.push(url);
  }

  const path = log.writing.get(block.tool_use_id);

  if (!path) return;
  log.writing.delete(block.tool_use_id);
  if (block.is_error || (log.files.size >= FILES_MAX && !log.files.has(path))) return;
  log.files.set(path, log.files.get(path) || result?.type === 'create');
}

function agentFold(log, raw) {
  if (!raw.includes('"type":"assistant"') && !raw.includes('"type":"user"')) return; // an API request's lines: the bulk of the file
  let line;

  try {
    line = JSON.parse(raw);
  } catch {
    return;
  }

  const ts = line.timestamp || null;
  const content = line.message?.content;
  const blocks = Array.isArray(content) ? content : [];

  if (line.type === 'assistant') {
    const message = line.message || {};

    if (message.model && message.model !== '<synthetic>') log.model = message.model;
    const usage = message.usage;

    if (usage) {
      log.tokens =
        (usage.input_tokens || 0) +
        (usage.cache_read_input_tokens || 0) +
        (usage.cache_creation_input_tokens || 0) +
        (usage.output_tokens || 0);
    } // as its notice counts them: the context at its last call

    for (const block of blocks) {
      if (block?.type === 'text' && block.text?.trim()) {
        log.said = cut(block.text.trim(), REPORT_MAX);
        log.entries?.push({ role: 'assistant', kind: 'text', text: block.text, ts, msgId: message.id });
      } else if (block?.type === 'tool_use') {
        log.tools++;
        foldCall(log, block, ts);

        if (block.name === 'SubagentHandback') {
          const report = String(block.input?.message || '').trim();

          if (report) {
            log.entries?.push({ role: 'assistant', kind: 'text', text: report, ts, msgId: message.id, report: true });
          }
        } // its report: words, not a call, and its result nothing
        else if (log.handed.has(block.id)) {
          log.entries?.push({ role: 'assistant', kind: 'text', text: log.told.at(-1).text, ts, told: true });
        } // a teammate's message to the chat, likewise
        else {
          log.entries?.push({
            role: 'assistant',
            kind: 'tool_use',
            name: block.name,
            text: summarizeToolInput(block.name, block.input),
            toolUseId: block.id,
            ts,
          });
        }
      }
    }
  } else if (line.type === 'user' && !line.isMeta && !line.isCompactSummary) {
    const results = blocks.filter(block => block?.type === 'tool_result');

    if (results.length) {
      for (const block of results) {
        foldResult(log, block, line.toolUseResult);

        if (!log.handed.has(block.tool_use_id)) {
          log.entries?.push({
            role: 'user',
            kind: 'tool_result',
            toolUseId: block.tool_use_id,
            isError: !!block.is_error,
            text: toolResultSnippet(block),
            ts,
          });
        }
      }

      return;
    }

    const text = agentPrompt(textOf(content));

    if (!text || TASK_NOTE_RE.test(text) || SYNTHETIC_RE.test(text)) return;
    log.prompt ??= text;
    log.entries?.push({ role: 'user', kind: 'text', text, ts });
  }
}

/** The next SLICE of `file` into `log`, from where its last read stopped. */
function readSlice(log, file, size) {
  const fd = openSync(file, 'r');
  const to = Math.min(size, log.offset + SLICE);
  let lead = log.rest; // a line the last read cut: what came of it now

  try {
    log.rest = readLines(
      fd,
      log.offset,
      to,
      raw => {
        agentFold(log, lead + raw);
        lead = '';
      },
      log.dec,
    );
  } finally {
    closeSync(fd);
  }

  if (lead) log.rest = lead + log.rest; // no newline since
  log.offset = to;
}

/** `file` as `kept` has it, read on from where that stopped, a slice at a time with the server answering between: to its
 *  end, or till `until`, and `whole` says which; null when it is gone. Two asked at once read the one log on in turn. */
async function readOn(kept, max, file, entries, until = Infinity) {
  let log;

  for (;;) {
    let size;

    try {
      ({ size } = statSync(file));
    } catch {
      return null; // gone
    }

    log = kept.get(file) || log || newLog(entries);
    if (size < log.offset) log = newLog(entries && []);
    kept.delete(file);
    kept.set(file, log); // the one looked at last stays longest
    if (kept.size > max) kept.delete(kept.keys().next().value);
    log.whole = size === log.offset;
    if (log.whole || Date.now() >= until) return log;
    held("a slice of an agent's transcript", () => readSlice(log, file, size));
    await new Promise(resolve => setImmediate(resolve));
  }
}

/** An agent's transcript, or null for an id that is no agent's of this chat. */
function agentFile(session, id) {
  const dir = agentsDir(session);

  if (!dir || !/^[\w-]+$/.test(id)) return null;

  return (
    [dir, ...runDirs(session).map(run => run.dir)].map(at => join(at, `agent-${id}.jsonl`)).find(existsSync) || null
  );
}

export async function agentLog(session, id) {
  const file = agentFile(session, id);
  const log = file && (await readOn(agentLogs, AGENT_LOGS, file, []));

  return log && Object.assign(log, { file });
}

/** What `file`'s agent came to, as far as it is read by `until`: `whole`, all of it. */
export const agentDigest = (file, until) => readOn(digests, DIGESTS, file, null, until);
