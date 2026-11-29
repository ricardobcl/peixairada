// Paint on the board names what a part is made of (2026-11-29; the nearest colour before, so a card's ground — the
// panel and the frame mixed — read as the chat's). What this checks, in the maker on Tokyo Night's light half (Day): a
// click on a card's ground names the panel first, about 62 %, and the frame beside it, about 38 %; on its title, the text, its
// ground's tabs still there; on the transcript's ground, the chat's ground alone; and the board as it was after each
// click — no colour left moved, no transition run.
export const meta = {
  server: true,
  fixture: 'auto',
  prefs: { theme: 'tokyo-night', look: 'light', skinFollow: false },
};

export default async function (ctx) {
  const out = {};
  const [open, other] = ctx.fixture.chats;

  await ctx.openChat(open.id);

  const hit = async (key, code, vk, modifiers = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers });
    }

    await ctx.settle();
  };

  // the mouse's own click at a point of an element: `at` from its rect
  const press = async (selector, at) => {
    const spot = await ctx.evaluate(
      `(r => (${at})(r))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
    );

    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...spot });

    for (const type of ['mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', {
        type,
        ...spot,
        button: 'left',
        buttons: type === 'mousePressed' ? 1 : 0,
        clickCount: 1,
      });
    }
  };

  /** The popover as it reads: its tabs, the one selected, the colour it edits, its line. */
  const popover = () =>
    ctx
      .evaluate(
        `JSON.stringify((pop => pop.hidden ? null : { tabs: [...pop.querySelectorAll('[data-pk]')].map(b => b.textContent),
          on: pop.querySelector('[data-pk][aria-selected="true"]')?.textContent ?? null,
          key: pop.querySelector('.tphead code').textContent, say: pop.querySelector('.tphead small').textContent })(document.querySelector('#tpPop')))`,
      )
      .then(JSON.parse);

  const tokens = () =>
    ctx.evaluate(
      `JSON.stringify(['--bg', '--panel', '--crust', '--ink'].map(name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()))`,
    );

  /** A click on the board while painting, and the popover it brings. */
  const paintAt = async (selector, at, what) => {
    await ctx.evaluate(`document.querySelector('#tpPop').hidden = true`);
    const started = Date.now();

    await press(selector, at);
    await ctx.waitFor(`!document.querySelector('#tpPop').hidden`, { what });
    out[`${what} ms`] = Date.now() - started;
    return popover();
  };

  // the maker on Tokyo Night as the board has it, its light half, painted on
  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#themes').open`, { what: 'the grid' });

  await ctx.waitFor(`document.querySelector('#themegrid .tt.sel .nmt')?.textContent === 'Tokyo Night'`, {
    what: 'Tokyo Night',
  });

  await hit('e', 'KeyE', 69, 2);
  await ctx.waitFor(`document.querySelector('#tmaker').open`, { what: 'the maker on Tokyo Night' });
  await ctx.evaluate(`document.querySelector('#tmHalf [data-half="light"]').click()`);
  await ctx.waitFor(`document.documentElement.dataset.skin === 'draft-light'`, { what: 'its light half worn' });
  await ctx.evaluate(`document.querySelector('#tmPaint').click()`);

  await ctx.waitFor(`document.querySelector('#tpaint').open && !document.querySelector('#tmaker').open`, {
    what: 'painting',
  });

  await ctx.settle();
  const before = await tokens();
  const card = `#slist > .card[data-id="${other.id}"]`;

  // a card's ground, where it has no words: the panel and the frame, the panel first
  const ground = await paintAt(
    card,
    `r => ({ x: Math.round(r.right - 6), y: Math.round(r.bottom - 5) })`,
    'a card’s ground',
  );

  // shares as read back: the mix's weights to a point or two
  const share = (tab, key) => +new RegExp(`^Ground · ${key} (\\d+)%$`).exec(tab || '')?.[1];

  ctx.assert.equal(ground.key, 'panel', `a card's ground: the panel first (${JSON.stringify(ground)})`);
  ctx.assert.equal(ground.tabs.length, 2, 'two colours in it');

  ctx.assert.ok(
    Math.abs(share(ground.tabs[0], 'panel') - 62) <= 2 && Math.abs(share(ground.tabs[1], 'crust') - 38) <= 2,
    `the panel 62 %, the frame 38 % (${ground.tabs.join(', ')})`,
  );

  ctx.assert.match(ground.say, /^6\d% of this part, mixed with crust$/, 'the line says the mix');
  ctx.assert.equal(await tokens(), before, 'the board as it was: no colour left moved');
  await ctx.shot('card-ground');

  // its title: the text, selected, and the ground's two beside it
  const title = await paintAt(
    `${card} .trow .title`,
    `r => ({ x: Math.round(r.left + 6), y: Math.round(r.top + r.height / 2) })`,
    'a card’s title',
  );

  ctx.assert.deepEqual(
    [title.key, title.on, title.tabs],
    ['ink', 'Text · ink', [...ground.tabs, 'Text · ink']],
    `a card's title: its text, its ground's beside it (${JSON.stringify(title)})`,
  );

  // the transcript's ground: the chat's, alone
  const chat = await paintAt(
    '#log',
    `r => ({ x: Math.round(r.left + 12), y: Math.round(r.bottom - 60) })`,
    'the chat’s ground',
  );

  ctx.assert.deepEqual([chat.key, chat.tabs], ['bg', []], `the chat's ground, alone (${JSON.stringify(chat)})`);
  ctx.assert.equal(await tokens(), before, 'still as it was');

  ctx.assert.equal(
    await ctx.evaluate(`document.getAnimations().filter(a => a instanceof CSSTransition).length`),
    0,
    'no transition left running by the clicks',
  );

  return out;
}
