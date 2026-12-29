// How a goal begins and what joins one (2026-12-29, js/goal/begin.js): a heavy chat's foot offers it, and a chat's menu,
// each typing the words into the chat; its plan is at the foot while its sheet is shut; a chat there already joins by its
// menu, its past kept, and is told; a chat whose Claude has not the board's tools says so.
import { goalBoard, part } from '../goal-board.mjs';
import { appendFileSync } from 'node:fs';
import { replyLines } from '../fixture.mjs';

const board = goalBoard();

export const { meta } = board;

export default async function (ctx) {
  const { assert } = ctx;

  const { main, others, call, goal, session, click, says } = await board.open(ctx, [
    { cwd: board.repos.gateway, title: 'The gateway’s old check', prompt: 'look at it', reply: 'It is a map.' },
  ]);

  const menu = async (id, words) => {
    await ctx.evaluate(
      `document.querySelector('#slist .card[data-id="${id}"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 200 }))`,
    );

    await ctx.waitFor(`[...document.querySelectorAll('#ctxm button')].some(one => ${words}.test(one.innerText))`, {
      what: `${words} in its menu`,
    });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(one => ${words}.test(one.innerText)).click()`,
    );
  };

  await ctx.openChat(main.id);
  await ctx.waitPrompt();

  // grown heavy: one more way out
  const lines = replyLines({ id: main.id, cwd: main.cwd, text: 'Read it all.', at: new Date() });

  for (const { message } of lines) if (message) message.usage = { input_tokens: 240_000, output_tokens: 20 };
  appendFileSync(main.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
  await says('#waitline', '/^240k tokens here .* Compact .*Make it a goal Not now$/', 'the offer');
  await ctx.settle();
  await ctx.shot('1-heavy');
  await click('#waitline [data-foot="goal"]');

  await ctx.waitFor(`/started without the board’s tools/.test(document.querySelector('.note')?.innerText || '')`, {
    what: 'why not',
    timeout: 10_000,
  });

  // the board's plugin in its Claude asks for its chat's news
  const { terminal } = await session(main.id);
  const stop = new AbortController();

  fetch(`${ctx.server.url}api/slack/chat?term=${terminal.id}&seen=x&key=${ctx.server.key}`, {
    signal: stop.signal,
  }).catch(() => {}); // held till this ends

  await ctx.sleep(300);
  await menu(main.id, '/^Make it a goal/');

  await ctx.waitFor(`/^make this a goal/.test(window.peix.session('${main.id}').lastPrompt)`, {
    what: 'the words, typed',
    timeout: 20_000,
  });

  await call(main.id, 'goal_plan', { aim: 'Limits per account', parts: [part('The limits table')] });
  await says('#goalv .glplan', '/The limits table/', 'the plan');

  // its sheet shut: the foot has it
  await click('#ptabsB .ptab .x');
  await says('#waitline', '/^A plan of 1 part Nothing starts before you say so Read it$/', 'at the foot');
  await click('#waitline [data-part="plan"]');
  await says('#goalv .glplan', '/The limits table/', 'open again');

  // a chat there already
  await ctx.server.post(`api/sessions/${others[0].id}/terminal`, { cols: 100, rows: 30 });
  await ctx.waitFor(`window.peix.session('${others[0].id}').alive`, { what: 'its claude' });
  await menu(others[0].id, '/^Into a goal/');
  await ctx.waitFor(`/a part of which goal/i.test(document.querySelector('#ctxm').innerText)`, { what: 'which goal' });
  await ctx.evaluate(`document.querySelector('#ctxm button').click()`);
  await ctx.waitFor(`window.peix.goals()[0].parts.length === 2`, { what: 'one part more' });
  assert.equal((await goal()).parts[1].chat, others[0].id);

  await ctx.waitFor(`!document.querySelector('#slist > .card[data-id="${others[0].id}"]')`, {
    what: 'its card gone into the goal’s',
  });

  await ctx.waitFor(`window.peix.goals()[0].parts[1].told`, { what: 'told what it is a part of', timeout: 20_000 });
  await ctx.settle();
  await ctx.shot('2-taken');
  stop.abort();
}
