// What is on trial, on a new board (Settings › Experimental; settings/trials.js, server/trials.mjs): off, and nothing of it
// anywhere — no key and none on the ? sheet, no button on the rail, no row of the launcher, of a chat's menu or of a page's
// tab, no pane of its settings, no word in the tour; the fish's box has what waits, its rows by the arrows, and no field to
// ask in; the button on a block, the pond and the Slack cards off too. Each comes with its switch and goes with it, Space
// left when it is switched off inside it. And a browser that had Space before the switches says so once, and keeps it.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const box = realpathSync(tmpDir('peix-trials-'));
const LUNCH = { on: true, at: '13:00', days: [0, 1, 2, 3, 4, 5, 6], places: [{ name: 'Tasca', instagram: 'tasca' }] };

mkdirSync(join(box, 'widgets'));

writeFileSync(
  join(box, 'config.json'),
  JSON.stringify({ roots: [{ dir: box, org: 'acme' }], lunch: LUNCH, slack: {} }),
);

export const meta = {
  ...{ server: true, fixture: 'auto', size: [1440, 900] },
  prefs: { blockButtons: undefined },
  env: { CONFIG_FILE: join(box, 'config.json'), TRIALS: '' },
};

const NAMES = [
  'Goals',
  'A talk with the fish',
  'A button on a query or a command',
  'The board’s own Slack cards',
  'Pointing at a page, and sharing its tab',
  'Lunch',
  'PRs’ pond',
  'Space',
];

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const read = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const now = Date.now();

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      ...{ cwd: join(box, 'widgets'), title: 'Launch the widgets', prompt: 'launch them' },
      ...{ reply: 'They are ready. Shall I launch them now?', at: new Date(now - 60_000) },
    },
    {
      ...{ cwd: join(box, 'widgets'), title: 'Count the widgets', prompt: 'count them' },
      ...{ reply: 'There are forty. Shall I write that down?', at: new Date(now - 120_000) },
    },
    {
      ...{ cwd: join(box, 'widgets'), title: 'Test the widgets', prompt: 'how do I test them' },
      ...{ reply: 'Here:\n\n```sh\nnpm test\n```\n\nThat is all.', at: new Date(now - 180_000) },
    },
  ]);

  // the app stood in for: a page of this Mac's may be looked at there
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.PEIX_CAN = ['look']; window.webkit = { messageHandlers: { hub: { postMessage: () => {} } } };`,
  });

  await ctx.reload();
  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${chats[2].id}"]')`, { what: 'the chats' });

  const taken = (code, key) =>
    run(
      `(() => { const e = new KeyboardEvent('keydown', { code: '${code}', key: '${key}', metaKey: true, altKey: true, bubbles: true, cancelable: true }); document.dispatchEvent(e); return e.defaultPrevented; })()`,
    );

  const esc = () =>
    run(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))`,
    );

  /** Each place a part on trial would show itself, as it stands. */
  const seen = async () => {
    const out = {};

    out.rail = await run(`!!document.querySelector('#rail [data-rail="space"]')`);
    await ctx.key('KeyL');
    await ctx.waitFor(`document.querySelectorAll('#picklist .pkrow.menu').length > 9`, { what: 'the launcher' });

    out.launcher = await run(
      `[...document.querySelectorAll('#picklist .pkrow .n')].some(row => row.textContent === 'Space')`,
    );

    await ctx.fill('#pickq', '>fish');
    await ctx.waitFor(`document.querySelector('#picklist .pkrow.action')`, { what: 'its actions' });

    out.fish = await run(
      `[...document.querySelectorAll('#picklist .pkrow.action .n')].map(row => row.textContent).find(name => /the fish/i.test(name)).split(' — ')[0]`,
    );

    await run(`document.querySelector('#pick').close()`);

    await run(
      `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', code: 'Slash', bubbles: true, cancelable: true }))`,
    );

    await ctx.waitFor(`document.querySelector('#keysheet').open`, { what: 'the keys' });

    out.keys = await read(
      `['⌥⌘X', '⌥⌘M'].filter(key => [...document.querySelectorAll('#ksbody kbd')].some(row => row.textContent === key))`,
    );

    await run(`document.querySelector('#keysheet').close()`);

    await run(
      `document.querySelector('#slist > .card[data-id="${chats[2].id}"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }))`,
    );

    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the chat’s menu' });
    out.goal = await run(`document.querySelector('#ctxm').textContent.includes('Make it a goal')`);
    await run(`document.querySelector('#ctxm').close()`);
    out.point = await run(`!!document.querySelector('.ptab.on .nav[data-nav="point"]')`);

    await run(
      `document.querySelector('.ptab.on.addr').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 700, clientY: 60 }))`,
    );

    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the tab’s menu' });

    out.tab = await read(
      `[...document.querySelectorAll('#ctxm button')].map(row => row.textContent).filter(text => /Claude|Click a thing/.test(text)).length`,
    );

    await run(`document.querySelector('#ctxm').close()`);
    out.block = await run(`!!document.querySelector('#log .offb')`);
    await ctx.cmd('Comma');
    await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });

    out.panes = await read(
      `[...document.querySelectorAll('#settings .stabs [data-tab]')].filter(tab => tab.getClientRects().length).map(tab => tab.dataset.tab).filter(tab => ['space', 'lunch'].includes(tab))`,
    );

    await ctx.fill('#sq', 'twinkling');
    out.found = await run(`document.querySelector('#snone').hidden`);
    await run(`document.querySelector('#settings').close()`);
    await run(`document.querySelector('.fhit').click()`);
    await ctx.waitFor(`!document.querySelector('#fishBox').hidden`, { what: 'the fish’s box' });

    out.box = await read(
      `({ rows: document.querySelectorAll('#fishBox .fbrow').length, field: document.querySelector('#fishAsk').getClientRects().length > 0, at: document.activeElement.id, name: document.querySelector('.fhit').title.split(' — ')[0] })`,
    );

    return out;
  };

  const press = key =>
    run(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', code: '${key}', bubbles: true, cancelable: true }))`,
    );

  const pane = async () => {
    await ctx.cmd('Comma');
    await run(`document.querySelector('#settings .stabs [data-tab="trials"]').click()`);
    await ctx.settle();
  };

  const flip = name =>
    run(
      `[...document.querySelectorAll('#spTrials .srow')].find(row => row.querySelector('b').textContent === ${JSON.stringify(name)}).querySelector('input').click()`,
    );

  // ---- a new board: none of it
  await ctx.openChat(chats[2].id);

  await run(
    `(() => { const a = Object.assign(document.createElement('a'), { href: 'http://localhost:4000/orders', textContent: 'x' }); document.querySelector('#log').append(a); a.click(); a.remove(); })()`,
  );

  await ctx.waitFor(`document.querySelector('.ptab.on.addr .nav[data-nav="give"]')`, { what: 'a page beside it' });
  assert.deepEqual([await taken('KeyX', '≈'), await taken('KeyM', 'µ')], [false, false], 'their keys are nobody’s');
  assert.equal(await run(`document.querySelector('#lunchd').open || window.peix.prefs().space`), false);

  assert.deepEqual(await seen(), {
    ...{ rail: false, launcher: false, fish: 'The fish', keys: [], goal: false, point: false, tab: 1, block: false },
    ...{ panes: [], found: false, box: { rows: 2, field: false, at: 'fishBox', name: 'The fish' } },
  });

  await ctx.settle();
  await ctx.shot('fish');
  await press('ArrowDown');

  assert.equal(
    await run(`document.activeElement.closest('.fbrow')?.dataset.id`),
    chats[0].id,
    'the arrows go from the box to its first row',
  );

  await press('ArrowDown');
  assert.equal(await run(`document.activeElement.closest('.fbrow')?.dataset.id`), chats[1].id);
  await press('z');
  assert.equal(await run(`document.activeElement.closest('.fbrow')?.dataset.id`), chats[1].id, 'a letter goes nowhere');
  await esc();
  await ctx.waitFor(`document.querySelector('#fishBox').hidden`, { what: 'the box away' });

  const tour = `document.querySelector('#tourText').textContent`;

  await run(`document.querySelector('#tourBtn').click()`);

  const said = [];

  for (let step = 0; step < 30 && (await run(`document.querySelector('#tour').open`)); step++) {
    said.push(await run(tour));
    await run(`document.querySelector('#tourNext').click()`);
  }

  assert.ok(said.length > 8, 'the tour, to its end');
  assert.deepEqual(said.join(' ').match(/Space|lunch|goal|talk about/gi), null, 'nor is any in the tour');

  // ---- each by its switch
  await pane();

  assert.deepEqual(
    await read(`[...document.querySelectorAll('#spTrials .srow:not([hidden]) b')].map(name => name.textContent)`),
    NAMES,
  );

  assert.equal(await run(`document.querySelectorAll('#spTrials input:checked').length`), 0, 'off, every one');

  await ctx.shot('pane');
  for (const name of NAMES) await flip(name);

  await ctx.waitFor(
    `document.querySelectorAll('#spTrials input:checked').length === 8 && document.querySelector('#rail [data-rail="space"]') && !document.querySelector('#stLunch').hidden && document.querySelector('.fhit').title.startsWith('Ask')`,
    { what: 'the server’s word on each' },
  );

  await ctx.settle();
  await ctx.shot('on');
  await run(`document.querySelector('#settings').close()`);

  assert.deepEqual(await seen(), {
    ...{ rail: true, launcher: true, fish: 'Ask the fish', keys: ['⌥⌘X', '⌥⌘M'], goal: true, point: true, tab: 3 },
    ...{ block: true, panes: ['space', 'lunch'], found: true },
    box: { rows: 2, field: true, at: 'fishAsk', name: 'Ask the fish' },
  });

  await esc();
  assert.equal(await taken('KeyX', '≈'), true);
  assert.equal(await run(`window.peix.prefs().space && !document.querySelector('#space').hidden`), true);

  // ---- Space off while it is there: the list is back
  await run(`document.querySelector('#settings').close()`);
  await pane();
  await flip('Space');
  await ctx.waitFor(`document.querySelector('#space').hidden && !window.peix.prefs().space`, { what: 'Space left' });
  assert.equal(await run(`!!document.querySelector('#rail [data-rail="space"]')`), false);
  await run(`document.querySelector('#settings').close()`);

  // ---- a browser from before the switches, Space set by its own hand: it says so, once
  const from = async more => {
    await run(
      `localStorage.setItem('peixairada-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('peixairada-prefs')), ...${JSON.stringify(more)} }))`,
    );

    await ctx.reload();
    await ctx.waitFor(`window.peix.prefs().trialsTold`, { what: 'the page’s own word' });
  };

  await from({ trialsTold: false });
  assert.equal((await ctx.server.api('api/fish/talk')).status, 200, 'what the server has on stays as it is');
  assert.equal(await run(`!!document.querySelector('#rail [data-rail="space"]')`), false, 'nothing of Space was set');
  await from({ trialsTold: false, spFalls: 'often' });
  await ctx.waitFor(`document.querySelector('#rail [data-rail="space"]')`, { what: 'Space kept' });

  return { said: said.length };
}
