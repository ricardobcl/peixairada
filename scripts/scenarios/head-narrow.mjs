// What gives way when the header's row is short (2026-12-14, the user's order). A chat with a PR at your move — ana
// pushed since your review —, its column narrowed step by step. What this checks, the properties beside the chat (they
// say the reason): first the move's reason folds, whole, the tag and the PR kept; then Done's word; then ＋ and the
// layout, which become rows of ···; only then does the move's line go; at every width the row is one line and Done,
// ··· and the properties' switch are on it. With the properties away the reason is the header's alone: it is never
// folded, only cut, as before, and Done's word and ＋ and the layout give way after it. Folded, ··· has ＋'s and the
// layout's rows. A 1000 px column keeps every control whole. The PR's number is there once at every width (2026-12-31): in
// the move's line, and before the squares only once that line has gone.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-gh-');
const file = join(dir, 'prs.json');
const ago = min => new Date(Date.now() - min * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');
const user = login => ({ login, __typename: 'User' });

const commit = (at, login) => ({
  __typename: 'PullRequestCommit',
  commit: { committedDate: at, author: { user: { login } } },
});

writeFileSync(
  file,
  JSON.stringify({
    'acme/repo-a#12': {
      state: 'OPEN',
      title: 'Base of the follow-up',
      createdAt: ago(300),
      headRefOid: 'B',
      author: user('ana'),
      viewerLatestReview: { submittedAt: ago(60), commit: { oid: 'A' } },
      reviewRequests: { nodes: [] },
      reviews: { nodes: [{ author: user('me'), state: 'CHANGES_REQUESTED', submittedAt: ago(60) }] },
      comments: { nodes: [] },
      pushes: { nodes: [commit(ago(120), 'ana'), commit(ago(5), 'ana')] },
      asks: { nodes: [] },
    },
    'acme/repo-a#13': { state: 'OPEN', title: 'The follow-up', author: user('ana') },
  }),
);

export const meta = {
  server: true,
  fixture: 'auto',
  env: {
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: file,
    FAKEGH_VIEWER: 'me',
    PR_WATCH_MS: '500',
  },
};

const READ = `JSON.stringify((() => {
  const h = document.querySelector('#shead'), h2 = h.querySelector('h2').getBoundingClientRect(), shown = el => !!el && el.getClientRects().length > 0;
  const mid = el => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; }, q = h.querySelector('.hmove .q');
  return { chat: Math.round(document.querySelector('#chat').getBoundingClientRect().width),
    why: shown(h.querySelector('.hmove .hwhy')), cut: !!q && shown(q) && q.scrollWidth > q.clientWidth + 1, move: shown(h.querySelector('.hmove')), number: (el => shown(el) && getComputedStyle(el).position !== 'absolute')(h.querySelector('.mxt')),
    whole: (link => !shown(link) || link.getBoundingClientRect().right <= q.getBoundingClientRect().right + 1)(q?.querySelector('a')),
    past: Math.max(...[...h.children].filter(shown).map(el => Math.round(el.getBoundingClientRect().right - h.getBoundingClientRect().right))),
    word: shown(h.querySelector('#doneBtn .hw')), plus: shown(h.querySelector('#plusBtn')), lay: shown(h.querySelector('#layoutBtn')),
    always: ['#doneBtn', '#moreBtn', '#propsBtn'].every(sel => shown(h.querySelector(sel))),
    oneLine: [...h.querySelectorAll(':scope > button')].filter(shown).every(el => Math.abs(mid(el) - (h2.top + h2.bottom) / 2) < 6) };
})())`;

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};

  await ctx.openChat(two.id);

  await ctx.waitFor(`!!document.querySelector('#shead .hmove .hwhy')`, {
    timeout: 15_000,
    what: 'the move, with its reason',
  });

  // the column narrowed by widening the list, whatever stands beside it (the rail, the properties)
  const sweep = async () => {
    const seen = [];

    for (const chatW of [...Array.from({ length: 21 }, (_, step) => 1000 - 30 * step), 387, 347, 327]) {
      await ctx.evaluate(
        `(list => Object.assign(list.style, { width: (list.getBoundingClientRect().width + document.querySelector('#chat').getBoundingClientRect().width - ${chatW}) + 'px', maxWidth: 'none' }))(document.querySelector('#sessions'))`,
      );

      await ctx.settle();
      seen.push(await ctx.evaluate(READ).then(JSON.parse));
    }

    return seen;
  };

  const first = (seen, test) => seen.find(test)?.chat ?? 0; // the widest column where it holds

  out.beside = await sweep();

  ctx.assert.ok(
    out.beside.every(row => row.oneLine && row.always),
    `one line, the controls on it: ${JSON.stringify(out.beside)}`,
  );

  ctx.assert.ok(
    out.beside.every(row => row.number === !row.move && row.whole && row.past <= 0),
    `the number once and whole, and nothing past the row's end: ${JSON.stringify(out.beside)}`,
  );

  out.besideOrder = {
    why: first(out.beside, row => row.move && !row.why),
    word: first(out.beside, row => !row.word),
    ctls: first(out.beside, row => !row.plus && !row.lay),
    move: first(out.beside, row => !row.move),
  };

  ctx.assert.ok(
    out.besideOrder.why > out.besideOrder.word &&
      out.besideOrder.word >= out.besideOrder.ctls &&
      out.besideOrder.ctls > out.besideOrder.move,
    `beside the properties: the reason, Done's word, ＋ and the layout, then the line: ${JSON.stringify(out.besideOrder)}`,
  );

  ctx.assert.ok(
    out.beside.every(row => !row.cut || !row.why),
    'the reason folds whole, never cut, while the properties say it',
  );

  // folded: ··· has ＋'s and the layout's rows, and the layout's opens its picker under ···
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);
  await ctx.waitFor(`document.querySelector('#hmenu').open`, { what: '···' });

  out.rows = await ctx.evaluate(
    `['#plusRow', '#layRow'].map(sel => document.querySelector(sel)?.getClientRects().length > 0)`,
  );

  ctx.assert.deepEqual(out.rows, [true, true], '···: A new tab… and Layout…');
  await ctx.shot('1-folded-menu', { x: 1000, y: 0, width: 700, height: 360 });
  await ctx.evaluate(`document.querySelector('#layRow').click()`);

  await ctx.waitFor(
    `document.querySelector('#ctxm').open && document.querySelector('#ctxm').dataset.from === 'layout'`,
    {
      what: 'the layout picker',
    },
  );

  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  // the properties away: the reason is the header's alone, cut as before, and the controls give way after it
  await ctx.evaluate(`document.querySelector('#propsBtn').click()`);
  await ctx.settle();
  out.alone = await sweep();

  ctx.assert.ok(
    out.alone.every(row => row.oneLine && row.always),
    `one line: ${JSON.stringify(out.alone)}`,
  );

  ctx.assert.ok(
    out.alone.every(row => row.why || !row.move),
    'the reason never folds while it is the header’s alone',
  );

  out.aloneOrder = {
    word: first(out.alone, row => !row.word),
    ctls: first(out.alone, row => !row.plus && !row.lay),
    cut: first(out.alone, row => row.cut),
  };

  ctx.assert.ok(
    out.aloneOrder.cut > out.aloneOrder.word && out.aloneOrder.word >= out.aloneOrder.ctls,
    `alone: the reason cut, then Done's word, then ＋ and the layout: ${JSON.stringify(out.aloneOrder)}`,
  );

  ctx.assert.deepEqual(
    [out.beside[0].word, out.beside[0].plus, out.alone[0].word, out.alone[0].plus],
    [true, true, true, true],
    'a 1000 px column: every control whole',
  );

  return out;
}
