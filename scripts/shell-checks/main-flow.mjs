// The board as it is used every day, in the app's own window and engine (2026-12-31), with keys typed as macOS hands them
// over: Home at its top, a chat opened from its card, its claude resumed, a prompt typed and answered, a permission answered by
// its number in the sitting, from one drawer to another and back, a shell beside, and the window smaller and larger. Each
// step's drawer is asked for its own chat's words, its prompt in sight and nothing of it past the window. The scenarios do
// all of it in Chrome, which nobody has the board in.
export const meta = { fake: true };

export default async function (ctx) {
  const { assert } = ctx;
  const [other, chat] = ctx.fixture.chats;
  const type = text => ctx.ask('type', { text });
  const status = `peix.session('${chat.id}').status`;
  const says = (words, half = 0) => `peix.screen(${half}).some(row => row.includes(${JSON.stringify(words)}))`;

  /** The drawers in sight: each with its prompt in a row on show, its screen in its box and in the window. */
  const whole = async (what, halves = 1) => {
    await ctx.settle();

    const drawers = `[['#termBody', 0], ['#termBodyB', 1]].slice(0, ${halves}).map(([id, half]) => {
      const box = document.querySelector(id).getBoundingClientRect();
      const screen = document.querySelector(id + ' .xterm-screen')?.getBoundingClientRect();
      return !!screen && peix.screen(half).some(row => /[$%❯]/.test(row)) && screen.width > 200 && screen.height > 100 &&
        screen.right <= box.right + 1 && screen.bottom <= box.bottom + 1 && box.right <= innerWidth && box.bottom <= innerHeight;
    })`;

    await ctx.until(`${drawers}.every(Boolean)`, `${what}: every drawer whole, its prompt in sight`);
  };

  const { w, h } = await ctx.win();
  const log = `document.querySelector('#log')`;

  await ctx.board();
  await ctx.until(`!peix.state().current && document.querySelector('#home .hhead')`, 'Home');
  await ctx.settle();
  await ctx.size(w, 400); // lower than Home is, or its top is all there is to see
  await ctx.until(`${log}.scrollHeight - ${log}.clientHeight > 40`, 'Home taller than the window');
  await ctx.settle();
  assert.equal(await ctx.js(`return ${log}.scrollTop`), 0, 'Home at its top');
  await ctx.size(w, h);

  await ctx.js(`document.querySelector('#slist > .card[data-id="${chat.id}"]').click(); return true`);
  await ctx.until(`document.querySelector('#log')?.dataset.sid === '${chat.id}'`, 'the chat, from its card');
  await ctx.key('KeyC');
  await ctx.until(says('❯'), 'its claude, resumed', 30_000);
  await whole('resumed');

  await type('what is 1 + 1?\r');
  await ctx.until(`${status} === 'working' || ${says('This is the fake claude')}`, 'the prompt sent');
  await ctx.until(`${status} !== 'working' && ${says('✻ Done in')}`, 'its answer, whole'); // what is typed before that is lost
  assert.ok(await ctx.js(`return ${says('what is 1 + 1?')}`), 'the prompt as typed');
  await ctx.shot('1-answered');

  await type('/permission\r');
  await ctx.until(`${status} === 'needs-input'`, 'a permission asked for');
  await ctx.key('Digit0');
  await ctx.until(`document.querySelector('#home .sitgo')`, 'the sitting offered on Home');
  await ctx.js(`document.querySelector('#home .sitgo').click(); return true`);
  await ctx.until(`document.querySelectorAll('#sit .sito').length === 2`, 'its two answers');
  await ctx.settle();
  await ctx.shot('2-sitting');
  await new Promise(done => setTimeout(done, 600)); // a question that came up by itself is looked at before it is answered
  await type('1');
  await ctx.until(`${status} !== 'needs-input'`, 'the permission answered');
  await ctx.js(`const sit = document.querySelector('#sit'); if (sit.open) sit.close(); return true`);

  await ctx.openChat(chat.id);
  await ctx.until(says('permission: approved'), 'yes, as its claude heard it');

  await ctx.openChat(other.id);
  await ctx.key('KeyC');
  await ctx.until(says('❯'), 'the other chat’s claude', 30_000);

  for (let turn = 0; turn < 4; turn++) {
    await ctx.openChat(chat.id);
    await ctx.until(says('permission: approved'), `the first chat’s drawer, time ${turn + 1}`, 5000);
    await ctx.openChat(other.id);
    await ctx.until(`${says('❯')} && !${says('permission: approved')}`, `the other’s, time ${turn + 1}`, 5000);
  }

  await ctx.openChat(chat.id);
  await whole('back');

  await ctx.key('KeyT');
  await ctx.until(`peix.state().split && peix.screen(1).some(row => /[$%❯]/.test(row))`, 'a shell beside', 30_000);
  await whole('split', 2);

  for (const [width, height] of [
    [900, 600],
    [w, h],
  ]) {
    await ctx.size(width, height);
    await ctx.until(`Math.abs(innerWidth - ${width}) < 2`, `the window ${width} wide`);
    await whole(`${width} wide`, 2);
    await ctx.shot(`3-${width}`);
  }

  await ctx.js(`document.querySelector('#termBody textarea').focus(); return true`);
  await type('still here');
  await ctx.until(says('still here'), 'keys to the drawer still');
  return { w, h };
}
