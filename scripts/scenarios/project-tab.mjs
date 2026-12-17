// The row's project, and the edges round it (2026-11-03, round XXI, as a corner tab; Graphite's square and name since
// 2026-12-13), on the prefs it was chosen on. A row's project is its top line: its square on the title's edge, its name
// after it, no ground and no corner, the PRs and the marks on its line; a project in view changes nothing on it
// (2026-11-04). What only the pointer shows keeps no room at rest, so the chips run to the right edge, the row's padding
// in; it comes under the pointer (the ✓, and the moon close by it, 2026-11-25; the pin over the state glyph,
// 2026-12-17) and the row keeps its height;
// the ✓ stays in the keys' way. A chat with no process dims its row, not its project; open, nothing. The toolbar's
// project at its padding, its words level with the title — lowered at the notch too; a header with no project keeps its
// words where they were. The lane heads' marks on the rows' edge. The chips one corner. Rows a pixel apart, a day line
// nearer the rows under it. Shots dark and light. The corner tab's own shape — the row's corner and its free one, in the
// sheet's corner down to the hairline — and the lane names and day lines on the title's edge went with it.
import { spawn } from 'node:child_process';
import { realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-gh-');
const file = join(dir, 'prs.json');

const ago = min => new Date(Date.now() - min * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');

const user = login => ({
  login,
  __typename: 'User',
  avatarUrl: `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#8250df"/></svg>',
  )}`,
});

writeFileSync(
  file,
  JSON.stringify({
    'acme/moved#12': {
      state: 'OPEN',
      title: 'Base of the follow-up',
      createdAt: ago(300),
      headRefOid: 'B',
      author: user('ana'),
      viewerLatestReview: { submittedAt: ago(60), commit: { oid: 'A' } },
      reviewRequests: { nodes: [] },
      reviews: { nodes: [{ author: user('me'), state: 'CHANGES_REQUESTED', submittedAt: ago(60) }] },
      comments: { nodes: [] },
      pushes: {
        nodes: [
          { __typename: 'PullRequestCommit', commit: { committedDate: ago(30), author: { user: { login: 'ana' } } } },
        ],
      },
      asks: { nodes: [] },
    },
  }),
);

export const meta = {
  server: true,
  fixture: 'auto',
  prefs: { cards: 'compact', cardsEven: true, lanesShut: [] },
  env: {
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: file,
    FAKEGH_VIEWER: 'me',
    PR_WATCH_MS: '500',
  },
};

export default async function (ctx) {
  const out = {};
  const now = Date.now();
  const root = realpathSync(tmpDir('peix-tab-'));
  const sleeper = spawn('sleep', ['300'], { stdio: 'ignore' });

  const near = (actual, expected, what, by = 0.6) =>
    ctx.assert.ok(Math.abs(actual - expected) <= by, `${what}: ${actual} against ${expected}`);

  const read = id =>
    ctx.evaluate(`(c => {
    const box = s => { const e = s ? c.querySelector(s) : c; if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(), st = getComputedStyle(e); return { l: b.left, r: b.right, t: b.top, b: b.bottom, h: b.height, w: b.width, mid: (b.top + b.bottom) / 2, op: st.opacity, round: st.borderRadius }; };
    const words = s => { const e = c.querySelector(s), r = document.createRange(), square = e.querySelector('.psq'); r.selectNodeContents(e); if (square) r.setStartAfter(square); return r.getBoundingClientRect().left; };
    const squares = c.querySelectorAll('.tmx .mxs'), last = squares[squares.length - 1]?.getBoundingClientRect();
    return { card: box(), top: box('.top'), tab: box('.top .repo'), tabWords: c.querySelector('.top .repo') && words('.top .repo'), titleWords: words('.title'), title: box('.title'), trow: box('.trow'), titleRoom: parseFloat(getComputedStyle(c.querySelector('.title')).marginRight),
      act: box('.act'), pin: box('.top .ax.pin'), zz: box('.top .ax.zz'), time: box('.time'), where: box('.chip.elsewhere'), tmx: box('.tmx'), lastSquare: last ? last.right : null, ymove: box('.ymove'), trowEnd: [...c.querySelectorAll('.trow > *')].filter(e => e.getClientRects().length).pop().getBoundingClientRect().right };
  })(document.querySelector('#slist > .card[data-id="${id}"]'))`);

  const point = (pointerX, pointerY) =>
    ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pointerX, y: pointerY });

  const over = async box => {
    await point(box.l + box.w / 2, box.b - 4);
    await ctx.sleep(250);
  };

  const away = async () => {
    await point(1000, 500);
    await ctx.sleep(200);
  };

  const head = () =>
    ctx.evaluate(`(() => { const h = document.querySelector('#shead'), r = h.querySelector('h2 .repo'), t = h.querySelector('h2 .t'), m = h.querySelector('#moreBtn'), hb = h.getBoundingClientRect(), rb = r.getBoundingClientRect();
    const text = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }, mid = b => (b.top + b.bottom) / 2, rw = text(r), tw = text(t);
    return { head: { l: hb.left, t: hb.top, b: hb.bottom }, tab: { l: rb.left, t: rb.top, b: rb.bottom }, round: getComputedStyle(r).borderRadius, wordsL: rw.left, wordsMid: mid(rw), titleMid: mid(tw), moreMid: mid(m.getBoundingClientRect()), clipped: h.querySelector('h2').getBoundingClientRect().top <= rb.top };
  })()`);

  const tabInToolbar = (header, what) => {
    near(header.tab.l, header.head.l + 12, `${what}: the project at the toolbar's padding`);
    near(header.wordsMid, header.titleMid, `${what}: its words level with the title`, 1);
    near(header.titleMid, header.moreMid, `${what}: the title on the row's line`, 1);
  };

  try {
    // a header with no project: its words where they were
    await ctx.waitFor(`document.querySelector('#shead h2') && !document.querySelector('#shead h2 .repo')`, {
      what: 'the empty header',
    });

    out.home = await ctx.evaluate(
      `(() => { const h = document.querySelector('#shead'), g = document.createRange(); g.selectNodeContents(h.querySelector('h2')); return { head: h.getBoundingClientRect().left, words: g.getBoundingClientRect().left }; })()`,
    );

    near(out.home.words, out.home.head + 12, 'Home’s words at the toolbar’s padding');

    const { chats } = makeFixture(ctx.fixture.dir, [
      {
        cwd: join(root, 'live-repo'),
        title: 'Live elsewhere',
        prompt: 'hi',
        reply: 'Hello.',
        at: new Date(now - 60_000),
        live: { pid: sleeper.pid, startedAt: now - 3600_000 },
      },
      {
        cwd: join(root, 'moved'),
        title: 'A PR at your move',
        prompt: 'look at https://github.com/acme/moved/pull/12',
        reply: 'On https://github.com/acme/moved/pull/12 now.',
        at: new Date(now - 120_000),
      },
      {
        cwd: join(root, 'old-repo'),
        title: 'From another day',
        prompt: 'hi',
        reply: 'Hello.',
        at: new Date(now - (3 * 86400_000) / 2),
      },
    ]);

    const [live, moved, old] = chats;

    await ctx.waitFor(
      `document.querySelector('#slist > .card[data-id="${moved.id}"] .tmx .mxs') && document.querySelector('#slist > .card[data-id="${moved.id}"] .ymove') && document.querySelector('#slist > .card[data-id="${live.id}"] .chip.elsewhere') && document.querySelector('#slist > .card[data-id="${old.id}"]')`,
      { what: 'the rows' },
    );

    await ctx.settle();

    // the row's project: its square on the title's edge, at the row's top within its padding, its name after the square
    const liveCard = (out.live = await read(live.id));
    const movedCard = (out.moved = await read(moved.id));

    const padTop = await ctx.evaluate(
      `parseFloat(getComputedStyle(document.querySelector('#slist > .card')).paddingTop)`,
    );

    for (const [what, reading] of [
      ['live', liveCard],
      ['with a PR', movedCard],
    ]) {
      near(reading.tab.l, reading.titleWords, `${what}: the square on the title's edge`);
      near(reading.tab.t, reading.card.t + padTop, `${what}: at the row's top, within its padding`);
      ctx.assert.equal(reading.tab.h, reading.top.h, `${what}: the top line's height`);
      ctx.assert.equal(reading.tab.round, '0px', `${what}: no corner`);
      ctx.assert.ok(reading.tabWords > reading.titleWords + 8, `${what}: its name after the square`);
    }

    ctx.assert.equal(movedCard.card.h, liveCard.card.h, 'one height at same height: a move line in the place it holds');
    near(movedCard.tmx.mid, movedCard.tab.mid, 'the PRs on the tab’s line');
    near(liveCard.where.mid, liveCard.tab.mid, 'the marks on the tab’s line');

    // the right edge at rest, and under the pointer: the row's own padding in
    const rightEdge =
      liveCard.card.r -
      (await ctx.evaluate(`parseFloat(getComputedStyle(document.querySelector('#slist > .card')).paddingRight)`));

    ctx.assert.deepEqual([liveCard.time, liveCard.act.w], [null, 0], 'the age and the ✓ keep no room at rest');
    near(liveCard.where.r, rightEdge, '>_ on the right edge');
    near(movedCard.lastSquare, rightEdge, 'the last PR on the right edge');
    await over(liveCard.card);
    const LH = (out.liveHover = await read(live.id));

    ctx.assert.equal(LH.act.w, 22, 'the ✓ comes');
    near(LH.act.r, rightEdge, 'on the right edge');
    near(LH.zz.r, LH.act.l - 2, 'the moon beside it, 2 px off (2026-11-25)');
    near((LH.pin.l + LH.pin.r) / 2, LH.trow.l + 7, 'the pin over the glyph (2026-12-17)');
    near(LH.pin.mid, LH.tab.mid, 'on the project’s line', 1);
    near(LH.where.r, LH.zz.l - 7, '>_ pushed left of the two');
    ctx.assert.ok(LH.time, 'the age comes');
    near(LH.trowEnd, rightEdge, 'the title’s row still ends on the right edge');
    ctx.assert.equal(LH.card.h, liveCard.card.h, 'the row keeps its height');
    await over(movedCard.card);
    const MH = await read(moved.id);

    near(MH.lastSquare, rightEdge, 'the PRs stay put: the ✓ comes left of them');
    await away();

    await ctx.evaluate(
      `document.querySelector('#slist > .card[data-id="${live.id}"] .act').focus({ focusVisible: true })`,
    );

    ctx.assert.equal((await read(live.id)).act.w, 22, 'the ✓ in the keys’ way');
    await ctx.evaluate(`document.activeElement.blur()`);

    // no process: its row dimmed, its project whole; open, nothing dimmed
    ctx.assert.deepEqual(
      [movedCard.card.op, movedCard.tab.op, movedCard.trow.op],
      ['1', '1', '0.8'],
      'a chat with no process: the row dimmed, not its project',
    );

    ctx.assert.deepEqual([liveCard.card.op, liveCard.trow.op], ['1', '1'], 'a live one not at all');
    ctx.assert.equal(movedCard.ymove.round, '6px', 'the tag the chips’ corner');
    ctx.assert.equal(liveCard.where.round, '6px', 'a chip that corner');

    // the lane heads' marks on the rows' edge, where each row's own state glyph is
    out.edges = await ctx.evaluate(
      `({ mark: document.querySelector('.gsep.lane.ready > i').getBoundingClientRect().left })`,
    );

    near(out.edges.mark, liveCard.top.l, 'the lane’s mark on the rows’ edge');

    // rows a pixel apart (Graphite's; 6 px before); a day line nearer the rows under it than those above (2026-11-03)
    out.apart =
      await ctx.evaluate(`(() => { const kids = [...document.querySelectorAll('#slist > *')], kind = e => e.matches('.card') ? 'card' : e.matches('.gsep.lane') ? 'lane' : e.matches('.gsep.day') ? 'day' : 'other', seen = {};
      kids.slice(1).forEach((e, i) => { const k = kind(kids[i]) + '>' + kind(e), d = Math.round((e.getBoundingClientRect().top - kids[i].getBoundingClientRect().bottom) * 10) / 10; (seen[k] ??= new Set()).add(d); });
      return Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, [...v]])); })()`);

    for (const pair of ['card>card', 'lane>card']) {
      ctx.assert.deepEqual(out.apart[pair], [1], `${pair}: 1 px, of ${JSON.stringify(out.apart)}`);
    }

    ctx.assert.ok(
      Math.max(...out.apart['day>card']) < Math.min(...out.apart['card>day']),
      `a day line nearer the rows under it: ${JSON.stringify(out.apart)}`,
    );

    await ctx.shot('project-tab-dark');

    // the toolbar's: in one place, whatever lowers it
    await ctx.openChat(moved.id);
    await ctx.settle();
    out.head = await head();
    tabInToolbar(out.head, 'the toolbar');
    const openCard = await read(moved.id);

    ctx.assert.deepEqual([openCard.card.op, openCard.trow.op], ['1', '1'], 'open, nothing dimmed');
    await ctx.evaluate(`document.querySelector('#shead').style.setProperty('--hdrop', '8px')`);
    tabInToolbar((out.dropped = await head()), 'lowered under the housing');
    await ctx.evaluate(`document.querySelector('#shead').style.removeProperty('--hdrop')`);
    await ctx.evaluate(`window.peixFill(true, { top: 32, left: 500, right: 700 })`);
    await ctx.sleep(250);

    ctx.assert.equal(
      await ctx.evaluate(`document.querySelector('#chat').classList.contains('npad')`),
      true,
      'the header too far left for a title: below the strip',
    );

    tabInToolbar((out.npad = await head()), 'below the strip');
    await ctx.evaluate(`window.peixFill(false, null)`);
    await ctx.sleep(250);

    // a title that wraps keeps its room: the pointer never shortens a row under itself
    await ctx.evaluate(`document.querySelector('#cardsEven').click()`);
    await ctx.settle();
    const restCard = await read(live.id);

    ctx.assert.equal(restCard.titleRoom, 28, 'at rest, the age’s room');
    await over(restCard.card);
    const UH = await read(live.id);

    near(UH.title.w, restCard.title.w, 'under the pointer the age has it: the same lines', 1);
    await away();
    await ctx.evaluate(`document.querySelector('#cardsEven').click()`);
    await ctx.settle();

    // one project in view: the same row, nothing on it moved (2026-11-04, round XXV)
    const allCard = await read(moved.id);

    await ctx.evaluate(`document.querySelector('#shead .repo').click()`);
    await ctx.waitFor(`window.peix.prefs().project !== 'all'`, { what: 'the project in view' });
    await ctx.settle();
    const pickedCard = (out.picked = await read(moved.id));

    ctx.assert.deepEqual(
      [pickedCard.top.h, pickedCard.card.h, pickedCard.title.t - pickedCard.card.t, pickedCard.tab.w],
      [allCard.top.h, allCard.card.h, allCard.title.t - allCard.card.t, allCard.tab.w],
      'the project stays, and nothing on the row moves',
    );

    await ctx.evaluate(`document.querySelector('#shead .repo').click()`);
    await ctx.waitFor(`window.peix.prefs().project === 'all'`, { what: 'every project' });

    await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await ctx.sleep(300);
    await ctx.settle();
    await ctx.shot('project-tab-light');
    return out;
  } finally {
    sleeper.kill();
  }
}
