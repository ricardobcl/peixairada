// Loops on a clock (⌥⌘Z, the rail's circling arrow — 2026-12-14; those with a goal: goal-loops.mjs), on the page of
// sentences (2026-12-24): in the chat's column, the list beside it, each sentence's blanks changed where they are read, a
// switch each, what was never wanted behind ＋, and the open chat's card gives its column back; New loop by hand, a sentence
// of menus — a command in a folder, its read-out, Run it once — saved; Run now, its run picked and what it found; landed on Home as a block put away by its ×; a claude that reads
// and asks you: a row among what wants you, its chat a card, the count in the title; every loop paused from Settings ›
// Loops, the status bar's chip saying so and opening that pane, where each loop is a sentence too, with its switch. Stills of each.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { waitFor } from '../../lib/testserver.mjs';
import { makeFixture, replyLines, toolLines } from '../fixture.mjs';

export const meta = {
  server: true,
  fixture: 'auto',
  env: { LOOP_BIN: fileURLToPath(new URL('../fakes/fakeloop.mjs', import.meta.url)), LOOPS_TICK_MS: '400' },
  prefs: { lanesShut: [] },
};

export default async function (ctx) {
  const { assert } = ctx;
  const cwd = ctx.fixture.chats[0]?.cwd || process.cwd();
  const out = {};
  const sel = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const click = selector => ctx.evaluate(`${sel(selector)}.click()`);

  // no quiet hours: the scenario's noon is no night, but a rule of the day must not hold its runs
  await ctx.server.api('api/loops/rules', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ quiet: null }),
  });

  await ctx.evaluate('window.peix.loops()');

  const lps = id => `#lppage .lps[data-id="${id}"]`;
  const lineOf = id => ctx.evaluate(`${sel(`${lps(id)} .lpwk`)}?.textContent`);

  const pick = (id, blank, value) =>
    ctx.evaluate(
      `(box => { box.value = ${JSON.stringify(value)}; box.dispatchEvent(new Event('change', { bubbles: true })); })(${sel(`${lps(id)} [data-ls="${blank}"]`)})`,
    );

  await ctx.waitFor(`!!${sel(lps('morning-catch'))}`, { what: 'the sentences' });

  out.place = await ctx.evaluate(`({
    main: document.getElementById('main').className,
    rail: ${sel('#rail [data-place="loops"]')}.classList.contains('on'),
    ids: [...document.querySelectorAll('#lppage .lps')].map(row => row.dataset.id),
    list: ${sel('#slist')}.offsetWidth > 0,
  })`);

  assert.ok(out.place.main.includes('loops') && out.place.rail, 'the place, lit on the rail');
  assert.ok(out.place.list, 'the chats stay beside it');

  assert.deepEqual(
    out.place.ids,
    ['looks', 'pickup', 'early', 'morning-catch'],
    'two of the board’s that nobody wanted stand behind ＋',
  );

  // the page has the keys as it opens: ↓ is the first sentence, ↑ from the page the last
  const arrow = async key => {
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
    return ctx.evaluate(`document.activeElement?.closest('.lps')?.dataset.id ?? document.activeElement?.id`);
  };

  assert.equal(await ctx.evaluate(`document.activeElement?.id`), 'lppage');
  await ctx.shot('keys');
  assert.equal(await arrow('ArrowDown'), 'looks');
  assert.equal(await arrow('ArrowDown'), 'pickup');
  await ctx.evaluate(`${sel('#lppage')}.focus()`);
  assert.equal(await arrow('ArrowUp'), 'morning-catch');

  assert.equal(await lineOf('morning-catch'), 'Off');

  // a blank changed is kept at once, a switch too; off again it says since when
  await pick('morning-catch', 'at', '07:30');
  await click(`${lps('morning-catch')} input.sw`);

  const kept = async () => (await ctx.server.api('api/loops')).body.loops.find(loop => loop.id === 'morning-catch');

  await ctx.waitFor(`!${sel(`${lps('morning-catch')}.off`)}`, { what: 'on' });
  assert.deepEqual([(await kept()).when.cron, (await kept()).on], ['30 7 * * 1-5', true]);
  assert.equal(await lineOf('morning-catch'), 'Nothing in the last week');
  await pick('morning-catch', 'day', '1');

  await ctx.waitFor(`/Mondays/.test(${sel(`${lps('morning-catch')} [data-ls="day"] option[selected]`)}?.textContent)`, {
    what: 'Mondays',
  });

  assert.equal((await kept()).when.cron, '30 7 * * 1');
  await ctx.settle();
  await ctx.shot('list');
  await click(`${lps('morning-catch')} input.sw`);

  await ctx.waitFor(`/^Off since today/.test(${sel(`${lps('morning-catch')} .lpwk`)}?.textContent)`, {
    what: 'off since',
  });

  // the board's own: its words' blanks are the setup's, and its history says where its limits are
  await pick('looks', 'only', 'pinned');
  await ctx.waitFor(`${sel(`${lps('looks')} option[selected]`)}?.value === 'pinned'`, { what: 'pinned chats only' });
  assert.equal((await ctx.server.api('api/config')).body.auto.looks.only, 'pinned');
  await click(`${lps('looks')} .lpwk`);
  await ctx.waitFor(`/types “check again”/.test(${sel('#lppage .lpsays')}?.textContent)`, { what: 'its history' });
  await ctx.settle();
  await ctx.shot('habit');
  await click('#lpAll');
  await ctx.waitFor(`!!${sel(lps('looks'))}`, { what: 'every sentence again' });

  // behind ＋: one that comes with the board, switched on, is a sentence of the page
  await click('#lpNew');
  await ctx.waitFor(`document.querySelectorAll('#lppage [data-ls-add]').length === 2`, { what: 'the two behind it' });
  await ctx.settle();
  await ctx.shot('behind');
  await click('#lppage [data-ls-add="stale-sweep"]');
  await ctx.waitFor(`!!${sel(lps('stale-sweep'))}`, { what: 'the sweep, on' });

  // New loop: a command in the folder, tried once, saved
  await click('#lpNew');
  await click('#lppage [data-box="hand"]');
  await ctx.waitFor(`!!${sel('#lppage .lccomp')}`, { what: 'the composer' });

  await ctx.evaluate(`(() => {
    const pick = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
    pick('lcDo', 'shell');
  })()`);

  // a clock due more than once a day has a runs a day of its own to set, else Settings' (2026-12-16)
  const capOf = () =>
    ctx.evaluate(`(box => box && [...box.options].map(one => one.text))(document.getElementById('lcCap'))`);

  const when = form =>
    ctx.evaluate(
      `(() => { const box = document.getElementById('lcWhen'); box.value = '${form}'; box.dispatchEvent(new Event('change', { bubbles: true })); })()`,
    );

  assert.equal(await capOf(), null, 'a weekday’s clock: none to set');
  await when('hours');
  await ctx.waitFor(`!!document.getElementById('lcCap')`, { what: 'its runs a day' });
  assert.deepEqual((await capOf()).slice(0, 2), ['at most 20 runs a day, as every loop', 'at most 5 runs a day']);
  await ctx.settle();
  await ctx.shot('composer-cap');
  await when('weekdays');
  await ctx.waitFor(`!document.getElementById('lcCap')`, { what: 'a weekday’s again' });

  await ctx.evaluate(`(() => {
    const pick = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
    pick('lcCwd', ${JSON.stringify(cwd)});
    pick('lcCmd', 'echo 3 PRs merged overnight');
    pick('lcName', 'Night count');
  })()`);

  out.reads = await ctx.evaluate(`${sel('#lppage .lcreads')}.textContent`);
  assert.match(out.reads, /about 22 runs a month.*no tokens.*runs your command/);
  await click('#lppage [data-lc="try"]');

  await ctx.waitFor(`/3 PRs merged overnight/.test(${sel('#lppage .lctried')}.textContent)`, {
    what: 'the try’s result',
  });

  await ctx.settle();
  await ctx.shot('composer');
  await click('#lppage [data-lc="save"]');
  await ctx.waitFor(`!!${sel('#lppage .lpph[data-id="night-count"]')}`, { what: 'the new loop’s page' });

  // Run now: its run, picked, says what it found
  await click('#lppage [data-page-act="run"]');

  await ctx.waitFor(`/3 PRs merged overnight/.test(${sel('#lppage .lprd .lpsaid')}?.textContent)`, {
    what: 'the run’s result',
  });

  // its row ends by the loops' news, which can come after the run's own answer (2026-12-24: read between the two, the row
  // still said `running`)
  await ctx.waitFor(`/on Home/.test(${sel('#lppage .lprunrow.sel')}?.textContent)`, { what: 'its row, ended' });

  out.run = await ctx.evaluate(`${sel('#lppage .lprunrow.sel')}.textContent`);
  assert.match(out.run, /by hand.*3 PRs merged overnight.*on Home/);
  await ctx.settle();
  await ctx.shot('page');

  // esc: every sentence, the command's saying what it did; again, and the column is given back: Home has the run
  const esc = () =>
    ctx.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))`,
    );

  await esc();

  await ctx.waitFor(
    `/In the last week: 1 run, 1 found something/.test(${sel(`${lps('night-count')} .lpwk`)}?.textContent)`,
    { what: 'its line' },
  );

  await ctx.settle();
  await ctx.shot('sentences');
  await esc();
  await ctx.waitFor(`!document.getElementById('main').classList.contains('loops')`, { what: 'Loops gone' });
  await ctx.waitFor(`!!${sel('#home .hloop[data-loop="night-count"]')}`, { what: 'the run on Home' });
  await ctx.settle();
  await ctx.shot('home');
  await click('#home .hloop [data-go="loop-away"]');
  await ctx.waitFor(`!${sel('#home .hloop[data-loop="night-count"]')}`, { what: 'put away' });

  // a claude that reads, found something, asks you: a row among what wants you, its chat a card, a count
  const made = await ctx.server.api('api/loops', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      loop: {
        name: 'Flaky look',
        when: { cron: '0 2 * * *' },
        do: 'read',
        prompt: 'FIND the flaky test',
        cwd,
        land: 'ask',
      },
    }),
  });

  assert.equal(made.status, 200, JSON.stringify(made.body));
  await ctx.server.api('api/loops/flaky-look/run', { method: 'POST' });

  await ctx.waitFor(
    `[...document.querySelectorAll('#home .hitem[data-k="loop"]')].some(row => /Flaky look[\\s\\S]*Found one thing/.test(row.textContent))`,
    { what: 'the waiting run on Home' },
  );

  out.title = await ctx.evaluate('document.title');
  assert.match(out.title, /^\(\d+\) /);
  out.dot = await ctx.evaluate(`!${sel('#rail [data-place="loops"] .rdot')}.hidden`);
  assert.ok(out.dot, 'the rail’s dot');
  await ctx.settle();
  await ctx.shot('waits');

  // Settings › Loops: every loop paused — the status bar's chip says so, and a click on it opens the pane, where each
  // stands as a sentence with its switch and its blanks; one pressed is its page
  const flip = on =>
    ctx.evaluate(
      `(() => { const box = document.getElementById('lrPause'); box.checked = ${on}; box.dispatchEvent(new Event('change', { bubbles: true })); })()`,
    );

  const own = id => `#lrOwn .lps[data-id="${id}"]`;

  await flip(true);
  await ctx.waitFor(`/\\d+ loops holding/.test(${sel('#sbar .seg.lphold')}?.textContent)`, { what: 'the hold chip' });
  out.chip = await ctx.evaluate(`${sel('#sbar .seg.lphold')}.textContent`);
  await click('#sbar .seg.lphold');

  await ctx.waitFor(`${sel('#settings')}.open && !${sel('#spLoops')}.hidden`, {
    what: 'Settings › Loops from the chip',
  });

  out.paused = await ctx.evaluate(`${sel(`${own('flaky-look')} .lpwk`)}.textContent`);
  assert.match(out.paused, /every loop is paused/);
  assert.equal(await ctx.evaluate(`!!${sel(own('looks'))}`), false, 'what has a row of its own is no sentence too');
  await click(`${own('morning-catch')} input.sw`);

  await ctx.waitFor(`!${sel(`${own('morning-catch')}.off`)}`, { what: 'its switch, there' });
  assert.equal((await kept()).on, true);

  await ctx.evaluate(
    `(box => { box.value = '07:30'; box.dispatchEvent(new Event('change', { bubbles: true })); })(${sel(`${own('morning-catch')} [data-ls="at"]`)})`,
  );

  await waitFor(async () => /^30 7 /.test((await kept()).when.cron), { what: 'its blank, there' });
  await click(`${own('morning-catch')} input.sw`);
  await ctx.waitFor(`!!${sel(`${own('morning-catch')}.off`)}`, { what: 'off again' });
  await ctx.evaluate(`${sel('#spLoops')}.scrollIntoView()`);
  await ctx.settle();
  await ctx.shot('settings');
  await flip(false);
  await ctx.waitFor(`!${sel('#sbar .seg.lphold')}`, { what: 'the chip gone' });
  await click(`${own('flaky-look')} .lpwk`);
  await ctx.waitFor(`!${sel('#settings')}.open && !!${sel('#lppage .lpph')}`, { what: 'its page' });
  await click('#lpAll');
  await ctx.waitFor(`!!${sel(lps('looks'))}`, { what: 'every sentence' });

  // the run's chat is a card with a chip naming its loop
  out.chip = await ctx.evaluate(
    `[...document.querySelectorAll('#slist > .card .lpchip')].map(chip => chip.textContent)`,
  );

  assert.deepEqual(out.chip, ['Flaky look']);

  // a chat's own loop: a live chat whose claude set a cron — listed under the board's with Keep it, which opens the
  // composer with its words and pace; its header's menu has the row; its card's wake line says what ends it
  const now = Date.now();
  const sleeper = spawn('sleep', ['300'], { stdio: 'ignore' });

  try {
    const { chats } = makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'Retry declined payments',
        prompt: 'retry declined cards',
        reply: 'Watching the checks.',
        at: new Date(now - 10 * 60_000),
        live: { pid: sleeper.pid, startedAt: now - 3600_000 },
        lines: id => [
          ...toolLines({
            id,
            cwd,
            name: 'CronCreate',
            input: { cron: '*/20 * * * *', prompt: 'babysit the PR checks', recurring: true },
            result: 'Scheduled job job-babysit',
            toolUseResult: { id: 'job-babysit' },
            at: new Date(now - 5 * 60_000),
          }),
          // two commands left running: a watch of its own, and a test run, which ends by itself
          ...[
            ['bwatch01', 'Watch the widgets PRs for changes'],
            ['bsuite02', 'Run the full suite'],
          ].flatMap(([task, description]) =>
            toolLines({
              id,
              cwd,
              name: 'Bash',
              input: { command: './run.sh', description, run_in_background: true },
              result: `Command running in background with ID: ${task}.`,
              at: new Date(now - 5 * 60_000),
            }),
          ),
          ...replyLines({ id, cwd, text: 'Every 20 minutes, while this chat runs.', at: new Date(now - 4 * 60_000) }),
        ],
      },
    ]);

    await ctx.waitFor(`!!window.peix.session(${JSON.stringify(chats[0].id)})?.wake`, {
      what: 'the chat’s cron, as the server read it',
      timeout: 20000,
    });

    await ctx.waitFor(`!!${sel('#lppage .lprow.chat [data-keep]')}`, { what: 'the chat’s loop, Keep it' });
    out.chats = await ctx.evaluate(`[...document.querySelectorAll('#lppage .lprow.chat')].map(row => row.textContent)`);
    assert.equal(out.chats.length, 2, 'its cron and its watch, not the test run');
    assert.match(out.chats[1], /^Watch the widgets PRs for changes.*its own script · in “Retry declined payments”/);

    assert.equal(
      await ctx.evaluate(`${sel('#lppage .lps[data-id="flaky-look"] .lsname')}?.textContent`),
      'Flaky look',
      'one with words of yours says its name first',
    );

    assert.match(out.chats[0], /babysit the PR checks.*Keep it.*\*\/20 \* \* \* \* · in “Retry declined payments”/);
    await ctx.settle();
    await ctx.shot('chats');
    await click('#lppage .lprow.chat [data-keep]');
    await ctx.waitFor(`!!${sel('#lppage .lccomp')}`, { what: 'the composer, kept' });

    out.kept = await ctx.evaluate(
      `({ told: ${sel('#lcTold')}.value, when: ${sel('#lcWhen')}.value, cron: ${sel('#lcCron')}?.value })`,
    );

    assert.deepEqual(out.kept, { told: 'babysit the PR checks', when: 'cron', cron: '*/20 * * * *' });
    await ctx.settle();
    await ctx.shot('kept');
    await click('#lppage [data-lc="cancel"]');

    // the open chat's own card, pressed with Loops beside it, is the way back to it
    assert.equal(await ctx.evaluate(`window.peix.state().current`), chats[0].id);
    await click(`#slist > .card[data-id="${chats[0].id}"]`);

    await ctx.waitFor(`!document.getElementById('main').classList.contains('loops')`, {
      what: 'its card gives it back',
    });

    await ctx.openChat(chats[0].id);
    out.head = await ctx.evaluate(`!!document.getElementById('keepLoopBtn')`);
    assert.ok(!out.head, 'nothing to keep: a cron is the board’s once its Claude ends');

    out.wake = await ctx.evaluate(
      `document.querySelector('#slist > .card[data-id="${chats[0].id}"] .state.live')?.textContent || ''`,
    );

    assert.match(out.wake, /again after$/, 'and says nothing of ending');
  } finally {
    sleeper.kill();
  }

  return out;
}
