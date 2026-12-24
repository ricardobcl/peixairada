// The title bar in macOS's own full screen (2026-11-24): there the bar slides down over the head row when the
// pointer reaches the top, so it is opaque — a clear one leaves the lights and the title over the toolbar's controls —,
// a ground of the board's own under its lights wherever AppKit has taken it (2026-12-24), its title shown, and the page
// keeps no room for the lights (2026-11-27); clear again once the window is back, the ground gone, the title hidden, the
// lights on the page's top row. Only with `npm run shell -- --space`: it takes a Space of its own for some
// seconds, as macos-full-screen.mjs does.
export const meta = { space: true };

export default async function (ctx) {
  // the window in or out, and a moment for the delegate's call after the style mask (the last sample is what's asserted)
  const settled = async (want, what) => {
    let win;

    for (const end = Date.now() + 15_000; Date.now() < end; await new Promise(resolve => setTimeout(resolve, 200))) {
      win = await ctx.win();
      if (win.full === want && win.barClear === !want && !!win.lights.ground === want) return win;
    }

    if (win?.full !== want) throw new Error(`timed out waiting for ${what}`);
    return win;
  };

  await ctx.board({ skinFollow: false, look: 'light', fullSpace: true });
  await ctx.until(`document.documentElement.dataset.theme === 'light'`, 'the light half');
  ctx.assert.ok((await ctx.win()).barClear, 'a window: the bar clear');
  await ctx.full();
  const full = await settled(true, "macOS's full screen");

  ctx.assert.ok(!full.barClear && full.lights.title, 'full screen: the bar opaque, its title shown');
  await ctx.until(`peix.state().lights === null`, 'the page keeping no room for the lights');
  ctx.assert.equal(full.ground, 'f1f0ec', "the ground still Graphite's light frame");
  ctx.assert.equal(full.lights.ground, 'f1f0ec', "the same under the bar's lights");
  await ctx.full();
  const back = await settled(false, 'a window again');

  ctx.assert.ok(back.barClear && !back.lights.title && !back.lights.ground, 'a window again: the bar clear, no title');
  await ctx.until(`!!peix.state().lights?.at`, 'the lights on the page again');
  return { full: full.barClear, back: back.barClear };
}
