// What holds a goal, on its sheet (2026-12-31, js/goal/sheet.js): a part stopped on the plan's limit says so and when it is
// back, with Go on, which types into the same chat; those that wait say what holds them; the goal in other words puts them
// back on the plan, and a press on a plan that has changed meanwhile starts nothing and says so. A part whose Claude stands
// at whether to trust its folder says that, on the sheet, at the chat's foot and on the card, and is answered on its screen.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { goalBoard, part } from '../goal-board.mjs';

const strange = join(tmpDir('peix-goal-trust-'), 'strange'); // while it is there the fake claude asks
const board = goalBoard({ env: { FAKE_TRUST: strange, GOAL_TRUST_MS: '1000' } });

export const { meta } = board;

export default async function (ctx) {
  const { assert } = ctx;

  // the one repo is trusted, the other was never opened in Claude Code
  const trust = (...folders) => {
    const projects = Object.fromEntries(folders.map(folder => [folder, { hasTrustDialogAccepted: true }]));

    writeFileSync(join(ctx.fixture.dir, '.claude.json'), JSON.stringify({ projects }));
  };

  trust(board.repos.widgets);
  const { main, call, goal, click, read, says } = await board.open(ctx);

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
  await ctx.waitFor(`window.peix.session('${one.chat}').lastPrompt === 'continue'`, { what: 'the word typed' });
  await ctx.waitFor(`window.peix.goals()[0].parts[2].chat`, { what: 'the third, the limit over', timeout: 20_000 });

  // one more that waits, and then the goal in other words
  const all = ['The limits table', 'One check in the gateway', 'A page for support'];
  const more = part('Drop the old check', { after: all });

  await call(main.id, 'goal_plan', { parts: [...all.map(title => part(title)), more] });
  await click('#goalv [data-gl="start"]');
  await says('#goalv .glbody', '/Waiting 1 Drop the old check after/', 'the one that waits');
  await call(main.id, 'goal_plan', { aim: 'Limits per account and per key' });

  await says(
    '#goalv .glplan',
    '/^More for the plan Drop the old check widgets · after .* Start 1 part/',
    'what waited, on the plan again',
  );

  await shots('2-again');

  // pressed as it was drawn before: nothing begins, and it says why
  const was = (await goal()).planAt;

  await call(main.id, 'goal_plan', {
    parts: [...all.map(title => part(title)), { ...more, brief: 'Drop it at once.' }],
  });

  await ctx.waitFor(`window.peix.goals()[0].planAt !== '${was}'`, { what: 'the next plan' });

  await ctx.evaluate(
    `(button => (button.dataset.plan = '${was}', button.click()))(document.querySelector('#goalv [data-gl="start"]'))`,
  );

  await ctx.waitFor(
    `/The plan changed meanwhile, and nothing was started: read it, and press again/.test(document.body.innerText)`,
    { what: 'why nothing began' },
  );

  await shots('3-changed');
  assert.equal((await goal()).parts[3].move.k, 'plan');
  assert.match(await read('#goalv .glplan'), /Start 1 part/);

  // one in the repo Claude Code asks about first
  const there = part('One check in the clients', { folder: board.repos.gateway, branch: 'limits/check' });

  await call(main.id, 'goal_plan', { parts: [...all.map(title => part(title)), there] });
  await ctx.waitFor(`window.peix.goals()[0].parts.at(-1).title === '${there.title}'`, { what: 'the last plan' });
  writeFileSync(strange, '');
  await click('#goalv [data-gl="start"]');
  const asks = 'One check in the clients Claude Code asks whether to trust the folder';

  await says('#goalv .glbody', `/Yours \\d+ ${asks} .*?Open it/`, 'that question, first of yours');
  await says('#waitline', `/^${asks} \\S+ Open it$/`, 'at the foot');
  await says('#slist .card.asking .glrow .glsay', '/^Asks you: Claude Code asks whether/', 'and on the card');
  await shots('4-trust');

  // opened from the foot, and answered there
  await click('#waitline [data-part="open"]');

  await ctx.waitFor(`window.peix.screen(1).join(' ').includes('Do you trust the files in this folder?')`, {
    what: 'its screen beside the main chat',
    timeout: 15_000,
  });

  await shots('5-trust-open');
  trust(board.repos.widgets, board.repos.gateway);
  await ctx.type('1', 1);
  await ctx.waitFor(`!window.peix.goals()[0].parts.at(-1).move.trust`, { what: 'going on', timeout: 20_000 });
  await ctx.waitFor(`document.querySelector('#waitline').hidden`, { what: 'the foot let go' });
}
