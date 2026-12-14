// The sidebar layout (2026-10-30, round X; the one layout since 2026-11-01, Tiles gone), Ring its one style (Edge,
// Tinted and Glass gone 2026-11-01), in Graphite's look since 2026-12-13. Two live chats — one asking, one clauding,
// open — and a ready one. What this checks: the board is the Mac's window from the start — no gaps, no edges, the list
// flat on the frame, no wallpaper, the header a toolbar on the chat's own ground (of glass before Graphite), no black
// beside the project; no Layout row, no Sidebar style row in the settings — and keeps the signals on the rows: the
// clauding row has no ring (.rg not shown), its state glyph before the title turned by a transform under its mask, in
// step with the rest (phaseAnims), the card's own pseudo-elements left alone; the asking row's sonar round its rounded
// outline; the lanes plain. A pref left from Tiles changes nothing and goes, with every key the prefs literal does not
// declare; at the notch nothing borders the cut; reduced motion holds the glyph still. The open row a fill of the
// theme's ink, never its project's colour (green here) nor the system's blue, its words the ink. The project a square
// of its colour beside its name, on each row and in the toolbar, with no tab or tint round it (it was a corner tab, its
// name in its colour on a tint of it, before Graphite; the rest of it in project-tab.mjs).
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { basename } from 'node:path';
import { makeFixture, toolLines } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto' };

const GREEN = '#2e9e6a';

// a colour's hue: oklch() as Chrome computes a relative colour, else rgb() or a color-mix()'s color(srgb …)
const hueOf = color => {
  const numbers = color.match(/[\d.]+/g).map(Number);

  if (color.startsWith('oklch')) return numbers[2];

  const [red, green, blue] = numbers.map(channel => channel / 255);
  const max = Math.max(red, green, blue);
  const delta = max - Math.min(red, green, blue);

  return delta
    ? (60 *
        (max === red
          ? ((green - blue) / delta) % 6
          : max === green
            ? (blue - red) / delta + 2
            : (red - green) / delta + 4) +
        360) %
        360
    : 0;
};

const read = ctx =>
  ctx.evaluate(`(() => {
  const cs = (sel, pseudo) => { const el = document.querySelector(sel); return el ? getComputedStyle(el, pseudo) : null; };
  const w = '#slist > .card.working', a = '#slist > .card.asking', row = document.querySelector(w + ' .trow');
  const turn = document.getAnimations().find(x => x.animationName === 'ring' && x.effect.target === row && x.effect.pseudoElement === '::before');
  const ground = (() => { const probe = document.createElement('i'); probe.style.color = 'var(--bg)'; document.querySelector('#shead').append(probe); const color = getComputedStyle(probe).color; probe.remove(); return color; })();
  return {
    layout: document.documentElement.dataset.layout ?? null, pad: cs('main').paddingTop, border: cs('#sessions').borderTopWidth,
    glass: cs('#sessions').backdropFilter, wall: !!document.querySelector('#wall'), styleAttr: document.documentElement.dataset.sidebar ?? null,
    cardBefore: cs(w, '::before').animationName, rgShown: cs(w + ' > .rg')?.display ?? null,
    glyph: cs(w + ' .trow', '::before')?.animationName, glyphTurn: turn ? turn.effect.getKeyframes().map(k => k.transform).join() : null,
    glyphStart: turn ? turn.startTime : null, glyphMask: cs(w + ' .trow', '::before')?.maskImage.startsWith('url('),
    radius: cs(w).borderTopLeftRadius,
    sonar: cs(a, '::before').animationName, sonarEdge: cs(a, '::before').borderTopWidth, sonarRound: cs(a, '::before').borderTopLeftRadius,
    pix: cs('.gsep.lane.working > i')?.maskImage.startsWith('url('), laneCase: cs('.gsep.lane').textTransform,
    head: [cs('#shead').marginTop, cs('#shead').borderTopLeftRadius, cs('#shead', '::after').content].join(' '), headGlass: cs('#shead').backdropFilter,
    headGround: cs('#shead').backgroundColor === ground,
  };
})()`);

export default async function (ctx) {
  const out = {};
  const now = Date.now();
  const cwd = realpathSync(tmpDir('peix-sidebar-'));

  const sleeps = [0, 1].map(() => spawn('sleep', ['300'], { stdio: 'ignore' }));
  const live = (index, extra = {}) => ({ pid: sleeps[index].pid, startedAt: now - 3600_000, ...extra });
  const ago = seconds => new Date(now - seconds * 1000);

  try {
    await ctx.server.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projects: { [basename(cwd)]: { color: GREEN } } }),
    });

    const { chats } = makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'Retry declined payments',
        prompt: 'retry declined cards',
        reply: 'Reading the client.',
        at: ago(200),
        live: live(0),
        lines: id =>
          toolLines({
            id,
            cwd,
            name: 'Bash',
            input: { command: 'npm test -- payments', description: 'Run the payment tests' },
            at: ago(20),
          }),
      },
      {
        cwd,
        title: 'Queue the webhooks',
        prompt: 'move webhooks off the request path',
        reply: 'One question first.',
        at: ago(300),
        live: live(1, { status: 'waiting', waitingFor: 'permission prompt' }),
      },
      {
        cwd,
        title: 'Product grid in the dark',
        prompt: 'dark theme for the grid',
        reply: 'Done, the tests pass.',
        at: ago(900),
      },
    ]);

    const [work] = chats;

    await ctx.waitFor(
      `document.querySelector('#slist > .card.working') && document.querySelector('#slist > .card.asking')`,
      { what: 'a clauding card and an asking one', timeout: 20000 },
    );

    await ctx.openChat(work.id);
    await ctx.settle();

    // Settings › Appearance: no layout, no style, no toolbar's mark to pick
    await ctx.evaluate(`document.querySelector('#settingsBtn').click()`);
    await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
    await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="look"]').click()`);

    ctx.assert.equal(
      await ctx.evaluate(`!!document.querySelector('#layoutRow, #sideStyleRow, #headMarkRow, #sideStylePick')`),
      false,
      'no Layout, Sidebar style or toolbar row',
    );

    await ctx.evaluate(`document.querySelector('#settings').close()`);
    await ctx.settle();

    out.sidebar = await read(ctx);
    const sb = out.sidebar;

    ctx.assert.deepEqual(
      [sb.layout, sb.pad, sb.border, sb.wall, sb.styleAttr, sb.glass],
      [null, '0px', '0px', false, null, 'none'],
      'the sidebar, the one layout (no attribute names it since 2026-12-14): no gaps, no edges, no wallpaper, one style, the list flat',
    );

    ctx.assert.equal(sb.cardBefore, 'none', 'the card’s own ring is off');
    ctx.assert.equal(sb.rgShown, 'none', 'no ring round a clauding row');
    ctx.assert.deepEqual([sb.glyph, sb.glyphMask], ['ring', true], 'its glyph turns, masked');
    ctx.assert.match(sb.glyphTurn, /rotate\(360deg\)/, 'turned by a transform');
    ctx.assert.equal(sb.glyphStart, 0, 'in step with the board’s other lights (phaseAnims)');
    ctx.assert.equal(sb.radius, '8px', 'a row, rounded');
    ctx.assert.deepEqual([sb.sonar, sb.sonarRound], ['sonar', sb.radius], 'the question’s sonar round the row');
    ctx.assert.match(sb.sonarEdge, /^1(\.5)?px$/, 'its edge the row’s hairline (1.5 px; a whole device pixel at 1×)');

    ctx.assert.deepEqual(
      [sb.pix, sb.laneCase],
      [true, 'none'],
      "the lanes as the tiles' (2026-10-31): the glyph, in sentence case",
    );

    ctx.assert.equal(sb.head, '0px 0px none', 'the header a toolbar: the top, square, no black');
    ctx.assert.deepEqual([sb.headGlass, sb.headGround], ['none', true], 'on the chat’s own ground, no glass');
    await ctx.shot('sidebar');

    // a board that had picked Tiles: the pref changes nothing, and goes on load with every key the prefs literal does
    // not declare, from storage too
    await ctx.evaluate(
      `localStorage.setItem('peixairada-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('peixairada-prefs') || '{}'), layout: 'tiles', cardsMoved: true, skinDark: 'nord' }))`,
    );

    await ctx.reload();

    ctx.assert.deepEqual(
      await ctx.evaluate(
        `[document.documentElement.dataset.layout ?? null, ['layout', 'cardsMoved', 'skinDark'].filter(key => key in window.peix.prefs() || key in JSON.parse(localStorage.getItem('peixairada-prefs')))]`,
      ),
      [null, []],
      'Tiles kept in the prefs: still the sidebar, the keys no part declares gone',
    );

    await ctx.openChat(work.id);

    // at the notch: the panels cut round the housing, nothing bordering the cut; the chat the board's own lay in a frame
    // (2026-11-01, square at the screen's corner before), its corner there concentric with the screen's
    const notch = await ctx.evaluate(`(w => ({ top: 32, left: w / 2 - 92.5, right: w / 2 + 92.5 }))(innerWidth)`);

    await ctx.evaluate(`window.peixFill(true, ${JSON.stringify(notch)})`);
    await ctx.waitFor(`!!document.querySelector('#chat.ncutp')`, { what: 'the chat cut round the housing' });
    await ctx.settle();

    ctx.assert.equal(
      await ctx.evaluate(`document.querySelectorAll('#chat > :is(.ncut, .ncap)').length`),
      0,
      'no border round the cut',
    );

    ctx.assert.equal(
      await ctx.evaluate(`getComputedStyle(document.querySelector('#chat')).borderTopRightRadius`),
      '10px',
      'the sheet’s corner concentric with the screen’s',
    );

    await ctx.evaluate(
      `document.body.insertAdjacentHTML('beforeend', '<i id="housing" style="position:fixed;z-index:99;top:0;left:${notch.left}px;width:${notch.right - notch.left}px;height:${notch.top}px;background:#000;border-radius:0 0 9px 9px"></i>')`,
    );

    await ctx.shot('sidebar-notch');
    await ctx.evaluate(`document.getElementById('housing').remove(); window.peixFill(false, null)`);
    await ctx.waitFor(`!document.querySelector('.ncutp')`, { what: 'the cut gone' });

    // reduced motion: the glyph still, and still drawn
    await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await ctx.waitFor(`matchMedia('(prefers-reduced-motion: reduce)').matches`, { what: 'reduced motion' });

    out.still = await ctx.evaluate(
      `(s => [s.animationName, s.maskImage.startsWith('url(')])(getComputedStyle(document.querySelector('#slist > .card.working .trow'), '::before'))`,
    );

    ctx.assert.deepEqual(out.still, ['none', true], 'reduced: the glyph stands still');
    await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: '' }] });

    // the open row and the tags
    const WORKING_CARD = '#slist > .card.working';
    const READY_CARD = '#slist > .card:not(.working, .asking)';

    // what a token comes to, painted on a probe in the list
    const token = value =>
      `(() => { const probe = document.createElement('i'); probe.style.color = '${value}'; document.querySelector('#slist').append(probe); const color = getComputedStyle(probe).color; probe.remove(); return color; })()`;

    out.rows =
      await ctx.evaluate(`(() => { const cs = (sel, pseudo) => getComputedStyle(document.querySelector(sel), pseudo);
      return { readyRg: cs('${READY_CARD} > .rg').display, readyGlyph: cs('${READY_CARD} .trow', '::before').animationName,
        workGlyph: cs('${WORKING_CARD} .trow', '::before').animationName,
        square: [cs('${READY_CARD} .top .repo', '::before').content, cs('${READY_CARD} .top .repo', '::before').backgroundColor],
        tag: [cs('${READY_CARD} .top .repo').backgroundColor, cs('${READY_CARD} .top .repo').paddingLeft], openTag: cs('${WORKING_CARD} .top .repo').backgroundColor,
        sel: cs('${WORKING_CARD}').backgroundColor, selInk: cs('${WORKING_CARD} .title').color, fill: ${token('var(--g-fill-hi)')}, ink: ${token('var(--ink)')},
        pix: cs('.gsep.lane.working > i').maskImage.startsWith('url(') }; })()`);

    ctx.assert.deepEqual(
      [out.rows.workGlyph, out.rows.readyRg, out.rows.readyGlyph],
      ['ring', 'none', 'none'],
      'the glyph turning; a ready row with no ring, its glyph still',
    );

    ctx.assert.equal(
      out.rows.sel,
      out.rows.fill,
      `the open row a fill of the ink, not its project’s green nor the system’s blue: ${out.rows.sel}`,
    );

    ctx.assert.equal(out.rows.selInk, out.rows.ink, 'its words the ink');

    ctx.assert.deepEqual(
      [out.rows.pix, out.rows.square[0], out.rows.tag[0], out.rows.tag[1]],
      [true, '""', 'rgba(0, 0, 0, 0)', '0px'],
      'the lanes’ glyphs; the project a square and its name, no tab',
    );

    ctx.assert.ok(
      hueOf(out.rows.square[1]) > 120 && hueOf(out.rows.square[1]) < 200,
      `the square its project’s green: ${out.rows.square[1]}`,
    );

    ctx.assert.equal(out.rows.openTag, 'rgba(0, 0, 0, 0)', 'nor a shade on the open row');

    // the project in the toolbar: a square of its colour and its name, no pill at rest
    const head = `(() => { const r = getComputedStyle(document.querySelector('#shead h2 .repo')), h = getComputedStyle(document.querySelector('#shead')), square = getComputedStyle(document.querySelector('#shead h2 .repo'), '::before');
      return { capsule: r.backgroundColor, before: square.content, square: square.backgroundColor, foot: h.borderBottomWidth }; })()`;

    out.capsule = await ctx.evaluate(head);

    ctx.assert.deepEqual(
      [out.capsule.capsule, out.capsule.before, out.capsule.foot],
      ['rgba(0, 0, 0, 0)', '""', '1px'],
      'the toolbar’s project no pill at rest, a square before it, the foot a hairline',
    );

    ctx.assert.ok(
      hueOf(out.capsule.square) > 120 && hueOf(out.capsule.square) < 200,
      `the square its project’s green: ${out.capsule.square}`,
    );

    return out;
  } finally {
    for (const child of sleeps) {
      try {
        child.kill();
      } catch {
        // cleanup: never over the scenario's own failure
      }
    }
  }
}
