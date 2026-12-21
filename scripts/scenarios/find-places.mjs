// ⌘F in PRs and in Loops (2026-12-21), on the made-up board of scripts/pr-board.mjs and Loops' own recipes. What this
// checks: with the PRs in the list's place ⌘F narrows them, every lane open, by repository, number, title, a person on
// one, its chat; ↑ ↓ go from row to row, ⏎ opens one, and a draw of the board leaves the one you are on; the bar's magnifier
// opens and shuts it; esc brings every PR back, the lanes folded as they were. In Loops the same, its groups with nothing
// in them gone, and ⏎ opens the loop. A place left takes its box along.
import { prBoard } from '../pr-board.mjs';

const board = prBoard();

export const meta = board.meta;

export default async function (ctx) {
  const { ledger } = board;
  const out = {};

  const look = (list, rows) =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const list = document.querySelector(${JSON.stringify(list)});
          const rows = [...list.querySelectorAll(${JSON.stringify(rows)})];
          const said = el => el && (el.dataset.url?.split('/').slice(-3).join('/').replace('/pull/', '#') || el.querySelector('.lpn').textContent);
          return {
            rows: rows.map(said), now: said(rows.find(el => el.classList.contains('fnow'))) || null, groups: list.querySelectorAll('.pplane, .lpg-h').length,
            count: document.querySelector('.inlist .fnum')?.textContent ?? null, host: document.querySelector('.fhost')?.parentElement.id || null,
            lit: CSS.highlights.get('find')?.size || 0, none: list.querySelector('.ppnone, .lpempty')?.textContent || '',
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

  await ctx.waitFor(
    `(window.peix.session('${ledger.id}')?.prs || []).filter(pr => pr.step).length >= 15 && window.peix.session('${ledger.id}').prs.some(pr => pr.people?.length)`,
    { timeout: 30_000, what: 'each PR’s step' },
  );

  // ---- PRs
  const prs = () => look('#prsl', '.pprow');

  await ctx.evaluate(`document.querySelector('#rail [data-place="prs"]').click()`);
  await ctx.waitFor(`document.querySelectorAll('#prsl .pprow').length > 3`, { what: 'the PRs' });
  await ctx.settle();
  const before = await prs();

  await ctx.evaluate(
    `document.querySelector('#prsl').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`,
  );

  await press('f', { metaKey: true });
  ctx.assert.equal((await prs()).host, 'flist', 'the box under the list’s bar');
  await type('billing-web');
  out.repo = await prs();

  ctx.assert.ok(
    out.repo.rows.length > 1 && out.repo.rows.every(row => row.startsWith('billing-web#')),
    'by repository',
  );

  ctx.assert.equal(out.repo.count, `1 of ${out.repo.rows.length}`);
  ctx.assert.equal(out.repo.now, out.repo.rows[0]);
  ctx.assert.ok(out.repo.lit >= out.repo.rows.length, 'its words lit');
  await ctx.settle();
  await ctx.shot('prs');

  await press('ArrowDown');
  ctx.assert.equal((await prs()).now, out.repo.rows[1], '↓ the next');

  await ctx.server.api(`api/sessions/${ledger.id}/title`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Ledger work, renamed' }),
  });

  await ctx.waitFor(`document.querySelector('#prsl').textContent.includes('Ledger work, renamed')`, {
    what: 'the board drawn again',
  });

  await ctx.waitFor(`document.querySelector('#prsl .pprow.fnow')`, { what: 'the one you are on, lit still' });
  ctx.assert.equal((await prs()).now, out.repo.rows[1]);

  const person = await ctx.evaluate(
    `window.peix.session('${ledger.id}').prs.flatMap(pr => pr.people || []).map(person => person.login)[0]`,
  );

  await type(person);
  out.person = (await prs()).rows;
  ctx.assert.ok(out.person.length > 0 && out.person.length < 14, `by a person: ${person}`);
  await type('nothing like it');
  ctx.assert.match((await prs()).none, /^No PR matches/);
  await type('#91');
  ctx.assert.deepEqual((await prs()).rows, ['infra#91'], 'by number');
  await press('Enter');
  await ctx.waitFor(`window.peix.state().current === '${ledger.id}'`, { what: '⏎ opens it, on its chat' });

  await ctx.evaluate(`document.querySelector('#gbar [data-bar="find"]').click()`);
  const after = await prs();

  ctx.assert.deepEqual([after.rows, after.groups, after.host, after.now], [before.rows, before.groups, null, null]);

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
  return { repo: out.repo.rows, person: [person, out.person.length], loop: name };
}
