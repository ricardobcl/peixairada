// Closing a tab by pointer (2026-12-14): the tab in front shows its × at its right at rest, its mark kept; a tab behind
// shows its × over its mark under the pointer — and one a short strip folds to its mark, in a corner of it, the mark
// kept to choose it by; the chat's own tab has no ×, and its tooltip says why.
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};

  const look = sel =>
    ctx.evaluate(
      `(tab => { const x = tab.querySelector(':scope > .x'), ic = tab.querySelector(':scope > .ic'), t = tab.getBoundingClientRect(), r = x?.getBoundingClientRect(); return { x: x ? +getComputedStyle(x).opacity : null, mark: +getComputedStyle(ic).opacity, right: r ? Math.round(t.right - r.right) : null, left: r ? Math.round(r.left - t.left) : null, w: Math.round(t.width) }; })(document.querySelector(${JSON.stringify(sel)}))`,
    );

  const hover = async sel => {
    const at = await ctx.evaluate(
      `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`,
    );

    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await ctx.settle();
  };

  // a window wide enough that each pane's strip shows its tabs' names
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 2600,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.openChat(two.id);
  await ctx.key('KeyJ');
  await ctx.waitFor(`window.peix.state().split === true`, { what: 'the timeline beside the chat' });
  await ctx.key('KeyD');
  await ctx.waitFor(`window.peix.state().strips[1]?.includes('changes')`, { what: 'the changes beside it' });
  await ctx.settle();

  // the tab in front: its × at its right, at rest, its mark kept
  out.front = await look('#ptabsB .ptab.on');
  ctx.assert.equal(out.front.x, 1, 'the front tab’s × shows at rest');
  ctx.assert.ok(out.front.right <= 6, `at its right: ${JSON.stringify(out.front)}`);
  ctx.assert.equal(out.front.mark, 1, 'its mark kept');

  // a tab behind: no × at rest, its × over its mark under the pointer
  out.behind = await look('#ptabsB .ptab:not(.on)');
  ctx.assert.equal(out.behind.x, 0, 'a tab behind: no × at rest');
  await hover('#ptabsB .ptab:not(.on)');
  out.hover = await look('#ptabsB .ptab:not(.on)');
  ctx.assert.deepEqual([out.hover.x, out.hover.mark], [1, 0], 'under the pointer, its × over its mark');
  await ctx.shot('1-front-and-hover', { x: 1500, y: 40, width: 900, height: 60 });

  // the chat's tab: no ×, and its tooltip says why
  out.chat = await ctx.evaluate(
    `[!!document.querySelector('#ptabs .ptab[data-tab="chat"] .x'), document.querySelector('#ptabs .ptab[data-tab="chat"]').title]`,
  );

  ctx.assert.equal(out.chat[0], false, 'the chat’s tab has no ×');
  ctx.assert.match(out.chat[1], /no ×: the chat’s tab stays, ✓ Done ends the chat/, 'and its tooltip says why');

  // a narrower strip its tabs still fit keeps their names; one short of room folds those behind to their marks: under
  // the pointer, the × there too
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1100,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.settle();
  ctx.assert.ok((await look('#ptabsB .ptab:not(.on)')).w > 60, 'a tab that fits keeps its name');

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1000,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.settle();
  out.glyph = await look('#ptabsB .ptab:not(.on)');
  ctx.assert.ok(out.glyph.w <= 28, `folded to its mark: ${JSON.stringify(out.glyph)}`);
  await hover('#ptabsB .ptab:not(.on)');
  out.glyphHover = await look('#ptabsB .ptab:not(.on)');
  ctx.assert.deepEqual([out.glyphHover.x, out.glyphHover.mark], [1, 0.75], 'its × in a corner, its mark kept');
  ctx.assert.ok(out.glyphHover.left >= 0 && out.glyphHover.right >= 0, `inside it: ${JSON.stringify(out.glyphHover)}`);

  await ctx.shot('2-glyph-hover', { x: 650, y: 40, width: 450, height: 60 });

  // a click on it closes it
  await ctx.evaluate(`document.querySelector('#ptabsB .ptab:not(.on) .x').click()`);
  await ctx.waitFor(`window.peix.state().strips[1]?.length === 1`, { what: 'the tab behind closed' });
  return out;
}
