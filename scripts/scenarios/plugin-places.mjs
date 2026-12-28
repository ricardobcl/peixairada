// A plugin's places (2026-12-19, plugins.js): two of a made-up plugin's on the rail, each with its glyph, a group of
// their own after the board's own and Find, between hairlines in the middle of the room left (2026-12-20) — short of
// room, the group scrolls and the rail's foot stays in sight; one in the list's column — the list's bar naming it and its count, its count on its
// button, red once it asks — and one in both columns, a sheet, Esc giving them back; opening Skills shuts a plugin's
// place as it shuts PRs; the launcher lists both. Another plugin opens them by `<plugin>:<id>` (API 5), each opening
// shutting the one open.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plplace-'));
const work = join(box, 'acme');
const dir = join(box, 'plugins', 'devices');
const config = join(box, 'config.json');

mkdirSync(work);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'devices', api: 8, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `(() => {
  let count = 2;
  let asks = false;
  let closed = 0;
  const devices = window.peix.ext.register('devices', {
    places: [
      {
        id: 'list',
        title: 'Devices',
        icon: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.8" onclick="bad()"/><path d="M7 12.2h2"/><image href="https://acme.example/x.png"/>',
        area: 'list',
        count: () => count,
        asks: () => asks,
        open: box => { box.innerHTML = '<p class="acme-dev">iPhone 17 Pro · booted</p>'; },
        close: () => { closed++; },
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
  window.acmeDevices = { set: (more, ask) => { count = more; asks = ask; devices.redraw(); }, closed: () => closed, note: words => devices.note(words, true) };
})();\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: work, title: 'A chat', prompt: 'hi', reply: 'Hi.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};
  const button = place => `document.querySelector('#rail [data-place="x:devices:${place}"]')`;

  await ctx.waitFor(button('list'), { what: "the plugin's places on the rail" });

  out.rail = await ctx.evaluate(
    `[...document.querySelectorAll('#rail button[data-place], #rail button[data-code="KeyK"]')].map(b => b.dataset.place || 'find')`,
  );

  ctx.assert.deepEqual(out.rail, [
    'home',
    'chats',
    'prs',
    'skills',
    'loops',
    'find',
    'x:devices:list',
    'x:devices:room',
  ]);

  // the plugins' group: both in it, hairlines at its ends, as far from the board's places above as from the switches
  // below
  await ctx.settle();

  out.group = await ctx.evaluate(`(() => {
    const group = document.getElementById('rplugs');
    const box = el => el.getBoundingClientRect();
    const above = [...document.querySelectorAll('#rail > :is(button, #gviews)')].filter(el => el.offsetParent && box(el).bottom < box(group).top);
    return {
      shown: !group.hidden,
      places: [...group.querySelectorAll('button')].map(b => b.dataset.place),
      ends: [group.firstElementChild.className, group.lastElementChild.className],
      above: Math.round(box(group).top - Math.max(...above.map(el => box(el).bottom))),
      below: Math.round(box(document.querySelector('#rail [data-rail="space"]')).top - box(group).bottom),
    };
  })()`);

  ctx.assert.deepEqual(
    [out.group.shown, out.group.places, out.group.ends],
    [true, ['x:devices:list', 'x:devices:room'], ['rsep', 'rsep']],
  );

  ctx.assert.ok(out.group.above > 40, `room above the group: ${JSON.stringify(out.group)}`);
  ctx.assert.ok(Math.abs(out.group.above - out.group.below) <= 1, `in the middle: ${JSON.stringify(out.group)}`);
  await ctx.shot('rail-group');

  // a short window, room for the board's own and part of the group: the group's list scrolls, the foot's cog still on
  // the rail
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 452,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.waitFor('innerHeight === 452', { what: '452 px' });
  await ctx.settle();

  out.short = await ctx.evaluate(`(list => ({
    list: [list.clientHeight, list.scrollHeight],
    cog: Math.round(document.querySelector('#rail [data-code="Comma"]').getBoundingClientRect().bottom),
    rail: Math.round(document.getElementById('rail').getBoundingClientRect().bottom),
    chats: Math.round(document.querySelector('#rail [data-place="chats"]').getBoundingClientRect().height),
  }))(document.querySelector('#rplugs .rplist'))`);

  ctx.assert.ok(
    out.short.list[0] >= 30 && out.short.list[1] > out.short.list[0],
    `scrolls: ${JSON.stringify(out.short)}`,
  );

  ctx.assert.ok(out.short.cog <= out.short.rail, `the cog on the rail: ${JSON.stringify(out.short)}`);
  ctx.assert.equal(out.short.chats, 30, 'the board’s buttons keep their size');
  await ctx.shot('rail-short');
  await ctx.send('Emulation.clearDeviceMetricsOverride');
  await ctx.waitFor('innerHeight !== 452', { what: 'the window as it was' });

  out.glyph = await ctx.evaluate(`${button('list')}.querySelector('svg').innerHTML`);
  ctx.assert.ok(!/onclick|image/.test(out.glyph), 'shapes and their geometry alone');
  ctx.assert.match(out.glyph, /<rect x="4.5"/);

  out.badge = await ctx.evaluate(
    `(dot => [dot.hidden, dot.textContent, dot.classList.contains('asks'), ${button('list')}.dataset.tip ?? ${button('list')}.title])(${button('list')}.querySelector('.rdot'))`,
  );

  ctx.assert.deepEqual(out.badge, [false, '2', false, 'Devices — 2']);

  // the list's column: its box, the bar naming it, the rail lit
  await ctx.evaluate(`${button('list')}.click()`);
  await ctx.waitFor(`document.querySelector('#xlist .acme-dev')`, { what: 'its box drawn' });
  await ctx.settle();
  await ctx.shot('list-place');

  out.list = await ctx.evaluate(
    `({ bar: document.querySelector('#gbar').textContent, lit: ${button('list')}.classList.contains('on'), list: getComputedStyle(document.querySelector('#slist')).display })`,
  );

  ctx.assert.deepEqual(out.list, { bar: 'Devices2Chats', lit: true, list: 'none' });

  // red once it asks
  await ctx.evaluate(`window.acmeDevices.set(3, true)`);

  await ctx.waitFor(
    `(dot => dot.textContent === '3' && dot.classList.contains('asks'))(${button('list')}.querySelector('.rdot'))`,
    { what: 'its count, asking' },
  );

  // a count of 0, or of anything but a positive whole number, is no count: no figure on its button or the list's bar
  out.none = [];

  for (const none of [0, -1, 2.5, '4']) {
    await ctx.evaluate(`window.acmeDevices.set(${JSON.stringify(none)}, false)`);

    await ctx.waitFor(`${button('list')}.querySelector('.rdot').hidden`, {
      what: `no badge for ${JSON.stringify(none)}`,
    });

    out.none.push(await ctx.evaluate(`document.querySelector('#gbar').textContent`));
  }

  ctx.assert.deepEqual(out.none, ['DevicesChats', 'DevicesChats', 'DevicesChats', 'DevicesChats']);

  // Skills shuts it, as it shuts PRs
  await ctx.evaluate(`document.querySelector('#rail [data-place="skills"]').click()`);
  await ctx.waitFor(`document.querySelector('#main').classList.contains('skills')`, { what: 'Skills' });

  out.shut = await ctx.evaluate(
    `[document.querySelector('#xlist').hidden, document.querySelector('#xlist').children.length, window.acmeDevices.closed()]`,
  );

  ctx.assert.deepEqual(out.shut, [true, 0, 1]);

  // both columns, from the launcher; Esc gives them back
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
  await ctx.fill('#pickq', 'device room');

  await ctx.waitFor(
    `[...document.querySelectorAll('#picklist .pkrow')].some(row => row.textContent.includes('Device room'))`,
    { what: 'its row in the launcher' },
  );

  await ctx.evaluate(
    `[...document.querySelectorAll('#picklist .pkrow')].find(row => row.textContent.includes('Device room')).click()`,
  );

  await ctx.waitFor(`document.querySelector('#xmain .acme-room')`, { what: 'the sheet' });

  out.main = await ctx.evaluate(
    `({ skills: document.querySelector('#main').classList.contains('skills'), chat: getComputedStyle(document.querySelector('#chat')).display, list: getComputedStyle(document.querySelector('#sessions')).display })`,
  );

  ctx.assert.deepEqual(out.main, { skills: false, chat: 'none', list: 'none' });

  // its words hang under the top of the place: the chat's header, which they hang under else, is not on screen
  await ctx.evaluate(`window.acmeDevices.note('Not read: the room is dark')`);
  await ctx.settle();

  out.note = await ctx.evaluate(`(() => {
    const [said, room] = ['.note', '#xmain'].map(one => document.querySelector(one).getBoundingClientRect());

    return { right: Math.round(said.left - room.left), down: Math.round(said.top - room.top) };
  })()`);

  ctx.assert.deepEqual(out.note, { right: 12, down: 54 }, 'its note, under the place’s head');
  await ctx.settle();
  await ctx.shot('main-place');
  await ctx.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await ctx.waitFor(`!document.querySelector('#main').classList.contains('xmain')`, { what: 'Esc gave it back' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#xmain').children.length`), 0);

  // another plugin's handle opens them (API 5): the list, then the sheet over it, the list shut as it opens
  await ctx.evaluate(`window.acmeSims = window.peix.ext.register('acme-sims', {})`);
  ctx.assert.equal(await ctx.evaluate(`window.acmeSims.openPlace('devices:list')`), true);
  await ctx.waitFor(`document.querySelector('#xlist .acme-dev')`, { what: 'its list, opened by another plugin' });
  ctx.assert.equal(await ctx.evaluate(`window.acmeSims.openPlace('devices:room')`), true);
  await ctx.waitFor(`document.querySelector('#xmain .acme-room')`, { what: 'its sheet, opened by another plugin' });

  out.across = await ctx.evaluate(
    `[document.querySelector('#xlist').children.length, window.acmeDevices.closed(), window.acmeSims.openPlace('nobody:room'), window.acmeSims.openPlace('room')]`,
  );

  ctx.assert.deepEqual(out.across, [0, 2, false, false], 'the list shut as the sheet opened; no such place, nothing');
  return out;
}
