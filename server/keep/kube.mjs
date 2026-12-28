// The clusters `kubectl` may change without a question (2026-12-28), as plugins say them (`ctx.gate`): in a file beside the
// gate's own, which its hook reads at each kubectl (lib/keepgate/gate.sh). **The board has no list**: with no plugin's there
// is no file, and nothing is asked. A plugin's stays while it is on, whatever becomes of its process: one that crashed
// takes no question away.
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { STATE_FILE } from '../env.mjs';
import { privateDir } from '../key.mjs';

const KUBE_FILE = join(dirname(STATE_FILE), 'kubectl.json');
const CLUSTER = /^(?!\*+$)[\w.:/@*-]{1,200}$/; // `*` for any letters in a name, never for every name
const MOST = 200;

/** @type {Record<string, string[]> | null} a plugin's name → its clusters */
let free = null;

/** The lists as they were left, read once: a plugin still to start has its own till it says another. */
function lists() {
  if (free) return free;

  try {
    free = JSON.parse(readFileSync(KUBE_FILE, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(`[peixairada] the clusters kubectl may change: ${error.message}`);
    free = {};
  }

  return free;
}

function write() {
  if (!Object.keys(free).length) return rmSync(KUBE_FILE, { force: true });
  privateDir(dirname(KUBE_FILE));
  writeFileSync(`${KUBE_FILE}.new`, JSON.stringify(free), { mode: 0o600 });
  renameSync(`${KUBE_FILE}.new`, KUBE_FILE);
}

/** Whether kubectl is asked about at all. */
export const kubeGated = () => Object.keys(lists()).length > 0;

/** A plugin's list, or none of its (null). @param {string} name @param {any} rules `{ kubectl: { free } }` */
export function kubeSays(name, rules) {
  const said = rules?.kubectl?.free;
  const list = Array.isArray(said) ? said.filter(cluster => CLUSTER.test(cluster)).slice(0, MOST) : null;

  if (JSON.stringify(lists()[name] ?? null) === JSON.stringify(list)) return;
  if (list) free[name] = list;
  else delete free[name];
  write();
}

/** Only these plugins are on: the others' lists go. @param {string[]} names */
export function kubeOnly(names) {
  const gone = Object.keys(lists()).filter(name => !names.includes(name));

  for (const name of gone) delete free[name];
  if (gone.length) write();
}
