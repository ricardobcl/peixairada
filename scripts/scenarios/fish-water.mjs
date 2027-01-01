// The water in the fish's box and what goes on in it (2026-12-28, public/js/fish/water.js), drawn by WebGL, in software here.
// What this checks: it is Home's sea at the hour the box opened, and not another hour under your eyes; it moves while you are
// there, and is drawn no more once nobody is, till you stir; opened with nothing waiting it is deeper, the fish goes about in
// it, under the words, and it is the strip again as a chat asks, or opened again once one does; a press on the water drops a
// crumb, and the fish comes for it; under reduced motion it is one picture. Shut, the box is gone and the keys are back at
// once, and the fish leaps home, over where its water was and into the bar, where it swims on.
// On New Year's Eve stars go up from it the first time its box opens, and leave nothing behind; never as motion is reduced.
import { appendFileSync } from 'node:fs';
import { makeFixture, replyLines } from '../fixture.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';

const ago = minutes => new Date(Date.now() - minutes * 60_000);

export const meta = {
  fixture: 'auto',
  fake: true,
  gl: true,
  chrome: 'WebGL, which a headless Firefox has none of',
  realMotion: true,
  size: [1440, 900],
  env: { REGISTRY_POLL_MS: '500' },
};

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const read = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
  const waves = () => read('peix.waves()');
  const press = () => run(`document.querySelector('.fhit').click()`);

  const box = selector =>
    read(
      `(box => ({ left: box.left, right: box.right, top: box.top, bottom: box.bottom }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
    );

  /** Where the fish is: its canvas's middle. */
  const fish = async () => {
    const at = await box('.fishcv');

    return { x: (at.left + at.right) / 2, y: (at.top + at.bottom) / 2 };
  };

  const up = `document.querySelector('.fishcv')?.style.display === 'block'`;
  const cwd = tmpDir('peix-acme-');

  const [front, alpha] = makeFixture(
    ctx.fixture.dir,
    ['Front', 'Alpha'].map((title, at) => ({
      cwd,
      title,
      prompt: title.toLowerCase(),
      reply: title === 'Front' ? 'Done.' : 'It is in.\n\nWant me to push it?',
      at: ago(10 + 2 * at),
    })),
  ).chats;

  for (const chat of ctx.fixture.chats) await ctx.server.post(`api/sessions/${chat.id}/done`, { done: true });

  await ctx.waitFor(`peix.session('${alpha.id}')?.foot?.ask && document.querySelector('.fhit')`, {
    what: 'who asks',
    timeout: 20_000,
  });

  await ctx.openChat(front.id);

  // ---- the strip over the rows: the sea now, moving, and no other hour's while you look
  await press();
  await ctx.waitFor(up, { what: 'the fish up' });
  assert.equal(await text('#fishFirst b'), '1 chat asks you');
  assert.equal(await run(`peix.waves().scene.startsWith(peix.seaWhen(Date.now()).name)`), true);

  const drawn = () =>
    read(
      `(canvas => { const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height); let dots = 0; for (let at = 3; at < data.length; at += 4) if (data[at]) dots++; const water = document.querySelector('#fishBox .fbtop'), own = canvas.getBoundingClientRect(); return { some: dots > data.length / 40, over: own.width >= water.clientWidth && own.height >= water.clientHeight, tall: water.offsetHeight }; })(document.querySelector('#fishBox .fbsea'))`,
    );

  assert.deepEqual(await drawn(), { some: true, over: true, tall: 58 });
  const { frames, scene, calm } = await waves();

  assert.equal(calm, false);
  await ctx.waitFor(`peix.waves().frames > ${frames} + 2`, { what: 'it moves' });
  await ctx.shot('strip');

  await run(`(({ now }) => { window.realNow = now; Date.now = () => now() + 12 * 3_600_000; })(Date)`);
  await run(`document.dispatchEvent(new PointerEvent('pointermove', { clientX: 700, clientY: 300, bubbles: true }))`);
  await ctx.sleep(400);
  assert.equal((await waves()).scene, scene, 'not under your eyes');
  await run(`Date.now = window.realNow`);

  // ---- nobody there: drawn no more, till you stir
  await run(`document.hasFocus = () => false`);
  await ctx.waitFor(`peix.waves().resting`, { what: 'it rests', timeout: 15_000 });
  const rests = (await waves()).frames;

  await ctx.sleep(500);
  assert.equal((await waves()).frames, rests);

  await run(
    `delete document.hasFocus; document.dispatchEvent(new PointerEvent('pointermove', { clientX: 700, clientY: 300, bubbles: true }))`,
  );

  await ctx.waitFor(`peix.waves().frames > ${rests} + 2`, { what: 'it moves again' });

  // ---- shut: the box gone and the keys back at once, the fish over it in the air, and home
  await run(`document.querySelector('#slist .card.active, .fhit').focus()`);
  await ctx.sleep(600);
  const was = await box('#fishBox .fbtop');

  await run(
    `(() => { window.air = []; const canvas = document.querySelector('.fishcv'); const look = () => { if (canvas.style.display !== 'block') return; const box = canvas.getBoundingClientRect(); window.air.push([box.left + box.width / 2, box.top + box.height / 2]); requestAnimationFrame(look); }; requestAnimationFrame(look); })()`,
  );

  await run(`document.querySelector('#fishBox [data-fb="shut"]').click()`);

  assert.deepEqual(
    await read(`[document.querySelector('#fishBox').hidden, ${up}]`),
    [true, true],
    'the fish alone is up',
  );

  const shut = (await waves()).frames;

  await ctx.sleep(180);
  await ctx.shot('leaps');
  await ctx.waitFor(`!(${up})`, { what: 'home', timeout: 5000 });
  const air = await read('window.air');
  const lane = await box('#sbSwim');
  const [top, low] = [Math.min(...air.map(at => at[1])), Math.max(...air.map(at => at[1]))];

  assert.ok(top < was.top - 20, `over its water: ${top}, ${was.top}`);
  assert.ok(low > lane.top - 60, `into the bar, as last seen a frame before: ${low}, ${lane.top}`);

  const own = await box('#sbSwim .swimmer');

  assert.equal(await run(`getComputedStyle(document.querySelector('#sbSwim .swimmer')).visibility`), 'visible');
  assert.ok(Math.abs((own.left + own.right) / 2 - air.at(-1)[0]) < 70, `on from there: ${own.left}, ${air.at(-1)}`);
  assert.equal((await waves()).frames, shut, 'no sea drawn with the box shut');

  // ---- opened with nothing waiting: more of it, and the fish goes about in that, under the words
  await ctx.server.post(`api/sessions/${alpha.id}/done`, { done: true });
  await ctx.waitFor(`!document.querySelector('.fishcv') || !(${up})`, { what: 'the fish away' });
  await ctx.waitFor(`peix.session('${alpha.id}').done`);
  await press();
  await ctx.waitFor(up, { what: 'the fish up' });
  assert.match(await text('#fishFirst'), /^Nothing waits on you/);
  assert.equal((await waves()).calm, true);
  assert.deepEqual(await drawn(), { some: true, over: true, tall: 132 });

  // it comes up from under the box, by its own frames: over a second on a slow machine
  await waitFor(
    async () => {
      const [water, at] = [await box('#fishBox .fbtop'), await fish()];

      return at.y < water.bottom - 20 && at.x > water.left + 20;
    },
    { what: 'it in its water' },
  );

  const places = [];

  const about = () => Math.max(...places) - Math.min(...places) > 60;

  for (let look = 0; look < 40 && !(look > 8 && about()); look++) {
    const [water, words, at] = [await box('#fishBox .fbtop'), await box('#fishFirst'), await fish()];

    places.push(at.x);
    assert.ok(at.x > water.left + 20 && at.x < water.right - 20, `in its water: ${at.x}, ${JSON.stringify(water)}`);
    assert.ok(at.y > words.bottom + 4 && at.y < water.bottom, `under the words: ${at.y}, ${words.bottom}`);
    await ctx.sleep(500);
  }

  assert.ok(about(), `it goes about: ${places.map(Math.round)}`);
  await ctx.shot('calm');

  // …a crumb where you press, at the water's right end: the fish comes for it, and it is eaten
  const water = await box('#fishBox .fbtop');
  const spot = { x: water.right - 40, y: water.top + 84, button: 'left', clickCount: 1 };

  const gold = () =>
    run(
      `(canvas => { const box = canvas.getBoundingClientRect(), pencil = canvas.getContext('2d'), sharp = canvas.width / box.width; const { data } = pencil.getImageData(Math.round((${spot.x} - box.left - 12) * sharp), Math.round((${spot.y} - box.top - 10) * sharp), 24 * sharp, 60 * sharp); return data.some((level, at) => at % 4 === 3 && level > 200); })(document.querySelector('.fishfx'))`,
    );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...spot });
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...spot });
  await waitFor(gold, { what: 'a crumb where you pressed', every: 40 });
  await ctx.shot('crumb');

  await ctx.waitFor(
    `(box => box.left + box.width / 2)(document.querySelector('.fishcv').getBoundingClientRect()) > ${spot.x - 80}`,
    { what: 'the fish there', timeout: 8000 },
  );

  await waitFor(async () => !(await gold()), { what: 'it eaten', timeout: 5000 });
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 200 });

  // …and a chat asks: the strip, and the fish at its place in it
  await ctx.server.post(`api/sessions/${alpha.id}/done`, { done: false });

  appendFileSync(
    alpha.file,
    `${replyLines({ id: alpha.id, cwd, text: 'The tests pass.\n\nShall I merge it?', at: new Date() })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(`document.querySelector('#fishBox .fbrow')`, { what: 'the row', timeout: 20_000 });
  assert.deepEqual([(await waves()).calm, (await drawn()).tall], [false, 58]);

  await ctx.waitFor(
    `(at => at < 80)(document.querySelector('.fishcv').getBoundingClientRect().left + document.querySelector('.fishcv').offsetWidth / 2 - document.querySelector('#fishBox').getBoundingClientRect().left)`,
    { what: 'the fish at its place', timeout: 10_000 },
  );

  await ctx.sleep(600);
  const [strip, there] = [await box('#fishBox .fbtop'), await fish()];

  assert.ok(there.x > strip.left + 30 && there.x < strip.left + 84, `at its place: ${there.x - strip.left}`);
  assert.ok(there.y > strip.top - 9 && there.y < strip.bottom + 9);
  await press();

  // …and shut with nothing waiting, a chat asking since: the strip as it opens
  await ctx.server.post(`api/sessions/${alpha.id}/done`, { done: true });
  await ctx.waitFor(`peix.session('${alpha.id}').done`);
  await press();
  await ctx.waitFor(`peix.waves().calm`, { what: 'the deep water' });
  await press();
  await ctx.server.post(`api/sessions/${alpha.id}/done`, { done: false });
  await ctx.waitFor(`!peix.session('${alpha.id}').done`);
  await press();
  await ctx.waitFor(`document.querySelector('#fishBox .fbrow')`, { what: 'the row' });
  assert.deepEqual([(await waves()).calm, (await drawn()).tall], [false, 58]);
  await press();

  // ---- 31 December: three stars, once. Run on the day itself, the box has had them at its first opening above
  await run(`localStorage.removeItem('peixairada-fish-eve')`);

  await run(
    `(real => { window.RealDate = real; window.Date = class extends real { constructor(...given) { super(...(given.length ? given : [new real(2026, 11, 31, 18).getTime()])); } }; })(Date)`,
  );

  await run(
    `(() => { window.stars = [0, 0]; new MutationObserver(all => { for (const { addedNodes } of all) for (const node of addedNodes) if (node.matches?.('.fbeve i')) window.stars[+node.matches('.ray')]++; }).observe(document.body, { childList: true, subtree: true }); })()`,
  );

  await press();
  await ctx.waitFor(`window.stars[1] >= 32`, { what: 'two have burst', timeout: 8000 });
  await ctx.shot('eve');
  await ctx.waitFor(`!document.querySelector('.fbeve')`, { what: 'nothing left of them', timeout: 10_000 });
  assert.deepEqual(await read('window.stars'), [3, 48]);
  await press();
  await press();
  await ctx.sleep(1500);
  assert.deepEqual(await read('window.stars'), [3, 48], 'once');
  await press();
  await run(`localStorage.removeItem('peixairada-fish-eve')`);

  // ---- reduced motion: one picture, and no stars
  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await press();
  let still = -1;

  // drawn once, and once more as the box comes to its size: on a slow machine that is after the first was counted
  await waitFor(
    async () => {
      const last = still;

      still = (await waves()).frames;
      return still === last;
    },
    { what: 'the picture, drawn and left', every: 250 },
  );

  await ctx.sleep(500);
  assert.equal((await waves()).frames, still);
  assert.equal((await drawn()).some, true);
  await ctx.sleep(700);
  assert.deepEqual(await read('window.stars'), [3, 48]);
}
