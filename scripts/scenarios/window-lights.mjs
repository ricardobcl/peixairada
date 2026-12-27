// The window's lights in its top left corner (2026-11-27; one spot whatever is open since 2026-12-23): the shell says they
// are on the page and how big (peixLights), the page says where (`{type: 'lights', x, y}`), and every row that can stand
// there makes room — the list's bar, the toolbar with the list hidden, PRs, Loops, Skills, Space, a plugin's sheet that
// asks for it —, level with them, in a wide window and the smallest. A press on the top row is the title bar's
// (`{type: 'bar', clicks}`) wherever it is on no control and no word; beside a chat's title too, a double-click on its words
// still renaming it. The bridge faked as window-title.mjs fakes it; the shell's side is shell-checks/window-lights.mjs.
export const meta = { server: true, fixture: 'auto', prefs: { cards: 'compact', cardsEven: true } };

const WIDE = 60; // the three lights' size as macOS 27 lays them out (the shell says)
const TALL = 14;

export default async function (ctx) {
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();
  await ctx.waitFor(`!('gin' in document.documentElement.dataset)`, { what: 'the board arrived, its toolbar risen' });
  const [, plain] = ctx.fixture.chats;

  const posts = type =>
    ctx.evaluate(`JSON.stringify(window.__posts.filter(m => m.type === ${JSON.stringify(type)}))`).then(JSON.parse);

  const rect = sel =>
    ctx
      .evaluate(
        `(r => r && JSON.stringify({ x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom, r: r.right }))(document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect())`,
      )
      .then(JSON.parse);

  const there = sel => ctx.evaluate(`!!document.querySelector(${JSON.stringify(sel)})`);

  const press = async (left, top, clicks = 1) => {
    for (let count = 1; count <= clicks; count++) {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await ctx.send('Input.dispatchMouseEvent', { type, x: left, y: top, button: 'left', clickCount: count });
      }
    }
  };

  const bars = async () => (await posts('bar')).map(post => post.clicks);

  /** Presses made at a point, and what the window heard of them. */
  const heard = async (left, top, clicks) => {
    const was = (await bars()).length;

    await press(left, top, clicks);
    return (await bars()).slice(was);
  };

  // A browser, or the app before the shell has said: no room, nothing posted.
  await ctx.openChat(plain.id);
  ctx.assert.deepEqual(await posts('lights'), [], 'no lights, nothing said');
  const before = await rect('#slist');
  const title = await rect('#shead h2 .t');

  ctx.assert.deepEqual(await heard(title.r - 20, title.y + title.h / 2), [], 'a browser: no press is the title bar’s');

  // The shell says they are on the page.
  await ctx.evaluate(`window.peixLights({ w: ${WIDE}, h: ${TALL} })`);
  await ctx.settle();
  const at = (await posts('lights')).at(-1);

  ctx.assert.ok(at, 'the page says where');
  const box = { x: at.x, y: at.y - TALL / 2, r: at.x + WIDE, b: at.y + TALL / 2 };

  /** What of the page's is under the lights or against them, and how far its first row's middle is from theirs. */
  const under = first =>
    ctx
      .evaluate(
        `(() => { const box = ${JSON.stringify(box)}, met = [];
          const meets = r => r.width && r.height && r.left < box.r + 8 && r.right > box.x && r.top < box.b && r.bottom > box.y;
          for (const el of document.querySelectorAll('main *')) {
            if (!el.checkVisibility()) continue;
            if (el.matches('button, a, input, select, [role="tab"], svg') && meets(el.getBoundingClientRect())) met.push(el.id || el.className?.baseVal || el.className || el.tagName);
            for (const node of el.childNodes) { if (node.nodeType !== 3 || !node.data.trim()) continue; const range = document.createRange(); range.selectNodeContents(node); if ([...range.getClientRects()].some(meets)) met.push(node.data.trim()); }
          }
          const r = document.querySelector(${JSON.stringify(first)}).getBoundingClientRect();
          return JSON.stringify({ met, off: Math.abs((r.top + r.bottom) / 2 - ${at.y}), left: r.left }); })()`,
      )
      .then(JSON.parse);

  const plugin = `(() => { window.__admin ||= window.peix.ext.register('admin', { places: [{ id: 'home', title: 'Databases', area: 'main', icon: '', open: el => { el.innerHTML = '<div style="padding: 10px 16px 10px calc(16px + var(--lights-room, 0px)); display: flex; gap: 14px; line-height: 22px"><b>Databases</b><input placeholder="a table"></div>'; } }] }); window.__admin.openPlace('home'); })()`;

  // what opens it, what its first row begins with, how it shuts
  const places = {
    list: { first: '#gbar .gbt' },
    prs: { key: 'KeyY', first: '#pptabs' },
    loops: { open: 'window.peix.loops()', shut: 'window.peix.loops()', first: '#lphd h1' },
    skills: { key: 'KeyA', first: '#skhd h1' },
    space: { key: 'KeyX', first: '#space .sphd h1' },
    plugin: { open: plugin, first: '#xmain b' },
    hidden: { key: 'KeyB', first: '#shead h2' },
    loopsAlone: { key: 'KeyB', open: 'window.peix.loops()', shut: 'window.peix.loops()', first: '#lphd h1' }, // beside no list (2026-12-24)
  };

  const seen = {};

  /** Each place opened: clear of the lights, level with them, its bare top row the window's. */
  const every = async size => {
    for (const [name, { key, open, shut = 'window.__admin.closePlace()', first }] of Object.entries(places)) {
      if (key) await ctx.key(key);
      if (open) await ctx.evaluate(open);
      await ctx.waitFor(`!!document.querySelector(${JSON.stringify(first)})?.checkVisibility()`, { what: name });
      await ctx.settle();
      const label = `${name}, ${size}`;
      const { met, off, left } = await under(first);

      ctx.assert.deepEqual(met, [], `${label}: nothing of the page's under the lights`);
      ctx.assert.ok(off <= 1, `${label}: its first row level with them, ${off} px off`);
      ctx.assert.deepEqual(await heard(20, 8), [1], `${label}: over the lights, the window's`);
      ctx.assert.deepEqual(await heard(80, at.y, 2), [1, 2], `${label}: beside them, a press, then a double-click`);
      await ctx.shot(label.replace(', ', '-'));
      seen[label] = left;
      if (open) await ctx.evaluate(shut);
      if (key) await ctx.key(key);
      await ctx.openChat(plain.id);
    }
  };

  await every('wide');
  const head = await rect('#shead');
  const list = await rect('#slist');

  ctx.assert.ok(list.y >= box.b + 4, `the list starts under them: ${list.y}`);
  ctx.assert.ok(list.y < head.b, `…above the toolbar's foot (${head.b}): no more room than they take`);
  ctx.assert.ok(before.y <= list.y, 'the list bar’s row tall enough already, or the list lowered');
  ctx.assert.equal((await posts('lights')).length, 1, 'one spot: said once, whatever was opened');

  // A project in view (⌥⌘P's first after ALL): its chip in the list's bar, after the lights.
  const pick = async row => {
    await ctx.key('KeyP');
    await ctx.waitFor(`document.querySelector('#pick')?.open`, { what: 'the project picker' });

    const name = await ctx.evaluate(
      `[...document.querySelectorAll('#picklist .pkrow .n')].map(n => n.firstChild.textContent)[${row}]`,
    );

    await ctx.evaluate(
      `(() => { const q = document.querySelector('#pickq'); q.value = ${JSON.stringify(name)}; q.dispatchEvent(new Event('input')); q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`,
    );

    await ctx.settle();
    return name;
  };

  const folder = await pick(1);

  ctx.assert.ok(await there('#gbar .gchip'), `${folder} in view`);
  ctx.assert.deepEqual((await under('#gbar .gbt')).met, [], 'a project in view: nothing under the lights');
  await ctx.shot('project');
  await pick(0);
  await ctx.openChat(plain.id);

  // The chat's row: beside its title the window's, on its words the title's, on a control the control's; under the row the
  // page's; behind a dialog nobody's.
  const words = await rect('#shead h2 .t');
  const more = await rect('#shead .hmore');
  const mid = words.y + words.h / 2;

  ctx.assert.ok(words.w < title.w / 2, `the title as wide as its words: ${words.w} of ${title.w}`);
  ctx.assert.deepEqual(await heard(words.r + 60, mid, 2), [1, 2], "beside the title: the window's");
  ctx.assert.ok(!(await there('#shead input.tedit')), '…and no renaming');
  ctx.assert.deepEqual(await heard(more.x + more.w / 2, more.y + more.h / 2), [], "the toolbar's ··· is its own");
  await ctx.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  ctx.assert.deepEqual(await heard(220, list.y + 200), [], 'the list under the row is the list’s');
  await ctx.openChat(plain.id);
  ctx.assert.deepEqual(await heard(words.x + words.w / 2, mid, 2), [], 'on its words: not the window’s');
  await ctx.waitFor(`!!document.querySelector('#shead input.tedit')`, { what: 'the title being renamed' });

  await ctx.evaluate(
    `document.querySelector('#shead input.tedit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
  );

  await ctx.evaluate(`document.querySelector('#settings').showModal()`);
  ctx.assert.deepEqual(await heard(words.r + 60, 5), [], 'a dialog open: no press is the window’s');
  await ctx.evaluate(`document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close())`);
  await ctx.settle();

  // The smallest window: PRs' head is two lines there, Space's three.
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 760,
    height: 520,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await every('small');

  // macOS's full screen: none on the page, no room, no press taken.
  await ctx.send('Emulation.clearDeviceMetricsOverride');
  await ctx.evaluate(`window.peixLights(null)`);
  await ctx.settle();
  ctx.assert.ok(!(await ctx.evaluate(`document.documentElement.hasAttribute('data-lights')`)), 'data-lights gone');
  ctx.assert.equal((await rect('#slist')).y, before.y, 'the list back at the top');
  ctx.assert.deepEqual(await heard(20, 8), [], 'no press is the title bar’s');
  return { at, seen };
}
