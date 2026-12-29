// A drag with a pause in it (2026-12-29): one size goes to the PTY at the pause, and one more once the drag has ended. The
// wait for a claude's repaint was counted from the first, so a second that went just before its end had its grid put on with
// the drawing for the size before, a frame or three of it; or its own wait held back the first's repaint, with that grid
// on. Each drag here ends its few ms later than the one before, so that the second size falls about the end of the first's
// wait: no frame of any shows a drawing on a grid it is not for. Driven inside the page: from here a move is late by more.
import { frameTrouble } from '../../lib/framewatch.mjs';

export const meta = {
  realMotion: true,
  server: true,
  fake: true,
  fixture: 'auto',
  env: {
    ...{ FAKE_TUI: 'fullscreen', FAKE_SIZE_MARK: '1' },
    ...{ FAKE_ANSWER: 'real', FAKE_ANSWER_MS: '20', FAKE_ANSWER_GAP_MS: '2' }, // the real one's 6-23 ms, at its slower end
  },
};

const LASTS = [70, 84, 90, 96, 100, 104, 108, 112, 116, 120, 124]; // ms from the first size to the last move

export default async function (ctx) {
  const { assert } = ctx;
  const out = {};
  const fails = [];

  const width = px =>
    ctx.send('Emulation.setDeviceMetricsOverride', { width: px, height: 1000, deviceScaleFactor: 0, mobile: false });

  await width(1500);
  await ctx.openChat(ctx.fixture.chats[1].id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.type(`a line that runs on long enough to wrap ${'and on '.repeat(16)}`);
  await ctx.sleep(500);
  await ctx.settle();

  for (const [index, last] of LASTS.entries()) {
    const [from, to] = index % 2 ? [1400, 1500] : [1500, 1400];

    await ctx.watchFrames(0);
    await ctx.sleep(80);

    // a step, still until its size is sent, then moves till `last` ms after that
    const sent = await ctx.evaluate(`new Promise(done => {
      const start = Math.floor(performance.now());
      const way = part => { document.body.style.width = ${from} + (${to} - ${from}) * part + 'px'; };
      const move = part => { way(part); dispatchEvent(new Event('resize')); };
      let first = 0;

      const tick = () => {
        first ||= window.peix.fits(0).find(one => one.ev === 'send' && one.t >= start)?.t || 0;
        const gone = performance.now() - first;

        if (first && gone >= ${last}) {
          move(1);
          return done(first);
        }

        if (first) move(0.3 + (0.5 * gone) / ${last});
        setTimeout(tick, 2);
      };

      way(0.2);
      setTimeout(tick, 2);
    })`);

    await ctx.sleep(300);

    await ctx.waitFor('(grid => !grid.hold && !grid.refits)(window.peix.grid(0))', {
      timeout: 3000,
      what: 'the drawer settled',
    });

    await ctx.sleep(100);
    const { frames, sends } = await ctx.frames();
    const { stale, torn, blank } = frameTrouble(frames);
    const said = (await ctx.evaluate('window.peix.fits(0)')).filter(one => one.t >= sent && one.ev !== 'fit');

    const steps = said.map(one => `${one.t - sent} ${one.ev} ${one.d || one.to || ''}`).join(', ');

    out[last] = { frames: frames.length, stale: stale.length, torn: torn.length, blank: blank.length, steps };
    ctx.log(`${last} ms`, JSON.stringify(out[last]));
    if (stale.length || torn.length || blank.length) fails.push(`${last} ms: ${JSON.stringify(out[last])}`);

    if (sends.length < 2) fails.push(`${last} ms: a size at the pause and one at the end: ${JSON.stringify(sends)}`);
    const term = await ctx.peix('term(0)');

    if (term.cols !== term.propose.cols || term.rows !== term.propose.rows) {
      fails.push(
        `${last} ms: the grid (${term.cols}x${term.rows}) is not what the body holds (${term.propose.cols}x${term.propose.rows})`,
      );
    }
  }

  assert.deepEqual(fails, [], `${fails.length} wrong`);
  return out;
}
