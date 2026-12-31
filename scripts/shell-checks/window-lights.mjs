// A window's lights on the board's own top row (2026-11-27), in the real shell: the title bar clear and its title hidden,
// the board from the window's top, the bar's own lights hidden and the drawn three where the page keeps room for them —
// at its x, level with the toolbar's row, its width the page's room — after a resize, at another zoom, and in the same
// spot with every place open, the list shown and hidden, nothing of the page's under them (2026-12-23: PRs, Loops, Skills
// and the plugins' places had their titles there); seen in the window's pixels; a press on the row reaching the board,
// never the bar. Lit while the window is the main one, grey once it is not. Filled, none on the row and no room kept: the
// fill's lights come down with the menu bar, as they did. And where a window goes that is not whole on any screen. In
// macOS's full screen, the bar's own lights have a ground under them (2026-12-24): nothing of the page's shows through.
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

  // Every place, the list shown and hidden: one spot, and nothing of the page's under it.
  const plugin = `window.__admin ||= window.peix.ext.register('admin', { places: [{ id: 'home', title: 'Databases', area: 'main', icon: '', open: el => { el.innerHTML = '<div style="padding: 10px 16px 10px calc(16px + var(--lights-room, 0px))"><b>Databases</b></div>'; } }] })`;

  const shown = sel => `!!document.querySelector(${JSON.stringify(sel)})?.checkVisibility()`;

  const places = {
    chat: { on: shown('#shead h2 .t') },
    home: { key: 'Digit0', on: shown('#home') },
    prs: { key: 'KeyY', on: shown('.pptop') },
    loops: { open: 'peix.loops(); return true', shut: 'peix.loops(); return true', on: shown('#lphd') },
    skills: { key: 'KeyA', on: shown('#skhd') },
    space: { key: 'KeyX', on: shown('#space .sphd') },
    plugin: { open: `${plugin}; window.__admin.openPlace('home'); return true`, on: shown('#xmain b') },
  };

  const met = () =>
    ctx.js(`const { w, h, at } = peix.state().lights, box = { x: at.x, r: at.x + w + 8, y: at.y - h / 2, b: at.y + h / 2 }, met = [];
      const meets = r => r.width && r.height && r.left < box.r && r.right > box.x && r.top < box.b && r.bottom > box.y;
      for (const el of document.querySelectorAll('main *')) {
        if (!el.checkVisibility()) continue;
        if (el.matches('button, a, input, select, svg') && meets(el.getBoundingClientRect())) met.push(el.id || el.getAttribute('class') || el.tagName);
        for (const node of el.childNodes) {
          if (node.nodeType !== 3 || !node.data.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          if ([...range.getClientRects()].some(meets)) met.push(node.data.trim());
        }
      }
      return met`);

  for (const list of ['the list shown', 'the list hidden']) {
    if (list === 'the list hidden') await ctx.key('KeyB');

    for (const [name, { key, open, shut = 'window.__admin.closePlace(); return true', on }] of Object.entries(places)) {
      if (key) await ctx.key(key);
      if (open) await ctx.js(open);
      await ctx.until(on, `${name}, ${list}`);
      await ctx.settle();
      ctx.assert.deepEqual(await met(), [], `${name}, ${list}: nothing of the page's under them`);
      ctx.assert.deepEqual((await ctx.win()).lights.drawn, win.lights.drawn, `${name}, ${list}: the same spot`);
      await ctx.shot(`${name}, ${list}`.replaceAll(/,? /g, '-'));
      if (open) await ctx.js(shut);
      else if (key && key !== 'Digit0') await ctx.key(key);
      await ctx.openChat(plain.id);
    }
  }

  await ctx.key('KeyB');

  // Main or not: a panel can take the keys, so it is the main window's coming and going that tells.
  const red = async () => {
    const [left, top, , size] = (await ctx.win()).lights.drawn;

    await ctx.shot('main');
    const across = await ctx.ask('runs', { down: false, at: top + size / 2 });

    return across.find(run => run.at <= left + size / 2 && left + size / 2 < run.at + run.len)?.c;
  };

  /** Red lit or grey, once the window has drawn it. */
  const drawnLit = async want => {
    for (let tries = 0; ; tries++) {
      const ink = await red();
      const lit = !!ink && ink[0] - ink[2] > 100;

      if (lit === want || tries > 20) return lit;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  };

  ctx.assert.equal(await drawnLit(false), false, 'behind: grey');
  await ctx.ask('main', { on: true });
  ctx.assert.equal(await drawnLit(true), true, 'the main window: lit');
  await ctx.ask('main', { on: false });
  ctx.assert.equal(await drawnLit(false), false, 'no longer the main one: grey again');

  // A window out of full screen, whole on a screen there is: [frame, the screens' visible rooms] and where it goes.
  const laptop = [0, 0, 1670, 1084];
  const big = [0, 0, 2502, 1410];
  const beside = [2560, 0, 1920, 1055];

  for (const [what, frame, rooms, want] of [
    ['whole already, left alone', [100, 100, 1200, 800], [big], [100, 100, 1200, 800]],
    ["a laptop's, low on a big screen", [890, -101, 1670, 1084], [big], [832, 0, 1670, 1084]],
    ['from a screen that is gone', [2600, 300, 1200, 800], [laptop], [470, 284, 1200, 800]],
    ['wider than the screen there is', [0, 0, 2502, 1410], [laptop], laptop],
    ['over two screens, most on the second', [2400, 100, 1200, 800], [big, beside], [2560, 100, 1200, 800]],
  ]) {
    ctx.assert.deepEqual(await ctx.ask('whole', { frame, rooms }), want, `a window ${what}`);
  }

  // macOS's full screen, as AppKit tells of it: the page and the lights at the start of each way, not at its end.
  await ctx.ask('space', { step: 'willEnter' });
  await ctx.until(`peix.state().lights === null`, 'on the way in: no room kept');
  const going = await ctx.win();

  ctx.assert.ok(!going.lights.drawn && going.lights.close && !going.barClear, "on the way in: the bar's own lights");
  await ctx.ask('space', { step: 'didEnter' });

  // Its bar comes down over the page's top row, here in its place all along: past its title, one colour to its other end.
  const { w: across, ground, lights: bar } = await ctx.win();
  const want = [0, 2, 4].map(start => parseInt(ground.slice(start, start + 2), 16));

  /** What the bar shows to the right of the lights, through the top of the page's row, once the window has drawn it: 24 down
   *  is in the bar on macOS 15 too, where it is 28 tall and not 32 (2026-12-31), and under a title in its middle. */
  const barShows = async () => {
    await ctx.shot('in-full-screen');
    const runs = await ctx.ask('runs', { down: false, at: 24 });

    return runs.filter(run => run.at + run.len > 260 && run.at < across - 20);
  };

  let shows = await barShows();

  for (let tries = 0; shows.length > 1 && tries < 20; tries++) {
    await new Promise(resolve => setTimeout(resolve, 50));
    shows = await barShows();
  }

  ctx.assert.ok(
    shows.length === 1 && shows[0].c.every((value, index) => Math.abs(value - want[index]) <= 6),
    `in it: nothing of the page's through the bar: ${JSON.stringify(shows)}`,
  );

  ctx.assert.equal(bar.ground, ground, "in it: the window's ground under the bar's lights");

  await ctx.ask('space', { step: 'willExit' });
  ctx.assert.ok(!(await ctx.win()).lights.ground, "on the way out: the bar's ground gone");
  await ctx.until(`!!peix.state().lights`, 'on the way out: room kept again');
  await placed('on the way out');
  await ctx.ask('space', { step: 'didExit' });
  await placed('out of it');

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
