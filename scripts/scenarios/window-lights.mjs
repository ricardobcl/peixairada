// The window's lights on the board's own top row (2026-11-27): the shell says they are on the page and how big
// (peixLights), the page says where (`{type: 'lights', x, y}`) and makes room — the list's top row level with the
// chat's toolbar, the list's bar moved along it; the list hidden, the toolbar's left; Space, its bar's —, and a press
// on the row's bare ground is the title bar's (`{type: 'bar', clicks}`), a press on a control the control's. The bridge
// faked as window-title.mjs fakes it; the shell's side is shell-checks/window-lights.mjs.
export const meta = { server: true, fixture: 'auto', prefs: { cards: 'compact', cardsEven: true } };

const WIDE = 52; // the three lights' size, about as macOS 27 lays them out (the shell says)
const TALL = 14;

export default async function (ctx) {
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();
  await ctx.waitFor(`!('gin' in document.documentElement.dataset)`, { what: 'the board arrived, its toolbar risen' });

  const posts = type =>
    ctx.evaluate(`JSON.stringify(window.__posts.filter(m => m.type === ${JSON.stringify(type)}))`).then(JSON.parse);

  const rect = sel =>
    ctx
      .evaluate(
        `(r => r && JSON.stringify({ x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom, r: r.right }))(document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect())`,
      )
      .then(JSON.parse);

  const press = async (left, top, clicks = 1) => {
    for (let count = 1; count <= clicks; count++) {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await ctx.send('Input.dispatchMouseEvent', { type, x: left, y: top, button: 'left', clickCount: count });
      }
    }
  };

  const bars = async () => (await posts('bar')).map(post => post.clicks);
  const lastAt = async () => (await posts('lights')).at(-1);

  // A browser, or the app before the shell has said: no room, nothing posted.
  ctx.assert.deepEqual(await posts('lights'), [], 'no lights, nothing said');
  const before = await rect('#slist');

  // The shell says they are on the page.
  await ctx.evaluate(`window.peixLights({ w: ${WIDE}, h: ${TALL} })`);
  await ctx.settle();
  const at = await lastAt();
  const head = await rect('#shead');
  const list = await rect('#slist');

  const toolbar = await ctx.evaluate(
    `(h => { const r = h.getBoundingClientRect(), cs = getComputedStyle(h), n = p => parseFloat(cs[p]) || 0; return r.top + (n('borderTopWidth') + n('paddingTop') + r.height - n('borderBottomWidth') - n('paddingBottom')) / 2 })(document.querySelector('#shead'))`,
  );

  ctx.assert.ok(at, 'the page says where');
  ctx.assert.equal(at.x, 13, 'at the list’s left');
  ctx.assert.ok(Math.abs(at.y - toolbar) <= 0.5, `level with the toolbar's row: ${at.y} against ${toolbar}`);
  ctx.assert.ok(await ctx.evaluate(`document.documentElement.hasAttribute('data-lights')`), 'data-lights');

  ctx.assert.ok(list.y >= Math.ceil(at.y + TALL / 2 + 4), `the list starts under them: ${list.y}`);
  ctx.assert.ok(list.y < head.b, `…above the toolbar's foot (${head.b}): no more room than they take`);

  ctx.assert.ok(before.y <= list.y, 'the list bar’s row tall enough already, or the list lowered');
  await ctx.shot('list');

  // A project in view (⌥⌘P's first after ALL): its chip in the list's bar, after the lights.
  const pick = async row => {
    await ctx.key('KeyP');
    await ctx.waitFor(`document.querySelector('#pick')?.open`, { what: 'the project picker' });

    const name = await ctx.evaluate(
      `[...document.querySelectorAll('#picklist .pkrow .n')].map(n => n.firstChild.textContent)[${row}]`,
    );

    await ctx.evaluate(
      `(() => { const q = document.querySelector('#pickq'); q.value = ${JSON.stringify('')} + ${JSON.stringify(name)}; q.dispatchEvent(new Event('input')); q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`,
    );

    await ctx.settle();
    return name;
  };

  const folder = await pick(1);

  ctx.assert.ok(!!(await rect('#gbar .gchip')), `${folder} in view`);
  const chip = await rect('#gbar .gbt');
  const listBar = await rect('#gbar');

  ctx.assert.ok(chip.x >= at.x + WIDE + 12 - 0.5, `the bar's words after the lights: ${chip.x}`);
  ctx.assert.ok(listBar.b >= at.y + TALL / 2, `the lights within the bar's row: ${JSON.stringify(listBar)}`);

  await ctx.shot('project');
  await pick(0);

  // A press on the row's bare ground is the title bar's; on a control, the control's; under the row, the page's.
  const bare = await rect('#gbar > .grow');

  await press(bare.x + bare.w / 2, bare.y + bare.h / 2);
  ctx.assert.deepEqual(await bars(), [1], "the list bar's bare ground: a drag");
  await press(head.x + head.w * 0.6, head.y + head.h / 2, 2);
  ctx.assert.deepEqual(await bars(), [1, 1, 2], "the toolbar's ground: a press, then a double-click");
  const more = await rect('#shead .hmore');

  await press(more.x + more.w / 2, more.y + more.h / 2);
  ctx.assert.deepEqual(await bars(), [1, 1, 2], "the toolbar's ··· is its own");
  await press(220, list.y + 200);
  ctx.assert.deepEqual(await bars(), [1, 1, 2], 'the list under the row is the list’s');

  // The list hidden: the lights in the toolbar's own left, its words after them — a chat's corner tab too.
  await ctx.openChat(ctx.fixture.chats[1].id);
  await ctx.key('KeyB');
  await ctx.settle();
  const hidden = await lastAt();
  const head2 = await rect('#shead');
  const words = await rect('#shead h2');

  ctx.assert.equal(hidden.x, head2.x + 13, `in the toolbar: ${hidden.x}`);
  ctx.assert.ok(words.x >= hidden.x + WIDE + 12 - 0.5, `the toolbar's words after them: ${words.x}`);
  await ctx.shot('list hidden');
  await ctx.key('KeyB');

  // Space in the list's place: its bar's left.
  await ctx.key('KeyX');
  await ctx.settle();
  const spaced = await lastAt();
  const bar = await rect('#space .sphd');
  const title = await rect('#space .sphd h1');

  ctx.assert.equal(spaced.x, bar.x + 13, `in Space's bar: ${spaced.x}`);
  ctx.assert.ok(title.x >= spaced.x + WIDE + 12 - 0.5, `its title after them: ${title.x}`);
  ctx.assert.ok(Math.abs(spaced.y - (title.y + title.h / 2)) <= 0.5, "level with Space's title");
  await ctx.shot('space');
  await ctx.key('KeyX');
  await ctx.settle();

  // macOS's full screen: none on the page, no room, no press taken.
  await ctx.evaluate(`window.peixLights(null)`);
  await ctx.settle();
  ctx.assert.ok(!(await ctx.evaluate(`document.documentElement.hasAttribute('data-lights')`)), 'data-lights gone');
  ctx.assert.equal((await rect('#slist')).y, before.y, 'the list back at the top');
  const pressed = (await bars()).length;

  await press(220, 20);
  ctx.assert.equal((await bars()).length, pressed, 'no press is the title bar’s');
  return { at, hidden, spaced, list: list.y, posts: (await posts('lights')).length };
}
