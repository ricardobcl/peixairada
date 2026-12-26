// ⌥⌘Y, the PRs place (2026-12-22), on the made-up GitHub of scripts/pr-desk.mjs, with no chat on the board: every PR that
// waits on you is there all the same. What this checks: the rail has the place always, a dot on it and no number while
// something waits; Your turn by what there is to do, in order, its number its rows' alone; what had no news in two weeks
// folded, and counted nowhere; the first one open beside the list; Their turn with yours, other people's and the drafts;
// Your teams with no number, by repo; ↑↓ go from row to row and open each, E puts one away and Bring it back brings it
// back, and the way on is then where it stood; the foot names the keys that would do something; a word finds a PR in any tab, by its title, its author or its number, and says so when there is none; a PR's link
// opens GitHub; a stack is one row, its layers in the PR; a failed read keeps the list and says when it is from; nothing
// left says so, with the way to what waits on others; a narrow window shows one column, with the way back; Esc and the
// rail bring the chats back; the way on after GitHub is read again is where you were.
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard();

export const meta = desk.meta;

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const json = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const { assert } = ctx;

  /** The list as drawn: each group's name and its rows by number, a fold's name alone. */
  const list = () =>
    json(
      `[...document.querySelectorAll('#pplist .ppg')].map(g => [(g.querySelector('.ppgh, .ppfold').textContent).replace(/^›/, ''), ...[...g.querySelectorAll('.pprow small')].map(s => s.textContent)])`,
    );

  const open = () => run(`document.querySelector('#pphead h2')?.textContent || ''`);
  const pick = key => run(`document.querySelector('.pprow[data-url="${prUrl(key)}"]').click()`);
  const tab = name => run(`document.querySelector('#pptabs [data-tab="${name}"]').click()`);
  const text = selector => run(`document.querySelector('${selector}')?.textContent || ''`);

  /** A key where the keys are, as a hand presses it. */
  const press = key =>
    run(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', code: '${key === 'e' ? 'KeyE' : key}', bubbles: true, cancelable: true }))`,
    );

  const size = (width, height) =>
    ctx.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  await run(`window.open = url => { (window.__opened ||= []).push(url); return null; }`);

  // ---- the rail: there with no chat at all, and its dot once GitHub has been read
  assert.equal(await run(`document.querySelector('#rail [data-place="prs"]').hidden`), false);
  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#main').classList.contains('prs')`, { what: 'the place' });

  await ctx.waitFor(
    `document.querySelectorAll('#pplist .pprow').length === 5 && document.querySelector('#ppbody textarea')`,
    {
      what: 'the five that wait, the first one open',
      timeout: 20_000,
    },
  );

  await ctx.settle();

  assert.deepEqual(await list(), [
    ['Reply', 'widgets#61 · mara asked for changes'],
    ['Fix', 'alpha#40 · a check fails'],
    ['Review', 'widgets#72 · joel asked you', 'bravo#18 · changed after you approved'],
    ['Merge', 'alpha#44 · priya approved it'],
    ['No news in two weeks: 2'],
  ]);

  assert.equal(await text('#pplist .pprow .ppquick'), 'Reply', 'a row’s button is its step');
  assert.equal(await text('#pptabs .n'), '5', 'its number is the rows');
  assert.equal(await open(), 'Retry a failed export before giving up', 'the first of all is open');

  assert.deepEqual(
    await json(`(m => [!!m, m?.textContent])(document.querySelector('#rail [data-place="prs"] .rdot:not([hidden])'))`),
    [true, ''],
    'a dot, no number',
  );

  assert.equal(
    await run(
      `getComputedStyle(document.querySelector('#chat')).display + getComputedStyle(document.querySelector('#sessions')).display`,
    ),
    'nonenone',
    'in the place of both columns',
  );

  // ---- the folds
  await run(`document.querySelector('.ppfold[data-fold="older"]').click()`);
  assert.deepEqual((await list()).at(-1).slice(1), ['alpha#12 · kenji asked you', 'bravo#3 · joel approved it']);
  await run(`document.querySelector('.ppfold[data-fold="older"]').click()`);

  // ---- the keys
  await run(`document.querySelector('#pplist').focus()`);
  await press('ArrowDown');
  await ctx.waitFor(`document.querySelector('.pprow.sel')?.dataset.url === '${prUrl('acme/alpha#40')}'`, { what: '↓' });
  await ctx.waitFor(`document.querySelector('.pplog')`, { what: 'what its check said' });
  await press('ArrowDown');
  await press('e');

  await ctx.waitFor(`document.querySelector('#ppbody .pplead')?.textContent.startsWith('Put away.')`, {
    what: 'E: put away',
  });

  await ctx.waitFor(`document.querySelector('#pptabs .n').textContent === '4'`, { what: 'one fewer' });
  assert.ok((await list()).some(([name]) => name === 'Put away: 1'));
  await run(`document.querySelector('#ppfoot [data-pp="back"]').click()`);
  await ctx.waitFor(`document.querySelector('#pptabs .n').textContent === '5'`, { what: 'brought back' });

  // …and once it is gone the way on is where it stood: ↓ the one that took its place, ↑ the one over it, ⏎ what Next names
  const keys = () => text('.ppkeys');

  const putAway = async () => {
    await press('e');
    await ctx.waitFor(`document.querySelector('#pptabs .n').textContent === '4'`, { what: 'its row gone' });
  };

  const bringBack = async () => {
    await pick('acme/alpha#40');
    await run(`document.querySelector('.ppfold[data-fold="away"][aria-expanded="false"]')?.click()`); // open from here on
    await pick('acme/widgets#72');
    await run(`document.querySelector('#ppfoot [data-pp="back"]').click()`);
    await ctx.waitFor(`document.querySelector('#pptabs .n').textContent === '5'`, { what: 'brought back' });
    await run(`document.querySelector('#pplist').focus()`);
  };

  assert.equal(await keys(), '↑↓ move ⏎ do it E not now');
  await putAway();
  assert.equal(await keys(), '↑↓ move ⏎ do it', 'E would do nothing now');
  await press('ArrowDown');
  assert.equal(await open(), 'Let the cache expire by itself', '↓: the one that took its place');
  await bringBack();
  await putAway();
  await press('ArrowUp');
  assert.equal(await open(), 'Round amounts the same way everywhere', '↑: the one over it');
  await bringBack();
  await putAway();
  assert.match(await text('#ppfoot .btn.main'), /^Next: Let the cache expire by itself/);
  await press('Enter');
  assert.equal(await open(), 'Let the cache expire by itself', '⏎: what the solid button says');
  await bringBack();
  await press('/');
  assert.equal(await run(`document.activeElement.id`), 'ppq', '/ finds');
  await press('Escape');

  // ---- whose turn else
  await tab('theirs');

  assert.deepEqual(await list(), [
    ['Yours', 'widgets#65 · waiting on kenji'],
    ['Other people’s', 'bravo#21 · tomas asked you, but its checks fail', 'widgets#58 · waiting on joel'],
    ['Drafts: 1'],
  ]);

  assert.equal(await keys(), '↑↓ move', 'nothing here for the other two to do');

  await tab('teams');
  await ctx.waitFor(`document.querySelectorAll('#pplist .pprow').length === 3`, { what: 'the teams’' });

  assert.deepEqual(await list(), [
    ['bravo', 'bravo#25 · by mara'],
    ['widgets', 'widgets#80 · by kenji', 'widgets#81 · by tomas'],
  ]);

  assert.equal(await text('#pptabs [data-tab="teams"]'), 'Your teams', 'no number on it');

  // ---- found, in any tab
  await run(`document.querySelector('#pplist').focus()`);
  await ctx.cmd('KeyF');
  assert.equal(await run(`document.activeElement.id`), 'ppq', '⌘F is the place’s own field');
  await ctx.fill('#ppq', 'joel');
  await ctx.waitFor(`document.querySelectorAll('#pplist .pprow').length === 2`, { what: 'joel’s' });
  assert.equal((await list())[0][0], 'Found');
  await ctx.fill('#ppq', '#80');
  await ctx.waitFor(`document.querySelectorAll('#pplist .pprow').length === 1`, { what: 'by its number' });
  await ctx.fill('#ppq', 'nothing like it');
  assert.equal(await text('#pplist'), 'No PR here has that in its title, repo or author.');
  await press('Escape');
  assert.equal(await run(`document.querySelector('#ppq').value`), '', 'esc clears it first');
  await tab('yours');

  // ---- its link
  await pick('acme/widgets#72');
  await run(`document.querySelector('#pphead .ppref').click()`);
  assert.deepEqual(await json(`window.__opened`), [prUrl('acme/widgets#72')]);

  // ---- a failed read: the list stands, and says from when
  const fail = join(desk.root, 'fail');

  writeFileSync(fail, '');
  assert.ok(existsSync(fail));
  await ctx.sleep(3100); // ↻ asks again only after a few seconds
  await run(`document.querySelector('#ppfootl [data-again]').click()`);
  await ctx.waitFor(`document.querySelector('.ppwarn')`, { what: 'the warning' });

  assert.match(
    await text('.ppwarn span'),
    /^GitHub did not answer in time \(502\)\. This is how things were at \d\d:\d\d\.$/,
  );

  assert.equal(await run(`document.querySelectorAll('#pplist .pprow').length`), 5);
  await ctx.shot('failure');

  // ---- a stack: one row, its layers in the PR
  rmSync(fail);

  desk.write(prs => {
    const on = position => ({ stack: { number: 44, size: 2 }, stackEntry: { position } });

    Object.assign(prs['acme/alpha#44'], on(1), { updatedAt: desk.iso(0) });
    Object.assign(prs['acme/alpha#40'], on(2), { updatedAt: desk.iso(0) });
  });

  await run(`document.querySelector('.ppwarn [data-again]').click()`);
  await ctx.waitFor(`!document.querySelector('.ppwarn')`, { what: 'read again' });

  await ctx.waitFor(`document.querySelectorAll('#pplist .pprow').length === 4`, {
    what: 'the two of alpha in one row',
  });

  const row = (await list()).flat().find(line => /in a stack/.test(line));

  assert.equal(row, 'alpha, 2 in a stack · #40: a check fails', 'it stands for the layer there is work on');
  await pick('acme/alpha#40');

  assert.deepEqual(
    await json(
      `[...document.querySelectorAll('.ppstack button')].map(b => [b.querySelector('span').textContent, b.getAttribute('aria-pressed')])`,
    ),
    [
      ['Name the export after its month', 'false'],
      ['Round amounts the same way everywhere', 'true'],
    ],
  );

  await run(`document.querySelector('.ppstack button').click()`);
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="sure"]')`, { what: 'the layer under it, to merge' });
  await ctx.shot('stack');

  // ---- a narrow window: one column, and the way back
  await size(640, 720);
  await ctx.settle();

  const columns = () =>
    json(`['.pplcol', '.ppdcol'].map(c => getComputedStyle(document.querySelector(c)).display !== 'none')`);

  await run(`document.querySelector('#pplist').focus()`);

  if (await run(`document.querySelector('#prs').dataset.side === 'pr'`)) {
    await run(`document.querySelector('.ppall').click()`);
  }

  assert.deepEqual(await columns(), [true, false]);
  await pick('acme/bravo#18');
  assert.deepEqual(await columns(), [false, true]);
  await ctx.waitFor(`document.querySelector('.ppcode .add')`, { what: 'what changed since' });

  assert.equal(
    await run(`document.querySelector('#prs').scrollWidth - document.querySelector('#prs').clientWidth`),
    0,
    'nothing wider than the window',
  );

  await ctx.shot('narrow');
  await press('Escape');
  assert.deepEqual(await columns(), [true, false], 'esc: back to the list');
  await size(1280, 800);

  // ---- nothing left
  desk.write(prs => {
    for (const key of Object.keys(prs)) if (key !== 'acme/widgets#65') delete prs[key];
  });

  await ctx.sleep(3100);
  await run(`document.querySelector('#ppfootl [data-again]').click()`);
  await ctx.waitFor(`document.querySelector('.ppempty b')`, { what: 'nothing waits', timeout: 15_000 });
  assert.equal(await text('.ppempty'), 'Nothing waits on youOne PR waits on someone else.See it');

  assert.equal(
    await run(`!!document.querySelector('#rail [data-place="prs"] .rdot:not([hidden])')`),
    false,
    'and no dot',
  );

  await ctx.shot('empty');
  await run(`document.querySelector('.ppempty .btn').click()`);
  await ctx.waitFor(`document.querySelectorAll('#pplist .pprow').length === 1`, { what: 'the one on kenji' });

  // ---- the way out
  await run(`document.querySelector('#pplist').focus()`);
  await press('Escape');

  await ctx.waitFor(
    `document.querySelector('#prs').hidden && !document.querySelector('#main').classList.contains('prs')`,
    { what: 'the chats' },
  );

  assert.notEqual(await run(`getComputedStyle(document.querySelector('#sessions')).display`), 'none');
}
