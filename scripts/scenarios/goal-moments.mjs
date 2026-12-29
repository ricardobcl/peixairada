// A goal's moments (2026-12-29, js/goal/moments.js): its plate stamped on as a chat becomes one, a part's bar popping as
// it is done, a light over its card once it is reached — each once, by the moves the page records —, and the status bar's
// fish gold with a flag on its back till its chat is opened with the keys in the window, which the board is told. A chat
// muted has no gold fish; under reduced motion nothing plays, and the fish and the words still say it.
import { goalBoard, part } from '../goal-board.mjs';

const board = goalBoard();

export const meta = { ...board.meta, realMotion: true };

export default async function (ctx) {
  const { assert } = ctx;

  const { main, others, call, goal } = await board.open(ctx, [
    { cwd: board.repos.gateway, title: 'Another chat', prompt: 'x', reply: 'y', at: new Date(Date.now() - 60_000) },
  ]);

  const played = async () =>
    (await ctx.peix('motion()')).filter(({ kind }) => kind.startsWith('goal-')).map(({ kind }) => kind);

  const fish = () =>
    ctx.evaluate(
      `(lane => ({ gold: lane.matches('.gold'), flag: getComputedStyle(lane.querySelector('.fflag')).display !== 'none', says: lane.getAttribute('aria-label') }))(document.querySelector('#sbSwim'))`,
    );

  const over = async num =>
    assert.equal((await ctx.server.post(`api/goal/${(await goal()).id}/part`, { n: num, does: 'over' })).status, 200);

  const plays = (kinds, what) =>
    ctx.waitFor(
      `JSON.stringify(window.peix.motion().map(one => one.kind).filter(kind => kind.startsWith('goal-'))) === ${JSON.stringify(JSON.stringify(kinds))}`,
      { what },
    );

  await ctx.openChat(others[0].id);
  await call(main.id, 'goal_plan', { aim: 'Limits per account', parts: [part('The table'), part('The check')] });
  await plays(['goal-made'], 'the stamp');

  await ctx.server.post(`api/goal/${(await goal()).id}/start`, { cut: [] });
  await ctx.waitFor(`window.peix.goals()[0].parts.every(one => one.chat)`, { what: 'two chats' });

  for (const { chat } of (await goal()).parts) {
    await ctx.waitFor(`window.peix.session('${chat}')?.lastReplyAt`, { what: 'a first reply' });
  }

  await over(1);
  await plays(['goal-made', 'goal-part'], 'a bar');
  assert.equal((await fish()).gold, false);

  await over(2);
  await ctx.waitFor(`document.querySelector('#sbSwim').matches('.gold')`, { what: 'the gold fish' });
  const reached = await fish();

  assert.equal(reached.flag, true);
  assert.match(reached.says, /^Goal reached: Limits per account\. /);
  await ctx.waitFor(`window.peix.motion().some(one => one.kind === 'goal-won')`, { what: 'the light' }); // two frames after the fish
  await ctx.waitFor(`!document.querySelector('.glsheen')`, { what: 'its veil gone' });

  // muted, it calls nobody
  await ctx.server.post(`api/sessions/${main.id}/mute`, { on: true });
  await ctx.waitFor(`!document.querySelector('#sbSwim').matches('.gold')`, { what: 'no gold while muted' });
  await ctx.server.post(`api/sessions/${main.id}/mute`, { on: false });
  await ctx.waitFor(`document.querySelector('#sbSwim').matches('.gold')`, { what: 'gold again' });

  // a reload is no news, and it is gold still
  await ctx.reload();
  await ctx.waitFor(`document.querySelector('#sbSwim')?.matches('.gold')`, { what: 'gold after a reload' });
  assert.deepEqual(await played(), []);

  // its chat opened: played over what you came to, and seen
  await ctx.openChat(main.id);
  await ctx.waitFor(`window.peix.goals()[0].seen`, { what: 'the board told' });
  await ctx.waitFor(`!document.querySelector('#sbSwim').matches('.gold')`, { what: 'the fish as it was' });
  await plays(['goal-won'], 'the light, once');

  // less motion: the words alone
  await ctx.openChat(others[0].id);
  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await call(main.id, 'goal_plan', { parts: [part('The docs')] });

  await ctx.waitFor(`!window.peix.goals()[0].reached && window.peix.goals()[0].parts.length === 3`, {
    what: 'one more',
  });

  await ctx.server.post(`api/goal/${(await goal()).id}/start`, { cut: [] });
  await ctx.waitFor(`window.peix.goals()[0].parts[2].chat`, { what: 'its chat' });
  const last = (await goal()).parts[2];

  await ctx.waitFor(`window.peix.session('${last.chat}')?.lastReplyAt`, { what: 'its first reply' });
  await over(last.n);
  await ctx.waitFor(`document.querySelector('#sbSwim').matches('.gold')`, { what: 'gold, reached again' });
  assert.deepEqual(await played(), ['goal-won'], 'nothing more played');
}
