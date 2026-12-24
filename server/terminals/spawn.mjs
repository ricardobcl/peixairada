// A drawer started: claude, a zsh or vim, each in a holder — adopted again at boot, tied to its chat
// by pid.
import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { basename, dirname, join, sep } from 'node:path';
import { userInfo } from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { FALLBACK_SHELL } from '../../lib/platform.mjs';
import { execFileP, ROOT, SCRATCH_DIR, STATE_FILE } from '../env.mjs';
import { canRun, claudeBin, findBin, MISSING, nodeGone } from '../bins.mjs';
import { gateArgs } from '../keep/gate.mjs';
import { cloneFor, cloneUnder, folderBack, putBack } from '../folders.mjs';
import { privateDir } from '../key.mjs';
import { ptyHelper } from '../pty.mjs';
import { inScope } from '../linux/scope.mjs';
import { pidAlive } from '../registry.mjs';
import { boardConfig, tildePath } from '../setup.mjs';
import { expectMod, modArgs, proveMod } from '../slack/inchat.mjs';
import { broadcast, schedulePush } from '../sse.mjs';
import { launcherTakes } from './launchers.mjs';
import { envs, indexing, saveState, sessions } from '../state.mjs';
import { connectHolder, endedByHello, holderSend } from './holder.mjs';
import {
  drawerEnv,
  HOLDER,
  HOLDER_START_MS,
  SOCK_MAX,
  TERM_LINGER_MS,
  terms,
  TERMS_DIR,
  termsAvailable,
  termSummary,
} from './terms.mjs';
import { errText, UNDER_AGENT } from '../update.mjs';

let termSeq = 0;

// The shell a drawer runs claude through, and the one a shell tab (⌥⌘T) is (2026-09-28; /bin/zsh for both before): the
// login shell, which is where the PATH the tools want gets built (.zshrc, .bash_profile — mise activates there).
// claude goes through `-l -i -c 'exec "$0" "$@"'`, which zsh and bash read alike; with any other login shell (fish) the
// tab is still that shell and claude goes through zsh, as it always did (FALLBACK_SHELL: bash on a Linux without it).
export const LOGIN_SHELL = (() => {
  try {
    const sh = userInfo().shell;

    return sh && existsSync(sh) ? sh : FALLBACK_SHELL;
  } catch {
    return FALLBACK_SHELL;
  }
})();
const RUN_SHELL = /\/(zsh|bash)$/.test(LOGIN_SHELL) ? LOGIN_SHELL : FALLBACK_SHELL;
// The in-app editor's other pick (2026-10-21): vim in the chat's folder, on a tab as a zsh is — run as claude is, through
// the login shell, so the vim its PATH finds. VIM_BIN for another one, or the tests' stand-in.
const VIM_BIN = process.env.VIM_BIN || 'vim';
// A drawer's claude answers to macOS for itself (2026-11-23): the microphone, the camera and Automation are asked of the
// *responsible* process, and a drawer's was this server's node — launchd's, a hardened binary with no audio-input
// entitlement —, so tccd refused /voice without asking anyone. Claude Code carries the entitlement and the usage string:
// through lib/disclaim.c (an exec, the same pid) it is its own, and macOS asks for Claude Code (steadyClaude names it).
// Built with cc into the state folder, once per source; no developer tools, none — a drawer starts as before.
// DISCLAIM=off for none.
const DISCLAIM_SRC = join(ROOT, 'lib', 'disclaim.c');
let disclaimAt = null;

function disclaimBin() {
  if (process.platform !== 'darwin' || process.env.DISCLAIM === 'off') return Promise.resolve(null);
  return (disclaimAt ??= buildDisclaim().catch(error => {
    console.error(`[peixairada] a drawer's claude cannot ask macOS for the microphone: ${errText(error)}`);
    return null;
  }));
}

async function buildDisclaim() {
  const src = readFileSync(DISCLAIM_SRC);
  const dir = privateDir(join(dirname(STATE_FILE), 'bin'));
  const out = join(dir, `disclaim-${createHash('sha256').update(src).digest('hex').slice(0, 12)}`);

  if (!canRun(out)) {
    const cc = findBin('cc', "a drawer's claude cannot ask macOS for the microphone");

    if (!cc) return null;

    // /usr/bin/cc with no developer tools asks to install them, in a dialog: not a server's to raise, unasked
    if (cc === '/usr/bin/cc') {
      const dev = await execFileP('/usr/bin/xcode-select', ['-p'], { timeout: 10_000 }).then(
        result => result.stdout.trim(),
        () => '',
      );

      if (!dev || !existsSync(dev)) {
        throw new Error('no developer tools to build lib/disclaim.c (xcode-select --install)');
      }
    }

    const tmp = `${out}.${process.pid}`;

    // in a process group of its own, ended with this server: one stopped mid-build (a cold Mac's first cc takes
    // seconds) left the compiler and its linker running behind it, writing into a state folder nobody would use.
    // spawn, not execFile, which has no `detached`
    const build = spawn(cc, ['-O2', '-o', tmp, DISCLAIM_SRC], {
      detached: true,
      stdio: ['ignore', 'ignore', 'pipe'],
      timeout: 120_000,
    });

    let said = '';

    build.stderr?.setEncoding('utf8').on('data', chunk => (said += chunk));

    const end = () => {
      try {
        process.kill(-build.pid, 'SIGTERM');
      } catch {
        // the build ended already
      }
    };

    process.once('exit', end);

    try {
      await new Promise((resolve, reject) => {
        build.on('error', reject); // every one heard, the timeout's kill's too

        build.once('close', (code, signal) =>
          code === 0
            ? resolve(null)
            : reject(new Error(`cc ${signal || `exited ${code}`}: ${said.trim().slice(-300)}`)),
        );
      });
    } finally {
      process.off('exit', end);
    }

    renameSync(tmp, out);
  }

  // the build an older source made: a claude it started has exec'd past it
  for (const file of readdirSync(dir)) {
    if (/^disclaim-[0-9a-f]{12}$/.test(file) && join(dir, file) !== out) {
      try {
        unlinkSync(join(dir, file));
      } catch {
        // gone already: another server cleaned it up
      }
    }
  }

  return out;
}

// …and from one path (2026-12-13). tccd knows a bare binary by its path ("identifier <path>, type: 1" in its log), and
// every Claude Code version has a path of its own (Caskroom/claude-code/<version>/claude,
// ~/.local/share/claude/versions/<version>): each update was a new app to macOS, asked again for every folder, the
// microphone and whatever its Chromes do. A grant also holds the signer, which every version shares, so a copy of the
// binary at one path keeps them all. The copy is a clone (APFS: no space, no time), refreshed when the binary changes;
// a running claude keeps the file it started from. It lies in the install's folders, with `current` for the version,
// because Claude Code reads how it was installed off them: a Homebrew one (`/Caskroom/`) never updates itself. The file
// is `Claude Code`, whatever the install's is: macOS names a bare binary by its file's name, in the question and in
// System Settings, and the native installer's is the version alone.
// Only a Mach-O is cloned: a script's grants are its interpreter's, and it needs the files beside it. And only claude's
// own: a version manager's shim (Volta's `volta-shim`, `mise`) picks its tool by the name it was run as, and has none
// called `Claude Code`.
const CLONE_NAME = 'Claude Code';
const VERSION_PART = /^v?\d+\.\d+(\.\d+)?([-+.][\w.-]*)?$/;
const CLAUDE_FILES = new Set(['claude', 'claude.exe']); // Homebrew's and mise's, npm's; the native installer's is its version
const MACHO = new Set(['cffaedfe', 'cefaedfe', 'cafebabe', 'bebafeca']);
let steadying = null;

export async function steadyClaude(bin, root = join(dirname(STATE_FILE), 'bin', 'claude')) {
  let real;
  let from;

  try {
    real = realpathSync(bin);
    from = statSync(real);
  } catch {
    return bin; // not there to clone: the spawn says so
  }

  const parts = real.split('/');
  const name = parts.at(-1);

  if (!CLAUDE_FILES.has(name) && !VERSION_PART.test(name)) return bin; // a shim: run by its link's name
  if (!parts.some(part => VERSION_PART.test(part)) || !isMachO(real)) return bin; // a path no update changes, or no binary to clone
  const folders = parts.slice(0, -1).map(part => (VERSION_PART.test(part) ? 'current' : part));
  const out = join(root, ...folders, CLONE_NAME);

  try {
    const have = statSync(out);

    if (have.size === from.size && Math.abs(have.mtimeMs - from.mtimeMs) < 1) return out;
  } catch {
    // not cloned yet
  }

  steadying ??= cloneClaude(real, from, root, out).finally(() => {
    steadying = null;
  });

  return steadying;
}

function isMachO(file) {
  const head = Buffer.alloc(4);
  let fd;

  try {
    fd = openSync(file, 'r');
    readSync(fd, head, 0, 4, 0);
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }

  return MACHO.has(head.toString('hex'));
}

async function cloneClaude(real, from, root, out) {
  const tmp = `${out}.${process.pid}`;

  try {
    privateDir(root);
    mkdirSync(dirname(out), { recursive: true });
    await copyFile(real, tmp, constants.COPYFILE_FICLONE);
    utimesSync(tmp, from.atime, from.mtime); // what tells the clone from the next version's binary
    renameSync(tmp, out);

    return out;
  } catch (error) {
    console.error(
      `[peixairada] a drawer's claude runs from ${tildePath(real)}, and macOS asks it again after each update: ${errText(error)}`,
    );

    try {
      unlinkSync(tmp);
    } catch {
      // never made
    }

    return real;
  }
}

/**
 * Start `claude` (or `claude --resume <id>`, or `task <name>` — a launcher, see above) in `cwd`: write the spec, spawn
 * the holder detached (its own session, so a signal to this server never reaches it), wait for its socket. The holder
 * runs the CLI through an interactive login zsh, because the app's server has a bare PATH and the tools Claude will
 * call — git, gh, node — are on the PATH that .zshrc builds (mise activates there); `exec` makes claude take over the
 * shell's pid, which is the pid the registry will report — with a launcher, task takes the pid and claude is a
 * descendant, which linkTermToRegistry knows.
 * `prompt` (2026-10-31): the chat's first prompt, given as claude's own argument after `--` — Claude Code sends it once it
 * is up, past a folder's trust question, where keys typed into a claude still starting are lost or answer that question.
 * Only the words you wrote in the board's Send box; never logged.
 * A drawer that did not start is said in the server's log too (2026-12-04): its error went to the page alone, so when an
 * outage of them began and ended was nobody's to read. A 4xx is the ask's (a folder to clone, a bad id), no failure.
 */
const PROMPT_MAX = 100_000;

export async function spawnTerm(spec) {
  const started = await startTerm(spec);

  sayNotStarted(spec, started);
  return started;
}

function sayNotStarted(spec, { code = 0, error = '' }) {
  if (code < 500) return;
  const kind = spec.editor || (spec.shell ? 'a shell' : spec.task ? `task ${spec.task}` : 'claude');

  console.error(
    `[peixairada] a terminal did not start (${kind}${spec.cwd ? ` in ${tildePath(spec.cwd)}` : ''}): ${error}`,
  );
}

/** What a drawer runs, or why this Mac starts none.
 *  @returns {{ bin: string | null, code?: number, error?: string }} */
function binOf({ editor = null, shell = false, task = null } = {}) {
  if (!termsAvailable()) {
    return { bin: null, code: 501, error: 'node-pty is not available — run npm install and restart the server' };
  }

  // asked before every drawer, not only at boot (2026-12-04): a reinstall since took the helper's bit, and each drawer
  // after failed with posix_spawnp
  const unrunnable = ptyHelper();

  if (unrunnable) return { bin: null, code: 500, error: unrunnable };
  const gone = nodeGone(UNDER_AGENT); // a holder is a Node of its own

  if (gone) return { bin: null, code: 500, error: gone };

  const bin = editor
    ? VIM_BIN
    : shell
      ? LOGIN_SHELL
      : task
        ? findBin('task', 'Taskfile launchers are disabled')
        : claudeBin(); // a shell holder runs the shell itself (see termhold.mjs); the chat's is claude, or its launcher

  if (bin) return { bin };

  return {
    bin: null,
    code: 503,
    error: task ? MISSING.task : MISSING.claude,
  };
}

/** A folder that is not there, or still being cloned: what the page is told, the clone that brings it with it. */
function folderMissing(cwd) {
  if (existsSync(cwd) && !cloneUnder(cwd)) return null;
  const clone = cloneFor(cwd);

  return {
    code: 409,
    missing: cwd,
    clone,
    error: clone
      ? `${tildePath(cwd)} is not checked out — ${clone.ref} clones it`
      : boardConfig().roots.some(root => root.org && (cwd + sep).startsWith(root.dir + sep))
        ? `${tildePath(cwd)} is not there — its repo is checked out, but not this folder in it (a worktree since removed?)`
        : `${tildePath(cwd)} is not there, and no folder of repos with an org holds it to clone it from (Settings › Projects)`,
  };
}

/** A drawer's socket too deep for macOS (2026-10-14: the holder could not listen, and said only that it exited). */
function sockTooDeep(id) {
  const sock = join(TERMS_DIR, `${id}.sock`);

  if (Buffer.byteLength(sock) <= SOCK_MAX) return null;

  return {
    code: 500,
    error: `the drawers' folder is too deep for a socket: ${sock} is ${Buffer.byteLength(sock)} bytes, this system takes ${SOCK_MAX} — set TERMS_DIR to a shorter folder`,
  };
}

const termId = seq => `t${seq}-${Date.now().toString(36)}`;

/** Why a chat's claude would not start here, for a take-over: asked before the one it runs in is ended, or nothing
 *  replaces it. Null when it would, a folder that is put back (putBack) among them. */
export function whyNotHere(cwd, session) {
  const { bin, code, error } = binOf();
  const gone = cwd && cwd !== SCRATCH_DIR && folderMissing(cwd);

  const back =
    gone && !cloneUnder(cwd) && !cloneFor(cwd, session.startedIn) && folderBack(cwd, session.startedIn) !== null;

  const why =
    (!bin && { code, error }) ||
    (!cwd && { code: 400, error: 'no cwd known for this chat' }) ||
    (!back && gone) ||
    sockTooDeep(termId(termSeq + 1));

  if (!why) return null;
  sayNotStarted({ cwd }, why);
  return why;
}

async function startTerm({
  cwd,
  sessionId = null,
  cols = 120,
  rows = 30,
  shell = false,
  editor = null,
  run = null,
  task = null,
  prompt = null,
  newId = null,
  fork = null,
  of = null,
  attach = null,
  claudePid = null,
  agent = null,
}) {
  const { bin, ...none } = binOf({ editor, shell, task });

  if (!bin) return none;
  if (!cwd) return { code: 400, error: 'no cwd known for this chat' };

  if (cwd === SCRATCH_DIR) {
    try {
      mkdirSync(SCRATCH_DIR, { recursive: true });
    } catch (error) {
      return { code: 500, error: `${tildePath(SCRATCH_DIR)} could not be made: ${error.message}` };
    }
  } // the no-folder chats' own: made on the first, and again after it was deleted

  // not there — or being cloned: the page clones it (`clone`, the repo it was a checkout of) and asks again (2026-10-09);
  // a chat's own folder gone from a repo that is there is put back, or the chat starts in what is left of it (2026-10-19)
  let back = null;

  const whose = sessionId || fork || of; // `of`: the chat a new one takes its folder from

  const chat = whose && sessions.get(whose);

  if (whose && !existsSync(cwd) && !cloneUnder(cwd) && !cloneFor(cwd, chat?.startedIn)) {
    back = await putBack(cwd, chat);

    if (back) {
      console.log(
        `[peixairada] ${tildePath(cwd)} is gone — ${back.made ? `its worktree made again, ${back.branch ? `on ${back.branch}` : 'detached'}` : back.tree ? `${back.branch} is out in ${tildePath(back.tree)}` : `started in ${tildePath(back.cwd)}${back.why ? `: ${back.why}` : ''}`}`,
      );

      back = { from: cwd, ...back };
      cwd = back.cwd;
    }
  }

  const missing = folderMissing(cwd);

  if (missing) return missing;

  // `newId` (2026-10-31): a new chat under an id the board picked — `--session-id` — so it is known before claude registers;
  // with `fork`, a copy of that chat under it (Claude Code's --fork-session: the chat itself is not written to)
  // `attach` (2026-11-04): a background session in this drawer, its worker's pid `claudePid`: the client registers nothing, and ending it leaves the session running
  // a chat's id is a file's name, and one that began with - would be read as an option of claude's (2026-11-06)
  if ([sessionId, fork, newId].some(id => id != null && !/^[\w][\w-]{0,127}$/.test(String(id)))) {
    return { code: 400, error: 'not a chat id' };
  }

  const args = editor
    ? ['.']
    : task
      ? [task]
      : shell
        ? []
        : attach
          ? ['attach', attach]
          : sessionId
            ? ['--resume', sessionId]
            : fork && newId
              ? ['--resume', fork, '--fork-session', '--session-id', newId]
              : newId
                ? ['--session-id', newId]
                : [];

  // `agent` (2026-11-06): a new chat as that agent, '' as no agent over a folder's own; a resume never — Claude Code puts the
  // transcript's back itself, and a flag beside --resume would override it
  if (typeof agent === 'string' && !editor && !task && !shell && !attach && !sessionId && !fork) {
    args.push('--agent', agent);
  }

  const said = args.map(arg => (arg === '' ? "''" : arg)).join(' '); // the log's: the prompt is yours, and not the log's to keep

  // every claude the board starts, a launcher's too where its Taskfile hands them on (2026-12-28); a session attached to
  // runs elsewhere. The board's plugin (slack/inchat.mjs), and the hook that asks or refuses for you (keep/gate.mjs)
  const starts = !editor && !shell && !attach && (!task || (await launcherTakes(cwd, task)));
  const mod = starts ? await modArgs(task ? claudeBin() : bin) : [];
  const flags = starts ? [...mod, ...gateArgs()] : [];
  const gate = starts && !(task && flags.some(flag => flag.includes('{{'))); // go-task would fill it in

  // a launcher gets the flags alone, never `prompt` or any other word of a chat: go-task fills in `{{…}}` in them
  if (gate) args.push(...(task ? ['--'] : []), ...flags);

  // the words alone (2026-11-06): a handoff quotes Claude's replies and PR titles, and a control character in them is
  // nobody's to send — a carriage return, an escape — so only tabs and newlines stay
  if (prompt && !editor && !task && !shell) {
    args.push(
      '--',
      String(prompt)
        .replace(/\r\n?/g, '\n')
        .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')
        .slice(0, PROMPT_MAX),
    );
  }

  const id = termId(++termSeq);
  const deep = sockTooDeep(id);

  if (deep) return deep;

  try {
    privateDir(TERMS_DIR);
  } catch (error) {
    return { code: 500, error: error.message };
  }

  // claude itself, never a zsh, vim or a launcher: what they run answers to this server as before (see disclaimBin)
  const disclaim = !shell && !editor && !task ? await disclaimBin() : null;

  const spec = {
    id,
    sessionId: sessionId || (!shell && !editor && !task && newId) || null,
    cwd,
    bin: disclaim ? await steadyClaude(bin) : bin, // the path macOS knows it by (see steadyClaude)
    args,
    shell,
    editor,
    ...(run && { run }), // a run's command and title (lib/termhold.mjs RUN_SH): the shell claude goes through runs it
    sh: shell && !editor && !run ? LOGIN_SHELL : RUN_SHELL,
    task,
    cols: Math.min(500, Math.max(20, cols | 0)),
    rows: Math.min(200, Math.max(5, rows | 0)),
    resume: !shell && !!(sessionId || fork),
    ...(fork && { fork }),
    ...(attach && { attach, claudePid }),
    ...(disclaim && { disclaim }),
    ...(gate && mod.length && { mod: true }),
    ...(gate && { gate }),
    startedAt: new Date().toISOString(),
  };

  const logFile = join(TERMS_DIR, `${id}.log`);
  const [program, ...holderArgs] = await inScope(id, [process.execPath, HOLDER, TERMS_DIR, id]);
  let failed = null; // the system would not start it: a folder it may not enter, a node that is gone
  let child;

  try {
    writeFileSync(join(TERMS_DIR, `${id}.json`), JSON.stringify(spec));
    const log = openSync(logFile, 'a');

    child = spawn(program, holderArgs, {
      cwd,
      env: { ...drawerEnv(), PEIXAIRADA_DRAWER: id },
      detached: true,
      stdio: ['ignore', log, log],
    });

    child.on('error', error => (failed = error));
    child.unref();
    closeSync(log);
  } catch (error) {
    return { code: 500, error: `could not start a terminal holder: ${error.message}` };
  }

  const term = {
    ...spec,
    pid: null,
    holderPid: child.pid,
    exited: null,
    sock: null,
    clients: new Set(),
    snapQ: [],
    lastSnap: null,
    engine: null, // the holder's hello says it
  };

  const t0 = Date.now();

  for (;;) {
    try {
      await connectHolder(term);
      break;
    } catch (error) {
      if (failed) {
        rmSync(join(TERMS_DIR, `${id}.json`), { force: true });
        rmSync(logFile, { force: true });
        return { code: 500, error: `could not start a terminal holder: ${failed.message}` };
      }

      if (child.exitCode !== null || child.signalCode) {
        let why = '';

        try {
          why = JSON.parse(readFileSync(join(TERMS_DIR, `${id}.json`), 'utf8')).error || '';
        } catch {
          // the holder wrote no reason: its exit code and log are said
        }

        return {
          code: 500,
          error: why || `the terminal holder exited (${child.exitCode ?? child.signalCode}) — see ${logFile}`,
        };
      }

      if (Date.now() - t0 > HOLDER_START_MS) {
        // given up on, it is ended — or it comes up late with a claude in it that nothing tracks until the next boot
        try {
          process.kill(child.pid, 'SIGTERM');
        } catch {
          // it ended meanwhile
        }

        return {
          code: 500,
          error: `the terminal holder did not answer in ${HOLDER_START_MS / 1000} s (${error.message}) — see ${logFile}`,
        };
      }

      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  terms.set(id, term);
  expectMod(term);

  console.log(
    `[peixairada] terminal ${id}: ${editor || (run ? `a run, “${run.title}”` : shell ? basename(LOGIN_SHELL) : task ? `task ${task}` : `claude${said ? ` ${said}` : ''}${args.includes('--') ? ' -- <a prompt of yours>' : ''}`)} in ${cwd} (pid ${term.pid}, holder ${term.holderPid}, ${term.engine})`,
  );

  endedByHello(term);
  broadcast('terminal', termSummary(term));
  const session = spec.sessionId && sessions.get(spec.sessionId);

  if (session) schedulePush(session);
  return { code: 201, terminal: termSummary(term), ...(back && { back }) };
}

/** On boot: the holders from before this server — adopt the ones that answer, clean up after the dead. All at once:
 *  one after another, every holder that does not answer cost its whole wait before the board could start. */
export async function adoptHolders() {
  if (!existsSync(TERMS_DIR)) return;

  // a folder not this user's alone is nobody's drawers to adopt (2026-11-06): its specs would name sockets of anyone's
  try {
    privateDir(TERMS_DIR);
  } catch (error) {
    console.error(`[peixairada] no drawers adopted: ${error.message}`);
    return;
  }

  await Promise.allSettled(
    readdirSync(TERMS_DIR)
      .filter(file => file.endsWith('.json'))
      .map(file => adoptHolder(file)),
  );
}

/** What a drawer is, off its spec or its holder's hello, which carries the same. */
const drawerFrom = meta => ({
  sessionId: meta.sessionId ?? null,
  cwd: meta.cwd,
  bin: meta.bin,
  args: meta.args,
  shell: !!meta.shell,
  editor: meta.editor ?? null,
  run: meta.run ?? null,
  ran: meta.ran ?? null,
  task: meta.task ?? null,
  fork: meta.fork ?? null,
  attach: meta.attach ?? null,
  claudePid: meta.claudePid ?? null,
  cols: meta.cols,
  rows: meta.rows,
  resume: !!meta.resume,
  mod: !!meta.mod,
  startedAt: meta.startedAt,
  pid: meta.pid,
  holderPid: meta.holderPid,
  exited: meta.exited ?? null,
  gate: !!meta.gate,
});

const ADOPT_AGAIN_MS = [2000, 10_000, 60_000, 300_000]; // for a holder slow to answer: swapped out, a Mac under load

/** One holder adopted: by its file, or, that one cut short, by the socket of the same name. One alive that does not
 *  answer is asked again later (`tries`), or its claude would read as running outside the board. */
async function adoptHolder(file, tries = 0) {
  const name = file.slice(0, -5);
  let meta = null;

  try {
    meta = JSON.parse(readFileSync(join(TERMS_DIR, file), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return; // it ended meanwhile
    console.log(`[peixairada] terminal ${name}: its file does not read (${error.message}) — asking its holder`);
  }

  const id = meta?.id || name;
  const seq = Number((id.match(/^t(\d+)-/) || [])[1]);

  if (seq > termSeq) termSeq = seq;

  const term = {
    id,
    ...drawerFrom(meta || {}),
    sock: null,
    clients: new Set(),
    snapQ: [],
    lastSnap: null,
    engine: null, // the holder's hello says it
  };

  try {
    const hello = await connectHolder(term);

    if (!meta) {
      Object.assign(term, drawerFrom(hello));
      if (term.sessionId) holderSend(term, { t: 'meta', sessionId: term.sessionId }); // it writes its file again
    }

    terms.set(id, term);
    expectMod(term);
    if (term.claudePid) proveMod(term);
    noteEnv(term.sessionId, term.task); // a launcher's drawer from before the record existed, or from before a restart

    if (term.exited !== null) {
      setTimeout(() => {
        if (terms.get(id) === term) terms.delete(id);
      }, TERM_LINGER_MS).unref();
    }

    console.log(
      `[peixairada] terminal ${id}: adopted — pid ${term.pid}, holder ${term.holderPid}${term.exited !== null ? `, exited ${term.exited}` : ''}${term.sessionId ? `, chat ${term.sessionId}` : ''} (${term.engine})`,
    );

    if (tries) {
      broadcast('terminal', termSummary(term));
      if (sessions.has(term.sessionId)) schedulePush(sessions.get(term.sessionId));
    }
  } catch (error) {
    const gone = meta?.holderPid ? !pidAlive(meta.holderPid) : ['ENOENT', 'ECONNREFUSED'].includes(error.code);

    if (!gone) {
      const again = ADOPT_AGAIN_MS[tries];

      console.log(
        `[peixairada] terminal ${id}: holder ${meta?.holderPid ?? '(pid not known)'} is alive but not answering (${error.message}) — ${again ? `asked again in ${again / 1000} s` : 'left alone'}`,
      );

      if (again) setTimeout(() => void adoptHolder(file, tries + 1), again).unref();
      return;
    }

    for (const ext of ['.json', '.json.tmp', '.sock', '.log']) {
      try {
        unlinkSync(join(TERMS_DIR, id + ext));
      } catch {
        // never made, or gone already
      }
    }

    console.log(`[peixairada] terminal ${id}: its holder is gone — cleaned up`);
  }
}

/** pid → parent pid for every process, from one `ps`. Asked for only while a launcher's drawer has no session yet —
 *  and only when a process in the registry is not in the last table (2026-10-03: a `ps` blocked the server ~20 ms on
 *  every registry write by any claude, for as long as a launcher sat at an SSO prompt). Parents do not change. */
let ppidTable = null;

export function parentPids(need = []) {
  if (ppidTable && need.every(pid => ppidTable.has(pid))) return ppidTable;
  const table = new Map();

  try {
    for (const line of execFileSync('/bin/ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }).split('\n')) {
      const [pid, pp] = line.trim().split(/\s+/).map(Number);

      if (pid) table.set(pid, pp);
    }
  } catch (error) {
    console.error(`[peixairada] ps: ${error.message}`);
  }

  return (ppidTable = table);
}

/** A drawer whose claude is not known yet: its PTY's process is in no registry file, and it has none tied. Behind a launcher, or
 *  a `claude` that does not exec (2026-11-04: a wrapper script's drawer stayed on the chat it began when /clear moved its claude on,
 *  showing the new chat under the old card, the new card with no drawer). An attach's is the worker it was given. */
export const untied = (term, regPids) =>
  !term.shell && term.exited === null && !term.claudePid && !regPids.has(term.pid);

const descends = (pid, from, ppids) => {
  if (!ppids) return false;

  for (let ancestor = ppids.get(pid), depth = 0; ancestor > 1 && depth < 64; ancestor = ppids.get(ancestor), depth++) {
    if (ancestor === from) return true;
  }

  return false;
};

/**
 * A new chat has no session id until claude registers; the pid ties the two together, and the holder is told. The PTY's
 * process *is* claude (`exec`) — except behind a launcher, where it is `task` and claude a descendant (task → sh →
 * mise → claude), found through `ps`: `ppids` when such a drawer is waiting. The registry pid is kept as claudePid, so
 * the drawer's own process is known when the chat gets a rival.
 */
/**
 * Remember which environment a chat was started in (`task production-workload`…), so ⌥⌘O can list oracle's open
 * chats under it long after the drawer has gone. Forgotten sessions are pruned on the way, but never while the
 * initial scan is still running — an adopted holder records its env before the registry is read, and `sessions`
 * is not yet the whole truth then.
 */
function noteEnv(sessionId, task) {
  if (!sessionId || !task || envs[sessionId] === task) return;
  envs[sessionId] = task;
  if (!indexing) for (const id of Object.keys(envs)) if (!sessions.has(id)) delete envs[id];
  saveState();
}

export function linkTermToRegistry(pid, session, ppids = null, regPids = new Set()) {
  for (const term of terms.values()) {
    if (term.shell) continue;
    const below = untied(term, regPids) && descends(pid, term.pid, ppids);

    if (below && !term.claudePid) proveMod(term); // a launcher's claude is up, whatever it waited for before

    if (below && term.sessionId === session.id) {
      term.claudePid = pid;
      holderSend(term, { t: 'meta', sessionId: session.id, claudePid: pid });
    } // a resume's, on the chat it was started for: known now, for its /clear

    // a branch's drawer is not the chat it copied while it starts (2026-10-31); once on its own id, a /resume of that chat
    // is a move as any other (2026-11-04: the drawer stayed on the branch and its claude showed on the chat, with no way to it)
    if (term.fork && term.sessionId === session.id && (term.pid === pid || term.claudePid === pid)) {
      term.fork = null;
      holderSend(term, { t: 'meta', sessionId: session.id, fork: null });
    }

    if (term.sessionId === session.id || term.fork === session.id) continue;
    // the PTY's own process; the claude it was tied to (behind a launcher that is not the PTY's — /clear there gives
    // that claude a new id, and the drawer has to follow it as it does any other, 2026-10-03); or, not yet tied, a
    // claude below it
    if (term.pid !== pid && !(term.exited === null && term.claudePid === pid) && !below) continue;
    const was = sessions.get(term.sessionId); // the chat it is leaving — /clear gave this pid a new id

    term.sessionId = session.id;
    term.claudePid = pid;
    holderSend(term, { t: 'meta', sessionId: session.id, claudePid: pid });
    noteEnv(session.id, term.task);
    broadcast('terminal', termSummary(term));
    schedulePush(session);
    // The chat it left has to be told too, or its card keeps a drawer that is somewhere else now and only
    // something unrelated happening to it ever clears that (2026-09-22, found through drawer-clear's flake).
    if (!was || was === session) continue;

    // Its zsh tabs go with the drawer (2026-10-14): left on a chat /clear ticks done, they were out of reach of the
    // chat the drawer runs, and nothing ends a zsh — each ⌥⌘T after a /clear made another. Not while the chat left
    // still has a claude drawer of its own.
    if (![...terms.values()].some(other => other.sessionId === was.id && !other.shell && other.exited === null)) {
      for (const zsh of terms.values()) {
        if (zsh.shell && zsh.sessionId === was.id && zsh.exited === null) {
          zsh.sessionId = session.id;
          holderSend(zsh, { t: 'meta', sessionId: session.id });
          broadcast('terminal', termSummary(zsh));
        }
      }
    }

    schedulePush(was);
  }
}

/** One spawn per chat and kind at a time: a drawer is in `terms` only once its holder has answered, a few hundred ms
 *  in, and a second ⌥⌘C meanwhile started a second `claude --resume` on the same transcript (2026-10-03). The second
 *  ask gets the first one's answer. */
const spawning = new Map(); // `<chat>:claude` | `<chat>:shell` -> the spawn under way

export const spawnOnce = (key, run) => {
  let pending = spawning.get(key);

  if (!pending) spawning.set(key, (pending = run().finally(() => spawning.delete(key))));
  return pending;
};

/** End the process in a drawer; an exited one is let go at once instead of lingering. Vim is asked to quit, as you would
 *  (2026-10-21): with nothing unsaved it does, and its tab goes; with something, it stays and says so — never killed
 *  over your edits. */
export function killTerm(term) {
  if (term.exited === null && term.editor === 'vim') holderSend(term, { t: 'in', d: '\x1b\x1b:qa\r' });
  else if (term.exited === null) {
    term.ending = true; // told to: what is said to its chat meanwhile waits, and resumes it (say.mjs)
    holderSend(term, { t: 'kill' });
  } else {
    holderSend(term, { t: 'quit' });
    terms.delete(term.id);
  }
}
