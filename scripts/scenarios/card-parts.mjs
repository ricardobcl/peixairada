// What a card shows (2026-10-21; every part of it, a card you click, 2026-11-03, round XXII's T2): Settings › Chat list holds one real card with
// every part on it, and a click on a part leaves it out of every card: left out is hidden by CSS (`#sessions[data-hide]`), the cards' markup the
// same, so a change redraws none. A part left out stays on that card, faint, to be clicked back. The age and the ✓ are off by default, and on keep
// themselves at rest. What this checks: the defaults; the card in the pane is the one real card, its rules a copy that goes with the pane; the PR
// matrix shown; each click hides its part on every card, no card redrawn; a stand-in of each new part hidden (every label
// beside the name one since 2026-12-18); the project's square alone, its
// name then under the title's start; same height keeps a hidden move's row, and one line gives it to the word; the age and the ✓ at rest; the
// keyboard reaches a part; the choice outlives a reload.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../lib/testserver.mjs';

const file = join(tmpDir('peix-parts-'), 'prs.json');
const face = login => ({ login, avatarUrl: `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>` });

writeFileSync(
  file,
  JSON.stringify({
    'acme/repo-a#12': {
      state: 'OPEN',
      title: 'The base',
      author: face('ana'),
      reviews: { nodes: [{ author: face('rui'), state: 'APPROVED', submittedAt: new Date().toISOString() }] },
    },
    'acme/repo-a#13': { state: 'OPEN', title: 'The follow-up', author: face('eva') },
  }),
);

export const meta = {
  server: true,
  fixture: 'auto',
  prefs: { cards: 'compact' },
  env: { GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)), FAKEGH_PRS: file, PR_TTL_MS: '300' },
};

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};
  const assert = ctx.assert;
  const card = `#slist > .card[data-id="${two.id}"]`;

  await ctx.openChat(two.id);
  await ctx.waitFor(`document.querySelector('${card} .top .tmx .mxs')`, { timeout: 15_000, what: "the card's PRs" });
  await ctx.settle();
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="list"]').click()`);
  await ctx.waitFor(`document.querySelectorAll('#cardLab .card').length === 1`, { what: 'the card in the pane' });
  await ctx.settle();

  const look = () =>
    ctx
      .evaluate(
        `JSON.stringify((c => ({
    hide: document.querySelector('#sessions').dataset.hide,
    prs: getComputedStyle(c.querySelector('.top .tmx')).display !== 'none',
    node: c === window.__card }))(document.querySelector('${card}')))`,
      )
      .then(JSON.parse);

  const flip = async part => {
    await ctx.evaluate(`document.querySelector('#cardLab [data-part="${part}"]').click()`);
    await ctx.settle();
  };

  await ctx.evaluate(`window.__card = document.querySelector('${card}')`);

  // by default all but the age and the ✓ at rest (the pin and the snooze's mark on, 2026-11-25), the parts that came
  // after a saved list too, which never names them (the square, the labels beside the name: CARD_PARTS_LATE);
  // the card in the pane has every part, and its rules are a copy that goes with the pane
  out.on = await look();
  assert.deepEqual(out.on, { hide: 'age tick', prs: true, node: true }, 'everything shown by default');

  const parts = await ctx.evaluate(
    `[...new Set([...document.querySelectorAll('#cardLab [data-part]')].map(e => e.dataset.part))].sort().join(' ')`,
  );

  assert.equal(
    parts,
    'age agent agents branch fable launcher limit live message move mute nap pin prs rounds square tab tick tickets tokens unread where', // the tokens and the limit 2026-11-29, the square 2026-12-17, the labels beside the name 2026-12-18
    'every part on it',
  );

  // the project's weight is a rule of the list's (#slist), whatever the look makes it; outside the list, a card's is 800
  out.lab = await ctx
    .evaluate(
      `JSON.stringify((c => { const weight = el => getComputedStyle(el.querySelector('.top .repo')).fontWeight;
      return { weight: weight(c), list: weight(document.querySelector('${card}')), age: [c.querySelector('[data-part="age"]').classList.contains('cpoff'), c.querySelector('[data-part="age"]').getAttribute('aria-checked'), document.querySelectorAll('#slist > .card[data-id="cardlab"]').length] }; })(document.querySelector('#cardLab .card')))`,
    )
    .then(JSON.parse);

  assert.equal(out.lab.weight, out.lab.list, "the board's rules reach it: its project weighs what the list's does");
  assert.notEqual(out.lab.weight, '800', "not a card's own weight outside the list");
  assert.deepEqual(out.lab.age, [true, 'false', 0], 'the age faint; nothing of it in the list');

  await ctx.shot(
    '1-pane',
    await ctx.evaluate(
      `(r => ({ x: r.left, y: r.top, width: r.width, height: r.height }))(document.querySelector('#settings').getBoundingClientRect())`,
    ),
  );

  // each click hides its part, the card's node kept
  await flip('prs');
  out.bare = await look();

  assert.deepEqual(
    [out.bare.hide, out.bare.prs, out.bare.node],
    ['prs age tick', false, true],
    'the PRs gone, no card redrawn',
  );

  assert.deepEqual(
    await ctx
      .evaluate(
        `JSON.stringify((e => [e.classList.contains('cpoff'), e.getAttribute('aria-checked'), +getComputedStyle(e).opacity < .5])(document.querySelector('#cardLab [data-part="prs"]')))`,
      )
      .then(JSON.parse),
    [true, 'false', true],
    'faint on the card in the pane, to be clicked back',
  );

  assert.match(
    await ctx.evaluate(`document.querySelector('#cardLabSay').textContent`),
    /Hidden: PRs\./,
    'and named under it',
  );

  // the rest by the same rule: a stand-in of each on a real card, hidden while it is left out
  const standIns = {
    tickets: ['.top', 'span', 'tprs ttks'],
    rounds: ['', 'div', 'prpips'],
    tab: ['.top', 'span', 'repo'],
    branch: ['.top', 'span', 'chip wtb'],
    launcher: ['.top', 'span', 'chip env'],
    agent: ['.top', 'span', 'chip runas'],
    mute: ['.top', 'button', 'chip cmute'],
    message: ['.top', 'span', 'chip peerin'],
    where: ['.top', 'span', 'chip elsewhere'],
    fable: ['.trow', 'span', 'fable'],
    unread: ['.trow', 'span', 'badge'],
    move: ['', 'div', 'state prmove'],
    live: ['', 'div', 'state live wake'],
  };

  for (const [part, [where, tag, cls]] of Object.entries(standIns)) {
    const shown = () =>
      ctx.evaluate(
        `(c => { const t = document.createElement('${tag}'); t.className = '${cls}'; t.textContent = 'x'; ${where ? `c.querySelector('${where}')` : 'c'}.append(t); const v = getComputedStyle(t).display; t.remove(); return v; })(document.querySelector('${card}'))`,
      );

    assert.notEqual(await shown(), 'none', `${part}: shown`);
    await flip(part);
    assert.equal(await shown(), 'none', `${part}: left out`);
    await flip(part);
  }

  // the project's square alone (2026-12-17, its own switch: prefs.cardSquare): the name stays and starts where the title
  // does, the card's node kept
  const square = () =>
    ctx
      .evaluate(
        `JSON.stringify((c => { const name = c.querySelector('.top .repo'), range = document.createRange(); range.selectNodeContents(name);
    const text = [...range.getClientRects()].filter(r => r.width).pop();
    return { square: getComputedStyle(name.querySelector('.psq')).display, name: getComputedStyle(name).display, at: Math.round(text.left - c.querySelector('.trow .title').getBoundingClientRect().left), node: c === window.__card }; })(document.querySelector('${card}')))`,
      )
      .then(JSON.parse);

  const squareOn = await square();

  assert.deepEqual(
    [squareOn.square, squareOn.name, squareOn.at > 8],
    ['block', 'flex', true],
    'the square before the name',
  );

  await flip('square');
  out.square = await square();

  assert.deepEqual(
    [out.square.square, out.square.name, out.square.at, out.square.node],
    ['none', 'flex', 0, true],
    'the square gone, the name under the title’s start, no card redrawn',
  );

  assert.match(
    await ctx.evaluate(`document.querySelector('#cardLabSay').textContent`),
    /Hidden: PRs, The project’s colour\./,
    'named under the card in the pane',
  );

  await ctx.shot(
    '2-no-square',
    await ctx.evaluate(
      `(r => ({ x: r.left, y: r.top, width: r.width, height: r.height }))(document.querySelector('${card}').getBoundingClientRect())`,
    ),
  );

  // same height holds a hidden move's row; one line gives the row to the word
  const moved = () =>
    ctx
      .evaluate(
        `JSON.stringify((c => { const was = +c.getBoundingClientRect().height.toFixed(2), slot = c.querySelector('.state.moveslot'), m = document.createElement('div'); m.className = 'state prmove'; m.innerHTML = '<b class="ymove">your move</b>'; c.classList.add('rowmove'); slot?.replaceWith(m);
    const v = { same: +c.getBoundingClientRect().height.toFixed(2) === was, display: getComputedStyle(m).display, seen: getComputedStyle(m).visibility, words: [...c.querySelectorAll('.snip')].filter(x => getComputedStyle(x).display !== 'none').length };
    m.replaceWith(slot); c.classList.remove('rowmove'); return v; })(document.querySelector('${card}')))`,
      )
      .then(JSON.parse);

  await ctx.evaluate(
    `document.querySelector('#cardsSize [data-v="2"]').click(); if (!document.querySelector('#cardsEven').checked) document.querySelector('#cardsEven').click()`,
  );

  await ctx.settle();
  await flip('move');

  assert.deepEqual(
    await moved(),
    { same: true, display: 'flex', seen: 'hidden', words: 0 },
    'same height: its row kept, empty',
  );

  await ctx.evaluate(`document.querySelector('#cardsSize [data-v="3"]').click()`);
  await ctx.settle();

  assert.deepEqual(
    await moved(),
    { same: true, display: 'none', seen: 'visible', words: 1 },
    'one line: the word has the row',
  );

  await flip('move');

  assert.deepEqual(
    await moved(),
    { same: true, display: 'flex', seen: 'visible', words: 0 },
    'one line: the move has it back',
  );

  // the age and the ✓ at rest, in one line's rows and in compact's; pointer away from the list
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });

  const rest = () =>
    ctx
      .evaluate(
        `JSON.stringify((c => [getComputedStyle(c.querySelector('.trow .time')).display, c.querySelector('.trow .time').getBoundingClientRect().width > 0, c.querySelector('.top .act').getBoundingClientRect().width])(document.querySelector('${card}')))`,
      )
      .then(JSON.parse);

  const off = await rest();

  assert.deepEqual([off[0], off[1], off[2]], ['none', false, 0], 'both only under the pointer by default');
  await flip('age');
  await flip('tick');
  const kept = await rest();

  assert.deepEqual([kept[0], kept[1], kept[2] > 0], ['block', true, true], 'both at rest');

  // the keyboard: a part takes the keys and a press flips it
  await ctx.evaluate(
    `(e => { e.focus(); e.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); })(document.querySelector('#cardLab [data-part="fable"]'))`,
  );

  await ctx.settle();

  assert.match(
    await ctx.evaluate(`document.querySelector('#sessions').dataset.hide`),
    /\bfable\b/,
    'space on a part leaves it out',
  );

  assert.equal(await ctx.evaluate(`document.activeElement?.dataset.part`), 'fable', 'the keys stay on it');
  await flip('fable');

  // the copy of the rules goes with the pane
  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="general"]').click()`);
  await ctx.settle();

  assert.equal(
    await ctx.evaluate(`!document.querySelector('#clabCss') && !document.querySelector('#cardLab .card')`),
    true,
    'gone on another pane',
  );

  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="list"]').click()`);
  await ctx.settle();

  assert.equal(
    await ctx.evaluate(`!!document.querySelector('#clabCss') && !!document.querySelector('#cardLab .card')`),
    true,
    'back on this one',
  );

  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.settle();
  assert.equal(await ctx.evaluate(`!document.querySelector('#clabCss')`), true, 'gone with the dialog');

  // a pref: the same after a reload
  const hidden = await ctx.evaluate(`document.querySelector('#sessions').dataset.hide`);

  assert.equal(hidden, 'prs square', 'the age and the ✓ kept, the PRs and the square left out');
  await ctx.reload();
  await ctx.waitFor(`!!document.querySelector('${card}')`, { what: 'the card again' });
  assert.equal(await ctx.evaluate(`document.querySelector('#sessions').dataset.hide`), hidden, 'kept across a reload');

  return out;
}
