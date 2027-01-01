// The board as a Linux serves it (BOARD_OS; lib/page-linux.mjs, js/linux-keys.js), its keys pressed as a keyboard presses
// them, through the browser's own input: Ctrl+Alt+K the picker, Alt+Shift+↓ the next chat, Ctrl+Shift+2 the halves and
// Ctrl+Shift+0 one, Ctrl+, nothing (⌃ alone is a choice's), Ctrl+Shift+, the settings; a box keeps Ctrl+Shift+← to
// select by words. What it says: the sheet of keys, a tip's keycaps, no Mac. In a terminal Alt+2 is Meta's, Ctrl+Shift+C
// copies what is selected and sends nothing, Ctrl+C is the program's, Ctrl+Shift+K clears.
export const meta = { server: true, fake: true, fixture: 'auto', env: { BOARD_OS: 'linux' } };

const [ALT, CTRL, SHIFT] = [1, 2, 8];

export default async function (ctx) {
  const press = async (code, modifiers, key = code.replace(/^(Key|Digit)/, '').toLowerCase()) => {
    const keyCode = code.startsWith('Key') || code.startsWith('Digit') ? code.at(-1).charCodeAt(0) : 0;

    const known =
      {
        ArrowLeft: 37,
        ArrowUp: 38,
        ArrowRight: 39,
        ArrowDown: 40,
        Escape: 27,
        Comma: 188,
        Enter: 13,
        BracketRight: 221,
      }[code] || keyCode;

    const event = { code, key, modifiers, windowsVirtualKeyCode: known };

    await ctx.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...event });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
    await ctx.sleep(120);
  };

  const is = expr => ctx.evaluate(expr);
  const [first, second] = ctx.fixture.chats;

  ctx.assert.equal(await is(`document.documentElement.dataset.os`), 'linux');
  await ctx.openChat(first.id);

  await press('KeyK', CTRL | ALT);
  ctx.assert.equal(await is(`document.querySelector('#pick').open`), true, 'Ctrl+Alt+K: the chat picker');
  await press('Escape', 0, 'Escape');
  await ctx.waitFor(`!document.querySelector('#pick').open`, { what: 'the picker shut' });

  const was = await ctx.peix('state().current');

  await press('ArrowDown', ALT | SHIFT, 'ArrowDown');
  const down = await ctx.peix('state().current');

  await press('ArrowUp', ALT | SHIFT, 'ArrowUp');
  const up = await ctx.peix('state().current');

  ctx.assert.ok(down !== was || up !== was, 'Alt+Shift+↓ or ↑ goes to the chat beside it');
  await ctx.openChat(second.id);

  await press('Digit2', CTRL | SHIFT, '@');

  await ctx.waitFor(`document.querySelectorAll('#groups .ptabs, #groups [id^=ptabs]').length > 1`, {
    what: 'two halves',
  });

  // on the chat's own tab Ctrl+Alt+W is ⌘W's: its pane goes
  await press('Digit1', CTRL | SHIFT, '!');
  await press('KeyW', CTRL | ALT);
  await ctx.waitFor(`window.peix.state().split === false`, { what: 'the chat’s pane closed' });

  // the size: a German's + is a * with Shift held, and the 0 its =
  const size = () => is(`Number(getComputedStyle(document.documentElement).getPropertyValue('--chat-zoom'))`);

  // given to the page: a driver's keyboard is a US one
  const german = (code, key) =>
    is(
      `void document.body.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', key: '${key}', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }))`,
    );

  await german('BracketRight', '*');
  ctx.assert.equal(await size(), 1.1);
  await german('Digit0', '=');
  ctx.assert.equal(await size(), 1);

  await press('Comma', CTRL, ',');
  ctx.assert.equal(await is(`document.querySelector('#settings').open`), false, 'Ctrl alone is not ⌘');
  await press('Comma', CTRL | SHIFT, '<');
  ctx.assert.equal(await is(`document.querySelector('#settings').open`), true, 'Ctrl+Shift+, the settings');

  const said = await is(`document.querySelector('#settings').textContent`);

  ctx.assert.ok(!/[⌘⌥⌃]|\bMac\b|macOS/.test(said), said.match(/.{0,40}([⌘⌥⌃]|\bMac\b|macOS).{0,40}/)?.[0]);
  await ctx.shot('settings');
  await press('Comma', CTRL | SHIFT, '<');
  await ctx.waitFor(`!document.querySelector('#settings').open`, { what: 'the settings shut' });

  await is(`document.activeElement?.blur()`);
  await press('Slash', SHIFT, '?');
  await ctx.waitFor(`document.querySelector('#keysheet').open`, { what: 'the sheet of keys' });
  const sheet = await is(`document.querySelector('#ksbody').textContent`);

  ctx.assert.match(sheet, /Ctrl\+Alt\+K/);
  ctx.assert.ok(!/[⌘⌥⌃]|\bMac\b|macOS/.test(sheet), 'a Linux’s keys alone');
  await ctx.shot('keys');

  // a box selects by words with Ctrl+Shift+←
  await is(
    `(() => { const q = document.querySelector('#ksq'); q.focus(); q.value = 'one two'; q.setSelectionRange(7, 7); })()`,
  );

  const taken = await is(
    `(() => { const e = new KeyboardEvent('keydown', { code: 'ArrowLeft', key: 'ArrowLeft', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }); document.querySelector('#ksq').dispatchEvent(e); return e.defaultPrevented; })()`,
  );

  ctx.assert.equal(taken, false);
  await press('Escape', 0, 'Escape');
  await is(`document.querySelector('#keysheet').close()`);

  // What's new: a key's name is longer here than its glyphs, and each picture still holds its words
  await is(`document.querySelector('#ksNews').click()`);

  for (const at of [0, 1, 2, 3]) {
    await is(`document.querySelector('#newsDots button[data-i="${at}"]').click()`);
    await ctx.settle();

    const spilt = await is(
      `[...document.querySelectorAll('#newsPic .nbox')].flatMap(box => { const edge = box.getBoundingClientRect().right; const right = node => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect().right; }; return [...[...box.querySelectorAll('.o')].filter(row => right(row) > edge).map(row => row.textContent), ...(edge > document.querySelector('#newsPic').getBoundingClientRect().right ? ['the box'] : [])]; })`,
    );

    ctx.assert.deepEqual(spilt, [], `What’s new, picture ${at + 1}`);
    await ctx.shot(`news-${at + 1}`);
  }

  await is(`document.querySelector('#news').close()`);

  // a terminal
  await press('KeyC', CTRL | ALT);
  await ctx.waitPrompt();

  await is(`(() => { window.__sent = []; window.__copied = []; const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (d) { try { const m = JSON.parse(d); if (m.t !== 'resize') window.__sent.push(m.t === 'in' ? m.d : m.t); } catch { /* not JSON: no keystroke */ } return send.call(this, d); };
    navigator.clipboard.writeText = async text => { window.__copied.push(text); }; document.querySelector('#termBody textarea').focus(); })()`);

  const sent = async (...how) => {
    await is(`window.__sent.length = 0`);
    await press(...how);
    return is(`window.__sent.join('')`);
  };

  ctx.assert.equal(await sent('Enter', CTRL, 'Enter'), '', 'Ctrl+⏎, the board’s, sends no draft');
  ctx.assert.equal(await sent('Digit2', ALT, '2'), '\x1b2', 'Alt+2: Meta, as a Linux terminal has it');

  // its last lines selected, by a drag
  const box = await is(
    `(() => { const { left, top, right, bottom } = document.querySelector('#termBody .xterm-screen').getBoundingClientRect(); return { left, top, right, bottom }; })()`,
  );

  for (const [type, left, top] of [
    ['mousePressed', box.left + 2, box.bottom - 45],
    ['mouseMoved', box.right - 40, box.bottom - 12],
    ['mouseReleased', box.right - 40, box.bottom - 12],
  ]) {
    await ctx.send('Input.dispatchMouseEvent', { type, x: left, y: top, button: 'left', buttons: 1, clickCount: 1 });
  }

  ctx.assert.equal(await sent('KeyC', CTRL | SHIFT, 'C'), '', 'Ctrl+Shift+C sends nothing');
  ctx.assert.equal(await is(`window.__copied.length`), 1, 'and copies');

  ctx.assert.ok(
    !(await sent('KeyV', CTRL | SHIFT, 'V')).includes('\x16'),
    'Ctrl+Shift+V is the browser’s paste, no ^V',
  );

  ctx.assert.ok((await sent('KeyK', CTRL | SHIFT, 'K')).includes('clear'), 'Ctrl+Shift+K clears');
  ctx.assert.equal(await sent('KeyC', CTRL, 'c'), '\x03', 'Ctrl+C is the program’s');
  await ctx.shot('done');
}
