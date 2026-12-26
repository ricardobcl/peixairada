// The small terminal a question is read from (tiles.js, mountMini), on a real drawer: it is as wide and as tall as the
// drawer, which the column's changes resize (Space turned on beside it, the window), never what the board last heard of
// it; and with the server started again it reads and answers as before. The fake claude's /permission is what asks.
export const meta = { server: true, fake: true, fixture: 'auto', prefs: { cards: 'compact' } };

export default async function (ctx) {
  const { assert } = ctx;
  const chat = ctx.fixture.chats[1];
  const pill = `document.querySelector('#spgrid .spt[data-id="${chat.id}"] .spask')`;
  const mini = `peix.spMini(peix.session('${chat.id}').terminal.id)`;

  /** The drawer's size, as its PTY has it, and the small terminal's. */
  const sizes = async () => {
    const [drawer] = await ctx.server.terminals();

    return [
      [drawer.cols, drawer.rows],
      await ctx.evaluate(`(small => small && [small.xt.cols, small.xt.rows])(${mini})`),
    ];
  };

  const alike = async what => {
    let last = null;

    for (let tries = 0; tries < 60; tries++) {
      last = await sizes();
      if (last[1] && String(last[0]) === String(last[1])) return last[0];
      await ctx.sleep(100);
    }

    assert.fail(`${what}: the drawer is ${last[0]}, its small terminal ${last[1]}`);
  };

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.settle();
  const [[wide]] = await sizes();

  await ctx.evaluate(`peix.xt(0).input('/permission\\r')`);
  await ctx.waitFor(`peix.session('${chat.id}').status === 'needs-input'`, { what: 'it asks' });

  // Space beside it: the chat's column is narrower, and the drawer with it
  await ctx.key('KeyX');
  await ctx.waitFor(`${pill}?.innerText.includes('2 answers')`, { what: 'its question read', timeout: 15_000 });
  await ctx.settle();
  const [narrow] = await alike('Space turned on');

  assert.ok(narrow < wide, `the drawer narrowed: ${wide} to ${narrow}`);

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1500,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.settle();
  await ctx.sleep(500);
  await alike('the window smaller');

  // the server started again under the page: its question is answered from the node all the same
  await ctx.evaluate('window.samePage = true');
  await ctx.server.restart();

  await ctx.waitFor(`${mini}?.ws.readyState === 1 && ${pill}?.innerText.includes('2 answers')`, {
    what: 'its drawer read again',
    timeout: 20_000,
  });

  assert.equal(await ctx.evaluate('window.samePage'), true);
  await alike('the server started again');
  await ctx.evaluate(`${pill}.click()`);
  await ctx.waitFor(`document.querySelectorAll('#spaskp .spao').length === 2`, { what: 'its panel' });
  await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key: '2', text: '2' });
  await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key: '2' });

  await ctx.waitFor(`peix.screen(0).some(row => row.includes('permission: refused'))`, {
    what: 'the answer, in its drawer',
  });

  await ctx.waitFor(`document.querySelector('#spaskp').hidden`, { what: 'the panel gone' });
}
