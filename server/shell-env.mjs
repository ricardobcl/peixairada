// Your login shell's environment, for what the board starts that needs it as a terminal of yours has it: a plugin's
// server part (plugins.mjs). The board runs from launchd with a bare environment, and what the shell setup exports never
// reaches it — NODE_EXTRA_CA_CERTS for a fetch to a host a workplace's own root signs (Node reads it only at a process's
// start, so it has to be in the fork's environment), KUBECONFIG's list for kubectl, the PATH that mise or Homebrew
// builds. A drawer gets a real login shell; a forked process gets this instead: `$SHELL -ilc`, run from the drawers'
// environment, printing a marker of its own and then `env -0` (an rc's own output comes before the marker), within
// PLUGIN_SHELL_MS. What it prints is kept minus every name the board reads (BOARD_ENV), Claude Code's own and the shell's
// bookkeeping, NODE_OPTIONS (SHELL_OWN). Read once, again when asked for afresh (`loginEnv(true)`); a shell that fails, takes too long
// or prints no marker leaves the drawers' environment, said in the log by its reason alone. **Nothing of it is logged
// or sent to a page**: it can hold a token.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { BOARD_ENV, drawerEnv } from './terminals/terms.mjs';
import { LOGIN_SHELL } from './terminals/spawn.mjs';

const SHELL_MS = Number(process.env.PLUGIN_SHELL_MS || 5000); // an rc that loads nvm or a prompt's daemon takes a second or two
const OUT_MAX = 1 << 20;
const AFTER_EXIT_MS = 250; // a daemon the rc started can hold the pipe open after the shell is gone
// NODE_OPTIONS too, as the app drops it for the server it bundles: a `--require` or an inspector of yours in every part
const SHELL_OWN = new Set(['_', 'PWD', 'OLDPWD', 'SHLVL', 'NODE_OPTIONS']);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** @type {Promise<Record<string, string>> | null} */
let reading = null;

/** The environment a process of yours starts with: the login shell's, or the drawers' when it could not be read.
 *  @param {boolean} [afresh] read the shell again, not the copy of its last reading */
export function loginEnv(afresh = false) {
  if (afresh || !reading) reading = readShell().catch(error => fallBack(error.message));
  return reading;
}

/** What `env -0` printed after `marker`, kept by the rules above; null with no marker. */
export function keptEnv(out, marker) {
  const at = out.indexOf(`${marker}\n`);

  if (at < 0) return null;

  /** @type {Record<string, string>} */
  const env = {};

  for (const entry of out.slice(at + marker.length + 1).split('\0')) {
    const eq = entry.indexOf('=');
    const name = entry.slice(0, eq);

    if (eq < 1 || !NAME.test(name)) continue;
    if (BOARD_ENV.has(name) || SHELL_OWN.has(name) || /^CLAUDECODE$|^CLAUDE_CODE_/.test(name)) continue;
    env[name] = entry.slice(eq + 1);
  }

  return env;
}

function fallBack(why) {
  console.error(`[peixairada] your login shell's environment was not read (${why}): plugins start with the board's`);
  return drawerEnv();
}

/** @returns {Promise<Record<string, string>>} */
function readShell() {
  const shell = process.env.PLUGIN_SHELL_BIN || LOGIN_SHELL;
  const marker = `peix-env-${randomBytes(8).toString('hex')}`;

  return new Promise((up, down) => {
    const child = spawn(shell, ['-ilc', `echo ${marker}; exec /usr/bin/env -0`], {
      env: drawerEnv(),
      stdio: ['ignore', 'pipe', 'ignore'], // an rc's complaints are its own, and may name what it read
      detached: true, // a session of its own: no terminal's foreground under `npm start`, and a group to end (endShell)
    });

    // The shell and whatever its rc started, hung with it: the group, while the shell is not yet reaped and its pid,
    // the group's id, still its own.
    const endShell = () => {
      if (child.exitCode !== null || child.signalCode !== null) return;

      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
        child.kill('SIGKILL'); // no group of its: it never got as far as its own
      }
    };

    const chunks = [];
    let size = 0;
    let done = false;
    let lingering = null;

    const finish = (/** @type {string | null} */ why) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(lingering);
      child.stdout.destroy();
      if (why) return down(new Error(why));
      const env = keptEnv(Buffer.concat(chunks).toString('utf8'), marker);

      return env ? up(env) : down(new Error('it printed no environment'));
    };

    const timer = setTimeout(() => {
      endShell();
      finish(`it took over ${SHELL_MS} ms`);
    }, SHELL_MS);

    child.stdout.on('data', chunk => {
      size += chunk.length;

      if (size > OUT_MAX) {
        endShell();
        return finish(`it printed over ${OUT_MAX} bytes`);
      }

      chunks.push(chunk);
    });

    child.stdout.on('error', error => finish(error.message));
    child.on('error', error => finish(`${shell}: ${error.message}`));

    child.on('exit', (code, signal) => {
      if (code !== 0) return finish(`it ended with ${signal || `code ${code}`}`);
      lingering = setTimeout(() => finish(null), AFTER_EXIT_MS);
    });

    child.on('close', () => finish(null));
  });
}
