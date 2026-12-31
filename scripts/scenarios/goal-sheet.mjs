// A goal's sheet beside its main chat (2026-12-29, js/goal/sheet.js): it comes up by itself with the goal, before it has
// parts, and says whose turn it is; again with the plan, the keys left in the chat; a part unticked is left out and Start
// starts the rest; its head and its tab say how much is done; the parts stand by whose move they are, with what each says
// of itself; a decision stands with your words, and those that began before it are told at a press; what you write goes to
// the part picked; after a while away, what moved is on top; its menu sets how many at once, and ends the goal.
import { goalBoard, part } from '../goal-board.mjs';

const board = goalBoard({ env: { GOAL_LOOK_MS: '1' } });

export const { meta } = board;

export default async function (ctx) {
  const { assert } = ctx;
  const { main, call, goal, pr, session, read, click, says, rests } = await board.open(ctx);
  const drawn = () => ctx.settle();

  await ctx.openChat(main.id);
  await ctx.waitPrompt();
  assert.equal(await ctx.evaluate(`document.querySelector('#goalv').hidden`), true);

  // the goal alone, as a Claude says it before it has read a thing
  await call(main.id, 'goal_plan', { aim: 'Limits per account' });
  await says('#goalv .glnone', '/^No parts yet. Say in the chat how you would split it.$/', 'the sheet, by itself');
  await ctx.server.post(`api/goal/${(await goal()).id}/say`, { n: 0, text: 'slow 3: refuse it over the limit' });

  await says(
    '#goalv .glnone',
    '/^No parts yet. Claude is at work in the chat; its plan comes here/',
    'whose turn it is',
  );

  assert.match(await read('#goalv .glscore'), /^0 parts Limits per account$/);
  assert.match(await read('#goalv .tbs'), /^experimental/);
  await drawn();
  await ctx.shot('0-no-parts');
  await rests(main.id);

  await call(main.id, 'goal_plan', {
    aim: 'Limits per account, one check for every client',
    done_when: 'the gateway asks it, and the old check is gone',
    parts: [
      part('The limits table', {
        branch: 'limits/table',
        brief: 'A row an account, in `limits`.\nThe old one is a map.',
      }),
      part('One check in the gateway', { folder: board.repos.gateway }),
      part('Drop the old check', { after: ['The limits table', 'One check in the gateway'] }),
      part('A page for support'),
    ],
  });

  await says('#goalv .glplan', '/^The plan The limits table widgets .* Start 4 parts/', 'the plan, by itself');
  await drawn();

  assert.ok(
    await ctx.evaluate(`!!document.activeElement.closest('#termBody')`),
    'the keys stay in the chat it came up beside',
  );

  assert.match(
    await read('#goalv .glplan'),
    /Drop the old check widgets · after The limits table, One check in the gateway/,
  );

  await ctx.shot('1-plan');

  // unticked, by its number; the press counts what is left, and a fold you opened stays open
  await click('#goalv [data-fold="brief 1"] summary');
  await click('#goalv [data-cut="4"]');
  await says('#goalv [data-gl="start"]', '/^Start 3 parts$/', 'the count');

  await says(
    '#goalv [data-fold="brief 1"][open]',
    '/A row an account, in limits\\. The old one is a map\\. Done when/',
    'its brief',
  );

  await click('#goalv [data-gl="start"]');
  await ctx.waitFor(`window.peix.goals()[0].parts.filter(one => one.chat).length === 2`, { what: 'two at once' });
  const [one, two] = (await goal()).parts;

  assert.deepEqual([one.why, two.why], ['you started the plan', 'you started the plan']);

  await says(
    '#goalv .glbody',
    '/Waiting 1 Drop the old check after The limits table and One check in the gateway Start now Leave out/',
    'the one that waits',
  );

  assert.doesNotMatch(await read('#goalv'), /A page for support/);

  // what a part says of itself, and what the board can see of it
  await ctx.waitFor(`window.peix.session('${one.chat}')?.lastReplyAt`, { what: 'its first reply' });
  await pr(one.chat, 'widgets', 12);
  await ctx.waitFor(`window.peix.goals()[0].parts[0].move.k === 'others'`, { what: 'its PR with its reviewers' });

  await call(one.chat, 'goal_report', {
    ...{ finished: true, done: 'The table and its migration', checked: '`npm test`: 214 pass' },
    ...{ assumed: 'one row an account', open: 'nothing' },
  });

  await says(
    '#goalv .glbody',
    '/Somebody else’s 1 The limits table waits on a review #12 .*Done The table and its migration Checked npm test: 214 pass the board sees widgets#12 open Assumed one row an account/',
    'its four lines, the last with nothing in it left out',
  );

  // a decision, with your words; the two that began before it are told in one press
  await call(main.id, 'goal_decide', { decision: 'Over its limit, an account is refused, never queued' });

  await says(
    '#goalv .gldec',
    '/^Decided .*“slow 3: refuse it over the limit”.*The limits table and One check in the gateway began before this Tell both$/',
    'the decision',
  );

  await drawn();
  await ctx.shot('2-parts');
  await click('#goalv [data-gl="tell"]');
  await ctx.waitFor(`!document.querySelector('#goalv .gllate')`, { what: 'both told', timeout: 20_000 });

  // your own words to a part
  await ctx.waitFor(`/refused, never queued/.test(window.peix.session('${two.chat}').lastPrompt)`, {
    what: 'it was told',
  });

  await rests(two.chat);
  await ctx.fill('#goalv select', String(two.n));
  await ctx.fill('#goalv textarea', 'Use the new table');
  await click('#goalv .glto button');
  await ctx.waitFor(`document.querySelector('#goalv textarea').value === ''`, { what: 'sent', timeout: 20_000 });

  await ctx.waitFor(`window.peix.session('${two.chat}').lastPrompt === 'Use the new table'`, {
    what: 'the part heard it',
  });

  // the other's PR closed, not merged: it can be begun again, or left out
  await pr(two.chat, 'gateway', 4);
  await ctx.waitFor(`window.peix.goals()[0].parts[1].move.prs?.[0]?.state === 'open'`, { what: 'its PR' });
  await pr(two.chat, 'gateway', 4, 'CLOSED');

  await says(
    '#goalv .glbody',
    '/Yours 1 One check in the gateway its PR was closed, not merged #4 .*It is done Start again Leave out/',
    'what is yours to say',
  );

  await drawn();
  await ctx.shot('3-closed');
  await ctx.fill('#goalv select', String(two.n));
  await click(`#goalv [data-gl="over"][data-n="${two.n}"]`);
  await says('#goalv .glbody', '/Done 1 One check in the gateway done/', 'done, on your word');
  await says('#goalv .glscore', '/^1 of 3 parts done Limits per account, one check/', 'how much, at its head');
  await says('.ptab[data-tab="goal:sheet"]', '/^Goal ?1\\/3$/', 'and on its tab');
  assert.match(await read('#goalv .tbs'), /2 repos/);

  assert.equal(
    await ctx.evaluate(`document.querySelector('#goalv select').value`),
    String(two.n),
    'still whom you picked',
  );

  // a decision's words lead to where you said them
  await click('#goalv [data-gl="said"]');

  await ctx.waitFor(`document.querySelector('#log .lit, #log mark, .fnd') || !document.querySelector('#log').hidden`, {
    what: 'the chat at them',
  });

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))`,
  );

  // away and back: what moved meanwhile, the newest first
  await ctx.reload();
  await ctx.openChat(main.id);
  await says('#goalv .glsince', '/^Since you looked/', 'what moved');
  await pr(one.chat, 'widgets', 12, 'MERGED');
  await says('#goalv .glsince', '/The limits table is merged, widgets#12/', 'a merge among it');
  await says('#goalv .glbody', '/Done 2 The limits table merged #12/', 'and in its place');
  await drawn();
  await ctx.shot('4-since');

  // its menu: one at a time, then the end, asked once more
  await click('#goalv .tbb[data-more]');

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(one => /One part/.test(one.innerText)).click()`,
  );

  await ctx.waitFor(`window.peix.goals()[0].width === 1`, { what: 'one at a time' });
  await click('#goalv .tbb[data-more]');

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(one => /Clear the main chat/.test(one.innerText)).click()`,
  );

  await ctx.waitFor(
    `window.peix.goals()[0].chat !== '${main.id}' && window.peix.state().current === window.peix.goals()[0].chat`,
    { what: 'the goal in the chat that came of it', timeout: 20_000 },
  );

  await says('#goalv', '/Limits per account, one check for every client/', 'its sheet still beside it');

  await click('#goalv .tbb[data-more]');

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(one => /End the goal/.test(one.innerText)).click()`,
  );

  await ctx.waitFor(`/Every chat stays/.test(document.querySelector('#ctxm').innerText)`, { what: 'asked once more' });
  assert.equal((await goal()).id.length, 36, 'not yet');

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(one => /End it/.test(one.innerText)).click()`,
  );

  await ctx.waitFor(`!window.peix.goals().length`, { what: 'over' });
  await says('#goalv', '/^This chat holds no goal now\\.$/', 'and said');

  await ctx.waitFor(`document.querySelector('#slist .card[data-id="${two.chat}"]')`, {
    what: 'its parts are chats of their own',
  });

  assert.equal((await session(two.chat)).title, 'One check in the gateway');
}
