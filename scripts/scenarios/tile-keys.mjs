// The tiles by the keys (2026-11-25), Auto-tiling on and the column split: ⌥⌘←→↑↓ take the keys to the tile that
// way by where it stands (of several, the one the keys were in last), ⌥⌘⇧ + an arrow moves the tile — two side by side trade
// places, none that way and it is that whole side —, ⌘D / ⇧⌘D a new zsh in a tile cut side by side / one over the
// other whatever its shape, ⌥⌘⇧T a zsh on a tab where the keys are, never a tile. What this keeps honest: the tree (state().tiles) and the boxes after each key; no
// terminal attached again by a move; at an edge nothing moves, the chat neither; the switch off, the keys as ever
// (⌥⌘↑↓ the list's chats).
export const meta = { server: true, fake: true, fixture: 'auto', prefs: { autoTile: true } };

const grp = tile => `document.querySelector('#groups > .grp[data-g="${tile}"]')`;

const box = (ctx, tile) =>
  ctx
    .evaluate(
      `(() => { const e = ${grp(tile)}; if (!e || e.hidden) return 'null'; const r = e.getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }); })()`,
    )
    .then(JSON.parse);

// what the room checks read (2026-11-26, tileSizes: each tile's box and body by the tree) is the tiles as laid out
const sized = async (ctx, what) => {
  await ctx.settle();

  const off = await ctx
    .evaluate(
      `JSON.stringify(Object.entries(window.peix.tileSizes()).map(([g, z]) => { const e = document.querySelector('#groups > .grp[data-g="' + g + '"]'), r = e.getBoundingClientRect(), b = e.querySelector('.gbody').getBoundingClientRect(); return [+g, Math.max(Math.abs(z.w - r.width), Math.abs(z.h - r.height), Math.abs(z.bw - b.width), Math.abs(z.bh - b.height))]; }))`,
    )
    .then(JSON.parse);

  ctx.assert.ok(
    off.every(([, drift]) => drift < 1.5),
    `${what}: the tree's sizes are the tiles' own, to a pixel (${JSON.stringify(off)})`,
  );
};

const right = (anchor, other) => other.x >= anchor.x + anchor.w - 1;
const below = (anchor, other) => other.y >= anchor.y + anchor.h - 1;

const tiles = ctx => ctx.peix('state().tiles');
const focus = ctx => ctx.peix('state().focusG');

export default async function (ctx) {
  const shift = code =>
    ctx.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: 'x', metaKey: true, altKey: true, shiftKey: true, bubbles: true, cancelable: true }))`,
    );

  const ctrlAlt = code =>
    ctx.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: 'x', metaKey: true, altKey: true, ctrlKey: true, bubbles: true, cancelable: true }))`,
    );

  const cmdShift = code =>
    ctx.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(code.replace(/^(?:Key|Digit)/, '').toLowerCase())}, metaKey: true, shiftKey: true, bubbles: true, cancelable: true }))`,
    );

  const go = async (code, want, what) => {
    await ctx.key(code);
    await ctx.waitFor(`window.peix.state().focusG === ${want}`, { what });
  };

  const chat = ctx.fixture.chats[1];
  const other = ctx.fixture.chats[0];

  const walk = async (from, to) => {
    // ⌥⌘↑ or ↓, whichever way the list has `to` from `from`
    const ids = await ctx
      .evaluate(`JSON.stringify([...document.querySelectorAll('#slist > .card')].map(x => x.dataset.id))`)
      .then(JSON.parse);

    await ctx.key(ids.indexOf(to) < ids.indexOf(from) ? 'ArrowUp' : 'ArrowDown');
    await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(to)}`, { what: 'the next chat in the list' });
  };

  await ctx.openChat(chat.id);
  // one half, the setting on: ⌥⌘↑↓ are the list's still
  await walk(chat.id, other.id);
  await walk(other.id, chat.id);

  await ctx.waitFor(`document.querySelector('#log')?.dataset.sid === ${JSON.stringify(chat.id)}`, {
    what: 'its transcript',
  });

  await ctx.key('KeyC');
  await ctx.waitPrompt();

  // ⌘D from one half: split side by side. Then ←→ between the halves, ↑ nothing — and the chat stays
  await ctx.cmd('KeyD');

  await ctx.waitFor(`window.peix.state().split === true && window.peix.term(1).ws === 1`, {
    what: 'the zsh in the second half',
  });

  ctx.assert.equal(await ctx.peix('state().stacked'), false, '⌘D: side by side');
  await go('ArrowLeft', 0, "⌥⌘← to claude's half");
  await go('ArrowRight', 1, '⌥⌘→ back');
  await ctx.key('ArrowUp');
  ctx.assert.equal(await focus(ctx), 1, 'nothing above: the keys stay');
  ctx.assert.equal(await ctx.peix('state().current'), chat.id, '…and so does the chat');

  // a third tile, under the zsh: ↑↓ between the two on the right, ← to claude's, → back to the one of them the keys were
  // in last (2026-11-25, later: i3's focus stack), whichever that is
  await ctx.cmd('KeyT');
  await ctx.waitFor(`window.peix.state().tiles && window.peix.term(2).ws === 1`, { what: 'a third tile' });

  ctx.assert.deepEqual(
    await tiles(ctx),
    { d: 'row', r: 0.5, a: { g: 0 }, b: { d: 'col', r: 0.5, a: { g: 1 }, b: { g: 2 } } },
    'cut one over the other',
  );

  await go('ArrowUp', 1, '⌥⌘↑ to the top right');
  await go('ArrowDown', 2, '⌥⌘↓ to the bottom right');
  await go('ArrowLeft', 0, "⌥⌘← to claude's");
  await go('ArrowRight', 2, '⌥⌘→ back to the bottom one, the last of them');
  await go('ArrowUp', 1, '⌥⌘↑ to the top right');
  await go('ArrowLeft', 0, "⌥⌘← to claude's again");
  await go('ArrowRight', 1, '⌥⌘→ now to the top one');
  await go('ArrowDown', 2, '⌥⌘↓ to the bottom right again');

  // ⇧⌘D on that wide tile: one over the other all the same, not side by side as its shape would cut it
  await cmdShift('KeyD');

  await ctx.waitFor(`JSON.stringify(window.peix.state().tiles).includes('"g":3') && window.peix.term(3).ws === 1`, {
    what: 'a fourth tile, attached',
  });

  ctx.assert.deepEqual(
    (await tiles(ctx)).b.b,
    { d: 'col', r: 0.5, a: { g: 2 }, b: { g: 3 } },
    '⇧⌘D cut it one over the other',
  );

  ctx.assert.equal(await focus(ctx), 3, 'the keys in the new tile');
  await ctx.shot('cut');

  // ⌥⌘⇧ is i3's move (2026-11-25, later); the tree read as i3's lists — here claude's | (1 / 2 / 3), the keys in 3.
  const moved = async (code, want, what) => {
    await shift(code);

    await ctx.waitFor(
      `JSON.stringify((function s(n) { return 'g' in n ? n.g : [n.d, s(n.a), s(n.b)]; })(window.peix.state().tiles)) === ${JSON.stringify(JSON.stringify(want))}`,
      { what },
    );
  };

  const ids = await Promise.all([0, 1, 2, 3].map(tile => ctx.peix(`term(${tile}).id`)));

  // ← out of its stack: a column of its own between claude's and the stack — nothing cut in two, nothing re-attached
  await moved('ArrowLeft', ['row', 0, ['row', 3, ['col', 1, 2]]], 'the fourth a column of its own');
  ctx.assert.equal(await focus(ctx), 3, 'the keys went with it');
  await ctx.settle();
  let boxes = await Promise.all([0, 3, 1, 2].map(tile => box(ctx, tile)));

  ctx.assert.ok(
    right(boxes[0], boxes[1]) &&
      right(boxes[1], boxes[2]) &&
      below(boxes[2], boxes[3]) &&
      Math.abs(boxes[1].h - boxes[0].h) <= 2,
    `0 | 3 | 1 over 2: ${JSON.stringify(boxes)}`,
  );

  ctx.assert.deepEqual(
    await Promise.all([0, 1, 2, 3].map(tile => ctx.peix(`term(${tile}).id`))),
    ids,
    'the same terminals in the same tiles',
  );

  ctx.assert.ok(
    (await Promise.all([0, 1, 2, 3].map(tile => ctx.peix(`term(${tile}).ws`)))).every(readyState => readyState === 1),
    'every tile still attached',
  );

  // ← again, in a row now: it and claude's trade places
  await moved('ArrowLeft', ['row', 3, ['row', 0, ['col', 1, 2]]], "traded with claude's");
  await moved('ArrowRight', ['row', 0, ['row', 3, ['col', 1, 2]]], 'and back');
  // → into the stack across the arrow: after the one of it the keys were in last (2), at its foot
  await moved('ArrowRight', ['row', 0, ['col', 1, ['col', 2, 3]]], 'into the stack, under 2');
  // ↑ in the stack: trades with 2, then 1; at its top, out: the whole top of the column
  await moved('ArrowUp', ['row', 0, ['col', 1, ['col', 3, 2]]], 'over 2');
  await moved('ArrowUp', ['row', 0, ['col', 3, ['col', 1, 2]]], 'over 1');
  await moved('ArrowUp', ['col', 3, ['row', 0, ['col', 1, 2]]], 'the whole top');
  const tree = await tiles(ctx);

  await ctx.settle();
  boxes = await Promise.all([3, 0, 1].map(tile => box(ctx, tile)));

  ctx.assert.ok(
    below(boxes[0], boxes[1]) && below(boxes[0], boxes[2]) && boxes[0].w > boxes[1].w + boxes[2].w - 20,
    `across the top: ${JSON.stringify(boxes)}`,
  );

  await shift('ArrowUp');
  ctx.assert.deepEqual(await tiles(ctx), tree, 'up again: it is the top already, nothing moves');
  await ctx.shot('moved');

  // ⌥⌘⇧T in that tile: a zsh on a tab beside its own, the tree as it was — no tile cut
  await shift('KeyT');

  await ctx.waitFor(
    `(tabs => tabs?.length === 2 && tabs.every(key => key.startsWith('shell:')))(window.peix.state().strips[3])`,
    {
      what: 'a second zsh in the fourth tile',
    },
  );

  ctx.assert.deepEqual(await tiles(ctx), tree, 'no new tile');
  ctx.assert.equal(await focus(ctx), 3, 'the keys still in it');
  const [first, added] = await ctx.peix('state().strips[3]');

  ctx.assert.equal((await ctx.peix('state().halves'))[3], added, 'the new one in front');
  await sized(ctx, 'a tile with a strip');

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', key: 'x', metaKey: true, ctrlKey: true, bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`window.peix.state().halves[3] === ${JSON.stringify(first)}`, {
    what: '⌃⌘← back to its first tab',
  });

  // ⌃⌥⌘T (2026-11-25): that tab out into a tile of its own, cut from this one — a wide tile, so side by side
  await ctrlAlt('KeyT');

  await ctx.waitFor(`JSON.stringify(window.peix.state().tiles).includes('"g":4') && window.peix.term(4).ws === 1`, {
    what: 'the tab a tile of its own, attached',
  });

  ctx.assert.deepEqual(
    (await tiles(ctx)).a,
    { d: 'row', r: 0.5, a: { g: 3 }, b: { g: 4 } },
    'cut from its tile side by side',
  );

  ctx.assert.deepEqual(await ctx.peix('state().strips[3]'), [added], 'the other tab left behind');
  ctx.assert.deepEqual(await ctx.peix('state().strips[4]'), [first], 'it, alone in the new tile');
  ctx.assert.equal(await focus(ctx), 4, 'the keys went with it');
  await ctrlAlt('KeyT');
  ctx.assert.ok(!JSON.stringify(await tiles(ctx)).includes('"g":5'), 'alone in its tile: nothing to take out');
  // a tab dragged to a tile's edge (2026-11-25): there, a tile of its own — another zsh in that tile, dropped at the
  // foot of claude's, which is cut one over the other, the zsh under it; in flight, the half it would take
  await shift('KeyT');
  await ctx.waitFor(`window.peix.state().strips[4]?.length === 2`, { what: 'a second tab in the new tile' });
  // grown in before its middle is read: measured mid-grow, the press lands on its × (drawn over its mark), no drag
  // starts, and the release's click closes the tab
  await ctx.settle();
  await ctx.waitFor(`window.peix.state().strips[4]?.[1]?.startsWith('shell:')`, { what: 'its zsh there' });
  const another = (await ctx.peix('state().strips[4]'))[1];

  const foot = await ctx
    .evaluate(
      `(r => JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.bottom - 12) }))(document.querySelector('#groups > .grp[data-g="0"] > .gbody').getBoundingClientRect())`,
    )
    .then(JSON.parse);

  // held there a moment (2026-12-14): an edge says so only after a short hold
  const zoneSeen = await ctx.drag(`#groups > .grp[data-g="4"] .ptab[data-tab="${another}"]`, foot, async () => {
    await ctx.sleep(600);
    return ctx.evaluate(`(z => z && !z.hidden ? z.dataset.side : null)(document.querySelector('#tdrop'))`);
  });

  ctx.assert.equal(zoneSeen, 'bottom', 'the bottom half shown while over the foot');

  await ctx.waitFor(`JSON.stringify(window.peix.state().tiles).includes('"g":5') && window.peix.term(5).ws === 1`, {
    what: 'the dragged tab a tile of its own',
  });

  ctx.assert.deepEqual(
    (await tiles(ctx)).b.a,
    { d: 'col', r: 0.5, a: { g: 0 }, b: { g: 5 } },
    "claude's tile cut, the tab under it",
  );

  ctx.assert.deepEqual(await ctx.peix('state().strips[5]'), [another], 'it alone there');
  ctx.assert.deepEqual(await ctx.peix('state().strips[4]'), [first], 'the tile it left as it was');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#tdrop').hidden`), true, 'the zone gone');

  // ⌥⌘⇧ and the mouse (2026-11-26): held, the move cursor over the tiles; a press anywhere on a tile — one with no strip too —
  // lifts it whole: on another's middle its tabs join that tile's and it folds, on its outer quarter it goes to that side
  const shape = () =>
    ctx.peix('state().tiles').then(root =>
      JSON.stringify(
        (function flatten(node) {
          return 'g' in node ? node.g : [node.d, flatten(node.a), flatten(node.b)];
        })(root),
      ),
    );

  const mods = 'metaKey: true, altKey: true, shiftKey: true, bubbles: true, cancelable: true, composed: true';

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft', key: 'Shift', ${mods} }))`,
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.body.classList.contains('tilegrab')`),
    true,
    '⌥⌘⇧ held: the move cursor',
  );

  const mid = tile =>
    ctx
      .evaluate(
        `(r => JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, l: r.left, t: r.top }))(document.querySelector('#groups > .grp[data-g="${tile}"]').getBoundingClientRect())`,
      )
      .then(JSON.parse);

  const tileDrag = async (tile, at, look) => {
    const start = await mid(tile);

    await ctx.evaluate(
      `document.querySelector('#groups > .grp[data-g="${tile}"] .gbody').dispatchEvent(new PointerEvent('pointerdown', { clientX: ${start.x}, clientY: ${start.y}, button: 0, ${mods} }))`,
    );

    for (const fraction of [0.3, 0.7, 1]) {
      await ctx.evaluate(
        `document.dispatchEvent(new PointerEvent('pointermove', { clientX: ${start.x + (at.x - start.x) * fraction}, clientY: ${start.y + (at.y - start.y) * fraction}, ${mods} }))`,
      );
    }

    await ctx.shot(`tile-drag-${look.split(':')[0]}`);

    // a move: the solid half (#tdrop); into a group: the tile's dashed outline, as a tab's drag draws it (2026-11-26)
    const seen = await ctx.evaluate(
      `(() => { const z = document.querySelector('#tdrop'), d = document.querySelector('#groups > .grp.drop'); return !z.hidden ? (d ? 'both' : z.dataset.side + ':' + getComputedStyle(z).boxShadow.includes('inset')) : d ? 'into:' + d.dataset.g + ':' + getComputedStyle(d.querySelector('.gbody')).outlineStyle : null; })()`,
    );

    await ctx.evaluate(
      `document.dispatchEvent(new PointerEvent('pointerup', { clientX: ${at.x}, clientY: ${at.y}, ${mods} }))`,
    );

    ctx.assert.equal(seen, look, `in flight: ${look}`);
  };

  const was = await shape();

  ctx.assert.equal(
    was,
    JSON.stringify(['col', ['row', 3, 4], ['row', ['col', 0, 5], ['col', 1, 2]]]),
    `before: ${was}`,
  );

  ctx.assert.equal((await ctx.peix('state().strips[5]')).length === 1, true, 'tile 5 has one tab');

  const fiveTab = (await ctx.peix('state().strips[5]'))[0];
  const oneTabs = await ctx.peix('state().strips[1]');

  await tileDrag(5, await mid(1), 'into:1:dashed');
  await ctx.waitFor(`!JSON.stringify(window.peix.state().tiles).includes('"g":5')`, { what: '5 folded into 1' });

  ctx.assert.equal(
    await shape(),
    JSON.stringify(['col', ['row', 3, 4], ['row', 0, ['col', 1, 2]]]),
    "tile 5 gone, its room to claude's",
  );

  ctx.assert.deepEqual(await ctx.peix('state().strips[1]'), [...oneTabs, fiveTab], "its tab among tile 1's");
  ctx.assert.equal((await ctx.peix('state().halves'))[1], fiveTab, 'in front there');
  ctx.assert.equal(await focus(ctx), 1, 'the keys with it');
  await ctx.waitFor(`window.peix.term(1).ws === 1`, { what: 'its zsh attached in tile 1' });

  // ⌥⌘←→ (2026-12-10): the tabs of the keys' tile first, then the tile that way — its last tab going left, its first
  // going right, the strips read as one row; the keys go with them
  const tabGo = async (code, tile, tab, what) => {
    await ctx.key(code);

    await ctx.waitFor(
      `window.peix.state().focusG === ${tile} && window.peix.state().halves[${tile}] === ${JSON.stringify(tab)}`,
      { what },
    );
  };

  for (const tab of [...oneTabs].reverse()) await tabGo('ArrowLeft', 1, tab, `⌥⌘← along tile 1's strip to ${tab}`);
  const zeroTabs = await ctx.peix('state().strips[0]');

  await tabGo('ArrowLeft', 0, zeroTabs.at(-1), "⌥⌘← past its first tab: claude's tile, at its last");
  ctx.assert.equal(await shape(), JSON.stringify(['col', ['row', 3, 4], ['row', 0, ['col', 1, 2]]]), 'no tile moved');
  await tabGo('ArrowRight', 1, oneTabs[0], '⌥⌘→ back into tile 1, at its first tab');
  for (const tab of [...oneTabs.slice(1), fiveTab]) await tabGo('ArrowRight', 1, tab, `⌥⌘→ along to ${tab}`);
  const two = await mid(2);

  await tileDrag(4, { x: two.l + two.w - 8, y: two.y }, 'right:true');

  await ctx.waitFor(`!JSON.stringify(window.peix.state().tiles).includes('"a":{"g":3},"b":{"g":4}')`, {
    what: '4 moved',
  });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#groups > .grp.drop').length`),
    0,
    'no tile outlined after the drops',
  );

  ctx.assert.equal(
    await shape(),
    JSON.stringify(['col', 3, ['row', 0, ['col', 1, ['row', 2, 4]]]]),
    '4 at the right of 2, 3 the whole top',
  );

  ctx.assert.ok(
    (await Promise.all([1, 2, 3, 4].map(tile => ctx.peix(`term(${tile}).ws`)))).every(readyState => readyState === 1),
    'every tile still attached',
  );

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft', key: 'Shift', bubbles: true }))`,
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.body.classList.contains('tilegrab')`),
    false,
    'let go: the cursor back',
  );

  await ctx.shot('tile-dragged');

  // ⇧⌘D from the other chat's one half: its first split one over the other, though the column is wide
  await ctx.openChat(other.id);
  // ⌘2 by hand, its second half empty, the keys in it; ⌥⌘⇧← trades the halves' places (2026-11-26) — the empty one
  // kept, as a split asked for by hand keeps it, two tiles of a tree or two halves
  await ctx.cmd('Digit2');

  await ctx.waitFor(`window.peix.state().split === true && window.peix.state().focusG === 1`, {
    what: '⌘2: the keys in the empty half',
  });

  ctx.assert.deepEqual(await ctx.peix('state().halves'), ['chat', null], 'the second half empty');
  await shift('ArrowLeft');
  ctx.assert.equal(await ctx.peix('state().split'), true, 'still split');
  ctx.assert.equal(await shape(), JSON.stringify(['row', 1, 0]), 'the empty half on the left now');
  await ctx.settle();
  ctx.assert.ok(right(await box(ctx, 1), await box(ctx, 0)), 'the chat on the right');
  await ctx.cmd('Digit0'); // ⌘0 from the empty half: the chat's goes, the column the chat's alone again
  await ctx.waitFor(`window.peix.state().split === false`, { what: 'one half again' });
  ctx.assert.deepEqual(await ctx.peix('state().strips[0]'), ['chat'], 'the chat alone');
  // ⌥⌘⇧T with one half: a tab, no split
  await shift('KeyT');
  await ctx.waitFor(`window.peix.state().strips[0].length === 2`, { what: 'a zsh tab beside the chat' });
  ctx.assert.equal(await ctx.peix('state().split'), false, 'one half still');
  // ⌃⌥⌘T with one half: the zsh out beside the chat, side by side on the wide column, the chat on the left
  await ctrlAlt('KeyT');

  await ctx.waitFor(`window.peix.state().split === true && window.peix.term(1).ws === 1`, {
    what: 'the zsh out in the second half',
  });

  ctx.assert.deepEqual(
    await ctx.peix('state().strips'),
    [['chat'], [(await ctx.peix('state().halves'))[1]]],
    'the chat alone left, the zsh right',
  );

  ctx.assert.equal(await ctx.peix('state().stacked'), false, 'side by side');
  ctx.assert.ok(right(await box(ctx, 0), await box(ctx, 1)), 'the chat on the left');
  await ctx.cmd('Digit0'); // one half again, both tabs, for ⇧⌘D
  await ctx.waitFor(`window.peix.state().split === false`, { what: 'one half again' });
  await cmdShift('KeyD');

  await ctx.waitFor(`window.peix.state().split === true && window.peix.term(1).ws === 1`, {
    what: 'its zsh in the second half',
  });

  ctx.assert.equal(await ctx.peix('state().stacked'), true, '⇧⌘D: one over the other');
  ctx.assert.ok(below(await box(ctx, 0), await box(ctx, 1)), 'the zsh under the chat');

  // tidied (2026-11-25): two halves on a wide column go side by side, claude's on the left — no tree made. It is
  // the layout's list's, whatever the tiles
  const tidy = async () => {
    await ctx.evaluate(`document.querySelector('#layoutBtn').click()`);
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the layout’s list' });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(row => row.querySelector('.cx')?.textContent === 'Tidy').click()`,
    );
  };

  await tidy();
  await ctx.waitFor(`window.peix.state().stacked === false`, { what: 'the halves side by side' });
  ctx.assert.equal(await ctx.peix('state().tiles'), null, 'still two halves');
  ctx.assert.ok(right(await box(ctx, 0), await box(ctx, 1)), 'the chat on the left');

  // the keys in a tile past the halves, then a chat of two halves (2026-11-26): the keys in one of its halves, not in
  // the tile number the other chat left — no half of this one's is it
  await ctx.openChat(chat.id);
  await ctx.waitFor(`window.peix.state().tiles !== null`, { what: 'the tiled chat again' });
  await go('ArrowUp', 3, '⌥⌘↑ to the tile across the top');
  await ctx.openChat(other.id);
  ctx.assert.ok([0, 1].includes(await focus(ctx)), `the keys in a half of its two: ${await focus(ctx)}`);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#groups > .grp.on:not([hidden])').length`),
    1,
    'one half shown with the keys',
  );

  ctx.assert.ok(await ctx.peix('state().tab'), 'a tab where the keys are');

  // tidied with Claude's tab dragged to the second half (2026-11-26): the halves trade places, Claude's on the left as
  // the button says — two tiles, so no terminal is attached again
  await shift('KeyT');
  await ctx.waitFor(`window.peix.state().strips[0]?.length === 2`, { what: 'a zsh on a tab beside the chat' });
  await ctx.settle();
  await ctx.drag(`#groups > .grp[data-g="0"] .ptab[data-tab="chat"]`, `#groups > .grp[data-g="1"] > .gbody`);
  await ctx.waitFor(`window.peix.state().strips[1]?.includes('chat')`, { what: "the chat's tab in the second half" });
  await ctx.settle(); // the drop's click swallow gone (a setTimeout 0), or it takes the button's click
  const held = await Promise.all([0, 1].map(tile => ctx.peix(`term(${tile}).id`)));

  await tidy();
  ctx.assert.ok(await tiles(ctx), 'the halves as two tiles, to trade places');
  ctx.assert.equal(await shape(), JSON.stringify(['row', 1, 0]), "Claude's half first");
  await ctx.settle();
  ctx.assert.ok(right(await box(ctx, 1), await box(ctx, 0)), "Claude's half on the left");

  ctx.assert.deepEqual(
    await Promise.all([0, 1].map(tile => ctx.peix(`term(${tile}).id`))),
    held,
    'the same terminals in the same halves',
  );

  await ctx.cmd('Digit0');
  await ctx.waitFor(`window.peix.state().split === false`, { what: 'one half again' });

  // the switch off, one half: ⌥⌘⇧← and ⌃⌥⌘T are no keys of the board's (they go on, to a page or the browser), ⌥⌘↑↓ the
  // list's. ⌘D ⇧⌘D cut all the same (2026-12-10): split-keys.mjs
  await ctx.evaluate(`document.querySelector('#autoTile').click()`);
  ctx.assert.equal((await ctx.peix('prefs()')).autoTile, false, 'the setting is off');
  ctx.assert.equal(await shift('ArrowLeft'), true, '⌥⌘⇧← left alone');
  ctx.assert.equal(await ctrlAlt('KeyT'), true, '⌃⌥⌘T left alone');
  ctx.assert.equal(await ctx.peix('state().tiles'), null, 'nothing cut');
  await walk(other.id, chat.id);
  return { tree };
}
