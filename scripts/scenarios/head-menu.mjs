// The chat header's ··· (2026-09-24). What this checks: the header row holds the title, the PR chips, its own few
// controls (2026-12-14: ＋, the layout, Done, the properties' switch) and ···; ··· opens a menu of the other actions,
// right-aligned, with the buttons' own ids; a toggle leaves it up with its new state; Esc, a click elsewhere and an
// action close it; a hotkey is not swallowed by it.
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};
  const open = () => ctx.evaluate(`document.querySelector('#hmenu').open`);

  await ctx.openChat(two.id);
  await ctx.waitFor(`!!document.querySelector('#moreBtn')`, { what: 'the header' });

  // the +n −n of the chat's folder (2026-10-10) shows when it has changes — the fixture's folder is this checkout's, so
  // whether it does is the working tree's; it is not one of the buttons in question
  out.row = await ctx
    .evaluate(
      `JSON.stringify({ buttons: [...document.querySelectorAll('#shead > button:not(#diffBtn)')].map(b => b.id),
    more: (b => ({ border: getComputedStyle(b).borderTopWidth, last: b.nextElementSibling === document.querySelector('#propsBtn') && !document.querySelector('#propsBtn').nextElementSibling?.matches(':not(.details)') }))(document.querySelector('#moreBtn')) })`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.row.buttons,
    ['prToggle', 'plusBtn', 'layoutBtn', 'doneBtn', 'moreBtn', 'propsBtn'],
    "the PRs, the row's controls and ··· are its buttons (keeping the Mac awake is the status bar's, 2026-10-09)",
  );

  ctx.assert.deepEqual(
    out.row.more,
    { border: '0px', last: true },
    '··· is borderless, and last but for the properties’ switch (2026-12-14)',
  );

  await ctx.shot('1-row', { x: 380, y: 0, width: 1320, height: 60 });

  // ··· opens the menu under itself, right-aligned
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);
  ctx.assert.equal(await open(), true, '··· opens the menu');

  out.menu = await ctx
    .evaluate(
      `JSON.stringify({ ids: [...document.querySelectorAll('#hmenu button')].map(b => b.id),
    right: Math.round(document.querySelector('#moreBtn').getBoundingClientRect().right - document.querySelector('#hmenu').getBoundingClientRect().right),
    below: Math.round(document.querySelector('#hmenu').getBoundingClientRect().top - document.querySelector('#moreBtn').getBoundingClientRect().bottom) })`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.menu.ids,
    [
      'plusRow', // ＋ and the layout, shown here only while the row has no room for them (2026-12-14)
      'layRow',
      'termBtn',
      'chgBtn',
      'tvBtn',
      'branchBtn',
      'skillFromBtn',
      'webBtn',
      'muteBtn',
      'prioBtn',
      'zzBtn',
      'forGoodBtn',
      'delBtn',
      'detailsBtn',
      'settingsBtn',
    ],
    "the actions, by their own ids — the pin (2026-11-25), the snooze (2026-11-24), the changes (2026-10-10), the timeline (2026-10-17), branch from here (2026-10-31), a skill from it (2026-12-12), the mute (2026-11-02), done for good on a chat with PRs (2026-10-11), the lid's row is the status bar's while it is on (2026-10-09), the settings last, no { } since long code is always folded (2026-09-28), no open in VS Code (2026-09-29)",
  );

  ctx.assert.ok(
    Math.abs(out.menu.right) <= 1 && Math.abs(out.menu.below - 4) <= 1,
    `right-aligned, just under ···: ${JSON.stringify(out.menu)}`,
  );

  await ctx.shot('2-menu', { x: 1100, y: 0, width: 600, height: 300 });

  // a toggle keeps it up, with the new state on its row
  const details = () => ctx.evaluate(`document.querySelector('#detailsBtn .k').textContent`);
  const was = await details();

  await ctx.evaluate(`document.querySelector('#detailsBtn').click()`);
  ctx.assert.equal(await open(), true, 'a toggle leaves the menu up');
  ctx.assert.notEqual(await details(), was, '…and its row says the new state');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#shead .details').hidden`),
    false,
    'details: path and branch under the title',
  );

  await ctx.evaluate(`document.querySelector('#detailsBtn').click()`);

  // Esc, a click elsewhere, a hotkey
  await ctx.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
  });

  await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  ctx.assert.equal(await open(), false, 'Esc closes it');
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);
  await ctx.evaluate(`document.querySelector('#log').click()`);
  ctx.assert.equal(await open(), false, 'a click elsewhere closes it');
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);
  await ctx.key('KeyK');

  out.hotkey = await ctx
    .evaluate(
      `JSON.stringify({ menu: document.querySelector('#hmenu').open, pick: document.querySelector('#pick').open })`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(out.hotkey, { menu: false, pick: true }, 'a hotkey closes the menu and does its own thing');
  await ctx.evaluate(`document.querySelector('#pick').close()`);

  // the properties' switch (2026-12-14): last, beside the column, pressed while it shows; a press puts it away, and back
  const props = () =>
    ctx.evaluate(
      `[document.querySelector('#propsBtn').getAttribute('aria-pressed'), getComputedStyle(document.querySelector('#props')).display !== 'none', Math.round(document.querySelector('#props').getBoundingClientRect().left - document.querySelector('#propsBtn').getBoundingClientRect().right)]`,
    );

  out.props = await props();
  ctx.assert.deepEqual(out.props.slice(0, 2), ['true', true], 'pressed, the column shown');
  ctx.assert.ok(out.props[2] >= 0 && out.props[2] < 40, `the switch just left of its column (${out.props[2]} px)`);
  await ctx.evaluate(`document.querySelector('#propsBtn').click()`);
  await ctx.waitFor(`document.querySelector('#propsBtn').getAttribute('aria-pressed') === 'false'`, { what: 'away' });
  ctx.assert.equal((await props())[1], false, 'the column away');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#rail [data-rail="props"]').length`),
    0,
    'no rail switch',
  );

  await ctx.shot('3-props-away', { x: 380, y: 0, width: 1320, height: 60 });
  await ctx.evaluate(`document.querySelector('#propsBtn').click()`);
  await ctx.waitFor(`document.querySelector('#propsBtn').getAttribute('aria-pressed') === 'true'`, { what: 'back' });
  ctx.assert.equal((await props())[1], true, 'the column back');
  return out;
}
