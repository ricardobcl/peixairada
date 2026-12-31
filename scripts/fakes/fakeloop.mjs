#!/usr/bin/env node
// A stand-in for the claude -p a loop runs (2026-12-14; LOOP_BIN): reads the one stream-json message on stdin, keeps a
// chat as print mode does — a transcript under $CLAUDE_DIR/projects/<slug>/<--session-id>.jsonl —, and answers with a
// `result` line whose `structured_output` is {found, summary, report}. What it does is in the prompt's words:
//   FIND        it found something          FAIL      it ends with no answer
//   WRITE name  it writes that file in its folder (a loop that edits: its worktree), and found something
// A goal loop's round (2026-12-14) is told by FAKELOOP_PLAN, a JSON file read at each call: [{ match, answer, review, threads,
// calls, sh, fail, ms }], the first whose `match` (a regex) is in the message. `answer` is its structured output; `review`
// and `threads` go in the files its note names for them; `calls` are tool calls with their answers in its stream,
// [{ name, input, result, failed }], each asked of the round's own gate first, as Claude Code asks it, `input` left out
// for the one the message asks to be called with; `sh` is run first,
// in its folder and environment, ROUND the round's own folder (a review's: the one for all its rounds); `ms` is how long
// it takes, after its calls. `--resume <id>` goes on in that chat, and fails when there is none, as claude's.
// Every run is a line in FAKELOOP_LOG: its argv, as JSON. It refuses a CLAUDE_DIR that is not a fixture's.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const CLAUDE_DIR = process.env.CLAUDE_DIR;

if (!CLAUDE_DIR || resolve(CLAUDE_DIR).startsWith(join(homedir(), '.claude'))) {
  console.error('fakeloop: CLAUDE_DIR must point at a fixture, never the real ~/.claude');
  process.exit(2);
}

const args = process.argv.slice(2);
const flag = name => (args.includes(name) ? args[args.indexOf(name) + 1] : '');
const sessionId = flag('--session-id') || flag('--resume') || randomUUID();
const keeps = !args.includes('--no-session-persistence');
const cwd = process.cwd();
let raw = '';

/** A tool call of the round's, let through by its gate or refused, in the words Claude Code gives a round either way. */
function makeCall({ name, input, result, failed = false }, text) {
  input ??= JSON.parse(/with exactly this input[^\n]*\n\n(\{[\s\S]*\})\s*$/.exec(text)[1]);
  const id = `toolu_${randomUUID().slice(0, 12)}`;

  const line = (type, content) =>
    process.stdout.write(`${JSON.stringify({ type, message: { role: type, content } })}\n`);

  const gate = JSON.parse(flag('--settings') || '{}').hooks?.PreToolUse?.[0]?.hooks[0].command;

  const asked =
    gate &&
    spawnSync('/bin/sh', ['-c', gate], {
      input: JSON.stringify({ tool_name: name, tool_input: input, cwd }),
      encoding: 'utf8',
    });

  const refused = asked?.status === 2 ? `PreToolUse:${name} hook error: ${asked.stderr}` : '';

  line('assistant', [{ type: 'tool_use', id, name, input }]);
  if (!refused && result == null) return; // no answer came
  line('user', [{ type: 'tool_result', tool_use_id: id, content: refused || result, is_error: !!refused || failed }]);
}

if (process.env.FAKELOOP_LOG) appendFileSync(process.env.FAKELOOP_LOG, `${JSON.stringify(args)}\n`);

process.stdin.setEncoding('utf8');

process.stdin.on('data', chunk => {
  raw += chunk;
});

process.stdin.on('end', async () => {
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

  if (flag('--resume') && !existsSync(file)) {
    process.stderr.write(`No conversation found with session ID: ${sessionId}\n`);
    process.exitCode = 1;
    return;
  }

  const put = entry =>
    keeps &&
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

  const plan = process.env.FAKELOOP_PLAN ? JSON.parse(readFileSync(process.env.FAKELOOP_PLAN, 'utf8')) : [];
  const step = plan.find(one => new RegExp(one.match).test(text));
  const note = flag('--append-system-prompt');

  const ROUND = /"(\/[^"]*\/work\/[^"/]+\/(?:r\d+|scratch))"/.exec(note)?.[1] || '';

  if (step) {
    for (const call of step.calls || []) makeCall(call, text);
    if (step.ms) await new Promise(done => setTimeout(done, step.ms));

    if (step.sh) {
      const ran = spawnSync('/bin/sh', ['-c', step.sh], { env: { ...process.env, ROUND }, encoding: 'utf8' });

      if (process.env.FAKELOOP_LOG) appendFileSync(`${process.env.FAKELOOP_LOG}.sh`, `${ran.stdout}${ran.stderr}`);
    }

    for (const what of ['review', 'threads']) {
      const path = new RegExp(`"(/[^"]+\\.${what}\\.json)"`).exec(note)?.[1];

      if (!step[what] || !path) continue;
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify(step[what]));
    }
  }

  if (step?.fail || (!step && text.includes('FAIL'))) {
    process.stdout.write(`${JSON.stringify({ type: 'result', is_error: true, result: 'fake failure' })}\n`);
    return;
  }

  const wrote = /WRITE (\S+)/.exec(text)?.[1];

  if (wrote) writeFileSync(join(cwd, wrote), `written by a loop's run\n`);
  const found = text.includes('FIND') || !!wrote;

  const answer = (step?.answer && JSON.parse(JSON.stringify(step.answer).replaceAll('{ROUND}', ROUND))) || {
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
      content: [{ type: 'text', text: answer.summary || answer.said || 'Done' }],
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
