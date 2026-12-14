// The window's ground (2026-11-01; a theme's bar, Flashbang's, from 2026-11-16 to 2026-12-13): the window's and WebKit's
// are Graphite's frame in the appearance worn — what shows before the page paints and under an overscroll, the two hex
// pairs in buildWindow, which must match the page's --frame. The bar is clear in a window, the board from the window's top
// under it, a page in the pane where the page put it; turning the appearance moves nothing, the page's height the same.
import { paintStrips, placer } from '../../lib/paneplace.mjs';

export const meta = {};

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;
  const placed = placer(ctx);
  const page = ctx.solid('ff00ff');

  await ctx.board({ skinFollow: false, look: 'light' });
  await ctx.until(`document.documentElement.dataset.theme === 'light'`, 'the light half');
  await paintStrips(ctx);

  const win = await ctx.win();
  const tall = await ctx.js(`return innerHeight`);

  ctx.assert.ok(win.titled && win.barClear, 'a normal window, its bar clear');

  const frame = () =>
    ctx.js(`return getComputedStyle(document.documentElement).getPropertyValue('--frame').trim().slice(1)`);

  ctx.assert.deepEqual(
    [win.ground, win.under],
    ['f1f0ec', 'f1f0ec'],
    "the window's ground and WebKit's Graphite's light frame",
  );

  ctx.assert.equal(await frame(), win.ground, "the page's --frame the same");
  ctx.assert.ok(win.inset === 0 && win.webTop === 0, `the board from the window's top: ${win.webTop} pt down`);

  await ctx.openChat(plain.id);
  await ctx.link(page);
  const seen = await placed('a page under the clear bar', page, 'ff00ff');

  ctx.assert.equal(seen.pageStarts, win.inset, 'the page starts where the overlay does');
  await ctx.full();
  ctx.assert.equal((await ctx.win()).webTop, 0, 'the fill: no bar to start under');
  await ctx.full();

  // the dark half: its own frame, the board where it was
  await ctx.board({ skinFollow: false, look: 'dark' });
  await ctx.until(`document.documentElement.dataset.theme === 'dark'`, 'the dark half');
  const dark = await ctx.win();

  ctx.assert.ok(dark.barClear && dark.webTop === win.webTop, `dark: the board where it was (${dark.webTop} pt down)`);
  ctx.assert.deepEqual([dark.ground, dark.under], ['0b0a09', '0b0a09'], "both grounds Graphite's dark frame");
  ctx.assert.equal(await frame(), dark.ground, "the page's --frame the same");
  ctx.assert.equal(await ctx.js(`return innerHeight`), tall, 'the page the same height in either half');
  return { light: { inset: win.inset, webTop: win.webTop }, dark: { webTop: dark.webTop } };
}
