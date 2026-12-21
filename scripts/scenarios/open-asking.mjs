// The open row among rows that ask (2026-12-21). An asking row's red wash and line beat the open row's fill, so with two
// or more chats asking nothing said which one was open. Three chats ask, the middle one open. What this checks, in both
// themes: the open one is a deeper red than the other two and its line twice as thick, its small words told apart from
// theirs; it sends no pings, and the others do; another opened, the look goes with it; and a ready row open is the
// plain fill still, all three asking alike again. Two that ask are far enough apart for a compact row's ping, the
// ready ones a pixel; and the middle one deleted folds from where it stood, with no hop as the fold starts or ends.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { cards: 'compact', cardsEven: true } };

const ASKS = ['Asks first', 'Asks second', 'Asks third'];

export default async function (ctx) {
  const { assert } = ctx;
  const out = {};
  const cwd = join(tmpdir(), 'peix-open-asking', 'asking-repo');
  const now = Date.now();
  const sleeps = ASKS.map(() => spawn('sleep', ['120'], { stdio: 'ignore' }));

  try {
    const { chats } = makeFixture(ctx.fixture.dir, [
      ...ASKS.map((title, index) => ({
        cwd,
        title,
        prompt: 'go',
        reply: 'one question',
        at: new Date(now - (index + 1) * 60_000),
        live: {
          pid: sleeps[index].pid,
          startedAt: now - 3600_000,
          status: 'waiting',
          waitingFor: 'permission prompt',
        },
      })),
      { cwd, title: 'A ready one', prompt: 'hello', reply: 'hi', at: new Date(now - 600_000) },
    ]);

    await ctx.waitFor(`document.querySelectorAll('#slist > .card.asking').length === 3`, { what: 'three asking' });

    const rows = () =>
      ctx
        .evaluate(
          `JSON.stringify(Object.fromEntries([...document.querySelectorAll('#slist > .card')].map(c => {
            const s = getComputedStyle(c);
            return [c.querySelector('.title').textContent, { open: c.classList.contains('active'), bg: s.backgroundColor, line: s.boxShadow, words: getComputedStyle(c.querySelector('.top .repo')).color, pings: ['::before', '::after'].map(p => getComputedStyle(c, p).animationName) }];
          })))`,
        )
        .then(JSON.parse);

    const alpha = color => Number(color.match(/\/ ([\d.]+)\)$/)?.[1]);

    const told = (read, open, name) => {
      const others = ASKS.filter(title => title !== open).map(title => read[title]);
      const mine = read[open];

      assert.ok(mine.open, `${name}: ${open} is the open one`);
      assert.deepEqual(others[0], others[1], `${name}: the two others are alike`);
      assert.ok(alpha(mine.bg) >= 2 * alpha(others[0].bg), `${name}: a deeper red, ${mine.bg} by ${others[0].bg}`);
      assert.match(mine.line, /0px 0px 0px 2px inset/, `${name}: its line 2 px`);
      assert.match(others[0].line, /0px 0px 0px 1px inset/, `${name}: theirs 1 px`);
      assert.notEqual(mine.words, others[0].words, `${name}: its small words nearer the ink`);
      assert.deepEqual(mine.pings, ['none', 'none'], `${name}: the open one sends no pings`);
      assert.deepEqual(others[0].pings, ['sonar', 'sonar'], `${name}: the others do`);
    };

    for (const theme of ['light', 'dark']) {
      await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
      await ctx.waitFor(`document.documentElement.dataset.theme === '${theme}'`, { what: `the ${theme} half` });
      await ctx.openChat(chats[1].id);
      await ctx.settle();
      out[theme] = await rows();
      told(out[theme], ASKS[1], theme);
      await ctx.shot(theme, { x: 0, y: 0, width: 420, height: 420 });

      // another opened: the look goes with it
      await ctx.openChat(chats[0].id);
      await ctx.settle();
      told(await rows(), ASKS[0], theme);
    }

    // a ready row open: the plain fill, and the three asking alike
    await ctx.openChat(chats[3].id);
    await ctx.settle();
    const read = await rows();

    assert.ok(read['A ready one'].open && read['A ready one'].line === 'none', 'a ready row open has no line');
    assert.deepEqual(read[ASKS[0]], read[ASKS[1]], 'the three asking alike');
    assert.deepEqual(read[ASKS[1]], read[ASKS[2]], 'the three asking alike');

    // the room between them: a ping's reach is what its last frame's scale adds on one side
    out.room = await ctx
      .evaluate(
        `JSON.stringify((rects => ({ asks: rects.slice(1, 3).map((r, i) => r.top - rects[i].bottom), reach: rects[0].height * 0.16 / 2 }))([...document.querySelectorAll('#slist > .card')].map(c => c.getBoundingClientRect())))`,
      )
      .then(JSON.parse);

    for (const room of out.room.asks) assert.ok(room > out.room.reach, `${room} px, past a ping's ${out.room.reach}`);

    // the middle one deleted: where the cards stand (offsetTop, whatever slides) before, on the fold's first and last
    // frames, held, and once it is gone
    await ctx.evaluate(`(() => {
      const list = document.querySelector('#slist'), [, middle, third] = list.querySelectorAll(':scope > .card');
      const ids = [middle.dataset.id, third.dataset.id], at = el => el.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
      const low = () => list.querySelector('.card[data-id="' + ids[1] + '"]').offsetTop;
      const fold = window.__fold = {};
      new MutationObserver((_, watch) => {
        const wrap = list.querySelector('.leaving'), leave = wrap?.getAnimations().find(a => a.id === 'leave');
        if (!leave) return;
        watch.disconnect();
        const { duration } = leave.effect.getComputedTiming();
        leave.pause();
        leave.currentTime = 0;
        fold.start = [at(wrap.firstElementChild), low()];
        fold.undo = list.querySelector('.gundo').offsetHeight + parseFloat(getComputedStyle(list).rowGap);
        leave.currentTime = duration - 0.001;
        fold.end = low();
        leave.currentTime = 0;
        leave.play();
      }).observe(list, { childList: true });
      middle.querySelector('.act.del').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, altKey: true }));
    })()`);

    await ctx.waitFor(`!!document.querySelector('#slist .act.armed.del')`, { what: 'the delete armed' });
    await ctx.settle();

    await ctx.evaluate(
      `(() => { const cards = document.querySelectorAll('#slist > .card.asking'); window.__fold.before = [cards[1].offsetTop, cards[2].offsetTop]; cards[1].querySelector('.act.armed.del').click(); })()`,
    );

    await ctx.waitFor(
      `window.__fold.end && !document.querySelector('#slist > .leaving') && document.querySelectorAll('#slist > .card.asking').length === 2`,
      { what: 'the middle one folded away' },
    );

    await ctx.settle();

    out.fold = await ctx
      .evaluate(
        `JSON.stringify({ ...window.__fold, after: document.querySelectorAll('#slist > .card.asking')[1].offsetTop })`,
      )
      .then(JSON.parse);

    const near = (one, other, what) => assert.ok(Math.abs(one - other) <= 1, `${what}: ${one}, ${other}`);

    near(out.fold.start[0], out.fold.before[0], 'the one going starts where it stood');
    near(out.fold.start[1], out.fold.before[1] + out.fold.undo, 'and the one under it, past the Undo line that came');
    near(out.fold.end, out.fold.after, 'which ends where it stays');

    return out;
  } finally {
    for (const child of sleeps) child.kill();
  }
}
