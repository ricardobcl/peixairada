// Your turn by who waits (2026-12-28), on the made-up GitHub of scripts/pr-desk.mjs with two more PRs of joel's. What this
// checks: By person puts everybody who waits under their name and face, whoever has waited longest first, and yours that
// only you can move last; the PR that was open still is; the folds, the number and the rows' own words are the same;
// it is kept over a reload; the order is asked nowhere but on Your turn. And a pile in one sitting: a head over several is a
// stop of the keys and says what ⏎ does; its PRs come one after the other, the last says so; Claude reads those to review,
// two at a time; a PR of nobody's pile ends it.
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard();

export const meta = desk.meta;

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const json = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const { assert } = ctx;
  const until = (test, what) => ctx.waitFor(test, { what, timeout: 20_000 });

  const list = () =>
    json(
      `[...document.querySelectorAll('#pplist .ppg')].map(g => [[...g.querySelector('.ppgh, .ppfold').childNodes].filter(node => !node.matches?.('.ppface, .chev')).map(node => node.textContent).join('').trim(), ...[...g.querySelectorAll('.pprow small')].map(s => s.textContent)])`,
    );

  const open = () => run(`document.querySelector('.pprow.sel')?.dataset.url`);
  const order = by => run(`document.querySelector('#pporder [data-order="${by}"]').click()`);

  // two more of joel's, one of them asked before anything else
  desk.write(prs => {
    for (const [key, title, min] of [
      ['acme/widgets#73', 'Say how many pages there are', 200],
      ['acme/alpha#45', 'Read the page size from the settings', 80],
    ]) {
      prs[key] = { ...structuredClone(prs['acme/widgets#72']), title, updatedAt: desk.iso(min) };
      prs[key].asks.nodes[0].createdAt = desk.iso(min);
    }
  });

  await ctx.key('KeyY');

  await until(
    `document.querySelectorAll('#pplist .pprow').length === 7 && document.querySelector('#pptabs .n')?.textContent === '7'`,
    'the seven that wait',
  );

  assert.equal(await run(`document.querySelector('#pporder [aria-pressed="true"]').textContent`), 'By step');
  await run(`document.querySelector('.pprow[data-url="${prUrl('acme/widgets#72')}"]').click()`);

  // ---- by who waits
  await order('person');

  assert.deepEqual(await list(), [
    ['joel 3', 'widgets#73 · joel asked you', 'alpha#45 · joel asked you', 'widgets#72 · joel asked you'],
    ['priya', 'bravo#18 · changed after you approved'],
    ['mara', 'widgets#61 · mara asked for changes'],
    ['You 2', 'alpha#40 · a check fails', 'alpha#44 · priya approved it'],
    ['No news in two weeks: 2'],
  ]);

  assert.equal(await open(), prUrl('acme/widgets#72'), 'the same one open');
  assert.equal(await run(`document.querySelector('#pptabs .n').textContent`), '7', 'the same number');

  assert.equal(
    await run(`document.querySelectorAll('#pplist .ppgh.who .ppface').length`),
    4,
    'a face on each, yours too',
  );

  await ctx.settle();
  await ctx.shot('people');

  // ---- a pile: its head is a stop of the keys where it has several, and says what ⏎ does
  const press = key =>
    run(
      `document.querySelector('#pplist').dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', code: '${key}', bubbles: true, cancelable: true }))`,
    );

  const pile = () =>
    run(`[...document.querySelectorAll('.pppile :is(b, p, div .btn)')].map(el => el.textContent).join(' | ')`);

  const walk = () => run(`document.querySelector('.ppwalk span')?.textContent || ''`);

  await run(`document.querySelector('#pplist').focus()`);
  for (let step = 0; step < 3; step++) await press('ArrowUp');

  assert.equal(
    await pile(),
    'joel | Three PRs, the longest there for 3h. | Claude reads the three to review, as one piece of work, while you go through them. Two at a time. Nothing is posted before you press Post. | Go through them | Without Claude',
  );

  assert.equal(await run(`document.querySelector('#pplist').getAttribute('aria-activedescendant')`), 'ppw-joel');
  await ctx.settle();
  await ctx.shot('pile');

  // …and where you said Always to a kind of review, which go by themselves, and when
  const always = async where => {
    const { rule } = (await ctx.server.post('api/always', { what: 'comment', where, hold: 5 })).body;

    return () => ctx.server.api(`api/always/${rule.id}`, { method: 'DELETE' });
  };

  const itself = 'a review that only comments is posted by itself, after 5 min in the outbox.';

  for (const [where, says] of [
    ['acme', `You said Always here: ${itself}`],
    [
      'acme/widgets',
      `You said Always on widgets#73 and widgets#72: ${itself} Nothing else is posted before you press Post.`,
    ],
  ]) {
    const takeBack = await always(where);

    await until(`document.querySelector('.pppile p + p').textContent.endsWith(${JSON.stringify(` ${says}`)})`, says);
    await ctx.settle();
    await ctx.shot(`pile-always-${where.replace('/', '-')}`);
    await takeBack();
  }

  await until(
    `document.querySelector('.pppile p + p').textContent.endsWith(' Nothing is posted before you press Post.')`,
    'taken back',
  );

  for (let step = 0; step < 4; step++) await press('ArrowDown');
  assert.equal(await open(), prUrl('acme/bravo#18'), 'priya’s one PR is its own row’s, not its head’s');
  await press('ArrowDown');
  await press('ArrowDown');
  assert.match(await pile(), /^You \| Two PRs only you can move, the longest there for 1h\. \| Go through them$/);

  // ---- without Claude: one after the other, the longest there first, and the last says so
  await press('Enter');
  assert.deepEqual([await walk(), await open()], ['You, 1 of 2', prUrl('acme/alpha#40')]);
  await press('e');
  await until(`document.querySelector('#ppbody .pplead')?.textContent.startsWith('Put away.')`, 'put away');
  await until(`document.querySelector('#ppfoot .btn.main')?.textContent.startsWith('Next: Name the export')`, 'Next');
  await press('Enter');
  assert.deepEqual([await walk(), await open()], ['You, 2 of 2', prUrl('acme/alpha#44')]);
  await press('e');
  await until(`document.querySelector('.ppover')?.textContent === 'That was the last of yours.'`, 'its end');

  // ---- with Claude: each review told of the others, two at a time, and you go on meanwhile
  desk.plan(
    ['widgets#73', 'alpha#45', 'widgets#72'].map(key => ({
      match: `^Review ${prUrl(`acme/${key}`)} once`,
      ms: key === 'widgets#73' ? 3000 : 1500,
      review: { commit_id: desk.head(`acme/${key}`), event: 'COMMENT', body: `Read ${key}.`, comments: [] },
      answer: { state: 'post', said: `Read ${key}.` },
    })),
  );

  await run(`document.querySelector('[data-who="joel"]').click()`);
  await run(`document.querySelector('[data-pile="go"]').click()`);
  assert.deepEqual([await walk(), await open()], ['joel, 1 of 3', prUrl('acme/widgets#73')]);

  await until(
    `[...document.querySelectorAll('.pprow .pppill')].map(el => el.textContent).join() === 'Claude is on it,Claude is on it,Claude starts soon'`,
    'two at work, one in line',
  );

  await run(`document.querySelector('[data-pile="next"]').click()`);
  assert.deepEqual([await walk(), await open()], ['joel, 2 of 3', prUrl('acme/alpha#45')]);
  await until(`document.querySelector('#ppfoot [data-pp="post"]')`, 'the first to be ready, to post');
  await ctx.settle();
  await ctx.shot('walk');
  await until(`!document.querySelector('.pprow .pppill')`, 'all three read');

  // ---- a PR that is not of the pile ends the sitting
  await run(`document.querySelector('.pprow[data-url="${prUrl('acme/bravo#18')}"]').click()`);
  assert.equal(await walk(), '');
  await run(`document.querySelector('.pprow[data-url="${prUrl('acme/widgets#72')}"]').click()`);
  assert.equal(await walk(), '');

  // ---- nowhere but on Your turn, nor under a word; kept
  await run(`document.querySelector('#pptabs [data-tab="theirs"]').click()`);
  assert.equal(await run(`document.querySelector('#pporder').textContent`), '');
  await run(`document.querySelector('#pptabs [data-tab="yours"]').click()`);
  await ctx.reload();
  if (!(await run(`document.querySelector('#main').classList.contains('prs')`))) await ctx.key('KeyY');
  await until(`document.querySelector('#pplist .ppgh.who')?.textContent === 'joel 3'`, 'the order kept');
  await order('step');
  assert.equal((await list())[0][0], 'Reply');
}
