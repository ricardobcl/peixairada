// The end of a reply printed while the drawer changes size (2026-12-27). The page tells the PTY its new size and holds
// what comes until the repaint for it is in; what the claude had drawn for the size before came in the same wait, was put
// on the new grid rows off, and the repaint's clear took a reply's last lines, on the page alone, until the chat was
// opened again. The holder says where in the output the PTY took the size, and what came before it is drawn first.
// It took a reply that ended within a few ms of the resize. Here every run has one: from the middle of a reply what the
// socket brings waits, in order, until the page has asked for its new size, as it would on a busy page.
export const meta = { realMotion: true, server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];
  const out = {};

  const height = px =>
    ctx.send('Emulation.setDeviceMetricsOverride', { width: 1700, height: px, deviceScaleFactor: 0, mobile: false });

  await ctx.evaluate(`(() => {
    const { send } = WebSocket.prototype;
    const text = new TextDecoder();
    const late = (window.late = { armed: false, ended: false, times: 0, kept: [] });

    Object.defineProperty(WebSocket.prototype, 'onmessage', {
      configurable: true,
      set(heard) {
        this.addEventListener('message', event => {
          if (!late.armed) return heard.call(this, event);
          late.kept.push(() => heard.call(this, event));
          if (typeof event.data !== 'string' && text.decode(event.data).includes('✻ Done in')) late.ended = true;
        });
      },
    });

    WebSocket.prototype.send = function (data) {
      send.call(this, data);
      if (!late.armed || !String(data).includes('"resize"')) return;
      setTimeout(() => {
        late.armed = false;
        late.times++;
        for (const hear of late.kept.splice(0)) hear();
      });
    };
  })()`);

  await height(1000);
  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  /** On the screen: a reply to these words, whole. */
  const whole = words =>
    `(rows => (said => said >= 0 && rows.findLastIndex(row => row.includes('✻ Done in')) > said)(rows.findLastIndex(row => row.includes('echo "${words}"'))))(window.peix.screen(0))`;

  // a full screen, with lines above it: a grid that grows then brings some of them back down
  for (let index = 0; index < 4; index++) {
    await ctx.type(`first ${index}\r`);
    await ctx.waitFor(whole(`first ${index}`), { what: `first ${index}, answered` });
  }

  await ctx.sleep(1200); // the drawer's place, settled

  const lost = [];

  for (const [index, px] of [1090, 1000, 1120, 960].entries()) {
    const words = `late ${index}`;

    await ctx.type(`${words}\r`);

    await ctx.waitFor(`window.peix.screen(0).some(row => row.includes('You said: ${words}'))`, {
      what: `${words}, begun`,
    });

    await ctx.evaluate(`Object.assign(window.late, { armed: true, ended: false })`);
    await ctx.waitFor(`window.late.ended`, { what: `${words}: the end of its reply, on its way` });
    await height(px);
    await ctx.waitFor(`window.late.times === ${index + 1}`, { what: `${words}: the new size asked for` });
    await ctx.sleep(900); // the repaint, and the grid it is for

    if (!(await ctx.evaluate(whole(words)))) lost.push({ words, px, end: (await ctx.screen()).slice(-14) });
  }

  out.lost = lost;
  await ctx.shot('late-lines');
  ctx.assert.deepEqual(lost, [], 'the last line of each reply is on the screen');
  return out;
}
