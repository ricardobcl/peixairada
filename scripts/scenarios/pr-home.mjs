// A PR lives on one chat (2026-12-14, the server's ties), on the made-up board of scripts/pr-board.mjs: the ledger
// chat opened fifteen PRs, the emails chat named two of them in a prompt and opened one, the status chat's report
// listed nine. What this checks: each PR's home is the chat that opened or worked on it; the emails chat wears the two
// it only named as hollow squares after its own, with no move line, and their card says where they live; the report's
// nine are on no card; home lists the move under the ledger chat alone; a comment on a PR un-ticks its home and
// leaves the chat that named it ticked; and *Make this chat its home* on a hollow square's menu brings the PR, its
// move and its row of home over.
import { prBoard, prUrl, PEOPLE } from '../pr-board.mjs';

const board = prBoard();

export const meta = board.meta;

export default async function (ctx) {
  const { ledger, emails, status } = board;
  const out = {};
  const run = js => ctx.evaluate(js);
  const json = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const card = id => `#slist > .card[data-id="${id}"]`;

  const ties = id =>
    json(`Object.fromEntries((window.peix.session('${id}')?.prs || []).map(pr => [pr.label, [pr.tie, pr.home]]))`);

  await ctx.waitFor(
    `(window.peix.session('${ledger.id}')?.prs || []).filter(pr => pr.state).length >= 15 && (window.peix.session('${emails.id}')?.prs || []).filter(pr => pr.state).length >= 3`,
    { timeout: 30_000, what: 'the PRs heard from GitHub' },
  );

  // ---- whose each PR is
  out.ledger = await ties(ledger.id);
  out.emails = await ties(emails.id);
  out.status = await ties(status.id);

  ctx.assert.ok(
    Object.values(out.ledger).every(([, home]) => home === true),
    `the chat that opened them is every one's home: ${JSON.stringify(out.ledger)}`,
  );

  ctx.assert.deepEqual(out.ledger['infra#91'], ['works', true], 'kenji’s PR, reviewed from it: it works on it');

  ctx.assert.deepEqual(
    out.emails,
    { 'billing-web#60': ['owns', true], 'billing-web#57': ['named', false], 'billing-api#103': ['named', false] },
    'the emails chat owns the one it opened and only names the other two',
  );

  ctx.assert.deepEqual(out.status, {}, 'a report listing nine PRs puts none on its chat');

  // ---- the cards
  await ctx.settle();

  out.cards = await json(
    `Object.fromEntries(['${ledger.id}', '${emails.id}', '${status.id}'].map(id => { const c = document.querySelector('#slist > .card[data-id="' + id + '"]'); return [id, { move: c.querySelector('.state.prmove .q')?.textContent || null, squares: [...c.querySelectorAll('.tmx .mxs')].map(s => (s.classList.contains('far') ? 'far ' : '') + s.dataset.url.split('/').slice(-3).join('/').replace('/pull/', '#')), lead: c.querySelector('.tmx .mxn')?.textContent.trim().split(',')[0] || null }]; }))`,
  );

  ctx.assert.match(out.cards[ledger.id].move, /^#57/, 'the move is said on the ledger chat’s card');
  ctx.assert.equal(out.cards[emails.id].move, null, 'and not on the card of the chat that named the PR');
  ctx.assert.equal(out.cards[status.id].move, null);
  ctx.assert.deepEqual(out.cards[status.id].squares, [], 'the report’s card has no squares');

  ctx.assert.deepEqual(
    out.cards[emails.id].squares,
    ['billing-web#60', 'far billing-api#103', 'far billing-web#57'],
    'its own PR first, then the two it only names, hollow',
  );

  ctx.assert.equal(out.cards[emails.id].lead, '#60', 'and its own PR is the one it numbers');

  out.far = await json(
    `(c => { const far = c.querySelector('.tmx .mxs.far'), own = c.querySelector('.tmx .mxs:not(.far)'); const gap = c.querySelector('.tmx .mxc.gap'); return { bg: getComputedStyle(far).backgroundColor, own: getComputedStyle(own).backgroundColor, gap: gap ? parseFloat(getComputedStyle(gap).marginLeft) : 0 }; })(document.querySelector(${JSON.stringify(card(emails.id))}))`,
  );

  ctx.assert.equal(out.far.bg, 'rgba(0, 0, 0, 0)', 'a square it only names is hollow');
  ctx.assert.notEqual(out.far.own, out.far.bg, 'its own is filled');
  ctx.assert.ok(out.far.gap >= 4, `and a gap parts them: ${out.far.gap}px`);
  await ctx.shot('cards');

  // ---- home: the move under its home alone
  out.homeRows = await json(`[...document.querySelectorAll('#home .hitem[data-k="move"]')].map(row => row.dataset.id)`);
  ctx.assert.deepEqual(out.homeRows, [ledger.id], 'home lists the PR’s move under the chat it lives on');

  // ---- a hollow square's card says where its PR lives
  const far57 = `${card(emails.id)} .tmx .mxs.far[data-url$="/billing-web/pull/57"]`;

  const at = await json(
    `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector(${JSON.stringify(far57)}).getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
  await ctx.waitFor(`document.querySelector('#mxtip.on .mtl')`, { what: 'the hollow square’s card' });
  out.lives = await run(`document.querySelector('#mxtip .mtl').textContent`);
  ctx.assert.match(out.lives, /only named here — its home: /, `it says where the PR lives: ${out.lives}`);
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 900 });

  // ---- a comment on #103: its home is un-ticked, the chat that named it stays ticked
  for (const id of [ledger.id, emails.id]) {
    ctx.assert.equal((await ctx.server.post(`api/sessions/${id}/done`, {})).status, 200);
  }

  await ctx.waitFor(`window.peix.session('${ledger.id}').done && window.peix.session('${emails.id}').done`, {
    what: 'both ticked',
  });

  board.write((prs, { iso }) => {
    prs['acme/billing-api#103'].comments = { nodes: [{ author: PEOPLE.mara, createdAt: iso(0) }] };
    prs['acme/billing-api#103'].updatedAt = iso(0);
  });

  await ctx.waitFor(`!window.peix.session('${ledger.id}').done`, {
    timeout: 30_000,
    what: 'the ledger chat back with mara’s comment',
  });

  ctx.assert.equal(await run(`window.peix.session('${emails.id}').done`), true, 'the chat that named it stays ticked');
  ctx.assert.equal((await ctx.server.post(`api/sessions/${emails.id}/done`, { done: false })).status, 200);
  await ctx.waitFor(`!window.peix.session('${emails.id}').done`, { what: 'the emails chat back on the board' });

  // ---- its home by hand
  await ctx.settle();

  const now = await json(
    `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector(${JSON.stringify(far57)}).getBoundingClientRect())`,
  ); // the cards moved with the ticks

  for (const type of ['mousePressed', 'mouseReleased']) {
    await ctx.send('Input.dispatchMouseEvent', { type, x: now.x, y: now.y, button: 'right', clickCount: 1 });
  }

  await ctx.waitFor(`document.querySelector('#ctxm')?.open`, { what: 'the hollow square’s menu' });
  out.menu = await json(`[...document.querySelectorAll('#ctxm button')].map(b => b.textContent)`);

  ctx.assert.ok(
    out.menu.some(text => /^Make this chat its home/.test(text)),
    JSON.stringify(out.menu),
  );

  await run(
    `[...document.querySelectorAll('#ctxm button')].find(b => /^Make this chat its home/.test(b.textContent)).click()`,
  );

  await ctx.waitFor(
    `window.peix.session('${emails.id}').prs.find(pr => pr.url === ${JSON.stringify(prUrl('billing-web', 57))}).home === true`,
    { what: 'the PR at home on the emails chat' },
  );

  await ctx.settle();
  out.after = await ties(emails.id);
  ctx.assert.deepEqual(out.after['billing-web#57'], ['owns', true], 'yours by hand');
  ctx.assert.equal((await ties(ledger.id))['billing-web#57'][1], false, 'and no longer the ledger chat’s');

  ctx.assert.match(
    await run(`document.querySelector(${JSON.stringify(card(emails.id))} + ' .state.prmove .q')?.textContent || ''`),
    /^#57/,
    'its move is said on the emails chat’s card now',
  );

  ctx.assert.equal(
    await run(`document.querySelector(${JSON.stringify(far57)})`),
    null,
    'and its square there is hollow no more',
  );

  await ctx.shot('by-hand');
  return out;
}
