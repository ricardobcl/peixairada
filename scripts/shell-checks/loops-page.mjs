// A page opened from Loops (2026-12-16): a thing's PR on a tab of the loop's column, under its strip and over the place
// the page keeps for it, by the window's pixels. Esc gives the loop's page back and the page goes down; its tab brings
// it up again; ⌘W closes it, and the shell lets go of it; Loops left, nothing of it stays over the chat.
import { inkOf, pagePlaced, paintStrips } from '../../lib/paneplace.mjs';

export const meta = {};

const BLUE = '0000ff';

export default async function (ctx) {
  await ctx.board();
  await ctx.ask('going', { after: 2 });
  await paintStrips(ctx);
  await ctx.evaluate('window.peix.loops()');
  await ctx.until(`document.querySelector('#main').classList.contains('loops')`, 'Loops up');
  const url = ctx.solid(BLUE);
  const key = await ctx.js(`return peix.loopPage(${JSON.stringify(url)})`);

  ctx.assert.equal(key, `lp:${url}`, 'the page in front, on its tab');

  const up = async want => {
    const t0 = Date.now();

    while (!!(await ctx.win()).panes[key]?.up !== want && Date.now() - t0 < 10_000) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    return !!(await ctx.win()).panes[key]?.up;
  };

  ctx.assert.equal(await up(true), true, 'the page up');
  let verdict;
  let win;

  for (const t0 = Date.now(); ;) {
    win = await ctx.win();

    const layout = await ctx.js(
      `const q = s => { const r = document.querySelector(s).getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }; return { strip: q('#lptabs'), body: q('#lpweb') }`,
    );

    await ctx.ask('shot');
    const down = await ctx.ask('runs', { down: true, at: (layout.body.left + layout.body.width / 2) * win.zoom });
    const ink = inkOf(BLUE);

    const mid = down
      .filter(run => run.c.every((channel, at) => Math.abs(channel - ink[at]) <= 24))
      .sort((left, right) => right.len - left.len)[0];

    const across = mid ? await ctx.ask('runs', { down: false, at: mid.at + mid.len / 2 }) : [];

    verdict = pagePlaced({ down, across, strip: layout.strip, body: layout.body, zoom: win.zoom, ink });
    if (verdict.ok || Date.now() - t0 > 8000) break;
    await new Promise(resolve => setTimeout(resolve, 150));
  }

  const shot = await ctx.shot('loops-page');

  ctx.assert.ok(
    verdict.ok,
    `the page under Loops' strip: ${verdict.problems.join('; ')} (${JSON.stringify(verdict.seen)}) ${shot}`,
  );

  ctx.assert.ok(!(ctx.aside && win.active), 'the shell set aside never came forward');

  await ctx.key('Escape', '');
  ctx.assert.equal(await up(false), false, 'esc: the page down');
  ctx.assert.equal(await ctx.js(`return !document.querySelector('#lppage').hidden`), true, "…the loop's page in front");

  await ctx.js(`document.querySelector('#lptabs [data-lptab^="lp:"]').click(); return true`);
  ctx.assert.equal(await up(true), true, 'its tab: up again');

  await ctx.key('KeyW', 'cmd');
  ctx.assert.equal(await up(false), false, '⌘W: the page goes');

  ctx.assert.equal(
    await ctx.js(`return document.querySelector('#lptabs').hidden`),
    true,
    'and its strip, the last page',
  );

  for (const t0 = Date.now(); key in (await ctx.win()).panes && Date.now() - t0 < 10_000;) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  ctx.assert.ok(
    !(key in (await ctx.win()).panes),
    'and the page itself, let go of after its minute (two seconds here)',
  );

  await ctx.js(`return peix.loopPage(${JSON.stringify(url)})`);
  ctx.assert.equal(await up(true), true, 'opened again');
  await ctx.evaluate('window.peix.loops()');
  ctx.assert.equal(await up(false), false, 'Loops left: nothing of it over the chat');

  return { seen: verdict.seen };
}
