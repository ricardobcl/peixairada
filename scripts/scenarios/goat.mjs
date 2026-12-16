// The goat (2026-12-16, goat.js): Ronaldo's road to 1,000 official goals on the status bar, against a fake Wikipedia
// (scripts/fakes/fakewiki.mjs) read again on every ask. What this checks: on at first, the goat by the fish's lane says
// the goals to go, its tooltip the count by clubs and country; a goal come in rolls the number down and makes it hop;
// a click opens the career statistics; at 1,000 it says the count, in the accent, hopping; Wikipedia failing keeps the
// count and says why; switched off it goes, and the page asks nothing more, a reload too; on again it is back with no
// hop.
import { startFakeWiki } from '../fakes/fakewiki.mjs';

const wiki = await startFakeWiki({ club: 843, country: 146 });

export const meta = {
  server: true,
  fixture: 'auto',
  env: { GOAT_API: wiki.url, GOAT_EVERY_MS: '0', GOAT_RETRY_MS: '0' },
};

export default async function (ctx) {
  const out = {};

  const seg = () =>
    ctx
      .evaluate(
        `JSON.stringify((b => b && { n: b.querySelector('b').textContent, word: b.querySelector('.wd').textContent, won: b.classList.contains('won'), tip: b.dataset.tip ?? b.title })(document.querySelector('#sbGoat')))`,
      )
      .then(JSON.parse);

  const barShot = async label => {
    await ctx.settle();

    const rect = await ctx
      .evaluate(
        `JSON.stringify((r => ({ x: r.left - 260, y: r.top - 30, width: 560, height: r.height + 40 }))(document.querySelector('#sbGoat').getBoundingClientRect()))`,
      )
      .then(JSON.parse);

    await ctx.shot(label, {
      x: Math.max(0, Math.round(rect.x)),
      y: Math.round(rect.y),
      width: rect.width,
      height: Math.round(rect.height),
    });
  };

  const hops = () => ctx.peix(`motion().filter(m => m.kind === 'goat:hop').map(m => m.dy)`);

  // until the shown count is this: asked again on each look, as the server reads on the ask before
  const until = (count, what) =>
    ctx.waitFor(`(peix.goat(), document.querySelector('#sbGoat b')?.textContent === '${count}')`, { what });

  try {
    await ctx.waitFor(`!!document.querySelector('#sbGoat')`, { what: 'the goat' });
    out.first = await seg();
    ctx.assert.equal(await ctx.peix('prefs().goat'), true, 'on at first');
    ctx.assert.deepEqual([out.first.n, out.first.word, out.first.won], ['11', 'to go', false]);

    ctx.assert.match(
      out.first.tip,
      /^Ronaldo: 989 official goals, 11 to go for 1,000\n843 for clubs, 146 for Portugal\n/,
    );

    ctx.assert.equal(
      await ctx.evaluate(`document.querySelector('#sbSwim').nextElementSibling.firstElementChild?.id`),
      'sbGoat',
      "first on the right, by the fish's lane",
    );

    ctx.assert.deepEqual(await hops(), [], 'the first count: no hop');
    await barShot('1-to-go');

    wiki.set(844, 146);
    await until('10', 'a goal');
    await ctx.waitFor(`peix.motion().some(m => m.kind === 'goat:hop')`, { what: 'the hop' });
    ctx.assert.deepEqual(await hops(), [990], 'one hop for it');
    await barShot('2-a-goal');

    await ctx.evaluate(`window.open = url => { window.goatOpened = url; return null; }`);
    await ctx.evaluate(`document.querySelector('#sbGoat').click()`);

    ctx.assert.equal(
      await ctx.evaluate('window.goatOpened'),
      'https://en.wikipedia.org/wiki/Cristiano_Ronaldo#Career_statistics',
    );

    wiki.set(854, 146);
    await until('1000', 'the thousandth');
    out.won = await seg();
    ctx.assert.deepEqual([out.won.word, out.won.won], ['goals', true], 'the count, in the accent');
    ctx.assert.match(out.won.tip, /^Ronaldo: 1,000 official goals — past 1,000!/);
    await ctx.waitFor(`peix.motion().filter(m => m.kind === 'goat:hop').length === 2`, { what: 'its hop' });
    ctx.assert.deepEqual(await hops(), [990, 1000]);

    const accent = await ctx.evaluate(
      `(e => { document.querySelector('#sbar').append(e); e.style.color = 'var(--accent)'; const c = getComputedStyle(e).color; e.remove(); return c; })(document.createElement('i'))`,
    );

    ctx.assert.deepEqual(
      await ctx.evaluate(`[...document.querySelectorAll('#sbGoat, #sbGoat b')].map(el => getComputedStyle(el).color)`),
      [accent, accent],
      'the goat and its count in the accent',
    );

    await barShot('3-a-thousand');

    wiki.fail(503);

    await ctx.waitFor(
      `(peix.goat(), /not read since: Wikipedia: HTTP 503/.test(document.querySelector('#sbGoat').title))`,
      {
        what: 'the failure in its tooltip',
      },
    );

    ctx.assert.equal((await seg()).n, '1000', 'the count kept');
    wiki.fail(null);

    // off from Settings' row: gone, nothing asked; a reload asks nothing either
    await ctx.evaluate(`document.querySelector('#sbarStats [data-stat="goat"]').click()`);
    await ctx.waitFor(`!document.querySelector('#sbGoat')`, { what: 'the goat gone' });
    ctx.assert.equal(await ctx.peix('prefs().goat'), false);
    const asked = wiki.calls.length;

    await ctx.evaluate('peix.goat()');
    await ctx.reload();
    await ctx.settle();
    await ctx.sleep(500);
    ctx.assert.equal(wiki.calls.length, asked, 'off: Wikipedia never asked');
    ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#sbGoat')`), false);

    // on again from the bar's right-click: back, its count, no hop
    await ctx.evaluate(
      `(r => document.querySelector('#sbRight').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 })))(document.querySelector('#sbRight').getBoundingClientRect())`,
    );

    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: "the bar's menu" });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(b => /Ronaldo/.test(b.textContent)).click()`,
    );

    await ctx.waitFor(`document.querySelector('#sbGoat b')?.textContent === '1000'`, { what: 'the goat back' });

    ctx.assert.deepEqual(
      [
        await ctx.peix('prefs().goat'),
        await ctx.evaluate(`document.querySelector('#sbarStats [data-stat="goat"]').checked`),
      ],
      [true, true],
    );

    ctx.assert.deepEqual(await hops(), [], 'back on: no hop');
    return out;
  } finally {
    await wiki.close();
  }
}
