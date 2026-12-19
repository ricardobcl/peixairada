// Loops on a clock (⌥⌘Z, the rail's circling arrow — 2026-12-14; those with a goal: goal-loops.mjs): the place in the
// list's column, the board's recipes listed with their triggers in words and a switch each, off till turned on; New loop by hand, a sentence
// of menus — a command in a folder, its read-out, Run it once — saved; Run now, its run picked and what it found; landed on Home as a block put away by its ×; a claude that reads
// and asks you: a row among what wants you, its chat a card, the count in the title; every loop paused from Settings ›
// Loops, the status bar's chip saying so and opening Loops, resumed from its head. Stills of each.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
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

  await ctx.key('KeyZ');

  await ctx.waitFor(`document.querySelectorAll('#lplist .lprow[data-id]:not(.all)').length === 3`, {
    what: 'the recipes listed',
  });

  await click('#lplist .lprow[data-id]:not(.all)');
  await ctx.waitFor(`!!${sel('#lppage .lpsent')}`, { what: 'the first one’s page' });

  out.place = await ctx.evaluate(`({
    main: document.getElementById('main').className,
    rail: ${sel('#rail [data-place="loops"]')}.classList.contains('on'),
    rows: [...document.querySelectorAll('#lplist .lprow[data-id]:not(.all)')].map(row => row.querySelector('.lpm').textContent),
    page: ${sel('#lppage .lpsent')}?.textContent,
  })`);

  assert.ok(out.place.main.includes('loops') && out.place.rail, 'the place, lit on the rail');
  assert.match(out.place.rows[0], /^weekdays 08:45 · off$/, 'the recipes start off (2026-12-16)');

  // its switch: on, and when it runs next: in so long within a day, else its day (a Friday's or Saturday's noon)
  await click('#lplist .lprow[data-id="morning-catch"] input.sw');
  const next = [5, 6].includes(new Date().getDay()) ? 'Monday 08:45$' : 'in ';

  await ctx.waitFor(
    `/^weekdays 08:45 · next ${next}/.test(${sel('#lplist .lprow[data-id="morning-catch"] .lpm')}?.textContent)`,
    {
      what: 'it runs next',
    },
  );

  assert.match(out.place.page, /^When weekdays 08:45, the board writes a brief, and leaves it on Home\.$/);
  await ctx.settle();
  await ctx.shot('list');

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
  await ctx.waitFor(`!!${sel('#lplist .lprow.sel[data-id="night-count"]')}`, { what: 'the new loop, picked' });

  // Run now: its run, picked, says what it found
  await click('#lppage [data-page-act="run"]');

  await ctx.waitFor(`/3 PRs merged overnight/.test(${sel('#lppage .lprd .lpsaid')}?.textContent)`, {
    what: 'the run’s result',
  });

  out.run = await ctx.evaluate(`${sel('#lppage .lprunrow.sel')}.textContent`);
  assert.match(out.run, /by hand.*3 PRs merged overnight.*on Home/);
  await ctx.settle();
  await ctx.shot('page');

  // esc gives the column back: Home has the run, put away by its ×
  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))`,
  );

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

  // Settings › Loops: every loop paused — the status bar's chip says so, and a click on it opens Loops
  await ctx.evaluate(
    `(() => { const box = document.getElementById('lrPause'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); })()`,
  );

  await ctx.waitFor(`/\\d+ loops holding/.test(${sel('#sbar .seg.lphold')}?.textContent)`, { what: 'the hold chip' });
  out.chip = await ctx.evaluate(`${sel('#sbar .seg.lphold')}.textContent`);
  await click('#sbar .seg.lphold');
  await ctx.waitFor(`document.getElementById('main').classList.contains('loops')`, { what: 'Loops from the chip' });
  out.paused = await ctx.evaluate(`${sel('#lphold')}.textContent`);
  assert.match(out.paused, /Every loop is paused/);
  await ctx.settle();
  await ctx.shot('paused');
  await click('#lphold [data-act="unpause"]');
  await ctx.waitFor(`!${sel('#sbar .seg.lphold')}`, { what: 'the chip gone' });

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
          ...replyLines({ id, cwd, text: 'Every 20 minutes, while this chat runs.', at: new Date(now - 4 * 60_000) }),
        ],
      },
    ]);

    await ctx.waitFor(`!!window.peix.session(${JSON.stringify(chats[0].id)})?.wake`, {
      what: 'the chat’s cron, as the server read it',
      timeout: 20000,
    });

    await ctx.waitFor(`!!${sel('#lplist .lprow.chat [data-keep]')}`, { what: 'the chat’s loop, Keep it' });
    out.chats = await ctx.evaluate(`[...document.querySelectorAll('#lplist .lprow.chat')].map(row => row.textContent)`);
    assert.match(out.chats[0], /babysit the PR checks.*Keep it.*\*\/20 \* \* \* \* · in “Retry declined payments”/);
    await ctx.settle();
    await ctx.shot('chats');
    await click('#lplist .lprow.chat [data-keep]');
    await ctx.waitFor(`!!${sel('#lppage .lccomp')}`, { what: 'the composer, kept' });

    out.kept = await ctx.evaluate(
      `({ told: ${sel('#lcTold')}.value, when: ${sel('#lcWhen')}.value, cron: ${sel('#lcCron')}?.value })`,
    );

    assert.deepEqual(out.kept, { told: 'babysit the PR checks', when: 'cron', cron: '*/20 * * * *' });
    await ctx.settle();
    await ctx.shot('kept');
    await click('#lppage [data-lc="cancel"]');

    await ctx.openChat(chats[0].id);
    out.head = await ctx.evaluate(`!!document.getElementById('keepLoopBtn')`);
    assert.ok(out.head, 'the header’s row');

    out.wake = await ctx.evaluate(
      `document.querySelector('#slist > .card[data-id="${chats[0].id}"] .state.live')?.textContent || ''`,
    );

    assert.match(out.wake, /ends with this chat/);
  } finally {
    sleeper.kill();
  }

  return out;
}
