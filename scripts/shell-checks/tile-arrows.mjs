// ⌥⌘⇧←→ pressed on a pane page (2026-11-26): the forwarder takes them only while they move a tile — Auto-tiling on and
// the column split, as the page says (`tiles`, its `arrows`). One half, the page would drop them, so they stay the
// page's own: VS Code Web's column select. ⌘D and ⇧⌘D (2026-12-10, iTerm's split) are the board's whatever the setting,
// from any page but VS Code Web's, whose own they stay; so are ⇧⌘⏎ (2026-12-11, iTerm's Maximize Active Pane) and
// ⌥⌘⇧⏎ (2026-12-28, the answer under a query put away).
export const meta = {};

export default async function (ctx) {
  const [, chat] = ctx.fixture.chats;

  await ctx.board({ autoTile: true });
  await ctx.openChat(chat.id);

  const key = (code, chars, mods) => ctx.ask('hotkey', { code, chars, mods });
  const left = () => key(123, '', ['cmd', 'alt', 'shift']);
  const right = () => key(124, '', ['cmd', 'alt', 'shift']);
  const cmdD = () => key(2, 'd', ['cmd']);
  const editorD = () => ctx.ask('hotkey', { code: 2, chars: 'd', mods: ['cmd'], editor: true });
  const shiftD = editor => ctx.ask('hotkey', { code: 2, chars: 'd', mods: ['cmd', 'shift'], editor });
  const maxKey = editor => ctx.ask('hotkey', { code: 36, chars: '\r', mods: ['cmd', 'shift'], editor });
  const awayKey = editor => ctx.ask('hotkey', { code: 36, chars: '\r', mods: ['cmd', 'alt', 'shift'], editor });

  // what the page posts reaches the shell a moment on: asked until it says so, or 10 s
  const said = async (fn, want, what) => {
    const t0 = Date.now();
    let got = await fn();

    while (JSON.stringify(got) !== JSON.stringify(want) && Date.now() - t0 < 10_000) {
      await new Promise(resolve => setTimeout(resolve, 100));
      got = await fn();
    }

    ctx.assert.deepEqual(got, want, what);
  };

  await said(cmdD, ['KeyD', 'cmd'], 'Auto-tiling on: ⌘D forwarded');
  ctx.assert.equal(await editorD(), null, 'from VS Code Web: ⌘D its own');
  await said(left, null, 'one half: ⌥⌘⇧← left to the page');
  ctx.assert.equal(await right(), null, '…and ⌥⌘⇧→');
  ctx.assert.deepEqual(await key(126, '', ['cmd', 'alt', 'shift']), ['ArrowUp', 'shift'], '⌥⌘⇧↑ ever the board’s');
  // ⌘2: the column split — the arrows move a tile now, from a page as from the board
  await ctx.key('Digit2', 'cmd');
  await ctx.until(`peix.state().split === true`, 'the column split');
  await said(left, ['ArrowLeft', 'shift'], 'split: ⌥⌘⇧← forwarded');
  ctx.assert.deepEqual(await right(), ['ArrowRight', 'shift'], '…and ⌥⌘⇧→');
  // one half again: back to the page
  await ctx.key('Digit0', 'cmd');
  await ctx.until(`peix.state().split === false`, 'one half again');
  await said(left, null, 'one half again: ⌥⌘⇧← the page’s');
  // the setting off and two halves by ⌘2, no tiles: none of the tiles' arrows — ⌘D ⇧⌘D still the board's
  await ctx.key('Digit2', 'cmd');
  await ctx.until(`peix.state().split === true`, 'the column split again');
  await said(left, ['ArrowLeft', 'shift'], 'split again: forwarded');
  await ctx.js(`document.querySelector('#autoTile').click(); return true`);
  await said(left, null, 'Auto-tiling off: ⌥⌘⇧← the page’s');
  ctx.assert.deepEqual(await cmdD(), ['KeyD', 'cmd'], 'Auto-tiling off: ⌘D still the board’s, iTerm’s split');
  ctx.assert.deepEqual(await shiftD(false), ['KeyD', 'cmdshift'], '…and ⇧⌘D');
  ctx.assert.equal(await editorD(), null, 'from VS Code Web: ⌘D its own');
  ctx.assert.equal(await shiftD(true), null, '…and ⇧⌘D');
  ctx.assert.deepEqual(await maxKey(false), ['Enter', 'cmdshift'], '⇧⌘⏎ the board’s, the half filling the column');
  ctx.assert.equal(await maxKey(true), null, 'from VS Code Web: ⇧⌘⏎ its own');
  ctx.assert.deepEqual(await awayKey(false), ['Enter', 'shift'], '⌥⌘⇧⏎ the board’s, an answer put away');
  ctx.assert.equal(await awayKey(true), null, 'from VS Code Web: ⌥⌘⇧⏎ its own');
  // the changes (2026-12-31): ⇧⌘C, and ⌥⌘D for who turned the Dock's off
  const changesKey = editor => ctx.ask('hotkey', { code: 8, chars: 'c', mods: ['cmd', 'shift'], editor });

  ctx.assert.deepEqual(await changesKey(false), ['KeyC', 'cmdshift'], '⇧⌘C the board’s, the changes');
  ctx.assert.equal(await changesKey(true), null, 'from VS Code Web: ⇧⌘C its own');
  ctx.assert.deepEqual(await key(2, 'd', ['cmd', 'alt']), ['KeyD', 'altcmd'], '⌥⌘D goes on, where macOS lets it');
  return { ok: true };
}
