// What a chat that keeps going may do by itself (2026-12-27), asked before the tool runs: argv[2] is the file with the
// chats and what each may, stdin Claude Code's call. A no is its JSON, which Claude reads as the reason alone (an exit 2
// comes to it as a hook's error, the command line first).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { keepWhy } from './rules.mjs';
import { aloneIn } from './turn.mjs';

const call = JSON.parse(readFileSync(0, 'utf8'));
const may = JSON.parse(readFileSync(process.argv[2], 'utf8'))[call.session_id];

/** A file a command names, for what it would send; one that cannot be read says nothing. */
const read = name => {
  try {
    return readFileSync(resolve(call.cwd || '/', name), 'utf8').slice(0, 200_000);
  } catch {
    return '';
  }
};

const branch = () => {
  try {
    return execFileSync('git', ['-C', call.cwd, 'branch', '--show-current'], {
      encoding: 'utf8',
      timeout: 3000,
    }).trim();
  } catch {
    return ''; // no checkout: the push says so itself
  }
};

const why =
  may &&
  keepWhy(String(call.tool_name), call.tool_input || {}, may, {
    alone: () => aloneIn(call.transcript_path, call.session_id),
    read,
    branch,
  });

if (why) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why },
    }),
  );
}
