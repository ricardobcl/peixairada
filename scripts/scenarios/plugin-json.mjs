// JSON in a plugin's box (API 9, 2026-12-22, plugin/json.js): a value of a megabyte drawn at once, long ones folded to a
// line, twenty children and then a hundred at a time; a search in the tree's place, the closest first, each piece under
// its path with the words marked, one a key; a press copies a value, ⌘C and the menu too, the menu with the plugin's
// own rows; the arrows walk it; another value keeps what is open and what is searched; no markup in a value ever runs. A
// list's items can go by a word of their own (`name`), and how much is drawn at first is the plugin's (`first`, `hits`).
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-pljson-'));
const config = join(box, 'config.json');

mkdirSync(join(box, 'plugins', 'values'), { recursive: true });

writeFileSync(
  join(box, 'plugins', 'values', 'plugin.json'),
  JSON.stringify({ name: 'values', api: 9, page: 'page.js' }),
);

writeFileSync(
  join(box, 'plugins', 'values', 'page.js'),
  `(() => {
  const items = {};
  for (let at = 0; at < 6000; at++) items['ITEM' + at] = { default: { all: ['buy', 'sell', 'send', 'keep'], north: ['buy', 'sell'], south: [] }, note: 'the ' + at + 'th of the items, kept long enough to fold', on: at % 2 === 0, price: at / 4 };
  items.GOLD = { default: { all: ['buy'], north: ['hold'] }, rare: true };
  items.GOLDEN = { default: { all: ['buy', 'sell', 'send', 'keep', 'lend', 'borrow'], north: [] }, rare: false };
  window.acmeValue = {
    items, limits: { amount: '1', unit: 'coin' }, count: 6002, gone: null, big: 12345678901234567890n.toString(),
    long: 'word '.repeat(400), 'an odd key': { 'x.y': [1, { z: 'here' }] },
    bad: '<img src=x onerror="window.acmeRan = 1"><script>window.acmeRan = 2</' + 'script>', '<b>key</b>': '</span><b>bold</b>',
  };
  window.acmeValues = window.peix.ext.register('values', { places: [{ id: 'home', title: 'Values', icon: '', area: 'main', open: (el, handle) => {
    el.innerHTML = '<div class="abody" style="padding:12px 16px;overflow:auto;height:100%;box-sizing:border-box"></div>';
    const from = performance.now();
    window.acmeJson = handle.json(el.querySelector('.abody'), window.acmeValue, {
      actions: at => [{ t: 'Put it in a chat', fn: () => { window.acmeDid = [at.path, at.keys, at.value]; } }] });
    el.offsetHeight;
    window.acmeTook = performance.now() - from;
  } }] });
})();\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: box, title: 'A chat', prompt: 'hi', reply: 'Hello.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};

  const rows = () =>
    ctx.evaluate(`[...document.querySelectorAll('.jsn .jsnr')].map(row => row.innerText.replace(/\\s+/g, ' ').trim())`);

  const at = words =>
    `[...document.querySelectorAll('.jsn .jsnr')].find(row => row.innerText.trim().startsWith(${JSON.stringify(words)}))`;

  const press = async code => {
    for (const type of ['rawKeyDown', 'keyUp']) await ctx.send('Input.dispatchKeyEvent', { type, code, key: code });
  };

  const copied = async () => {
    const text = await ctx.evaluate(`window.acmeClip.splice(0).at(-1) ?? null`);

    return text;
  };

  await ctx.waitFor(`!!window.acmeValues`, { what: 'the plugin' });

  await ctx.evaluate(`(() => {
    window.acmeClip = [];
    navigator.clipboard.writeText = async text => { window.acmeClip.push(text); };
    window.acmeValues.openPlace('home');
  })()`);

  await ctx.waitFor(`!!document.querySelector('.jsn .jsnr')`, { what: 'the tree' });

  // ---- what is drawn of a megabyte
  out.size = await ctx.evaluate(`JSON.stringify(window.acmeValue).length`);
  out.took = Math.round(await ctx.evaluate(`window.acmeTook`));

  const first = await rows();

  ctx.log(JSON.stringify(first.slice(0, 6)));
  ctx.assert.ok(out.size > 1_000_000, `a megabyte: ${out.size}`);
  ctx.assert.ok(out.took < 400, `drawn in ${out.took} ms`);
  ctx.assert.ok(first.length < 40, `${first.length} rows`);
  ctx.assert.match(first[0], /^items: 6,002 ITEM0, ITEM1/, 'one of many: its count and first names');
  ctx.assert.ok(first.includes('limits: { "amount": "1", "unit": "coin" }'), 'what fits is one line');
  await ctx.settle();
  await ctx.shot('tree');

  // ---- opened, a little at a time
  await ctx.evaluate(`${at('items')}.click()`);
  ctx.assert.equal((await rows()).filter(row => /^ITEM/.test(row)).length, 20);
  await ctx.evaluate(`${at('100 more')}.click()`);
  ctx.assert.equal((await rows()).filter(row => /^ITEM/.test(row)).length, 120);
  ctx.assert.ok((await rows()).includes('100 more of 5,882'));
  await ctx.evaluate(`${at('items')}.click()`);
  ctx.assert.equal((await rows()).length, first.length, 'shut again');

  // ---- a press copies
  await ctx.evaluate(`${at('count')}.click()`);
  ctx.assert.equal(await copied(), '6002');
  await ctx.evaluate(`${at('bad')}.click()`);
  ctx.assert.match(await copied(), /^<img src=x/, 'a string as it is, without its quotes');
  await ctx.evaluate(`${at('an odd key')}.querySelector('.jsny, .jsnv').click()`);
  ctx.assert.deepEqual(JSON.parse(await copied()), { 'x.y': [1, { z: 'here' }] });
  await ctx.evaluate(`${at('long')}.querySelector('[data-jall]').click()`);
  ctx.assert.equal(await copied(), null, 'the rest of a long one is no copy');
  ctx.assert.ok((await rows()).find(row => row.startsWith('long')).length > 1900);
  ctx.assert.equal((await rows()).length, first.length);

  // ---- nothing in a value runs, or is markup
  out.ran = await ctx.evaluate(
    `[window.acmeRan ?? null, document.querySelectorAll('.jsn :is(img, script, b b)').length]`,
  );

  ctx.assert.deepEqual(out.ran, [null, 0]);
  ctx.assert.ok((await rows()).includes('<b>key</b>: "</span><b>bold</b>"'));

  // ---- the keys
  await ctx.evaluate(`${at('items')}.focus()`);
  await press('ArrowRight');
  await press('ArrowDown');
  await press('ArrowDown');
  ctx.assert.match(await ctx.evaluate(`document.activeElement.innerText.trim()`), /^ITEM1:/);
  await press('ArrowLeft');
  ctx.assert.match(await ctx.evaluate(`document.activeElement.innerText.trim()`), /^items/);
  await press('ArrowLeft');
  ctx.assert.equal((await rows()).length, first.length);

  // ---- a search
  out.find = await ctx.evaluate(
    `(() => { const from = performance.now(); const count = window.acmeJson.find('gold'); document.querySelector('.jsn').offsetHeight; return { count, took: Math.round(performance.now() - from) }; })()`,
  );

  ctx.assert.equal(out.find.count, 2, 'a key that has it is one piece');
  ctx.assert.ok(out.find.took < 1500, `found in ${out.find.took} ms`);

  const found = await rows();

  ctx.log(JSON.stringify(found));
  ctx.assert.match(found[0], /^items › GOLD/, 'the closest first');
  ctx.assert.ok(found.some(row => /^items › GOLDEN/.test(row)));

  ctx.assert.deepEqual(
    await ctx.evaluate(`[...new Set([...document.querySelectorAll('.jsn mark')].map(el => el.textContent))]`),
    ['GOLD'],
  );

  await ctx.settle();
  await ctx.shot('found');
  ctx.assert.equal(await ctx.evaluate(`window.acmeJson.find('HÓLD')`), 1, 'capitals and accents aside');
  ctx.assert.equal((await rows())[0], 'items › GOLD › default › north: ["hold"]', 'what the value is in');
  ctx.assert.ok((await ctx.evaluate(`window.acmeJson.find('item5')`)) > 1000);
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('.jsnh').length`), 30);
  await ctx.evaluate(`document.querySelector('[data-jhits]').click()`);
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('.jsnh').length`), 60);
  ctx.assert.equal(await ctx.evaluate(`window.acmeJson.find('nowhere')`), 0);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('.jsn').innerText.trim()`),
    'Nothing here says “nowhere”.',
  );

  await ctx.settle();
  await ctx.shot('none');

  // ---- another value: the search stays, then what was open
  await ctx.evaluate(`window.acmeJson.find('gold')`);
  await ctx.evaluate(`window.acmeJson.set({ gold: 1, ...window.acmeValue })`);
  ctx.assert.equal((await rows())[0], 'gold: 1');
  await ctx.evaluate(`window.acmeJson.find('')`);
  ctx.assert.equal((await rows()).length, first.length + 1);
  await ctx.evaluate(`${at('items')}.click(); window.acmeJson.set({ ...window.acmeValue })`);
  ctx.assert.equal((await rows()).filter(row => /^ITEM/.test(row)).length, 120, 'open as it was');

  // ---- its menu
  await ctx.evaluate(
    `${at('ITEM1:')}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }))`,
  );

  out.menu = await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm[open] button')].map(row => row.innerText.trim())`,
  );

  ctx.assert.deepEqual(out.menu, ['Copy value', 'Copy path', 'Put it in a chat']);
  await ctx.settle();
  await ctx.shot('menu');
  await ctx.evaluate(`document.querySelectorAll('#ctxm button')[1].click()`);
  ctx.assert.equal(await copied(), 'items.ITEM1');

  await ctx.evaluate(
    `${at('ITEM1:')}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }))`,
  );

  await ctx.evaluate(`document.querySelectorAll('#ctxm button')[2].click()`);
  ctx.assert.deepEqual((await ctx.evaluate(`window.acmeDid`)).slice(0, 2), ['items.ITEM1', ['items', 'ITEM1']]);

  // ---- a list's items by a word of their own, and how much of it is drawn at first
  await ctx.evaluate(`(() => {
    const list = Array.from({ length: 5000 }, (_, at) => ({ code: 'CODE' + at, note: 'the ' + at + 'th, kept long enough that it folds to a line of its own', on: at % 2 === 0, held: { of: 'CODE' + (at + 1) } }));
    list[4000].code = 'GOLD';
    list[4001].code = 'GOLDEN <b>';
    list[4002].code = null;
    window.acmeJson.close();
    window.acmeAsked = [];
    window.acmeJson = window.acmeValues.json(document.querySelector('.abody'), { codes: list, few: [{ code: 'ONE' }], plain: [1, 2] }, {
      name: (item, keys) => { window.acmeAsked.push(keys); return item.code; }, first: 5, hits: 4,
      actions: at => [{ t: 'Put it in a chat', fn: () => { window.acmeDid = [at.path, at.keys]; } }] });
  })()`);

  out.named = await rows();
  ctx.assert.match(out.named[0], /^codes: 5,000 CODE0, CODE1, CODE2/, 'one of many: its first names');
  await ctx.evaluate(`${at('codes')}.click()`);
  const five = (await rows()).filter(row => /^CODE/.test(row));

  ctx.assert.deepEqual([five.length, five[4].split(':')[0]], [5, 'CODE4']);
  ctx.assert.ok((await rows()).includes('100 more of 4,995'));
  ctx.assert.deepEqual(await ctx.evaluate(`window.acmeAsked[0]`), ['codes', 0], 'keys end with its position');

  out.findNamed = await ctx.evaluate(
    `(() => { const from = performance.now(); const count = window.acmeJson.find('gold'); return { count, took: Math.round(performance.now() - from) }; })()`,
  );

  ctx.assert.equal(out.findNamed.count, 2);
  ctx.assert.ok(out.findNamed.took < 1000, `found in ${out.findNamed.took} ms`);
  const named = await rows();

  ctx.log(JSON.stringify(named));
  ctx.assert.match(named[0], /^codes › GOLD\b(?!EN)/, 'an exact name first');

  ctx.assert.ok(
    named.some(row => row.startsWith('codes › GOLDEN <b>')),
    'a name is words, never markup',
  );

  await ctx.settle();
  await ctx.shot('named');

  await ctx.evaluate(
    `document.querySelector('.jsnh .jsnr').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }))`,
  );

  await ctx.evaluate(`document.querySelectorAll('#ctxm button')[2].click()`);

  ctx.assert.deepEqual(
    await ctx.evaluate(`window.acmeDid`),
    ['codes[4000]', ['codes', 4000]],
    'its path as code has it',
  );

  await ctx.evaluate(`window.acmeJson.find('4002th')`);
  ctx.assert.match((await rows())[0], /^codes › 4002/, 'one with no name goes by its position');
  await ctx.evaluate(`window.acmeJson.find('code1')`);
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('.jsnh').length`), 4);
  await ctx.evaluate(`document.querySelector('[data-jhits]').click()`);
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('.jsnh').length`), 34);
  return out;
}
