// One card for a goal (2026-12-29, js/goal/card.js, state.js): its parts have none; its main chat's has a plate that says
// how much is done, a bar for each part by whose move it is, and the most pressing thing in words; the card stands where that part would; a part asks on it and in
// every count, once; ⌥⌘K finds a part; the main chat done, its parts are cards of their own.
import { goalBoard, part } from '../goal-board.mjs';

const board = goalBoard();

export const { meta } = board;

export default async function (ctx) {
  const { assert } = ctx;

  const { main, others, call, goal, pr, read, says } = await board.open(ctx, [
    { cwd: board.repos.gateway, title: 'Another chat', prompt: 'x', reply: 'y', at: new Date(Date.now() - 60_000) },
  ]);

  const cards = () => ctx.evaluate(`[...document.querySelectorAll('#slist > .card')].map(card => card.dataset.id)`);

  const track = () =>
    ctx.evaluate(`[...document.querySelectorAll('#slist .gltrack i')].map(one => one.dataset.k).join(' ')`);

  const row = `#slist .card[data-id="${main.id}"] .glrow`;

  await ctx.openChat(others[0].id);
  await ctx.waitFor(`document.querySelector('#slist .card[data-id="${main.id}"]')`, { what: 'both cards' });
  assert.ok((await cards()).indexOf(others[0].id) < (await cards()).indexOf(main.id), 'the newer word first');

  await call(main.id, 'goal_plan', {
    aim: 'Limits per account',
    parts: [
      part('The limits table'),
      part('One check in the gateway', { folder: board.repos.gateway }),
      part('Drop the old check', { after: ['The limits table'] }),
    ],
  });

  await says(`${row} .glsay`, '/^A plan of 3 parts waits for your Start$/', 'the plan');
  assert.equal(await ctx.evaluate(`document.querySelector('#goalv').hidden`), true, 'no sheet over another chat');
  const before = await cards();

  // the main chat's own PR, one that needs you: no square of it, and no line while the goal waits on you
  const card = `#slist .card[data-id="${main.id}"]`;

  const ownPr = () =>
    ctx.evaluate(
      `(card => ({ squares: !!card.querySelector('.tmx, .prpips'), line: card.querySelector('.prmove')?.innerText.replace(/\\s+/g, ' ') || '' }))(document.querySelector('${card}'))`,
    );

  await pr(main.id, 'widgets', 40, 'OPEN', { reviewDecision: 'APPROVED' });
  await ctx.waitFor(`window.peix.session('${main.id}').prs[0]?.step?.k === 'merge'`, { what: 'its own PR, to merge' });
  await ctx.settle();
  assert.deepEqual(await ownPr(), { squares: false, line: '' }, 'none of it on the card');
  await says(`${row} .glsay`, '/^A plan of 3 parts waits for your Start$/', 'the plan alone');

  await ctx.server.post(`api/goal/${(await goal()).id}/start`, { cut: [] });
  await ctx.waitFor(`window.peix.goals()[0].parts.filter(one => one.chat).length === 2`, { what: 'two chats' });
  const { id, parts } = await goal();

  for (const { chat } of parts.slice(0, 2)) {
    await ctx.waitFor(`window.peix.session('${chat}')?.lastReplyAt`, { what: 'a first reply' });
  }

  await ctx.settle();
  assert.deepEqual((await cards()).toSorted(), before.toSorted(), 'no card for a part');
  assert.equal((await cards())[0], main.id, 'up with its parts’ words');
  await says(`#slist .card[data-id="${main.id}"] .glplate`, '/^Goal 0 of 3$/', 'its plate');

  const [plateEnd, rowEnd] = await ctx.evaluate(
    `(card => ['.glplate', '.trow'].map(part => Math.round(card.querySelector(part).getBoundingClientRect().right)))(document.querySelector('${card}'))`,
  );

  assert.equal(plateEnd, rowEnd, 'at the end of its row, where another card has its PRs');

  // a PR with its reviewers, one that asks
  await pr(parts[0].chat, 'widgets', 12);
  await ctx.waitFor(`window.peix.goals()[0].parts[0].move.k === 'others'`, { what: 'with its reviewers' });

  // every part with somebody else: the PR of its own has the line now, the one line under Same height
  await pr(parts[1].chat, 'gateway', 7);
  await ctx.waitFor(`document.querySelector('${card} .prmove')`, { what: 'its own PR’s line' });

  assert.deepEqual(
    await ownPr(),
    { squares: false, line: 'MERGE #40 · approved by a reviewer' },
    'the line, and still no square',
  );

  const lines = await ctx.evaluate(
    `(list => { const card = document.querySelector('${card}'), was = list.dataset.cards, wide = card.querySelector('.glrow').checkVisibility(); list.dataset.cards = 'compact'; list.toggleAttribute('data-even', true); const shown = [...card.querySelectorAll('.glrow, .prmove')].filter(one => one.checkVisibility()).map(one => one.className); const foot = card.offsetHeight - document.querySelector('#slist > .card:not(.hasgoal)').offsetHeight; list.dataset.cards = was; list.removeAttribute('data-even'); return { wide, shown, foot }; })(document.querySelector('#sessions'))`,
  );

  assert.deepEqual(lines.shown, ['state prmove'], 'one line');
  assert.ok(lines.wide && lines.foot === 8, `both where there is room, its foot ${lines.foot}`);
  await ctx.settle();
  await ctx.shot('0-own-pr');

  await ctx.server.post(`api/goal/${id}/say`, { n: 2, text: '/permission' });
  await says(`${row} .glsay`, '/^Asks you: Wants your permission$/', 'its question');
  assert.equal(await track(), 'others ask wait');

  assert.match(
    await read(`${card} .vh:has(+ .glrow)`),
    /^1 waiting, 1 asking you, 1 with somebody else\.$/,
    'the track, in words',
  );

  await says('#sbar', '/1 asking/', 'counted once');
  assert.ok(await ctx.evaluate(`document.querySelector('#slist .card[data-id="${main.id}"]').matches('.asking')`));
  await ctx.settle();
  await ctx.shot('1-asks');

  // small, the others are of one height, and it has a foot more, its bars clear of the words over them
  for (const line of [false, true]) {
    const { heights, foot, clear } = await ctx.evaluate(
      `(() => { const list = document.querySelector('#sessions'), was = list.dataset.cards; list.dataset.cards = 'compact'; list.toggleAttribute('data-even', true); list.toggleAttribute('data-line', ${line}); const cards = [...document.querySelectorAll('#slist > .card')], goal = cards.find(card => card.matches('.hasgoal')), heights = [...new Set(cards.filter(card => card !== goal).map(card => card.offsetHeight))]; const all = { heights, foot: goal.offsetHeight - heights[0], clear: goal.querySelector('.gltrack').getBoundingClientRect().top - goal.querySelector('.glrow').getBoundingClientRect().bottom }; list.dataset.cards = was; list.removeAttribute('data-even'); list.removeAttribute('data-line'); return all; })()`,
    );

    assert.equal(heights.length, 1, `one height${line ? ', on one line' : ''}: ${heights}`);
    assert.ok(foot > 0 && foot <= 10 && clear >= 3, `its foot ${foot}, its bars ${clear} under its words`);
  }

  // found by its name; its goal's card is the one you are in
  await ctx.key('KeyK');
  await ctx.fill('#pickq', 'one check in');
  await says('#picklist', '/One check in the gateway/', 'the part, found');

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))`,
  );

  await ctx.waitFor(`window.peix.state().current === '${parts[1].chat}'`, { what: 'opened alone' });

  await ctx.waitFor(`document.querySelector('#slist .card[data-id="${main.id}"]').matches('.active')`, {
    what: 'its card',
  });

  assert.match(await read('#keepline'), /^A part of the goal/);

  // its row opens the sheet, as its plate does
  await ctx.evaluate(`document.querySelector(${JSON.stringify(row)}).click()`);

  await ctx.waitFor(`window.peix.state().current === '${main.id}' && !document.querySelector('#goalv').hidden`, {
    what: 'the sheet',
  });

  // the plate beside its title, another way to the sheet
  const sheetIs = (shown, what) => ctx.waitFor(`document.querySelector('#goalv').hidden === ${!shown}`, { what });

  assert.match(await read('#shead h2 .glplate'), /^Goal 0 of 3$/);
  await ctx.evaluate(`document.querySelector('.ptab[data-tab="goal:sheet"] .x').click()`);
  await sheetIs(false, 'the sheet shut');
  await ctx.evaluate(`document.querySelector('#shead .glplate').click()`);
  await sheetIs(true, 'the sheet, by its plate');

  // the column narrower: its count goes, then the plate, whose row ··· has, before it cuts the title short
  const fits = [];

  for (const width of [900, 520, 440, 400, 360, 330]) {
    await ctx.evaluate(
      `(list => Object.assign(list.style, { width: (list.getBoundingClientRect().width + document.querySelector('#chat').getBoundingClientRect().width - ${width}) + 'px', maxWidth: 'none' }))(document.querySelector('#sessions'))`,
    );

    await ctx.settle();

    fits.push(
      await ctx.evaluate(
        `(({ dataset, offsetWidth }, title) => ({ fit: dataset.fit || '0', plate: offsetWidth, title: title.clientWidth, whole: title.scrollWidth <= title.clientWidth + 1 }))(document.querySelector('#shead h2 .glplate'), document.querySelector('#shead h2 .t'))`,
      ),
    );
  }

  const steps = fits.map(one => one.fit);

  assert.equal(steps[0], '0', JSON.stringify(fits));
  assert.equal(steps.at(-1), '2', JSON.stringify(fits));
  assert.deepEqual(steps, steps.toSorted(), `one way: ${JSON.stringify(fits)}`);

  assert.ok(
    fits.every(one => one.fit === '2' || one.whole || one.title >= 89),
    `the title before its plate: ${JSON.stringify(fits)}`,
  );

  assert.ok(await ctx.evaluate(`/Its goal’s sheet/.test(document.querySelector('#goalRow0').textContent)`), 'its row');

  // the main chat done: its parts are cards again
  await ctx.server.post(`api/sessions/${main.id}/done`, { done: true });

  await ctx.waitFor(`document.querySelector('#slist .card[data-id="${parts[1].chat}"]')`, {
    what: 'cards of their own',
  });
}
