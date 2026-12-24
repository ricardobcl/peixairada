// Tabs in the order you drag them into (2026-12-24): a tab carried along its strip shows a line where it would go, and
// let go it is there, the tab in front as it was; carried onto another pane's strip it lands at the line there, in front.
// A page's own address is a handle too, and a click on it still opens its box. What opens later goes to the end, a page
// typed into a new tab takes that tab's place, and a reload keeps the order.
export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.webkit = { messageHandlers: { hub: { postMessage: () => {} } } };`,
  });

  await ctx.reload();

  const strips = async () =>
    (await ctx.peix('state().strips')).map(keys =>
      keys.map(key => (key.startsWith('gh') ? 'page' : key.split(':')[0])),
    );

  const middle = (sel, along = 0.5) =>
    ctx.evaluate(
      `(r => ({ x: Math.round(r.left + r.width * ${along}), y: Math.round(r.top + r.height / 2) }))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`,
    );

  const mouse = (type, point, buttons) =>
    ctx.send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', buttons, clickCount: 1 });

  const carry = async (from, to) => {
    await mouse('mouseMoved', from, 0);
    await mouse('mousePressed', from, 1);

    for (let step = 1; step <= 6; step++) {
      const part = step / 6;

      await mouse(
        'mouseMoved',
        { x: Math.round(from.x + (to.x - from.x) * part), y: Math.round(from.y + (to.y - from.y) * part) },
        1,
      );
    }
  };

  const line = () =>
    ctx.evaluate(
      `(el => el && Math.round(el.getBoundingClientRect().left))(document.querySelector('.ptslot')) ?? null`,
    );

  await ctx.openChat(chat.id);
  await ctx.key('KeyJ');
  await ctx.key('KeyD');
  await ctx.waitFor(`window.peix.state().strips[1]?.length === 2`, { what: 'the changes and the timeline beside' });
  await ctx.settle();
  ctx.assert.deepEqual(await strips(), [['chat'], ['changes', 'timeline']], 'by kind at first');
  ctx.assert.equal(await ctx.peix('state().halves[1]'), 'changes');

  // the one behind carried before the first: a line there, and the tab in front stays
  await carry(
    await middle('#ptabsB .ptab[data-tab="timeline"]'),
    await middle('#ptabsB .ptab[data-tab="changes"]', 0.2),
  );

  const first = await middle('#ptabsB .ptab[data-tab="changes"]', 0);

  ctx.assert.ok(Math.abs((await line()) - first.x) <= 6, `a line before the changes: ${await line()} by ${first.x}`);
  await ctx.shot('along-its-strip');
  await mouse('mouseReleased', await middle('#ptabsB .ptab[data-tab="changes"]', 0.2), 0);
  await ctx.waitFor(`window.peix.state().strips[1][0] === 'timeline'`, { what: 'the timeline first' });
  ctx.assert.equal(await ctx.peix('state().halves[1]'), 'changes', 'the tab in front as it was');
  ctx.assert.equal(await line(), null, 'the line gone');

  // a page typed into a new tab stands where the new tab stood, not where pages do
  await ctx.key('KeyG');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'its PRs' });

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`window.peix.state().halves[1].startsWith('gh:')`, { what: 'a PR beside' });
  ctx.assert.deepEqual(await strips(), [['chat'], ['timeline', 'changes', 'page']], 'what opens goes to the end');

  // the page by its address, to the front of the strip: a drag, not a click on it
  await ctx.settle();
  await carry(await middle('#ptabsB .purl', 0.3), await middle('#ptabsB .ptab[data-tab="timeline"]', 0.2));
  await mouse('mouseReleased', await middle('#ptabsB .ptab[data-tab="timeline"]', 0.2), 0);
  await ctx.waitFor(`window.peix.state().strips[1][0].startsWith('gh:')`, { what: 'the page first' });
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('.pedit')`), false, 'its box not opened by the drag');
  await ctx.settle();
  const address = await middle('#ptabsB .purl', 0.3);

  await mouse('mousePressed', address, 1);
  await mouse('mouseReleased', address, 0);
  await ctx.waitFor(`!!document.querySelector('.pedit')`, { what: 'a click opens its box still' });
  await ctx.key('KeyC');
  await ctx.waitPrompt(); // the strips stand still once Claude is up

  // onto the other pane's strip, before the chat's own tab: there, and in front
  await ctx.settle();
  await carry(await middle('#ptabsB .ptab[data-tab="timeline"]'), await middle('#ptabs .ptab[data-tab="chat"]', 0.2));
  ctx.assert.ok(await line(), 'a line on that strip');
  await ctx.shot('onto-another-strip');
  await mouse('mouseReleased', await middle('#ptabs .ptab[data-tab="chat"]', 0.2), 0);
  await ctx.waitFor(`window.peix.state().strips[0].length === 2`, { what: 'moved across' });

  ctx.assert.deepEqual(
    await strips(),
    [
      ['timeline', 'chat'],
      ['page', 'changes'],
    ],
    'before the chat',
  );

  ctx.assert.equal(await ctx.peix('state().halves[0]'), 'timeline', 'in front there');

  await ctx.sleep(500); // kept a moment after the last change
  await ctx.reload();
  await ctx.waitFor(`window.peix.state().strips[1]?.length === 2`, { what: 'the tabs after a reload' });

  ctx.assert.deepEqual(
    await strips(),
    [
      ['timeline', 'chat'],
      ['page', 'changes'],
    ],
    'a reload keeps the order',
  );

  return { strips: await strips() };
}
