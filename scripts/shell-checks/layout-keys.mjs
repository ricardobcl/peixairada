// The board's ⌘ keys pressed on a web page beside a chat, under other keyboard layouts (2026-12-31): a letter is the one the
// layout types, a digit the key at its place, which on a French layout types & é à.
export const meta = {};

export default async function (ctx) {
  await ctx.board();

  const press = (code, chars, ...mods) => ctx.ask('hotkey', { code, chars, mods: ['cmd', ...mods] });

  for (const [code, chars, digit] of [
    [18, '&', 'Digit1'],
    [19, 'é', 'Digit2'],
    [29, 'à', 'Digit0'],
    [18, '1', 'Digit1'],
  ]) {
    ctx.assert.deepEqual(await press(code, chars), [digit, 'cmd'], chars);
  }

  ctx.assert.equal(await press(13, 'z'), null, '⌘Z where W is: the page’s');
  ctx.assert.deepEqual(await press(40, 't'), ['KeyT', 'cmd'], '⌘T on Dvorak');
  return { ok: true };
}
