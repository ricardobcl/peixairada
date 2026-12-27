// A drawer in a systemd scope of its own (2026-12-24). A program started from a service is in the service's group, and a
// group is what memory running out ends: systemd-oomd takes it whole, so one build too many in one drawer would end
// the board and every chat's claude with it; and what a drawer's programs log stood in the board's own journal.
// systemd-run --scope makes the group, moves itself into it and becomes the program: the same pid, folder and environment.
// Only as the service: `npm start` in a terminal is in that terminal's group, as anything run there.
import { execFileP } from '../env.mjs';
import { findBin } from '../bins.mjs';
import { IS_LINUX } from '../../lib/platform.mjs';

const FLAGS = ['--user', '--scope', '--quiet', '--collect'];
const KEPT = '--property=OOMPolicy=continue'; // the kernel's own killer takes the build, not the claude that ran it
let works = null; // asked once: whether this user's systemd makes one as it is asked for (a scope's OOMPolicy is 253's)

const canScope = bin =>
  (works ||= execFileP(bin, [...FLAGS, KEPT, '--', '/bin/true'], { timeout: 5000 }).then(
    () => true,
    error => {
      console.error(
        `[peixairada] drawers share the board's own systemd group: ${String(error.stderr || error.message).split('\n')[0]}`,
      );

      return false;
    },
  ));

/** What a scope for drawer `id` is asked with; `command` after `--`. Pure. */
export const scopeArgs = (id, command) => [
  ...FLAGS,
  `--unit=peixairada-drawer-${id}`,
  `--description=peixAIrada, drawer ${id}`,
  KEPT,
  '--',
  ...command,
];

/** `[program, ...arguments]` as it is to be spawned for drawer `id`: in a scope of its own where there can be one. */
export async function inScope(id, command) {
  if (!IS_LINUX || process.env.PEIXAIRADA_UNIT !== '1') return command;
  const bin = findBin('systemd-run', "drawers share the board's own systemd group");

  return bin && (await canScope(bin)) ? [bin, ...scopeArgs(id, command)] : command;
}
