// ⌘D and ⇧⌘D with Auto-tiling off (2026-12-10), iTerm's split: ⌘D cuts the half or tile the keys are in side by side
// with a new zsh, ⇧⌘D one over the other, whatever its shape, and the keys go to it. The chat is tiled from then on: the
// arrows go by tile there, while ⌘T is still a tab, the setting being off. A chat split the classic way (⌘2) is two
// halves, not tiles: ⌥⌘↑↓ walk the list there as ever — and so they do again in a chat cut by hand once it is back at
// two panes.
export const meta = { server: true, fake: true, fixture: 'auto', prefs: { autoTile: false } };

const shapeOf = node => (!node ? null : 'g' in node ? node.g : [node.d, shapeOf(node.a), shapeOf(node.b)]);

const box = (ctx, tile) =>
  ctx
    .evaluate(
      `(r => JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }))(document.querySelector('#groups > .grp[data-g="${tile}"]').getBoundingClientRect())`,
    )
    .then(JSON.parse);

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];
  const other = ctx.fixture.chats[0];
  const shape = async () => shapeOf(await ctx.peix('state().tiles'));
  const focus = () => ctx.peix('state().focusG');

  const cmdShift = code =>
    ctx.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(code.replace(/^(?:Key|Digit)/, '').toLowerCase())}, metaKey: true, shiftKey: true, bubbles: true, cancelable: true }))`,
    );

  const go = async (code, want, what) => {
    await ctx.key(code);
    await ctx.waitFor(`window.peix.state().focusG === ${want}`, { what });
  };

  await ctx.openChat(chat.id);
  ctx.assert.equal((await ctx.peix('prefs()')).autoTile, false, 'Auto-tiling off');
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  // ⌘D from one half: the column side by side, the zsh on the right with the keys — tiled from now on
  ctx.assert.equal(await ctx.cmd('KeyD'), false, '⌘D taken');

  await ctx.waitFor(`window.peix.state().split === true && window.peix.term(1).ws === 1`, {
    what: '⌘D: a zsh in the second half',
  });

  ctx.assert.equal(await ctx.peix('state().stacked'), false, 'side by side');
  ctx.assert.deepEqual(await shape(), ['row', 0, 1], 'the chat tiled');
  ctx.assert.equal(await focus(), 1, 'the keys in the new one');
  ctx.assert.deepEqual(await ctx.peix('state().strips[0]'), ['chat'], "claude's alone on the left");

  // ⇧⌘D there: that tile cut one over the other, though it is not taller than wide
  ctx.assert.equal(await cmdShift('KeyD'), false, '⇧⌘D taken');

  await ctx.waitFor(`JSON.stringify(window.peix.state().tiles).includes('"g":2') && window.peix.term(2).ws === 1`, {
    what: '⇧⌘D: a third tile, attached',
  });

  ctx.assert.deepEqual(await shape(), ['row', 0, ['col', 1, 2]], 'cut one over the other');
  ctx.assert.equal(await focus(), 2, 'the keys in the new one');
  await ctx.settle();
  const [left, top, bottom] = await Promise.all([0, 1, 2].map(tile => box(ctx, tile)));

  ctx.assert.ok(
    top.x >= left.x + left.w - 1 && bottom.y >= top.y + top.h - 1 && Math.abs(bottom.x - top.x) <= 1,
    `claude's | zsh over zsh: ${JSON.stringify([left, top, bottom])}`,
  );

  await ctx.shot('cut');

  // the arrows go by tile in a chat cut by hand
  await go('ArrowUp', 1, '⌥⌘↑ to the tile above');
  await go('ArrowLeft', 0, "⌥⌘← to claude's");
  await go('ArrowRight', 1, '⌥⌘→ back to the one the keys were in last');

  // ⌘T: the setting off, a tab where the keys are, no tile
  await ctx.cmd('KeyT');
  await ctx.waitFor(`window.peix.state().strips[1]?.length === 2`, { what: '⌘T: a second tab in that tile' });
  ctx.assert.deepEqual(await shape(), ['row', 0, ['col', 1, 2]], 'no tile cut');

  // the other chat, split by ⌘2: two halves, no tiles — ⌥⌘↑↓ the list's, as ever
  await ctx.openChat(other.id);
  await ctx.cmd('Digit2');
  await ctx.waitFor(`window.peix.state().split === true`, { what: '⌘2: two halves' });
  ctx.assert.equal(await shape(), null, 'no tiles');

  const ids = await ctx
    .evaluate(`JSON.stringify([...document.querySelectorAll('#slist > .card')].map(x => x.dataset.id))`)
    .then(JSON.parse);

  await ctx.key(ids.indexOf(chat.id) < ids.indexOf(other.id) ? 'ArrowUp' : 'ArrowDown');
  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(chat.id)}`, { what: '⌥⌘↑↓ to the next chat' });
  ctx.assert.deepEqual(await shape(), ['row', 0, ['col', 1, 2]], 'the tiled chat as it was');

  // the pane below closed: two are left, a split as any, and ⌥⌘↑↓ change chat
  await go('ArrowDown', 2, '⌥⌘↓ to the pane below, three of them still');
  await ctx.cmd('KeyW');
  await ctx.waitFor(`!JSON.stringify(window.peix.state().tiles).includes('"col"')`, { what: '⌘W: back at two panes' });
  await ctx.key(ids.indexOf(other.id) < ids.indexOf(chat.id) ? 'ArrowUp' : 'ArrowDown');
  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(other.id)}`, { what: '⌥⌘↑↓: the next chat' });
  return { tiles: await shape() };
}
