// The parts of a goal, from its main chat (2026-12-29, js/goal/foot.js, part.js): a part's question stands at the main
// chat's foot, answered there by its number, or by a yes where its reply ends on one, while the row has the question whole
// (else in the sitting, which does); the part opens over the sheet, its
// drawer live and what you type there its own; ‹ The sheet is the way back; the next part takes its place; one whose Claude
// has ended shows its last words and goes on at a press; opened alone it says whose part it is, with the way back.
import { goalBoard, part } from '../goal-board.mjs';
import { appendFileSync } from 'node:fs';
import { replyLines } from '../fixture.mjs';

const board = goalBoard();

export const { meta } = board;

export default async function (ctx) {
  const { assert } = ctx;
  const { main, call, goal, session, click, says, rests } = await board.open(ctx);

  await ctx.openChat(main.id);
  await ctx.waitPrompt();

  await call(main.id, 'goal_plan', {
    aim: 'Limits per account',
    parts: [
      part('The limits table'),
      // a short branch: the fake claude's status line has its worktree's name, and has to fit the drawer
      part('One check in the gateway', { folder: board.repos.gateway, branch: 'limits/check' }),
    ],
  });

  await click('#goalv [data-gl="start"]');
  await ctx.waitFor(`window.peix.goals()[0].parts.every(one => one.chat)`, { what: 'both chats', timeout: 20_000 });
  const { id, parts } = await goal();
  const [one, two] = parts;

  for (const { chat } of parts) {
    await ctx.waitFor(`window.peix.session('${chat}')?.lastReplyAt`, { what: 'a first reply' });
  }

  // a dialog in one: at the foot here, to the letter, with its answers
  await ctx.server.post(`api/goal/${id}/say`, { n: two.n, text: '/permission' });

  await says(
    '#waitline',
    '/^One check in the gateway asks Do you want to proceed\\? \\d+s 1 Yes 2 No Say more… Open it$/',
    'its question',
  );

  await says('#slist .card.asking .glrow .glsay', '/^Asks you:/', 'and on the card');
  await ctx.settle();
  await ctx.shot('1-asks');
  await click('#waitline [data-part="key"][data-k="1"]');
  await says('#waitline', '/sent$/', 'sent, till its board says so');
  await ctx.waitFor(`window.peix.goals()[0].parts[1].move.k !== 'ask'`, { what: 'answered' });
  await ctx.waitFor(`document.querySelector('#waitline').hidden`, { what: 'the foot let go' });

  // a reply that ends on a yes or no; a yes that did not go is said of that question, and not of the next
  const { file, cwd } = await session(one.chat);

  const asks = text =>
    appendFileSync(
      file,
      `${replyLines({ id: one.chat, cwd, text, at: new Date() })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  asks('Two are left.\n\nShall I drop the first?');
  await says('#waitline', '/asks Shall I drop the first\\?/', 'the first of two');

  await ctx.evaluate(
    `(window.wasFetch = window.fetch, window.fetch = (to, how) => /\\/say(\\?|$)/.test(String(to.url || to)) ? Promise.resolve(new Response(JSON.stringify({ error: 'not sent: there’s a draft of yours in it' }), { status: 409 })) : window.wasFetch(to, how), 1)`,
  );

  await click('#waitline [data-part="yes"]');
  await says('#waitline', '/^The limits table asks Not sent: there’s a draft of yours in it/', 'that it did not go');
  await ctx.evaluate(`(window.fetch = window.wasFetch, 1)`);
  await ctx.waitFor(`Date.now() > ${Date.now() + 1100}`, { what: 'a second on' }); // a reply's time is its mark
  asks('It is done.\n\nShall I open the PR?');

  await says(
    '#waitline',
    '/^The limits table asks Shall I open the PR\\? \\d+s Yes Say more… Open it$/',
    'a question in words',
  );

  await click('#waitline [data-part="yes"]');

  await ctx.waitFor(`window.peix.session('${one.chat}').lastPrompt === 'yes'`, {
    what: 'the yes in it',
    timeout: 20_000,
  });

  assert.notEqual((await session(main.id)).lastPrompt, 'yes');

  // one the row has no room for: no yes beside half of it, and the sitting has it whole
  const long =
    'Shall I post the two reviews as they stand, resolve the four threads, push the rebased branch to the fork, mark the PR ready for review and then drop the old table in production?';

  await rests(one.chat);
  await ctx.waitFor(`Date.now() > ${Date.now() + 1100}`, { what: 'a second on' });
  asks(`They pass.\n\n${long}`);
  await says('#waitline', '/drop the old table in production\\? \\d+s Answer… Open it$/', 'where to answer it');
  await ctx.settle();
  await ctx.shot('2-long');

  const wide = await ctx.evaluate(`document.querySelector('#waitline').clientWidth`);

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 3400,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.waitFor(`document.querySelector('#waitline').clientWidth > ${wide} + 400`, { what: 'a wider row' });
  await says('#waitline', '/in production\\? \\d+s Yes Say more… Open it$/', 'a yes, with all of it there');

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1700,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await says('#waitline', '/in production\\? \\d+s Answer… Open it$/', 'narrow again');
  await click('#waitline [data-part="answer"]');
  await says('#sit', `/${long.slice(-40).replace('?', '\\\\?')}/`, 'the whole of it');
  await click('#sit [data-sit="yes"]');
  await ctx.waitFor(`!document.querySelector('#sit').open`, { what: 'answered there', timeout: 20_000 });
  await rests(one.chat);

  // over the sheet, beside the main chat
  await click(`#goalv [data-gl="open"][data-n="${two.n}"]`);
  await ctx.waitPrompt(20_000, 1);

  await ctx.waitFor(`document.querySelector('#goalv').hidden && document.querySelector('#goalp.live')`, {
    what: 'the part over it',
  });

  await ctx.settle();

  const [bar, drawer] = await ctx.evaluate(
    `['#goalp', '#termB'].map(sel => (rect => ({ top: rect.top, bottom: rect.bottom }))(document.querySelector(sel).getBoundingClientRect()))`,
  );

  assert.ok(
    Math.abs(bar.bottom - drawer.top) < 1,
    `the drawer begins where its bar ends: ${bar.bottom}, ${drawer.top}`,
  );

  await ctx.type('from beside the main chat', 1);

  await ctx.waitFor(`window.peix.session('${two.chat}').lastPrompt === 'from beside the main chat'`, {
    what: 'what you typed, in the part',
  });

  assert.notEqual((await session(main.id)).lastPrompt, 'from beside the main chat');
  assert.equal(await ctx.evaluate(`window.peix.state().current`), main.id);
  await ctx.shot('2-part');

  // a dialog up in it: a key on the board's ground is no answer to that
  await rests(two.chat);
  await ctx.type('/permission', 1);
  await ctx.waitFor(`window.peix.goals()[0].parts[1].move.k === 'ask'`, { what: 'its dialog' });
  await ctx.settle();
  assert.equal(await ctx.evaluate(`(document.activeElement.blur(), document.activeElement === document.body)`), true);
  const key = { key: '1', code: 'Digit1' };

  await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: '1', unmodifiedText: '1' });
  await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  await ctx.sleep(700);
  assert.equal((await goal()).parts[1].move.k, 'ask', 'not answered by it');
  await click('#waitline [data-part="key"][data-k="1"]');
  await ctx.waitFor(`window.peix.goals()[0].parts[1].move.k !== 'ask'`, { what: 'answered at the foot' });

  // cleared there: the part goes on in the chat that came of it, and the main chat stays where it is
  await rests(two.chat);
  await ctx.waitPrompt(20_000, 1);
  await ctx.type('/clear', 1);

  await ctx.waitFor(`window.peix.goals()[0].parts[1].chat !== '${two.chat}'`, { what: 'carried on', timeout: 20_000 });
  await ctx.sleep(700);
  assert.equal(await ctx.evaluate(`window.peix.state().current`), main.id);
  await ctx.waitFor(`document.querySelector('#goalp.live')`, { what: 'its drawer still there' });

  // back, and another in its place
  await click('#goalp [data-bar="sheet"]');

  await ctx.waitFor(`!document.querySelector('#goalv').hidden && document.querySelector('#goalp').hidden`, {
    what: 'the sheet again',
  });

  await click(`#goalv [data-gl="open"][data-n="${two.n}"]`);
  await ctx.waitFor(`document.querySelector('#goalp.live')`, { what: 'the first' });
  await click('#ptabsB .ptab');
  await click(`#goalv [data-gl="open"][data-n="${one.n}"]`);
  await ctx.waitFor(`/The limits table/.test(document.querySelector('#ptabsB').innerText)`, { what: 'the second' });

  assert.deepEqual(
    await ctx.evaluate(`[...document.querySelectorAll('#ptabsB .ptab')].map(tab => tab.innerText.trim())`),
    ['Goal\n0/2', 'The limits table'],
    'one part at a time',
  );

  // its Claude ended: its last words, and back at a press
  await ctx.waitPrompt(20_000, 1);
  await ctx.type('/exit', 1);
  await says('#goalp', '/Its Claude has ended\\. Go on here.*You said:/', 'its last words');
  await ctx.settle();
  await ctx.shot('3-ended');
  await click('#goalp [data-gp="resume"]');
  await ctx.waitFor(`document.querySelector('#goalp.live')`, { what: 'live again', timeout: 20_000 });

  // alone, and back
  await click('#goalp [data-bar="alone"]');
  await ctx.waitFor(`window.peix.state().current === '${one.chat}'`, { what: 'its own chat' });
  await says('#keepline', '/^A part of the goal Limits per account\\. To the goal$/', 'whose part it is');
  await ctx.settle();
  await ctx.shot('4-alone');
  await click('#keepline [data-keep="goal"]');

  await ctx.waitFor(`window.peix.state().current === '${main.id}' && document.querySelector('#goalp.live')`, {
    what: 'over the sheet again',
  });
}
