// The open chat's small measures, each once wrong in sight. What this checks: after a load the chat starts right under the
// header (it was measured on its way up, 8 px too tall); "You" stands over its bubble's edge, the time under the pointer
// on its inner side; the title stands beside the project's name, no hole where the funnel and an old bar were; the ＋
// menu's filled icons are filled, not outlined over; a right-click menu longer than the window stays inside it; and the
// × of a page's tab is whole.
export const meta = { server: true, fixture: 'auto', realMotion: true };

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.webkit = { messageHandlers: { hub: { postMessage: () => {} } } };`,
  });

  await ctx.openChat(two.id);
  await ctx.reload();
  await ctx.waitFor(`!('gin' in document.documentElement.dataset)`, { what: 'the board arrived', timeout: 10_000 });

  out.head = await ctx.evaluate(
    `[document.querySelector('#chat').style.getPropertyValue('--float-h'), document.querySelector('#shead').offsetHeight + 'px']`,
  );

  ctx.assert.equal(out.head[0], out.head[1], 'the chat starts under the header');

  const edges = await ctx.evaluate(`(() => {
    const right = el => el.getBoundingClientRect().right, left = el => el.getBoundingClientRect().left;
    const word = document.querySelector('#log .msg.user .who > span'), time = document.querySelector('#log .msg.user .who > span + span');
    return { you: right(document.querySelector('#log .msg.user .bubble')) - right(word), inner: right(time) < left(word),
      title: left(document.querySelector('#shead h2 .t')) - right(document.querySelector('#shead h2 .repo')) };
  })()`);

  out.edges = edges;
  ctx.assert.ok(edges.you >= 0 && edges.you <= 6, `"You" at its bubble's edge: ${edges.you}`);
  ctx.assert.ok(edges.inner, 'the time on its inner side');
  ctx.assert.ok(edges.title > 0 && edges.title <= 24, `the title beside the name: ${edges.title}`);

  // the ＋ menu: a filled icon has no outline, an outlined one no fill
  await ctx.key('KeyT');
  await ctx.waitFor(`document.querySelector('#ptabsB .pnew')`, { what: 'a pane with its ＋' });
  await ctx.evaluate(`document.querySelector('#ptabsB .pnew').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the ＋ menu' });

  out.icons = await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm .cgl .ic')].map(ic => (st => [ic.classList.contains('st'), st.fill !== 'none', st.stroke !== 'none'])(getComputedStyle(ic)))`,
  );

  ctx.assert.ok(out.icons.some(([st]) => !st) && out.icons.some(([st]) => st), 'both kinds of icon in it');
  for (const [st, filled, lined] of out.icons) ctx.assert.deepEqual([filled, lined], [!st, st]);
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  // a page's tab: its × whole
  await ctx.key('KeyG');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the PR picker' });

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`document.querySelector('.ptab.on.addr > .x')`, { what: 'the page in front' });
  await ctx.sleep(400); // it grows in

  out.close = await ctx.evaluate(
    `(x => [x.offsetWidth, x.parentElement.getBoundingClientRect().right - x.getBoundingClientRect().right])(document.querySelector('.ptab.on.addr > .x'))`,
  );

  ctx.assert.equal(out.close[0], 15);
  ctx.assert.ok(out.close[1] >= 0, `inside its tab: ${out.close[1]}`);

  // a card's menu in a short window
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1700,
    height: 500,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.evaluate(
    `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 })); })(document.querySelector('#slist > .card .title'))`,
  );

  out.menu = await ctx.evaluate(
    `(menu => (r => ({ top: r.top, bottom: r.bottom, long: menu.classList.contains('long'), scrolls: menu.scrollHeight > menu.clientHeight }))(menu.getBoundingClientRect()))(document.querySelector('#ctxm'))`,
  );

  ctx.assert.ok(out.menu.top >= 0 && out.menu.bottom <= 500, `inside the window: ${JSON.stringify(out.menu)}`);
  ctx.assert.ok(out.menu.long && out.menu.scrolls, 'closer rows, and the rest a scroll away');
  return out;
}
