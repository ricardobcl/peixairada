// A plugin's place kept off the rail (2026-12-20, Settings › Plugins): each of a plugin's places has its switch there.
// One switched off leaves the rail, stays in the launcher, and is opened by another plugin's handle; open, its button is
// back and lit, and goes again as it shuts. Asking you, its red count is back on the rail until it stops asking. The
// choice is this Mac's (prefs.railOff), kept over a reload; switched on again, the button is back. With *What you open and
// press* on, each opening is counted by the place's name and where from, and one a reload brings back is none.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plrail-'));
const work = join(box, 'acme');
const dir = join(box, 'plugins', 'devices');
const config = join(box, 'config.json');

mkdirSync(work);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'devices', api: 8, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `(() => {
  let asks = false;
  const devices = window.peix.ext.register('devices', {
    places: [
      {
        id: 'list',
        title: 'Devices',
        icon: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.8"/><path d="M7 12.2h2"/>',
        area: 'list',
        count: () => 2,
        asks: () => asks,
        open: box => { box.innerHTML = '<p class="acme-dev">iPhone 17 Pro · booted</p>'; },
      },
      {
        id: 'room',
        title: 'Device room',
        icon: '<circle cx="8" cy="8" r="5"/>',
        area: 'main',
        open: box => { box.innerHTML = '<h1 class="acme-room">Every device</h1>'; },
      },
    ],
  });
  window.acmeDevices = { ask: on => { asks = on; devices.redraw(); }, close: () => devices.closePlace() };
})();\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: work, title: 'A chat', prompt: 'hi', reply: 'Hi.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};
  const button = place => `document.querySelector('#rail [data-place="x:devices:${place}"]')`;
  const onRail = place => ctx.evaluate(`!!${button(place)} && !${button(place)}.hidden`);
  const railSwitch = place => `document.getElementById('plugRail-x:devices:${place}')`;

  await ctx.waitFor(button('list'), { what: "the plugin's places on the rail" });

  await ctx.server.api('api/tracking', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uses: true }),
  });

  await ctx.waitFor(`!document.querySelector('#usesShow').hidden`, { what: 'the page told that it counts' });
  ctx.assert.deepEqual([await onRail('list'), await onRail('room')], [true, true], 'both on the rail at first');

  // Settings › Plugins: a switch a place, both on
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stPlugins').click()`);
  await ctx.waitFor(railSwitch('list'), { what: "its places' switches" });

  out.rows = await ctx.evaluate(
    `[...document.querySelectorAll('#plugSet .xplace')].map(row => [row.querySelector('b').textContent, row.querySelector('input').checked, !!row.querySelector('b svg')])`,
  );

  ctx.assert.deepEqual(out.rows, [
    ['Devices on the rail', true, true],
    ['Device room on the rail', true, true],
  ]);

  // Devices switched off: off the rail, Device room still on it
  await ctx.evaluate(`${railSwitch('list')}.click()`);
  await ctx.waitFor(`${button('list')}.hidden`, { what: 'Devices off the rail' });
  await ctx.settle();
  await ctx.shot('pane');

  ctx.assert.deepEqual(await ctx.evaluate(`JSON.parse(localStorage.getItem('peixairada-prefs')).railOff`), [
    'x:devices:list',
  ]);

  ctx.assert.equal(await onRail('room'), true, 'the other place stays');

  // both off: the plugins' group goes from the rail, hairlines and all; one back, and so is the group
  await ctx.evaluate(`${railSwitch('room')}.click()`);
  await ctx.waitFor(`document.getElementById('rplugs').hidden`, { what: 'the group gone with its last place' });
  await ctx.evaluate(`${railSwitch('room')}.click()`);

  await ctx.waitFor(`!document.getElementById('rplugs').hidden && !${button('room')}.hidden`, {
    what: 'the group back with its place',
  });

  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.waitFor(`!document.querySelector('#settings').open`, { what: 'the settings shut' });
  await ctx.settle();
  await ctx.shot('rail-without');

  // still in the launcher
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
  await ctx.fill('#pickq', 'devices');

  await ctx.waitFor(
    `[...document.querySelectorAll('#picklist .pkrow')].some(row => row.textContent.includes('Devices'))`,
    { what: 'its row in the launcher' },
  );

  await ctx.evaluate(
    `[...document.querySelectorAll('#picklist .pkrow')].find(row => row.textContent.includes('Devices')).click()`,
  );

  // open: its button back and lit; shut: gone again
  await ctx.waitFor(`document.querySelector('#xlist .acme-dev')`, { what: 'its box, from the launcher' });

  await ctx.waitFor(`!${button('list')}.hidden && ${button('list')}.classList.contains('on')`, {
    what: 'its button while open',
  });

  await ctx.settle();
  await ctx.shot('rail-open');
  await ctx.evaluate(`window.acmeDevices.close()`);
  await ctx.waitFor(`${button('list')}.hidden`, { what: 'off the rail once shut' });

  // another plugin's handle opens it too
  ctx.assert.equal(await ctx.evaluate(`window.peix.ext.register('acme-sims', {}).openPlace('devices:list')`), true);

  await ctx.waitFor(`document.querySelector('#xlist .acme-dev') && !${button('list')}.hidden`, {
    what: 'opened by another plugin',
  });

  await ctx.evaluate(`window.acmeDevices.close()`);
  await ctx.waitFor(`${button('list')}.hidden`, { what: 'off the rail again' });

  // asking you: on the rail with its red count until it stops
  await ctx.evaluate(`window.acmeDevices.ask(true)`);

  await ctx.waitFor(`!${button('list')}.hidden && ${button('list')}.querySelector('.rdot.asks')`, {
    what: 'back on the rail, asking',
  });

  await ctx.settle();
  await ctx.shot('rail-asks');
  await ctx.evaluate(`window.acmeDevices.ask(false)`);
  await ctx.waitFor(`${button('list')}.hidden`, { what: 'off the rail once it stops asking' });

  // counted by its name: once from the launcher, once by another plugin
  const counted = async () =>
    (await ctx.server.api('api/uses')).body.uses
      .filter(use => use.what.startsWith('place:'))
      .map(use => [use.what, use.times]);

  await waitFor(async () => (await counted())[0]?.[1] === 2, { what: 'both openings counted' });

  // kept over a reload, and on again from its switch
  await ctx.reload();
  await ctx.waitFor(button('list'), { what: 'the rail again' });
  ctx.assert.equal(await onRail('list'), false, 'still off after a reload');
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings again' });
  await ctx.evaluate(`document.querySelector('#stPlugins').click()`);
  await ctx.waitFor(railSwitch('list'), { what: 'its switch again' });
  ctx.assert.equal(await ctx.evaluate(`${railSwitch('list')}.checked`), false, 'its switch says so');
  await ctx.evaluate(`${railSwitch('list')}.click()`);
  await ctx.waitFor(`!${button('list')}.hidden`, { what: 'back on the rail' });
  await ctx.evaluate(`document.querySelector('#settings').close()`);

  // counted from the rail too; its shutting is none, nor is a reload over it
  await ctx.evaluate(`${button('list')}.click(), ${button('list')}.click(), ${button('room')}.click()`);
  await ctx.waitFor(`document.querySelector('#xmain .acme-room')`, { what: 'the room, from the rail' });

  await waitFor(async () => (await counted()).length === 2, { what: 'the places counted' });
  await ctx.reload();
  await ctx.waitFor(`document.querySelector('#xmain .acme-room')`, { what: 'the room again, brought back' });
  await ctx.evaluate(`${button('list')}.click()`);
  await waitFor(async () => (await counted())[0][1] === 4, { what: 'the next press counted' });
  out.uses = await counted();

  ctx.assert.deepEqual(out.uses, [
    ['place:devices-list', 4],
    ['place:devices-room', 1],
  ]);

  return out;
}
