#!/usr/bin/env node
// A stand-in for the claude -p a loop runs (2026-12-14; LOOP_BIN): reads the one stream-json message on stdin, keeps a
// chat as print mode does — a transcript under $CLAUDE_DIR/projects/<slug>/<--session-id>.jsonl —, and answers with a
// `result` line whose `structured_output` is {found, summary, report}. What it does is in the prompt's words:
//   FIND        it found something          FAIL      it ends with no answer
//   WRITE name  it writes that file in its folder (a loop that edits: its worktree), and found something
// Every run is a line in FAKELOOP_LOG: its argv, as JSON. It refuses a CLAUDE_DIR that is not a fixture's.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const CLAUDE_DIR = process.env.CLAUDE_DIR;

if (!CLAUDE_DIR || resolve(CLAUDE_DIR).startsWith(join(homedir(), '.claude'))) {
  console.error('fakeloop: CLAUDE_DIR must point at a fixture, never the real ~/.claude');
  process.exit(2);
}

const args = process.argv.slice(2);
const sessionId = args[args.indexOf('--session-id') + 1] || randomUUID();
const cwd = process.cwd();
let raw = '';

if (process.env.FAKELOOP_LOG) appendFileSync(process.env.FAKELOOP_LOG, `${JSON.stringify(args)}\n`);

process.stdin.setEncoding('utf8');

process.stdin.on('data', chunk => {
  raw += chunk;
});

process.stdin.on('end', () => {
  let text = '';

  try {
    text = JSON.parse(raw.split('\n')[0])
      .message.content.filter(block => block.type === 'text')
      .map(block => block.text)
      .join('\n');
  } catch {
    // not a message of claude's stream on stdin: no words
  }

  const dir = join(CLAUDE_DIR, 'projects', cwd.replace(/[/.]/g, '-'));
  const file = join(dir, `${sessionId}.jsonl`);
  const now = () => new Date().toISOString();
  const user = randomUUID();

  mkdirSync(dir, { recursive: true });

  const put = entry =>
    appendFileSync(file, `${JSON.stringify({ ...entry, cwd, sessionId, version: 'fake', entrypoint: 'sdk-cli' })}\n`);

  put({
    parentUuid: null,
    isSidechain: false,
    type: 'user',
    message: { role: 'user', content: text },
    uuid: user,
    timestamp: now(),
    userType: 'external',
  });

  if (text.includes('FAIL')) {
    process.stdout.write(`${JSON.stringify({ type: 'result', is_error: true, result: 'fake failure' })}\n`);
    return;
  }

  const wrote = /WRITE (\S+)/.exec(text)?.[1];

  if (wrote) writeFileSync(join(cwd, wrote), `written by a loop's run\n`);
  const found = text.includes('FIND') || !!wrote;

  const answer = {
    found,
    summary: found ? (wrote ? `Wrote ${wrote}` : 'Found one thing') : 'Nothing found',
    report: found ? 'The fake found **one thing**.' : '',
  };

  put({
    parentUuid: user,
    isSidechain: false,
    type: 'assistant',
    message: {
      model: 'fake-1',
      id: `msg_${user.slice(0, 8)}`,
      type: 'message',
      role: 'assistant',
      content: [{ type: 'text', text: answer.summary }],
      stop_reason: 'end_turn',
    },
    uuid: randomUUID(),
    timestamp: now(),
  });

  process.stdout.write(
    `${JSON.stringify({ type: 'system', subtype: 'init', session_id: sessionId })}\n${JSON.stringify({
      type: 'result',
      subtype: 'success',
      is_error: false,
      session_id: sessionId,
      result: JSON.stringify(answer),
      structured_output: answer,
    })}\n`,
  );
});
