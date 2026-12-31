// About (2026-09-27; drawn anew 2026-12-12), Settings' last pane since 2026-12-16 — a box the rail's fish opened until
// then —: its sea moving only while it is in front, the version and the link as pills, the counts run up to the
// board's own, every fact by its name, a path copied by a click; a search shows its rows alone. The rail's fish is
// Home and the link: lit at home, named by what wants you, amber, belly-up and saying so while the stream is down,
// itself again once it is back. The status bar has no fish (2026-12-13).
export const meta = { server: true, fixture: 'auto' };

const BOX = `(d => ({
  modal: d.closest('dialog').matches(':modal'),
  tab: document.querySelector('#stAbout').getAttribute('aria-selected'),
  title: document.querySelector('#spTitle').textContent,
  pills: [...d.querySelectorAll('.apill')].map(pill => pill.textContent.trim()),
  counts: Object.fromEntries([...d.querySelectorAll('.anums > div')].map(n => [n.querySelector('span').textContent, Number(n.querySelector('b').textContent)])),
  facts: [...d.querySelectorAll('.afacts dt')].map(dt => dt.textContent.trim()),
  reads: d.querySelector('.afacts > div:nth-child(3) dd').textContent,
  rows: [...document.querySelectorAll('#spAbout .srow b')].map(b => b.textContent),
  moving: d.getAnimations({ subtree: true }).filter(anim => anim.effect.getComputedTiming().iterations === Infinity).length,
}))(document.querySelector('#about'))`;

const MOVING = `document.getAnimations().filter(anim => anim.effect?.target?.closest?.('#about') && anim.effect.getComputedTiming().iterations === Infinity).length`;

const settingsOn = tab =>
  `document.querySelector('#settings').open && !document.querySelector('#sp${tab}').hidden && document.querySelector('#st${tab}').getAttribute('aria-selected') === 'true'`;

export default async function (ctx) {
  const out = {};

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 2`, { what: "the fixture's two chats" });

  // ---- Settings' last pane ----
  await ctx.evaluate(`document.querySelector('#rail [data-code="Comma"]').click()`);
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('.stabs [data-tab]:last-child').id`), 'stAbout', 'last');
  await ctx.evaluate(`document.querySelector('#stAbout').click()`);
  await ctx.waitFor(settingsOn('About'), { what: 'About' });

  await ctx.waitFor(`[...document.querySelectorAll('#about .anums b')].every(b => b.textContent === b.dataset.n)`, {
    what: 'the counts at their number',
  });

  await ctx.settle(); // its parts risen
  out.box = await ctx.evaluate(BOX);

  out.board = await ctx.evaluate(
    `({ live: window.peix.sessions().filter(s => s.alive).length, version: window.peix.state().update?.version || '' })`,
  );

  ctx.assert.equal(out.box.modal, true, 'in the settings, a modal dialog');
  ctx.assert.deepEqual([out.box.tab, out.box.title], ['true', 'About'], 'its tab lit, its name atop');
  ctx.assert.match(out.box.pills[0], /^version \d+\.\d+\.\d+/, `the version: ${out.box.pills[0]}`);
  ctx.assert.equal(out.box.pills[1], 'connected', 'and the link');
  ctx.assert.equal(out.box.counts.live, out.board.live, `the live chats counted: ${JSON.stringify(out.box.counts)}`);
  ctx.assert.deepEqual(out.box.facts, ['code', 'server', 'reads', 'setup', 'state']);

  ctx.assert.match(
    out.box.reads,
    /writes there only the skills and agents you edit/,
    'what it reads, and all it writes there',
  );

  ctx.assert.deepEqual(out.box.rows, ['Release notes', 'Something wrong?', 'Report it'], 'and its rows');

  // whose it is not (2026-12-31): the cards wear Claude's mark
  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#aboutWhose').textContent`),
    /not made or endorsed by Anthropic/,
  );

  ctx.assert.ok(out.box.moving >= 10, `its sea moves while it is in front: ${out.box.moving}`);

  await ctx.shot(
    'about',
    await ctx.evaluate(
      `(r => ({ x: r.left - 20, y: r.top - 20, width: r.width + 40, height: r.height + 40, scale: 2 }))(document.querySelector('#settings').getBoundingClientRect())`,
    ),
  );

  // a path, clicked, is copied, and said so
  await ctx.evaluate(
    `window.__clip = []; navigator.clipboard.writeText = text => { window.__clip.push(text); return Promise.resolve(); }; document.querySelector('#about .afacts > div:nth-child(4) .apath').click()`,
  );

  await ctx.waitFor(
    `window.__clip.length === 1 && document.querySelector('#settings > .note')?.textContent === 'Copied'`,
    {
      what: 'the setup path copied',
    },
  );

  out.copied = await ctx.evaluate(`window.__clip[0]`);
  ctx.assert.match(out.copied, /config\.json$/, `the setup's path: ${out.copied}`);

  // another pane in front: nothing of it runs
  await ctx.evaluate(`document.querySelector('#stGeneral').click()`);
  await ctx.settle();
  ctx.assert.equal(await ctx.evaluate(MOVING), 0, 'behind another pane, nothing of it runs');

  // a search finds its rows, without its sea
  await ctx.evaluate(
    `(q => { q.value = 'something wrong'; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#sq'))`,
  );

  out.found = await ctx.evaluate(
    `({ pane: !document.querySelector('#spAbout').hidden, sea: getComputedStyle(document.querySelector('#about')).display, rows: [...document.querySelectorAll('#spAbout .srow:not(.nomatch) b')].map(b => b.textContent), moving: ${MOVING} })`,
  );

  ctx.assert.deepEqual(
    out.found,
    { pane: true, sea: 'none', rows: ['Something wrong?'], moving: 0 },
    `found: ${JSON.stringify(out.found)}`,
  );

  await ctx.evaluate(
    `(q => { q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#sq'))`,
  );

  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.settle();
  ctx.assert.equal(await ctx.evaluate(MOVING), 0, 'shut, nothing of it runs');

  // ⌘, again: the pane last shown
  await ctx.evaluate(`document.querySelector('#rail [data-code="Comma"]').click()`);
  await ctx.waitFor(settingsOn('General'), { what: 'the settings on the pane last shown' });
  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.settle();

  // ---- the rail's fish: Home and the link; no fish in the status bar ----

  const fish = () =>
    ctx.evaluate(
      `(f => ({ link: f.dataset.link, said: f.dataset.tip ?? f.title, lit: f.classList.contains('on'), place: f.dataset.place, bar: document.querySelector('#sbar .seg.conn') }))(document.querySelector('#rail .rlogo'))`,
    );

  await ctx.openChat(ctx.fixture.chats[1].id);
  out.on = await fish();
  ctx.assert.equal(out.on.bar, null, 'the status bar has no fish of its own');
  ctx.assert.deepEqual([out.on.link, out.on.place, out.on.lit], ['on', 'home', false], 'a chat open: Chats is lit');
  ctx.assert.match(out.on.said, /^Home — (nothing wants you|\d+ wants? you) · ⌥⌘0$/, `its name: ${out.on.said}`);

  await ctx.evaluate(`document.querySelector('#rail .rlogo').click()`);

  await ctx.waitFor(
    `window.peix.state().current === null && document.querySelector('#home') && document.querySelector('#rail .rlogo').classList.contains('on')`,
    { what: 'home from the fish, the fish lit' },
  );

  await ctx.settle();

  await ctx.shot(
    'fish-home',
    await ctx.evaluate(
      `(r => ({ x: r.left, y: r.top, width: r.width, height: 120, scale: 3 }))(document.querySelector('#rail').getBoundingClientRect())`,
    ),
  );

  // the stream down: the rail's fish goes amber and turns belly-up, and says it; back, it is itself again (a test
  // server is back in a few hundred ms: the turn is caught on its way)
  const restarting = ctx.server.restart();

  out.off = await ctx.waitFor(
    `(f => f.dataset.link === 'off' && Number(getComputedStyle(f.querySelector('svg')).scale.split(' ')[1]) < 0 && (f.dataset.tip ?? f.title))(document.querySelector('#rail .rlogo'))`,
    { what: 'the stream down: the fish turning belly-up', timeout: 10_000, every: 30 },
  );

  ctx.assert.match(String(out.off), /^Home — its server is not answering, reconnecting · ⌥⌘0$/);
  await restarting;

  await ctx.waitFor(`document.querySelector('#rail .rlogo').dataset.link === 'on'`, {
    what: 'the stream back',
    timeout: 15_000,
  });

  return out;
}
