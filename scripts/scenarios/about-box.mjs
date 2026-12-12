// The About box (2026-09-27; drawn anew 2026-12-12) and the fish that opens it. Under the board's own theme, the status
// bar's fish: the box up and modal, its sea moving only while it is up, the version and the link as pills, the counts
// run up to the board's own, every fact by its name, a path copied by a click. Under Graphite the status bar has no
// fish: the rail's, on top, is the box and the link — amber, belly-up and saying so while the stream is down, itself
// again once it is back.
export const meta = { server: true, fixture: 'auto' };

const BOX = `(d => ({
  modal: d.matches(':modal'),
  pills: [...d.querySelectorAll('.apill')].map(pill => pill.textContent.trim()),
  counts: Object.fromEntries([...d.querySelectorAll('.anums > div')].map(n => [n.querySelector('span').textContent, Number(n.querySelector('b').textContent)])),
  facts: [...d.querySelectorAll('.afacts dt')].map(dt => dt.textContent.trim()),
  reads: d.querySelector('.afacts > div:nth-child(3) dd').textContent,
  moving: d.getAnimations({ subtree: true }).filter(anim => anim.effect.getComputedTiming().iterations === Infinity).length,
}))(document.querySelector('#about'))`;

const STILL = `document.getAnimations().filter(anim => anim.effect?.target?.closest?.('#about') && anim.effect.getComputedTiming().iterations === Infinity).length`;

export default async function (ctx) {
  const out = {};

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 2`, { what: "the fixture's two chats" });

  // ---- the board's own theme: the status bar's fish ----
  await ctx.evaluate(`document.querySelector('#sbar .conn').click()`);
  await ctx.waitFor(`document.querySelector('#about').open`, { what: 'About' });

  await ctx.waitFor(`[...document.querySelectorAll('#about .anums b')].every(b => b.textContent === b.dataset.n)`, {
    what: 'the counts at their number',
  });

  out.box = await ctx.evaluate(BOX);

  out.board = await ctx.evaluate(
    `({ live: window.peix.sessions().filter(s => s.alive).length, version: window.peix.state().update?.version || '' })`,
  );

  ctx.assert.equal(out.box.modal, true, 'modal');
  ctx.assert.match(out.box.pills[0], /^version \d+\.\d+\.\d+/, `the version: ${out.box.pills[0]}`);
  ctx.assert.equal(out.box.pills[1], 'connected', 'and the link');
  ctx.assert.equal(out.box.counts.live, out.board.live, `the live chats counted: ${JSON.stringify(out.box.counts)}`);
  ctx.assert.deepEqual(out.box.facts, ['code', 'server', 'reads', 'setup', 'state']);
  ctx.assert.match(out.box.reads, /writes nothing there/, 'what it reads, and that it writes nothing there');
  ctx.assert.ok(out.box.moving >= 10, `its sea moves while it is up: ${out.box.moving}`);

  await ctx.shot(
    'about',
    await ctx.evaluate(
      `(r => ({ x: r.left - 20, y: r.top - 20, width: r.width + 40, height: r.height + 40, scale: 2 }))(document.querySelector('#about').getBoundingClientRect())`,
    ),
  );

  // a path, clicked, is copied, and said so
  await ctx.evaluate(
    `window.__clip = []; navigator.clipboard.writeText = text => { window.__clip.push(text); return Promise.resolve(); }; document.querySelector('#about .afacts > div:nth-child(4) .apath').click()`,
  );

  await ctx.waitFor(`window.__clip.length === 1 && document.querySelector('#about .note')?.textContent === 'Copied'`, {
    what: 'the setup path copied',
  });

  out.copied = await ctx.evaluate(`window.__clip[0]`);
  ctx.assert.match(out.copied, /config\.json$/, `the setup's path: ${out.copied}`);

  await ctx.evaluate(`document.querySelector('#about').close()`);
  await ctx.settle();
  ctx.assert.equal(await ctx.evaluate(STILL), 0, 'shut, nothing of it runs');

  // ---- Graphite: no fish in the status bar, the rail's is the box and the link ----
  await ctx.evaluate(
    `(k => localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), theme: 'graphite' })))('peixairada-prefs')`,
  );

  await ctx.reload();
  await ctx.waitFor(`document.documentElement.dataset.skin?.startsWith('graphite')`, { what: 'Graphite worn' });

  const fish = () =>
    ctx.evaluate(
      `(f => ({ link: f.dataset.link, said: f.dataset.tip ?? f.title, flipped: getComputedStyle(f.querySelector('svg')).scale, bar: getComputedStyle(document.querySelector('#sbar .seg.conn')).display }))(document.querySelector('#rail .rlogo'))`,
    );

  out.on = await fish();
  ctx.assert.equal(out.on.bar, 'none', "the status bar's fish is out");
  ctx.assert.equal(out.on.link, 'on');
  ctx.assert.match(out.on.said, /^peixAIrada — about the board; connected/, `its name: ${out.on.said}`);

  await ctx.evaluate(`document.querySelector('#rail .rlogo').click()`);
  await ctx.waitFor(`document.querySelector('#about').open`, { what: 'About from the rail' });
  await ctx.evaluate(`document.querySelector('#about').close()`);
  await ctx.settle();

  // the stream down: the rail's fish goes amber and turns belly-up, and says it; back, it is itself again (a test
  // server is back in a few hundred ms: the turn is caught on its way)
  const restarting = ctx.server.restart();

  out.off = await ctx.waitFor(
    `(f => f.dataset.link === 'off' && Number(getComputedStyle(f.querySelector('svg')).scale.split(' ')[1]) < 0 && (f.dataset.tip ?? f.title))(document.querySelector('#rail .rlogo'))`,
    { what: 'the stream down: the fish turning belly-up', timeout: 10_000, every: 30 },
  );

  ctx.assert.match(String(out.off), /not answering, reconnecting$/);
  await restarting;

  await ctx.waitFor(`document.querySelector('#rail .rlogo').dataset.link === 'on'`, {
    what: 'the stream back',
    timeout: 15_000,
  });

  return out;
}
