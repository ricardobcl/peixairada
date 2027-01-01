// A PR's next step on a chat's surfaces (2026-12-14), on the made-up board of scripts/pr-board.mjs: the ledger chat's
// fifteen PRs are two to reply to, two to fix, one to review, two to merge, a draft and seven done. What this checks:
// home lists every PR that needs you under its chat, one row, by step, and the ones ready to merge in rows of their
// own after them, counted in nothing;
// a square wears its step's colour, the four that need you a mark; of thirteen the card draws the four most pressing
// and counts the rest, saying what they hold under the pointer (2026-12-18); the card says the most pressing in its
// step's word, a link and why, and counts the rest by step under it — a count, and the squares', opens the chat with
// the properties at that step; past eight PRs the header counts by step and draws no square, and its PR count opens the properties at
// the PRs; the properties list them a section a step, a stack one block in the section of its lowest layer with work
// for you, each row's badges saying what stands where, the done folded; a row's ⋯ has what the rows under the header
// had as buttons; Merge… types the command into the chat's zsh, unrun, and only says why where signed commits alone are
// taken or GitHub cannot be asked; a square's card leads with the step, then the
// review, the threads and what is in the merge's way, and names the chats that hold the PR, each a way there; a chat
// with few PRs keeps its squares; the timeline names a chip's repo and its step, folds the done into one chip that is
// a menu of links, draws a stack as one lane and says at its foot what is needed, a line a step; and with the
// properties put away the count unfolds the list under the header.
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { prBoard, prUrl } from '../pr-board.mjs';

const board = prBoard({ fake: true });
const down = join(tmpdir(), `peix-steps-gh-down-${process.pid}`); // while it is there, GitHub does not answer

export const meta = { ...board.meta, env: { ...board.meta.env, FAKEGH_FAIL: down } };

export default async function (ctx) {
  const { ledger, emails } = board;
  const out = {};
  const run = js => ctx.evaluate(js);
  const json = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const card = id => `#slist > .card[data-id="${id}"]`;

  const centre = sel =>
    json(
      `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`,
    );

  await ctx.waitFor(
    `(window.peix.session('${ledger.id}')?.prs || []).filter(pr => pr.step).length >= 15 && window.peix.session('${ledger.id}').prs.find(pr => pr.number === 57).review?.wait === 2 && window.peix.session('${ledger.id}').prs.find(pr => pr.number === 103).review?.wait === 2`,
    { timeout: 30_000, what: 'each PR’s step, and its threads’ second look' },
  );

  // home is drawn 300 ms after the news it draws (homeSoon)
  await ctx.waitFor(`document.querySelectorAll('#home .hlist .hsec').length >= 2`, { what: 'home’s sections' });
  await ctx.settle();

  // ---- home: every PR that needs you under its chat, in one row; the ones ready to merge after them, counted nowhere
  out.home = await json(
    `({ head: document.querySelector('#home .hhead').textContent, says: document.querySelector('#home .hsays').textContent, secs: [...document.querySelectorAll('#home .hlist .hsec')].map(s => s.textContent.trim().replace(/\\s+/g, ' ')), rows: [...document.querySelectorAll('#home .hitem')].map(r => ({ k: r.dataset.k, step: r.dataset.step, id: r.dataset.id, tags: [...r.querySelectorAll('.hw .stg')].map(t => t.textContent), links: [...r.querySelectorAll('.hw a.plnk')].map(a => a.textContent) })), fish: (f => f.dataset.tip ?? f.title)(document.querySelector('#rail [data-place="home"]')), title: document.title })`,
  );

  ctx.assert.deepEqual(out.home.secs, ['PRs that need you 5', 'Ready to merge 2'], 'two sections, the PRs counted');

  ctx.assert.deepEqual(
    out.home.rows,
    [
      {
        k: 'move',
        step: 'reply',
        id: ledger.id,
        tags: ['Reply', 'Fix', 'Review'],
        links: ['billing-web#57', 'billing-api#103', 'billing-api#108', 'billing-api#104', 'infra#91'],
      },
      { k: 'merge', step: 'merge', id: ledger.id, tags: ['Merge'], links: ['sdk#12', 'billing-api#102'] },
    ],
    'one row for the five that need you, by step, each a link; one for the two that are ready',
  );

  ctx.assert.equal(out.home.says, '5 PRs need you and 2 PRs are ready to merge. Nothing is at work.');
  ctx.assert.equal(out.home.head, '1 thing wants you', 'the ready ones are said, not counted');

  ctx.assert.ok(
    /^Home — \d+ wants? you · ⌥⌘0$/.test(out.home.fish) && !/^\(\d/.test(out.home.title),
    `home's fish says what wants you, no count in the title: ${out.home.fish} / ${out.home.title}`,
  );

  await ctx.shot('home');

  // ---- the squares: the four most pressing in their step's colour and mark, the rest counted
  out.squares = await json(
    `[...document.querySelectorAll(${JSON.stringify(`${card(ledger.id)} .tmx .mxs`)})].map(s => [s.dataset.url.split('/').slice(-3).join('/').replace('/pull/', '#'), s.dataset.step, getComputedStyle(s).backgroundColor, !!s.querySelector('.mxk')])`,
  );

  ctx.assert.deepEqual(
    out.squares.map(([label, step]) => [label, step]),
    [
      ['billing-web#57', 'reply'],
      ['billing-api#103', 'reply'],
      ['billing-api#108', 'fix'],
      ['billing-api#104', 'fix'],
    ],
    'thirteen PRs: four squares, the most pressing, in home’s order',
  );

  ctx.assert.equal(out.squares[0][2], out.squares[1][2], 'the two to reply to alike');
  ctx.assert.notEqual(out.squares[1][2], out.squares[2][2], 'a fix another colour');

  ctx.assert.ok(
    out.squares.every(square => square[3]),
    'each needs you, each wears a mark',
  );

  out.more = await json(
    `(b => b && { text: b.firstChild.textContent, step: b.dataset.step, says: b.dataset.tip ?? b.title, number: !!b.closest('.tmx').querySelector('.mxn') })(document.querySelector(${JSON.stringify(`${card(ledger.id)} .tmx .mxmore`)}))`,
  );

  ctx.assert.deepEqual(
    out.more,
    {
      text: '+9',
      step: 'review',
      says: '9 more PRs — 1 to review, 2 to merge, 1 draft, 5 done\nclick: list them',
      number: false,
    },
    'the nine others counted, what they hold under the pointer; no number on a card of many',
  );

  // ---- the card: the most pressing in its step's word, the rest counted
  out.card = await json(
    `(c => ({ step: c.querySelector('.state.prmove')?.dataset.step, tag: c.querySelector('.state.prmove .ymove')?.textContent.trim(), q: c.querySelector('.state.prmove .q')?.textContent, link: c.querySelector('.state.prmove .q a.plnk')?.getAttribute('href'), counts: [...c.querySelectorAll('.prpips .stc')].map(b => b.textContent.trim()) }))(document.querySelector(${JSON.stringify(card(ledger.id))}))`,
  );

  ctx.assert.deepEqual([out.card.step, out.card.tag], ['reply', 'reply'], 'its line says the step');
  ctx.assert.equal(out.card.link, prUrl('billing-web', 57), 'of the newest of the PRs to reply to');
  ctx.assert.match(out.card.q, /^#57 · 1 comment from joel · 2 threads wait on you$/, 'and why');
  ctx.assert.deepEqual(out.card.counts, ['2 reply', '2 fix', '1 review', '2 merge'], 'the counts under it, by step');

  ctx.assert.equal(
    await run(`document.querySelector(${JSON.stringify(card(emails.id))} + ' .state.prmove') === null`),
    true,
    'a chat none of whose PRs needs you has no such line',
  );

  await ctx.shot('cards');

  // ---- a count opens the chat, with the properties at that step
  await run(
    `[...document.querySelectorAll(${JSON.stringify(`${card(ledger.id)} .prpips .stc`)})].find(b => b.dataset.step === 'fix').click()`,
  );

  await ctx.waitFor(
    `window.peix.state().current === '${ledger.id}' && !!document.querySelector('#props .gpsec[data-sec="fix"].lit')`,
    { what: 'the chat open, the properties lit at Fix' },
  );

  // ---- the squares' count does the same, at the step of the first it holds
  await run(`document.querySelector('#props .gpsec.lit')?.classList.remove('lit')`);
  await run(`document.querySelector(${JSON.stringify(`${card(ledger.id)} .tmx .mxmore`)}).click()`);

  await ctx.waitFor(`!!document.querySelector('#props .gpsec[data-sec="review"].lit')`, {
    what: 'the properties lit at Review',
  });

  // ---- the header: counts by step, no square
  out.head = await json(
    `({ counts: [...document.querySelectorAll('#shead .hsteps .stc')].map(b => [b.dataset.step, b.querySelector('b').textContent]), squares: document.querySelectorAll('#shead .tmx .mxs').length, chip: !!document.querySelector('#shead .hmove'), title: document.querySelector('#shead h2 .t').textContent })`,
  );

  ctx.assert.deepEqual(
    out.head.counts,
    [
      ['reply', '2'],
      ['fix', '2'],
      ['review', '1'],
      ['merge', '2'],
    ],
    'fifteen PRs: the header counts them by step',
  );

  ctx.assert.deepEqual(
    [out.head.squares, out.head.chip],
    [0, false],
    'and draws no square, nor a chip the counts already say',
  );

  ctx.assert.equal(out.head.title, 'Split the ledger out of billing', 'the chat’s own title: none of fifteen names it');

  // ---- the properties: a section a step
  out.props = await json(
    `({ secs: [...document.querySelectorAll('#props .gpsec')].map(s => [s.dataset.sec, s.querySelector('i').textContent]), stack: [...document.querySelectorAll('#props .gpstk .gprow.lay')].map(r => [r.dataset.url.split('/').pop(), r.dataset.step, r.classList.contains('now')]), stackIn: document.querySelector('#props .gpstk')?.dataset.step, rows: Object.fromEntries([...document.querySelectorAll('#props .gprow:not(.lay)')].map(r => [r.dataset.url.split('/').slice(-3).join('/').replace('/pull/', '#'), [...r.querySelectorAll('.bdg')].map(b => b.textContent)])), done: document.querySelector('#props .gpfold i')?.textContent, merge: [...document.querySelectorAll('#props .gpmerge')].map(b => b.dataset.merge.split('/').slice(-3).join('/').replace('/pull/', '#')), wide: document.querySelector('#props').scrollWidth - document.querySelector('#props').clientWidth })`,
  );

  // however many people a badge names, it stays in the column (2026-12-26): put back once measured
  out.crowd = await json(
    `(badge => { const props = document.querySelector('#props'), words = badge.textContent; badge.textContent = 'asked · joana-ferreira, miguelsantos, pedro-almeida, ana-costa'; const said = { over: props.scrollWidth - props.clientWidth, wraps: badge.getBoundingClientRect().height > 24, boxes: badge.getClientRects().length }; badge.textContent = words; return said; })(document.querySelector('#props .bdg'))`,
  );

  ctx.assert.deepEqual(out.crowd, { over: 0, wraps: true, boxes: 1 }, 'a badge with four people takes a second line');

  ctx.assert.deepEqual(
    out.props.secs,
    [
      ['reply', '2'],
      ['fix', '1'],
      ['review', '1'],
      ['merge', '1'],
    ],
    'a section a step, a stack one row of its own',
  );

  ctx.assert.deepEqual(
    out.props.stack,
    [
      ['102', 'merge', false],
      ['103', 'reply', true],
      ['104', 'fix', false],
      ['105', 'draft', false],
    ],
    'the stack’s layers, base first; the lowest with work for you is where it waits',
  );

  ctx.assert.equal(out.props.stackIn, 'reply', 'so the stack sits under Reply');

  ctx.assert.deepEqual(
    out.props.rows['billing-web#57'],
    ['1 comment from joel', '2 threads wait on you', '✓ CI'],
    'why it is a reply, then its checks',
  );

  ctx.assert.deepEqual(out.props.rows['billing-api#108'], ['× CI', 'approved · joel'], 'what is to fix first');

  ctx.assert.deepEqual(
    out.props.rows['infra#91'],
    ['pushed since your review', 'changes · you', '1 answered', '✓ CI'],
    'your own verdict said as yours',
  );

  ctx.assert.deepEqual(out.props.rows['sdk#12'], ['approved · priya', '✓ CI']);
  ctx.assert.deepEqual(out.props.merge.sort(), ['billing-api#102', 'sdk#12'], 'Merge… on the two that are ready');
  ctx.assert.equal(out.props.done, '7', 'the seven done folded');
  ctx.assert.equal(out.props.wide, 0, 'and nothing wider than the column');
  await ctx.shot('properties');

  await run(`document.querySelector('#props .gpfold').click()`);

  await ctx.waitFor(`document.querySelectorAll('#props .gprow[data-step="done"]').length === 7`, {
    what: 'the done unfolded',
  });

  // a colour a step, the properties' squares wearing the card's
  out.colours = await json(
    `Object.fromEntries(['reply', 'fix', 'review', 'merge', 'done'].map(step => [step, getComputedStyle(document.querySelector('#props .gprow:not(.far) .gpsq[data-step="' + step + '"]')).backgroundColor]))`,
  );

  ctx.assert.equal(new Set(Object.values(out.colours)).size, 5, `a colour a step: ${JSON.stringify(out.colours)}`);
  ctx.assert.equal(out.colours.reply, out.squares[0][2], 'the card’s reply colour');

  await run(`document.querySelector('#props .gpfold').click()`);

  await ctx.waitFor(`document.querySelectorAll('#props .gprow[data-step="done"]').length === 0`, {
    what: 'and folded again',
  });

  // ---- a row's ⋯: what the rows under the header had as buttons
  await run(`document.querySelector('#props .gprow[data-url$="/billing-web/pull/57"] .gpdo').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm')?.open`, { what: 'the row’s menu' });
  out.menu = await json(`[...document.querySelectorAll('#ctxm button')].map(b => b.firstChild.textContent)`);

  for (const want of [
    'Open the PR',
    'Its timeline',
    'Its diff',
    'Let this round go',
    'Ask Claude about it',
    'Take it off this chat',
  ]) {
    ctx.assert.ok(
      out.menu.some(text => text.startsWith(want)),
      `${want}: ${JSON.stringify(out.menu)}`,
    );
  }

  await run(`document.querySelector('#ctxm').close()`);

  // ---- the header's PR count: the properties at the PRs, not a second list
  await run(`document.querySelector('#prToggle').click()`);
  await ctx.waitFor(`!!document.querySelector('#props h3.lit')`, { what: 'the properties lit at the PRs' });

  ctx.assert.equal(
    await run(`document.querySelector('#prlist').hidden`),
    true,
    'the list under the header stays folded',
  );

  // ---- a square's card: the step, the review, the threads, the merge, the chats
  // the pointer on the card brings its buttons, which move the squares: on the card first, then on the square
  const sq103 = `${card(ledger.id)} .tmx .mxs[data-url$="/billing-api/pull/103"]`;

  for (let step = 0; step < 2; step++) {
    await ctx.settle();
    const at103 = await centre(sq103);

    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at103.x, y: at103.y });
  }

  await ctx.waitFor(
    `!!document.querySelector('#mxtip.on .mtm.step') && document.querySelector('#mxtip .mtt b').textContent === '#103'`,
    { what: 'the square’s card' },
  );

  await ctx.settle();

  out.tip = await json(
    `(t => ({ step: t.querySelector('.mtm.step').dataset.step, why: t.querySelector('.mtm.step span').textContent, lines: [...t.querySelectorAll('.mtv')].map(l => l.textContent), x: t.querySelector('.mtx').textContent, chats: [...t.querySelectorAll('.mtchat')].map(b => [b.textContent, b.classList.contains('far')]) }))(document.querySelector('#mxtip'))`,
  );

  ctx.assert.deepEqual(
    [out.tip.step, out.tip.why],
    ['reply', '1 comment from mara · 2 threads wait on you'],
    'its step leads, and why',
  );

  ctx.assert.deepEqual(
    out.tip.lines,
    ['changes asked by mara', '5 threads · 2 wait on you · 1 answered · 2 resolved'],
    'then the review and the threads',
  );

  ctx.assert.match(
    out.tip.x,
    /checks passed.*blocked.*2 of 4 in a stack/,
    `its checks, what is in the merge’s way, its place: ${out.tip.x}`,
  );

  ctx.assert.deepEqual(
    out.tip.chats,
    [['Email the invoice when issued', true]],
    'and the other chat that holds it, which only names it',
  );

  await ctx.shot('square');

  // the card is the pointer's: a chat on it is a way there
  const chatAt = await centre('#mxtip .mtchat');

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: chatAt.x, y: chatAt.y });
  await ctx.sleep(300);

  ctx.assert.equal(
    await run(`document.querySelector('#mxtip').classList.contains('on')`),
    true,
    'the card stays under the pointer',
  );

  await run(`document.querySelector('#mxtip .mtchat').click()`);
  await ctx.waitFor(`window.peix.state().current === '${emails.id}'`, { what: 'the chat named on the card, opened' });
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 700 });

  // ---- a chat with few PRs keeps its squares; the ones it only names say where they live
  out.few = await json(
    `({ squares: document.querySelectorAll('#shead .tmx .mxs').length, counts: document.querySelectorAll('#shead .hsteps').length, secs: [...document.querySelectorAll('#props .gpsec')].map(s => [s.dataset.sec, s.querySelector('i').textContent]), homes: [...document.querySelectorAll('#props .gprow.far .gphome')].map(b => b.textContent) })`,
  );

  ctx.assert.deepEqual([out.few.squares, out.few.counts], [3, 0], 'three PRs: their squares, no counts');

  ctx.assert.deepEqual(
    out.few.secs,
    [
      ['wait', '1'],
      ['far', '2'],
    ],
    'its own waiting, then the two it only names',
  );

  ctx.assert.deepEqual(
    out.few.homes,
    ['Split the ledger out of billing', 'Split the ledger out of billing'],
    'each with the chat it lives on',
  );

  // ---- Merge… types the command into the chat's zsh, unrun — never where only signed commits are taken, nor where GitHub
  // cannot be asked: said at the button, and no zsh comes up
  await ctx.openChat(ledger.id);

  await ctx.waitFor(`!!document.querySelector('#props .gpmerge[data-merge$="/sdk/pull/12"]')`, {
    what: 'the ledger chat’s properties',
  });

  const pressMerge = () => run(`document.querySelector('#props .gpmerge[data-merge$="/sdk/pull/12"]').click()`);
  const noted = () => run(`document.querySelector('.note')?.textContent || ''`);
  const shells = () => run(`window.peix.state().tabs.filter(key => key.startsWith('shell:')).length`);

  board.write(prs => (prs['acme/sdk#12'].look = { signed: 'file' }));
  await pressMerge();
  await ctx.waitFor(`document.querySelector('.note.err')`, { what: 'why it is not typed' });

  ctx.assert.match(
    await noted(),
    /^main takes only signed commits, and a merge on GitHub would not carry your signature\. Merge it from your (Mac|computer), signed\.$/,
  );

  await ctx.shot('merge-signed');
  board.write(prs => delete prs['acme/sdk#12'].look);
  await run(`document.querySelector('.note').remove()`);
  writeFileSync(down, 'HTTP 502: Bad Gateway');
  await pressMerge();
  await ctx.waitFor(`document.querySelector('.note.err')`, { what: 'that GitHub could not be asked' });
  rmSync(down);
  ctx.assert.match(await noted(), /^Whether its base takes only signed commits could not be read: .*502/);
  ctx.assert.equal(await shells(), 0, 'nothing typed either time');
  await pressMerge();

  await ctx.waitFor(
    `window.peix.state().tabs.some(k => k.startsWith('shell:')) && [0, 1].some(g => (window.peix.screen(g) || []).join('').replace(/\\s/g, '').includes('ghprmerge${prUrl('sdk', 12)}'))`,
    { timeout: 25_000, what: 'gh pr merge typed in the zsh' },
  );

  ctx.assert.equal(
    await run(`window.peix.session('${ledger.id}').prs.find(pr => pr.number === 12).state`),
    'open',
    'typed, not run: the PR is as it was',
  );

  // ---- the timeline (⌥⌘J): a chip names its repo, since the chat's PRs span four, and says its step; the seven done
  // are one chip, a menu of links; a lane a stack or a loose PR; the foot a line a step
  await ctx.key('KeyJ');

  await ctx.waitFor(
    `!document.querySelector('#tv').hidden && document.querySelectorAll('#tv .tvnow .tvnr.step').length === 4 && document.querySelectorAll('#tv .tvtrk3 .tk3[data-row]:not([hidden])').length > 1`,
    { what: 'the timeline, its tracks placed and its foot' },
  );

  await ctx.settle();

  out.tv = await json(
    `({ chips: [...document.querySelectorAll('#tv .tvc[data-url]')].map(c => c.textContent.trim()).sort(), quiet: document.querySelector('#tv .tvc[data-k="more"]')?.textContent.trim(), tracks: [...document.querySelectorAll('#tv .tvtrk3 .tk3[data-row]')].filter(r => !r.hidden).map(r => r.querySelector('.tl3').textContent), gone: document.querySelector('#tv .tnf').textContent, now: [...document.querySelectorAll('#tv .tvnow .tvnr.step')].map(r => [r.dataset.step, [...r.querySelectorAll('a.plnk')].map(a => a.textContent).sort(), r.querySelectorAll('.tvgo').length]), wide: document.querySelector('#tv').scrollWidth - document.querySelector('#tv').clientWidth })`,
  );

  ctx.assert.deepEqual(
    out.tv.chips,
    [
      'billing-api#102merge',
      'billing-api#103reply',
      'billing-api#104fix',
      'billing-api#105draft',
      'billing-api#108fix',
      'billing-web#57reply',
      'infra#91review',
      'sdk#12merge',
    ],
    'a chip for each PR still open, with its repo and its step',
  );

  ctx.assert.equal(out.tv.quiet, '7 quiet', 'the seven done in one');

  ctx.assert.deepEqual(
    out.tv.tracks,
    ['Chat', 'billing-api#102–#105', 'billing-api#108', 'billing-web#57', 'infra#91'],
    'the stack one lane, base to top; the loose PRs one each',
  );

  ctx.assert.match(out.tv.gone, /^sdk#12 — nothing in the last \d+ h$/, 'the one with nothing in the window, named');

  ctx.assert.deepEqual(
    out.tv.now,
    [
      ['reply', ['billing-api#103', 'billing-web#57'], 2],
      ['fix', ['billing-api#104', 'billing-api#108'], 0],
      ['review', ['infra#91'], 1],
      ['merge', ['billing-api#102', 'sdk#12'], 0],
    ],
    'the foot: a line a step, its PRs links; a way to the move where a move opened it',
  );

  ctx.assert.equal(out.tv.wide, 0, 'and the tab no wider for the longer names');
  await ctx.shot('timeline');
  await run(`document.querySelector('#tv .tvc[data-k="more"]').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm')?.open`, { what: 'the quiet PRs’ menu' });

  out.quiet = await json(`[...document.querySelectorAll('#ctxm button')].map(b => b.firstChild.textContent)`);
  ctx.assert.equal(out.quiet.length, 7, `each a row: ${JSON.stringify(out.quiet)}`);

  ctx.assert.ok(
    out.quiet.some(text => text.startsWith('billing-api#101 ')),
    'named as the chips are',
  );

  await run(`window.open = url => { (window.__opened ||= []).push(url); return null; }`);

  await run(
    `[...document.querySelectorAll('#ctxm button')].find(b => b.firstChild.textContent.startsWith('billing-api#101 ')).click()`,
  );

  await ctx.waitFor(`(window.__opened || []).includes(${JSON.stringify(prUrl('billing-api', 101))})`, {
    what: 'a row of it opening its PR',
  });

  // ---- the properties put away: the count unfolds the list under the header
  await run(`document.querySelector('#propsBtn').click()`);
  await ctx.waitFor(`!document.querySelector('#props').classList.contains('show')`, { what: 'the properties away' });
  await run(`document.querySelector('#prToggle').click()`);

  await ctx.waitFor(
    `!document.querySelector('#prlist').hidden && document.querySelectorAll('#prlist .prrow').length >= 8`,
    { what: 'the list under the header' },
  );

  out.rows = await json(`[...document.querySelectorAll('#prlist .prrow .why')].map(w => w.textContent).slice(0, 3)`);

  ctx.assert.ok(
    out.rows.every(text => /^(reply|fix|review|merge) · /.test(text)),
    `its rows say the step too: ${JSON.stringify(out.rows)}`,
  );

  return out;
}
