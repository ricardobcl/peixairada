// Home opens at its top (2026-12-31), in a window it is taller than: on a reload, back from a long chat read at its end
// and from one read in its middle, and as the window is made shorter under it. And a chat opened from there is held at
// its end as any is: one that all but fills the column, then with a tab beside it.
import { makeFixture, replyLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

const WORDS =
  'A line of a reply long enough to take the width of the transcript, and to take two of them in half of it.';

export default async function (ctx) {
  const { assert } = ctx;
  const cwd = ctx.fixture.chats[0]?.cwd || process.cwd();
  const ago = minutes => new Date(Date.now() - minutes * 60_000);

  const lines = (count, at) => id =>
    Array.from({ length: count }, (_, index) => replyLines({ id, cwd, text: `${index + 1}. ${WORDS}`, at })).flat();

  const tall = height =>
    ctx.send('Emulation.setDeviceMetricsOverride', { width: 1500, height, deviceScaleFactor: 1, mobile: false });

  const log = () =>
    ctx.evaluate(
      `(el => ({ top: Math.round(el.scrollTop), room: el.scrollHeight - el.clientHeight }))(document.querySelector('#log'))`,
    );

  const atEnd = ({ top, room }) => room - top < 2;

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'Long', prompt: 'tell me everything', reply: 'here goes', at: ago(90), lines: lines(40, ago(80)) },
    { cwd, title: 'Short', prompt: 'and in short?', reply: 'this', at: ago(70), lines: lines(4, ago(60)) },
    ...Array.from({ length: 12 }, (_, index) => ({
      cwd,
      title: `Another ${index + 1}`,
      prompt: 'and this?',
      reply: 'Which of the two do you want?',
      at: ago(50 - index),
    })),
  ]);

  const [long, short] = chats;
  const out = {};

  const home = async what => {
    await ctx.waitFor(`!window.peix.state().current && document.querySelector('#home .hhead')`, { what });
    await ctx.settle();
    out[what] = await log();
    assert.ok(out[what].room > 100, `${what}: taller than the window, or this checks nothing (${out[what].room})`);
    assert.equal(out[what].top, 0, `${what}: at its top`);
  };

  const open = async (chat, count) => {
    await ctx.openChat(chat.id);
    await ctx.waitFor(`document.querySelectorAll('#log > .msg').length > ${count}`, { what: chat.title });
    await ctx.settle();
    return log();
  };

  const openLong = () => open(long, 40);
  const openShort = () => open(short, 4);

  await tall(420);
  await ctx.waitFor(`window.peix.session('${chats.at(-1).id}')`, { what: 'the chats' });
  await ctx.reload();
  await home('a reload');
  await ctx.shot('home');

  assert.ok(atEnd(await openLong()), 'a chat opens at its end');
  await ctx.key('Digit0');
  await home('from its end');

  await openLong();
  await ctx.evaluate(`document.querySelector('#log').scrollTop = 900`);
  await ctx.settle();
  await ctx.key('Digit0');
  await home('from its middle');

  await tall(360);
  await home('a shorter window');

  // a chat the column just holds, so nothing scrolls as it opens; its lines then wrap past the foot
  await tall(360 + (await openShort()).room + 20);
  await openLong();
  await ctx.key('Digit0');
  await home('over a short chat');
  out.short = await openShort();
  assert.equal(out.short.room, 0, 'the column holds all of it');
  await ctx.key('KeyD');
  await ctx.waitFor(`document.querySelector('#log').clientWidth < 700`, { what: 'a tab beside it' });
  await ctx.settle();
  out.beside = await log();
  await ctx.shot('beside');
  assert.ok(out.beside.room > 40, `more than it holds: ${out.beside.room}`);
  assert.ok(atEnd(out.beside), `its end in sight (${out.beside.top} of ${out.beside.room})`);
  return out;
}
