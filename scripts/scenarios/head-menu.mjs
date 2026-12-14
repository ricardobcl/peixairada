// The chat header's ··· (2026-09-24). What this checks: the header row holds the title, the PR chips, its own few
// controls (2026-12-14: ＋, the layout, Done, the properties' switch) and ···; ··· opens a menu of the other actions,
// right-aligned, with the buttons' own ids, in three groups whose rows say what a click does (2026-12-14), ↑ ↓ walking
// them; its tooltip says what is in it; a toggle leaves it up with its new state; Esc, a click elsewhere and an action
// close it; a hotkey is not swallowed by it.
import { userInfo } from 'node:os';
import { basename } from 'node:path';

export const meta = { server: true, fixture: 'auto' };

// a tab is the login shell, as the server reads it (LOGIN_SHELL): zsh on a Mac as it comes, bash for a runner's account
const LOGIN = basename(userInfo().shell || 'zsh');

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

  // the PR fold and the controls are the list bar's 24 px (2026-12-14: the fold was 23)
  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[...new Set(['#prToggle', '#plusBtn', '#layoutBtn', '#doneBtn', '#moreBtn', '#propsBtn'].map(sel => Math.round(document.querySelector(sel).getBoundingClientRect().height)))]`,
    ),
    [24],
    'one height: the list bar’s',
  );

  await ctx.shot('1-row', { x: 380, y: 0, width: 1320, height: 60 });

  // ··· opens the menu under itself, right-aligned
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);
  ctx.assert.equal(await open(), true, '··· opens the menu');

  out.menu = await ctx
    .evaluate(
      `JSON.stringify({ ids: [...document.querySelectorAll('#hmenu button')].map(b => b.id),
    heads: [...document.querySelectorAll('#hmenu .hmh')].map(h => h.textContent),
    words: [...document.querySelectorAll('#hmenu button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()),
    tip: document.querySelector('#moreBtn').dataset.tip ?? document.querySelector('#moreBtn').title,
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
      'zshBtn', // a zsh and the external editor, whichever it is (2026-12-14)
      'chgBtn',
      'tvBtn',
      'webBtn',
      'edAppBtn',
      'markBtn', // Mark done, Bring back on a done chat (2026-12-14)
      'prioBtn',
      'zzBtn',
      'muteBtn',
      'forGoodBtn',
      'delBtn',
      'branchBtn',
      'skillFromBtn',
      'detailsBtn',
    ],
    "the actions, by their own ids, in three groups (2026-12-14) — the pin (2026-11-25), the snooze (2026-11-24), the changes (2026-10-10), the timeline (2026-10-17), branch from here (2026-10-31), a skill from it (2026-12-12), the mute (2026-11-02), done for good on a chat with PRs (2026-10-11), the lid's row is the status bar's while it is on (2026-10-09), no settings: the rail's cog is always in sight (2026-12-14), no { } since long code is always folded (2026-09-28)",
  );

  ctx.assert.deepEqual(out.menu.heads, ['Open', 'This chat', 'Make'], 'three quiet heads');

  ctx.assert.deepEqual(
    out.menu.words.slice(0, 13),
    [
      'Claude here⌥⌘C',
      `A ${LOGIN}⌥⌘T`,
      'Changes⌥⌘D',
      'Timeline⌥⌘J',
      'VS Code Web⌥⌘E',
      'Its folder in VS Code⌥⌘V',
      'Mark done',
      'Pin this chat⌥⌘I',
      'Snooze…⌥⌘S',
      'Mute',
      'Done for good',
      'Delete from the board⌥-click ✓',
      'Branch from here',
    ],
    'each row says what a click does, its key at the right',
  );

  ctx.assert.match(
    out.menu.tip,
    new RegExp(`^This chat’s menu: open its Claude, a ${LOGIN}, the changes`),
    'its tooltip says what is in it',
  );

  ctx.assert.ok(
    Math.abs(out.menu.right) <= 1 && Math.abs(out.menu.below - 4) <= 1,
    `right-aligned, just under ···: ${JSON.stringify(out.menu)}`,
  );

  // ↑ ↓ walk its rows, round, the ones in sight
  const arrow = key =>
    ctx.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code: key,
      windowsVirtualKeyCode: key === 'ArrowDown' ? 40 : 38,
    });

  await ctx.evaluate(`document.querySelector('#termBtn').focus()`);
  await arrow('ArrowDown');
  out.down = await ctx.evaluate(`document.activeElement.id`);
  await arrow('ArrowUp');
  await arrow('ArrowUp');
  out.up = await ctx.evaluate(`document.activeElement.id`);
  ctx.assert.deepEqual([out.down, out.up], ['zshBtn', 'detailsBtn'], '↓ the next row, ↑ round to the last');

  await ctx.shot('2-menu', { x: 1100, y: 0, width: 600, height: 640 });

  // the state row says the Status word, with its glyph, as the properties do (2026-12-14: a watching chat read "ready")
  out.state = await ctx.evaluate(
    `[document.querySelector('#detailsBtn .gpst')?.dataset.rank, document.querySelector('#detailsBtn span').textContent.split(' · ')[0], document.querySelector('#props [data-val="status"]').textContent]`,
  );

  ctx.assert.deepEqual(out.state.slice(1), [out.state[2], out.state[2]], `the Status word: ${out.state}`);
  ctx.assert.ok(out.state[0], 'and its glyph');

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
