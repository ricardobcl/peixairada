// The pond, PRs' other look (2026-12-28; public/js/prs/pond.js), on the made-up GitHub of scripts/pr-desk.mjs. What this
// checks: it is off till Settings offers it, and then a press away; each PR of the tab is a fish, deeper the longer it has
// waited and longer the more lines, its step its colour and what waits its bubbles; the lines are asked of GitHub only once
// the pond is shown, and once; a press on a fish opens its PR beside the water, and ↓ the next one down; the list says every
// PR still; a tip says whose it is; it stands still with nobody about and under reduced motion; it is kept over a reload,
// and switched off the list is back.
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard();

export const meta = desk.meta;

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const json = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const { assert } = ctx;
  const until = (test, what) => ctx.waitFor(test, { what, timeout: 20_000 });
  const pond = () => json('peix.pond()');
  const asked = () => desk.asked().filter(line => line.startsWith('lines')).length;
  const open = () => run(`document.querySelector('.pprow.sel')?.dataset.url`);

  const press = key =>
    run(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true }))`,
    );

  const fishOf = async key => (await pond()).fish.find(one => one.key === prUrl(key));

  const point = async (type, key) => {
    const { x, y } = await fishOf(key);

    await run(`(() => {
      const canvas = document.querySelector('#pppond canvas');
      const box = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new PointerEvent(${JSON.stringify(type)}, { bubbles: true, clientX: box.left + ${x}, clientY: box.top + ${y} }));
    })()`);
  };

  desk.write(prs => {
    Object.assign(prs['acme/bravo#18'].look, { additions: 2100, deletions: 700 });
    // another of joel's: a school of two
    prs['acme/widgets#73'] = { ...structuredClone(prs['acme/widgets#72']), title: 'Say how many pages there are' };
    prs['acme/widgets#73'].updatedAt = desk.iso(4 * 24 * 60);
    prs['acme/widgets#73'].asks.nodes[0].createdAt = desk.iso(4 * 24 * 60);
  });

  await ctx.key('KeyY');
  await until(`document.querySelectorAll('#pplist .pprow').length === 6`, 'the six that wait');
  assert.equal(await run(`document.querySelector('#pplook').childElementCount`), 0, 'nothing of it at first');

  // ---- offered, and shown
  await run(`document.querySelector('#prsPond').click()`);
  assert.equal(await run(`document.querySelector('#pplook [aria-pressed="true"]').textContent`), 'List');
  assert.equal(asked(), 0, 'its lines are asked for by the pond alone');
  await run(`document.querySelector('#pplook [data-as="pond"]').click()`);

  await until(
    `peix.pond().fish.length === 8 && peix.pond().fish.every(one => one.lines != null)`,
    'the eight, measured',
  );

  // each swims to its place as GitHub is read: down there, in the order of their waits
  await until(
    `(() => {
      const at = key => peix.pond().fish.find(one => one.key === key).y;
      const [reply, review, old] = ${JSON.stringify(['acme/widgets#61', 'acme/widgets#73', 'acme/bravo#3'].map(prUrl))}.map(at);

      return reply + 100 < review && review + 100 < old;
    })()`,
    'deeper for a longer wait',
  );

  await until(`peix.pond().fish.find(one => one.lines === 2800)?.long > 80`, 'the big one, grown');

  const [reply, review, big] = await Promise.all(['acme/widgets#61', 'acme/widgets#73', 'acme/bravo#18'].map(fishOf));

  assert.ok(big.long > reply.long * 1.8, 'bigger changes more lines');
  assert.deepEqual([reply.step, reply.lines, reply.talk, reply.school], ['reply', 17, 2, 'mara']);
  assert.deepEqual([review.step, review.school], ['review', 'joel']);
  assert.equal(asked(), 1, 'asked once');

  assert.equal(
    await run(`[...document.querySelectorAll('#pppondsay span')].map(one => one.textContent).join(', ')`),
    'Reply 1, Fix 1, Review 4, Merge 2',
  );

  // the canvas has them, in their colours: more than the water's own handful of inks where a fish is
  assert.ok(
    await run(`(() => {
      const canvas = document.querySelector('#pppond canvas');
      const { x, y } = peix.pond().fish.find(one => one.key === ${JSON.stringify(prUrl('acme/bravo#18'))});
      const dots = canvas.width / canvas.clientWidth;
      const [red, , blue] = canvas.getContext('2d').getImageData(x * dots, (y + 2) * dots, 1, 1).data;
      return red > blue;
    })()`),
    'a fish is where it says, warm on cool water',
  );

  await ctx.shot('all');

  // ---- the list has the keys still, and every PR in words
  const words = await json(`[...document.querySelectorAll('#pplist .pprow')].map(row => row.dataset.url)`);

  assert.equal(words.length, 8);
  assert.equal(words.at(-1), prUrl('acme/bravo#3'), 'the newest first');
  assert.equal(await run(`document.activeElement.id`), 'pplist');

  await point('click', 'acme/bravo#18');
  assert.equal(await open(), prUrl('acme/bravo#18'), 'a press opens it');
  await until(`/cache expire/.test(document.querySelector('#pphead').textContent)`, 'its PR, beside the water');
  await press('ArrowDown');
  assert.equal(await open(), words[words.indexOf(prUrl('acme/bravo#18')) + 1], '↓ is the next one down');

  // ---- what is said of one
  await point('pointermove', 'acme/widgets#73');
  // the press before it left the big one's words there
  await until(`/widgets#73/.test(document.querySelector('#pppondtip:not([hidden])')?.textContent)`, 'what it is');
  const tip = await run(`[...document.querySelector('#pppondtip').children].map(one => one.textContent).join(' | ')`);

  assert.equal(
    tip,
    'Say how many pages there are | widgets#73 · joel asked you | waits 4d · 7 lines · joel waits on 2',
  );

  await ctx.shot('tip');
  await run(`document.querySelector('#pppond canvas').dispatchEvent(new PointerEvent('pointerleave'))`);
  await until(`document.querySelector('#pppondtip').hidden`, 'nothing said of the water');

  // ---- a word finds in it too, and one with nothing says so where the water was
  const find = word =>
    run(`(() => {
      const box = document.querySelector('#ppq');
      box.value = ${JSON.stringify(word)};
      box.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);

  await find('cache');
  await until(`peix.pond().fish.length === 1`, 'the one found');
  await find('nothing like it');
  assert.equal(await run(`document.querySelector('#pppond').hidden`), true);
  assert.match(await run(`document.querySelector('#pplist').textContent`), /No PR here has that/);
  await find('');
  await until(`peix.pond().fish.length === 8 && peix.pond().running`, 'all again');

  // ---- still with nobody about (a test server's minute is three seconds), and a move wakes it
  await until(`peix.pond().resting && !peix.pond().running`, 'at rest');
  const { frames } = await pond();

  await ctx.sleep(300);
  assert.equal((await pond()).frames, frames);
  await run(`document.body.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))`);
  await until(`peix.pond().frames > ${frames}`, 'awake');

  // ---- kept, and gone with its place
  await ctx.reload(); // its place comes back by itself
  await until(`peix.pond().fish.length === 8 && peix.pond().running`, 'the pond, after a reload');
  await ctx.key('KeyY');
  await until(`!peix.pond().running`, 'none of it with the place shut');
  await ctx.key('KeyY');
  await until(`peix.pond().running`, 'and back');

  // ---- still under reduced motion: all in its place at once, and a pointer over it is told
  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await ctx.reload();
  await until(`peix.pond().fish.length === 8 && peix.pond().fish.every(one => one.lines != null)`, 'the pond, still');
  await ctx.settle();
  assert.equal((await pond()).running, false);
  await point('pointermove', 'acme/bravo#18');
  assert.equal((await pond()).under, prUrl('acme/bravo#18'));
  assert.equal((await pond()).running, false);
  await ctx.send('Emulation.setEmulatedMedia', { features: [] });

  // ---- a narrow window has the water alone, and a press shows the PR in its place
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 760,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await until(`document.querySelector('#prs').clientWidth < 720 && peix.pond().size[0] > 300`, 'the water, narrow');
  await ctx.settle();
  await ctx.shot('narrow');
  await point('click', 'acme/bravo#18');
  await until(`document.querySelector('#prs').dataset.side === 'pr' && !peix.pond().running`, 'its PR alone');
  await run(`document.querySelector('.ppall').click()`);
  await until(`peix.pond().size[0] > 300`, 'the water again');
  await ctx.send('Emulation.clearDeviceMetricsOverride');

  // ---- where it does not load the list does, and it is asked for again
  await ctx.send('Network.enable');
  await ctx.send('Network.setBlockedURLs', { urls: ['*/lazy/pond.js*'] });
  await ctx.reload();
  await until(`document.querySelectorAll('#pplist .ppgh').length === 4`, 'the list for it');
  assert.equal(await run(`document.querySelector('#pplook [aria-pressed="true"]').textContent`), 'List');
  assert.match(await run(`document.querySelector('.note')?.textContent || ''`), /The pond did not load/);
  await ctx.send('Network.setBlockedURLs', { urls: [] });
  await run(`document.querySelector('#pplook [data-as="pond"]').click()`);
  await until(`peix.pond().fish.length === 8`, 'the pond after all');
  // …as big as its box, which was laid out while the module loaded
  await until(`new Set(peix.pond().fish.map(one => Math.round(one.y / 40))).size > 2`, 'each at its own depth again');

  await run(`document.querySelector('#prsPond').click()`);
  assert.equal(await run(`document.querySelector('#prs').classList.contains('pond')`), false);
  assert.equal(await run(`document.querySelectorAll('#pplist .ppgh').length`), 4, 'the list, by step');
}
