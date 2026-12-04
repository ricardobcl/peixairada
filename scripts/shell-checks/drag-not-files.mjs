// A drag not of files over the board (2026-12-04): text or a link dragged over the window and out, or dropped on it, goes
// to WebKit as it came, and the app lives through its end. The board's view passed `draggingEnded:` on to WKWebView,
// which has none: doesNotRecognizeSelector, and the app ended. A shell from before (--src) ends at the first drag's end.
export const meta = {};

export default async function (ctx) {
  await ctx.board();

  await ctx.js(`window.peixDragHeard = [];
    for (const type of ['dragenter', 'dragleave', 'drop']) document.addEventListener(type, () => peixDragHeard.push(type), true);
    return true`);

  const overAndOut = ['entered', 'updated', 'exited', 'ended'];
  const said = {};

  said.text = await ctx.ask('drag', { text: 'a line of text', steps: overAndOut });
  ctx.assert.equal((await ctx.win()).w > 0, true, 'the shell lives through a drag of text that ended');

  said.link = await ctx.ask('drag', {
    link: 'https://example.com/a-link',
    text: 'https://example.com/a-link',
    steps: overAndOut,
  });

  ctx.assert.equal((await ctx.win()).w > 0, true, 'and through a link’s');

  said.dropped = await ctx.ask('drag', {
    text: 'a line of text',
    steps: ['entered', 'updated', 'prepare', 'perform', 'conclude', 'ended'],
  });

  ctx.assert.equal((await ctx.win()).w > 0, true, 'and through a drop of text');

  const heard = await ctx.until(
    `peixDragHeard.filter(type => type === 'dragenter').length >= 3 && peixDragHeard`,
    'the page to hear each drag come in: WebKit had them',
    5000,
  );

  ctx.assert.equal(
    await ctx.js(
      `return location.origin === ${JSON.stringify(`http://127.0.0.1:${ctx.server.port}`)} && !!window.peix`,
    ),
    true,
    'the board still in its view',
  );

  return { said, heard };
}
