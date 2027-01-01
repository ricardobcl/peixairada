#!/usr/bin/env node
// Every scenario in scripts/scenarios/, one after another, with a line each and a verdict at the end.
//
//   npm run scenarios                 all of them
//   npm run scenarios -- drawer       only the ones whose name contains "drawer"
//   npm run scenarios -- --no-retry   a failure is a failure, first time
//   npm run scenarios -- --gpu        and the drawer-* ones again on the GPU, as the app draws them (TERM_GPU=1, a
//                                     software one here): without it every scenario runs as text (2026-12-13)
//   npm run scenarios -- --gpu-few    …only the four whose drawer changes its size or its half (GPU_FEW): a push's
//   npm run scenarios -- -real --no-skip   a scenario that could check nothing here has failed: for a run that is there
//                                     to check just those
//   npm run scenarios -- --shard 2/4  every fourth of them in name order, from the second on: one of CI's four runners
//                                     (2026-12-14; round robin, so the drawer-* run, the slowest, is spread out)
//   npm run scenarios -- -j 3         three at a time (2026-12-14), each line said as its scenario ends
//
// One at a time on purpose: each starts its own server and its own Chrome, and a Mac running four of those at
// once is slow enough that a scenario waiting on the machine (lsof over every process, a PTY settling) times out
// on the clock rather than on the board. That is what makes a suite that "sometimes fails", which is worse than
// one that takes four minutes. `-j` is for a quick look at the whole suite on a quiet Mac, never the gate: a
// scenario that fails there is run again alone before anything is believed of it.
//
// A scenario that fails is run **once more**, and if it passes then it is reported FLAKY rather than quietly
// forgiven: the suite still exits 0 — a browser scenario that passes on the second go is usually the machine,
// not the board — but the line stays in the output and in the summary, so a flake that becomes a habit is seen.
// --no-retry is the honest gate for a bisect.
//
// A scenario that checked nothing exits 77, saying why: it needs Chrome's new headless and CHROME is chrome-headless-shell
// (2026-11-23; `meta.newHeadless`), or it returned `{ skipped: '<why>' }` — no Claude Code here, say (2026-12-31: those were
// "ok" before). SKIP, never run again, counted apart: the verdict says which and why.
import { execFileSync, spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = process.env.SCENARIOS_DIR || join(ROOT, 'scripts', 'scenarios'); // its own test's folder
const args = process.argv.slice(2);

/** A flag's value, taken out of the arguments with it (so it is no pattern); null when the flag is not there. */
const take = flag => {
  const at = args.indexOf(flag);

  return at < 0 ? null : (args.splice(at, 2)[1] ?? '');
};

const shardArg = take('--shard');
const jobsArg = take('-j');
const [shard, shards] = shardArg === null ? [1, 1] : (/^(\d+)\/(\d+)$/.exec(shardArg) || []).slice(1).map(Number);
const parallel = jobsArg === null ? 1 : Number(jobsArg);

if (!(shards >= 1 && shard >= 1 && shard <= shards) || !(Number.isInteger(parallel) && parallel >= 1)) {
  console.error('usage: npm run scenarios -- [pattern…] [--no-retry] [--gpu] [--shard i/n] [-j N]');
  process.exit(2);
}

const retry = !args.includes('--no-retry');
// What users have is the GPU's drawing, and all the drawers on it are the night's: these few are where one is drawn wrong
const GPU_FEW = ['drawer-fit', 'drawer-reattach', 'drawer-repaint', 'drawer-switch'].map(name => `${name}.mjs`);

const onTheGpu = args.includes('--gpu')
  ? file => file.startsWith('drawer-')
  : file => args.includes('--gpu-few') && GPU_FEW.includes(file);

const noSkip = args.includes('--no-skip');
const pats = args.filter(argument => !argument.startsWith('--'));

const all = readdirSync(DIR)
  .filter(file => file.endsWith('.mjs'))
  .sort();

const matching = all.filter(file => !pats.length || pats.some(pattern => file.includes(pattern)));

if (!matching.length) {
  console.error(
    `no scenario matches ${pats.join(' ')} — have: ${all.map(file => file.replace('.mjs', '')).join(', ')}`,
  );

  process.exit(2);
}

const names = matching.filter((_, index) => index % shards === shard - 1);

if (!names.length) {
  console.log(`shard ${shard}/${shards} has none of the ${matching.length} scenarios`);
  process.exit(0);
}

// Each scenario as text, then the drawers' asked for on the GPU
const jobs = [
  ...names.map(file => ({ file, onGpu: false })),
  ...names.filter(onTheGpu).map(file => ({ file, onGpu: true })),
];

const run = ({ file, onGpu }) =>
  new Promise(resolve => {
    const t0 = Date.now();

    // past its own bail and cleanup, a scenario is ended (SIGTERM, which it cleans up on) rather than hang the suite
    const child = spawn(process.execPath, [join(ROOT, 'scripts', 'scenario.mjs'), join(DIR, file)], {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 180_000,
      env: onGpu ? { ...process.env, TERM_GPU: '1' } : process.env,
    });

    let out = '';

    child.stdout.on('data', chunk => {
      out += chunk;
    });

    child.stderr.on('data', chunk => {
      out += chunk;
    });

    child.on('close', code => resolve({ code, out, ms: Date.now() - t0 }));
  });

/** The one line worth showing from a failed run — the assertion or the wait that gave up. */
const why = out =>
  (out.split('\n').find(line => /FAILED:|setup failed:/.test(line)) || out.split('\n').filter(Boolean).pop() || '')
    .replace(/^\[[^\]]+\]\s*/, '')
    .replace(/^(Error|AssertionError)[^:]*:\s*/, '')
    .slice(0, 120);

/** The end of a failed run's output: the assertion with its details, the stack, the server's last lines. */
const tail = out =>
  out
    .split('\n')
    .filter(line => !/^\[peixairada\]/.test(line))
    .join('\n')
    .trimEnd()
    .split('\n')
    .slice(-25)
    .join('\n');

/** What a run left running (2026-10-14): a process whose command line names its server's state dir (the server, its
 *  holders) or its Chrome's profile — read off the run's own log, looked for once the run has exited. A scenario's
 *  cleanup ends them all; one still there is the harness leaking, as three servers did from 2026-10-03 on. */
const leftovers = out => {
  const marks = [...out.matchAll(/\(state (\/[^\s,)]+)|(?:chrome|firefox) profile (\/\S+)/g)].map(
    match => match[1] || match[2],
  );

  if (!marks.length) return [];
  let ps;

  try {
    ps = execFileSync('/bin/ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf8', maxBuffer: 64 << 20 });
  } catch {
    return [];
  }

  return ps
    .split('\n')
    .filter(line => marks.some(mark => line.includes(mark)))
    .map(line => line.trim().slice(0, 160));
};

const secs = ms => `${(ms / 1000).toFixed(1)}s`;
const SKIP = 77; // scenario.mjs's exit for a scenario that checked nothing

/** Why a scenario checked nothing, in its own words. */
const skippedFor = out => /SKIPPED: (.*)/.exec(out)?.[1] || 'no reason given';

const t0 = Date.now();

/** One scenario, again once if it failed: its line said as it goes when one runs at a time, at its end when several do
 *  (whole, so two scenarios' lines never interleave). */
async function runOne(job) {
  const name = `${job.file.replace('.mjs', '')}${job.onGpu ? ' on the GPU' : ''}`;
  let said = '';

  const say = text => {
    if (parallel === 1) process.stdout.write(text);
    else said += text;
  };

  say(`${name.padEnd(22)} … `);
  let result = await run(job);
  let flaky = null;

  if (result.code !== 0 && result.code !== SKIP && retry) {
    say(`failed — again … `);
    const again = await run(job);

    if (again.code === 0) flaky = why(result.out); // what it failed on the first time: a flake nobody can see is no use
    result = { ...again, first: result.out };
  }

  const skip = result.code === SKIP ? skippedFor(result.out) : null;
  const state = skip ? (noSkip ? 'FAIL' : 'SKIP') : result.code !== 0 ? 'FAIL' : flaky ? 'FLAKY' : 'ok';

  const about = skip
    ? ` — ${noSkip ? 'checked nothing: ' : ''}${skip}`
    : result.code !== 0
      ? ` — ${why(result.out)}`
      : flaky
        ? ` — first run: ${flaky}`
        : '';

  say(`${state} ${secs(result.ms)}${about}\n`);

  if (state === 'FAIL') say(`${tail(result.out)}\n`);

  // the first run's too, folded in CI's log (2026-12-26): its headline alone told no flake from a real defect
  if (state === 'FLAKY') {
    const [open, shut] = process.env.GITHUB_ACTIONS
      ? [`::group::the first run of ${name}\n`, '::endgroup::\n']
      : ['', ''];

    say(`${open}${tail(result.first)}\n${shut}`);
  }

  // a process on its way out is not a leak: looked at again half a second on, only when one is there (a fixed half
  // second after every scenario was a minute and a half of the suite)
  const look = () => [...(result.first ? leftovers(result.first) : []), ...leftovers(result.out)];
  let leaks = look();

  if (leaks.length) {
    await new Promise(res => setTimeout(res, 500));
    leaks = look();
  }

  for (const leak of leaks) say(`  LEAK ${leak}\n`);
  if (said) process.stdout.write(said);
  return { name, state, ms: result.ms, flaky, skip, leaks: leaks.length };
}

// `parallel` runners, each taking the next scenario as it is done with one; the verdict in the scenarios' order
const results = new Array(jobs.length);
let next = 0;

await Promise.all(
  Array.from({ length: Math.min(parallel, jobs.length) }, async () => {
    while (next < jobs.length) {
      const at = next++;

      results[at] = await runOne(jobs[at]);
    }
  }),
);

const bad = results.filter(result => result.state === 'FAIL');
const flaky = results.filter(result => result.state === 'FLAKY');
const leaky = results.filter(result => result.leaks);
const skipped = results.filter(result => result.state === 'SKIP');
const total = results.reduce((sum, result) => sum + result.ms, 0);

console.log(
  `\n${results.length - skipped.length - bad.length}/${results.length - skipped.length} passed in ${secs(total)}${
    parallel > 1 ? ` (${secs(Date.now() - t0)} of wall, ${parallel} at a time)` : ''
  }${
    skipped.length ? ` · skipped: ${skipped.map(result => `${result.name} (${result.skip})`).join(', ')}` : ''
  }${flaky.length ? ` · flaky (passed on the second run): ${flaky.map(result => result.name).join(', ')}` : ''}${
    bad.length ? ` · failed: ${bad.map(result => result.name).join(', ')}` : ''
  }${leaky.length ? ` · left processes running: ${leaky.map(result => result.name).join(', ')}` : ''}`,
);

// On GitHub Actions (2026-12-14): a scenario that passed only on its second run passes the job, so it is said as a
// warning on the run's page, with what the first run failed on
if (process.env.GITHUB_ACTIONS) {
  const escape = text => String(text).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

  for (const result of flaky) {
    console.log(
      `::warning title=Flaky scenario ${result.name}::${escape(`passed on its second run; the first: ${result.flaky}`)}`,
    );
  }
}

process.exit(bad.length ? 1 : 0);
