// The children that end as the server does (2026-12-27): a loop's claude or command. On a Mac launchd ends the agent's
// whole process group; systemd is told to end the server alone (KillMode=process, scripts/systemd.sh), for the drawers'
// sake, and a claude goes on spending when nobody reads it any more. So on Linux each is a group of its own, ended whole
// on the way out. A goal's round is none of them: it outlives the server and is adopted (goals/round.mjs).
import { IS_LINUX } from '../lib/platform.mjs';

const ours = new Set(); // the children that run now

function endAll() {
  for (const child of ours) {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      // it ended already
    }
  }
}

/** What such a child is spawned with. */
export const WITH_US = { detached: IS_LINUX };

/** `child`, spawned with WITH_US, ended with the server from here on. */
export function endsWithUs(child) {
  if (!IS_LINUX || !child.pid) return child;
  if (!ours.size) process.once('exit', endAll);
  ours.add(child);

  child.once('exit', () => {
    ours.delete(child);
    if (!ours.size) process.off('exit', endAll);
  });

  return child;
}
