// The properties' switch in a narrow window (2026-12-14): under 1280 px the column gives way to the chat, and its switch
// at the header's right end lays it over the chat's right side instead of doing nothing. What this checks: at 1100 px
// the column is away and the switch unpressed; a press lays it over the chat — inside the chat's sheet, under the
// header, at its right edge — pressed; a press in it (a value's menu) keeps it; a press elsewhere puts it away; the
// window grown wide again it is the column beside the chat, as its pref says, and nothing lies over anything. ⌥⌘F is
// the switch's press (2026-12-14), wide and narrow.
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};

  const size = width =>
    ctx
      .send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
      .then(() => ctx.settle());

  const read = () =>
    ctx.evaluate(`(() => {
      const props = document.querySelector('#props'), chat = document.querySelector('#chat').getBoundingClientRect();
      const head = document.querySelector('#shead').getBoundingClientRect(), box = props.getBoundingClientRect();
      return { pressed: document.querySelector('#propsBtn').getAttribute('aria-pressed'), shown: getComputedStyle(props).display !== 'none',
        over: props.classList.contains('over'), inChat: box.left >= chat.left && Math.round(box.right) <= Math.round(chat.right) + 1,
        underHead: Math.round(box.top) >= Math.round(head.bottom) - 1, right: Math.round(chat.right - box.right), width: Math.round(box.width) };
    })()`);

  await ctx.openChat(two.id);
  await ctx.waitFor(`!!document.querySelector('#propsBtn')`, { what: 'the switch' });
  await size(1100);
  out.narrow = await read();

  ctx.assert.deepEqual([out.narrow.pressed, out.narrow.shown], ['false', false], 'narrow: the column away, unpressed');

  await ctx.evaluate(`document.querySelector('#propsBtn').click()`);
  await ctx.settle();
  out.over = await read();

  ctx.assert.deepEqual(
    [out.over.pressed, out.over.shown, out.over.over, out.over.inChat, out.over.underHead, out.over.right],
    ['true', true, true, true, true, 0],
    `pressed: the column over the chat's right side, under the header: ${JSON.stringify(out.over)}`,
  );

  await ctx.shot('1-over-light', { x: 0, y: 0, width: 1100, height: 900 });
  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await ctx.settle();
  await ctx.shot('2-over-dark', { x: 0, y: 0, width: 1100, height: 900 });
  await ctx.send('Emulation.setEmulatedMedia', { features: [] });

  // a value's menu, from in it, keeps it; a press on the transcript puts it away
  await ctx.evaluate(`document.querySelector('#props [data-val="status"]').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the status menu' });
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);
  ctx.assert.equal((await read()).over, true, 'a press in it keeps it');

  const log = await ctx.evaluate(
    `(r => ({ x: r.left + 40, y: r.top + r.height / 2 }))(document.querySelector('#log').getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: log.x,
    y: log.y,
    button: 'left',
    clickCount: 1,
  });

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: log.x,
    y: log.y,
    button: 'left',
    clickCount: 1,
  });

  await ctx.settle();
  out.away = await read();
  ctx.assert.deepEqual([out.away.pressed, out.away.shown], ['false', false], 'a press elsewhere puts it away');

  // narrower still, and wide again with it over: the column beside the chat, as the pref says
  await size(900);
  await ctx.evaluate(`document.querySelector('#propsBtn').click()`);
  await ctx.settle();
  ctx.assert.equal((await read()).over, true, 'at 900 px too');
  await ctx.shot('3-over-900', { x: 0, y: 0, width: 900, height: 900 });
  await size(1700);
  out.wide = await read();

  ctx.assert.deepEqual(
    [out.wide.pressed, out.wide.shown, out.wide.over],
    ['true', true, false],
    `wide again: the column beside the chat, nothing over it: ${JSON.stringify(out.wide)}`,
  );

  // ⌥⌘F: the switch's press, from anywhere
  await ctx.key('KeyF');
  await ctx.settle();
  ctx.assert.deepEqual((await read()).pressed, 'false', '⌥⌘F puts the column away');
  ctx.assert.equal(await ctx.evaluate(`peix.prefs().gProps`), false, '…and says so in the pref');
  await ctx.key('KeyF');
  await ctx.settle();
  ctx.assert.deepEqual((await read()).shown, true, 'and again brings it back');
  await size(1100);
  await ctx.key('KeyF');
  await ctx.settle();
  ctx.assert.equal((await read()).over, true, 'narrow, over the chat');

  return out;
}
