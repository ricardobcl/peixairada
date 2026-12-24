// Keeping the Mac awake (2026-10-08): an idle-sleep assertion (caffeinate), and the lid's own setting (pmset).
import { execFile, spawn } from 'node:child_process';
import { IS_LINUX } from '../lib/platform.mjs';
import { execFileP } from './env.mjs';
import { canRun, findBin } from './bins.mjs';
import { idleSleepOn, inhibit, powerNow } from './linux/awake.mjs';
import { broadcast } from './sse.mjs';
import { awakeOn, lidOn, saveState, setAwakeOn, setLidOn } from './state.mjs';

// ---- keeping the Mac awake: an idle-sleep assertion, and the lid's own setting (2026-10-08) -------------------------
// Two buttons of the status bar (2026-10-09; the chat header's and its menu's when the bar is off). *Awake* is a
// `caffeinate -i -w <this pid>` the server keeps running while the switch is on: idle sleep held off, the display free
// to sleep, and caffeinate gone by itself when the server goes (-w) — the switch is in the state file, so a restart
// starts it again. Closing the lid still sleeps the Mac; *lid closed* is `pmset -a disablesleep 1`, which root alone may
// set: each turn goes through sudo — Touch ID where it takes it — else osascript's administrator dialog (a password).
// The setting is the system's — it outlives the server and a reboot — so it is read back (`pmset -g`: SleepDisabled)
// every minute (POWER_POLL_MS, 2026-10-15; on every registry poll before) rather than remembered, and shown whoever set
// it; the board's own switch and GET /api/awake read it at once. So are the idle sleep the Mac is set to on the power it
// draws from now (`sleep`, in minutes, 0 for never) and that power (`pmset -g ps`) (2026-10-09): on a charger set never
// to sleep, the cup has nothing to hold off, and the page says so. Tests: CAFFEINATE_BIN and PMSET_BIN are the fakes,
// and AWAKE_ADMIN=none runs pmset as it is — the only way PMSET_BIN sets anything (lidRuns).
// On Linux both are inhibitors the server holds, and nothing takes a password (server/linux/awake.mjs).
let caffeinate = null; // the child holding the assertion
let lidOff = false; // SleepDisabled, as pmset last said
let idleSleep = null; // the minutes idle before the Mac sleeps on the power it draws from now, 0 never; null unread
let powerSrc = null; // 'ac' · 'battery' · 'ups', as pmset last said; null unread
let lidAsking = null; // Touch ID or a password dialog up: the next turn waits for it
const holds = { awake: null, lid: null }; // Linux's inhibitors, while they are held

export const POWER_POLL_MS = Number(process.env.POWER_POLL_MS || 60_000); // two pmsets a look; a test server's is 1.2 s
export const awakeState = () => ({
  awake: awakeOn && !!(caffeinate || holds.awake),
  lid: IS_LINUX ? !!holds.lid : lidOff,
  idleSleep,
  power: powerSrc,
});
const sayAwake = () => broadcast('awake', awakeState());

/** One of Linux's two switches: its inhibitor taken (once) or let go, and the state file told. Settles once it is held;
 *  one refused, or that ends on its own, leaves the switch off. */
async function holdLinux(kind, on) {
  const setOn = kind === 'lid' ? setLidOn : setAwakeOn;

  const off = () => {
    holds[kind] = null;
    setOn(false);
    saveState();
  };

  if (!on) {
    holds[kind]?.end();
    off();
  } else if (!holds[kind]) {
    let mine = null;

    try {
      mine = inhibit(kind, () => {
        if (holds[kind] !== mine) return; // let go, and perhaps another taken, meanwhile
        off();
        console.error(`[peixairada] the ${kind} inhibitor ended on its own — this computer may sleep again`);
        sayAwake();
      });

      holds[kind] = mine;
      setOn(true);
      saveState();
      await mine.held;
    } catch (error) {
      if (mine && holds[kind] !== mine) return; // switched off while it was asked for: no failure
      off();
      throw error;
    }
  }

  console.log(
    `[peixairada] ${kind === 'lid' ? 'sleep with the lid closed' : 'idle sleep'}: ${on ? 'held off' : 'as usual'}`,
  );
}

/** Linux's lid switch taken again at boot, as the state file has it. */
export function keepLid() {
  if (!IS_LINUX || !lidOn) return;

  holdLinux('lid', true).then(sayAwake, error => {
    console.error(`[peixairada] could not keep it awake with the lid closed: ${error.message}`);
  });
}

/** The switch: on starts caffeinate (once), off ends it. Answers the state, or throws when caffeinate cannot run. */
export function keepAwake(on) {
  if (IS_LINUX) {
    holdLinux('awake', on).then(sayAwake, error => {
      console.error(`[peixairada] could not keep this computer awake: ${error.message}`);
      sayAwake();
    });

    return awakeState();
  }

  setAwakeOn(on);
  saveState();

  if (on && !caffeinate) {
    const bin = findBin('caffeinate', 'the Mac cannot be kept awake');

    if (!bin) {
      setAwakeOn(false);
      saveState();
      throw new Error('caffeinate not found');
    }

    const child = spawn(bin, ['-i', '-w', String(process.pid)], { stdio: 'ignore' });

    caffeinate = child;
    child.once('error', error => console.error('[peixairada] caffeinate:', error.message));

    // ended by someone else, or failed to start: the switch is off — the mark goes rather than claim what is not so
    child.once('exit', () => {
      if (caffeinate !== child) return;
      caffeinate = null;
      setAwakeOn(false);
      saveState();
      console.error('[peixairada] caffeinate ended on its own — the Mac may sleep again');
      sayAwake();
    });

    console.log('[peixairada] keeping the Mac awake (caffeinate -i)');
  } else if (!on && caffeinate) {
    const child = caffeinate;

    caffeinate = null;
    child.kill();
    console.log('[peixairada] the Mac may sleep again');
  }

  sayAwake();
  return awakeState();
}

/** pmset's word on sleep: SleepDisabled 1 is no sleep at all, lid shut or not; `sleep` under *Currently in use* the
 *  idle minutes on the power drawn from now (the setting — the assertions holding it off follow it in brackets); and
 *  `-g ps` that power. A failure to ask leaves each as it was. */
export async function readPower() {
  if (IS_LINUX) {
    const before = JSON.stringify([idleSleep, powerSrc]);

    powerSrc = powerNow();
    idleSleep = await idleSleepOn(powerSrc);
    if (JSON.stringify([idleSleep, powerSrc]) !== before) sayAwake();
    return;
  }

  const bin = findBin('pmset', "the Mac's sleep settings go unread");

  if (!bin) return;

  const ask = args =>
    execFileP(bin, args, { timeout: 5000 }).then(
      result => result.stdout,
      error => {
        console.error(`[peixairada] pmset ${args.join(' ')}:`, String(error.message || error).split('\n')[0]);
        return null;
      },
    );

  const [settings, ps] = await Promise.all([ask(['-g']), ask(['-g', 'ps'])]);
  const was = JSON.stringify([lidOff, idleSleep, powerSrc]);

  if (settings != null) {
    lidOff = /^\s*SleepDisabled\s+1\b/m.test(settings);
    const match = /^\s*sleep\s+(\d+)/m.exec(settings.slice(settings.indexOf('Currently in use')));

    idleSleep = match ? Number(match[1]) : null;
  }

  if (ps != null) {
    powerSrc = { AC: 'ac', Battery: 'battery', UPS: 'ups' }[/Now drawing from '(\w+) Power'/.exec(ps)?.[1]] ?? null;
  }

  if (JSON.stringify([lidOff, idleSleep, powerSrc]) !== was) sayAwake();
}

// As root it is always the system's own pmset (2026-10-14): findBin's — PMSET_BIN, then the PATH, with ~/.local/bin, a
// version manager's shims and Homebrew's on it — is whoever can write there's, and it ran with administrator privileges.
// The one found runs only as it is (AWAKE_ADMIN=none: the tests, PMSET_BIN their fake).
const ROOT_PMSET = '/usr/bin/pmset';

/** The commands that turn the lid's setting, by AWAKE_ADMIN: `plain` the pmset found, run as it is (`none`); else
 *  `sudo` and its fallback `dialog` (osascript's administrator one), both on ROOT_PMSET whatever was found. Pure.
 *  @returns {{ plain?: [string, string[]], sudo?: [string, string[]], dialog?: [string, string[]] }} each a file and its arguments */
export function lidRuns(on, mode, found) {
  const args = ['-a', 'disablesleep', on ? '1' : '0'];

  if (mode === 'none') return { plain: [found, args] };
  const quote = text => `"${text.replace(/[\\"]/g, '\\$&')}"`;

  return {
    sudo: ['/usr/bin/sudo', [ROOT_PMSET, ...args]],
    dialog: [
      '/usr/bin/osascript',
      [
        '-e',
        `do shell script quoted form of ${quote(ROOT_PMSET)} & ${quote(` ${args.join(' ')}`)} with prompt ${quote(on ? 'peixAIrada wants to keep this Mac awake with its lid closed.' : 'peixAIrada wants to let this Mac sleep again when its lid closes.')} with administrator privileges`,
      ],
    ],
  };
}

/** Sleep with the lid shut, or not, as root: through `sudo` first — Touch ID where sudo takes it (pam_tid in
 *  /etc/pam.d/sudo_local), or a sudoers rule that asks nothing — and, when sudo cannot do it without a terminal to type a
 *  password in, through osascript's administrator dialog (2026-10-09; the dialog alone the day before). Then pmset read back. */
export async function setLid(on) {
  if (IS_LINUX) {
    await holdLinux('lid', on);
    sayAwake();
    return awakeState();
  }

  if (lidAsking) await lidAsking.catch(() => {});
  const mode = process.env.AWAKE_ADMIN || 'sudo';

  const bin =
    mode === 'none' ? findBin('pmset', "the lid's setting cannot be changed") : canRun(ROOT_PMSET) && ROOT_PMSET;

  if (!bin) throw new Error('pmset not found');
  const run = lidRuns(on, mode, bin);
  const viaDialog = () => execFileP(...run.dialog, { timeout: 5 * 60_000 });

  // no terminal: sudo's stdin is nothing, so a password it cannot get is a quick failure, not a wait
  /** @returns {Promise<void>} */
  const viaSudo = () =>
    new Promise((res, rej) =>
      execFile(...run.sudo, { timeout: 90_000, env: { ...process.env, SUDO_ASKPASS: '' } }, (err, so, se) =>
        err ? rej(Object.assign(err, { stderr: se })) : res(),
      ).stdin?.end(),
    );

  lidAsking =
    mode === 'none'
      ? execFileP(...run.plain, { timeout: 10_000 })
      : mode === 'osascript'
        ? viaDialog()
        : viaSudo().catch(error => {
            console.log(
              `[peixairada] sudo pmset did not go through (${
                String(error.stderr || error.message)
                  .trim()
                  .split('\n')[0]
              }) — asking with the dialog`,
            );

            return viaDialog();
          });

  try {
    await lidAsking;
  } catch (error) {
    throw new Error(
      /-128|cancel/i.test(String(error.stderr || error.message))
        ? 'cancelled'
        : String(error.stderr || error.message)
            .trim()
            .split('\n')[0],
      { cause: error },
    );
  } finally {
    lidAsking = null;
    await readPower();
  }

  console.log(`[peixairada] sleep with the lid closed: ${lidOff ? 'off — the Mac stays awake' : 'on again'}`);
  return awakeState();
}
