// A loop's work that is not the board's alone (2026-12-14): a command, or a claude — headless, its chat kept so it can
// be continued in a drawer, limited to what the loop allows and never asked anything mid-run.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FALLBACK_SHELL, IS_LINUX } from '../../lib/platform.mjs';
import { claudeBin, findBin } from '../bins.mjs';
import { gitOr, gitOut } from '../changes.mjs';
import { endsWithUs, WITH_US } from '../children.mjs';
import { privateDir } from '../key.mjs';
import { saveState, worktreesMade } from '../state.mjs';
import { drawerEnv } from '../terminals/terms.mjs';
import { processIn, treeHolds } from '../tree-holds.mjs';
import { ensureWorktree, removeTree } from '../worktrees.mjs';
import { LOOPS_DIR, runPids } from './store.mjs';

const LOOP_TIMEOUT_MS = Number(process.env.LOOP_TIMEOUT_MS || 20 * 60_000);
const OUT_MAX = 64 * 1024; // a command's output kept: its last this many characters
const DIFF_MAX = 2e6;

/** Where a run's files go, made private on first use. */
const runFile = (runId, ext) => {
  mkdirSync(LOOPS_DIR, { recursive: true });
  privateDir(LOOPS_DIR);
  return join(LOOPS_DIR, `${runId}.${ext}`);
};

/** A child to its end, or killed at the timeout: `{code, out}`. Its pid is a run's while it lives. */
function runChild(bin, args, { cwd, input = null, timeout = LOOP_TIMEOUT_MS, keep = OUT_MAX }) {
  return new Promise(resolve => {
    let child;

    try {
      /** @type {import('node:child_process').StdioOptions} */
      const stdio = [input == null ? 'ignore' : 'pipe', 'pipe', 'pipe'];

      child = endsWithUs(spawn(bin, args, { cwd, env: drawerEnv(), stdio, ...WITH_US }));
    } catch (error) {
      return resolve({ code: -1, out: '', error: error.message });
    }

    let out = '';
    let err = '';
    let done = false;
    const add = (text, chunk) => (text + chunk).slice(-keep);

    if (child.pid) runPids.add(child.pid);

    const end = result => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      runPids.delete(child.pid);
      resolve(result);
    };

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // it ended meanwhile
      }

      end({ code: -1, out, err, error: `no end in ${Math.round(timeout / 60_000)} min — stopped` });
    }, timeout);

    child.on('error', error => end({ code: -1, out, err, error: error.message }));
    child.stdout.on('data', chunk => (out = add(out, chunk)));
    child.stderr.on('data', chunk => (err = add(err, chunk)));

    if (input != null) {
      child.stdin.on('error', () => {}); // a child that ends before reading: its own end says why
      child.stdin.end(input);
    }

    child.on('close', code => end({ code, out, err }));
  });
}

/** A command, in its folder, through zsh: its output kept; a non-zero exit is a failure. */
export async function runCommand(loop, run) {
  // zsh, as on a Mac; a Linux without it has the shell that stands in for it everywhere (FALLBACK_SHELL)
  const zsh = findBin('zsh', 'a loop’s command runs through another shell') || (IS_LINUX && FALLBACK_SHELL);

  if (!zsh) return { ok: false, found: false, error: 'zsh is not installed here' };
  const res = await runChild(zsh, ['-lc', loop.cmd], { cwd: loop.cwd });
  const text = `${res.out}${res.err ? `\n${res.err}` : ''}`.trim();

  try {
    writeFileSync(runFile(run.id, 'out'), text, { mode: 0o600 });
  } catch (error) {
    console.error(`[peixairada] a loop's output not kept — ${error.message}`);
  }

  const last =
    text
      .split('\n')
      .filter(line => line.trim())
      .at(-1)
      ?.trim()
      .slice(0, 200) || '';

  if (res.error || res.code !== 0) {
    return {
      ok: false,
      found: false,
      error: res.error || `exited ${res.code}${last ? ` — ${last}` : ''}`,
      out: !!text,
    };
  }

  return { ok: true, found: !!text, said: last || 'It ran and said nothing.', out: !!text };
}

// What a claude run answers, as print mode's structured output: whether it found something worth your eye, a line, and
// what it would tell you.
const RUN_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean', description: 'Whether there is something worth the user’s attention' },
    summary: { type: 'string', description: 'One line, under 120 characters, saying what you found or did' },
    report: { type: 'string', description: 'What you would tell the user, in Markdown; empty when nothing was found' },
  },
  required: ['found', 'summary', 'report'],
};

const READS = ['Read', 'Glob', 'Grep', 'Bash(git log:*)', 'Bash(git diff:*)', 'Bash(git status:*)', 'Bash(git show:*)'];
const EDITS = ['Edit', 'Write'];

// Never, whatever the loop's own rules or the project's settings allow: nothing leaves the Mac, nothing is pushed.
const NEVER = [
  'Bash(git push:*)',
  'Bash(git remote:*)',
  'Bash(gh:*)',
  'Bash(curl:*)',
  'Bash(wget:*)',
  'Bash(ssh:*)',
  'Bash(scp:*)',
  'WebFetch',
  'WebSearch',
];

/** A claude run's argv: headless, its chat kept under the id given (so a drawer can resume it), asked nothing —
 *  what no allow rule names is denied (`dontAsk`) —, no MCP server, the user's own settings left out. */
export function loopArgs(loop, sessionId) {
  const edits = loop.do === 'edit';
  const allow = [...READS, ...(edits ? EDITS : []), ...(loop.allow || [])];

  return [
    '-p',
    '--session-id',
    sessionId,
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--json-schema',
    JSON.stringify(RUN_SCHEMA),
    '--append-system-prompt',
    runNote(loop),
    '--permission-mode',
    'dontAsk',
    '--strict-mcp-config',
    '--setting-sources',
    'project',
    '--tools',
    ['Read', 'Glob', 'Grep', 'Bash', ...(edits ? EDITS : [])].join(','),
    '--allowedTools',
    [...new Set(allow)].join(','),
    '--disallowedTools',
    [...NEVER, ...(edits ? [] : EDITS)].join(','),
  ];
}

/** What a run is told besides its prompt, as its system prompt's tail: the chat keeps the prompt alone, its own words. */
const runNote = loop =>
  `You are running unattended, as a loop of the user's board: nobody is there to answer a question, so do not ask one. ${
    loop.do === 'edit'
      ? 'You are in a worktree made for this run, on a branch of its own: make your changes here. Never push.'
      : 'Only read: change no file.'
  } When you are done, answer with whether you found something worth the user's attention, one line saying what, and what you would tell them.`;

/** A claude's run: in the loop's folder, or a worktree made for it when it edits — the diff kept, the tree let go
 *  when nothing changed. `run` gets its chat's id before the claude starts, so the board knows the chat for a run's. */
export async function runClaude(loop, run, patch) {
  const bin = process.env.LOOP_BIN || claudeBin();

  if (!bin) return { ok: false, found: false, error: 'claude is not installed here' };
  let cwd = loop.cwd;
  let tree = null;
  let base = null;

  if (loop.do === 'edit') {
    // its day and time, and the run's own tail: a run a moment ago may still hold its tree
    const stamp = `${new Date(Date.parse(run.at))
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/T(\d{4}).*/, '-$1')}-${run.id.slice(-4)}`;

    const made = await ensureWorktree({ cwd: loop.cwd, branch: `loops/${loop.id}-${stamp}`, fresh: true });

    if (made.error) return { ok: false, found: false, error: `no worktree for it: ${made.error}` };
    tree = made.path;
    cwd = tree;
    base = await gitOr(tree, ['rev-parse', 'HEAD']);
    patch({ tree, branch: made.branch });
  }

  const sessionId = randomUUID();

  patch({ session: sessionId, cwd });

  const res = await runChild(bin, loopArgs(loop, sessionId), {
    cwd,
    input: `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: loop.prompt }] } })}\n`,
    keep: 4e6,
  });

  const result = res.out
    .split('\n')
    .map(line => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .find(message => message?.type === 'result');

  const answer = result && !result.is_error ? result.structured_output : null;
  let diff = null;

  if (tree) diff = await keepDiff(tree, base, run.id);

  if (!answer) {
    const why =
      res.error ||
      (result?.result
        ? `claude: ${String(result.result).slice(0, 200)}`
        : `claude ended (${res.code}) without an answer${res.err?.trim() ? ` — ${res.err.trim().split('\n').pop().slice(0, 200)}` : ''}`);

    return { ok: false, found: !!diff?.files, error: why, diff };
  }

  return {
    ok: true,
    found: !!answer.found || !!diff?.files,
    said: String(answer.summary || '').slice(0, 200) || (answer.found ? 'It found something.' : 'Nothing found.'),
    report: String(answer.report || '').slice(0, 20_000),
    diff,
  };
}

/** What a run changed in its tree, against where it began: kept as a file, counted; a tree with nothing in it goes. */
async function keepDiff(tree, base, runId) {
  try {
    await gitOut(tree, ['add', '-A', '-N']); // new files show in the diff; the run's tree is its own

    const text = await gitOut(tree, [
      'diff',
      '--no-color',
      '--no-ext-diff',
      '--src-prefix=a/',
      '--dst-prefix=b/',
      base || 'HEAD',
    ]);

    const stat = await gitOut(tree, ['diff', '--numstat', base || 'HEAD']);
    const rows = stat.split('\n').filter(Boolean);

    if (!rows.length) {
      return { files: 0, plus: 0, minus: 0, gone: await letTreeGo(tree) };
    }

    writeFileSync(runFile(runId, 'diff'), text.slice(0, DIFF_MAX), { mode: 0o600 });

    return rows.reduce(
      (sum, row) => {
        const [plus, minus] = row.split('\t');

        return { files: sum.files + 1, plus: sum.plus + (+plus || 0), minus: sum.minus + (+minus || 0) };
      },
      { files: 0, plus: 0, minus: 0 },
    );
  } catch (error) {
    console.error(`[peixairada] a loop's diff not read — ${error.message}`);
    return null;
  }
}

/** A run's tree with nothing in its diff: removed as the sweep would, and its branch with it — git's own checks stand,
 *  and a file git ignores that is only there, or a process, keeps it. Whether it went. */
async function letTreeGo(tree) {
  const rec = worktreesMade[tree];

  if (!rec) return false;

  try {
    const holds = (await treeHolds(tree, rec.repo || tree)) || (await processIn(tree)); // its claude has ended; what it started may not

    if (holds) throw new Error(holds);
    await removeTree(rec.repo || tree, tree);
    delete worktreesMade[tree];
    saveState();
    if (rec.branch && rec.repo) await gitOr(rec.repo, ['branch', '-d', '--', rec.branch]);
    return true;
  } catch (error) {
    console.error(`[peixairada] a loop's empty worktree kept — ${error.message}`);
    return false;
  }
}
