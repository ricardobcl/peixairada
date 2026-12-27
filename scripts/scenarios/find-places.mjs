// ⌘F in Loops (2026-12-21), on its page of sentences: it narrows them by any word of one's, ↑ ↓ go from one to the next,
// the page's head and foot gone meanwhile, ⏎ opens its history, esc brings every one back, and a place left takes its box along. PRs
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
          const said = el => el && el.dataset.id;
          return {
            rows: rows.map(said), now: said(rows.find(el => el.classList.contains('fnow'))) || null, head: !!list.querySelector('.lpstop, .lpsayf'),
            count: document.querySelector('.inlist .fnum')?.textContent ?? null, host: document.querySelector('.fhost')?.parentElement.id || null,
            lit: CSS.highlights.get('find')?.size || 0, none: list.querySelector('.lpnone')?.textContent || '',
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
  const loops = () => look('#lppage', '.lps');

  await ctx.evaluate('window.peix.loops()');
  await ctx.waitFor(`document.querySelectorAll('#lppage .lps').length > 2`, { what: 'the loops' });
  const every = await loops();
  const name = 'morning-catch';

  ctx.assert.ok(every.rows.includes(name));

  await press('f', { metaKey: true });
  await type('merged overnight');
  out.loops = await loops();
  ctx.assert.deepEqual([out.loops.rows, out.loops.host, out.loops.head], [[name], 'lpfind', false], 'one sentence');
  await ctx.settle();
  await ctx.shot('loops');
  await press('Enter');

  await ctx.waitFor(`document.querySelector('#lppage .lpph')?.dataset.id === ${JSON.stringify(name)}`, {
    what: '⏎ opens its history',
  });

  await press('Escape');
  await ctx.waitFor(`!!document.querySelector('#lppage .lpsayf')`, { what: 'the sentences' });
  ctx.assert.deepEqual((await loops()).rows, every.rows, 'every loop again');
  await ctx.evaluate(`document.querySelector('#lpFind').click()`);
  ctx.assert.equal((await loops()).host, 'lpfind');
  await ctx.evaluate('window.peix.loops()');
  await ctx.waitFor(`!document.querySelector('.fhost')`, { what: 'the box gone with its place' });
  return { loop: name };
}
