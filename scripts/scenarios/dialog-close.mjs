// A dialog keeps its layout while it goes (2026-12-31): closed, it stays on screen until it has faded, with `open` off
// already. What a rule on `[open]` alone lays out fell apart meanwhile: Settings' tabs were drawn as wide as the dialog.
export const meta = {
  server: true,
  fixture: 'auto',
  chrome: 'a dialog that stays while it fades: Firefox takes one closed off the screen at once',
};

export default async function (ctx) {
  const out = await ctx.evaluate(`[...document.querySelectorAll('dialog')].flatMap(dialog => {
    if (!dialog.open) dialog.showModal();

    const parts = [dialog, ...dialog.querySelectorAll(':scope > *, :scope > * > *')];
    const boxes = () => parts.map(part => [part.offsetLeft, part.offsetTop, part.offsetWidth, part.offsetHeight].join(' '));
    const open = boxes();

    dialog.close();
    if (getComputedStyle(dialog).display === 'none') return [];

    const moved = boxes().flatMap((box, at) => box === open[at] ? [] : [(parts[at].id || parts[at].className || parts[at].tagName) + ': ' + open[at] + ' → ' + box]);

    return [{ id: dialog.id, moved }];
  })`);

  ctx.assert.ok(out.length > 10, `dialogs that fade: ${out.length}`);

  ctx.assert.deepEqual(
    out.filter(one => one.moved.length),
    [],
    'nothing in a dialog moves as it goes',
  );

  return out.map(one => one.id);
}
