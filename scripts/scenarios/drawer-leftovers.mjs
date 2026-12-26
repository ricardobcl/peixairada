// A half has one xterm, and every drawer attached there is written into it. What this checks, two chats' zshs in the one
// column and one left for the other: what the first had still to be parsed is not drawn into the second.
export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const chats = ctx.fixture.chats.map(chat => chat.id);
  const click = id => `document.querySelector('#slist > .card[data-id="${id}"] .title').click()`;

  for (const id of chats) {
    await ctx.openChat(id);
    await ctx.key('KeyC');
    await ctx.waitPrompt();
    await ctx.cmd('KeyT');
    await ctx.waitFor(`window.peix.term(1).ws === 1`, { what: 'a zsh, in the half it split off' });
    await ctx.cmd('Digit0'); // one column, the zsh in it

    await ctx.waitFor(`window.peix.state().termId === window.peix.session().shell?.id`, {
      what: 'the zsh in the column',
    });

    await ctx.waitFor(`window.peix.screen(0).some(Boolean)`, { what: 'its prompt' });
    await ctx.sleep(500);
    await ctx.type(`echo "this is" ${id.slice(0, 4)}`);

    await ctx.waitFor(`window.peix.screen(0).some(row => row.trim() === 'this is ${id.slice(0, 4)}')`, {
      what: 'its line',
    });
  }

  // ---- left in the middle of a long log: none of it in the other's
  await ctx.evaluate(`(() => {
    for (let line = 0; line < 400; line++) window.peix.xt(0).write('OTHER CHAT line ' + line + ' of a long log\\r\\n'.repeat(20));
    ${click(chats[0])};
  })()`);

  const inIt = words => ctx.evaluate(`window.peix.buffer(0).filter(row => row.includes('${words}')).length`);

  await ctx.waitFor(
    `window.peix.state().termId === window.peix.session('${chats[0]}').shell.id && window.peix.term(0).ws === 1`,
    {
      what: 'the other’s zsh',
    },
  );

  await ctx.sleep(800);
  ctx.assert.equal(await inIt('OTHER CHAT'), 0, 'none of the first’s log in the other’s terminal');
  ctx.assert.ok(await inIt(`this is ${chats[0].slice(0, 4)}`), 'and its own words there');
}
