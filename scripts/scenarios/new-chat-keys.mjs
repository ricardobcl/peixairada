// The first keys of a new chat (2026-12-31), pressed while the server starts it: none goes into the chat you leave, whose
// terminal has the keys till then, and all are at the new one's prompt, in order. One that does not start gives them back
// in words, and the keys go to the open chat again. A start is made slow here, as a busy Mac's is.
export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const { assert } = ctx;
  const [, plain] = ctx.fixture.chats;

  const press = async keys => {
    for (const key of keys) {
      await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
      await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
      await ctx.sleep(30);
    }
  };

  /** The next start 500 ms late, and refused when `why`. */
  const slow = why =>
    ctx.evaluate(`(() => {
      const real = window.fetch;
      window.fetch = async (url, options) => {
        if (!String(url).endsWith('/api/terminals') || options?.method !== 'POST') return real(url, options);
        window.fetch = real;
        await new Promise(resolve => setTimeout(resolve, 500));
        return ${JSON.stringify(why)} ? new Response(JSON.stringify({ error: ${JSON.stringify(why)} }), { status: 409, headers: { 'content-type': 'application/json' } }) : real(url, options);
      };
    })()`);

  const enter = () =>
    ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))`,
    );

  /** A new chat in the open one's folder, by the keys: ⌥⌘N ⏎ ⏎. */
  const start = async () => {
    await ctx.key('KeyN');

    await ctx.waitFor(
      `document.querySelector('#pick').open && document.querySelector('#picklist .pkrow.sel .cur')?.textContent === 'current'`,
      { what: 'the project step' },
    );

    await enter();

    await ctx.waitFor(`document.querySelector('#picklist .pkrow.sel')?.textContent.includes('new chat')`, {
      what: 'the chats step',
    });

    await enter();
  };

  const prompt = async () => (await ctx.screen()).filter(row => /^❯/.test(row)).map(row => row.trim());

  await ctx.evaluate(
    `(key => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) || '{}'), project: ${JSON.stringify(plain.cwd)} })))('peixairada-prefs')`,
  );

  await ctx.reload();
  await ctx.openChat(plain.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  // ---- refused: said, and the open chat has the keys again
  await slow('its folder is not there');
  await start();
  await press('fix the login');

  await ctx.waitFor(`document.querySelector('.note')`, { what: 'why it did not start' });

  assert.match(
    await ctx.evaluate(`document.querySelector('.note').textContent`),
    /its folder is not there Not typed: “fix the login”$/,
  );

  assert.deepEqual(await prompt(), ['❯'], 'none of it here');
  await press('ok');
  await ctx.waitFor(`window.peix.screen(0).some(row => row.trim() === '❯ ok')`, { what: 'the keys here again' });

  // ---- started, late
  await slow('');
  await start();
  await press('fix the login page please');

  await ctx.waitFor(`window.peix.screen(0).some(row => row.trim() === '❯ fix the login page please')`, {
    what: 'the whole line at the new one',
    timeout: 15_000,
  });

  assert.notEqual(await ctx.evaluate(`window.peix.state().current`), plain.id);
  await ctx.settle();
  await ctx.shot('new');
  await ctx.evaluate(`document.querySelector('#slist > .card[data-id="${plain.id}"] .title').click()`);
  await ctx.waitFor(`window.peix.screen(0).some(row => /^❯/.test(row))`, { what: 'the chat left' });
  assert.deepEqual(await prompt(), ['❯ ok'], 'its prompt as it was');
}
