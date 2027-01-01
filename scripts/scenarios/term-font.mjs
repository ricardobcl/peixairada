// The drawers' font (2026-11-28; Settings › Terminal › Font): a prompt's Powerline glyphs are boxes in the board's own
// stack wherever no font of it has them, so a font is picked. What this keeps honest: the list is what this computer has
// (two fonts every machine of its kind has: Monaco and Courier New on a Mac, Adwaita Mono and Liberation Mono on Linux —
// 2026-12-03), Default first and Other… last; a pick reaches a drawer already open, refitted to its new cells, and the
// one opened after; the name box is greyed with its reason till Other…, never hidden; a name typed that is not here
// says so and the stack behind it still draws; Default is the stack alone; the pick outlives a reload.
// its rows in the page are what it reads; and the fonts are the computer's own
export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: process.platform === 'darwin' ? {} : { FONT_DIRS: '/usr/share/fonts' },
  prefs: { settingsPane: 'term', termGpu: false },
};

const STACK = 'ui-monospace, SFMono-Regular, Menlo, monospace';
const [ONE, TWO] = process.platform === 'darwin' ? ['Monaco', 'Courier New'] : ['Adwaita Mono', 'Liberation Mono'];
const unquoted = family => family.replace(/"/g, ''); // Chrome writes a one-word family bare: Monaco, not "Monaco"

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];
  const rowsFont = () => ctx.evaluate(`getComputedStyle(document.querySelector('#termBodyB .xterm-rows')).fontFamily`);

  const fits = async what => {
    const term = await ctx.fitted(1);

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

  // the terminal under the row (2026-11-29): its lines, its font and size, its ground and the drawer's
  const preview = () =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const box = document.querySelector('#termFontPrev');
          const own = getComputedStyle(box);
          const rows = getComputedStyle(document.querySelector('#termBodyB .xterm-rows'));
          const view = getComputedStyle(document.querySelector('#termBodyB .xterm-viewport'));
          return {
            lines: box.textContent.split('\\n'),
            font: own.fontFamily, size: own.fontSize, drawer: rows.fontFamily, drawerSize: rows.fontSize,
            ground: own.backgroundColor, drawerGround: view.backgroundColor,
            under: box.getBoundingClientRect().top >= document.querySelector('#termFont').getBoundingClientRect().bottom,
          };
        })())`,
      )
      .then(JSON.parse);

  await ctx.openChat(chat.id);
  await ctx.key('KeyT'); // ⌥⌘T: a zsh beside the chat
  await ctx.waitFor(`!!document.querySelector('#termBodyB .xterm-rows')`, { what: 'a zsh beside the chat' });
  ctx.assert.equal(await rowsFont(), STACK, "the drawer in the board's stack to begin with");
  const before = await fits('the default');

  // Settings › Terminal: the list, found on this computer
  await ctx.evaluate(`document.querySelector('#rail [data-code="Comma"]').click()`);

  await ctx.waitFor(`document.querySelector('#settings').open && !document.querySelector('#spTerm').hidden`, {
    what: 'Settings on its Terminal pane',
  });

  await ctx.waitFor(`document.querySelectorAll('#termFont optgroup option').length > 0`, { what: 'the fonts found' });

  const options = JSON.parse(
    await ctx.evaluate(`JSON.stringify([...document.querySelectorAll('#termFont option')].map(o => o.textContent))`),
  );

  ctx.assert.equal(options[0], 'Default', 'Default first');
  ctx.assert.equal(options.at(-1), 'Other…', 'Other… last');

  for (const font of [ONE, TWO]) {
    ctx.assert.ok(options.includes(font), `${font} found here (${options.join(', ')})`);
  }

  // under the row, a few lines of a terminal as the drawer draws them (2026-11-29: a Powerline prompt before)
  const shown = await preview();

  ctx.assert.equal(shown.lines.length, 5, `five lines: ${shown.lines.join(' | ')}`);
  ctx.assert.match(shown.lines[0], /^~\/peixairada \$ git diff -w$/, 'a prompt and a command');
  ctx.assert.equal(/[\uE000-\uF8FF]/u.test(shown.lines.join('')), false, 'no glyph of the private-use area');

  ctx.assert.deepEqual(
    [shown.font, shown.size, shown.ground, shown.under],
    [shown.drawer, shown.drawerSize, shown.drawerGround, true],
    'the drawer’s font, size and ground, under the row',
  );

  // a pick reaches the drawer open, refitted
  await pick(ONE);

  await ctx.waitFor(
    `getComputedStyle(document.querySelector('#termBodyB .xterm-rows')).fontFamily.replace(/"/g, '').startsWith('${ONE},')`,
    {
      what: `the drawer in ${ONE}`,
    },
  );

  ctx.assert.equal(await ctx.evaluate(`window.peix.prefs().termFont`), ONE, 'kept');
  ctx.assert.ok(unquoted((await preview()).font).startsWith(`${ONE},`), 'the terminal under the row in it too');

  ctx.assert.equal(
    await say(),
    '',
    'a font that is here: its line names no glyphs (2026-11-29), the prompt shows them',
  );

  const first = await fits(ONE);

  await ctx.settle();
  await ctx.shot('first');

  await pick(TWO);

  await ctx.waitFor(
    `getComputedStyle(document.querySelector('#termBodyB .xterm-rows')).fontFamily.replace(/"/g, '').startsWith('${TWO},')`,
    {
      what: `the drawer in ${TWO}`,
    },
  );

  await fits(TWO);

  // the name box: there all along, greyed with its reason till Other… (2026-12-03)
  const nameRow = () =>
    ctx.evaluate(
      `(row => ({ hidden: row.hidden || !row.getClientRects().length, off: row.classList.contains('off'), disabled: row.querySelector('input').disabled, say: row.querySelector('small').textContent }))(document.querySelector('#termFontOtherRow'))`,
    );

  ctx.assert.deepEqual(
    await nameRow(),
    { hidden: false, off: true, disabled: true, say: 'Pick Other… in the list above' },
    'the name box greyed, its reason said',
  );

  // a name typed that is not here: said, and the stack behind it draws
  await pick('*other');
  await ctx.waitFor(`!document.querySelector('#termFontOther').disabled`, { what: 'the name box' });

  await ctx.evaluate(
    `(() => { const box = document.querySelector('#termFontOther'); box.value = 'Nope Font Here'; box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`,
  );

  await ctx.waitFor(`document.querySelector('#termFontOther').disabled`, { what: 'the box greyed again' });
  ctx.assert.match(await say(), /Nope Font Here is not on this computer/, 'not here, said');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#termFont').selectedOptions[0].textContent`),
    'Nope Font Here — not found',
    'listed as not found',
  );

  // first in the stack all the same, once the server has said it has no file of it (2026-12-12)
  await ctx.waitFor(
    `getComputedStyle(document.querySelector('#termBodyB .xterm-rows')).fontFamily.replaceAll('"', '').startsWith('Nope Font Here, ')`,
    { what: 'the drawer asked to wear it' },
  );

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
  await pick(ONE);
  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitFor(`!!document.querySelector('#termBodyB .xterm-rows')`, { what: 'the zsh back after the reload' });
  ctx.assert.ok(unquoted(await rowsFont()).startsWith(`${ONE},`), 'the drawer in it after a reload');

  return { options, first: [first.cols, first.rows], before: [before.cols, before.rows] };
}
