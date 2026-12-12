// The Graphite look on the made-up board (scripts/readme/board.mjs), for looking at while it is drawn:
//   npm run scenario -- scripts/look/shots.mjs
// Stills go to LOOK_OUT (a temp folder by default), never docs/shots. It checks nothing.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { endBoard, kit, PAGE } from '../readme/board.mjs';

export { meta } from '../readme/board.mjs';

const OUT = process.env.LOOK_OUT || join(tmpdir(), 'peix-look');
const THEMES = (process.env.LOOK_THEMES || 'graphite').split(',');

export default async function (ctx) {
  const { theme, scale, board } = kit(ctx);

  const snap = async name => {
    await ctx.settle();
    await ctx.sleep(400);

    const response = await ctx.send('Page.captureScreenshot', { format: 'png' });
    const file = join(OUT, `${name}.png`);

    writeFileSync(file, Buffer.from(response.result.data, 'base64'));
    ctx.log(`→ ${file}`);
  };

  try {
    mkdirSync(OUT, { recursive: true });
    await scale(1);
    await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE });

    for (const family of THEMES) {
      for (const dark of [true, false]) {
        await theme(dark);

        for (const [size, prefs] of /** @type {[string, object][]} */ ([
          ['large', { cards: 'large', cardsEven: false }],
          ['compact', { cards: 'compact', cardsEven: true }],
          ['line', { cards: 'line', cardsEven: true }],
        ])) {
          await board({ theme: family, ...prefs });
          await ctx.evaluate(`document.querySelector('#slist').scrollTop = 0`);
          await snap(`${family}-${dark ? 'dark' : 'light'}-${size}`);
        }
      }

      await theme(true);
      await ctx.reload();

      ctx.log(
        `arriving: ${await ctx.evaluate(`document.getAnimations().filter(a => a.animationName === 'g-rise').length + ' rising, data-gin ' + ('gin' in document.documentElement.dataset)`)}`,
      );

      await ctx.sleep(1800);

      ctx.log(
        `face and phase: ${await ctx.evaluate(`document.fonts.ready.then(() => JSON.stringify({ inter: [...document.fonts].filter(f => f.family.includes('Inter')).map(f => f.status), title: getComputedStyle(document.querySelector('#slist .card .title')).fontFamily.split(',')[0], glyphs: document.getAnimations().filter(a => a.animationName === 'ring' && a.effect.pseudoElement === '::before' && a.effect.target.classList.contains('trow')).map(a => a.startTime), rail: document.querySelectorAll('#rail button').length, props: document.querySelector('#props').classList.contains('show') }))`)}`,
      );

      // the rail and the properties answer: hide and show the column, the launcher from its button
      const press = sel => ctx.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);
      const shown = () => ctx.evaluate(`getComputedStyle(document.querySelector('#props')).display !== 'none'`);

      await press('#rail [data-rail="props"]');
      ctx.assert.equal(await shown(), false, 'the rail hides the properties');
      await press('#rail [data-rail="props"]');
      ctx.assert.equal(await shown(), true, '…and shows them again');

      ctx.assert.equal(
        await ctx.evaluate(`document.querySelector('#rail [data-place="chats"]').classList.contains('on')`),
        true,
        'a chat open lights Chats',
      );

      await press('#rail [data-code="KeyL"]');
      await ctx.waitFor(`document.querySelector('#pick[open]')`, { what: 'the launcher' });
      await snap(`${family}-launcher`);
      await ctx.key('Escape');
      await ctx.evaluate(`document.querySelector('dialog[open]')?.close()`);
      await press('#rail [data-place="home"]');
      await ctx.waitFor(`document.querySelector('#home .hhead')`, { what: 'the home' });
      ctx.assert.equal(await shown(), false, 'home has no properties');

      ctx.assert.equal(
        await ctx.evaluate(`document.querySelector('#rail [data-place="home"]').classList.contains('on')`),
        true,
        'home lights Home',
      );

      await ctx.sleep(600);
      await snap(`${family}-home`);
    }

    return { ok: true, out: OUT };
  } finally {
    endBoard();
  }
}
