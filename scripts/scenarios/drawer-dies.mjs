// A claude that fails as it starts, not signed in or a broken install: here the one a test server has when no fake is
// asked for, which prints why and exits 2. What this checks: a resumed chat's foot says it ended, its code and what it
// printed, and keeps saying so, Resume beside it; a new chat says the same where its transcript would be; the server's
// log has the code, and none of the words.
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${plain.id}"]')`, { what: 'the card' });
  await ctx.openChat(plain.id);
  await ctx.key('KeyC');

  const foot = () =>
    ctx.waitFor(
      `(foot => !foot.hidden && foot.matches('.err') && !foot.querySelector('#resumeGo').disabled && foot.textContent)(document.querySelector('#resume'))`,
      { what: 'the foot saying it failed', timeout: 15_000 },
    );

  const said = /Could not resume this chat.*exit 2, saying: .*noclaude: this test server runs no claude/s;

  ctx.assert.match(await foot(), said);
  await ctx.sleep(1500);
  ctx.assert.match(await foot(), said, 'and still does, the news of its end all in');
  await ctx.settle();
  await ctx.shot('resumed');

  await ctx.key('KeyN');

  await ctx.waitFor(`document.querySelector('#pick').open && document.querySelector('#picklist .pkrow')`, {
    what: 'the picker',
  });

  for (let press = 0; press < 6 && (await ctx.evaluate(`document.querySelector('#pick').open`)); press++) {
    await ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
    );

    await ctx.sleep(400);
  }

  const log = await ctx.waitFor(
    `(log => /exit 2/.test(log.textContent) && log.textContent)(document.querySelector('#log'))`,
    { what: 'the new chat saying it ended', timeout: 15_000 },
  );

  ctx.assert.match(log, /ended before a chat began, exit 2, saying:.*noclaude: this test server runs no claude/s);
  await ctx.settle();
  await ctx.shot('new');

  const ended = ctx.server
    .logText()
    .split('\n')
    .filter(line => /: ended, exit 2$/.test(line));

  ctx.assert.equal(ended.length, 2, 'both in the log, by their code');
  ctx.assert.ok(!/runs no claude/.test(ctx.server.logText()), 'what they printed is not');
}
