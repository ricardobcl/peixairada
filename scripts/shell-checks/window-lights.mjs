// A window's lights on the board's own top row (2026-11-27), in the real shell: the title bar clear and its title hidden,
// the board from the window's top, the bar's own lights hidden and the drawn three where the page keeps room for them —
// at its x, level with the toolbar's row, its width the page's room — after a resize, at another zoom, with the list
// hidden; seen in the window's pixels; a press on the row reaching the board, never the bar. Filled, none on the row and
// no room kept: the fill's lights come down with the menu bar, as they did.
// The page's side, in Chrome: scenarios/window-lights.mjs.
export const meta = {};

const near = (one, other) => Math.abs(one - other) <= 0.5;

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;
  const seen = {};

  /** The page's word and the window's three agreeing, and drawn: each disc's middle not the ground beside the three. */
  const placed = async label => {
    await ctx.settle();
    const at = await ctx.until(`peix.state().lights?.at`, `${label}: the page says where`);
    const win = await waitPlaced(at, label);
    const [left, top, wide, tall] = win.lights.drawn;
    const box = await ctx.js(`return peix.state().lights`);

    ctx.assert.ok(!win.lights.close && !win.lights.zoom, `${label}: the bar's own hidden`);
    ctx.assert.ok(near(box.w * win.zoom, wide) && near(box.h * win.zoom, tall), `${label}: the page keeps their size`);

    if (!win.fill) {
      ctx.assert.ok(win.barClear && !win.lights.title, `${label}: the bar clear, no title`);
      ctx.assert.equal(win.webTop, 0, `${label}: the board from the window's top`);
    }

    await ctx.shot(label.replaceAll(' ', '-'));
    const ground = await ctx.ask('runs', { down: false, at: top + tall / 2 });
    const inkAt = across => ground.find(run => run.at <= across && across < run.at + run.len)?.c;
    const beside = inkAt(left + wide + 6);
    const discs = [0, 0.5, 1].map(part => inkAt(left + tall / 2 + part * (wide - tall)));

    ctx.assert.ok(
      discs.every(ink => ink && beside && ink.some((value, index) => Math.abs(value - beside[index]) > 12)),
      `${label}: three discs drawn on the ground ${JSON.stringify(beside)}: ${JSON.stringify(discs)}`,
    );

    seen[label] = { at: [at.x, at.y], drawn: win.lights.drawn, zoom: win.zoom };
    return { win, at };
  };

  const waitPlaced = async (at, label) => {
    for (let tries = 0; ; tries++) {
      const win = await ctx.win();
      const drawn = win.lights.drawn;

      if (drawn && near(drawn[0], at.x * win.zoom) && near(drawn[1] + drawn[3] / 2, at.y * win.zoom)) return win;

      if (tries > 50) {
        throw new Error(
          `${label}: the lights not where the page wants them: ${JSON.stringify({ at, zoom: win.zoom, lights: win.lights })}`,
        );
      }

      await new Promise(resolve => setTimeout(resolve, 100));
    }
  };

  await ctx.board();
  await ctx.openChat(plain.id);
  const { win, at } = await placed('a window');

  ctx.assert.ok(win.titled && !win.fill, 'a normal window');
  ctx.assert.ok(near(win.lights.band, 2 * at.y), "a first click on the row goes through, the bar's way");

  // A press on the row goes to the board, never the bar (it would drag the window, and the row's controls go dead); on
  // a light, the light.
  const [left, top, wide, tall] = win.lights.drawn;

  ctx.assert.equal(await ctx.ask('hit', { x: 200, y: 20 }), 'BoardWebView', "the list's top row: the board's");
  ctx.assert.equal(await ctx.ask('hit', { x: win.w - 40, y: 30 }), 'BoardWebView', "the toolbar's ···: the board's");
  ctx.assert.equal(await ctx.ask('hit', { x: left + tall / 2, y: top + tall / 2 }), 'LightButton', 'red: its own');

  ctx.assert.equal(
    await ctx.ask('hit', { x: left + wide - tall / 2, y: top + tall / 2 }),
    'LightButton',
    'green: its own',
  );

  // A smaller window, and back.
  const { w: width, h: height } = win;

  await ctx.size(1100, 700);
  await placed('a smaller window');
  await ctx.size(width, height);

  // The zoom: the page's px × it.
  await ctx.zoom(1.25);
  await placed('at 125 %');
  await ctx.zoom(1);

  // The list hidden: in the toolbar's own left.
  await ctx.key('KeyB');
  await ctx.until(`document.querySelector('#main').classList.contains('lhide')`, 'the list hidden');
  const hidden = await placed('the list hidden');

  ctx.assert.ok(hidden.at.x > seen['a window'].at[0], 'moved into the toolbar');
  await ctx.key('KeyB');
  await placed('the list back');

  // Filled: none on the row, no room kept, the strip up till a hold at the top edge.
  await ctx.full();
  await ctx.until(`peix.state().lights === null`, 'the fill: no room kept');
  const filled = await ctx.win();

  ctx.assert.ok(filled.fill && !filled.lights.drawn && !filled.lights.strip, `the fill: none on the row, the strip up`);
  ctx.assert.equal(filled.lights.band, 0, 'the fill: no first click through, no drag');
  ctx.assert.equal(await ctx.ask('hit', { x: 20, y: 29 }), 'BoardWebView', "the fill: the row's corner the board's");

  // A window again: a new bar, its own hidden again.
  await ctx.full();
  await placed('a window again');
  return seen;
}
