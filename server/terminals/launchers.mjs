// Launchers: a folder's own way to start claude (its Taskfile's tasks), where Claude Code trusts
// the folder.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { CLAUDE_DIR, execFileP } from '../env.mjs';
import { findBin } from '../bins.mjs';
import { termEnv } from './terms.mjs';

// ---- launchers: a folder's own way to start claude ---------------------------------------------------------------
// Some folders do not start claude bare: oracle's Taskfile has `task production-workload`, `task sandbox-workload`,
// `task development-<cluster>`… — each sets a cluster's environment (its credentials and dashboards) and then runs
// claude. A new chat there has to go through one of them, and which is a choice (2026-09-20).
// Nothing is named here: a folder with a Taskfile whose tasks mention Claude in their description has launchers, and
// the page asks (`GET /api/launchers?cwd=`) before starting a chat. `task --list --json` lists them; cached by the
// Taskfile's mtime, so it runs once per edit. A resume (`claude --resume`) never goes through task: its command line is
// the Taskfile's.
// …and only where Claude Code trusts the folder (2026-10-16): `task --list` runs the Taskfile's code — Task resolves a
// dotenv path templated on an `sh:` variable before it lists anything, and a repo can pin its own task for mise's shim
// in a `.tool-versions` — so a cloned repo's or a PR's commands ran the moment its folder was picked for a new chat,
// before Claude Code would have asked whether to trust it. Now task is asked only where Claude Code has the folder, or
// one above it, trusted (`projects[<dir>].hasTrustDialogAccepted` in its config, as Claude Code reads it): the bar at
// which claude itself runs the folder's hooks. Not trusted, a folder has no launchers — a new chat there is a bare
// claude, which asks — and once trusted it has them. The config is `~/.claude.json` (`<CLAUDE_DIR>/.claude.json` for
// another CLAUDE_DIR, as Claude Code places it for its CLAUDE_CONFIG_DIR), read again when it changes; never written.
const CLAUDE_JSON =
  process.env.CLAUDE_JSON ||
  (resolve(CLAUDE_DIR) === join(homedir(), '.claude')
    ? join(homedir(), '.claude.json')
    : join(CLAUDE_DIR, '.claude.json'));

let trustRead = { mtime: null, dirs: new Set() };

export function claudeTrusts(cwd) {
  let mtime;

  try {
    mtime = statSync(CLAUDE_JSON).mtimeMs;
  } catch {
    return false;
  }

  if (trustRead.mtime !== mtime) {
    let projects;

    try {
      projects = JSON.parse(readFileSync(CLAUDE_JSON, 'utf8')).projects || {};
    } catch {
      return false;
    } // caught mid-write: asked again next time

    trustRead = {
      mtime,
      dirs: new Set(
        Object.entries(projects)
          .filter(([, project]) => project?.hasTrustDialogAccepted === true)
          .map(([dir]) => dir),
      ),
    };
  }

  let real = cwd;

  try {
    real = realpathSync(cwd);
  } catch {
    // not there: the path as given
  }

  // up to the repository's own folder and no further (2026-11-06), as Claude Code walks it: a trusted folder of repos (an
  // org's root) trusts none of them, nor a fresh clone in it whose Taskfile would run before claude ever asked
  for (let dir of new Set([resolve(cwd), real])) {
    for (;;) {
      if (trustRead.dirs.has(dir)) return true;
      if (existsSync(join(dir, '.git'))) break;
      const up = dirname(dir);

      if (up === dir) break;
      dir = up;
    }
  }

  return false;
}

const TASKFILES = [
  'Taskfile.yml',
  'Taskfile.yaml',
  'taskfile.yml',
  'taskfile.yaml',
  'Taskfile.dist.yml',
  'Taskfile.dist.yaml',
];

const launcherCache = new Map(); // cwd → { mtime, launchers, places } — or { mtime, asking }, the run under way
const untrustedSaid = new Set(); // the folders whose Taskfile was left unasked, logged once each

export const TASK_NAME = /^\w[\w:.-]*$/; // a word's character first (2026-11-27): `task -x` is an option

export function taskfileOf(cwd) {
  for (const name of TASKFILES) {
    const path = join(cwd, name);

    if (existsSync(path)) return path;
  }

  return null;
}

/** Only an answer is kept (2026-10-03): a `task` that failed — a timeout, a broken include, a shim's hiccup — was
 *  cached as "no launchers" until the Taskfile itself changed, and a new chat there quietly started a bare claude.
 *  Asks at the same time share one run. */
export function launchersFor(cwd) {
  const file = cwd && taskfileOf(cwd);

  if (!file) return Promise.resolve([]);

  if (!claudeTrusts(cwd)) {
    if (!untrustedSaid.has(cwd)) {
      untrustedSaid.add(cwd);

      console.log(
        `[peixairada] ${cwd}: its Taskfile is not asked for launchers — Claude Code has not trusted the folder`,
      );
    }

    return Promise.resolve([]);
  }

  let mtime;

  try {
    mtime = statSync(file).mtimeMs;
  } catch {
    return Promise.resolve([]);
  }

  const hit = launcherCache.get(cwd);

  if (hit?.mtime === mtime) return hit.asking || Promise.resolve(hit.launchers);
  const bin = findBin('task', 'Taskfile launchers are disabled');

  if (!bin) return Promise.resolve([]);

  const asking = execFileP(bin, ['--list', '--json'], { cwd, env: termEnv(), timeout: 15_000, maxBuffer: 4e6 }).then(
    ({ stdout }) => {
      const tasks = (JSON.parse(stdout).tasks || []).filter(task => /\bclaude\b/i.test(task.desc || ''));
      const launchers = tasks.map(task => ({ name: task.name, desc: task.desc || '' }));

      launcherCache.set(cwd, { mtime, launchers, places: new Map(tasks.map(task => [task.name, task.location])) });
      return launchers;
    },
    error => {
      console.error(`[peixairada] task --list in ${cwd}: ${String(error.message).split('\n')[0]}`);
      if (launcherCache.get(cwd)?.asking === asking) launcherCache.delete(cwd);
      return [];
    },
  );

  launcherCache.set(cwd, { mtime, asking });
  return asking;
}

/** Why `task` cannot start a chat in `cwd`, null when it can: a name task would not read as an option (TASK_NAME), one of
 *  the launchers its Taskfile lists, which it lists only where Claude Code trusts the folder (launchersFor). A new
 *  chat's (POST /api/terminals) and a plugin's (ctx.startChat). */
export async function launcherWhy(cwd, task) {
  if (typeof task !== 'string' || !TASK_NAME.test(task)) return `${JSON.stringify(task)} is no task's name`;
  const launchers = await launchersFor(cwd);

  if (launchers.some(launcher => launcher.name === task)) return null;

  return `no launcher named ${task} in ${cwd || '(no folder)'} — ${
    cwd && taskfileOf(cwd) && !claudeTrusts(cwd)
      ? 'its Taskfile not asked: Claude Code has not trusted the folder'
      : `its Taskfile has ${launchers.map(launcher => launcher.name).join(', ') || 'none'}`
  }`;
}

// ---- what a launcher hands on to its claude (2026-12-28) ---------------------------------------------------------------
// The board gives each claude it starts two flags of its own, its gate and its plugin (spawn.mjs). A launcher's claude can
// have them after `--`, where the Taskfile's own command takes `{{.CLI_ARGS}}`: read here off the file, never by running
// it (`task --dry` runs its `sh:` variables). go-task quotes each word itself, so the place must stand bare: within quotes
// they would come as one word, a prompt. What is read wrong is found out all the same: the plugin's first ask never comes
// (inchat.mjs). **Flags alone, never a chat's words**: go-task fills in `{{…}}` in whatever it is given.
const ARGS_HERE = /^\{\{-?\s*\.CLI_ARGS\s*(?:\|\s*default\b[^}]*)?-?\}\}(?=\s|$)/;
const RUNS_CLAUDE = /(?:^|[\s/])claude(?=\s)(?!.*\s--\s)/s; // past a `--` of its own they would be words, not flags

const depthOf = line => line.length - line.trimStart().length;
const isText = line => !!line.trim() && !line.trim().startsWith('#');

/** Whether a shell line gives its claude the launcher's own words, each a word of its own. */
export function givesOn(command) {
  const line = command.replace(/\\\n/g, ' ');
  let quote = '';
  let from = 0; // where the command it is in begins

  for (let at = 0; at < line.length; at++) {
    const char = line[at];

    if (quote) {
      if (char === '\\' && quote === '"') at++;
      else if (char === quote) quote = '';
    } else if (char === '\\') at++;
    else if (char === '"' || char === "'") quote = char;
    else if (/[;&|\n]/.test(char)) from = at + 1;
    else if (char === '{' && /^\s?$/.test(line[at - 1] ?? '') && ARGS_HERE.test(line.slice(at))) {
      const whole = line.slice(from).split(/[;&|\n]/)[0]; // its own `--settings` and the gate's: one of the two is lost

      if (RUNS_CLAUDE.test(line.slice(from, at)) && !/\s--settings\b/.test(whole)) return true;
    }
  }

  return false;
}

/** A YAML scalar as the text it is: its quotes off, a block's `|` gone. */
function scalar(text) {
  const plain = text.replace(/^[|>][-+\d]*[ \t]*\n/, '').trim();

  if (/^'[\s\S]*'$/.test(plain)) return plain.slice(1, -1).replaceAll("''", "'");
  return /^"[\s\S]*"$/.test(plain) ? plain.slice(1, -1).replace(/\\(["\\])/g, '$1') : plain;
}

/** What a task's block runs, in order: its commands' words, or the name of another task. */
function commandsOf(lines, at) {
  const deep = depthOf(lines[at]);
  const after = lines.findIndex((line, index) => index > at && isText(line) && depthOf(line) <= deep);
  const block = lines.slice(at + 1, after < 0 ? undefined : after);
  const start = block.findIndex(line => /^\s*cmds?:/.test(line));
  const short = lines[at].slice(lines[at].indexOf(':') + 1).trim(); // `name: a command`, the whole of a task

  if (short && !short.startsWith('#')) return [{ runs: scalar(short) }];
  if (start < 0) return [];
  const keyDeep = depthOf(block[start]);

  const till = block.findIndex(
    (line, index) =>
      index > start && isText(line) && (depthOf(line) < keyDeep || (depthOf(line) === keyDeep && !/^\s*-/.test(line))),
  );

  const own = block.slice(start, till < 0 ? undefined : till).filter(line => !/^\s*#/.test(line));

  return own
    .join('\n')
    .replace(/^\s*cmds?:[ \t]*/, '')
    .split(/^\s*-\s+/m)
    .map(item => item.replace(/^cmd:[ \t]*/, ''))
    .filter(item => item.trim())
    .map(item => {
      const other = /^task:[ \t]*["']?([\w:.-]+)["']?[ \t]*$/m.exec(item);

      return other ? { task: other[1] } : { runs: scalar(item) };
    });
}

/** Whether the task on line `at` of a Taskfile hands its words on to a claude, itself or by another task of that file. */
export function takesArgs(text, at, hops = 3) {
  const lines = text.split('\n');

  if (!lines[at]?.includes(':')) return false;

  return commandsOf(lines, at).some(({ runs, task }) => {
    if (!task) return givesOn(runs);
    const key = new RegExp(`^\\s{${depthOf(lines[at])}}["']?${task.replace(/[.]/g, '\\.')}["']?:`);
    const there = hops > 0 ? lines.findIndex(line => key.test(line)) : -1;

    return there >= 0 && takesArgs(text, there, hops - 1);
  });
}

/** Whether what follows `--` reaches the claude of this launcher, as its Taskfile reads now. */
export async function launcherTakes(cwd, task) {
  await launchersFor(cwd); // its place in the file
  const place = launcherCache.get(cwd)?.places?.get(task);
  const file = place?.taskfile || taskfileOf(cwd);

  try {
    const text = readFileSync(file, 'utf8');
    const named = text.split('\n').findIndex(line => line.replace(/["']/g, '').trimStart().startsWith(`${task}:`));

    return takesArgs(text, place?.line ? place.line - 1 : named);
  } catch (error) {
    console.error(`[peixairada] task ${task}: its Taskfile was not read for what it hands on: ${error.message}`);
    return false;
  }
}
