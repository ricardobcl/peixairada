// Places under another's button on the rail (2026-12-28, rail-menu.js, API 13's `under`): two buttons where there were
// five. What stands under the hub has no button; the hub's opens a menu, itself first and in the keys, each of the rest
// with its own words and a pin. ↑ ↓ go by row, → to its pin, ⏎ opens, Esc shuts and the keys are back on the button; a
// press on the button again only shuts it. The rail's one count is the hub's own. One opened from the menu lights the hub;
// one that asks has its red button all the same; one pinned has its own, after the rest, over a reload too. Settings ›
// Plugins says each as it is, and the hub switched off gives every one its button back. A place under one that is not on
// the board, or that itself stands under another, has a button as any.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plunder-'));
const work = join(box, 'acme');
const config = join(box, 'config.json');

mkdirSync(work);

/** A plugin whose places are `places`, in the page's own words. */
function plugin(name, places, more = '') {
  const dir = join(box, 'plugins', name);

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name, api: 13, page: 'page.js' }));

  writeFileSync(
    join(dir, 'page.js'),
    `(() => {
  const now = { count: 0, says: '', asks: false };
  const handle = window.peix.ext.register('${name}', { places: [${places}] });
  (window.acme ||= {})['${name}'] = { set: more => { Object.assign(now, more); handle.redraw(); }, open: (...at) => handle.openPlace(...at) };
  ${more}
})();\n`,
  );
}

const spot = (id, title, icon, more) =>
  `{ id: '${id}', title: '${title}', area: 'main', icon: '${icon}', open: box => { box.innerHTML = '<h1 class="acme-in">${title}</h1>'; }, ${more} }`;

// loaded in this order, by folder: the desk before the hub it stands under
plugin(
  'desk',
  spot(
    'rows',
    'Tables',
    '<ellipse cx="8" cy="4" rx="5.4" ry="2"/><path d="M2.600 4v8c0 1.100 2.400 2 5.400 2s5.400-.9 5.400-2V4"/>',
    `under: 'hub:home', order: 1, says: () => '5 rows read', count: () => 2`,
  ),
);

plugin(
  'hub',
  spot(
    'home',
    'Clusters',
    '<rect x="1.800" y="2.500" width="12.400" height="4.600" rx="1"/><rect x="1.800" y="8.900" width="12.400" height="4.600" rx="1"/>',
    `says: () => now.says, count: () => now.count`,
  ),
  `now.count = 1; now.says = '1 needs you';`,
);

plugin('lost', spot('at', 'Lost', '<circle cx="8" cy="8" r="5"/>', `under: 'gone:home'`));

plugin(
  'mail',
  [
    spot(
      'queues',
      'Queues',
      '<path d="M1.800 3.800h12.400M1.800 8h12.400M1.800 12.200h12.400"/>',
      `under: 'hub:home', order: 2, asks: () => now.asks, says: () => now.says`,
    ),
    spot('deep', 'Deeper', '<path d="M3 8h10"/>', `under: 'mail:queues'`),
  ].join(', '),
  `now.says = '160   waited today, and more words than a row of forty characters can hold';`,
);

plugin(
  'people',
  spot(
    'all',
    'People',
    '<circle cx="8" cy="5" r="2.700"/><path d="M3 14c.4-2.900 2.300-4.600 5-4.600s4.600 1.700 5 4.600"/>',
    '',
  ),
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: work, title: 'A chat', prompt: 'hi', reply: 'Hi.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};
  const button = place => `document.querySelector('#rail [data-place="x:${place}"]')`;

  const rail = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('#rplugs button')].filter(el => !el.hidden).map(el => el.dataset.place.slice(2))`,
    );

  const menu = () =>
    ctx.evaluate(`({
      open: document.querySelector('#ctxm').open,
      rows: [...document.querySelectorAll('#ctxm .crow')].map(row => [row.querySelector('.cx').textContent, row.querySelector('.csay').textContent, row.querySelector('.cend')?.getAttribute('aria-pressed') ?? null]),
      keys: document.activeElement.getAttribute('aria-label') || document.activeElement.querySelector('.cx')?.textContent || document.activeElement.dataset.place || '',
      up: ${button('hub:home')}.getAttribute('aria-expanded'),
    })`);

  const press = async key => {
    for (const type of ['keyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', {
        type,
        key,
        code: key === ' ' ? 'Space' : key,
        windowsVirtualKeyCode: {
          Enter: 13,
          Escape: 27,
          ' ': 32,
          ArrowUp: 38,
          ArrowDown: 40,
          ArrowLeft: 37,
          ArrowRight: 39,
        }[key],
        ...(type === 'keyDown' && key === 'Enter'
          ? { text: '\r' }
          : type === 'keyDown' && key === ' '
            ? { text: ' ' }
            : {}),
      });
    }
  };

  const opened = title =>
    ctx.waitFor(`document.querySelector('#xmain .acme-in')?.textContent === '${title}'`, { what: `${title} open` });

  const shut = () => ctx.waitFor(`!document.querySelector('#xmain .acme-in')`, { what: 'no place open' });

  const down = () =>
    ctx.waitFor(
      `!document.querySelector('#ctxm').open && ${button('hub:home')}.getAttribute('aria-expanded') === 'false'`,
      { what: 'the menu shut' },
    );

  await ctx.server.api('api/tracking', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uses: true }),
  });

  await ctx.waitFor(`!document.querySelector('#usesShow').hidden`, { what: 'the page told that it counts' });

  // the desk and the queues have no button; one under a place not here has, and so has one under one that stands under
  out.rail = await rail();
  ctx.assert.deepEqual(out.rail, ['hub:home', 'lost:at', 'mail:deep', 'people:all']);

  out.counts = await ctx.evaluate(
    `[...document.querySelectorAll('#rplugs button:not([hidden]) .rdot:not([hidden])')].map(dot => dot.textContent)`,
  );

  ctx.assert.deepEqual(out.counts, ['1'], 'one count, its own');

  ctx.assert.equal(
    await ctx.evaluate(`${button('hub:home')}.getAttribute('aria-label')`),
    'Clusters — 1 · and 2 more places',
  );

  // the menu by the keys: itself first
  await ctx.evaluate(`${button('hub:home')}.focus()`);
  await press('Enter');
  out.menu = await menu();

  ctx.assert.deepEqual(out.menu, {
    open: true,
    rows: [
      ['Clusters', '1 needs you', null],
      ['Tables', '5 rows read', 'false'],
      ['Queues', '160 waited today, and more words than a', 'false'],
    ],
    keys: 'Clusters',
    up: 'true',
  });

  await ctx.settle();
  await ctx.shot('menu');

  // what one reads while it is up is said there
  await ctx.evaluate(`window.acme.mail.set({ says: 'nothing of yours' })`);

  await ctx.waitFor(`document.querySelectorAll('#ctxm .csay')[2].textContent === 'nothing of yours'`, {
    what: 'the words as they are now',
  });

  // down to Tables, across to its pin, pressed: its button after the rest, the menu still up
  await press('ArrowDown');
  ctx.assert.equal((await menu()).keys, 'Tables');
  await press('ArrowRight');
  ctx.assert.equal((await menu()).keys, 'Tables on the rail');
  await press(' ');
  ctx.assert.deepEqual(await rail(), ['hub:home', 'lost:at', 'mail:deep', 'people:all', 'desk:rows']);
  out.pinned = await menu();
  ctx.assert.deepEqual([out.pinned.open, out.pinned.rows[1][2], out.pinned.keys], [true, 'true', 'Tables on the rail']);
  await ctx.settle();
  await ctx.shot('pinned');
  await press('ArrowDown');
  ctx.assert.equal((await menu()).keys, 'Queues', 'by row from a pin too');
  await press('ArrowDown');
  ctx.assert.equal((await menu()).keys, 'Clusters', 'round');
  await press('Escape');
  await down();
  out.after = await menu();

  ctx.assert.deepEqual(
    [out.after.keys, out.after.up],
    [await ctx.evaluate(`${button('hub:home')}.getAttribute('aria-label')`), 'false'],
    'the keys back on the button',
  );

  // ⏎ twice is the hub, as one press was
  await press('Enter');
  await press('Enter');
  await opened('Clusters');
  ctx.assert.equal(await ctx.evaluate(`${button('hub:home')}.classList.contains('on')`), true, 'lit');

  // Queues from the menu, over the place open: the hub's button lit for it, and Leave on its row
  await ctx.evaluate(`${button('hub:home')}.click()`);
  await opened('Clusters');
  await ctx.evaluate(`document.querySelectorAll('#ctxm .crow > [data-i]')[2].click()`);
  await opened('Queues');
  await ctx.settle();

  out.lit = await ctx.evaluate(`[...document.querySelectorAll('#rail .on')].map(el => el.dataset.place)`);
  ctx.assert.deepEqual(out.lit, ['x:hub:home']);
  await ctx.evaluate(`${button('hub:home')}.click()`);
  await ctx.settle();
  await ctx.shot('open-under');

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm [aria-current]')].map(el => [el.querySelector('.cx').textContent, el.title || el.dataset.tip])`,
    ),
    [['Queues', 'Leave Queues']],
  );

  await ctx.evaluate(`document.querySelector('#ctxm [aria-current]').click()`);
  await shut();

  // the pinned one has its own light
  await ctx.evaluate(`${button('desk:rows')}.click()`);
  await opened('Tables');

  ctx.assert.deepEqual(await ctx.evaluate(`[...document.querySelectorAll('#rail .on')].map(el => el.dataset.place)`), [
    'x:desk:rows',
  ]);

  await ctx.evaluate(`${button('desk:rows')}.click()`);
  await shut();

  // by the pointer: a press opens it, the next only shuts it
  const at = await ctx.evaluate(
    `(box => ({ x: box.left + 15, y: box.top + 15 }))(${button('hub:home')}.getBoundingClientRect())`,
  );

  const click = async () => {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    }
  };

  await click();
  ctx.assert.equal((await menu()).open, true);
  await click();
  await down();
  ctx.assert.equal((await menu()).open, false, 'the second press shuts it');

  // one that asks is on the rail, red, whatever stands over it; and gone once it does not
  await ctx.evaluate(`window.acme.mail.set({ asks: true })`);

  await ctx.waitFor(
    `!${button('mail:queues')}.hidden && ${button('mail:queues')}.querySelector('.rdot.asks:not([hidden])')`,
    { what: 'its question on the rail' },
  );

  await ctx.evaluate(`window.acme.mail.set({ asks: false })`);
  await ctx.waitFor(`${button('mail:queues')}.hidden`, { what: 'off the rail again' });

  // another plugin's word and the launcher open one as ever
  ctx.assert.equal(await ctx.evaluate(`window.acme.people.open('mail:queues')`), true);
  await opened('Queues');
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
  await ctx.fill('#pickq', 'tables');

  await ctx.waitFor(
    `[...document.querySelectorAll('#picklist .pkrow')].some(row => row.textContent.includes('Tables'))`,
    { what: 'its row' },
  );

  await ctx.evaluate(
    `[...document.querySelectorAll('#picklist .pkrow')].find(row => row.textContent.includes('Tables')).click()`,
  );

  await opened('Tables');
  await ctx.evaluate(`${button('desk:rows')}.click()`);
  await shut();

  // Settings › Plugins: each switch as the rail stands
  const switches = () =>
    ctx.evaluate(
      `Object.fromEntries([...document.querySelectorAll('#plugList [data-xact="rail"]')].map(box => [box.dataset.xplace.slice(2), box.checked]))`,
    );

  const says = place =>
    ctx.evaluate(
      `document.getElementById('plugRail-x:${place}').closest('.xplace').querySelector('small').textContent`,
    );

  const flip = place => ctx.evaluate(`document.getElementById('plugRail-x:${place}').click()`);

  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stPlugins').click()`);
  out.switches = await switches();

  ctx.assert.deepEqual(out.switches, {
    'desk:rows': true,
    'hub:home': true,
    'lost:at': true,
    'mail:queues': false,
    'mail:deep': true,
    'people:all': true,
  });

  ctx.assert.match(await says('mail:queues'), /in Clusters’s? menu/);
  await flip('mail:queues');
  ctx.assert.deepEqual((await rail()).slice(-2), ['desk:rows', 'mail:queues'], 'its switch is its pin');
  await flip('mail:queues');
  await flip('desk:rows');
  ctx.assert.deepEqual(await rail(), ['hub:home', 'lost:at', 'mail:deep', 'people:all']);

  // the hub off the rail: every one has its button, and its switch says so; back, and they are in its menu again
  await flip('hub:home');
  ctx.assert.deepEqual(await rail(), ['desk:rows', 'lost:at', 'mail:queues', 'mail:deep', 'people:all']);
  ctx.assert.deepEqual([(await switches())['desk:rows'], (await switches())['hub:home']], [true, false]);
  ctx.assert.doesNotMatch(await says('desk:rows'), /menu/);
  await ctx.settle();
  await ctx.shot('hub-off');
  await flip('hub:home');
  ctx.assert.deepEqual(await rail(), ['hub:home', 'lost:at', 'mail:deep', 'people:all']);
  await flip('desk:rows');
  await ctx.evaluate(`document.querySelector('#settings').close()`);

  // each counted by its name, from the menu, the rail, the launcher and another plugin
  out.uses = await waitFor(
    async () => {
      const said = (await ctx.server.api('api/uses')).body.uses.filter(use => use.what.startsWith('place:'));

      return said.length === 3 && Object.fromEntries(said.map(use => [use.what, use.times]));
    },
    { what: 'the places counted' },
  );

  ctx.assert.deepEqual(out.uses, { 'place:hub-home': 1, 'place:mail-queues': 2, 'place:desk-rows': 2 });

  // the pins are kept
  await ctx.reload();
  await ctx.waitFor(button('people:all'), { what: 'the rail again' });
  ctx.assert.deepEqual(await rail(), ['hub:home', 'lost:at', 'mail:deep', 'people:all', 'desk:rows']);

  // narrow: the menu inside the window
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 700,
    height: 420,
    deviceScaleFactor: 2,
    mobile: false,
  });

  await ctx.waitFor('innerWidth === 700', { what: '700 px' });
  await ctx.evaluate(`${button('hub:home')}.click()`);
  await ctx.settle();
  await ctx.shot('narrow');

  out.narrow = await ctx.evaluate(
    `(box => box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight)(document.querySelector('#ctxm').getBoundingClientRect())`,
  );

  ctx.assert.equal(out.narrow, true, 'in the window');
  return out;
}
