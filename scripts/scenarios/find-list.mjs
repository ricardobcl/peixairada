// ⌘F in the list (2026-12-21). What this checks: the box goes under the list's bar when the list was clicked last, or by
// the bar's magnifier; the list narrows as you type, in its lanes and its order, a done chat and an idle one among the
// matches though their lanes are folded, and nothing slides; a word the title does not hold is said on the card's last
// line, with what held it; ↑ ↓ go round the matches, ⏎ opens one and leaves the box, and esc brings every chat back, the
// lanes folded as they were. A stream's draw keeps the match you are on.
import { appendFileSync } from 'node:fs';
import { makeFixture, replyLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { lanesShut: null, cards: 'line' } };

const HOUR = 3_600_000;
const ago = hours => new Date(Date.now() - hours * HOUR);

export default async function (ctx) {
  const out = {};

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: '/Users/test/payments', title: 'Retry declined cards', prompt: 'Go on', reply: 'Done.', at: ago(2) },
    {
      cwd: '/Users/test/payments',
      title: 'Queue depth',
      prompt: 'Does São Paulo wait for the retry worker, or not?',
      reply: 'It does.',
      at: ago(3),
    },
    { cwd: '/Users/test/payments', title: 'Old retry notes', prompt: 'Go on', reply: 'Done.', at: ago(24 * 9) },
    {
      cwd: '/Users/test/ledger',
      title: 'Ledger rows',
      prompt: 'See https://github.com/acme/retry-kit/pull/77',
      reply: 'Seen.',
      at: ago(5),
    },
    { cwd: '/Users/test/ledger', title: 'Ticked retry', prompt: 'Go on', reply: 'Done.', at: ago(6) },
  ]);

  const names = ['cards', 'queue', 'old', 'ledger', 'ticked'];
  const nameOf = Object.fromEntries(chats.map((chat, index) => [chat.id, names[index]]));

  const look = () =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const list = document.querySelector('#slist');
          return {
            rows: [...list.children].map(el => el.matches('.lane') ? 'lane:' + el.dataset.lane + (el.classList.contains('shut') ? ' folded' : '') : el.matches('.card[data-id]') ? el.dataset.id : null).filter(Boolean),
            now: list.querySelector('.card.fnow')?.dataset.id || null, count: document.querySelector('#flist .fnum')?.textContent ?? null,
            why: Object.fromEntries([...list.querySelectorAll('.card.whyd')].map(el => [el.dataset.id, el.querySelector('.fwhy').title])),
            lit: [...(CSS.highlights.get('find') || [])].map(at => at.startContainer.data.slice(at.startOffset, at.endOffset)),
            keys: !!document.activeElement.closest('#flist'), current: window.peix.state().current,
          };
        })())`,
      )
      .then(JSON.parse)
      .then(seen => ({ ...seen, rows: seen.rows.map(row => nameOf[row] || row), now: nameOf[seen.now] || seen.now }));

  const press = (key, mods = {}) =>
    ctx.evaluate(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true, ...${JSON.stringify(mods)} }))`,
    );

  await ctx.waitFor(`document.querySelectorAll('#slist > .gsep.lane').length === 2`, {
    what: 'the chats, the old one folded',
  });

  await ctx.server.post(`api/sessions/${chats[4].id}/done`, { done: true });
  await ctx.waitFor(`document.querySelector('#slist > .gsep.lane.done.shut')`, { what: 'the ticked one folded' });
  await ctx.settle();
  const before = (await look()).rows;

  // the list clicked last: ⌘F is its own
  await ctx.evaluate(
    `document.querySelector('#slist').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`,
  );

  await ctx.cmd('KeyF');
  await ctx.sleep(50);
  ctx.assert.equal((await look()).keys, true, 'the box is in the list’s column');
  ctx.assert.deepEqual((await look()).rows, before, 'nothing typed, nothing narrowed');

  const moves = await ctx.evaluate(`window.peix.motion().length`);

  await ctx.fill('#flist input', 'retry');
  await ctx.sleep(60);
  out.found = await look();

  ctx.assert.deepEqual(
    out.found.rows,
    ['lane:ready', 'cards', 'queue', 'ledger', 'lane:idle', 'old', 'lane:done', 'ticked'],
    'in their lanes and their order, folded ones too',
  );

  ctx.assert.deepEqual([out.found.count, out.found.now], ['1 of 5', 'cards']);

  // the list's own slides alone: a lane's count rolls, and the bar's fish may blurp a bubble meanwhile
  ctx.assert.deepEqual(
    (await ctx.peix('motion()')).slice(moves).filter(move => ['flip', 'enter', 'leave'].includes(move.kind)),
    [],
    'nothing slides at a letter',
  );

  ctx.assert.match(out.found.why[chats[1].id], /^You: Does São Paulo wait for the retry worker/);
  ctx.assert.match(out.found.why[chats[3].id], /^PR: retry-kit#77/);
  ctx.assert.equal(out.found.why[chats[0].id], undefined, 'its title says it');
  ctx.assert.equal(out.found.lit.length, 5, 'each lit once');
  // a head pressed meanwhile folds nothing for later
  const shut = () => ctx.evaluate(`[...(window.peix.prefs().lanesShut || [])].join()`);
  const shutWas = await shut();

  await ctx.evaluate(`document.querySelector('#slist > .gsep.lane.ready').click()`);
  ctx.assert.equal(await shut(), shutWas, 'the lane as it was');
  await ctx.settle();
  out.shot = await ctx.shot('found', { x: 0, y: 0, width: 430, height: 620, scale: 2 });

  await press('ArrowDown');
  ctx.assert.equal((await look()).now, 'queue');
  await press('ArrowUp');
  await press('ArrowUp');
  ctx.assert.equal((await look()).now, 'ticked', 'round to the last');
  await press('ArrowDown');
  await press('ArrowDown');

  // the board draws again under it: the one you are on kept
  appendFileSync(
    chats[3].file,
    `${replyLines({ id: chats[3].id, cwd: '/Users/test/ledger', text: 'A new word.', at: new Date() })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(`document.querySelector('#slist > .card').dataset.id === '${chats[3].id}'`, {
    what: 'it moved up',
  });

  await ctx.sleep(80);
  out.moved = await look();
  ctx.assert.deepEqual([out.moved.now, out.moved.count], ['queue', '3 of 5']);

  await press('Enter');
  await ctx.waitFor(`window.peix.state().current === '${chats[1].id}'`, { what: '⏎ opens it' });
  ctx.assert.equal((await look()).keys, true, 'the box keeps the keys');

  // every word has to be somewhere: a project's name and a prompt's word, accents aside
  await ctx.fill('#flist input', 'payments sao');
  await ctx.sleep(60);
  ctx.assert.deepEqual((await look()).rows, ['lane:ready', 'queue']);
  await ctx.fill('#flist input', 'nothing like it');
  await ctx.sleep(60);
  ctx.assert.equal((await look()).count, 'None');
  ctx.assert.match(await ctx.evaluate(`document.querySelector('#slist .none').textContent`), /No chat matches/);

  await press('Escape');
  await ctx.sleep(60);
  out.back = await look();
  ctx.assert.deepEqual([...out.back.rows].sort(), [...before].sort(), 'every chat back, the lanes folded as they were');
  ctx.assert.deepEqual([out.back.count, out.back.now, out.back.lit.length], [null, null, 0]);

  // the bar's magnifier, and the list put away with the box open
  await ctx.evaluate(`document.querySelector('#gbar [data-bar="find"]').click()`);
  await ctx.sleep(50);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#flist input').value`),
    'nothing like it',
    'the last word is there',
  );

  await ctx.key('KeyB');
  await ctx.sleep(50);
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('.fbox')`), false, 'the list hidden, its box with it');
  return out;
}
