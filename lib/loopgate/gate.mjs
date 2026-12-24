// A round's gate (2026-12-14): Claude Code asks it before every tool a goal loop's claude, or an agent of its, calls
// (a PreToolUse hook of the round's own --settings). argv[2] is what the round may do, as base64 of JSON; stdin the
// call. Exit 0 lets it go on to Claude Code's own permissions, 2 refuses it with the reason on stderr — and whatever
// else happens here refuses too: the hook's command ends in `|| exit 2`, and its `onFailure` blocks one that hangs.
import { closeSync, openSync } from 'node:fs';
import { isTheCall, toolWhy } from './rules.mjs';

/** The one call a round is for, made once: a second try of it, after an error or no answer, could do it twice. */
function againWhy(may, call) {
  if (!may.once || !isTheCall(may.call, String(call.tool_name), call.tool_input)) return null;

  try {
    closeSync(openSync(may.once, 'wx', 0o600));
    return null;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error; // not noted: refused, as whatever else happens here
    return 'it was called already: never a second time — answer with how that went';
  }
}

let raw = '';

process.stdin.setEncoding('utf8');

process.stdin.on('data', chunk => {
  raw += chunk;
});

process.stdin.on('end', () => {
  const may = JSON.parse(Buffer.from(process.argv[2], 'base64').toString('utf8'));
  const call = JSON.parse(raw);
  const why = toolWhy(String(call.tool_name), call.tool_input, may, call.cwd) || againWhy(may, call);

  if (!why) return;
  process.stderr.write(`${why}\n`);
  process.exitCode = 2;
});
