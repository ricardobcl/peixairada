// The drawers' font (2026-11-28; Settings › Terminal › Font): a prompt's Powerline glyphs are boxes in the board's own
// stack wherever no font of it has them, so a font is picked. What this keeps honest: the list is what this computer has
// (here Adwaita Mono, which carries the glyphs, and Liberation Mono), Default first and Other… last; a pick reaches a
// drawer already open, refitted to its new cells, and the one opened after; a name typed that is not here says so and
// the stack behind it still draws; Default is the stack alone; the pick outlives a reload.
export const meta = { server: true, fake: true, fixture: 'auto', prefs: { settingsPane: 'term' } };

const STACK = 'ui-monospace, SFMono-Regular, Menlo, monospace';

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];
  const rowsFont = () => ctx.evaluate(`getComputedStyle(document.querySelector('#termBodyB .xterm-rows')).fontFamily`);

  const fits = async what => {
    await ctx.settle();
    const term = await ctx.peix('term(1)');

    ctx.assert.ok(
      term.screen.w <= term.body.w + 0.5 && term.screen.h <= term.body.h + 0.5,
      `${what}: the screen (${term.screen.w}×${term.screen.h}) fits the body (${term.body.w}×${term.body.h})`,
    );

    return ctx.peix('grid(1)');
  };

  const pick = value =>
    ctx.evaluate(
      `(() => { const s = document.querySelector('#termFont'); s.focus(); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`,
    );

  const say = () => ctx.evaluate(`document.querySelector('#termFontSay').textContent`);

  await ctx.openChat(chat.id);
  await ctx.key('KeyT'); // ⌥⌘T: a zsh beside the chat
  await ctx.waitFor(`!!document.querySelector('#termBodyB .xterm-rows')`, { what: 'a zsh beside the chat' });
  ctx.assert.equal(await rowsFont(), STACK, "the drawer in the board's stack to begin with");
  const before = await fits('the default');

  // Settings › Terminal: the list, found on this computer
  await ctx.evaluate(`document.querySelector('#settingsBtn').click()`);

  await ctx.waitFor(`document.querySelector('#settings').open && !document.querySelector('#spTerm').hidden`, {
    what: 'Settings on its Terminal pane',
  });

  await ctx.waitFor(`document.querySelectorAll('#termFont optgroup option').length > 0`, { what: 'the fonts found' });

  const options = JSON.parse(
    await ctx.evaluate(`JSON.stringify([...document.querySelectorAll('#termFont option')].map(o => o.textContent))`),
  );

  ctx.assert.equal(options[0], 'Default', 'Default first');
  ctx.assert.equal(options.at(-1), 'Other…', 'Other… last');

  for (const font of ['Adwaita Mono', 'Liberation Mono']) {
    ctx.assert.ok(options.includes(font), `${font} found here (${options.join(', ')})`);
  }

  // a pick reaches the drawer open, refitted
  await pick('Adwaita Mono');

  await ctx.waitFor(
    `getComputedStyle(document.querySelector('#termBodyB .xterm-rows')).fontFamily.startsWith('"Adwaita Mono"')`,
    {
      what: 'the drawer in Adwaita Mono',
    },
  );

  ctx.assert.equal(await ctx.evaluate(`window.peix.prefs().termFont`), 'Adwaita Mono', 'kept');

  ctx.assert.equal(
    await say(),
    '',
    'a font that is here: its line names no glyphs (2026-11-29), the prompt shows them',
  );

  const adwaita = await fits('Adwaita Mono');

  await ctx.settle();
  await ctx.shot('adwaita');

  await pick('Liberation Mono');

  await ctx.waitFor(
    `getComputedStyle(document.querySelector('#termBodyB .xterm-rows')).fontFamily.startsWith('"Liberation Mono"')`,
    {
      what: 'the drawer in Liberation Mono',
    },
  );

  await fits('Liberation Mono');

  // a name typed that is not here: said, and the stack behind it draws
  await pick('*other');
  await ctx.waitFor(`!document.querySelector('#termFontOtherRow').hidden`, { what: 'the name box' });

  await ctx.evaluate(
    `(() => { const box = document.querySelector('#termFontOther'); box.value = 'Nope Font Here'; box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`,
  );

  await ctx.waitFor(`document.querySelector('#termFontOtherRow').hidden`, { what: 'the box put away' });
  ctx.assert.match(await say(), /Nope Font Here is not on this computer/, 'not here, said');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#termFont').selectedOptions[0].textContent`),
    'Nope Font Here — not found',
    'listed as not found',
  );

  ctx.assert.equal(await rowsFont(), `"Nope Font Here", ${STACK}`, 'first in the stack all the same');
  await fits('a font not here');

  // Default: the stack alone
  await pick('');

  await ctx.waitFor(
    `getComputedStyle(document.querySelector('#termBodyB .xterm-rows')).fontFamily === ${JSON.stringify(STACK)}`,
    {
      what: 'the stack again',
    },
  );

  ctx.assert.equal(await ctx.evaluate(`window.peix.prefs().termFont`), null, 'none kept');

  ctx.assert.equal(
    await say(),
    'SF Mono or Menlo, else the browser’s monospace',
    'Default: the stack named, no glyphs',
  );

  const back = await fits('the default again');

  ctx.assert.deepEqual([back.cols, back.rows], [before.cols, before.rows], 'the same grid as before');

  // outlives a reload: the drawer comes back in it
  await pick('Adwaita Mono');
  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitFor(`!!document.querySelector('#termBodyB .xterm-rows')`, { what: 'the zsh back after the reload' });
  ctx.assert.match(await rowsFont(), /^"Adwaita Mono"/, 'the drawer in it after a reload');

  return { options, adwaita: [adwaita.cols, adwaita.rows], before: [before.cols, before.rows] };
}
