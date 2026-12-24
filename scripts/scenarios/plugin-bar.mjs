// The bar of a tab, lent to a plugin (API 12, tab-bar.js, plugin/bar.js): one row of 36 px in a plugin's tab, every button
// of one shape. Made narrower and narrower, it gives way in one order — what it says, a part at a time, the title cut,
// the buttons from the last back, what picks the tab last —, never past its edge, and what went is in its ···, where a
// press does the same. A button that stays pressed says so, one that cannot be says why, one that reads production is
// violet. Set again, a button that did not change keeps the keys; a glyph's markup is shapes alone. It goes with its tab.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plbar-'));
const dir = join(box, 'plugins', 'desk');
const config = join(box, 'config.json');

mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'desk', api: 12, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `(() => {
  const did = window.acmeDid = [];
  const RELOAD = '<path d="M12.6 6.4A4.9 4.9 0 1 0 12.9 9.6"/><path d="M13 3v3.5H9.5"/><script>window.acmeRan = 1</' + 'script>';
  const say = (id, more = {}) => ({ id, t: id, fn: ({ at }) => did.push([id, at.length]), ...more });
  window.acmeSpec = more => ({
    title: 'orders-by-region.sql', mono: true, sub: 'staging · 1,204 rows · <b>40 ms</b>',
    lead: [say('orders', { menu: true })],
    items: [say('Run', { key: '⌘⏎' }), say('Live', { tone: 'production', tip: 'Reads production' }), say('Wrap', { on: true }),
      say('Save', { off: 'Nothing to save yet' }), say('again', { t: 'Read it again', ic: RELOAD, bare: true })],
    more: [{ t: 'Copy as CSV', fn: () => did.push(['csv']) }],
    ...more,
  });
  const desk = window.peix.ext.register('desk', { tabs: [{ kind: 'desk', title: 'Desk', icon: '<path d="M2 4h12"/>', mount: el => {
    el.innerHTML = '<div class="head"></div><p style="margin:14px">rows</p>';
    window.acmeBar = desk.bar(el.querySelector('.head'), window.acmeSpec());
  } }] });
  window.acmeDesk = desk;
})();\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: box, title: 'A chat', prompt: 'hi', reply: 'Hello.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const [chat] = fixture.chats;
  const out = { widths: {} };

  const look = () =>
    ctx.evaluate(`(() => {
      const bar = document.querySelector('.xtab .tbar');
      const shown = [...bar.querySelectorAll('.tbt, .tbb, .tbs > span')].filter(el => el.getClientRects().length);
      const edge = bar.getBoundingClientRect();
      return {
        high: edge.height,
        out: shown.some(el => el.getBoundingClientRect().right > edge.right - 11.5),
        said: [...bar.querySelectorAll('.tbs > span')].filter(el => el.getClientRects().length).map(el => el.textContent),
        title: Math.round(bar.querySelector('.tbt').getBoundingClientRect().width),
        buttons: [...bar.querySelectorAll('.tbb')].filter(el => el.getClientRects().length).map(el => el.dataset.bar),
        shapes: [...new Set([...bar.querySelectorAll('.tbb')].filter(el => el.getClientRects().length).map(el => { const css = getComputedStyle(el); return [css.height, css.borderRadius, css.borderTopWidth, css.fontSize].join(' '); }))],
      };
    })()`);

  const wide = async px => {
    await ctx.evaluate(`document.querySelector('.xtab .head').style.width = '${px}px'`);
    await ctx.settle();
    return look();
  };

  const menu = async () => {
    await ctx.evaluate(`document.querySelector('.xtab .tbar [data-more]').click()`);

    return ctx.evaluate(
      `[...document.querySelectorAll('#ctxm > :not(hr)')].map(row => (row.querySelector('.cx') || row).textContent + (row.disabled ? ' (off)' : '') + (row.ariaChecked === 'true' ? ' (on)' : ''))`,
    );
  };

  await ctx.openChat(chat.id);
  await ctx.evaluate(`window.acmeDesk.openTab(${JSON.stringify(chat.id)}, 'desk')`);
  await ctx.waitFor(`document.querySelector('.xtab .tbar .tbb')`, { what: 'the bar' });

  // ---- every width, from all of it to next to nothing
  const all = ['orders', 'Run', 'Live', 'Wrap', 'Save', 'again', '···'];

  out.full = await wide(800);
  ctx.assert.equal(out.full.high, 36);
  ctx.assert.deepEqual(out.full.buttons, all);
  ctx.assert.deepEqual(out.full.said, ['staging', '1,204 rows', '<b>40 ms</b>'], 'words, never markup');
  ctx.assert.equal(out.full.shapes.length, 1, 'one shape of button');
  await ctx.shot('wide');

  let before = out.full;

  for (let px = 780; px >= 160; px -= 20) {
    const now = await wide(px);
    const same = before.buttons.filter(id => now.buttons.includes(id));

    ctx.assert.ok(!now.out, `nothing past the edge at ${px}`);
    ctx.assert.equal(now.high, 36);
    ctx.assert.ok(now.buttons.includes('···'), 'the way to the rest');
    ctx.assert.deepEqual(now.buttons, same, `nothing comes back at ${px}`);
    if (now.buttons.length < all.length) ctx.assert.deepEqual(now.said, [], 'the words went before a button');
    if (!now.buttons.includes('orders')) ctx.assert.deepEqual(now.buttons, ['···'], 'what picks it went last');
    if (now.buttons.length < all.length) ctx.assert.ok(now.title <= 200, 'the title was cut first');
    before = now;
    out.widths[px] = [now.said.length, now.title, now.buttons.length];
  }

  // ---- what folded is in the menu, and does the same
  out.narrow = await wide(330);
  await ctx.shot('narrow');
  ctx.assert.deepEqual(out.narrow.buttons, ['orders', 'Run', '···']);
  out.menu = await menu();
  await ctx.shot('menu');

  ctx.assert.deepEqual(out.menu, [
    'staging · 1,204 rows · <b>40 ms</b>',
    'Live',
    'Wrap (on)',
    'SaveNothing to save yet (off)',
    'Read it again',
    'Copy as CSV',
  ]);

  const pick = words =>
    ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.startsWith(${JSON.stringify(words)})).click()`,
    );

  await pick('Live');
  await menu();
  await pick('Copy as CSV');
  await wide(800);
  await ctx.evaluate(`document.querySelector('.xtab [data-bar="orders"]').click()`);
  await ctx.evaluate(`document.querySelector('.xtab [data-bar="Save"]').click()`);
  out.did = await ctx.evaluate(`window.acmeDid`);
  ctx.assert.deepEqual(out.did, [['Live', 2], ['csv'], ['orders', 2]], 'each its own, and never the one that is off');

  // ---- what each is
  out.say = await ctx.evaluate(`(() => {
    const at = id => document.querySelector('.xtab [data-bar="' + id + '"]');
    return { wrap: at('Wrap').getAttribute('aria-pressed'), save: [at('Save').getAttribute('aria-disabled'), at('Save').dataset.tip ?? at('Save').title],
      run: at('Run').dataset.tip ?? at('Run').title, again: [at('again').textContent, at('again').ariaLabel, at('again').querySelectorAll('script').length],
      live: getComputedStyle(at('Live')).color === getComputedStyle(Object.assign(document.body.appendChild(document.createElement('i')), { style: 'color: var(--visit)' })).color, ran: window.acmeRan ?? null };
  })()`);

  ctx.assert.deepEqual(out.say, {
    wrap: 'true',
    save: ['true', 'Nothing to save yet'],
    run: '⌘⏎',
    again: ['', 'Read it again', 0],
    live: true,
    ran: null,
  });

  // ---- set again: the keys stay where they were, what is the same is not drawn again
  out.set = await ctx.evaluate(`(() => {
    const run = document.querySelector('.xtab [data-bar="Run"]');
    run.focus();
    window.acmeBar.set(window.acmeSpec());
    const same = document.activeElement === run;
    window.acmeBar.set(window.acmeSpec({ sub: 'live · 9 rows' }));
    return { same, keys: document.activeElement.dataset.bar, sub: document.querySelector('.xtab .tbs').textContent };
  })()`);

  ctx.assert.deepEqual(out.set, { same: true, keys: 'Run', sub: 'live9 rows' });

  await ctx.evaluate(`document.documentElement.dataset.theme = 'dark'`);
  await ctx.settle();
  await ctx.shot('dark');

  // ---- it goes with its tab, and a box that is none is refused
  out.refused = await ctx.evaluate(
    `(() => { try { window.acmeDesk.bar('.head', {}); } catch (error) { return error.message; } })()`,
  );

  ctx.assert.match(out.refused, /^bar: a box to draw in/);
  await ctx.evaluate(`document.querySelector('.ptab[data-tab="x:desk:desk"] .x').click()`);
  await ctx.waitFor(`!document.querySelector('.tbar')`, { what: 'the bar gone with its tab' });
  return out;
}
