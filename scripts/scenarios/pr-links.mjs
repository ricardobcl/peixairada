// Every PR label opens its PR (2026-12-14), on the made-up board of scripts/pr-board.mjs: a chat that opened fifteen
// PRs, one that named two of them, a report that listed nine. What this checks: the PR a row of home names is a link
// that opens that chat and the PR, the row around it still the chat alone; the card's move line and its marks, the
// header's move chip, the timeline's rows, its tracks' names, its folded line and its foot each open the PR — not the
// timeline, not the event's own page —; a short reference in the transcript to a PR the chat holds is a link (#103,
// billing-api#103), one in code or a numbered point is not; and a link's right-click menu is a square's.
import { prBoard, prUrl } from '../pr-board.mjs';

const board = prBoard();

export const meta = board.meta;

export default async function (ctx) {
  const { ledger, emails } = board;
  const out = {};
  const run = js => ctx.evaluate(js);
  const json = js => run(`JSON.stringify(${js})`).then(JSON.parse);

  const opened = () => json(`window.__opened || []`);

  const click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);

  await ctx.waitFor(`(window.peix.session('${ledger.id}')?.prs || []).filter(pr => pr.state).length >= 15`, {
    timeout: 30_000,
    what: 'the ledger chat’s PRs heard from GitHub',
  });

  await ctx.waitFor(`document.querySelector('#home .hitem[data-k="move"] .hw a.plnk')`, { what: 'home’s moves' });
  await run(`window.open = url => { (window.__opened ||= []).push(url); return null; }`);

  // ---- home: the PR a row names is its link; the row is the chat
  out.home = await json(
    `[...document.querySelectorAll('#home .hitem[data-k="move"]')].map(row => ({ id: row.dataset.id, href: row.querySelector('.hw a.plnk')?.getAttribute('href'), tag: row.tagName }))`,
  );

  ctx.assert.ok(
    out.home.every(row => row.href && row.tag === 'DIV'),
    `each move row is a row with its PR a link in it: ${JSON.stringify(out.home)}`,
  );

  const row = out.home[0];

  await ctx.settle();
  await ctx.shot('home');

  await click(`#home .hitem[data-id="${row.id}"] .hw a.plnk`);
  await ctx.waitFor(`window.peix.state().current === '${row.id}'`, { what: 'the row’s chat opened by its PR’s link' });
  await ctx.waitFor(`(window.__opened || []).includes(${JSON.stringify(row.href)})`, { what: 'and the PR with it' });
  await ctx.key('Digit0');
  await ctx.waitFor(`!window.peix.state().current && document.querySelector('#home .hitem')`, { what: 'home again' });
  await run(`window.__opened = []`);
  await click(`#home .hitem[data-id="${row.id}"] .ht`);
  await ctx.waitFor(`window.peix.state().current === '${row.id}'`, { what: 'the row itself opens the chat' });
  ctx.assert.deepEqual(await opened(), [], 'and no PR');
  await ctx.key('Digit0');
  await ctx.waitFor(`!window.peix.state().current`, { what: 'home once more' });

  // ---- the card: its move line's PR, and each mark's
  const card = `#slist > .card[data-id="${ledger.id}"]`;

  out.card = await json(
    `(c => ({ move: c.querySelector('.state.prmove .q a.plnk')?.getAttribute('href'), pips: [...c.querySelectorAll('.prpips .pp a.plnk')].map(a => a.getAttribute('href')) }))(document.querySelector(${JSON.stringify(card)}))`,
  );

  ctx.assert.ok(out.card.move, 'the card’s move line names its PR as a link');
  ctx.assert.ok(out.card.pips.length >= 2, `and each mark under it is one: ${JSON.stringify(out.card.pips)}`);
  await click(`${card} .prpips .pp a.plnk`);

  await ctx.waitFor(`window.peix.state().current === '${ledger.id}'`, {
    what: 'the card’s chat opened by a mark’s link',
  });

  await ctx.waitFor(`(window.__opened || []).includes(${JSON.stringify(out.card.pips[0])})`, { what: 'and its PR' });

  ctx.assert.equal(
    await run(`document.querySelector('#tv').hidden`),
    true,
    'a mark’s link is the PR, not the timeline the mark opens',
  );

  // ---- the header's move chip
  await run(`window.__opened = []`);
  out.head = await run(`document.querySelector('#shead .hmove .q a.plnk')?.getAttribute('href')`);
  ctx.assert.ok(out.head, 'the header’s move chip names its PR as a link');
  await click('#shead .hmove .q a.plnk');
  ctx.assert.deepEqual(await opened(), [out.head], 'which opens the PR');
  ctx.assert.equal(await run(`document.querySelector('#tv').hidden`), true, 'and not the timeline, as the chip does');

  // ---- the transcript: a short reference to a PR the chat holds
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length > 4`, { what: 'the transcript' });

  out.refs = await json(
    `[...document.querySelectorAll('#log .msg .text a.plnk')].map(a => [a.textContent, a.getAttribute('href')])`,
  );

  ctx.assert.ok(
    out.refs.some(([text, href]) => text === '#103' && href === prUrl('billing-api', 103)),
    `your #103 is a link to it: ${JSON.stringify(out.refs)}`,
  );

  ctx.assert.ok(
    out.refs.some(([text, href]) => text === 'billing-api#103' && href === prUrl('billing-api', 103)),
    'and Claude’s billing-api#103',
  );

  ctx.assert.ok(
    out.refs.some(([text, href]) => text === 'billing-web#57' && href === prUrl('billing-web', 57)),
    'a repo’s name says which #57',
  );

  ctx.assert.ok(!out.refs.some(([text]) => text === '#102'), 'a #102 in code is code');
  ctx.assert.ok(!out.refs.some(([text]) => text === '#7'), 'and a numbered point is no PR');
  await run(`window.__opened = []`);

  await run(`[...document.querySelectorAll('#log .msg .text a.plnk')].find(a => a.textContent === '#103').click()`);

  ctx.assert.deepEqual(await opened(), [prUrl('billing-api', 103)], 'a click on it opens the PR');

  // ---- the other chat: acme/billing-web#57 written out
  await ctx.openChat(emails.id);
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length >= 2`, { what: 'the emails chat’s transcript' });

  out.owner = await json(
    `[...document.querySelectorAll('#log .msg .text a.plnk')].map(a => [a.textContent, a.getAttribute('href')])`,
  );

  ctx.assert.ok(
    out.owner.some(([text, href]) => text === 'acme/billing-web#57' && href === prUrl('billing-web', 57)),
    `acme/billing-web#57 written out is a link: ${JSON.stringify(out.owner)}`,
  );

  // ---- the timeline: a row's chip, a track's name, the folded line, the foot
  await ctx.openChat(ledger.id);
  await ctx.key('KeyJ');

  await ctx.waitFor(
    `!document.querySelector('#tv').hidden && document.querySelectorAll('#tv .tvr.ev a.plnk').length > 3 && document.querySelector('#tv .tnf a.plnk')`,
    { timeout: 20_000, what: 'the timeline, its rows and its folded line' },
  );

  await ctx.settle();
  await ctx.shot('timeline');

  out.tv = await json(
    `({ ev: (r => [r.querySelector('a.plnk').getAttribute('href'), r.dataset.u || ''])([...document.querySelectorAll('#tv .tvr.ev')].find(r => r.querySelector('a.plnk'))), track: document.querySelector('#tv .tvtrk3 .tl3 a.plnk')?.getAttribute('href'), folded: [...document.querySelectorAll('#tv .tnf a.plnk')].map(a => a.getAttribute('href')), now: document.querySelector('#tv .tvnow .tvnr a.plnk')?.getAttribute('href'), hidden: document.querySelector('#tv .tvtrk3').getAttribute('aria-hidden') })`,
  );

  ctx.assert.ok(out.tv.track && out.tv.now, `a track’s name and the foot’s rows are links: ${JSON.stringify(out.tv)}`);
  ctx.assert.ok(out.tv.folded.length >= 5, 'the PRs with nothing in the window are links in their line');
  ctx.assert.equal(out.tv.hidden, null, 'the tracks’ names are read, their plots alone a picture');

  for (const [what, sel, want] of [
    ['a row’s chip', '#tv .tvr.ev a.plnk', out.tv.ev[0]],
    ['a track’s name', '#tv .tvtrk3 .tl3 a.plnk', out.tv.track],
    ['the folded line', '#tv .tnf a.plnk', out.tv.folded[0]],
    ['the foot', '#tv .tvnow .tvnr a.plnk', out.tv.now],
  ]) {
    await run(`window.__opened = []`);
    await click(sel);
    ctx.assert.deepEqual(await opened(), [want], `${what} opens its PR, and nothing else`);
  }

  // ---- a link's menu is a square's
  const at = await json(
    `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector('#tv .tvnow .tvnr a.plnk').getBoundingClientRect())`,
  );

  for (const type of ['mousePressed', 'mouseReleased']) {
    await ctx.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'right', clickCount: 1 });
  }

  await ctx.waitFor(`document.querySelector('#ctxm')?.open`, { what: 'the link’s menu' });
  out.menu = await json(`[...document.querySelectorAll('#ctxm button')].map(b => b.textContent)`);

  ctx.assert.ok(
    out.menu.some(text => /Open the PR/.test(text)),
    `a square’s rows: ${JSON.stringify(out.menu)}`,
  );

  return out;
}
