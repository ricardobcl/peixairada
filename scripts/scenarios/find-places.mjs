// ⌘F in Loops (2026-12-21), on Loops' own recipes: it narrows them by any word of a row's, ↑ ↓ go from row to row, its
// groups with nothing in them gone, ⏎ opens the loop, esc brings every one back, and a place left takes its box along. PRs
// has a box of its own (prs-place.mjs).
export const meta = { server: true };

export default async function (ctx) {
  const out = {};

  const look = (list, rows) =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const list = document.querySelector(${JSON.stringify(list)});
          const rows = [...list.querySelectorAll(${JSON.stringify(rows)})];
          const said = el => el && el.querySelector('.lpn').textContent;
          return {
            rows: rows.map(said), now: said(rows.find(el => el.classList.contains('fnow'))) || null, groups: list.querySelectorAll('.lpg-h').length,
            count: document.querySelector('.inlist .fnum')?.textContent ?? null, host: document.querySelector('.fhost')?.parentElement.id || null,
            lit: CSS.highlights.get('find')?.size || 0, none: list.querySelector('.lpempty')?.textContent || '',
          };
        })())`,
      )
      .then(JSON.parse);

  const press = (key, mods = {}) =>
    ctx.evaluate(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, code: ${JSON.stringify(key.length === 1 ? `Key${key.toUpperCase()}` : key)}, bubbles: true, cancelable: true, ...${JSON.stringify(mods)} }))`,
    );

  const type = word =>
    ctx.evaluate(
      `(el => { el.value = ${JSON.stringify(word)}; el.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('.inlist input'))`,
    );

  // ---- Loops
  const loops = () => look('#lplist', '.lprow');

  await ctx.key('KeyZ');
  await ctx.waitFor(`document.querySelectorAll('#lplist .lprow[data-id]').length > 3`, { what: 'the loops' });
  const every = await loops();
  const name = every.rows.at(-1);

  await press('f', { metaKey: true });
  await type(name);
  out.loops = await loops();
  ctx.assert.deepEqual([out.loops.rows, out.loops.host, out.loops.groups], [[name], 'lpfind', 1], 'one row, one group');
  await ctx.settle();
  await ctx.shot('loops');
  await press('Enter');

  await ctx.waitFor(`document.querySelector('#lplist .lprow.sel .lpn')?.textContent === ${JSON.stringify(name)}`, {
    what: '⏎ opens the loop',
  });

  await press('Escape');
  ctx.assert.deepEqual((await loops()).rows, every.rows, 'every loop again');
  await ctx.evaluate(`document.querySelector('#lpFind').click()`);
  ctx.assert.equal((await loops()).host, 'lpfind');
  await ctx.key('KeyZ');
  await ctx.waitFor(`!document.querySelector('.fhost')`, { what: 'the box gone with its place' });
  return { loop: name };
}
