// A control's name under the pointer (2026-12-12, night; #tip, tip.js). A titled control says its title in the board's
// own box: the name, its keys as keycaps, the rest under them; the title is off the element only while the pointer is on
// it; a press puts the box away; the next control says its name at once; it stands over a modal dialog, and never over the
// panel its own control opened.
export const meta = { server: true, fixture: 'auto' };

const at = sel =>
  `(box => ({ x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) }))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`;

export default async function (ctx) {
  const move = point => ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
  const over = async sel => move(await ctx.evaluate(at(sel)));
  const shown = () => ctx.evaluate(`window.peix.tip()`);
  const up = what => ctx.waitFor(`window.peix.tip().on`, { what });
  const away = { x: 500, y: 300 };

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 2`, { what: "the fixture's two chats" });
  await ctx.settle();

  // the rail's list switch: its name, and ⌥⌘B a keycap each
  const SWITCH = '#rail [data-rail="list"]';

  await over(SWITCH);
  ctx.assert.equal((await shown()).on, false, 'not before the pointer rests');
  await up('the name of the list’s button');

  const list = await shown();

  ctx.assert.equal(list.name, 'The chat list');
  ctx.assert.deepEqual(list.keys, ['⌥', '⌘', 'B']);
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#tip kbd').length`), 3);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector(${JSON.stringify(SWITCH)}).hasAttribute('title')`),
    false,
    'no system tooltip beside it',
  );

  const boxes = await ctx.evaluate(
    `(([tipBox, button]) => ({ clear: tipBox.right <= button.left || tipBox.left >= button.right || tipBox.bottom <= button.top || tipBox.top >= button.bottom, left: tipBox.left, right: tipBox.right, width: innerWidth }))([document.querySelector('#tip').getBoundingClientRect(), document.querySelector(${JSON.stringify(SWITCH)}).getBoundingClientRect()])`,
  );

  ctx.assert.ok(boxes.clear, 'clear of the control it names');
  ctx.assert.ok(boxes.left >= 0 && boxes.right <= boxes.width, 'inside the window');

  // the next control says its name at once; its title's dash splits name and line
  await over('#noChatMore');
  ctx.assert.equal((await shown()).on, true, 'no wait while one was just up');

  const more = await shown();

  ctx.assert.equal(more.name, 'Settings');
  ctx.assert.deepEqual(more.keys, ['⌘', ',']);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector(${JSON.stringify(SWITCH)}).title`),
    'The chat list — show or hide it · ⌥⌘B',
    'the title given back',
  );

  // a press puts it away, and it stays away till the pointer has left
  const point = await ctx.evaluate(at('#noChatMore'));

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    ...point,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    ...point,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });

  await ctx.waitFor(`document.querySelector('#settings[open]')`, { what: 'the settings, from the press' });
  ctx.assert.equal((await shown()).on, false, 'gone at the press');

  // over the modal dialog: the settings' own close button
  await ctx.settle();
  await move(away);
  await over('#settingsClose');
  await up('a name over the dialog');

  const close = await shown();

  ctx.assert.equal(close.name, 'Close');
  ctx.assert.deepEqual(close.keys, ['esc']);
  await ctx.settle(); // faded in: its opacity read once the fade is over

  ctx.assert.equal(
    await ctx.evaluate(
      `(box => document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2).includes(document.querySelector('#settings')) && getComputedStyle(document.querySelector('#tip')).opacity > 0)(document.querySelector('#tip').getBoundingClientRect())`,
    ),
    true,
    'drawn where the dialog is',
  );

  // a title's dash splits the name from its line; a long sentence is one block, no name
  ctx.assert.deepEqual(
    await ctx.evaluate(
      `(parts => [parts.name, parts.more, parts.keys.join('')])(window.peix.tipParts('Space — every chat as a node of its agents (⌥⌘X)'))`,
    ),
    ['Space', 'every chat as a node of its agents', '⌥⌘X'],
  );

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `(parts => [parts.name, parts.keys.length])(window.peix.tipParts('Types git commit -v into this chat’s zsh, not run — ⏎ there runs it'))`,
    ),
    ['', 0],
  );

  // the pointer gone, nothing is left behind
  await move(away);
  await ctx.waitFor(`!window.peix.tip().on`, { what: 'the name gone with the pointer' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#settingsClose').title`), 'Close · esc');
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('[data-tip]').length`), 0);

  // a control whose panel is up says nothing over it, though its press drew it anew under the pointer; the panel's own do
  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.settle();
  await over('#sbAwake');
  await up('the cup’s name');
  const cup = await ctx.evaluate(at('#sbAwake'));

  for (const type of ['mousePressed', 'mouseReleased']) {
    const buttons = type === 'mousePressed' ? 1 : 0;

    await ctx.send('Input.dispatchMouseEvent', { type, ...cup, button: 'left', buttons, clickCount: 1 });
  }

  await ctx.waitFor(`document.querySelector('#sbPanel .sbpanel')`, { what: 'its panel' });

  for (let look = 0; look < 12; look++) {
    ctx.assert.equal((await shown()).on, false, 'no name over its open panel');
    await ctx.sleep(100);
  }

  await ctx.shot('panel');
  await move(away);
  await ctx.evaluate(`document.querySelector('#sbAwake').click()`);
  await ctx.waitFor(`!document.querySelector('#sbPanel .sbpanel')`, { what: 'the panel shut' });
  await over('#sbAwake');
  await up('its name again, the panel shut');

  return 'ok';
}
