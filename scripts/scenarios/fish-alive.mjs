// The status bar's fish awake (2026-12-24, public/js/fish/body.js over public/lazy/fish.js), drawn by WebGL, in software here.
// What this checks: nothing of it is loaded while it sleeps; it rises beside its line out of the pixels there, which are
// put away meanwhile, and is in its box's water when that opens, and as the window changes height, short of the words beside
// it; once nobody is there it lies down on the bed, its eyes shut, and draws nothing till you stir, but in the other half's
// colours when that changes; an answer about a chat whose card is in sight takes it there and back, the card lit all the
// while, a card drawn anew too; shut, it leaps home, to its post; a context the browser takes back leaves the pixels, and the next time it
// is up again; under reduced motion it stands still and the card lights up at once. Without WebGL: fish-agent.mjs.
import { writeFileSync } from 'node:fs';
import { deskBoard } from '../pr-desk.mjs';

const desk = deskBoard({
  setup: { fish: null },
  env: { DESK_MS: '1000', FISH_WAITED_MS: '0', FISH_TICK_MS: '300' },
});

export const meta = {
  ...desk.meta,
  fixture: 'auto',
  fake: true,
  gl: true,
  chrome: 'WebGL, which a headless Firefox has none of',
  realMotion: true,
  size: [1440, 900],
};

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const up = () => run(`document.querySelector('.fishcv')?.style.display === 'block'`);
  const loaded = () => run(`performance.getEntriesByType('resource').some(one => one.name.includes('/lazy/fish.js'))`);

  const at = async () =>
    JSON.parse(
      await run(
        `JSON.stringify((box => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 }))(document.querySelector('.fishcv').getBoundingClientRect()))`,
      ),
    );

  const box = async selector =>
    JSON.parse(
      await run(
        `JSON.stringify((box => ({ left: box.left, right: box.right, top: box.top, bottom: box.bottom }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect()))`,
      ),
    );

  // a drawing ends in one of drawArrays, whatever its canvas does
  await run(
    `(() => { window.drawings = 0; const { prototype } = WebGL2RenderingContext; const { drawArrays } = prototype; prototype.drawArrays = function (...all) { window.drawings++; return drawArrays.apply(this, all); }; })()`,
  );

  /** How many times it is drawn in `ms`. */
  const drawn = ms =>
    run(`new Promise(done => { const was = window.drawings; setTimeout(() => done(window.drawings - was), ${ms}); })`);

  const stands = `new Promise(done => { const was = window.drawings; setTimeout(() => done(window.drawings === was), 400); })`;

  const ask = words =>
    run(
      `(() => { document.querySelector('#fishAsk').value = ${JSON.stringify(words)}; document.querySelector('#fishBox form').requestSubmit(); })()`,
    );

  const answers = reads => writeFileSync(ctx.server.env.FAKEREADER_FILE, JSON.stringify({ reads }));

  await ctx.waitFor(`document.querySelector('#sbSwim .swimmer')`, { what: 'the pixel fish' });
  assert.equal(await loaded(), false, 'asleep, none of it is here');

  // ---- its line
  await run(
    `fetch('/api/config', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-peix-key': ${JSON.stringify(ctx.server.key)} }, body: JSON.stringify({ fish: {} }) })`,
  );

  await ctx.waitFor(`document.querySelector('.fline.live')`, { what: 'it rises by its line', timeout: 20_000 });
  assert.equal(await up(), true);
  assert.equal(await run(`getComputedStyle(document.querySelector('.fline > svg')).visibility`), 'hidden');
  await ctx.waitFor('window.drawings', { what: 'drawn' });
  const pixels = await box('.fline > svg');
  const off = (await at()).x - (pixels.left + pixels.right) / 2;

  assert.ok(Math.abs(off) < 14, `out of the pixels there: ${off} px off`);
  await ctx.sleep(1200);
  await ctx.shot('line');

  // …held by the pointer, and nobody there: it dozes off beside it too
  await run(
    `document.hasFocus = () => false; document.querySelector('.fline').dispatchEvent(new PointerEvent('pointerenter'))`,
  );

  await ctx.waitFor(stands, { what: 'it dozes off by its line', timeout: 15_000 });
  assert.equal(await drawn(600), 0);
  await run(`delete document.hasFocus`);

  // ---- its box
  await run(`document.querySelector('.fline').click()`);
  await ctx.sleep(1500);
  await ctx.shot('box');
  assert.equal(await run(`document.querySelectorAll('.fishcv').length`), 1, 'the same one');
  assert.equal(await run(`getComputedStyle(document.querySelector('#sbSwim .swimmer')).visibility`), 'hidden');

  const inWater = async what => {
    const water = await box('#fishBox .fbtop');
    const there = await at();

    // its nose 0.72 of its 68 px ahead of the canvas's middle, less a third of the tail behind it
    assert.ok(there.x > water.left + 40 && there.x < water.left + 74, `${what}: ${there.x} by ${water.left}`);
    assert.ok(there.y > water.top - 9 && there.y < water.bottom + 9, `${what}: ${there.y} by ${water.top}`);
  };

  await inWater('in its water');

  // …and with it as the window's height changes, which moves the box and leaves its size
  for (const height of [760, 1000, 900]) {
    await ctx.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await ctx.sleep(500);
    await inWater(`in its water at ${height}`);
  }

  // …nobody there: it dozes off, and wakes as you stir
  await run(`document.hasFocus = () => false`);

  await ctx.waitFor(stands, { what: 'it dozes off', timeout: 15_000 });

  assert.equal(await drawn(600), 0, 'nothing is drawn meanwhile');

  // where it hovers is by chance, up to a few px over that
  const bed = (await box('#fishBox .fbtop')).bottom - 68 * 0.3;
  const { y: lies } = await at();

  assert.ok(Math.abs(lies - bed) < 2, `it lies on the bed: ${lies} by ${bed}`);
  await ctx.shot('asleep');

  // …the other half, and it asleep: drawn once, in its colours
  const half = await run(`document.documentElement.dataset.theme`);

  const other = theme =>
    run(
      `new Promise(done => { const was = window.drawings; document.documentElement.dataset.theme = ${JSON.stringify(theme)}; setTimeout(() => done(window.drawings - was), 500); })`,
    );

  assert.equal(await other(half === 'dark' ? 'light' : 'dark'), 1, 'drawn anew in the other half');
  await ctx.shot('asleep-other-half');
  await other(half);

  await run(
    `document.dispatchEvent(new PointerEvent('pointermove', { clientX: 700, clientY: 300, bubbles: true })); delete document.hasFocus`,
  );

  const slept = await run('window.drawings');

  await ctx.waitFor(`window.drawings > ${slept} + 3`, { what: 'it stirs' });

  // ---- to the card an answer is about, and back
  answers({ 'What about it?': { say: 'It is done.', show: 'c1' } });
  await ask('What about it?');
  await ctx.waitFor(`document.querySelector('#slist > .card.fishlit')`, { what: 'the card lit', timeout: 15_000 });
  const { id } = JSON.parse(await run(`JSON.stringify({ ...document.querySelector('.card.fishlit').dataset })`));

  assert.equal(await run(`document.querySelector('#fishBox [data-fb="go"]').dataset.id`), id);
  // …there: level with it, over its right end, never over the chat beside the list
  const by = `(() => { const box = document.querySelector('.fishcv').getBoundingClientRect(), card = document.querySelector('.card.fishlit')?.getBoundingClientRect(); const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]; return !!card && y > card.top && y < card.bottom && x > card.left + card.width / 2 && x < card.right - 40; })()`;

  await ctx.waitFor(by, { what: 'it is at the card', timeout: 10_000 });

  // …drawn anew meanwhile, it is another node, and as lit
  assert.equal(
    await run(
      `(async () => { const card = document.querySelector('.card.fishlit'), anew = card.cloneNode(true); for (const node of [card, anew]) node.classList.remove('fishlit'); card.replaceWith(anew); await new Promise(requestAnimationFrame); return anew.isConnected && anew.classList.contains('fishlit'); })()`,
    ),
    true,
    'the light stays on the card',
  );

  // …see-through where it would lie over words, and itself by a card's empty end
  const covers = `(() => {
    const at = document.querySelector('.fishcv').getBoundingClientRect(), row = document.querySelector('.card.fishlit');
    const [x, y] = [at.left + at.width / 2, at.top + at.height / 2], range = document.createRange();
    return [...document.querySelectorAll('#slist *')].some(el => [...el.childNodes].some(node => node.nodeType === 3 && node.data.trim() && (range.selectNodeContents(node), [...range.getClientRects()].some(rect => { const own = el.getBoundingClientRect(); return Math.min(rect.right, own.right) > x - 20 && Math.max(rect.left, own.left) < x + 20 && rect.bottom > y - 12 && rect.top < y + 12; }))));
  })()`;

  // both in one look, and for as long as it takes to settle there: where few frames are drawn it is still on its way
  await ctx.sleep(500);

  // …and there still: at home it is itself again, over nothing
  await ctx.waitFor(`${by} && (document.querySelector('.fishcv').style.mixBlendMode === 'normal') === !${covers}`, {
    what: 'it under the words it lies over alone',
  });

  await ctx.shot('card');

  await ctx.waitFor(
    `(box => box.top + box.height / 2 > document.querySelector('#fishBox').getBoundingClientRect().top - 9)(document.querySelector('.fishcv').getBoundingClientRect())`,
    { what: 'it is back', timeout: 10_000 },
  );

  await ctx.waitFor(`!document.querySelector('.card.fishlit')`, { what: 'the light out' });
  await ctx.waitFor(`document.querySelector('.fishcv').style.mixBlendMode === 'normal'`, { what: 'itself again' });
  await ctx.sleep(1200); // it glides in
  await inWater('back in its water');

  // ---- taken back by the browser: the pixels; and there again the next time
  await run(`document.querySelector('.fishcv').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`);
  await ctx.waitFor(`document.querySelector('.fishcv').style.display === 'none'`, { what: 'its pixels again' });
  assert.equal(await run(`getComputedStyle(document.querySelector('#sbSwim .swimmer')).visibility`), 'visible');
  await run(`document.querySelector('#fishBox [data-fb="shut"]').click()`);
  await run(`document.querySelector('.fhit').click()`);
  await ctx.waitFor(`document.querySelector('.fishcv')?.style.display === 'block'`, { what: 'up once more' });
  assert.equal(await run(`document.querySelectorAll('.fishcv').length`), 1);

  // ---- shut, it leaps home: to its post, a review waiting
  await ctx.sleep(1200);

  await ctx.waitFor(
    `(box => box.top + box.height / 2)(document.querySelector('.fishcv').getBoundingClientRect()) < document.querySelector('#fishBox .fbtop').getBoundingClientRect().bottom - 12`,
    { what: 'it in its water' }, // on its way up it does not leap
  );

  await run(`document.querySelector('#fishBox [data-fb="shut"]').click()`);
  await ctx.waitFor(`peix.motion().some(one => /fish:leap/.test(JSON.stringify(one)))`, { what: 'it leaps' });
  await ctx.waitFor(`document.querySelector('.fishcv').style.display === 'none'`, { what: 'home' });

  assert.equal(
    await run(
      `Math.round(document.querySelector('#sbSwim .swimmer').getBoundingClientRect().left - document.querySelector('#sbSwim').getBoundingClientRect().left)`,
    ),
    28,
    'at its post',
  );

  // ---- reduced motion: it stands still, and the card lights up with no swim
  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await run(`document.querySelector('.fhit').click()`);
  await ctx.waitFor(`document.querySelector('.fishcv').style.display === 'block'`, { what: 'it stands there' });
  await ctx.sleep(200); // drawn once more as its box is laid out
  assert.equal(await drawn(500), 0);
  const still = await at();

  answers({ 'And this one?': { say: 'That one too.', show: 'c1' } });
  await ask('And this one?');
  await ctx.waitFor(`document.querySelector('.card.fishlit')`, { what: 'the card lit at once', timeout: 15_000 });
  assert.equal((await at()).x, still.x);
  await ctx.shot('still');
}
