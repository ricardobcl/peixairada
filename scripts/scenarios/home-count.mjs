// What wants you is one number (2026-12-31): Home's heading, its rows and Home's name on the rail say the same, a chat
// whose last reply ends on a question and a goal's part that asks counted in all three; the sentence under the heading
// names them; and the bar's list of the chats stopped on a question says how many more its button goes through.
import { goalBoard, part } from '../goal-board.mjs';

const board = goalBoard();

export const { meta } = board;

export default async function (ctx) {
  const { assert } = ctx;
  const ago = minutes => new Date(Date.now() - minutes * 60_000);
  const { widgets } = board.repos;

  const { main, call, goal, start, read, says } = await board.open(ctx, [
    {
      cwd: widgets,
      title: 'Old table',
      prompt: 'can it go?',
      reply: 'Nothing reads it.\n\nShall I drop it?',
      at: ago(9),
    },
    { cwd: widgets, title: 'Names', prompt: 'name them', reply: 'Two fit.\n\nShall I use the first?', at: ago(8) },
  ]);

  await ctx.openChat(main.id);
  await ctx.waitPrompt();

  await call(main.id, 'goal_plan', {
    aim: 'Limits per account',
    parts: [part('One check in the gateway', { folder: board.repos.gateway })],
  });

  await start();
  await ctx.waitFor(`window.peix.goals()[0].parts[0].chat`, { what: 'its chat', timeout: 20_000 });
  const { id, parts } = await goal();
  const [{ chat, n }] = parts;

  await ctx.waitFor(`window.peix.session('${chat}')?.lastReplyAt`, { what: 'a first reply', timeout: 20_000 });
  await ctx.server.post(`api/goal/${id}/say`, { n, text: '/permission' });
  await ctx.key('Digit0');
  await says('#home .sitgo', '/^Answer the 3 that ask you$/', 'three ask: the part, and two replies that end on one');
  await ctx.settle();

  const rows = await ctx.evaluate(
    `[...document.querySelectorAll('#home .hitem:not([data-k="work"], [data-k="watch"], [data-k="merge"])')].map(row => row.dataset.id)`,
  );

  const out = {
    head: await read('#home .hhead'),
    says: await read('#home .hsays'),
    rail: await ctx.evaluate(`(home => home.dataset.tip ?? home.title)(document.querySelector('#rail .rlogo'))`),
    rows: rows.length,
  };

  await ctx.shot('home');
  assert.ok(rows.includes(chat), 'the part has a row');
  assert.equal(out.head, `${rows.length} things want you`, 'the heading counts the rows');
  assert.equal(out.rail, `Home — ${rows.length} want you · ⌥⌘0`, 'and so does the rail');
  assert.match(out.says, /is stopped on a question\. 2 chats ended on a question/);

  await ctx.evaluate(`document.querySelector('#sbar [data-panel="ask"]').click()`);
  await says('#sbPanel .askgo', '/^Answer it and 2 more$/', 'what the button goes through besides the chat listed');
  assert.equal(await ctx.evaluate(`document.querySelectorAll('#sbPanel .sbask').length`), 1);
  await ctx.settle();
  await ctx.shot('panel');
  await ctx.evaluate(`document.querySelector('#home .hitem[data-id="${chat}"]').click()`);
  await ctx.waitFor(`window.peix.state().current === '${chat}'`, { what: 'the part, opened from its row' });
  return out;
}
