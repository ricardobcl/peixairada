// Your turn by who waits (2026-12-28), on the made-up GitHub of scripts/pr-desk.mjs with two more PRs of joel's. What this
// checks: By person puts everybody who waits under their name and face, whoever has waited longest first, and yours that
// only you can move last; the PR that was open still is; the folds, the number and the rows' own words are the same;
// it is kept over a reload; the order is asked nowhere but on Your turn.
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
