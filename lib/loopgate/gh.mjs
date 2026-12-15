// The gh a goal loop's round finds (2026-12-14, bin/gh): what reads goes to the real one, signed in as you; anything
// that posts, merges or changes something is refused with the reason (rules.mjs, ghWhy).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { ghWhy } from './rules.mjs';
import { realEnv, refuseInside } from './real.mjs';

refuseInside('gh');

const args = process.argv.slice(2);
let input = null;

const read = name => {
  try {
    if (name !== '-') return readFileSync(name, 'utf8');
    input = readFileSync(0, 'utf8');
    return input;
  } catch {
    return null;
  }
};

const why = ghWhy(args, read);

if (why || !process.env.PEIX_GH) {
  process.stderr.write(`${why || 'gh is not installed here'}\n`);
  process.exit(1);
}

const res = spawnSync(process.env.PEIX_GH, args, {
  env: realEnv(),
  stdio: [input == null ? 'inherit' : 'pipe', 'inherit', 'inherit'],
  ...(input != null && { input }),
});

if (res.error) process.stderr.write(`gh: ${res.error.message}\n`);
process.exit(res.status ?? 1);
