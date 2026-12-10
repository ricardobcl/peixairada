// A link ⌘-clicked in a page in the pane (2026-12-10), as a browser's: a tab of its own beside the page, on its strip,
// the page staying in front and the keys where they were; ⇧⌘ brings the new tab forward. Before, a WKWebView followed
// the link where it was. The click is the navigation action WebKit hands the pane's delegate for one (the probe's
// `policy`): a script's click() carries no modifier to it.
export const meta = {};

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;

  await ctx.board();
  await ctx.openChat(plain.id);
  const from = ctx.solid('00ff00');

  await ctx.link(from);
  const { key, g } = await ctx.halfOf(from);
  const t0 = Date.now();

  while (!(await ctx.win()).panes[key]?.up && Date.now() - t0 < 10_000) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  await ctx.page(
    key,
    `await new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r)); return true`,
  );

  // a link clicked there with the keys held, as WebKit asks the pane's delegate about one: what it decided
  const click = (href, mods) => ctx.ask('policy', { key, url: href, mods });

  const focusWas = await ctx.js(`return peix.state().focusG`);
  const behind = ctx.solid('0000ff');

  ctx.assert.equal(await click(behind, ['cmd']), 'cancel', 'not followed where it was clicked');

  await ctx.until(
    `peix.state().strips[${g}].some(k => k.endsWith(${JSON.stringify(behind)}))`,
    'a tab for the ⌘-click',
  );

  const strip = await ctx.js(`return peix.state().strips[${g}]`);

  ctx.assert.equal(
    strip[strip.indexOf(key) + 1]?.endsWith(behind),
    true,
    `right after the page: ${JSON.stringify(strip)}`,
  );

  ctx.assert.equal(await ctx.js(`return peix.state().halves[${g}]`), key, 'the page it came from still in front');
  ctx.assert.equal(await ctx.js(`return peix.state().focusG`), focusWas, 'the keys where they were');

  ctx.assert.match(
    ctx.appLog(),
    /pane: a new tab behind from \S+ — 127\.0\.0\.1 on a tab of its own/,
    'the shell says so',
  );

  const ahead = ctx.solid('ff0000');

  ctx.assert.equal(await click(ahead, ['cmd', 'shift']), 'cancel', '⇧⌘: not followed either');
  const { key: aheadKey } = await ctx.halfOf(ahead);

  ctx.assert.ok(aheadKey.endsWith(ahead), '⇧⌘: the new tab in front');
  ctx.assert.equal(await click(ctx.solid('ffff00'), []), 'allow', 'a plain click: followed where it was, as ever');
  return { strip, ahead: aheadKey };
}
