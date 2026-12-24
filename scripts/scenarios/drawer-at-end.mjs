// A drawer switched to comes up at its end (2026-10-29): in WebKit, a chat clicked open sometimes showed its drawer
// scrolled to the very top of its scrollback, and stuck there. The attach's reset shrinks xterm's scroll area, WebKit
// clamps the old scroll position to 0 and says so with a scroll event a frame later — after the snapshot has been
// parsed, before xterm has put its scrollbar back at the end — and xterm reads that 0 as a hand scrolling to the top.
// Chrome sends no such event, so it is made here: once the new snapshot is in and xterm has drawn it (two frames), the
// scroller is put at 0 and the browser says so with its own scroll event, as WebKit's comes. Each switch must end at
// the bottom, the prompt on screen, and new output followed; a scroll after the drawer has settled is the hand's, and
// stays.
//   And a place opened over the chat and shut moves nothing (2026-12-28): a drawer under the header (`.under`: its screen
// has room) came back some rows up, its end below the fold, for the chat was laid out for a moment with a header of no
// height; one you had scrolled up went to its end when lines came meanwhile. The scroller stands where the screen does:
// the next turn of the wheel goes on from there.
export const meta = { realMotion: true, server: true, fixture: 'auto', fake: true };

export default async function (ctx) {
  const [chatA, chatB] = ctx.fixture.chats;
  const out = { switches: [] };

  for (const id of [chatA.id, chatB.id]) {
    await ctx.openChat(id);
    await ctx.key('KeyC');
    await ctx.waitPrompt(15000);

    for (let index = 0; index < 12; index++) {
      await ctx.type(`line ${index} of ${id.slice(0, 4)}\r`);
      await ctx.sleep(250);
    }
  }

  await ctx.sleep(1200);
  await ctx.settle();
  const VP = `document.querySelector('#termBody .xterm-viewport')`;

  const view = () =>
    ctx.evaluate(`(() => { const v = ${VP}, rows = window.peix.screen(0);
    return { top: Math.round(v.scrollTop), max: v.scrollHeight - v.clientHeight, prompt: rows.some(r => /^❯/.test(r)), lines: window.peix.buffer().length }; })()`);

  for (const [label, to] of [
    ['a', chatA],
    ['b', chatB],
    ['a again', chatA],
  ]) {
    const term = await ctx.evaluate(`window.peix.session(${JSON.stringify(to.id)}).terminal.id`);

    // WebKit's late scroll event, once the new snapshot is parsed: the buffer is the new drawer's and long. (Not made in
    // Firefox, which tells of it and of xterm's own scroll in one event: its switch as it is)
    const late = ctx.firefox ? '' : `${VP}.scrollTop = 0;`;

    const stale = ctx.evaluate(`new Promise(done => { const t0 = performance.now();
      (function look() {
        const st = window.peix.state();
        if (st.termId === ${JSON.stringify(term)} && window.peix.buffer().length > window.peix.term(0).rows + 20) {
          return requestAnimationFrame(() => requestAnimationFrame(() => { ${late} done(Math.round(performance.now() - t0)); }));
        }
        if (performance.now() - t0 > 3000) return done(null);
        setTimeout(look, 2);
      })(); })`);

    await ctx.evaluate(`document.querySelector('#slist > .card[data-id="${to.id}"] .title').click()`);
    const at = await stale;

    ctx.assert.ok(at !== null, `${label}: the snapshot came in`);
    await ctx.sleep(1500);
    const viewed = await view();

    out.switches.push({ label, staleAt: at, ...viewed });
    ctx.assert.ok(viewed.max > 0, `${label}: the drawer has scrollback to be at the top of (${viewed.max})`);

    ctx.assert.ok(
      viewed.max - viewed.top <= 2,
      `${label}: the drawer is at its end, not scrolled up (${viewed.top} of ${viewed.max})`,
    );

    ctx.assert.ok(viewed.prompt, `${label}: the prompt is on screen`);
  }

  // still following: a new turn's lines land at the end and the view goes with them
  await ctx.type('one more\r');
  await ctx.sleep(1200);
  const more = await view();

  ctx.assert.ok(more.max - more.top <= 2 && more.prompt, `new output followed (${more.top} of ${more.max})`);
  // a scroll once the drawer has settled is a hand's, and stays
  await ctx.evaluate(`(v => { v.scrollTop = 0; v.dispatchEvent(new Event('scroll')); })(${VP})`);
  await ctx.sleep(600);
  const hand = await view();

  ctx.assert.ok(
    hand.top < hand.max / 2 && !hand.prompt,
    `a scroll after it settled is kept (${hand.top} of ${hand.max})`,
  );

  out.hand = hand;

  // a place over the chat, and gone: the drawer is where it was, at its end or where a hand left it
  const write = text =>
    ctx.evaluate(`new Promise(done => window.peix.xt(0).write(${JSON.stringify(text)}, () => done(true)))`);

  const stands = () =>
    ctx.evaluate(`(() => { const xt = window.peix.xt(0), b = xt.buffer.active, v = ${VP}, row = xt.element.querySelector('.xterm-screen').offsetHeight / xt.rows;
    return { row: b.viewportY, end: b.baseY, scroller: Math.round(v.scrollTop / row), last: Math.round((v.scrollHeight - v.clientHeight) / row) }; })()`);

  const place = async id => {
    await ctx.evaluate(`document.querySelector('#rail [data-place="${id}"]').click()`);
    await ctx.settle();
    await ctx.sleep(300); // the scroll's event is told a frame or two later
  };

  await write('\x1b[2J\x1b[H'); // its screen has room again, its scrollback is kept

  await ctx.waitFor(`document.querySelector('#term').classList.contains('under')`, {
    what: 'the drawer under the header',
    timeout: 6000,
  });

  await ctx.settle();
  out.places = [];

  /** @type {[string, number, number][]} what it is, the rows a hand left it up, the lines that come meanwhile */
  const cases = [
    ['at its end', 0, 0],
    ['a row up', 1, 0],
    ['at its end, lines meanwhile', 0, 4],
    ['two rows up, lines meanwhile', 2, 4],
  ];

  for (const [label, up, lines] of cases) {
    await ctx.evaluate(`window.peix.xt(0).scrollToBottom()`);
    await ctx.sleep(300); // its scroller follows at the next frame

    if (up) {
      await ctx.evaluate(
        `(xt => { ${VP}.scrollTop -= ${up} * xt.element.querySelector('.xterm-screen').offsetHeight / xt.rows; })(window.peix.xt(0))`,
      );
    }

    await ctx.sleep(300);
    const before = await stands();

    ctx.assert.equal(before.end - before.row, up, `${label}, to begin with: ${JSON.stringify(before)}`);
    await place('skills');

    if (lines) {
      await write(`\x1b[999;1H${'a late line\r\n'.repeat(lines)}`);
      await ctx.sleep(300); // xterm sizes its scroll area at the next frame, the chat still covered
    }

    await place('chats');
    const after = await stands();

    out.places.push({ label, before, after });
    const row = up ? before.row : before.end + lines;

    ctx.assert.deepEqual(
      after,
      { row, end: before.end + lines, scroller: row, last: before.end + lines },
      `${label}: a place opened and shut moves nothing`,
    );
  }

  return out;
}
