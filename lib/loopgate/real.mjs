// The environment a round's gh and git hand the real ones (2026-12-14): gh's sign-in where it was before the round's was
// set to an empty folder; `push` lifts the rewrite that sends every push nowhere, for one that was checked.
//
// The round's own gh and git are not on its PATH any more (2026-12-15), and INSIDE says the real one runs: a shim that
// runs the next gh on the PATH (mise's, for a gh it has but does not use here) ran the round's gh again, which ran the
// shim again — thousands of processes, till the Mac could start none.
import { realpathSync } from 'node:fs';
import { join } from 'node:path';

export const INSIDE = 'PEIX_GATE_INSIDE';

const realOf = dir => {
  try {
    return realpathSync(dir);
  } catch {
    return dir; // a folder that is not there holds nothing of ours
  }
};

const OWN = realOf(join(import.meta.dirname, 'bin'));

/** Under the real gh or git, the round's own is never run again: it refuses. */
export function refuseInside(name) {
  if (!process.env[INSIDE]) return;

  process.stderr.write(
    `${name}: the round’s ${name} was run again from under the real one (a shim that looks ${name} up on the PATH?): refused\n`,
  );

  process.exit(1);
}

export function realEnv(push = false) {
  const env = { ...process.env };

  env.PATH = (env.PATH || '')
    .split(':')
    .filter(dir => dir && realOf(dir) !== OWN)
    .join(':');

  env[INSIDE] = '1';

  if (env.PEIX_GH_DIR) env.GH_CONFIG_DIR = env.PEIX_GH_DIR;
  else delete env.GH_CONFIG_DIR;
  if (env.PEIX_GH_TOKEN) env.GH_TOKEN = env.PEIX_GH_TOKEN;

  if (push) {
    for (const name of Object.keys(env)) if (/^GIT_CONFIG_(?:COUNT|KEY_\d+|VALUE_\d+)$/.test(name)) delete env[name];
  }

  return env;
}
