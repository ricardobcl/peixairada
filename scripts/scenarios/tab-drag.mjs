// A dragged tab is told where it will land (2026-12-14): any tab can be dragged, one pane too; held a moment in a pane's
// outer quarter the edge says "Split right" (left, above, below) and a drop there is a pane of its own — a quick pass
// over an edge splits nothing —; over another pane it says "Move here" at once, and a drop moves it there. In the app a
// target whose body a web page covers says it on its strip (the bridge faked here). The targets wear the chat's colour,
// never the accent. A strip's grip lifts its whole pane, no keys held. Settings › Terminal turns edge drops off.
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();

  const kinds = () => ctx.peix('state().strips').then(strips => strips.map(keys => keys.map(key => key.split(':')[0])));

  const at = sel =>
    ctx.evaluate(
      `(r => ({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`,
    );

  const mouse = (type, point, buttons) =>
    ctx.send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', buttons, clickCount: 1 });

  // pressed on `from`, moved in steps to `to`; the caller looks, then lets go. The strip still first: a tab that has just
  // come grows into its place, and a press on where its middle was selects the words beside it
  const carry = async (from, to) => {
    await ctx.settle();
    const start = await at(from);

    await mouse('mouseMoved', start, 0);
    await mouse('mousePressed', start, 1);

    for (let step = 1; step <= 8; step++) {
      await mouse(
        'mouseMoved',
        {
          x: Math.round(start.x + ((to.x - start.x) * step) / 8),
          y: Math.round(start.y + ((to.y - start.y) * step) / 8),
        },
        1,
      );
    }
  };

  const zone = () =>
    ctx.evaluate(
      `(z => z && !z.hidden ? { side: z.dataset.side, said: z.textContent, edge: getComputedStyle(z).boxShadow } : null)(document.querySelector('#tdrop'))`,
    );

  const tint = () =>
    ctx.evaluate(`getComputedStyle(document.querySelector('#chat')).getPropertyValue('--tablit').trim()`);

  await ctx.openChat(two.id);
  await ctx.key('KeyJ');
  await ctx.waitFor(`window.peix.state().split === true`, { what: 'the timeline beside the chat' });
  await ctx.cmd('Digit1');
  await ctx.cmd('Digit0'); // one pane: the chat and the timeline its tabs
  await ctx.waitFor(`window.peix.state().split === false`, { what: 'one pane' });
  ctx.assert.deepEqual(await kinds(), [['chat', 'timeline'], []]);

  // one pane: the timeline's tab, carried to the column's right edge — nothing at once, "Split right" after a hold
  const body = await ctx.evaluate(
    `(r => ({ x: Math.round(r.right - 30), y: Math.round(r.top + r.height / 2) }))(document.querySelector('#gbody').getBoundingClientRect())`,
  );

  await carry('#ptabs .ptab[data-tab="timeline"]', body);
  ctx.assert.equal(await zone(), null, 'an edge passed over says nothing yet');
  await ctx.sleep(600);
  out.right = await zone();

  ctx.assert.deepEqual(
    [out.right?.side, out.right?.said],
    ['right', 'Split right'],
    'held: the edge says what a drop does',
  );

  ctx.assert.ok(
    !out.right.edge.includes(
      (await ctx.evaluate(`getComputedStyle(document.body).getPropertyValue('--accent').trim()`)) || '!',
    ),
    'never the accent',
  );

  await ctx.settle();
  await ctx.shot('1-split-right');
  await mouse('mouseReleased', body, 0);
  await ctx.waitFor(`window.peix.state().split === true`, { what: 'split by the drop' });
  ctx.assert.deepEqual(await kinds(), [['chat'], ['timeline']], 'a pane of its own on the right');
  ctx.assert.equal(await ctx.peix('state().stacked'), false, 'side by side');

  // over the other pane: "Move here" at once; let go there, the tab moves
  const left = await at('#gbody');

  await carry('#ptabsB .ptab[data-tab="timeline"]', left);

  out.move = await ctx.evaluate(
    `[document.querySelector('#grp').classList.contains('drop'), getComputedStyle(document.querySelector('#grp > .gbody'), '::after').content]`,
  );

  ctx.assert.deepEqual(out.move, [true, '"Move here"'], 'the pane under it says Move here');
  ctx.assert.equal(await zone(), null, 'its middle: no edge');
  await ctx.settle();
  await ctx.shot('2-move-here');
  await mouse('mouseReleased', left, 0);
  await ctx.waitFor(`window.peix.state().strips[0]?.includes('timeline')`, { what: 'moved' });
  ctx.assert.deepEqual(await kinds(), [['chat', 'timeline'], []], 'moved to that pane');

  // a quick pass to an edge and let go: nothing split
  const bottom = await ctx.evaluate(
    `(r => ({ x: Math.round(r.left + r.width / 2), y: Math.round(r.bottom - 20) }))(document.querySelector('#gbody').getBoundingClientRect())`,
  );

  await carry('#ptabs .ptab[data-tab="timeline"]', bottom);
  await mouse('mouseReleased', bottom, 0);
  await ctx.settle();
  ctx.assert.deepEqual(await kinds(), [['chat', 'timeline'], []], 'let go before the hold: nothing moved');

  ctx.assert.equal(
    await ctx.evaluate(
      `!!document.querySelector('.grp.drop, body.tabdrag, .ptabs.saying') || !document.querySelector('#tdrop').hidden`,
    ),
    false,
    'nothing left of the drag',
  );

  // a web page in the right pane (in the app): over it, the words are on its strip
  await ctx.evaluate(`window.peixPaneOpen && document.querySelector('#ptabsB')`);
  await ctx.key('KeyG');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'its PRs' });

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`(window.peix.state().halves[1] || '').startsWith('gh:')`, { what: 'a PR on the right' });
  await carry('#ptabs .ptab[data-tab="timeline"]', await at('#gbodyB'));

  out.onPage = await ctx.evaluate(
    `[document.querySelector('#ptabsB').classList.contains('saying'), document.querySelector('#ptabsB').dataset.say]`,
  );

  ctx.assert.deepEqual(out.onPage, [true, 'Move here'], 'a page’s pane says it on its strip');
  await ctx.settle();
  await ctx.shot('3-on-page-strip', { x: 900, y: 40, width: 560, height: 60 });
  await mouse('mouseReleased', await at('#gbodyB'), 0);
  await ctx.waitFor(`window.peix.state().strips[1]?.includes('timeline')`, { what: 'moved beside the page' });

  // the grip at a strip's left lifts the whole pane, no keys held: dropped on the other's foot, it goes under it
  const foot = await ctx.evaluate(
    `(r => ({ x: Math.round(r.left + r.width / 2), y: Math.round(r.bottom - 20) }))(document.querySelector('#grp').getBoundingClientRect())`,
  );

  await carry('#ptabsB .pgrip', foot);
  out.lift = await zone();

  ctx.assert.deepEqual(
    [out.lift?.side, out.lift?.said],
    ['bottom', 'Move below it'],
    'the pane says where it would go',
  );

  await ctx.settle();
  await ctx.shot('4-grip');
  await mouse('mouseReleased', foot, 0);
  await ctx.waitFor(`window.peix.state().tiles?.d === 'col'`, { what: 'the pane under the other' });

  ctx.assert.deepEqual(
    await ctx.peix('state().tiles'),
    { d: 'col', r: 0.5, a: { g: 0 }, b: { g: 1 }, plain: true },
    'one over the other, two panes as any split’s',
  );

  // Settings › Terminal turns edge drops off: held at an edge, a tab says nothing there, and a drop only moves it
  await ctx.evaluate(`document.querySelector('#edgeDrops').click()`);
  ctx.assert.equal(await ctx.peix('prefs().edgeDrops'), false, 'the switch off');

  const edge = await ctx.evaluate(
    `(r => ({ x: Math.round(r.right - 20), y: Math.round(r.top + r.height / 2) }))(document.querySelector('#gbody').getBoundingClientRect())`,
  );

  await carry('#ptabsB .ptab[data-tab="timeline"]', edge);
  await ctx.sleep(600);
  ctx.assert.equal(await zone(), null, 'off: no edge, however long it is held');
  await mouse('mouseReleased', edge, 0);
  await ctx.waitFor(`window.peix.state().strips[0]?.includes('timeline')`, { what: 'moved, not split' });
  ctx.assert.equal(JSON.stringify(await ctx.peix('state().tiles')).match(/"g"/g).length, 2, 'still two panes');
  out.tint = await tint();
  return out;
}
