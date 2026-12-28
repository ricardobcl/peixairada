// Claude's colours follow the board's (drawer.js: hearLook, sayLook). Its /theme on Auto, Claude Code asks the terminal's
// ground as it starts and again only when told that dark or light changed, which xterm 5.5 never says. The fake asks as
// the real one does and prints the answer. What this checks: Light picked in Settings, and Claude is told once and reads
// the ground worn; a chat not on screen at the change is told as it is opened again; and a zsh, which never asked, is
// sent nothing.
export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: { FAKE_FOLLOW: '1' },
  prefs: { skinFollow: false, look: 'dark' },
};

export default async function (ctx) {
  const [one, two] = ctx.fixture.chats;
  const look = mode => ctx.evaluate(`document.querySelector('#lookPick [data-look="${mode}"]').click()`);

  // the ground each answer named, dark or light, as the fake printed them
  const grounds = async () =>
    ((await ctx.screen(0)).join('\n').match(/ground rgb:[\da-f/]+/g) || []).map(said =>
      parseInt(said.slice(11, 13), 16) < 128 ? 'dark' : 'light',
    );

  const told = (count, what) =>
    ctx.waitFor(
      `window.peix.screen(0).filter(row => /ground rgb:/.test(row)).length >= ${count} && window.peix.term(0).ws === 1`,
      { what, timeout: 20_000 },
    );

  await ctx.openChat(one.id);
  await ctx.key('KeyC');
  await told(1, 'Claude told as its drawer is attached');
  await ctx.waitPrompt(30_000, 0);
  await ctx.settle();
  ctx.assert.deepEqual(await grounds(), ['dark']);

  await look('light');
  await told(2, 'Claude told of the light');
  await ctx.settle();
  ctx.assert.deepEqual(await grounds(), ['dark', 'light'], 'once, and the ground it reads is the one worn');

  // the look changed with another chat open: told when it is opened again
  await ctx.openChat(two.id);
  await ctx.waitFor(`!window.peix.term(0).id`, { what: 'the other chat, with no drawer' });
  await look('dark');
  await ctx.openChat(one.id);
  await told(3, 'Claude told as its chat is opened again');
  await ctx.settle();
  ctx.assert.deepEqual(await grounds(), ['dark', 'light', 'dark']);

  // a zsh beside it, whatever runs in it: nothing it did not ask for
  await ctx.cmd('KeyT');
  await ctx.waitFor(`/^shell:/.test(window.peix.state().tab) && window.peix.term(1).ws === 1`, { what: 'a zsh' });
  await ctx.waitFor(`window.peix.screen(1).some(row => row.trim())`, { what: 'its prompt' });
  await ctx.type('cat -v\r', 1);
  await ctx.waitFor(`window.peix.screen(1).some(row => /cat -v/.test(row))`, { what: 'cat running in it' });
  await look('light');
  await told(4, 'Claude, beside it, told');
  await ctx.type('the end', 1);
  await ctx.waitFor(`window.peix.screen(1).some(row => /the end/.test(row))`, { what: 'words typed after' });
  const zsh = (await ctx.screen(1)).join('\n');

  // as `cat -v` writes it: 997 alone may be in the computer's name, which the prompt says
  ctx.assert.ok(!/\?997|\^\[/.test(zsh), `nothing typed into the zsh: ${zsh.trim()}`);
  await ctx.shot('claude-look');
  return { grounds: await grounds() };
}
