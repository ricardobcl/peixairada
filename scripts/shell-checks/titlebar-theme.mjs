// A theme's title bar (2026-11-16, Flashbang): its colour the window's ground and WebKit's, and a page in the pane where
// the page put it. The bar is clear over every theme since 2026-11-27, the board from the window's top under it, the
// lights on its own top row (window-lights.mjs): turning the theme moves nothing, the page's height the same.
import { paintStrips, placer } from '../../lib/paneplace.mjs';

export const meta = {};

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;
  const placed = placer(ctx);
  const page = ctx.solid('ff00ff');

  await ctx.board({ theme: 'flashbang', skinFollow: false, look: 'light' });
  await ctx.until(`document.documentElement.dataset.skin === 'flashbang'`, 'Flashbang worn');
  await paintStrips(ctx);

  const win = await ctx.win();
  const tall = await ctx.js(`return innerHeight`);

  ctx.assert.ok(win.titled && win.barClear, 'a normal window, its bar clear');

  ctx.assert.deepEqual(
    [win.ground, win.under],
    ['ffffff', 'ffffff'],
    "the window's ground and WebKit's the theme's white",
  );

  ctx.assert.ok(win.inset === 0 && win.webTop === 0, `the board from the window's top: ${win.webTop} pt down`);

  await ctx.openChat(plain.id);
  await ctx.link(page);
  const seen = await placed('a page under the clear bar', page, 'ff00ff');

  ctx.assert.equal(seen.pageStarts, win.inset, 'the page starts where the overlay does');
  await ctx.full();
  ctx.assert.equal((await ctx.win()).webTop, 0, 'the fill: no bar to start under');
  await ctx.full();
  // Back to the board's own: the bar clear still, the board where it was.
  await ctx.board({ theme: 'own', skinFollow: false, look: 'light' });
  const own = await ctx.win();

  ctx.assert.ok(
    own.barClear && own.webTop === win.webTop,
    `the board's own: the board where it was (${own.webTop} pt down)`,
  );

  ctx.assert.deepEqual([own.ground, own.under], ['dedcd6', 'dedcd6'], "both grounds the board's light --frame again");
  ctx.assert.equal(await ctx.js(`return innerHeight`), tall, 'the page the same height under either theme');
  return { flashbang: { inset: win.inset, webTop: win.webTop }, own: { webTop: own.webTop } };
}
