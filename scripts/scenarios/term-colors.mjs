// A drawer's sixteen colours (2026-12-14): each half its own, tokens.css's, in xterm's theme. The light half had none
// and its drawers wore xterm's, made for a dark ground (its yellow, white and bright colours unreadable on the light
// one). A zsh in light prints the sixteen; the theme carries the light half's; Dark switches the drawer to its own.
// Their contrast on the terminal's ground is the inks test's.
export const meta = { server: true, fake: true, fixture: 'auto', prefs: { skinFollow: false, look: 'light' } };

const NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

export default async function (ctx) {
  const out = {};
  const chat = ctx.fixture.chats[1];

  await ctx.openChat(chat.id);
  await ctx.key('KeyT'); // ⌥⌘T: a zsh in the chat's folder, the right half

  await ctx.waitFor(`/^shell:/.test(window.peix.state().tab) && window.peix.term().ws === 1`, {
    what: 'the zsh tab, attached',
  });

  // the sixteen as words in their colour: the normal eight, then the bright
  const line = base => NAMES.map((name, index) => `\\e[${base + index}m${base === 90 ? 'br-' : ''}${name}`).join(' ');

  await ctx.type(`printf '${line(30)}\\e[0m\\n${line(90)}\\e[0m\\nansi%s\\n' done`, 1);

  await ctx.waitFor(`window.peix.screen(1).some(r => /^ansidone$/.test(r.trim()))`, {
    what: 'the sixteen printed',
    timeout: 20_000,
  });

  const theme = () =>
    ctx.evaluate(
      `(t => JSON.stringify(Object.fromEntries(['background', 'black', 'red', 'yellow', 'white', 'brightBlack', 'brightYellow', 'brightWhite'].map(k => [k, t[k]]))))(window.peix.xt(1).options.theme)`,
    );

  const tokens = index =>
    ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--ansi-${index}').trim()`);

  out.light = JSON.parse(await theme());

  ctx.assert.deepEqual(
    out.light,
    {
      background: '#f4f3ee',
      black: await tokens(0),
      red: await tokens(1),
      yellow: await tokens(3),
      white: await tokens(7),
      brightBlack: await tokens(8),
      brightYellow: await tokens(11),
      brightWhite: await tokens(15),
    },
    `the light half's own sixteen in the drawer: ${JSON.stringify(out.light)}`,
  );

  ctx.assert.equal(out.light.red, '#b1232e', "the light half's red, not xterm's");
  await ctx.settle();
  await ctx.shot('light');

  await ctx.evaluate(`document.querySelector('#lookPick [data-look="dark"]').click()`);
  await ctx.waitFor(`document.documentElement.dataset.theme === 'dark'`, { what: 'Dark' });

  await ctx.waitFor(`window.peix.xt(1).options.theme.red === '#ef6060'`, {
    what: "the dark half's red, in the drawer",
  });

  out.dark = JSON.parse(await theme());
  ctx.assert.equal(out.dark.brightWhite, '#f4f2ec', "the dark half's bright white");
  await ctx.settle();
  await ctx.shot('dark');
  return out;
}
