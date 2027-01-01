// A goal loop's round (2026-12-14): one headless claude on one kept chat — begun under an id the board picks, resumed
// for every round after —, with your own settings, skills and connectors, and limits of the round's own that no setting
// of yours lifts (lib/loopgate/rules.mjs). It is asked nothing in the middle: what it would ask is in its answer.
//
// The claude outlives the server. It is a process of its own that writes to a file, so a restart in the middle of an
// hour's review loses nothing: the next server finds it by its pid (adoptRound), and reads the answer when it ends.
import { spawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { IS_LINUX, procStarts } from '../../../lib/platform.mjs';
import { claudeBin, realBin } from '../../bins.mjs';
import { ghToken } from '../../chat.mjs';
import { endBox } from '../../linux/box.mjs';
import { PORT, ROOT } from '../../env.mjs';
import { KEY_FILE, privateDir } from '../../key.mjs';
import { pidAlive } from '../../registry.mjs';
import { drawerEnv } from '../../terminals/terms.mjs';
import { callsIn } from '../../transcript/stream.mjs';
import { LOOPS_DIR, runPids } from '../store.mjs';
import { boxed, noBox } from './box.mjs';

const ROUND_MAX_MS = Number(process.env.LOOP_ROUND_MS || 2 * 3600_000); // the longest first review of a month took an hour
const LOOK_MAX_MS = 5 * 60_000;
const ADOPT_LOOK_MS = 2000;
const TAIL = 4e6; // the end of its output: the answer is its last line
const GATE = join(ROOT, 'lib', 'loopgate');
const GATED = /not this round's|never a second time/; // the gate's own words for a call it refused (rules.mjs, gate.mjs)

/** @typedef {import('../../../lib/loopgate/rules.mjs').May} May */
/** @typedef {{ session: string, resume: boolean, cwd: string, tell: string, note: string, may: May, schema: object,
 *    model?: string, effort?: string, look?: boolean }} Round */
/** @typedef {{ answer: Record<string, any> | null, error?: string, called?: Called }} Ended */
/** @typedef {{ made: boolean, text: string | null, failed: boolean }} Called what became of the one call a round could
 *    make: whether it was made, and the tool's own answer, null when none came */

const quoted = text => `'${text.replaceAll("'", `'\\''`)}'`;
const base64 = value => Buffer.from(JSON.stringify(value)).toString('base64');

/** The round's own settings, over yours: the gate before every tool — one that cannot answer refuses, and so does one
 *  that hangs past its time (`onFailure`: without it Claude Code lets the call on) —, its own gh and git first on the
 *  PATH of its shell. */
const roundSettings = may => ({
  hooks: {
    PreToolUse: [
      {
        matcher: '*',
        hooks: [
          {
            type: 'command',
            command: `${quoted(process.execPath)} ${quoted(join(GATE, 'gate.mjs'))} ${base64({ ...may, board: { key: KEY_FILE, port: PORT, home: homedir() } })} || exit 2`,
            timeout: 600,
            onFailure: 'block',
          },
        ],
      },
    ],
    ...(may.code && {
      SessionStart: [
        {
          hooks: [{ type: 'command', command: `${quoted(process.execPath)} ${quoted(join(GATE, 'start.mjs'))}` }],
        },
      ],
    }),
  },
});

/** A round's argv. Claude Code's auto mode judges what the gate lets on: headless, what it would ask about is refused. */
export function roundArgs(round) {
  return [
    '-p',
    ...(round.look ? ['--no-session-persistence'] : [round.resume ? '--resume' : '--session-id', round.session]), // a look leaves no chat
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--json-schema',
    JSON.stringify(round.schema),
    '--append-system-prompt',
    round.note,
    '--permission-mode',
    'auto',
    '--settings',
    JSON.stringify(roundSettings(round.may)),
    ...(round.model ? ['--model', round.model] : []),
    ...(round.effort ? ['--effort', round.effort] : []),
  ];
}

/** A round's environment: a drawer's, less every sign-in gh or git could post with — the round's own gh and git are
 *  told where those are, and use them for what they let through. */
export function roundEnv(may, runId, token = '') {
  const env = { ...drawerEnv() };
  const none = join(LOOPS_DIR, 'signed-out');

  mkdirSync(none, { recursive: true });

  Object.assign(env, {
    PEIX_NODE: process.execPath,
    PEIX_GH: realBin('gh') || '', // none, and the round's gh says gh is not installed
    PEIX_GIT: realBin('git') || '/usr/bin/git',
    PEIX_GH_DIR: env.GH_CONFIG_DIR || '',
    PEIX_GH_TOKEN: env.GH_TOKEN || env.GITHUB_TOKEN || token,
    PEIX_MAY: base64(may),
    PEIX_CONFLICTS: join(LOOPS_DIR, `${runId}.conflicts`),
    GH_CONFIG_DIR: none,
  });

  for (const name of ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN']) delete env[name];

  // every address a push could take, to one that is none: git's own setting, so a script's push is stopped too
  const addresses = ['https://', 'http://', 'ssh://', 'git://', 'git@', 'file://', '/'];

  env.GIT_CONFIG_COUNT = String(addresses.length);

  addresses.forEach((address, index) => {
    env[`GIT_CONFIG_KEY_${index}`] = 'url.no-push://.pushInsteadOf';
    env[`GIT_CONFIG_VALUE_${index}`] = address;
  });

  return env;
}

const fileOf = (runId, ext) => join(LOOPS_DIR, `${runId}.${ext}`);

const tailOf = (file, max) => {
  try {
    const { size } = statSync(file);
    const length = Math.min(size, max);
    const buffer = Buffer.alloc(length);
    const fd = openSync(file, 'r');

    readSync(fd, buffer, 0, length, size - length);
    closeSync(fd);
    return buffer.toString('utf8');
  } catch {
    return ''; // it wrote nothing, or was let go
  }
};

/** What a round that ended answered, read off its output. */
export function roundAnswer(runId, code = null) {
  const lines = tailOf(fileOf(runId, 'jsonl'), TAIL).split('\n').reverse();
  let result = null;

  for (const line of lines) {
    if (!line.includes('"type":"result"')) continue;

    try {
      result = JSON.parse(line);
      break;
    } catch {
      // a line cut by the tail, or one that only quotes a result
    }
  }

  if (result && !result.is_error && result.structured_output) return { answer: result.structured_output };
  const said = tailOf(fileOf(runId, 'err'), 2000).trim().split('\n').pop().slice(0, 200);

  return {
    answer: null,
    error: result?.result
      ? `claude: ${String(result.result).slice(0, 200)}`
      : `claude ended${code == null ? '' : ` (${code})`} without an answer${said ? ` — ${said}` : ''}`,
  };
}

/** What became of the one call a round was for: its tool's own answer, not what its claude says of it.
 *  @returns {Called} */
const calledOf = (runId, tool) => {
  const said = callsIn(tailOf(fileOf(runId, 'jsonl'), TAIL)).findLast(
    call => call.name.split('__').at(-1) === tool && call.text != null && !GATED.test(call.text),
  );

  return { made: existsSync(fileOf(runId, 'called')), text: said?.text ?? null, failed: !!said?.failed };
};

/** The branches a round's rebase stopped on, by their names. */
export const conflictsOf = runId => [...new Set(tailOf(fileOf(runId, 'conflicts'), 1e5).split('\n'))].filter(Boolean);

const tidy = runId => {
  for (const ext of ['in', 'jsonl', 'err', 'conflicts', 'called']) rmSync(fileOf(runId, ext), { force: true });
};

const children = new Map(); // run id → the claude this server started

/**
 * A round begun: `{ pid, ended }`, its answer once it ends. `onPid` is told its pid before anything else happens, so
 * the board knows the process for a round's own from the start.
 * @param {string} runId @param {Round} asked
 * @returns {Promise<Ended>}
 */
export async function runRound(runId, asked, /** @type {(pid: number, procStart: string) => void} */ onPid = () => {}) {
  const round = asked.may.call ? { ...asked, may: { ...asked.may, once: fileOf(runId, 'called') } } : asked;
  const why = noBox(); // whoever asks for it: a goal, a look, a word sent on Slack

  if (why) return { answer: null, error: why };
  const bin = process.env.LOOP_BIN || claudeBin();

  if (!bin) return { answer: null, error: 'claude is not installed here' };
  mkdirSync(LOOPS_DIR, { recursive: true });
  privateDir(LOOPS_DIR);

  // a Linux's gh may keep its sign-in in the keyring, which is asked over the bus the box shuts
  const token = IS_LINUX && round.may.code ? await ghToken() : '';

  return new Promise(resolve => {
    const message = { type: 'user', message: { role: 'user', content: [{ type: 'text', text: round.tell }] } };
    const files = { in: fileOf(runId, 'in'), out: fileOf(runId, 'jsonl'), err: fileOf(runId, 'err') };

    writeFileSync(files.in, `${JSON.stringify(message)}\n`, { mode: 0o600 });
    const into = openSync(files.in, 'r');
    const out = openSync(files.out, 'w', 0o600);
    const err = openSync(files.err, 'w', 0o600);
    let child;

    try {
      child = spawn(...boxed(bin, roundArgs(round), round.cwd, files), {
        cwd: round.cwd,
        env: roundEnv(round.may, runId, token || ''),
        stdio: [into, out, err],
        detached: true, // of no group of the server's: a restart ends the server alone
      });
    } catch (error) {
      tidy(runId);
      return resolve({ answer: null, error: error.message });
    } finally {
      closeSync(into);
      closeSync(out);
      closeSync(err);
    }

    let done = false;
    let stopped = '';

    const end = code => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      runPids.delete(child.pid);
      children.delete(runId);
      if (IS_LINUX && child.pid) endBox(child.pid); // what is left of a box whose network went first
      const ended = roundAnswer(runId, code);

      if (!ended.answer && stopped) ended.error = stopped;

      resolve({
        ...ended,
        ...(round.may.push && { conflicts: conflictsOf(runId) }),
        ...(round.may.call && { called: calledOf(runId, round.may.call.tool) }),
      });

      tidy(runId);
    };

    const stop = why => {
      stopped = why;
      if (IS_LINUX) endBox(child.pid);
      else child.kill();
    };

    const max = round.look ? LOOK_MAX_MS : ROUND_MAX_MS;
    const timer = setTimeout(() => stop(`no end in ${Math.round(max / 60_000)} min — stopped`), max);

    child.on('error', error => {
      stopped = error.message;
      end(null);
    });

    child.on('close', code => end(code));

    if (child.pid) {
      runPids.add(child.pid);
      children.set(runId, stop);
      onPid(child.pid, procStarts([child.pid]).get(child.pid) || '');
    }
  });
}

/** A round stopped by your hand: only one this server started. */
export function stopRound(runId) {
  const stop = children.get(runId);

  stop?.('stopped by you');
  return !!stop;
}

/** A round the server before this one started: its answer once its claude ends — at once when it has. */
export function adoptRound(run) {
  const same = () => pidAlive(run.pid) && (!run.procStart || procStarts([run.pid]).get(run.pid) === run.procStart);

  return new Promise(resolve => {
    const look = () => {
      if (run.pid && same()) {
        runPids.add(run.pid);
        return void setTimeout(look, ADOPT_LOOK_MS);
      }

      runPids.delete(run.pid);
      const ended = roundAnswer(run.id);

      resolve({ ...ended, conflicts: conflictsOf(run.id), ...(!ended.answer && { cut: true }) });
      tidy(run.id);
    };

    look();
  });
}

/** A file a round wrote, or null. */
export const readIf = file => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

/** A file of the board's own for a round, or for what you approved: its folder made. */
export function writeFor(file, text) {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, text, { mode: 0o600 });
}
