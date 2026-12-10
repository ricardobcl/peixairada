// A strip's + (2026-12-10): after the last tab, while the tab in front is a zsh or a page — what there can be more of
// — and none over claude, the editor or the rest. A click opens another of that kind on that strip, whichever half the
// keys were in: a zsh beside the zsh, a new blank tab (an address to type) beside a page. Never a tile, Auto-tiling on
// or not: the + is a tab, as ⌥⌘⇧T is. The app's bridge is faked, since pages are tabs in the app alone.
export const meta = { server: true, fake: true, fixture: 'auto', prefs: { autoTile: true } };

export default async function (ctx) {
  const [two] = ctx.fixture.chats;

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.evaluate(`location.reload()`);

  await ctx.waitFor(`window.__posts && document.querySelectorAll('.card').length > 0`, {
    what: 'the board again, with the bridge',
  });

  const kinds = () => ctx.peix('state().strips').then(strips => strips.map(keys => keys.map(key => key.split(':')[0])));

  const plus = () =>
    ctx
      .evaluate(`JSON.stringify(['#ptabs', '#ptabsB'].map(id => !!document.querySelector(id + ' .pnew')))`)
      .then(JSON.parse);

  await ctx.openChat(two.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  ctx.assert.deepEqual(await plus(), [false, false], 'claude alone: no strip, no +');

  // ⌥⌘T: a zsh beside claude — the + on its strip, none on claude's
  await ctx.key('KeyT');
  await ctx.waitFor(`window.peix.state().split === true && window.peix.term(1).ws === 1`, { what: 'the zsh beside' });
  ctx.assert.deepEqual(await plus(), [false, true], "a + over the zsh, none over claude's");
  const tree = await ctx.peix('state().tiles');

  // the keys in claude's half, the + clicked on the zsh's: another zsh there, in front, the keys with it — no tile
  await ctx.cmd('Digit1');
  ctx.assert.equal(await ctx.peix('state().focusG'), 0, 'the keys in claude’s half');
  await ctx.evaluate(`document.querySelector('#ptabsB .pnew').click()`);

  await ctx.waitFor(`window.peix.state().strips[1]?.length === 2 && window.peix.term(1).ws === 1`, {
    what: 'a second zsh on that strip, attached',
  });

  ctx.assert.deepEqual(await kinds(), [['chat'], ['shell', 'shell']], 'two zsh tabs on the right, claude alone left');
  ctx.assert.equal(await ctx.peix('state().focusG'), 1, 'the keys went to it');
  const [first, added] = await ctx.peix('state().strips[1]');

  ctx.assert.equal((await ctx.peix('state().halves'))[1], added, 'the new one in front');
  ctx.assert.notEqual(first, added, 'another zsh, not the first again');
  ctx.assert.deepEqual(await ctx.peix('state().tiles'), tree, 'Auto-tiling on, and still no tile cut');
  await ctx.shot('zsh');

  // a PR on a tab (⌥⌘G, the picker, ⏎): its strip has the +, and it opens a blank tab there — an address to type
  await ctx.key('KeyG');

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`(window.peix.state().halves[1] || '').startsWith('gh:')`, {
    what: 'the PR in front on the right',
  });

  ctx.assert.deepEqual(await plus(), [false, true], 'a + beside the page');

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#ptabsB .pnew').title`),
    /new tab/,
    'it says it opens a new tab',
  );

  await ctx.evaluate(`document.querySelector('#ptabsB .pnew').click()`);
  await ctx.waitFor(`(window.peix.state().halves[1] || '').startsWith('new:')`, { what: 'a blank tab in front there' });
  ctx.assert.deepEqual(await kinds(), [['chat'], ['shell', 'shell', 'gh', 'new']], 'on the same strip');

  await ctx.waitFor(`document.activeElement?.matches('#ptabsB .ptab.blank .paddr')`, {
    what: 'its address box to type in',
  });

  ctx.assert.deepEqual(await plus(), [false, true], 'a blank tab has the + too');
  await ctx.shot('page');
  return { strips: await kinds() };
}
