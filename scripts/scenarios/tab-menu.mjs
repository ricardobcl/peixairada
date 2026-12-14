// A tab's menu (2026-12-14): a right-click on a tab and the control at its strip's end open one menu in words, each row
// with its key — the tab closed, moved to the other pane, split off with, the pane filling the column and back, the
// column one pane again, the pane closed — and the launcher has the rows for the tab the keys are in. What this checks:
// both menus list the same rows; the chat's tab says why it has no close; each row does what it says; a right-click on
// the transcript's words is the system's; and `>` in the launcher finds the rows.
export const meta = { server: true, fixture: 'auto' };

const rows = `[...document.querySelectorAll('#ctxm > *')].map(el => el.matches('hr') ? '—' : el.matches('.chd') ? '# ' + el.textContent : (el.querySelector('.cx')?.textContent || el.textContent) + (el.querySelector('.ckk') ? ' ' + el.querySelector('.ckk').textContent : '') + (el.disabled ? ' (off)' : ''))`;

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};

  const kinds = () => ctx.peix('state().strips').then(strips => strips.map(keys => keys.map(key => key.split(':')[0])));

  const right = sel =>
    ctx.evaluate(
      `(el => { const r = el.getBoundingClientRect(); return el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 })); })(document.querySelector(${JSON.stringify(sel)}))`,
    );

  const menu = async () => {
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the menu' });
    return ctx.evaluate(rows);
  };

  const pick = name =>
    ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(b => (b.querySelector('.cx')?.textContent || b.textContent) === ${JSON.stringify(name)}).click()`,
    );

  const shut = () => ctx.evaluate(`document.querySelector('#ctxm').close()`);

  await ctx.openChat(two.id);

  // the timeline and the changes, each a tab beside the chat
  await ctx.key('KeyJ');
  await ctx.waitFor(`window.peix.state().split === true`, { what: 'the timeline beside the chat' });
  await ctx.key('KeyD');
  await ctx.waitFor(`window.peix.state().strips[1]?.includes('changes')`, { what: 'the changes beside it' });
  ctx.assert.deepEqual(await kinds(), [['chat'], ['changes', 'timeline']]);

  // a right-click on the timeline's tab: its menu, in words, each with its key
  ctx.assert.equal(await right('#ptabsB .ptab[data-tab="timeline"]'), false, 'the board’s menu, not the system’s');
  out.tab = await menu();

  ctx.assert.deepEqual(
    out.tab,
    [
      'Close this tab ⌘W',
      'Move to the other pane',
      '—',
      'Split right with this tab',
      'Split below with this tab',
      '—',
      'Fill the column ⇧⌘⏎',
      'Back to one pane ⌘0',
      'Close this pane',
    ],
    'the tab’s rows',
  );

  await ctx.settle();
  await ctx.shot('1-right-click', { x: 700, y: 0, width: 1000, height: 420 });
  await shut();

  // the control at the strip's end: the same rows, for the tab in front there
  await ctx.evaluate(`document.querySelector('#ptabsB .gmore').click()`);
  ctx.assert.deepEqual(await menu(), out.tab, 'the pane’s control: the same menu');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#ctxm').dataset.from`), 'pane1');

  // Move to the other pane: the changes go beside the chat
  await pick('Move to the other pane');
  await ctx.waitFor(`window.peix.state().strips[0]?.includes('changes')`, { what: 'the changes moved' });
  ctx.assert.deepEqual(await kinds(), [['chat', 'changes'], ['timeline']], 'moved to the other pane');
  ctx.assert.equal((await ctx.peix('state().halves'))[0], 'changes', 'in front there');

  // the chat's tab: no close, and it says why
  await right('#ptabs .ptab[data-tab="chat"]');
  out.chat = await menu();
  ctx.assert.equal(out.chat[0], 'Close this tab ⌘W (off)', 'the chat’s tab has no close');

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#ctxm button[disabled]').title`),
    /chat’s tab stays/,
    'and says why',
  );

  await shut();

  // Fill the column, and back: the row says which
  await right('#ptabsB .ptab[data-tab="timeline"]');
  await menu();
  await pick('Fill the column');
  await ctx.waitFor(`window.peix.state().zoomed === 1`, { what: 'its pane fills the column' });
  await right('#ptabsB .ptab[data-tab="timeline"]');
  ctx.assert.ok((await menu()).includes('Show all panes ⇧⌘⏎'), 'filled: the row brings them back');
  await pick('Show all panes');
  await ctx.waitFor(`window.peix.state().zoomed === null`, { what: 'all back' });

  // Split below with this tab: the changes in a pane of their own under the chat
  await right('#ptabs .ptab[data-tab="changes"]');
  await menu();
  await pick('Split below with this tab');
  await ctx.waitFor(`window.peix.state().tiles !== null`, { what: 'a third pane' });
  ctx.assert.deepEqual((await kinds()).filter(keys => keys.length).sort(), [['changes'], ['chat'], ['timeline']]);
  out.tiles = await ctx.peix('state().tiles');
  await ctx.settle();
  await ctx.shot('2-three-panes');

  // the launcher has the rows for the tab the keys are in
  await ctx.key('KeyL');
  await ctx.fill('#pickq', '>fill the column');

  await ctx.waitFor(
    `[...document.querySelectorAll('#picklist .pkrow .n')].some(n => n.textContent.startsWith('Fill the column'))`,
    { what: 'the launcher’s row' },
  );

  await ctx.evaluate(`document.querySelector('#pick').close()`);

  // Back to one pane, from a pane's control: that pane alone, the rest its tabs
  await ctx.evaluate(`document.querySelector('#ptabsB .gmore').click()`);
  await menu();
  await pick('Back to one pane');
  await ctx.waitFor(`window.peix.state().split === false`, { what: 'one pane' });
  ctx.assert.deepEqual((await kinds())[0].sort(), ['changes', 'chat', 'timeline'], 'every tab in its one strip');

  // one pane: a tab still has its menu, the tab's rows alone
  ctx.assert.equal(await right('#ptabs .ptab[data-tab="chat"]'), false, 'one pane: a tab still has its menu');

  ctx.assert.deepEqual(await menu(), [
    'Close this tab ⌘W (off)',
    '—',
    'Split right with this tab',
    'Split below with this tab',
  ]);

  await shut();

  // the transcript's words are the system's
  await ctx.evaluate(`document.querySelector('#ptabs .ptab[data-tab="chat"]').click()`);

  await ctx.waitFor(`!!document.querySelector('#log .text') && !document.querySelector('#log').hidden`, {
    what: 'the transcript',
  });

  ctx.assert.equal(await right('#log .text'), true, 'the transcript’s words: no board menu');
  return out;
}
