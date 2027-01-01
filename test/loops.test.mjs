// Loops (2026-12-14): a loop as the setup keeps it (cleanLoop, cleanRules), said in words (cronWords), the quiet hours,
// a claude run's argv (loopArgs), the clock — a run due, one the Mac slept through run once and late, the holds and
// two failures in a row — and end to end against the fakes: the recipes a setup never naming any has, a command, a
// claude that reads (its chat off the list till it lands as one), one that edits in a worktree of its own (the diff
// kept, an empty tree let go), the composer's Run it once, a loop turned off, changed and deleted, and the limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IS_LINUX } from '../lib/platform.mjs';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const tmp = tmpDir('peix-loops-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';
process.env.LSOF_BIN = join(tmp, 'lsof'); // the Mac's takes a second or more: this one names nobody
writeFileSync(process.env.LSOF_BIN, "#!/bin/sh\nprintf 'p1\\nclaunchd\\nfcwd\\nn/\\n'\n", { mode: 0o755 });

const {
  away,
  cleanLoop,
  cleanLoops,
  cleanRules,
  cronWords,
  holdOf,
  idleMs,
  inQuiet,
  keepDraft,
  loadStore,
  loopArgs,
  loopsTick,
  markOf,
  pinned,
  quietEnd,
  runsOf,
  setSetup,
  staleSweep,
  startRun,
  sweepAct,
} = await import('../server.mjs');

const { briefWords } = await import('../server/loops/chat.mjs');
const { KEEPS_ID } = await import('../server/auto.mjs');
const { keeps, setPlanOn } = await import('../server/state.mjs');

const FAKE = join(import.meta.dirname, '..', 'scripts', 'fakes', 'fakeloop.mjs');
const val = (args, flag) => args[args.indexOf(flag) + 1];

test('cleanLoop: a loop as the board runs it, and what is wrong with one said', () => {
  const folder = tmpDir('peix-loop-cwd-');

  mkdirSync(join(tmp, 'claude'), { recursive: true });

  const { loop } = cleanLoop(
    {
      name: ' Fix lint ',
      when: { cron: '0  2 * * *' },
      do: 'edit',
      cwd: folder,
      prompt: 'go',
      land: 'ask',
      allow: ['Bash(npm test:*)', 7],
    },
    true,
  );

  assert.deepEqual(
    loop,
    {
      id: 'fix-lint',
      name: 'Fix lint',
      on: true,
      when: { cron: '0 2 * * *' },
      do: 'edit',
      land: 'ask',
      prompt: 'go',
      allow: ['Bash(npm test:*)'],
      cwd: folder,
      tree: 'fresh',
    },
    'one that edits gets a worktree of its own, always',
  );

  assert.equal(
    cleanLoop({ name: 'Read', when: { cron: '* * * * *' }, do: 'read', cwd: folder, prompt: 'x' }).loop.tree,
    'folder',
  );

  assert.equal(
    cleanLoop({ name: 'Brief', when: { cron: '45 8 * * 1-5' }, do: 'brief', cwd: folder }).loop.cwd,
    undefined,
    'the board alone runs in no folder',
  );

  assert.match(cleanLoop({ name: 'x', when: { cron: 'nope' }, do: 'brief' }, true).error, /not a cron/);

  assert.match(
    cleanLoop({ name: 'x', when: { cron: '* * * * *' }, do: 'shell', cwd: folder }, true).error,
    /a command/,
  );

  assert.match(
    cleanLoop({ name: 'x', when: { cron: '* * * * *' }, do: 'read', cwd: '/nowhere/at/all', prompt: 'x' }, true).error,
    /not a folder here/,
  );

  assert.match(
    cleanLoop({ name: 'x', when: { cron: '* * * * *' }, do: 'read', cwd: join(tmp, 'claude'), prompt: 'x' }, true)
      .error,
    /Claude Code's own/,
  );

  assert.match(cleanLoop({ name: 'x', when: { asking: 2 }, do: 'asker' }, true).error, /5 to 240/);

  assert.equal(
    cleanLoop({ name: 'Rules', when: { cron: '* * * * *' }, do: 'brief' }).loop.id,
    'rules-2',
    'the routes’ own words are no id',
  );

  const { loops } = cleanLoops([
    { name: 'Same', when: { cron: '* * * * *' }, do: 'brief' },
    { name: 'Same', when: { cron: '* * * * *' }, do: 'sweep' },
    { name: 'broken' },
  ]);

  assert.deepEqual(
    loops.map(one => one.id),
    ['same', 'same-2'],
    'one id each; a broken one dropped from the file',
  );

  assert.match(cleanLoops([{ name: 'broken' }], true).error, /do is one of/);
});

test('cleanRules, cronWords and the quiet hours', () => {
  assert.deepEqual(
    cleanRules({ paused: true, usageLine: 90, quiet: { from: '23:00', to: '07:30' }, perDay: 5 }).rules,
    {
      paused: true,
      usageLine: 90,
      quiet: { from: '23:00', to: '07:30' },
      perDay: 5,
    },
  );

  assert.deepEqual(cleanRules({ usageLine: null, quiet: null }).rules, { usageLine: null, quiet: null });
  assert.match(cleanRules({ quiet: { from: '25:00', to: '07:00' } }, true).error, /HH:MM/);
  assert.match(cleanRules({ usageLine: 5 }, true).error, /10 to 100/);

  for (const [cron, words] of [
    ['45 8 * * 1-5', 'weekdays 08:45'],
    ['0 17 * * 5', 'Fridays 17:00'],
    ['30 7 * * *', 'every day 07:30'],
    ['0 9 * * 0,6', 'weekends 09:00'],
    ['0 */2 * * *', 'every 2 h'],
    ['*/20 * * * *', 'every 20 min'],
    ['5 * * * *', 'every hour'],
    ['0 9 1 * *', 'cron 0 9 1 * *'],
  ]) {
    assert.equal(cronWords(cron), words, cron);
  }

  const rules = { quiet: { from: '22:00', to: '08:00' } };
  const at = (hours, minutes = 0) => new Date(2026, 11, 14, hours, minutes).getTime();

  assert.ok(inQuiet(rules, at(23)) && inQuiet(rules, at(3)) && !inQuiet(rules, at(8)) && !inQuiet(rules, at(12)));
  assert.equal(quietEnd(rules, at(23)), new Date(2026, 11, 15, 8, 0).getTime(), 'across midnight');
  assert.equal(quietEnd(rules, at(3)), at(8));
  assert.ok(!inQuiet({ quiet: null }, at(23)));
});

test('loopArgs: a run is asked nothing, reaches no MCP server, reads only the project’s settings, and never pushes', () => {
  const read = loopArgs({ do: 'read', allow: ['Bash(npm test:*)'] }, 'abc');
  const edit = loopArgs({ do: 'edit' }, 'abc');

  for (const args of [read, edit]) {
    assert.equal(val(args, '--permission-mode'), 'dontAsk');
    assert.equal(val(args, '--session-id'), 'abc', 'its chat kept under the id given, for a drawer to resume');
    assert.equal(val(args, '--setting-sources'), 'project');
    assert.ok(args.includes('--strict-mcp-config') && !args.includes('--no-session-persistence'));
    assert.match(val(args, '--disallowedTools'), /Bash\(git push:\*\)/);
    assert.match(val(args, '--disallowedTools'), /WebFetch/);
  }

  assert.match(val(read, '--disallowedTools'), /Edit,Write$/, 'a reading run edits nothing');
  assert.match(val(read, '--allowedTools'), /Bash\(npm test:\*\)/, 'the loop’s own rules');
  assert.ok(!val(read, '--tools').includes('Edit'));
  assert.match(val(edit, '--allowedTools'), /Edit,Write/);
  assert.equal(JSON.parse(val(read, '--json-schema')).required.join(), 'found,summary,report');

  assert.match(
    val(read, '--append-system-prompt'),
    /nobody is there to answer a question/,
    'the prompt alone is the chat’s',
  );
});

test('the clock: a run due runs; one slept through runs once, late; paused owes nothing; the quiet hours hold it; two failures hold the loop', async () => {
  loadStore();
  const folder = tmpDir('peix-loop-clock-');

  const loop = {
    id: 'tick',
    name: 'Tick',
    on: true,
    when: { cron: '* * * * *' },
    do: 'shell',
    cmd: 'echo found it',
    cwd: folder,
    land: 'home',
  };

  const rules = { quiet: null, perDay: null, usageLine: null };

  const ended = count =>
    waitFor(() => runsOf('tick').length === count && runsOf('tick').every(run => run.end), {
      what: `${count} runs ended`,
    });

  setSetup({ loops: [loop], loopRules: rules });
  const now = Date.now();

  loopsTick(now); // new to the board: its clock starts now, nothing owed
  assert.equal(runsOf('tick').length, 0);

  markOf('tick').dueFrom = now - 3 * 3600_000; // the Mac asleep three hours
  loopsTick(now);
  await ended(1);
  loopsTick(now);
  assert.equal(runsOf('tick').length, 1, 'once, not once per minute missed');

  const [late] = runsOf('tick');

  assert.equal(late.why, 'late');
  assert.equal(late.ok, true);
  assert.equal(late.said, 'found it');
  assert.equal(late.landed, 'home');
  assert.equal(late.home, true);

  setSetup({ loops: [loop], loopRules: { ...rules, paused: true } });
  markOf('tick').dueFrom = now - 120_000;
  loopsTick(now);
  setSetup({ loops: [loop], loopRules: rules });
  loopsTick(now);
  assert.equal(runsOf('tick').length, 1, 'paused, nothing owed after');

  const night = new Date(now);

  night.setHours(23, 30, 0, 0);
  setSetup({ loops: [loop], loopRules: { ...rules, quiet: { from: '22:00', to: '08:00' } } });
  markOf('tick').dueFrom = night.getTime() - 120_000;
  loopsTick(night.getTime());
  assert.equal(runsOf('tick').length, 1, 'held by the quiet hours');
  assert.equal(markOf('tick').holding.why, 'quiet');
  loopsTick(night.getTime() + 9 * 3600_000); // 08:30
  await ended(2);
  assert.equal(runsOf('tick')[1].why, 'late', 'owed, and run once they end');

  setSetup({ loops: [{ ...loop, cmd: 'echo broke; exit 3' }], loopRules: rules });
  startRun({ ...loop, cmd: 'echo broke; exit 3' }, 'hand');
  await ended(3);
  assert.equal(runsOf('tick')[2].error, 'exited 3 — broke');
  assert.equal(markOf('tick').held, undefined);
  startRun({ ...loop, cmd: 'exit 3' }, 'hand');
  await ended(4);
  assert.equal(markOf('tick').held, 'failures', 'two in a row');
  markOf('tick').dueFrom = Date.now() - 120_000;
  loopsTick(Date.now());
  assert.equal(runsOf('tick').length, 4, 'held: nothing runs till you resume it');

  // a day's runs are each loop's (2026-12-16): Settings' number, or its own over it; another loop's count for nothing
  markOf('tick').held = undefined;
  const today = Date.now();

  assert.equal(holdOf(loop, today, { perDay: 4 })?.said, '4 runs today, the cap for each loop');
  assert.equal(holdOf(loop, today, { perDay: 5 }), null, 'under the cap');
  assert.equal(holdOf({ ...loop, perDay: 10 }, today, { perDay: 4 }), null, 'its own, over Settings’');
  assert.equal(holdOf({ ...loop, perDay: 2 }, today, { perDay: 50 })?.said, '2 runs today, its own cap');
  assert.equal(holdOf({ ...loop, id: 'tock' }, today, { perDay: 4 }), null, 'another loop’s runs are not its own');
  assert.equal(holdOf(loop, today, { perDay: null }), null, 'no cap');
});

test('the plan’s week holds a chat that keeps going, on a setup that turned nothing on', async () => {
  const { fetch } = globalThis;
  const limits = { id: KEEPS_ID, do: 'goal' };
  const now = Date.now() + 3600_000; // whatever a test before this asked
  let asked = 0;

  mkdirSync(process.env.CLAUDE_DIR, { recursive: true });

  writeFileSync(
    join(process.env.CLAUDE_DIR, '.credentials.json'),
    JSON.stringify({ claudeAiOauth: { accessToken: 'x', expiresAt: Date.now() + 3600_000 } }),
  );

  globalThis.fetch = async () => {
    asked++;
    return Response.json({ seven_day: { utilization: 99, resets_at: new Date(now + 3600_000).toISOString() } });
  };

  process.env.USAGE = 'on';
  setPlanOn(true);
  setSetup({});

  try {
    assert.equal(holdOf(limits, now, { usageLine: 90 }), null);
    await sleep(50);
    assert.equal(asked, 0, 'nothing runs a claude here: the plan is not asked for');

    keeps.k1 = {
      ...{ on: true, at: new Date().toISOString(), by: 'words', repos: [], drafts: false, may: 'ask', over: true },
      ...{ known: {}, rounds: [] },
    };

    await waitFor(() => holdOf(limits, now, { usageLine: 90 }), { what: 'the week’s answer' });
    assert.equal(holdOf(limits, now, { usageLine: 90 }).said, 'the week’s plan at 99%, past the looks’ 95% line');
    assert.equal(asked, 1);
  } finally {
    process.env.USAGE = 'off';
    setPlanOn(false);
    globalThis.fetch = fetch;
    delete keeps.k1;
    rmSync(join(process.env.CLAUDE_DIR, '.credentials.json'));
  }
});

/** A fake ioreg, and a busctl for a Linux's, one for the file: where a tool is, is asked once. */
const ioreg = join(tmp, 'ioreg');

const sayIdle = ms =>
  writeFileSync(`${ioreg}.idle`, IS_LINUX ? `t ${ms}\n` : `  |   "HIDIdleTime" = ${ms * 1_000_000}\n`);

writeFileSync(ioreg, `#!/bin/sh\ncat '${ioreg}.idle'\n`, { mode: 0o755 });
process.env.IOREG_BIN = process.env.BUSCTL_BIN = ioreg;

test('away: the Mac idle ten minutes or more, as IOKit says it through ioreg, or a Linux’s desktop', async () => {
  sayIdle(900_000);
  idleMs(); // asked: the answer comes back on its own
  await waitFor(() => idleMs() === 900_000, { what: 'fifteen minutes idle read' });
  assert.equal(away(), true);
});

test('a Mac that woke by itself: nothing starts till somebody is back, and what was due then runs once, late', async ctx => {
  const folder = tmpDir('peix-loop-lid-');
  const rules = { quiet: null, perDay: null, usageLine: null };

  const loop = {
    id: 'lid',
    name: 'Lid',
    on: true,
    when: { cron: '* * * * *' },
    do: 'shell',
    cwd: folder,
    land: 'quiet',
  };

  sayIdle(3 * 3600_000);
  setSetup({ loops: [{ ...loop, cmd: 'echo ran' }], loopRules: rules });
  ctx.mock.timers.enable({ apis: ['Date'], now: Math.ceil(Date.now() / 60_000) * 60_000 }); // no minute ends as it is read

  /** The clock at `ms` from now, the idle time read again. */
  const after = async ms => {
    ctx.mock.timers.setTime(Date.now() + ms);
    idleMs(Date.now(), 0);
    await new Promise(resolve => setTimeout(resolve, 300));
    ctx.mock.timers.setTime(Date.now() + 1000);
    loopsTick();
  };

  loopsTick();
  await after(3600_000); // an hour asleep, then ten seconds awake
  await after(5000);
  assert.equal(runsOf('lid').length, 0);
  assert.equal(markOf('lid').holding.why, 'asleep');

  assert.equal(
    holdOf({ id: 'looks', do: 'goal' }, Date.now(), rules).why,
    'asleep',
    'a chat that looks again waits too',
  );

  await after(3600_000);
  assert.equal(runsOf('lid').length, 0, 'the next one too');

  sayIdle(0); // somebody is back
  await after(5000);
  await after(5000);
  ctx.mock.timers.reset();
  await waitFor(() => runsOf('lid').length === 1 && runsOf('lid')[0].end, { what: 'its run' });
  assert.equal(runsOf('lid')[0].why, 'late');
  assert.equal(markOf('lid').holding, null);
});

test('keepDraft: a chat’s cron, or its /loop’s pace, with its own words and folder, as a board loop to finish', () => {
  const at = Date.now();

  const cron = {
    wakes: new Map([
      [
        'cron:a',
        { kind: 'cron', recurring: true, cron: '*/20 * * * *', prompt: 'babysit the PR checks', from: at, at },
      ],
    ]),
    cwd: '/w',
  };

  const paced = {
    wakes: new Map([['loop', { kind: 'loop', delay: 7200, prompt: '/loop watch the deploy', from: at, at }]]),
    live: { cwd: '/live' },
    cwd: '/w',
  };

  assert.deepEqual(keepDraft(cron), {
    name: 'babysit the PR checks',
    when: { cron: '*/20 * * * *' },
    do: 'read',
    cwd: '/w',
    land: 'home',
    prompt: 'babysit the PR checks',
    from: undefined,
  });

  assert.equal(keepDraft(paced).when.cron, '0 */2 * * *', 'a two-hour pace');
  assert.equal(keepDraft(paced).name, 'watch the deploy');
  assert.equal(keepDraft(paced).cwd, '/live', 'where its claude runs');
  assert.equal(keepDraft({ wakes: new Map() }), null);
});

test('staleSweep: a worktree whose work landed and a branch merged two weeks back can go, a button each; one not merged is only counted', async () => {
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
    GIT_CONFIG_GLOBAL: '/dev/null',
  };

  const root = realpathSync(tmpDir('peix-sweep-'));
  const origin = join(root, 'origin.git');
  const co = join(root, 'widgets');

  const git = (cwd, ...args) =>
    execFileSync('git', ['-C', cwd, ...args], { stdio: 'pipe', env })
      .toString()
      .trim();

  const old = { ...env, GIT_COMMITTER_DATE: '2026-11-01T10:00:00', GIT_AUTHOR_DATE: '2026-11-01T10:00:00' };

  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin], { env });
  execFileSync('git', ['clone', '-q', origin, co], { env, stdio: 'pipe' });
  writeFileSync(join(co, 'a.js'), 'a\n');
  git(co, 'add', '.');
  git(co, 'commit', '-qm', 'base');
  git(co, 'push', '-q', 'origin', 'main');

  // done: merged into main, a tree out on it, and an old merged branch; not done: an old branch never merged
  git(co, 'branch', 'landed');
  git(co, 'worktree', 'add', '-q', join(co, '.claude', 'worktrees', 'landed'), 'landed');
  execFileSync('git', ['-C', co, 'checkout', '-q', '-b', 'stale'], { env: old });
  writeFileSync(join(co, 'b.js'), 'b\n');
  execFileSync('git', ['-C', co, 'add', '.'], { env: old });
  execFileSync('git', ['-C', co, 'commit', '-qm', 'stale work'], { env: old });
  git(co, 'checkout', '-q', 'main');
  git(co, 'merge', '-q', '--ff-only', 'stale');
  git(co, 'push', '-q', 'origin', 'main');
  execFileSync('git', ['-C', co, 'checkout', '-q', '-b', 'never', 'HEAD~1'], { env: old });
  writeFileSync(join(co, 'c.js'), 'c\n');
  execFileSync('git', ['-C', co, 'add', '.'], { env: old });
  execFileSync('git', ['-C', co, 'commit', '-qm', 'never merged'], { env: old });
  git(co, 'checkout', '-q', 'main');
  git(co, 'fetch', '-q', 'origin');

  pinned.push(co);

  try {
    const swept = await staleSweep();

    assert.deepEqual(
      swept.items.map(item => [item.kind, item.branch || item.name]),
      [
        ['tree', 'landed'],
        ['branch', 'stale'],
      ],
    );

    assert.match(swept.said, /1 worktree can go, 1 merged branch\. 1 older branch not merged, kept\./);
    assert.equal(swept.report, undefined);

    // a file git ignores, or one never added whatever the config says: no button for its tree, and why (2026-12-26)
    const landed = join(co, '.claude', 'worktrees', 'landed');
    const trees = async () => (await staleSweep()).items.filter(item => item.kind === 'tree').length;

    writeFileSync(join(root, 'ignored'), '.env\n');
    git(co, 'config', 'core.excludesFile', join(root, 'ignored'));
    writeFileSync(join(landed, '.env'), 'KEY=mine\n');
    assert.equal(await trees(), 0);
    assert.match((await staleSweep()).report, /landed · landed: files git ignores, only there: \.env$/);
    await assert.rejects(sweepAct(swept.items[0]), /kept: files git ignores, only there: \.env/, 'one offered before');
    rmSync(join(landed, '.env'));
    git(co, 'config', 'status.showUntrackedFiles', 'no');
    writeFileSync(join(landed, 'notes.md'), 'never added\n');
    assert.equal(await trees(), 0);
    await assert.rejects(sweepAct(swept.items[0]), /kept: changes not committed/);
    rmSync(join(landed, 'notes.md'));

    // …and as its loop runs it: a run that went well, on Home
    const run = startRun(
      cleanLoop({ name: 'Sweep', when: { cron: '0 17 * * 5' }, do: 'sweep', land: 'home' }).loop,
      'hand',
    );

    await waitFor(() => run.end, { what: 'the sweep’s run ended' });
    assert.deepEqual([run.ok, run.found, run.landed, run.home], [true, true, 'home', true]);
    assert.equal(run.items.length, 2);

    assert.equal(await sweepAct(swept.items[0]), 'removed');
    assert.ok(!existsSync(join(co, '.claude', 'worktrees', 'landed')));
    assert.equal(await sweepAct(swept.items[1]), 'deleted');
    assert.ok(git(co, 'branch', '--list', 'never'), 'not merged: kept');
    assert.equal(git(co, 'branch', '--list', 'stale'), '');
  } finally {
    pinned.splice(pinned.indexOf(co), 1);
  }
});

test('end to end: the recipes, a command, a claude that reads and one that edits, Run it once, on and off, the limits', async () => {
  const log = join(tmp, 'fakeloop.log');
  const srv = await startTestServer({ env: { LOOP_BIN: FAKE, FAKELOOP_LOG: log, LOOPS_TICK_MS: '300' } });

  try {
    const loops = async () => (await srv.api('api/loops')).body;
    const runOf = async id => (await srv.api(`api/loops/runs/${id}`)).body.run;
    const ended = id => waitFor(async () => (await runOf(id))?.end && runOf(id), { what: `run ${id} ended` });

    const put = (path, body) =>
      srv.api(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

    const first = await loops();

    assert.deepEqual(
      first.loops.map(loop => [loop.id, loop.words, loop.on]),
      [
        ['morning-catch', 'weekdays 08:45', false],
        ['stale-sweep', 'Fridays 17:00', false],
        ['away-asker', 'when a chat has asked 15 min while you’re away', false],
      ],
      'a setup that never named loops has the recipes, off',
    );

    assert.equal((await put('api/loops/rules', { quiet: null, usageLine: 101 })).status, 400);
    assert.equal((await put('api/loops/rules', { quiet: null })).status, 200);

    // the two the board does alone, run twice with nothing to say: each went well, and neither is held for failures
    for (const id of ['morning-catch', 'stale-sweep', 'morning-catch', 'stale-sweep']) {
      const alone = await ended((await srv.post(`api/loops/${id}/run`, {})).body.run.id);

      assert.deepEqual([alone.ok, alone.landed, alone.error], [true, 'nothing', undefined], id);
    }

    assert.deepEqual(
      (await loops()).loops.map(loop => loop.held),
      [null, null, null],
    );

    const folder = realpathSync(tmpDir('peix-loop-e2e-'));
    const make = async loop => (await srv.post('api/loops', { loop })).body;

    // a command, by hand: found something, on Home
    const shell = await make({
      name: 'Disk',
      when: { cron: '0 9 * * *' },
      do: 'shell',
      cmd: 'echo 12G free',
      cwd: folder,
      land: 'home',
    });

    assert.equal(shell.loop.id, 'disk');
    const ran = (await srv.post('api/loops/disk/run', {})).body.run;
    const done = await ended(ran.id);

    assert.equal(done.said, '12G free');
    assert.equal(done.home, true);
    assert.equal((await srv.api(`api/loops/runs/${ran.id}`)).body.out, '12G free');

    // its sentence in Loops: its last week in a line, and since when it is off
    const diskNow = async () => (await loops()).loops.find(loop => loop.id === 'disk');

    assert.equal((await diskNow()).did, '1 run, 1 found something');
    await put('api/loops/disk', { on: false });
    assert.ok(Date.now() - Date.parse((await diskNow()).offAt) < 60_000);
    await put('api/loops/disk', { on: true });
    assert.equal((await diskNow()).offAt, undefined);

    assert.ok(
      (await loops()).open.some(run => run.id === ran.id),
      'Home has it',
    );

    assert.equal((await srv.post(`api/loops/runs/${ran.id}/act`, { item: 0 })).status, 400, 'no sweep, no item');
    await srv.post(`api/loops/runs/${ran.id}/seen`, { home: false });
    assert.ok(!(await loops()).open.some(run => run.id === ran.id), 'put away');

    // a claude that reads and finds something: it waits on you, its chat on the list
    await make({
      name: 'Look',
      when: { cron: '0 9 * * *' },
      do: 'read',
      prompt: 'FIND the flaky test',
      cwd: folder,
      land: 'ask',
    });

    const look = await ended((await srv.post('api/loops/look/run', {})).body.run.id);

    assert.equal(look.found, true);
    assert.equal(look.waits, true);
    assert.equal(look.said, 'Found one thing');
    assert.equal(look.report, 'The fake found **one thing**.');
    const argv = JSON.parse(readFileSync(log, 'utf8').trim().split('\n').at(-1));

    assert.equal(val(argv, '--session-id'), look.session);

    const chat = await waitFor(
      async () => (await srv.api('api/sessions')).body.sessions.find(sum => sum.id === look.session),
      { what: 'the run’s chat read' },
    );

    assert.deepEqual(chat.runOf, { loop: 'look', name: 'Look', run: look.id, shown: true, waits: true });

    // one that finds nothing: its chat stays off the list, its history alone
    await make({
      name: 'Quiet look',
      when: { cron: '0 9 * * *' },
      do: 'read',
      prompt: 'look around',
      cwd: folder,
      land: 'ask',
    });

    const none = await ended((await srv.post('api/loops/quiet-look/run', {})).body.run.id);

    assert.equal(none.landed, 'nothing');
    assert.equal(none.waits, false);

    const hidden = await waitFor(
      async () => (await srv.api('api/sessions')).body.sessions.find(sum => sum.id === none.session),
      { what: 'the quiet run’s chat read' },
    );

    assert.equal(hidden.runOf.shown, false);

    assert.equal(
      (await srv.post(`api/loops/runs/${none.id}/show`, {})).body.session,
      none.session,
      'Continue in a drawer',
    );

    await waitFor(
      async () => (await srv.api('api/sessions')).body.sessions.find(sum => sum.id === none.session)?.runOf.shown,
      { what: 'shown' },
    );

    // a claude that edits: in a worktree of its own, the diff kept; one that changes nothing leaves no tree
    const repo = join(folder, 'widgets');

    const git = (...args) =>
      execFileSync('git', ['-C', repo, ...args], {
        stdio: 'pipe',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 't',
          GIT_AUTHOR_EMAIL: 't@t',
          GIT_COMMITTER_NAME: 't',
          GIT_COMMITTER_EMAIL: 't@t',
        },
      }).toString();

    mkdirSync(repo);
    execFileSync('git', ['init', '-q', '-b', 'main', repo]);
    writeFileSync(join(repo, 'a.js'), 'a\n');
    writeFileSync(join(repo, '.gitignore'), '*.log\n');
    git('add', '.');
    git('commit', '-qm', 'base');
    git('config', 'diff.external', '/usr/bin/true'); // a diff tool and prefixes of the user's: none of the patch's
    git('config', 'diff.noprefix', 'true');

    await make({
      name: 'Fixer',
      when: { cron: '0 2 * * *' },
      do: 'edit',
      prompt: 'WRITE fixed.txt',
      cwd: repo,
      land: 'ask',
    });

    const fix = await ended((await srv.post('api/loops/fixer/run', {})).body.run.id);

    assert.equal(fix.ok, true);
    assert.ok(fix.tree.startsWith(join(repo, '.claude', 'worktrees', 'loops-fixer-')), fix.tree);

    assert.ok(
      existsSync(join(fix.tree, 'fixed.txt')) && !existsSync(join(repo, 'fixed.txt')),
      'never the checkout itself',
    );

    assert.deepEqual(fix.diff, { files: 1, plus: 1, minus: 0 });
    const patch = (await srv.api(`api/loops/runs/${fix.id}/diff`)).body.diff;

    assert.match(patch, /^diff --git a\/fixed\.txt b\/fixed\.txt$/m);
    assert.match(patch, /\+written by a loop's run/);

    await put('api/loops/fixer', { prompt: 'look, change nothing' });
    const empty = await ended((await srv.post('api/loops/fixer/run', {})).body.run.id);

    assert.equal(empty.diff?.gone, true, JSON.stringify(empty));
    assert.ok(!existsSync(empty.tree), 'an empty tree let go');

    await put('api/loops/fixer', { prompt: 'WRITE run.log' });
    const ignored = await ended((await srv.post('api/loops/fixer/run', {})).body.run.id);

    assert.deepEqual(ignored.diff, { files: 0, plus: 0, minus: 0, gone: false });
    assert.ok(existsSync(join(ignored.tree, 'run.log')), 'what git ignores is in no diff: its tree kept');

    // the composer's Run it once: no loop of the setup's
    const tried = await ended(
      (
        await srv.post('api/loops/try', {
          loop: { name: 'Draft', when: { cron: '0 9 * * *' }, do: 'shell', cmd: 'echo hi', cwd: folder, land: 'ask' },
        })
      ).body.run.id,
    );

    assert.equal(tried.landed, 'try');
    assert.ok(!(await loops()).loops.some(loop => loop.name === 'Draft'));

    // off, changed, deleted — the setup's file says so
    assert.equal((await put('api/loops/disk', { on: false })).status, 200);
    assert.equal((await loops()).loops.find(loop => loop.id === 'disk').on, false);
    assert.equal((await put('api/loops/disk', { when: { cron: 'nope' } })).status, 400);
    assert.equal((await srv.api('api/loops/disk', { method: 'DELETE' })).status, 200);
    const config = JSON.parse(readFileSync(join(srv.dir, 'config.json'), 'utf8'));

    assert.deepEqual(
      config.loops.map(loop => loop.id),
      ['morning-catch', 'stale-sweep', 'away-asker', 'look', 'quiet-look', 'fixer'],
    );

    assert.equal(config.loopRules.quiet, null);
    assert.equal((await srv.post('api/loops/away-asker/run', {})).status, 400, 'a reminder runs only on its event');
    assert.equal((await srv.post('api/loops/look/resume', {})).status, 200);
    assert.equal((await srv.api('api/loops/keep/nope')).status, 404, 'no such chat, no loop to keep');
    assert.equal((await srv.post('api/loops/offers', { session: 'nope' })).status, 404);
    assert.equal((await srv.api('api/loops/offers/nope', { method: 'DELETE' })).status, 200);
  } finally {
    await srv.stop();
  }
});

test('a loop that is a chat: each run is its next message, one chat begun once; Stop there switches the loop off', async () => {
  const srv = await startTestServer({ fake: true, env: { LOOPS_TICK_MS: '300', WAITS_TICK_MS: '200' } });
  const cwd = tmpDir('peix-loop-chat-');
  const loops = async () => (await srv.api('api/loops')).body.loops;

  const chats = async () =>
    (await srv.api('api/sessions')).body.sessions.filter(session => session.title === 'My week');

  const typed = id =>
    srv
      .api(`api/sessions/${id}/messages`)
      .then(({ body }) => body.entries.filter(entry => entry.look).map(entry => [entry.text, entry.look]));

  try {
    const { body } = await srv.post('api/loops', {
      loop: {
        name: 'My week',
        when: { cron: '0 9 * * 1' },
        do: 'read',
        prompt: 'say how the week went',
        cwd,
        land: 'chat',
      },
    });

    assert.equal(body.loop.land, 'chat');
    const { run } = (await srv.post('api/loops/my-week/run', {})).body;

    const done = await waitFor(async () => (await srv.api(`api/loops/runs/${run.id}`)).body.run.end && true, {
      what: 'it said it',
    });

    assert.ok(done);

    const [chat] = await waitFor(async () => ((await chats())[0]?.keep ? chats() : null), {
      what: 'its chat, named for it',
    });

    assert.deepEqual([chat.keep.on, chat.keep.what, chat.keep.loop], [true, 'My week', 'my-week']);
    assert.ok(Date.parse(chat.keep.clock) > Date.now(), 'when next');
    await waitFor(async () => (await typed(chat.id)).length === 1, { what: 'its first message' });
    const [[words, why]] = await typed(chat.id);

    assert.equal(words, 'say how the week went');
    assert.match(why, /^this chat was set to wake on /);
    const landed = (await srv.api(`api/loops/runs/${run.id}`)).body.run;

    assert.deepEqual([landed.landed, landed.chat, landed.home, landed.waits], ['chat', chat.id, false, false]);
    await waitFor(async () => (await chats())[0].status === 'idle', { what: 'its answer' });

    await srv.post(`api/sessions/${chat.id}/done`, { done: true }); // read, and ticked: its next time brings it back

    // …once its claude, ended by that, is gone: words for one that is going are refused. Its drawer's end and its own are
    // heard apart, and between the two the chat runs outside the board
    await waitFor(async () => (await srv.terminals()).every(one => one.exited !== null) && !(await chats())[0].alive, {
      what: 'its claude ended',
    });

    const next = (await srv.post('api/loops/my-week/run', {})).body.run;

    const told = await waitFor(
      async () => (one => one.end && one)((await srv.api(`api/loops/runs/${next.id}`)).body.run),
      { what: 'the next one over' },
    );

    assert.equal(told.ok, true, told.error);
    await waitFor(async () => (await typed(chat.id)).length === 2, { what: 'the next one, in the same chat' });
    assert.equal((await chats()).length, 1);
    await waitFor(async () => (await chats())[0].status === 'idle', { what: 'its second answer' });

    await srv.api('api/loops/rules', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ quiet: null, usageLine: null }),
    });

    // due by its clock, with a draft of yours in the chat: owed till that is gone, and no run that failed
    const term = (await srv.terminals()).find(one => one.exited === null);
    const ws = new WebSocket(srv.ws(`api/terminals/${term.id}/ws`));

    await new Promise(open => ws.addEventListener('open', open, { once: true }));
    ws.send(JSON.stringify({ t: 'in', d: 'half a thought' }));
    await sleep(600);
    ws.close();
    const file = join(srv.dir, 'loops.json');

    await waitFor(() => JSON.parse(readFileSync(file, 'utf8')).marks['my-week']?.chat, {
      what: 'its chat written down',
    });

    await srv.restart(() => {
      const kept = JSON.parse(readFileSync(file, 'utf8'));

      kept.marks['my-week'].dueFrom = Date.now() - 8 * 24 * 60 * 60_000;
      writeFileSync(file, JSON.stringify(kept));
    });

    const mine = async () => (await loops()).find(loop => loop.id === 'my-week');
    const runs = async () => (await srv.api('api/loops/my-week/runs')).body.runs;

    await waitFor(async () => /draft of yours/.test((await mine()).holding?.said), { what: 'held by the draft' });
    await sleep(900);
    assert.equal((await typed(chat.id)).length, 2);

    assert.deepEqual(
      (await runs()).filter(one => one.end && !one.ok),
      [],
    );

    const again = new WebSocket(srv.ws(`api/terminals/${term.id}/ws`));

    await new Promise(open => again.addEventListener('open', open, { once: true }));
    again.send(JSON.stringify({ t: 'in', d: '\x7f'.repeat('half a thought'.length) }));
    await waitFor(async () => (await typed(chat.id)).length === 3, { what: 'said once the draft is gone' });
    again.close();
    await sleep(900);
    assert.equal((await typed(chat.id)).length, 3, 'once');
    assert.deepEqual([(await mine()).holding, (await runs()).length], [null, 3]);

    await srv.post(`api/sessions/${chat.id}/keep`, { on: false });
    assert.equal((await loops()).find(loop => loop.id === 'my-week').on, false);
    await srv.post(`api/sessions/${chat.id}/keep`, { on: true });
    assert.equal((await loops()).find(loop => loop.id === 'my-week').on, true);
  } finally {
    for (const term of await srv.terminals().catch(() => [])) {
      await srv.api(`api/terminals/${term.id}`, { method: 'DELETE' });
    }

    await srv.stop();
  }
});

test('the morning’s brief as words: what the board knows, and nothing where there is none', () => {
  const words = briefWords({
    merged: [{ ref: 'widgets#12', title: 'Retry declined refunds' }],
    round: [{ ref: 'gadgets#3', title: 'Rate limits', why: 'ana pushed' }],
    asking: [],
    usage: { left: 62 },
  });

  assert.match(words, /Merged since the last one:\n- widgets#12 Retry declined refunds\n/);
  assert.match(words, /At my move:\n- gadgets#3 Rate limits \(ana pushed\)\n/);
  assert.ok(!words.includes('Chats that ask'));
  assert.match(words, /62% of the week’s plan is left\./);

  assert.equal(cleanLoop({ name: 'x', when: { cron: '0 9 * * 1' }, do: 'sweep', land: 'chat' }).loop.land, 'home');
});
