// The app opened again by the board's own rebuild while you were in another app (2026-12-31, mac/build.sh's `--behind`):
// left in full screen, it does not take the screen as it comes up; it does once you bring it forward, and only then.
export const meta = { args: ['--behind', '-peixairada.fill', 'YES'] };

export default async function (ctx) {
  await ctx.board();
  const up = await ctx.win();

  ctx.assert.ok(up.titled && !up.fill, 'a window behind, the screen not taken');
  await ctx.ask('front');
  await ctx.until(`peix.state().fill === true`, 'the full screen it was left in');
  ctx.assert.equal((await ctx.win()).fill, true);
  await ctx.full();
  await ctx.ask('front');
  await ctx.js(`return new Promise(done => setTimeout(done, 300, true))`);
  ctx.assert.equal((await ctx.win()).fill, false, 'left, it stays left');
  return {};
}
