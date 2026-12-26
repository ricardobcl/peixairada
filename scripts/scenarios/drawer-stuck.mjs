// A half's terminal that stops drawing for good is put right (2026-12-19, term-heal.js): every drawer in a half is
// written into its one xterm, so one that stopped left every chat and zsh there blank until the app was restarted. Both
// ways in, made by hand: a write's callback that throws, which leaves xterm's queue stopped (the half gets a new xterm and
// its drawer again); and a refit whose callback never comes, which leaves the screen held for nothing (let go at the next
// output, the grid the column's). Each is a line in the server's log, and so is the throw (page-errors.js).
import { waitFor } from '../../lib/testserver.mjs';

export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];
  const said = re => waitFor(() => re.test(ctx.server.logText()), { what: `${re} in the server's log` });

  const shows = text =>
    ctx.waitFor(`window.peix.screen(0).some(row => row.includes(${JSON.stringify(text)}))`, { what: text });

  await ctx.openChat(chat.id);
  await ctx.key('KeyC'); // ⌥⌘C: resumed in the drawer
  await ctx.waitPrompt();
  await ctx.settle();

  // a write's callback that throws: xterm's queue stops at it, and nothing after it is parsed
  await ctx.evaluate(
    `window.__stopped = window.peix.xt(0); setTimeout(() => window.__stopped.write('', () => { throw new Error('a callback that throws'); }))`,
  );

  await ctx.waitFor(`!!window.peix.xt(0) && window.peix.xt(0) !== window.__stopped`, {
    what: 'a new xterm in the half',
  });

  await ctx.waitPrompt();
  await ctx.type('after a new xterm');
  await shows('You said: after a new xterm');

  await said(
    /the page \(error\): Error: a callback that throws\n.*stack: Error: a callback that throws ← .*_innerWrite \(\/vendor\/xterm\.js:/,
  );

  await said(/the page \(drawer\): half 0: its xterm stopped parsing: a new one/);
  await said(/ {3}half 0: drawer \S+ \(claude\), grid \d+x\d+, refits \d+ .*queue [1-9]\d* writes/);
  // the throw made here, taken off the run's: any other still fails it
  const made = ctx.exceptions.findIndex(text => text.startsWith('Error: a callback that throws'));

  ctx.assert.ok(made >= 0, 'the throw, seen by the harness too');
  ctx.exceptions.splice(made, 1);
  await ctx.shot('new-xterm');

  // the grid's refit after a repaint, its callback swallowed: the screen held for nothing, then let go at the next output
  const before = await ctx.peix('grid(0)');

  await ctx.evaluate(`(() => {
    const xt = (window.__held = window.peix.xt(0));
    const write = xt.write;
    window.__ate = 0;
    xt.write = function (data, done) { if (data === '' && done && !window.__ate++) return look(); return write.call(this, data, done); };
    // …and whether the page ever says it is at rest while it is held (ctx.settle)
    window.__atRest = false;
    function look() {
      if (!window.peix.grid(0).refits) return;
      window.__atRest ||= !window.peix.state().rendering;
      setTimeout(look, 5);
    }
  })()`);

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1400,
    height: 900,
    deviceScaleFactor: 0,
    mobile: false,
  });

  await ctx.waitFor(`window.__ate > 0`, { what: "the refit's callback swallowed" });
  await said(/the page \(drawer\): half 0: its screen was held for nothing \(refits 1, /);

  ctx.assert.equal(
    await ctx.evaluate(`window.__atRest`),
    false,
    'a screen held between two grids is one still to draw',
  );

  await ctx.waitFor(
    `(grid => !grid.refits && grid.cols === window.peix.term(0).propose.cols && grid.rows === window.peix.term(0).propose.rows)(window.peix.grid(0))`,
    { what: "the grid the column's, nothing held" },
  );

  const after = await ctx.peix('grid(0)');

  ctx.assert.ok(after.cols < before.cols, `a narrower grid: ${before.cols} → ${after.cols}`);

  ctx.assert.ok(
    await ctx.evaluate(`window.peix.xt(0) === window.__held`),
    'the same xterm: a count let go, not a new one',
  );

  await ctx.type('after a hold let go');
  await shows('You said: after a hold let go');
  await ctx.settle();
  await ctx.shot('let-go');
  return { before, after };
}
