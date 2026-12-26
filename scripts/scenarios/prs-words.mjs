// What people and Claude write on a PR, as the PRs place draws it (2026-12-26), on the made-up GitHub of
// scripts/pr-desk.mjs: as in the transcript. What this checks: a line of code longer than the column scrolls in its own
// box and the PR never sideways, nor by a title of one long word; a block's copy button is on the block, and copies; a
// link and a table wear the board's colours; a table's words are whole.
import { deskBoard } from '../pr-desk.mjs';

const desk = deskBoard();

export const meta = desk.meta;

const LINE = `const { data: row, error } = await retry(() => client.createExport({ ${'account, '.repeat(24)}filters }));`;

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const json = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const { assert } = ctx;

  desk.write(prs => {
    const pr = prs['acme/widgets#61'];

    pr.title = `Retry_${'a_failed_export_'.repeat(12)}once`;

    pr.look.threads[0].words[0].body = `One time too many, see [the helper](https://example.com/helper):\n\n\`\`\`js\n${LINE}\n\`\`\`\n\n| Turn | Verdict | Why |\n|---|---|---|\n| 1 | confirmed | ${'it waits before it asks again, '.repeat(8)} |`;
  });

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#ppbody .text .codebox pre')`, { what: 'the remark', timeout: 20_000 });
  await ctx.settle();

  assert.deepEqual(
    await json(
      `['#ppbody', '#pphead'].map(sel => (el => el.scrollWidth - el.clientWidth)(document.querySelector(sel)))`,
    ),
    [0, 0],
    'nothing of it is wider than its column',
  );

  assert.equal(
    await run(
      `(pre => pre.scrollWidth > pre.clientWidth && getComputedStyle(pre).overflowX)(document.querySelector('#ppbody pre'))`,
    ),
    'auto',
    'the long line scrolls in its box',
  );

  // ---- its copy button, on the block itself
  assert.equal(
    await run(`(() => {
      const [bar, box] = ['.cbar', '.codebox'].map(sel => document.querySelector('#ppbody ' + sel).getBoundingClientRect());

      return bar.top >= box.top && bar.bottom <= box.bottom && bar.right <= box.right && bar.left >= box.left;
    })()`),
    true,
    'its button is on the block',
  );

  await run(`(navigator.clipboard.writeText = async text => { window.__copied = text; })`);
  await run(`document.querySelector('#ppbody .codebox .copy').click()`);

  await ctx.waitFor(`document.querySelector('#ppbody .codebox .copy').textContent === 'copied'`, {
    what: 'it says so',
  });

  assert.equal((await run(`window.__copied`)).trim(), LINE);

  // ---- a link and a table, as anywhere else on the board
  assert.deepEqual(
    await run(`(() => {
      const accent = document.createElement('i');

      accent.style.color = 'var(--accent)';
      document.querySelector('#ppbody').append(accent);
      const want = getComputedStyle(accent).color;

      accent.remove();
      return getComputedStyle(document.querySelector('#ppbody .text a')).color === want;
    })()`),
    true,
    'a link in the accent',
  );

  assert.deepEqual(
    await json(`[...document.querySelectorAll('#ppbody th')].map(cell => {
      const range = document.createRange();

      range.selectNodeContents(cell);
      return [getComputedStyle(cell).borderTopWidth, range.getClientRects().length];
    })`),
    [
      ['1px', 1],
      ['1px', 1],
      ['1px', 1],
    ],
    'its cells have their lines, and their words are whole',
  );

  await ctx.shot('words');
}
