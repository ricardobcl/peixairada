// What you had begun in PRs, over a reload of the board (2026-12-31), which an update does by itself: half an answer on
// one PR while another is open, and what you dropped, reworded and picked in the review Claude wrote, so Post sends what
// it would have sent before. In the app after it was quit too; there and back, an answer sent leaves nothing.
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard();

export const meta = desk.meta;

const MINE = 'acme/widgets#61';
const THEIRS = 'acme/widgets#72';

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const { assert } = ctx;
  const click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const main = () => run(`document.querySelector('#ppfoot .btn.main')?.textContent`);
  const box = () => run(`document.querySelector('#ppbody textarea')?.value`);

  const pick = async key => {
    const row = `document.querySelector('#pplist [data-url="${prUrl(key)}"], #pplist [data-id="${prUrl(key)}"]')`;

    await ctx.waitFor(row, { what: key, timeout: 20_000 });
    await run(`${row}.click()`);
  };

  desk.plan([
    {
      match: '^Review https',
      ms: 300,
      review: {
        commit_id: desk.head(THEIRS),
        event: 'REQUEST_CHANGES',
        body: '',
        comments: [
          { path: 'src/pages.js', line: 23, side: 'RIGHT', body: 'A size of `0` gives no page at all.' },
          { path: 'test/retry.test.js', line: 9, side: 'RIGHT', body: 'Rename this.' },
        ],
      },
      answer: { state: 'post', said: 'Two things.', dropped: [] },
    },
  ]);

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      window.webkit = { messageHandlers: { hub: { postMessage() {} } } };
      if (localStorage.__quit) { sessionStorage.clear(); delete localStorage.__quit; }`,
  });

  await ctx.reload();
  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#ppbody textarea')`, { what: 'the first PR', timeout: 20_000 });

  // ---- half an answer on one; Claude's review of another reworded, a point of it dropped, its verdict changed
  await ctx.fill('#ppbody textarea', 'Right, five is');
  await pick(THEIRS);
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="review"]')`, { what: 'Review with Claude' });
  await click('#ppfoot [data-pp="review"]');

  await ctx.waitFor(`document.querySelectorAll('#ppbody [data-pp="drop"]').length === 2`, {
    what: 'its review',
    timeout: 20_000,
  });

  await click('#ppbody [data-pp="edit"]');
  await ctx.fill('#ppbody textarea', 'Refuse a size of `0`.');
  await run(`document.querySelectorAll('#ppbody [data-pp="drop"]')[1].click()`);
  await click('#ppfoot [data-arg="COMMENT"]');

  const still = async what => {
    await ctx.waitFor(`!document.querySelector('#prs').hidden`, { what: `the place, ${what}` });
    await pick(MINE);
    await ctx.waitFor(`document.querySelector('#ppbody textarea')`, { what: 'its box', timeout: 20_000 });
    assert.equal(await box(), 'Right, five is', what);
    await pick(THEIRS);
    await ctx.waitFor(`document.querySelectorAll('#ppbody [data-pp="drop"]').length === 2`, { what: 'the review' });
    assert.equal(await box(), 'Refuse a size of `0`.', what);
    assert.equal(await main(), 'Post as a comment', what);
    assert.equal(await run(`document.querySelectorAll('#ppbody .ppcard.gone').length`), 1, what);
  };

  await ctx.reload();
  await still('after a reload');
  await ctx.shot('back');
  await ctx.sleep(600);
  await run(`addEventListener('pagehide', () => { localStorage.__quit = '1'; })`);
  await ctx.reload();
  await ctx.key('KeyY');
  await still('after a quit');

  // ---- posted as it stood, and nothing left of it
  await click('#ppfoot [data-pp="post"]');

  await ctx.waitFor(
    `document.querySelector('#ppfoot, #ppbody')?.closest('#prs').textContent.includes('Posted. It’s joel’s turn now')`,
    { what: 'posted', timeout: 20_000 },
  );

  assert.deepEqual(
    desk.posted().map(({ body }) => [body.event, body.comments.map(one => one.body)]),
    [['COMMENT', ['Refuse a size of `0`.']]],
  );
}
