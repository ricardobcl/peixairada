// The header's layout control (2026-12-14): one control whose icon is the column's layout, its list a picture of each.
// What this checks: one pane, its icon is One and its list One (ticked), Side by side and Stacked, each with its key;
// Side by side splits the column there and then (the pointer's own split), its icon follows, and the header's ＋ goes
// (the strips add tabs once split); Stacked turns it; One is back to one pane, ＋ back. Past two panes (⌘D twice) its
// icon is a grid, its list says how many, has Tidy, and a line that the ⌥⌘ arrows walk the panes here.
export const meta = { server: true, fake: true, fixture: 'auto' };

const rows = `[...document.querySelectorAll('#ctxm > *')].map(el => el.matches('hr') ? '—' : el.matches('.chd') ? '# ' + el.textContent : el.matches('.cinfo') ? '» ' + el.textContent : (el.getAttribute('aria-checked') === 'true' ? '✓ ' : '') + el.querySelector('.cx').textContent + ' ' + (el.querySelector('.ckk')?.textContent || ''))`;

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;
  const out = {};
  const lay = () => ctx.evaluate(`document.querySelector('#layoutBtn')?.dataset.lay`);

  const pick = async (word, want) => {
    await ctx.evaluate(`document.querySelector('#layoutBtn').click()`);
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the picker' });
    await ctx.settle();
    const listed = await ctx.evaluate(rows);

    if (word) {
      await ctx.evaluate(
        `[...document.querySelectorAll('#ctxm button')].find(b => b.querySelector('.cx')?.textContent === ${JSON.stringify(word)}).click()`,
      );

      await ctx.waitFor(`document.querySelector('#layoutBtn')?.dataset.lay === ${JSON.stringify(want)}`, {
        what: `${word}: ${want}`,
      });

      await ctx.settle();
    }

    return listed;
  };

  await ctx.openChat(plain.id);
  await ctx.waitFor(`!!document.querySelector('#layoutBtn')`, { what: 'the layout control' });
  ctx.assert.equal(await lay(), 'one', 'one pane: its icon is One');

  out.row = await ctx.evaluate(`[...document.querySelectorAll('#shead > button')].map(b => b.id).filter(Boolean)`);
  ctx.assert.ok(out.row.join().includes('plusBtn,layoutBtn,doneBtn'), `＋, the layout, Done: ${out.row}`);

  out.one = await pick('Side by side', 'side');
  ctx.assert.deepEqual(out.one, ['# Layout', '✓ One ⌘0', 'Side by side ⌘2', 'Stacked ⌥⌘2'], 'the three, One ticked');

  out.side = {
    split: await ctx.peix('state().split'),
    stacked: await ctx.peix('state().stacked'),
    plus: await ctx.evaluate(`!!document.querySelector('#plusBtn')`),
  };

  ctx.assert.deepEqual(
    out.side,
    { split: true, stacked: false, plus: false },
    'side by side: split, no ＋ in the header',
  );

  await ctx.shot('1-side', { x: 380, y: 0, width: 1320, height: 120 });

  out.sideList = await pick('Stacked', 'over');
  ctx.assert.deepEqual(out.sideList[2], '✓ Side by side ⌘2', 'side by side ticked');
  ctx.assert.equal(await ctx.peix('state().stacked'), true, 'stacked: turned');

  out.overList = await pick(null);
  await ctx.shot('2-picker', { x: 850, y: 0, width: 850, height: 260 });
  ctx.assert.deepEqual(out.overList[3], '✓ Stacked ⌥⌘2', 'Stacked ticked');
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  await pick('One', 'one');
  ctx.assert.equal(await ctx.peix('state().split'), false, 'One: one pane again');
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#plusBtn')`), true, '…and ＋ is back');

  // past two panes: a grid, Tidy, and the arrows said
  await ctx.cmd('KeyD');
  await ctx.waitFor(`window.peix.state().split`, { what: 'a zsh beside' });
  await ctx.cmd('KeyD');
  await ctx.waitFor(`document.querySelector('#layoutBtn')?.dataset.lay === 'grid'`, { what: 'three panes' });
  out.grid = await pick(null);

  ctx.assert.deepEqual(
    out.grid,
    [
      '# Layout · 3 panes',
      'One ⌘0',
      'Side by side ⌘2',
      'Stacked ⌥⌘2',
      'Tidy ',
      '» ⌥⌘ and the arrows go between the panes in this chat',
    ],
    'past two panes: how many, Tidy, and the arrows',
  );

  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await ctx.settle();
  await ctx.shot('3-grid-dark', { x: 850, y: 0, width: 850, height: 300 });
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);
  return out;
}
