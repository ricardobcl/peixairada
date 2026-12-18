// Merged and closed PRs off the squares (2026-12-07; matrixPrs, Settings › Chat list's Merged and closed PRs). GitHub
// is the fake gh. Two chats: one kept for someone's reviews — an open PR, three merged days ago, one closed two days ago
// and one merged an hour ago —, and one whose two PRs both merged days ago. What this checks: by default a merged or
// closed PR leaves the card's and the header's squares a day after GitHub last updated it, the one merged an hour ago
// staying; the header's PR list keeps the rest after its other rows, folded under a row that counts them, opened and
// folded again by a click, newest first; a chat left with no square keeps its newest; the git mark still counts every
// PR. *At once*, only the open one is a square; *kept*, every one, and no fold.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const dir = tmpDir('peix-gone-');
const file = join(dir, 'prs.json');
const ago = min => new Date(Date.now() - min * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');
const HOUR = 60;
const DAY = 24 * HOUR;

const pr = (state, title, updated) => ({
  state,
  title,
  isDraft: false,
  baseRefName: 'main',
  headRefName: title.toLowerCase().replace(/\W+/g, '-'),
  createdAt: ago(updated + 5 * DAY),
  updatedAt: ago(updated),
});

writeFileSync(
  file,
  JSON.stringify({
    'acme/app#1': pr('OPEN', 'Still open', 10),
    'acme/app#2': pr('MERGED', 'Merged three days ago', 3 * DAY),
    'acme/app#3': pr('MERGED', 'Merged four days ago', 4 * DAY),
    'acme/app#4': pr('MERGED', 'Merged five days ago', 5 * DAY),
    'acme/app#5': pr('CLOSED', 'Closed two days ago', 2 * DAY),
    'acme/app#6': pr('MERGED', 'Merged an hour ago', HOUR),
    'acme/app#7': pr('MERGED', 'Done long ago', 6 * DAY),
    'acme/app#8': pr('MERGED', 'Done a while ago', 2 * DAY),
  }),
);

export const meta = {
  server: true,
  fixture: 'auto',
  prefs: { sessionsWidth: 380, prsOpen: true },
  env: {
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: file,
    FAKEGH_VIEWER: 'me',
  },
};

const pull = number => `https://github.com/acme/app/pull/${number}`;

export default async function (ctx) {
  const out = {};
  const assert = ctx.assert;
  const cwd = join(dir, 'gone-repo');
  const now = Date.now();

  const {
    chats: [reviews, done],
  } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'Reviews for Ana',
      prompt: `review ${[1, 2, 3, 4, 5, 6].map(pull).join(' ')}`,
      reply: 'reviewed',
      at: new Date(now - 60_000),
    },
    { cwd, title: 'Finished work', prompt: `${pull(7)} and ${pull(8)}`, reply: 'both in', at: new Date(now - 120_000) },
  ]);

  // what the card, the header and its list show of a chat's PRs
  const look = id =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const card = document.querySelector('#slist > .card[data-id="${id}"]');
          const nums = els => [...els].map(e => +e.dataset.url.split('/').pop());
          const head = document.querySelector('#shead[data-sid="${id}"]');
          const gh = document.querySelector('#prGone');
          return {
            card: nums(card?.querySelectorAll('.tmx .mxs') || []),
            more: card?.querySelector('.tmx .mxmore')?.firstChild.textContent ?? null,
            head: head ? nums(head.querySelectorAll(':scope > .tmx .mxs[data-url]')) : null,
            rows: nums(document.querySelectorAll('#prScroll > .prline .prrow')),
            gone: nums(document.querySelectorAll('#prGoneRows .prrow')),
            fold: gh ? { text: gh.textContent, open: gh.getAttribute('aria-expanded'), hidden: document.querySelector('#prGoneRows').hidden } : null,
            mark: document.querySelector('#prToggle .rn')?.textContent ?? null,
          };
        })())`,
      )
      .then(JSON.parse);

  const open = async (session, squares) => {
    await ctx.waitFor(`!!window.peix.session(${JSON.stringify(session.id)})`, { what: 'the chat on the board' });
    await ctx.openChat(session.id);

    await ctx.waitFor(
      `document.querySelectorAll('#shead > .tmx .mxs[data-url]').length === ${squares} && window.peix.session(${JSON.stringify(session.id)}).prs.every(p => p.state)`,
      { timeout: 20_000, what: `${squares} squares in the header, every PR answered` },
    );

    await ctx.settle();
  };

  const pick = async value => {
    await ctx.evaluate(
      `(s => { s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#prsSettle'))`,
    );

    await ctx.settle();
  };

  // a day on, the default: the open one and the one merged an hour ago
  assert.equal(await ctx.evaluate(`document.querySelector('#prsSettle').value`), 'day', 'a day on, by default');
  await open(reviews, 2);
  out.day = await look(reviews.id);

  assert.deepEqual(
    [out.day.card.sort(), out.day.head.sort(), out.day.rows.sort()],
    [
      [1, 6],
      [1, 6],
      [1, 6],
    ],
    `the open one and the one merged within a day, on the card, in the header and the list's rows: ${JSON.stringify(out.day)}`,
  );

  assert.deepEqual(out.day.gone, [5, 2, 3, 4], 'the rest after them, newest first');
  assert.deepEqual([out.day.fold?.hidden, out.day.fold?.open], [true, 'false'], 'folded');
  assert.match(out.day.fold.text, /Merged and closed\s*4/, 'the fold counts them');
  assert.equal(out.day.mark, '6', 'the git mark counts every PR');
  await ctx.shot('1-folded');

  await ctx.evaluate(`document.querySelector('#prGone').click()`);
  await ctx.settle();
  out.opened = await look(reviews.id);
  assert.deepEqual([out.opened.fold.hidden, out.opened.fold.open], [false, 'true'], 'a click opens it');

  out.seen = await ctx.evaluate(
    `[...document.querySelectorAll('#prGoneRows .prrow')].every(e => e.getBoundingClientRect().height > 0)`,
  );

  assert.ok(out.seen, 'its rows drawn');
  await ctx.shot('2-open');
  await ctx.evaluate(`document.querySelector('#prGone').click()`);
  await ctx.settle();
  assert.equal((await look(reviews.id)).fold.hidden, true, 'and again folds it');

  // the pointer at rest on the card: its squares' PRs, the rest counted
  const at = await ctx.evaluate(
    `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector('#slist > .card[data-id="${reviews.id}"] .title').getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
  await ctx.waitFor(`document.querySelector('#rpop.on .rpr.mx')`, { what: 'the PRs with the pointer at rest' });

  out.rpop = await ctx
    .evaluate(
      `JSON.stringify({ rows: [...document.querySelectorAll('#rpop .rpr.mx .pchip')].map(e => e.textContent).sort(), more: document.querySelector('#rpop .rmore')?.textContent })`,
    )
    .then(JSON.parse);

  assert.deepEqual(out.rpop.rows, ['#1', '#6'], `the squares' PRs at rest: ${JSON.stringify(out.rpop)}`);
  assert.match(out.rpop.more || '', /^\+4 merged or closed — /, 'the rest counted');
  await ctx.shot('3-rest');
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 600 });

  // a chat whose every PR merged days ago keeps its newest
  await open(done, 1);
  out.done = await look(done.id);

  assert.deepEqual(
    [out.done.card, out.done.head, out.done.rows, out.done.gone],
    [[8], [8], [8], [7]],
    `the newest kept, the other folded: ${JSON.stringify(out.done)}`,
  );

  // at once: only the open one; the finished chat still its newest
  await pick('now');
  out.doneNow = await look(done.id);
  assert.deepEqual(out.doneNow.card, [8], 'a chat left with none keeps its newest, at once too');
  await open(reviews, 1);
  out.now = await look(reviews.id);

  assert.deepEqual(
    [out.now.card, out.now.head, out.now.rows, out.now.gone.sort()],
    [[1], [1], [1], [2, 3, 4, 5, 6]],
    `at once: the open one alone: ${JSON.stringify(out.now)}`,
  );

  // kept: every one, no fold
  await pick('never');
  await ctx.waitFor(`document.querySelectorAll('#shead > .tmx .mxs[data-url]').length === 6`, { what: 'six squares' });
  out.never = await look(reviews.id);

  assert.deepEqual(
    [out.never.card.length, out.never.more, out.never.rows.length, out.never.fold],
    [4, '+2', 6, null],
    'kept: every one, four squares on the card and the rest counted',
  );

  out.say = await ctx.evaluate(`document.querySelector('#prsSettleSay').textContent`);
  assert.match(out.say, /keeps its square/, 'the pick says what it does');
  await pick('day');
  return out;
}
