// Reduced motion (2026-09-27, night): with the system asking for less motion, the board still says everything the
// motion said — a still glyph for a clauding row, a steady red border for a question, the dots still, no slides in
// the list, a dialog that fades without moving. The media feature is emulated over CDP, which matchMedia sees too, so
// both the CSS block and drawCards' REDUCED are under test; then it is lifted, and the ring turns again.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeFixture, toolLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

const reduce = (ctx, on) =>
  ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : '' }] });

const read = ctx =>
  ctx
    .evaluate(
      `JSON.stringify((() => {
  const w = document.querySelector('#slist > .card.working > .rg'), a = document.querySelector('#slist > .card.asking'), pix = document.querySelector('#log > .presence .pix svg');
  const anim = (el, pseudo) => el ? getComputedStyle(el, pseudo).animationName : null;
  return {
    matches: matchMedia('(prefers-reduced-motion: reduce)').matches,
    ring: anim(w, '::before'), ringBg: w ? getComputedStyle(w, '::before').backgroundImage : null,
    blink: anim(a, '::before'), border: a ? getComputedStyle(a).boxShadow : null,   // the sidebar's ring is .rg's, its red line a box-shadow (2026-11-01)
    pix: anim(pix), dialog: getComputedStyle(document.querySelector('#pick')).transform,
    // the small motions of 2026-10-11 that say a state: the shimmer on clauding, the status bar's fish wagging — the
    // spinner and the shimmer the open chat's presence line's (the lane heads' glyphs are still since 2026-10-31)
    shim: (e => e ? getComputedStyle(e).display : null)(document.querySelector('#log > .presence .shim > .sw')), wag: anim(document.querySelector('#sbSwim .ft')),
    heads: [...document.querySelectorAll('#slist > .gsep.lane')].reduce((n, h) => n + h.getAnimations({ subtree: true }).filter(x => x.effect?.getComputedTiming().iterations === Infinity).length, 0),   // a count's roll is a moment, not a state
  };
})())`,
    )
    .then(JSON.parse);

export default async function (ctx) {
  const out = {};
  const cwd = join(tmpdir(), 'peix-reduced', 'reduced-repo');
  const now = Date.now();

  const sleeps = [0, 1].map(() => spawn('sleep', ['120'], { stdio: 'ignore' }));
  const live = (index, extra = {}) => ({ pid: sleeps[index].pid, startedAt: now - 3600_000, ...extra });

  try {
    const { chats } = makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'Clauding',
        prompt: 'build it',
        reply: 'on it',
        at: new Date(now - 60_000),
        live: live(0),
        lines: id =>
          toolLines({
            id,
            cwd,
            name: 'Bash',
            input: { command: 'npm run build', description: 'build' },
            at: new Date(now - 10_000),
          }),
      },
      {
        cwd,
        title: 'Asking',
        prompt: 'may I?',
        reply: 'one question',
        at: new Date(now - 120_000),
        live: live(1, { status: 'waiting', waitingFor: 'permission prompt' }),
      },
      { cwd, title: 'Ready one', prompt: 'done?', reply: 'done', at: new Date(now - 3600_000) },
      { cwd, title: 'Ready two', prompt: 'and this?', reply: 'also done', at: new Date(now - 7200_000) },
    ]);

    await ctx.waitFor(
      `document.querySelector('#slist > .card.working') && document.querySelector('#slist > .card.asking') && document.querySelectorAll('#slist > .card').length === 6`,
      { what: 'a clauding card, an asking one and the rest' },
    );

    await ctx.openChat(chats[0].id);

    await ctx.waitFor(`document.querySelector('#log > .presence .pix')`, {
      what: 'the clauding chat open, its presence line',
    });

    // as it is: the ring turns, the question blinks, the spinner runs
    out.full = await read(ctx);
    ctx.assert.equal(out.full.matches, false, 'no reduced motion to start with');
    ctx.assert.equal(out.full.ring, 'ring', 'the clauding card runs its ring');
    ctx.assert.equal(out.full.blink, 'sonar', 'the asking card pings (2026-10-09; it blinked before)');
    ctx.assert.equal(out.full.pix, 'pix', 'the spinner steps its frames');

    ctx.assert.deepEqual(
      [out.full.shim, out.full.wag],
      ['block', 'wag'],
      'a light runs across clauding…, the fish wags its tail',
    );

    ctx.assert.equal(out.full.heads, 0, "the lanes' heads move nothing (2026-10-31): their glyphs are still");

    // reduced: the same readings, still
    await reduce(ctx, true);

    await ctx.waitFor(`matchMedia('(prefers-reduced-motion: reduce)').matches`, {
      what: 'the page seeing reduced motion',
    });

    out.reduced = await read(ctx);
    ctx.assert.equal(out.reduced.ring, 'none', 'the ring stands still');
    ctx.assert.equal(out.reduced.ringBg, 'none', "…as a steady edge in the light's colour, not a turning gradient");
    ctx.assert.equal(out.reduced.blink, 'none', 'the question stops pinging');
    const red = /rgba?\((\d+), (\d+), (\d+)/.exec(out.reduced.border || ''); // the theme's red, fitted to the list's ground

    ctx.assert.ok(
      red && +red[1] > +red[2] + 60 && +red[1] > +red[3] + 60,
      `and holds the red line: ${out.reduced.border}`,
    );

    ctx.assert.equal(out.reduced.pix, 'none', 'the spinner holds its frame');
    ctx.assert.equal(out.reduced.dialog, 'none', 'a closed dialog has no offset to rise from');

    ctx.assert.deepEqual(
      [out.reduced.shim, out.reduced.wag],
      ['none', 'none'],
      'no light across clauding…, the fish still',
    );

    ctx.assert.equal(out.reduced.heads, 0, 'nor the heads');

    // While Claude works (2026-11-25): Graphite's glyph says it whatever is picked, the arc beside the project hidden,
    // and the glyph stands still
    ctx.assert.equal(
      await ctx.evaluate(
        `getComputedStyle(document.querySelector('#slist > .card.working .trow'), '::before').animationName`,
      ),
      'none',
      'the working row’s glyph stands still',
    );

    const arcAt = look =>
      ctx.evaluate(`(s => { s.value = ${JSON.stringify(look)}; s.dispatchEvent(new Event('change', { bubbles: true }));
      const a = document.querySelector('#slist > .card.working .top > .wkarc'); return a ? (getComputedStyle(a).display === 'none' ? 'hidden' : 'shown') + ' ' + getComputedStyle(a).animationName : 'none'; })(document.querySelector('#claudingLook'))`);

    out.reduced.arc = await arcAt('arc');
    ctx.assert.equal(out.reduced.arc, 'hidden none', 'the arc picked: hidden, still');
    await arcAt('ring');
    await ctx.shot('reduced');

    // the list puts a card in place rather than sliding it: Ready one ticked done moves without a move recorded
    const n0 = (await ctx.peix('motion()')).length;
    const tick = await ctx.server.post(`api/sessions/${chats[2].id}/done`, {});

    ctx.assert.ok(tick.ok, `done: ${tick.status}`);

    await ctx.waitFor(
      `document.querySelector('#slist > .card[data-id=${JSON.stringify(chats[2].id)}]')?.classList.contains('done')`,
      { what: 'the card done', timeout: 4000 },
    );

    await ctx.sleep(300);
    out.moves = (await ctx.peix('motion()')).slice(n0).filter(move => ['flip', 'enter', 'leave'].includes(move.kind));
    ctx.assert.deepEqual(out.moves, [], 'nothing slid, faded or folded');

    // lifted: the ring turns again
    await reduce(ctx, false);

    await ctx.waitFor(`!matchMedia('(prefers-reduced-motion: reduce)').matches`, {
      what: 'the page back to full motion',
    });

    out.back = await read(ctx);
    ctx.assert.equal(out.back.ring, 'ring', 'the ring turns again');
    ctx.assert.equal(out.back.blink, 'sonar', 'and the question pings');
  } finally {
    for (const child of sleeps) child.kill();
  }

  return out;
}
