// What holds a goal, on its sheet (2026-12-31, js/goal/sheet.js): a part stopped on the plan's limit says so and when it is
// back, with Go on, which types into the same chat; those that wait say what holds them.
import { writeFileSync } from 'node:fs';
import { goalBoard, part } from '../goal-board.mjs';

const board = goalBoard();

export const { meta } = board;

export default async function (ctx) {
  const { assert } = ctx;
  const { main, call, goal, session, click, says } = await board.open(ctx);

  /** A picture of it in each appearance. */
  const shots = async name => {
    for (const mode of ['light', 'dark']) {
      await ctx.evaluate(`(document.documentElement.dataset.theme = '${mode}', 1)`);
      await ctx.settle();
      await ctx.shot(`${name}-${mode}`);
    }
  };

  await ctx.openChat(main.id);
  await ctx.waitPrompt();

  await call(main.id, 'goal_plan', {
    aim: 'Limits per account',
    parts: [part('The limits table'), part('One check in the gateway'), part('A page for support')],
  });

  // the plan's limit, met by the first two
  writeFileSync(board.files.look, 'You’ve hit your session limit · resets 11pm (Europe/Lisbon)');
  await click('#goalv [data-gl="start"]');

  await says(
    '#goalv .glbody',
    '/Yours 2 The limits table stopped on the session limit, back \\S+ ?\\S+ .*Go on It is done Start again Leave out/',
    'where it stopped, and what goes on with it',
  );

  await says(
    '#goalv .glbody',
    '/Waiting 1 A page for support held: the session limit, back .*Start now Leave out/',
    'what holds the third',
  );

  await shots('1-limit');
  const [one] = (await goal()).parts;

  writeFileSync(board.files.look, 'It is under way.');
  await click(`#goalv [data-gl="on"][data-n="${one.n}"]`);
  await ctx.waitFor(`!window.peix.goals()[0].parts[0].move.stopped`, { what: 'going on', timeout: 20_000 });
  assert.equal((await goal()).parts[0].chat, one.chat, 'in the same chat');
  assert.equal((await session(one.chat)).lastPrompt, 'continue');
}
