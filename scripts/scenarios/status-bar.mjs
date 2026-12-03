// The status bar (2026-10-09, the design studies' F — Orca's; always there since 2026-10-14): the machine at the
// window's foot. What this checks: it is under the board, saying the connection (the fish alone, its colour the state,
// 2026-10-27) and the chats; the search and the
// filter are in it, far left, and work from there; the plan usage is its meters (a plan with a model's own week, 2026-12-03; the glyph else) and a click shows its
// panel; the
// connection opens the About box; CPU and memory are in it from the start and the settings add Claude's memory, asked of
// the server. The faces in its middle are people-row.mjs's, keeping the Mac awake keep-awake.mjs's.
export const meta = { server: true, fixture: 'auto' };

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
    segs: [...b.querySelectorAll('#sbLeft .seg, #sbRight .seg:not(#sbAwake):not(#sbLid)')].map(s => s.textContent.trim().replace(/\\s+/g, ' ')), 
    find: document.querySelector('#filters').parentElement.id, faces: document.querySelector('#people').parentElement.id }))(document.querySelector('#sbar')))`,
      )
      .then(JSON.parse);

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: USAGE });
  await ctx.reload();

  await ctx.waitFor(`document.querySelectorAll('#sbar .us .m').length === 2`, {
    what: 'the bar with the usage in it',
  });

  out.rest = await look();

  ctx.assert.deepEqual(
    [out.rest.hidden, out.rest.bottom, out.rest.mainBottom],
    [false, 0, 0],
    `at the window's foot, flush under the board (the tiles' 8 px gap round it until 2026-11-01): ${JSON.stringify(out.rest)}`,
  );

  ctx.assert.equal(out.rest.segs[0], 'connected', 'the connection said, out of sight');

  // …by the fish alone (2026-10-27): no word beside it, its colour the state's — green on the stream, amber trying again,
  // red turned away (the classes the bar's draw sets, read at once) — the bar's own, which the frame may lift (2026-11-01)
  out.fish = await ctx
    .evaluate(
      `(b => { const fill = () => getComputedStyle(b.querySelector('.logo .fishg g')).fill, on = fill(); b.classList.add('off'); const trying = fill(); b.classList.add('lost'); const lost = fill(); b.classList.remove('off', 'lost');
    const css = v => { const d = document.createElement('i'); d.style.color = 'var(' + v + ')'; b.append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
    return JSON.stringify({ shown: [...b.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim(), said: b.querySelector('.vh')?.textContent, w: Math.round(b.getBoundingClientRect().width), on, trying, lost, want: [css('--idle'), css('--working'), css('--needs')] }); })(document.querySelector('#sbar .conn'))`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    [out.fish.shown, out.fish.said],
    ['', 'connected'],
    `no word beside the fish: ${JSON.stringify(out.fish)}`,
  );

  ctx.assert.ok(out.fish.w <= 36, `the fish's width alone: ${out.fish.w}`);
  ctx.assert.deepEqual([out.fish.on, out.fish.trying, out.fish.lost], out.fish.want, 'green, amber, red');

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

  ctx.assert.deepEqual([out.rest.find, out.rest.faces], ['sbFind', 'sbPeople'], 'the search and the faces in the bar');

  ctx.assert.ok(
    await ctx.evaluate(
      `document.querySelector('#sbFind').getBoundingClientRect().left - document.querySelector('#sbar').getBoundingClientRect().left < 12`,
    ),
    'far left',
  );

  // the search works from there: the magnifier opens the box, a query narrows the list, Esc puts it away
  const cards = () => ctx.evaluate(`document.querySelectorAll('#slist > .card').length`);
  const all = await cards();

  await ctx.evaluate(`document.querySelector('#qBtn').click()`);
  await ctx.fill('#q', 'plain chat');

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length < ${all}`, {
    what: 'the list narrowed from the bar',
  });

  await ctx.evaluate(
    `document.querySelector('#q').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
  );

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === ${all}`, { what: 'every card again' });

  // no state chips there since 2026-10-11, later: the lanes' heads fold the list (scripts/scenarios/lanes.mjs)
  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#sbar .fchip').length`),
    0,
    'no state chips in the bar',
  );

  // the connection opens the About box
  await ctx.evaluate(`document.querySelector('#sbar .conn').click()`);
  await ctx.waitFor(`document.querySelector('#about').open`, { what: 'the About box from the bar' });
  await ctx.evaluate(`document.querySelector('#about').close()`);

  ctx.assert.ok(
    out.rest.segs.at(-2) === 'W!93%F42%',
    `the plan usage, a meter for the week and one for Fable's own week (2026-12-03), before the clock: ${out.rest.segs.at(-2)}`,
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#sbar .us .m i').style.getPropertyValue('--u')`),
    'var(--ink)',
    'the ink from 90: red is for asking',
  );

  await ctx.evaluate(`document.querySelector('#sbar .us').click()`);

  await ctx.waitFor(`document.querySelectorAll('#sbar .sbpanel .uw').length === 2`, {
    what: 'the usage panel over the board',
  });

  await ctx.shot('1-usage', { x: 700, y: 640, width: 1000, height: 360 });
  await ctx.evaluate(`document.querySelector('#slist').click()`);

  ctx.assert.equal(
    await ctx.evaluate(`!!document.querySelector('#sbar .sbpanel')`),
    false,
    'a click elsewhere puts them away',
  );

  // CPU and memory from the start (2026-10-09), Claude's memory a box in the settings away: the server's numbers
  ctx.assert.deepEqual(await ctx.peix('prefs().barStats'), ['cpu', 'mem'], 'CPU and memory on by default');
  // as pies since 2026-10-11, later: the label, a round pie of what is spent, the percent
  await ctx.waitFor(`document.querySelectorAll('#sbar .m i').length >= 2`, { what: 'the pies', timeout: 8000 }); // CPU and memory: the plan usage is its glyph (2026-11-29)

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

  // the Mac kept awake says so here too (its own buttons: keep-awake.mjs), and a click there lets it sleep
  await ctx.server.api('api/awake', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ awake: true }),
  });

  await ctx.waitFor(`document.querySelector('#sbAwake')?.textContent === 'awake'`, { what: 'awake in the bar' });
  await ctx.shot('2-full', { x: 0, y: 860, width: 1700, height: 140 });
  await ctx.evaluate(`document.querySelector('#sbAwake').click()`);

  await ctx.waitFor(`document.querySelector('#sbAwake')?.classList.contains('off')`, {
    what: 'awake off from the bar',
  });

  ctx.assert.equal((await ctx.server.api('api/awake')).body.awake, false);
  return out;
}
