// The PRs place (2026-12-14), on the made-up board of scripts/pr-board.mjs: fourteen PRs of yours across three
// chats — the ledger chat's fifteen less the two done over a day ago, and the emails chat's one. What this checks: the
// rail has the place while a chat holds an open PR of yours, and its button puts the PRs where the chats are
// listed, the chat's column as it was; a lane a step, in order, Drafts and Done folded; a stack one block in the lane
// of its lowest layer with work for you, its layers base first and its home chat said once; each PR listed once, on
// its home chat — the one two chats name is the ledger chat's —; a row's badges; a lane folds and unfolds, and the
// fold outlives a reload's worth of prefs; a row opens its home chat with the PR on a tab beside it, the place
// staying; its chat's badge opens the chat alone; the list's bar names the place and counts it, and its Chats, the
// rail's button again, Skills or Chats on the rail each bring the chats back; with no open PR of yours left, the rail has no such
// place once you leave it.
import { prBoard, prUrl } from '../pr-board.mjs';

const board = prBoard();

export const meta = board.meta;

export default async function (ctx) {
  const { ledger, emails, status } = board;
  const out = {};
  const run = js => ctx.evaluate(js);
  const json = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const short = `u => u.split('/').slice(-3).join('/').replace('/pull/', '#')`;

  await ctx.waitFor(
    `(window.peix.session('${ledger.id}')?.prs || []).filter(pr => pr.step).length >= 15 && window.peix.session('${ledger.id}').prs.find(pr => pr.number === 103).review?.wait === 2 && !!window.peix.session('${emails.id}')?.prs.find(pr => pr.number === 60)?.step`,
    { timeout: 30_000, what: 'each PR’s step' },
  );

  await ctx.settle();
  await run(`window.open = url => { (window.__opened ||= []).push(url); return null; }`);

  // ---- the rail has the place; nothing shows of it yet
  out.rail = await json(
    `(b => ({ hidden: b.hidden, on: b.classList.contains('on'), title: b.title, after: b.previousElementSibling?.dataset.place, before: b.nextElementSibling?.dataset.place }))(document.querySelector('#rail [data-place="prs"]'))`,
  );

  ctx.assert.deepEqual(
    [out.rail.hidden, out.rail.on, out.rail.after, out.rail.before],
    [false, false, 'pinned', 'skills'],
    `on the rail, between Pinned and Skills, unlit: ${JSON.stringify(out.rail)}`,
  );

  ctx.assert.equal(await run(`getComputedStyle(document.querySelector('#prsl')).display`), 'none');

  // ---- its button: the PRs where the chats were, a chat's column as it was
  await ctx.openChat(status.id);
  await run(`document.querySelector('#rail [data-place="prs"]').click()`);

  await ctx.waitFor(`!document.querySelector('#prsl').hidden && document.querySelectorAll('#prsl .pprow').length > 3`, {
    what: 'the PRs in the list’s place',
  });

  await ctx.settle();

  out.place = await json(
    `({ list: getComputedStyle(document.querySelector('#slist')).display, cards: document.querySelectorAll('#slist > .card').length, chat: window.peix.state().current, bar: [document.querySelector('#gbar .gbt').textContent, document.querySelector('#gbar .gbn').textContent], lit: document.querySelector('#rail [data-place].on')?.dataset.place,
      lanes: [...document.querySelectorAll('#prsl .pplane')].map(l => [l.dataset.lane, l.querySelector('.pplh i').textContent, l.querySelector('.pplh').getAttribute('aria-expanded'), [...l.querySelectorAll('.pprow')].map(r => (${short})(r.dataset.url))]),
      wide: document.querySelector('#prsl').scrollWidth - document.querySelector('#prsl').clientWidth })`,
  );

  ctx.assert.equal(out.place.list, 'none', 'the chat list away: no card is drawn under the PRs');
  ctx.assert.equal(out.place.chat, status.id, 'the open chat still open beside them');
  ctx.assert.deepEqual(out.place.bar, ['Pull requests', '14'], 'the list’s bar names the place and counts its PRs');
  ctx.assert.equal(out.place.lit, 'prs', 'its place lit on the rail');

  ctx.assert.deepEqual(
    out.place.lanes,
    [
      [
        'reply',
        '2',
        'true',
        ['billing-web#57', 'billing-api#102', 'billing-api#103', 'billing-api#104', 'billing-api#105'],
      ],
      ['fix', '1', 'true', ['billing-api#108']],
      ['review', '1', 'true', ['infra#91']],
      ['merge', '1', 'true', ['sdk#12']],
      ['wait', '1', 'true', ['billing-web#60']],
      ['done', '5', 'false', []],
    ],
    'a lane a step, in the steps’ order; the stack one unit in the lane of #103, the done folded',
  );

  ctx.assert.equal(out.place.wide, 0, 'nothing wider than the column');

  // ---- the stack: one block, base first, the layer it waits on marked, its home chat said once
  out.stack = await json(
    `(s => ({ lane: s.closest('.pplane').dataset.lane, head: s.querySelector('.ppstkh span').textContent, home: [...s.querySelectorAll('.pphome')].map(b => b.dataset.chat), layers: [...s.querySelectorAll('.pprow.lay')].map(r => [(${short})(r.dataset.url), r.dataset.step, r.classList.contains('now')]) }))(document.querySelector('#prsl .ppstk'))`,
  );

  ctx.assert.deepEqual(out.stack, {
    lane: 'reply',
    head: 'billing-api stack · 4 open',
    home: [ledger.id],
    layers: [
      ['billing-api#102', 'merge', false],
      ['billing-api#103', 'reply', true],
      ['billing-api#104', 'fix', false],
      ['billing-api#105', 'draft', false],
    ],
  });

  // ---- each PR once, on its home chat; a row's badges
  out.rows = await json(
    `Object.fromEntries([...document.querySelectorAll('#prsl .pprow')].map(r => [(${short})(r.dataset.url), { sid: r.querySelector('.ppa').dataset.sid, home: r.querySelector('.pphome')?.dataset.chat || null, badges: [...r.querySelectorAll('.bdg')].map(b => b.textContent), square: getComputedStyle(r.querySelector('.gpsq')).backgroundColor }]))`,
  );

  ctx.assert.equal(Object.keys(out.rows).length, 9, 'nine rows in the open lanes');

  ctx.assert.equal(
    out.rows['billing-web#57'].sid,
    ledger.id,
    'the PR two chats name is listed on its home, the ledger chat',
  );

  ctx.assert.equal(out.rows['billing-web#57'].home, ledger.id);
  ctx.assert.equal(out.rows['billing-web#60'].home, emails.id, 'the emails chat’s own on it');
  ctx.assert.deepEqual(out.rows['billing-web#57'].badges, ['1 comment from joel', '2 threads wait on you', '✓ CI']);
  ctx.assert.deepEqual(out.rows['billing-api#108'].badges, ['× CI', 'approved · joel']);
  ctx.assert.notEqual(out.rows['billing-api#108'].square, out.rows['sdk#12'].square, 'a square in its step’s colour');
  await ctx.shot('place');

  // ---- a lane folds and unfolds; the fold is a pref
  await run(`document.querySelector('#prsl .pplh[data-fold="done"]').click()`);

  await ctx.waitFor(`document.querySelectorAll('#prsl .pplane[data-lane="done"] .pprow').length === 5`, {
    what: 'the done unfolded',
  });

  await run(`document.querySelector('#prsl .pplh[data-fold="wait"]').click()`);

  await ctx.waitFor(`document.querySelectorAll('#prsl .pplane[data-lane="wait"] .pprow').length === 0`, {
    what: 'Waiting folded',
  });

  ctx.assert.deepEqual(
    await json(`window.peix.prefs().ppFold`),
    { done: false, wait: true },
    'kept, where not the default',
  );

  await run(`document.querySelector('#prsl .pplh[data-fold="done"]').click()`);
  await run(`document.querySelector('#prsl .pplh[data-fold="wait"]').click()`);

  await ctx.waitFor(`document.querySelectorAll('#prsl .pplane[data-lane="wait"] .pprow').length === 1`, {
    what: 'as it was',
  });

  // ---- a row: its home chat, the PR on a tab beside it; the PRs stay where they are
  await run(`document.querySelector('#prsl .pprow[data-url$="/billing-api/pull/108"] .ppa').click()`);
  await ctx.waitFor(`window.peix.state().current === '${ledger.id}'`, { what: 'the row’s home chat opened' });

  await ctx.waitFor(`(window.__opened || []).includes(${JSON.stringify(prUrl('billing-api', 108))})`, {
    what: 'and its PR',
  });

  ctx.assert.equal(
    await run(
      `!document.querySelector('#prsl').hidden && document.querySelector('#sessions').classList.contains('prs')`,
    ),
    true,
    'the place stays',
  );

  // ---- its chat's badge: the chat alone
  await run(`window.__opened = []`);
  await run(`document.querySelector('#prsl .pprow[data-url$="/billing-web/pull/60"] .pphome').click()`);
  await ctx.waitFor(`window.peix.state().current === '${emails.id}'`, { what: 'the badge’s chat opened' });
  ctx.assert.deepEqual(await json(`window.__opened`), [], 'and no PR with it');

  // ---- back to the chats: the bar's Chats, the key again, a filter, another place
  await run(`document.querySelector('#gbar [data-bar="chats"]').click()`);

  await ctx.waitFor(
    `document.querySelector('#prsl').hidden && getComputedStyle(document.querySelector('#slist')).display !== 'none' && document.querySelector('#gbar .gbt').textContent === 'Chats'`,
    {
      what: 'the chats back, by the bar',
    },
  );

  ctx.assert.equal(
    await run(`document.querySelector('#rail [data-place="prs"]').classList.contains('on')`),
    false,
    'its place unlit',
  );

  await run(`document.querySelector('#rail [data-place="prs"]').click()`);
  await ctx.waitFor(`!document.querySelector('#prsl').hidden`, { what: 'the PRs again' });
  await run(`document.querySelector('#rail [data-place="prs"]').click()`);
  await ctx.waitFor(`document.querySelector('#prsl').hidden`, { what: 'its button again: the chats' });
  await run(`document.querySelector('#rail [data-place="prs"]').click()`);
  await ctx.waitFor(`!document.querySelector('#prsl').hidden`, { what: 'the PRs by the rail' });
  await ctx.key('KeyA');

  await ctx.waitFor(
    `document.querySelector('#main').classList.contains('skills') && document.querySelector('#prsl').hidden`,
    { what: 'Skills takes the place' },
  );

  await ctx.key('KeyA');
  await ctx.waitFor(`!document.querySelector('#main').classList.contains('skills')`, { what: 'Skills left' });
  await run(`document.querySelector('#rail [data-place="prs"]').click()`);
  await ctx.waitFor(`!document.querySelector('#prsl').hidden`, { what: 'the PRs once more' });
  await run(`document.querySelector('#rail [data-place="chats"]').click()`);

  await ctx.waitFor(
    `document.querySelector('#prsl').hidden && document.querySelectorAll('#slist > .card').length === 3`,
    { what: 'Chats on the rail: the chats' },
  );

  // ---- no open PR of yours: once left, the rail has no such place
  await run(`document.querySelector('#rail [data-place="prs"]').click()`);
  await ctx.waitFor(`!document.querySelector('#prsl').hidden`, { what: 'the PRs, before they go' });

  board.write(prs => {
    for (const pr of Object.values(prs)) {
      Object.assign(pr, { state: 'MERGED', isDraft: false, updatedAt: board.iso(3 * 24 * 60) });
    }
  });

  await ctx.waitFor(
    `[...document.querySelectorAll('#prsl .pplane')].every(lane => lane.dataset.lane === 'done') && document.querySelector('#gbar .gbn').textContent === '5'`,
    { timeout: 30_000, what: 'every open PR merged days ago: only the five done within the day are left' },
  );

  ctx.assert.equal(
    await run(`document.querySelector('#rail [data-place="prs"]').hidden`),
    false,
    'the place stays on the rail while you are in it',
  );

  await run(`document.querySelector('#rail [data-place="prs"]').click()`);

  await ctx.waitFor(`document.querySelector('#rail [data-place="prs"]').hidden`, {
    what: 'left, and the rail has no such place',
  });

  return out;
}
