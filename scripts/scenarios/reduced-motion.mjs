// Reduced motion (2026-09-27, night): with the system asking for less motion, the board still says everything the
// motion said — a still glyph for a clauding row, a steady red border for a question, the dots still, no slides in
// the list, a dialog that fades without moving, an agent's arc a whole circle, and nothing of the stylesheet's that goes on for ever. The media feature is emulated over CDP, which matchMedia sees too, so
// both the CSS block and drawCards' REDUCED are under test; then it is lifted, and the glyph turns again.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeFixture, toolLines } from '../fixture.mjs';

export const meta = { realMotion: true, server: true, fixture: 'auto' };

const reduce = (ctx, on) =>
  ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : '' }] });

const read = ctx =>
  ctx
    .evaluate(
      `JSON.stringify((() => {
  const w = document.querySelector('#slist > .card.working .trow'), a = document.querySelector('#slist > .card.asking'), pix = document.querySelector('#log > .presence .pix svg');
  const anim = (el, pseudo) => el ? getComputedStyle(el, pseudo).animationName : null;
  return {
    matches: matchMedia('(prefers-reduced-motion: reduce)').matches,
    ring: anim(w, '::before'),   // a row at work: its state glyph turning (Graphite's, 2026-12-13; a ring round the row before)
    blink: anim(a, '::before'), border: a ? getComputedStyle(a).boxShadow : null,   // the sidebar's ring is .rg's, its red line a box-shadow (2026-11-01)
    pix: anim(pix), dialog: getComputedStyle(document.querySelector('#pick')).transform,
    // the small motions of 2026-10-11 that say a state: the shimmer on clauding, the status bar's fish wagging — the
    // spinner and the shimmer the open chat's presence line's (the lane heads' glyphs are still since 2026-10-31)
    shim: (e => e ? getComputedStyle(e).display : null)(document.querySelector('#log > .presence .shim > .sw')), wag: anim(document.querySelector('#sbSwim .ft')),
    // an agent at work, wherever its arc is drawn (2026-12-26): on a card, on the Sub-agents tab, under its round's name
    arcs: [...document.querySelectorAll('#zzArcs .agd')].map(arc => anim(arc, '::before')),
    endless: document.getAnimations().filter(one => one.animationName && one.effect?.getComputedTiming().iterations === Infinity).map(one => one.animationName),   // the stylesheet's: the fish's swim is the script's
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

    await ctx.evaluate(
      `document.querySelector('#log').insertAdjacentHTML('beforebegin', '<div id="zzArcs">${[
        '<div class="agr" data-st="run"><i class="agd"></i></div>',
        '<div class="agsw" data-st="run"><i class="agd"></i></div>',
        '<div class="agvt" data-st="run"><i class="agd"></i></div>',
        '<div class="agsa"><h4 data-st="run"><i class="agd"></i></h4></div>',
      ].join('')}</div>')`,
    );

    // as it is: the glyph turns, the question pings, the spinner runs
    out.full = await read(ctx);
    ctx.assert.equal(out.full.matches, false, 'no reduced motion to start with');
    ctx.assert.equal(out.full.ring, 'ring', 'the clauding row turns its glyph');
    ctx.assert.equal(out.full.blink, 'sonar', 'the asking card pings (2026-10-09; it blinked before)');
    ctx.assert.equal(out.full.pix, 'pix', 'the spinner steps its frames');

    ctx.assert.deepEqual(
      [out.full.shim, out.full.wag],
      ['block', 'wag'],
      'a light runs across clauding…, the fish wags its tail',
    );

    ctx.assert.deepEqual(out.full.arcs, ['ring', 'ring', 'ring', 'ring'], 'an agent’s arc turns');
    ctx.assert.equal(out.full.heads, 0, "the lanes' heads move nothing (2026-10-31): their glyphs are still");

    // reduced: the same readings, still
    await reduce(ctx, true);

    await ctx.waitFor(`matchMedia('(prefers-reduced-motion: reduce)').matches`, {
      what: 'the page seeing reduced motion',
    });

    out.reduced = await read(ctx);
    ctx.assert.equal(out.reduced.ring, 'none', 'the glyph stands still');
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
    ctx.assert.deepEqual(out.reduced.arcs, ['none', 'none', 'none', 'none'], 'an agent’s arc a circle, still');
    ctx.assert.deepEqual(out.reduced.endless, [], 'and nothing of the stylesheet’s goes on for ever');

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

    // lifted: the glyph turns again
    await reduce(ctx, false);

    await ctx.waitFor(`!matchMedia('(prefers-reduced-motion: reduce)').matches`, {
      what: 'the page back to full motion',
    });

    out.back = await read(ctx);
    ctx.assert.equal(out.back.ring, 'ring', 'the glyph turns again');
    ctx.assert.equal(out.back.blink, 'sonar', 'and the question pings');
  } finally {
    for (const child of sleeps) child.kill();
  }

  return out;
}
