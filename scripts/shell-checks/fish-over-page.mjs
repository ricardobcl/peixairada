// The fish's box and the pages of the pane (2026-12-24): over the list it leaves a page beside it where it is, alive over
// it or not; with the list hidden it stands over the column itself, where a page, a native view, goes down for it as under
// a dialog, a press there is the board's, and put away the page is back. Its keys (2026-12-28): the box has them, opened from the
// launcher too and as the list comes and goes; Esc gives them back to the page, and a press on the page puts it away.
export const meta = {};

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;

  await ctx.board();
  await ctx.openChat(plain.id);
  const url = ctx.solid('0000ff');

  await ctx.link(url);
  const { key } = await ctx.halfOf(url);

  const up = async want => {
    const t0 = Date.now();

    while ((await ctx.win()).panes[key]?.up !== want && Date.now() - t0 < 10_000) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    return (await ctx.win()).panes[key];
  };

  // with nothing waiting it goes about under the words, off the water's middle (2026-12-28)
  const swims = `(() => {
    const [fish, water] = ['.fishcv', '#fishBox .fbtop'].map(part => document.querySelector(part)?.getBoundingClientRect());
    const middle = fish?.y + fish?.height / 2;
    return !!fish?.height && middle > water.top && middle < water.bottom;
  })()`;

  const press = selector => ctx.js(`document.querySelector(${JSON.stringify(selector)}).click(); return true`);

  const { status } = await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: {} }),
  });

  ctx.assert.equal(status, 200);
  await ctx.until(`!!document.querySelector('#sbSwim .fhit')`, 'the fish answers');
  ctx.assert.equal((await up(true))?.up, true);

  await press('#sbSwim .fhit');
  await ctx.until(swims, 'it is alive in its water');
  await ctx.settle();
  ctx.assert.equal((await ctx.win()).panes[key].up, true, 'over the list: the page stays');
  await ctx.shot('fish-by-page');
  await press('#fishBox [data-fb="shut"]');

  await press('#rail [data-rail="list"]');
  await ctx.until(`document.querySelector('#sessions').getBoundingClientRect().width === 0`, 'the list hidden');
  await press('#sbSwim .fhit');
  await ctx.until(`document.querySelector('#fishBox').classList.contains('over')`, 'its box over the column');
  ctx.assert.equal((await up(false))?.up, false, 'the page down under it');
  await ctx.until(swims, 'alive there too');
  const { zoom, webTop } = await ctx.win();

  const mid = await ctx.js(
    `const r = document.querySelector('#fishBox').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`,
  );

  const at = { x: mid.x * zoom, y: webTop + mid.y * zoom };

  ctx.assert.equal(await ctx.ask('hit', at), 'BoardWebView', "a press on it is the board's");
  await ctx.shot('fish-over-page');
  await press('#fishBox [data-fb="shut"]');
  ctx.assert.equal((await up(true))?.up, true, 'the page back');

  // …and open as the list comes and goes
  await press('#rail [data-rail="list"]');
  await ctx.until(`document.querySelector('#sessions').getBoundingClientRect().width > 0`, 'the list back');
  await press('#sbSwim .fhit');
  await ctx.until(swims, 'its box over the list');

  // a list back and gone within one frame is no change to who watches its size
  await ctx.js(`await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); return true`);
  await press('#rail [data-rail="list"]');
  ctx.assert.equal((await up(false))?.up, false, 'the list hidden under it: the page goes down');
  await press('#rail [data-rail="list"]');
  ctx.assert.equal((await up(true))?.up, true, 'the list back: so is the page');

  // ---- whose the keys are
  const keys = async (want, what) => {
    const t0 = Date.now();
    let who = await ctx.ask('keys');

    while (who !== want && Date.now() - t0 < 5000) {
      await new Promise(resolve => setTimeout(resolve, 100));
      who = await ctx.ask('keys');
    }

    await ctx.settle(); // and they stay there
    ctx.assert.equal(await ctx.ask('keys'), want, what);
  };

  const type = key =>
    ctx.js(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', code: '${key}', bubbles: true, cancelable: true })); return true`,
    );

  await keys('board', 'the list back: the keys are the box’s yet');
  await type('Escape');
  await keys(key, 'Esc: back to the page');

  await ctx.key('KeyL');
  await ctx.until(`!!document.querySelector('dialog[open] input')`, 'the launcher');

  await ctx.js(
    `const ask = document.querySelector('dialog[open] input'); ask.value = 'Ask the fish'; ask.dispatchEvent(new Event('input', { bubbles: true })); return true`,
  );

  await ctx.until(`/^Ask the fish/.test(document.querySelector('#picklist .pkrow.sel .n')?.textContent)`, 'its row');
  await type('Enter');
  await ctx.until(`document.activeElement.id === 'fishAsk'`, 'its box, from the launcher');
  await keys('board', 'from the launcher, over a page');

  await ctx.ask('keys', { press: key });
  await ctx.until(`document.querySelector('#fishBox').hidden`, 'a press on the page puts it away');
  await keys(key, 'and the page has them');
  return { at };
}
