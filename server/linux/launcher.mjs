// The board's launcher on a Linux desktop, given the icon the setup picks: scripts/desktop-entry.mjs does it, and leaves
// alone a launcher that is another checkout's, or opens a board on another port.
import { join } from 'node:path';
import { execFileP, PORT, ROOT } from '../env.mjs';

let last = Promise.resolve(); // one at a time: the one picked last is the one worn

export function dressLauncher() {
  last = last
    .then(() =>
      execFileP(process.execPath, [join(ROOT, 'scripts', 'desktop-entry.mjs'), 'icon'], {
        env: { ...process.env, PORT: String(PORT) },
      }),
    )
    .then(() => {})
    .catch(error => console.error(`[peixairada] the launcher keeps its icon: ${error.message}`));
}
