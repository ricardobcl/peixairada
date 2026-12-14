// The properties laid over the chat, over a page of the pane (2026-12-14): beside a split chat in a window under 1600 px
// the column gives way, and its switch in the header lays it over the chat's right side instead — where the split puts
// the page, a native view over the column. Up, the page goes down as under a dialog, and a press there is the board's;
// put away by a press elsewhere, the page is back.
export const meta = {};

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;

  await ctx.board();
  await ctx.openChat(plain.id);
  const url = ctx.solid('0000ff');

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

  ctx.assert.equal(
    await ctx.js(`return getComputedStyle(document.querySelector('#props')).display`),
    'none',
    'split, in this window: no column beside the chat',
  );

  await ctx.js(`document.querySelector('#propsBtn').click(); return true`);
  await ctx.until(`document.querySelector('#props').classList.contains('over')`, 'the properties over the chat');
  await ctx.settle();
  const win = await ctx.win();
  const pane = win.panes[key];

  const mid = await ctx.js(
    `const r = document.querySelector('#props').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`,
  );

  const at = { x: mid.x * win.zoom, y: win.webTop + mid.y * win.zoom };

  ctx.assert.ok(
    at.x > pane.x && at.x < pane.x + pane.w && at.y > pane.y && at.y < pane.y + pane.h,
    `the column's middle over the page's place: ${JSON.stringify({ at, pane })}`,
  );

  ctx.assert.equal((await up(false))?.up, false, 'the page down under the column');
  ctx.assert.equal(await ctx.ask('hit', at), 'BoardWebView', "a press on the column is the board's");
  await ctx.shot('props-over');

  await ctx.js(
    `document.querySelector('#slist').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return true`,
  );

  await ctx.until(`!document.querySelector('#props').classList.contains('over')`, 'the column put away');
  ctx.assert.equal((await up(true))?.up, true, 'the page back');
  const back = await ctx.ask('hit', at);

  ctx.assert.notEqual(back, 'BoardWebView', 'a press there the page’s again');
  return { at, pane, back };
}
