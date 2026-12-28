// GitHub's page as a tab of the open PR (2026-12-28, prs/github.js), on the made-up GitHub of scripts/pr-desk.mjs and the
// app's bridge stood in for. What this checks: in a browser the PR's number opens a window and there is no such tab; in the
// app it opens the page on a tab of the PR, the shell given its box, its key and the keys, with the PR's foot still under
// it; a press on the board takes the keys back, one in the page gives them; the bar's buttons name that page, and follow it
// where it goes; ⌥-click goes to the browser and moves nothing; a new window is loaded in it, one behind goes to the
// browser; esc and ⌘W are a step back to Overview, the list with the keys, and then out; another PR starts at Overview; what
// a press says brings Overview back; left and come back to, the page is there; GitHub left to the browser in Settings, the
// number is the browser's again.
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard();

export const meta = desk.meta;

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const { assert } = ctx;
  const url = prUrl('acme/widgets#72');
  const key = `pp:${url}`;

  const ready = async () => {
    await ctx.waitFor(`document.querySelectorAll('#pplist .pprow').length === 5`, {
      what: 'the list',
      timeout: 20_000,
    });

    await run(`document.querySelector('.pprow[data-url="${url}"]').click()`);
    await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="review"]')`, { what: 'the PR' });
  };

  const views = () =>
    run(`[...document.querySelectorAll('.ppviews [role="tab"]')].map(b => b.textContent.replace(/ .*/, '')).join()`);

  const front = () => run(`document.querySelector('.ppviews [aria-selected="true"]').dataset.view`);

  const number = (opts = {}) =>
    run(
      `document.querySelector('#pphead .ppref').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...${JSON.stringify(opts)} }))`,
    );

  // ---- a browser: a window of its own
  await run(`window.open = opened => { (window.__opened ||= []).push(opened); return null; }`);
  await ctx.key('KeyY');
  await ready();
  assert.equal(await views(), 'Overview,Changes,Claude', 'no such tab');
  await number();
  assert.deepEqual(await run(`window.__opened`), [url]);
  assert.equal(await front(), 'about');

  // ---- the app, stood in for
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => { window.__posts.push(m); } } } };`,
  });

  await ctx.reload();
  const last = type => run(`window.__posts.filter(m => m.type === '${type}').at(-1) || null`);

  const paned = (test, what) =>
    ctx.waitFor(`(pane => ${test})(window.__posts.filter(m => m.type === 'pane').at(-1))`, { what });

  if (!(await run(`document.querySelector('#main').classList.contains('prs')`))) await ctx.key('KeyY');
  await ready();
  assert.equal(await views(), 'Overview,Changes,GitHub,Claude');
  await number();

  await paned(
    `pane.panes[0]?.key === ${JSON.stringify(key)} && pane.focus === ${JSON.stringify(key)}`,
    'its page, with the keys',
  );

  await ctx.settle();
  assert.equal(await front(), 'gh');

  const box = await run(
    `(r => ({ left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }))(document.querySelector('#ppwebin').getBoundingClientRect())`,
  );

  const { key: _key, ...placed } = (await last('pane')).panes[0];

  assert.deepEqual(placed, box, 'over its box');
  assert.ok(box.width > 300 && box.height > 300, JSON.stringify(box));

  const foot = await run(`document.querySelector('#ppfoot').getBoundingClientRect().top`);

  assert.ok(foot >= box.top + box.height - 1, 'what the PR asks is under it');
  assert.equal(await run(`document.querySelector('#ppbody').checkVisibility()`), false);
  await ctx.shot('github');

  // ---- whose the keys are
  await run(`document.querySelector('#pplist').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
  await paned(`pane.panes.length === 1 && pane.focus === null`, 'the board’s');
  await run(`window.peixPaneFocus(${JSON.stringify(key)})`);
  await paned(`pane.focus === ${JSON.stringify(key)}`, 'the page’s, pressed');

  // ---- its bar
  await run(`window.peixPaneUrl(${JSON.stringify(key)}, '${url}/files')`);

  await ctx.waitFor(`document.querySelector('#ppwebbar .tbs').textContent.endsWith('/pull/72/files')`, {
    what: 'where it is now',
  });

  await run(`document.querySelector('#ppwebbar [data-bar="back"]').click()`);
  assert.deepEqual(await last('nav'), { type: 'nav', what: 'back', key });
  await run(`document.querySelector('#ppwebbar [data-bar="out"]').click()`);
  assert.deepEqual(await last('nav'), { type: 'nav', what: 'external', key });

  // ---- windows it asks for
  assert.equal(
    await run(`window.peixPaneOpen(${JSON.stringify(key)}, 'https://github.com/acme/widgets', false)`),
    false,
  );

  assert.equal(await last('external'), null);
  assert.equal(await run(`window.peixPaneOpen(${JSON.stringify(key)}, 'https://github.com/acme/widgets', true)`), true);
  assert.equal((await last('external')).url, 'https://github.com/acme/widgets');

  // ---- ⌥: the browser, and nothing here moves
  await run(`window.peixKey('Escape')`);
  await paned(`!pane.panes.length`, 'esc: the page down');
  assert.equal(await front(), 'about');
  assert.equal(await run(`document.activeElement.id`), 'pplist', 'the list has the keys');
  await number({ altKey: true });
  assert.equal((await last('external')).url, url);
  assert.equal(await front(), 'about');

  // ---- ⌘W the same, then the place
  await run(`document.querySelector('.ppviews [data-view="gh"]').click()`);
  await paned(`pane.panes[0]?.key === ${JSON.stringify(key)}`, 'by its tab');
  await ctx.cmd('KeyW');
  await paned(`!pane.panes.length`, '⌘W: the page down');
  assert.equal(await run(`document.querySelector('#prs').hidden`), false);

  // ---- left and come back to
  await number();
  await paned(`pane.panes[0]?.key === ${JSON.stringify(key)}`, 'its page');
  await ctx.key('KeyY');
  await paned(`!pane.panes.some(one => one.key === ${JSON.stringify(key)})`, 'gone with the place');
  await ctx.key('KeyY');
  await paned(`pane.panes[0]?.key === ${JSON.stringify(key)}`, 'there again');

  // ---- what a press says is on Overview
  await run(`document.querySelector('#ppfoot [data-pp="away"]').click()`);

  await ctx.waitFor(`document.querySelector('#ppbody .pplead')?.textContent.startsWith('Put away.')`, {
    what: 'what came of it',
  });

  await paned(`!pane.panes.length`, 'the page aside');
  await run(`document.querySelector('#ppfoot [data-pp="back"]').click()`);
  await ctx.waitFor(`document.querySelector('#pptabs .n').textContent === '5'`, { what: 'brought back' });

  // ---- another PR starts at Overview
  await number();
  await paned(`pane.panes.length === 1`, 'its page');
  await run(`document.querySelector('.pprow[data-url="${prUrl('acme/alpha#40')}"]').click()`);
  await paned(`!pane.panes.length`, 'the other PR');
  assert.equal(await front(), 'about');

  // ---- GitHub left to the browser
  await run(`document.querySelector('#pagesPick [data-out="1"]').click()`);
  await run(`document.querySelector('#boardSites').value = 'docs.acme.dev'`);
  await run(`document.querySelector('#boardSites').dispatchEvent(new Event('change', { bubbles: true }))`);
  await run(`document.querySelector('.pprow[data-url="${url}"]').click()`);
  assert.equal(await views(), 'Overview,Changes,Claude');
  await run(`window.__posts.length = 0`);
  await number();
  assert.equal((await last('external')).url, url);
}
