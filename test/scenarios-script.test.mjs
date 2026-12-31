// The scenarios' runner (scripts/scenarios.mjs), on a folder of made-up ones: a scenario that checked nothing is said with
// its reason and counted apart, never among the passed, and fails a run asked to have none (--no-skip); which drawers run
// again on the GPU.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHROME } from '../lib/cdp.mjs';
import { tmpDir } from '../lib/testserver.mjs';

const RUNNER = fileURLToPath(new URL('../scripts/scenarios.mjs', import.meta.url));

/** The runner over `files`, a scenario's source by its name: its exit code and what it said. */
function scenarios(files, args = [], env = {}) {
  const dir = tmpDir('peix-scenarios-');

  for (const [name, source] of Object.entries(files)) writeFileSync(join(dir, `${name}.mjs`), source);

  const { status, stdout, stderr } = spawnSync(process.execPath, [RUNNER, ...args], {
    env: { ...process.env, SCENARIOS_DIR: dir, GITHUB_ACTIONS: '', ...env },
    encoding: 'utf8',
  });

  return { status, out: stdout + stderr };
}

test(
  'a scenario that checked nothing is no pass',
  { timeout: 90_000, skip: !existsSync(CHROME) && `no Chrome at ${CHROME}` },
  () => {
    const files = {
      real: `export default async () => ({ skipped: 'no acme here' });`,
      plain: `export default async () => ({ skipped: { a: 'word of its own' } });`,
    };

    const { status, out } = scenarios(files);

    assert.match(out, /^real +… SKIP .* — no acme here$/m, out);
    assert.match(out, /^plain +… ok /m, 'a result that happens to have the word');
    assert.match(out, /^1\/1 passed .* · skipped: real \(no acme here\)$/m, out);
    assert.equal(status, 0);
    const none = scenarios({ real: files.real }, ['--no-skip']);

    assert.match(none.out, /^0\/1 passed .* · failed: real$/m, none.out);
    assert.equal(none.status, 1);
  },
);

test('the drawers run again on the GPU: all of them, or the few a push has', () => {
  // under chrome-headless-shell such a scenario ends before any browser starts
  const source = `export const meta = { newHeadless: true };`;
  const files = { 'drawer-colours': source, 'drawer-fit': source, 'list-order': source };

  const again = (...args) =>
    [...scenarios(files, args, { CHROME: '/nowhere/chrome-headless-shell' }).out.matchAll(/^(\S+) on the GPU/gm)].map(
      match => match[1],
    );

  assert.deepEqual(again(), []);
  assert.deepEqual(again('--gpu'), ['drawer-colours', 'drawer-fit']);
  assert.deepEqual(again('--gpu-few'), ['drawer-fit']);
});
