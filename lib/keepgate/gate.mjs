// What a chat that keeps going may do by itself (2026-12-27), and kubectl that changes production (2026-12-28), asked
// before the tool runs: argv[2] is the file with the chats and what each may, argv[3] the clusters kubectl may change
// unasked, each '' when it has no say in this call; stdin is Claude Code's call. The answer is its JSON: a no, which
// Claude reads as the reason alone (an exit 2 comes to it as a hook's error, the command line first), or a question to
// you, in Claude Code's own dialog, over the exact command.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { kubeAsks } from './kubectl.mjs';
import { keepWhy } from './rules.mjs';
import { aloneIn } from './turn.mjs';

const call = JSON.parse(readFileSync(0, 'utf8'));
const [keeps, clusters] = process.argv.slice(2).map(file => (file ? JSON.parse(readFileSync(file, 'utf8')) : null));
const may = keeps?.[call.session_id];

/** A file a command names, for what it would send; one that cannot be read says nothing. */
const read = name => {
  try {
    return readFileSync(resolve(call.cwd || '/', name), 'utf8').slice(0, 200_000);
  } catch {
    return '';
  }
};

/** The branch checked out in a folder the command names, else in the one it runs in. */
const branch = (folder = '') => {
  for (const at of new Set([resolve(call.cwd, folder.replace(/^~(?=\/|$)/, homedir())), call.cwd])) {
    try {
      return execFileSync('git', ['-C', at, 'branch', '--show-current'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 3000,
      }).trim();
    } catch {
      // a folder that is not there yet, or no checkout: the push says so itself
    }
  }

  return '';
};

const alone = () => aloneIn(call.transcript_path, call.session_id, call.prompt_id);

const say = (permissionDecision, permissionDecisionReason) =>
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason },
    }),
  );

/** The board: its state folder is where the chats' file lies. */
const board = () => ({ dir: dirname(process.argv[2]), port: may.port, home: homedir(), cwd: call.cwd || '/' });

const why = may && keepWhy(String(call.tool_name), call.tool_input || {}, may, { alone, read, branch, board: board() });

/** kubectl's own question; with nobody to answer it, a no. */
function kube() {
  const runs = /^(?:Bash|Monitor)$/.test(call.tool_name) && String(call.tool_input?.command || '');
  const found = runs && kubeAsks(runs, Object.values(clusters).flat(), name => process.env[name]);

  if (!found) return;
  // `claude -p` has no dialog to ask in
  if (!/^sdk/.test(process.env.CLAUDE_CODE_ENTRYPOINT || '') && !alone()) return say('ask', found.asks);

  say(
    'deny',
    `The user is asked before kubectl changes production, and nobody is here to ask. Nothing ran. End your answer with the exact command${found.told ? '' : ', its cluster named with --context,'} and one question: run it?`,
  );
}

if (why) say('deny', why);
else if (clusters) kube();
