// A goal on the real Claude Code (2026-12-29): the three tools the board lends it are on its list and taken with their
// whole input, nothing asked of you; its plan is on the sheet; Start begins two real chats on their briefs, one in a
// worktree; a part's four lines reach the sheet and wake the main chat; a /clear carries the goal on. A lab of its own
// (lib/reallab.mjs), its API made up. No Claude Code here, or one too old, and it says so and passes.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { labChat, realLab } from '../../lib/reallab.mjs';
import { waitFor } from '../../lib/testserver.mjs';
import { fakeApi } from '../fakes/fakeapi.mjs';

const tool = (name, input) => [{ type: 'tool_use', name: `mcp__peixairada__${name}`, input }];
const offered = new Set();

const part = (title, more = {}) => ({ title, brief: `Do the ${title} part.`, done_when: 'it is merged', ...more });

const api = await fakeApi(async (said, { tools }) => {
  await new Promise(done => setTimeout(done, 500)); // no Claude answers at once: its chat's lines are read by then
  for (const { name } of tools) offered.add(name);

  if (/make this a goal: lay out/.test(said)) {
    return tool('goal_plan', {
      aim: 'Limits per account',
      done_when: 'every client asks it',
      parts: [part('Table'), part('Check', { branch: 'limits/check' }), part('Cleanup', { after: ['Table'] })],
    });
  }

  if (/note it/.test(said)) return tool('goal_decide', { decision: 'Refused, never queued' });

  if (/Your part: Table/.test(said)) {
    return tool('goal_report', {
      ...{ finished: true, done: 'The table', checked: 'npm test: 214 pass' },
      ...{ assumed: 'one row an account', open: 'nothing' },
    });
  }

  if (/Your part: Check/.test(said)) return 'The gateway has two checks.\n\nWhich of the two goes?';
  return null;
});

const lab = realLab({ api: api.url });
const id = labChat(lab, 1);

const git = (...args) =>
  execFileSync('git', args, {
    cwd: lab.proj,
    env: {
      ...process.env,
      ...{ GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
      ...{ GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    },
  });

writeFileSync(join(lab.proj, 'a.txt'), 'a\n');
git('init', '-q', '-b', 'main');
git('add', '.');
git('commit', '-qm', 'a');

export const meta = {
  server: true,
  env: { ...lab.env, REGISTRY_POLL_MS: '300', GOAL_TICK_MS: '300', GOAL_SETTLE_MS: '2000' },
};

export default async function (ctx) {
  if (!lab.bin || basename(lab.bin).localeCompare('2.1.358', 'en', { numeric: true }) < 0) {
    ctx.log('no Claude Code new enough installed here: nothing checked');
    return { skipped: 'no Claude Code' };
  }

  const { assert } = ctx;
  const heard = (words, what) => waitFor(() => api.heard.some(said => words.test(said)), { what, timeout: 20_000 });
  const goal = () => ctx.evaluate('window.peix.goals()[0]');
  const until = (test, what) => ctx.waitFor(`(goal => ${test})(window.peix.goals()[0])`, { what, timeout: 30_000 });

  await ctx.waitFor(`window.peix?.sessions().some(chat => chat.id === '${id}')`, { what: 'the lab chat' });
  await ctx.openChat(id);
  await ctx.key('KeyC');
  await ctx.waitPrompt(30_000);

  // your press types the words; the plan it lays is on the sheet
  await waitFor(async () => (await ctx.server.post(`api/sessions/${id}/goal`)).status === 200, {
    what: 'the words sent',
    timeout: 20_000,
  });

  await until(`goal?.parts.length === 3`, 'the plan');

  assert.deepEqual(
    [...offered].filter(name => /goal_/.test(name)).toSorted(),
    ['goal_decide', 'goal_plan', 'goal_report'].map(name => `mcp__peixairada__${name}`),
  );

  await heard(/The plan is on the goal's sheet/, 'what it was told of it');
  await ctx.waitFor(`!document.querySelector('#goalv').hidden`, { what: 'the sheet' });
  await ctx.settle();
  await ctx.shot('1-plan');

  // started: two real chats, each on its brief
  await ctx.evaluate(`document.querySelector('#goalv .btn.main').click()`);
  await until(`goal.parts.filter(one => one.chat).length === 2`, 'two chats');
  await heard(/Your part: Table/, 'the first brief');
  await heard(/Your part: Check/, 'the second brief');
  await until(`goal.parts[0].report?.checked === 'npm test: 214 pass'`, 'its four lines');
  await until(`goal.parts[1].move.k === 'ask'`, 'the other asks');
  await until(`/no PR to see/.test(goal.parts[0].move.said)`, 'that it says it is done');
  await ctx.evaluate(`document.querySelector('#goalv [data-gl="over"][data-n="1"]').click()`);

  await until(
    `goal.parts[0].move.k === 'over' && goal.parts[2].chat`,
    'done on your word, and what waited for it begun',
  );

  await heard(/“Table” reports\./, 'the main chat woken');

  await ctx.waitFor(`/Which of the two goes\\?/.test(document.querySelector('#waitline').innerText)`, {
    what: 'its question at the foot',
  });

  await ctx.settle();
  await ctx.shot('2-parts');

  // your words to it by the sheet's To, and what they decide
  await ctx.waitFor(`window.peix.session('${id}').status !== 'working'`, { what: 'the main chat at rest' });
  assert.equal((await ctx.server.post(`api/goal/${(await goal()).id}/say`, { n: 0, text: 'note it' })).status, 200);
  await until(`goal.decisions[0]?.text === 'Refused, never queued'`, 'the decision');
  assert.equal((await goal()).decisions[0].said, 'note it');

  await ctx.waitFor(`window.peix.screen(0).join('\\n').includes('Decided: Refused, never queued')`, {
    what: 'the decision, drawn in the chat',
    timeout: 15_000,
  });

  assert.equal(
    await ctx.evaluate(`/Kept as decision/.test(window.peix.screen(0).join(' '))`),
    false,
    'not Claude’s words',
  );

  await ctx.settle();
  await ctx.shot('3-decision');

  // one opened over the sheet, its real screen there
  const { parts } = await goal();

  await ctx.evaluate(`document.querySelector('#goalv [data-gl="open"][data-n="2"]').click()`);

  await ctx.waitFor(`window.peix.screen(1).join('\\n').includes('Which of the two goes?')`, {
    what: 'its screen beside the main chat',
    timeout: 15_000,
  });

  await ctx.settle();
  await ctx.shot('4-part');

  // …and the one that reported, its report drawn there
  await ctx.evaluate(`document.querySelector('#goalp [data-bar="sheet"]').click()`);
  await ctx.waitFor(`document.querySelector('#goalv [data-gl="open"][data-n="1"]')`, { what: 'the sheet again' });
  await ctx.evaluate(`document.querySelector('#goalv [data-gl="open"][data-n="1"]').click()`);

  await ctx.waitFor(`/“Table” says it is done/.test(window.peix.screen(1).join(' '))`, {
    what: 'its report, drawn in its chat',
    timeout: 15_000,
  });

  assert.equal(
    await ctx.evaluate(`/End your turn/.test(window.peix.screen(1).join(' '))`),
    false,
    'not Claude’s words',
  );

  await ctx.settle();
  await ctx.shot('5-report');

  // the main chat cleared: the goal in the one that came of it, which is told the sheet
  await ctx.server.post(`api/goal/${(await goal()).id}/say`, { n: 0, text: '/clear' });
  await until(`goal.chat !== '${id}'`, 'carried on');
  await heard(/This chat holds a goal of mine/, 'the sheet told');
  return { parts: parts.map(one => [one.title, one.move.k, one.move.said]) };
}
