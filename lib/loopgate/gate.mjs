// A round's gate (2026-12-14): Claude Code asks it before every tool a goal loop's claude, or an agent of its, calls
// (a PreToolUse hook of the round's own --settings). argv[2] is what the round may do, as base64 of JSON; stdin the
// call. Exit 0 lets it go on to Claude Code's own permissions, 2 refuses it with the reason on stderr — and whatever
// else happens here refuses too: the hook's command ends in `|| exit 2`.
import { toolWhy } from './rules.mjs';

let raw = '';

process.stdin.setEncoding('utf8');

process.stdin.on('data', chunk => {
  raw += chunk;
});

process.stdin.on('end', () => {
  const may = JSON.parse(Buffer.from(process.argv[2], 'base64').toString('utf8'));
  const call = JSON.parse(raw);
  const why = toolWhy(String(call.tool_name), call.tool_input, may, call.cwd);

  if (!why) return;
  process.stderr.write(`${why}\n`);
  process.exitCode = 2;
});
