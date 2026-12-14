// The status bar's usage panel over a page of the pane (2026-12-03): the page is a native view over the chat column,
// and the panel rises into the column's right end, where a split puts the page — so a click on the usage opened a panel
// out of sight, under it. Up, the page goes down as under a dialog, and a press there is the board's; put away, the page
// is back. The usage is answered by the board's page itself (the test server's is off): a Max plan between sessions,
// the week and Fable's own week, a meter each.
export const meta = {};

const USAGE = `{ const real = window.fetch, soon = h => new Date(Date.now() + h * 3600e3).toISOString();
  window.fetch = (u, o) => !String(u).includes('/api/usage') || String(u).includes('/history') ? real(u, o) : Promise.resolve(new Response(JSON.stringify({ windows: [
    { key: 'seven_day', label: 'week · all models', percent: 38, resetsAt: soon(84), active: true },
    { key: 'limits:weekly_scoped:Fable', label: 'week · Fable', percent: 23, resetsAt: soon(84) } ],
    other: [], products: null, credits: null, fetchedAt: new Date().toISOString() }), { status: 200, headers: { 'content-type': 'application/json' } }));
  const now = Date.now; Date.now = () => now() + 6 * 60e3; }`; // past the interval, so the page asks again

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;

  await ctx.board();
  await ctx.js(`${USAGE}; document.dispatchEvent(new Event('visibilitychange')); return true`);
  await ctx.until(`!!document.querySelector('#sbar .us .m')`, 'the usage in the bar');

  ctx.assert.equal(
    await ctx.js(`return [...document.querySelectorAll('#sbar .us .m')].map(m => m.textContent).join(' ')`),
    'week38% Fable23%',
    "the week's meter, then Fable's",
  );

  await ctx.openChat(plain.id);
  const url = ctx.solid('00ff00');

  await ctx.link(url);
  const { key } = await ctx.halfOf(url);

  const up = async want => {
    const t0 = Date.now();

    while ((await ctx.win()).panes[key]?.up !== want && Date.now() - t0 < 10_000) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    return (await ctx.win()).panes[key];
  };

  ctx.assert.equal((await up(true))?.up, true, 'the page up, in the right half');
  await ctx.js(`document.querySelector('#sbar .us').click(); return true`);
  await ctx.until(`!!document.querySelector('#sbar .upan')`, 'the panel');
  await ctx.settle();
  const win = await ctx.win();
  const pane = win.panes[key];

  const mid = await ctx.js(
    `const r = document.querySelector('#sbar .upan').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`,
  );

  const at = { x: mid.x * win.zoom, y: win.webTop + mid.y * win.zoom };

  ctx.assert.ok(
    at.x > pane.x && at.x < pane.x + pane.w && at.y > pane.y && at.y < pane.y + pane.h,
    `the panel's middle over the page's place: ${JSON.stringify({ at, pane })}`,
  );

  ctx.assert.equal((await up(false))?.up, false, 'the page down under the panel');
  ctx.assert.equal(await ctx.ask('hit', at), 'BoardWebView', "a press on the panel is the board's");
  await ctx.shot('panel');

  await ctx.js(`document.querySelector('#slist').click(); return true`);
  await ctx.until(`!document.querySelector('#sbar .upan')`, 'the panel put away');
  ctx.assert.equal((await up(true))?.up, true, 'the page back');
  const back = await ctx.ask('hit', at);

  ctx.assert.notEqual(back, 'BoardWebView', 'a press there the page’s again');
  return { at, pane, back };
}
