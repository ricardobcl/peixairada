// Keeping a Linux machine awake: what server/awake.mjs runs where a Mac has caffeinate and pmset. Both switches are
// systemd inhibitors, held by a child for as long as it runs — nothing of the system's is changed, no root is asked for,
// and what is held goes with the board.
//   awake  `idle`, logind's; and under GNOME, whose own settings daemon suspends an idle session and asks its session
//          manager alone, GNOME's `suspend` inhibitor too. The screen still blanks, and Suspend in the menu still does.
//   lid    `handle-lid-switch`: logind leaves the lid alone. Unlike a Mac's setting it is the board's own, so it is kept
//          in the state file and held again after a restart.
// The child of the inhibitors is a shell that says `held` — it runs only once both are — and becomes `tail --pid`, which
// ends when the server does, killed outright or not.
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileP } from '../env.mjs';
import { findBin } from '../bins.mjs';

const WAIT = 'echo held; exec tail --pid="$1" -f /dev/null';
const WHY = { awake: 'Awake while the board runs', lid: 'Awake with the lid closed' };
const HELD_MS = 10_000;

/** The arguments of systemd-inhibit for `kind`, ending with this process. `gnome`: gnome-session-inhibit, or null. Pure. */
export function inhibitArgs(kind, pid, gnome = null) {
  const wait = ['/bin/sh', '-c', WAIT, 'sh', String(pid)];

  return [
    `--what=${kind === 'lid' ? 'handle-lid-switch' : 'idle'}`,
    '--mode=block',
    '--who=peixAIrada',
    `--why=${WHY[kind]}`,
    ...(gnome && kind === 'awake'
      ? [gnome, '--app-id', 'peixairada', '--reason', WHY[kind], '--inhibit', 'suspend', ...wait]
      : wait),
  ];
}

const onGnome = () => /(^|:)GNOME(:|$)/.test(process.env.XDG_CURRENT_DESKTOP || '');

/** Take an inhibitor: `{ held, end, gone }` — `held` settles once it is, or says why it is not; `gone` is called if it
 *  ends without being asked to. A throw when there is no systemd-inhibit. */
export function inhibit(kind, gone) {
  const bin = findBin('systemd-inhibit', 'this computer cannot be kept awake');

  if (!bin) throw new Error('systemd-inhibit not found');
  const gnome = kind === 'awake' && onGnome() ? findBin('gnome-session-inhibit', 'GNOME may still suspend') : null;

  // a group of its own, ended whole: an inhibitor's child may outlive it
  const child = spawn(bin, inhibitArgs(kind, process.pid, gnome), {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let ended = false;
  let taken = false;
  let said = '';

  const end = () => {
    if (ended) return;
    ended = true;
    process.off('exit', end);

    try {
      if (child.pid) process.kill(-child.pid, 'SIGTERM');
    } catch {
      // it ended already
    }
  };

  process.on('exit', end);

  const held = new Promise((done, fail) => {
    const late = setTimeout(() => {
      fail(new Error('systemd-inhibit did not answer'));
      end();
    }, HELD_MS);

    const over = why => {
      clearTimeout(late);
      process.off('exit', end);
      fail(new Error(why)); // nothing, once it was held
      const lost = taken && !ended;

      ended = true;
      if (lost) gone();
    };

    child.stdout.setEncoding('utf8').on('data', chunk => {
      if (!String(chunk).includes('held')) return;
      clearTimeout(late);
      taken = true;
      done(null);
    });

    child.stderr.setEncoding('utf8').on('data', chunk => (said = (said + chunk).slice(-500)));
    child.once('error', error => over(error.message));
    child.once('close', code => over(said.trim().split('\n').pop() || `systemd-inhibit exited ${code}`));
  });

  held.catch(() => {}); // whoever waits for it hears; nobody waiting is no unhandled rejection

  return { held, end };
}

// ---- what the machine is set to ----------------------------------------------------------------------------------------
const SUPPLIES = process.env.POWER_SUPPLY_DIR || '/sys/class/power_supply';

/** The power it draws from: 'ac', 'battery', or null where the kernel does not say. A machine with no battery is on AC;
 *  a mouse's or a phone's battery (scope Device) is not the machine's. */
export function powerNow(dir = SUPPLIES) {
  const word = (name, file) => {
    try {
      return readFileSync(join(dir, name, file), 'utf8').trim();
    } catch {
      return ''; // a supply without that file
    }
  };

  let names;

  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }

  const ours = names.filter(name => word(name, 'scope') !== 'Device');

  if (ours.some(name => word(name, 'type') !== 'Battery' && word(name, 'online') === '1')) return 'ac';
  return ours.some(name => word(name, 'type') === 'Battery') ? 'battery' : 'ac';
}

const POWER_SCHEMA = 'org.gnome.settings-daemon.plugins.power';

/** The minutes idle before GNOME suspends on `power`, 0 for never; null on another desktop, whose setting is not read. */
export async function idleSleepOn(power) {
  const bin = onGnome() && power ? findBin('gsettings', 'when this computer sleeps goes unread') : null;

  if (!bin) return null;

  const get = key =>
    execFileP(bin, ['get', POWER_SCHEMA, `sleep-inactive-${power}-${key}`], { timeout: 5000 }).then(
      result => result.stdout.trim(),
      () => null,
    );

  const [type, timeout] = await Promise.all([get('type'), get('timeout')]);

  if (type === null || timeout === null) return null;
  const seconds = Number(/(\d+)$/.exec(timeout)?.[1]);

  if (type === "'nothing'" || seconds === 0) return 0;
  return Number.isFinite(seconds) ? Math.max(1, Math.round(seconds / 60)) : null;
}
