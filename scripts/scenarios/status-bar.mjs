// The status bar (2026-10-09, the design studies' F — Orca's; always there since 2026-10-14): the machine at the
// window's foot, under Graphite (the board's look since 2026-12-13) what waits on you, the faces on the chats' PRs
// (people-row.mjs) and the machine — the list's switch, the search, the filter and the connection's fish are the rail's
// and the list bar's. What this
// checks: it is under the board, once the board has arrived; the plan usage is its meters, each named (2026-12-14), and a
// click shows its panel, the keys in it, Esc putting it away, the launcher's Plan usage opening it too; the rail's fish says the connection and is
// Home; CPU and memory are in it from the start and the settings add Claude's memory, asked of the server; CPU and
// memory are quiet — tag and pie, the figure from 80 % up and under the pointer.
// Keeping the Mac awake is keep-awake.mjs's. Last, a state file that takes no save is said, in amber, until it does.
import { chmodSync } from 'node:fs';

export const meta = { server: true, fixture: 'auto', env: { SAVE_AGAIN_MS: '500' } };

const USAGE = `(() => { const real = window.fetch, soon = h => new Date(Date.now() + h * 3600e3).toISOString();
  window.fetch = (u, o) => !String(u).includes('/api/usage') ? real(u, o) : Promise.resolve(new Response(JSON.stringify({ windows: [
    { key: 'seven_day', label: 'week · all models', percent: 93, resetsAt: soon(84) }, { key: 'limits:weekly_scoped:Fable', label: 'week · Fable', percent: 42, resetsAt: soon(84) } ],
    other: [], fetchedAt: new Date().toISOString() }), { status: 200, headers: { 'content-type': 'application/json' } })); })()`;

export default async function (ctx) {
  const out = {};

  const look = () =>
    ctx
      .evaluate(
        `JSON.stringify((b => ({ hidden: b.hidden, h: Math.round(b.getBoundingClientRect().height),
    bottom: Math.round(innerHeight - b.getBoundingClientRect().bottom), mainBottom: Math.round(document.querySelector('#main').getBoundingClientRect().bottom - b.getBoundingClientRect().top),
    segs: [...b.querySelectorAll('#sbLeft .seg:not(.conn), #sbRight .seg:not(#sbAwake)')].map(s => s.textContent.trim().replace(/\\s+/g, ' ')) }))(document.querySelector('#sbar')))`,
      )
      .then(JSON.parse);

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: USAGE });
  await ctx.reload();

  await ctx.waitFor(`document.querySelectorAll('#sbar .us .m').length === 2`, {
    what: 'the bar with the usage in it',
  });

  await ctx.waitFor(
    `!('gin' in document.documentElement.dataset) && !document.getAnimations().some(a => a.animationName === 'g-rise')`,
    {
      what: 'the board arrived (Graphite rises it in)',
    },
  ); // its rise is in a transform, its place under the board at rest

  out.rest = await look();

  ctx.assert.deepEqual(
    [out.rest.hidden, out.rest.bottom, out.rest.mainBottom],
    [false, 0, 0],
    `at the window's foot, flush under the board (the tiles' 8 px gap round it until 2026-11-01): ${JSON.stringify(out.rest)}`,
  );

  // the connection is the rail's fish (railLink): on the stream, its name says so
  ctx.assert.deepEqual(
    await ctx.evaluate(
      `(f => [f.dataset.link, /^Home — .* · ⌥⌘0$/.test(f.dataset.tip ?? f.title)])(document.querySelector('#rail .rlogo'))`,
    ),
    ['on', true],
    'the rail’s fish says the connection, and is Home',
  );

  ctx.assert.ok(
    !out.rest.segs.some(segment => /\blive$|drawer|shell/.test(segment)),
    `no live count, no drawers or shells (2026-10-11): ${JSON.stringify(out.rest.segs)}`,
  );

  // the clock, far right (2026-10-11, later): the time on a 24-hour clock (2026-10-11, late night), the day in its tooltip
  // read just after a minute turned, the clock may not have ticked yet: this minute or the one before (2026-10-14)
  out.clock =
    await ctx.evaluate(`(c => { const hm = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), text = c?.textContent, t = Date.now();
    return { text, now: [hm(t), hm(t - 60_000)], last: c === [...document.querySelectorAll('#sbRight > .seg')].pop(), gap: Math.round(document.querySelector('#sbar').getBoundingClientRect().right - c.getBoundingClientRect().right), tip: c?.title }; })(document.querySelector('#sbar .clock'))`);

  ctx.assert.ok(
    out.clock.now.includes(out.clock.text) &&
      /^([01]\d|2[0-3]):\d\d$/.test(out.clock.text) &&
      out.clock.last &&
      out.clock.gap < 8 &&
      out.clock.tip,
    `the clock at the far right: ${JSON.stringify(out.clock)}`,
  );

  // no state chips there since 2026-10-11, later: the lanes' heads fold the list (scripts/scenarios/lanes.mjs)
  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#sbar .fchip').length`),
    0,
    'no state chips in the bar',
  );

  // the connection's fish is Home (2026-12-16; About until then)
  await ctx.evaluate(`document.querySelector('#rail .rlogo').click()`);

  await ctx.waitFor(
    `document.querySelector('#home') && document.querySelector('#rail .rlogo').classList.contains('on')`,
    {
      what: 'home from the rail’s fish',
    },
  );

  ctx.assert.ok(
    out.rest.segs.at(-2) === 'week93%Fable42%',
    `the plan usage, a meter for the week and one for Fable's own week, each named (2026-12-14), before the clock: ${out.rest.segs.at(-2)}`,
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#sbar .us .m i').style.getPropertyValue('--u')`),
    'var(--needs)',
    'red from 90',
  );

  await ctx.evaluate(`document.querySelector('#sbar .us').click()`);

  await ctx.waitFor(`document.querySelectorAll('#sbar .sbpanel .uw').length === 2`, {
    what: 'the usage panel over the board',
  });

  await ctx.shot('1-usage', { x: 700, y: 640, width: 1000, height: 360 });

  // the keys (2026-12-14): in the panel as it opens, its button saying so; Esc puts it away, the keys back on its button
  const keys = () =>
    ctx
      .evaluate(
        `JSON.stringify({ panel: !!document.querySelector('#sbar .sbpanel'), in: !!document.activeElement?.matches('#sbPanel > .sbpanel[role="dialog"]'), onButton: !!document.activeElement?.matches('#sbar .us'), expanded: document.querySelector('#sbar .us').getAttribute('aria-expanded') })`,
      )
      .then(JSON.parse);

  ctx.assert.deepEqual(
    await keys(),
    { panel: true, in: true, onButton: false, expanded: 'true' },
    'the keys in the panel, its button saying it is open',
  );

  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`!document.querySelector('#sbar .sbpanel')`, { what: 'Esc puts it away' });

  ctx.assert.deepEqual(
    await keys(),
    { panel: false, in: false, onButton: true, expanded: 'false' },
    'the keys back on its button',
  );

  // …and from the launcher, its row Plan usage
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
  await ctx.fill('#pickq', '>plan usage');

  await ctx.waitFor(`document.querySelector('#picklist .pkrow.sel .n')?.textContent.startsWith('Plan usage')`, {
    what: 'its row first',
  });

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`!document.querySelector('#pick').open && !!document.querySelector('#sbar .sbpanel')`, {
    what: 'the panel from the launcher',
  });

  ctx.assert.equal((await keys()).in, true, 'the keys in it');
  await ctx.evaluate(`document.querySelector('#slist').click()`);

  ctx.assert.equal(
    await ctx.evaluate(`!!document.querySelector('#sbar .sbpanel')`),
    false,
    'a click elsewhere puts them away',
  );

  // CPU and memory from the start (2026-10-09), Claude's memory a box in the settings away: the server's numbers
  ctx.assert.deepEqual(await ctx.peix('prefs().barStats'), ['cpu', 'mem'], 'CPU and memory on by default');
  // as pies since 2026-10-11, later: the label, a round pie of what is spent, the percent
  await ctx.waitFor(`document.querySelectorAll('#sbar .m i').length >= 2`, { what: 'the pies', timeout: 8000 });

  out.pie = await ctx.evaluate(
    `(i => ({ w: i.offsetWidth, h: i.offsetHeight, round: getComputedStyle(i).borderRadius, bg: getComputedStyle(i).backgroundImage.slice(0, 14) }))(document.querySelector('#sbar .m i'))`,
  );

  ctx.assert.deepEqual(out.pie, { w: 12, h: 12, round: '50%', bg: 'conic-gradient' }, 'a pie, not a bar');

  await ctx.waitFor(
    `/CPU\\s*\\d+%/.test(document.querySelector('#sbar').textContent) && /RAM\\s*\\d+%/.test(document.querySelector('#sbar').textContent)`,
    { timeout: 8000, what: 'CPU and memory in the bar' },
  );

  await ctx.evaluate(`document.querySelector('#sbarStats [data-stat="claude"]').click()`);

  await ctx.waitFor(
    `/CPU\\s*\\d+%/.test(document.querySelector('#sbar').textContent) && /RAM\\s*\\d+%/.test(document.querySelector('#sbar').textContent) && /Claude\\s*\\d+ MB/.test(document.querySelector('#sbar').textContent)`,
    { timeout: 8000, what: 'the machine numbers' },
  );

  ctx.assert.deepEqual(await ctx.peix('prefs().barStats'), ['cpu', 'mem', 'claude']);

  // a right-click on the bar (2026-10-16): what else it says, ticked — one clicked comes off, the settings' box with it —
  // and Status bar settings…, Settings open at that row
  const menu = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].map(b => (b.getAttribute('role') === 'menuitemcheckbox' ? (b.getAttribute('aria-checked') === 'true' ? '✓ ' : '· ') : '') + b.textContent)`,
    );

  const rightClick = () =>
    ctx.evaluate(
      `(r => document.querySelector('#sbRight').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 })))(document.querySelector('#sbRight').getBoundingClientRect())`,
    );

  await rightClick();
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: "the bar's menu" });
  out.barMenu = await menu();

  ctx.assert.deepEqual(out.barMenu, [
    '✓ CPU',
    '✓ Memory',
    '✓ Claude’s memory',
    '✓ Ronaldo’s goat',
    'Go fishing, 25 minQuestions still ring, the rest waits',
    'Status bar settings…',
  ]);

  await ctx.settle();
  await ctx.shot('3-right-click', { x: 900, y: 700, width: 800, height: 300 });
  await ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].find(b => /Claude/.test(b.textContent)).click()`);

  ctx.assert.deepEqual(
    [
      await ctx.peix('prefs().barStats'),
      await ctx.evaluate(`document.querySelector('#sbarStats [data-stat="claude"]').checked`),
    ],
    [['cpu', 'mem'], false],
    'off, here and in Settings',
  );

  await ctx.waitFor(`!/Claude\\s*\\d+ MB/.test(document.querySelector('#sbar').textContent)`, {
    what: "Claude's memory gone from the bar",
  });

  await rightClick();
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: "the bar's menu again" });

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(b => /Status bar settings/.test(b.textContent)).click()`,
  );

  await ctx.waitFor(
    `document.querySelector('#settings').open && document.querySelector('#spTitle').textContent === 'Appearance' && document.querySelector('#sbarStats').classList.contains('sflash')`,
    { what: "Settings at the bar's row" },
  );

  await ctx.evaluate(`document.querySelector('#settings').close()`);

  // …and the launcher's switches, as every right-click action (2026-12-14)
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
  await ctx.fill('#pickq', '>memory in the status bar');

  await ctx.waitFor(`document.querySelector('#picklist .pkrow.sel .n')?.textContent === 'Memory in the status bar'`, {
    what: 'its switch first',
  });

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`!/RAM/.test(document.querySelector('#sbRight').textContent)`, { what: 'memory off the bar' });

  ctx.assert.deepEqual(
    [
      await ctx.peix('prefs().barStats'),
      await ctx.evaluate(`document.querySelector('#sbarStats [data-stat="mem"]').checked`),
    ],
    [['cpu'], false],
    'off, and in Settings',
  );

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`/RAM/.test(document.querySelector('#sbRight').textContent)`, {
    what: 'and on again, the menu stays',
  });

  await ctx.evaluate(`document.querySelector('#pick').close()`);

  // quiet meters (2026-12-14): CPU's and memory's tag and pie, the figure only from 80 % up and under the pointer — the
  // server's numbers stood in for from here, so they hold still
  await ctx.evaluate(
    `(() => { window.__stats = { cpu: 23, mem: { used: 76, total: 100 } }; const real = window.fetch; window.fetch = (u, o) => String(u).includes('/api/stats') ? Promise.resolve(new Response(JSON.stringify(window.__stats), { status: 200, headers: { 'content-type': 'application/json' } })) : real(u, o); })()`,
  );

  const figures = () =>
    ctx
      .evaluate(
        `JSON.stringify([...document.querySelectorAll('#sbRight .m')].filter(m => /^(CPU|RAM)/.test(m.firstChild.textContent)).map(m => [m.firstChild.textContent, getComputedStyle(m.querySelector('b')).display === 'none' ? null : m.querySelector('b').textContent]))`,
      )
      .then(JSON.parse);

  await ctx.waitFor(
    `document.querySelectorAll('#sbRight .m.q').length === 2 && [...document.querySelectorAll('#sbRight .m.q b')].map(b => b.textContent).join() === '23%,76%'`,
    { what: 'two quiet meters', timeout: 8000 },
  );

  await ctx.settle();
  out.quiet = await figures();

  ctx.assert.deepEqual(
    out.quiet,
    [
      ['CPU', null],
      ['RAM', null],
    ],
    'tag and pie, no figure, under 80 %',
  );

  const at = await ctx
    .evaluate(
      `JSON.stringify((r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))([...document.querySelectorAll('#sbRight .m')].find(m => m.firstChild.textContent === 'CPU').getBoundingClientRect()))`,
    )
    .then(JSON.parse);

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
  await ctx.waitFor(`!!document.querySelector('#sbRight .m.q:hover')`, { what: 'the pointer on CPU' });

  ctx.assert.deepEqual(
    await figures(),
    [
      ['CPU', '23%'],
      ['RAM', null],
    ],
    'its figure under the pointer',
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
  await ctx.evaluate(`document.querySelector('#sbAwake').focus()`);
  await ctx.evaluate(`window.__stats = { cpu: 85, mem: { used: 76, total: 100 } }`);

  await ctx.waitFor(`document.querySelectorAll('#sbRight .m.q').length === 1`, {
    what: 'CPU past 80 %',
    timeout: 8000,
  });

  ctx.assert.equal(await ctx.evaluate(`document.activeElement.id`), 'sbAwake', 'a new figure leaves the cup its keys');

  await ctx.settle();

  ctx.assert.deepEqual(
    await figures(),
    [
      ['CPU', '85%'],
      ['RAM', null],
    ],
    'from 80 % its figure shows',
  );

  await ctx.shot('4-meters', {
    ...(await ctx
      .evaluate(
        `JSON.stringify((r => ({ x: r.right - 800, y: r.top - 10, width: 800, height: r.height + 20 }))(document.querySelector('#sbar').getBoundingClientRect()))`,
      )
      .then(JSON.parse)),
  });

  // the Mac kept awake says so here too (its three: keep-awake.mjs), and one of them lets it sleep
  await ctx.server.api('api/awake', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ awake: true }),
  });

  await ctx.waitFor(`document.querySelector('#sbAwake')?.textContent === 'awake'`, { what: 'awake in the bar' });
  await ctx.shot('2-full', { x: 0, y: 860, width: 1700, height: 140 });
  await ctx.evaluate(`document.querySelector('#sbAwake').click()`);
  await ctx.waitFor(`!!document.querySelector('#sbPanel .awp [data-awake="sleep"]')`, { what: 'its three' });
  await ctx.evaluate(`document.querySelector('#sbPanel .awp [data-awake="sleep"]').click()`);

  await ctx.waitFor(`document.querySelector('#sbAwake')?.classList.contains('sleep')`, {
    what: 'sleeps as usual from the bar',
  });

  ctx.assert.equal((await ctx.server.api('api/awake')).body.awake, false);

  // what you decide can't be written: a reload, and its save once it can be
  chmodSync(ctx.server.dir, 0o500);

  try {
    await ctx.server.api('api/pins', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pins: ['/acme/widgets'] }),
    });

    await ctx.waitFor(`!!document.querySelector('#sbar .unsaved')`, { what: 'the bar saying nothing is saved' });
    await ctx.reload();
    await ctx.waitFor(`!!document.querySelector('#sbar .unsaved')`, { what: 'the bar saying so on a page just come' });

    out.unsaved = await ctx.evaluate(
      `(seg => ({ says: seg.textContent, tip: seg.dataset.tip ?? seg.title }))(document.querySelector('#sbar .unsaved'))`,
    );

    ctx.assert.equal(out.unsaved.says, '!not saving: its folder can’t be written');
    await ctx.shot('5-unsaved', { x: 700, y: 960, width: 1000, height: 40 });
  } finally {
    chmodSync(ctx.server.dir, 0o700);
  }

  await ctx.waitFor(`!document.querySelector('#sbar .unsaved')`, { what: 'the bar quiet once it was saved' });
  return out;
}
