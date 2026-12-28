// A PR's chat beside it, or on a tab of it (2026-12-28, prs/claude.js), on the made-up GitHub of scripts/pr-desk.mjs and the
// fake claude. What this checks: ⌘2 puts the PR's own chat beside it, the PR still open, and the chat you came from is back
// when you leave; it is the chat itself, resumed and written to there; ⌘1 and ⌘2 say whose the keys are; a key that opens
// something in a chat opens it there, and ⌘W is that tab's first; going down the list goes through the chats, once you
// stay, and never takes the list's keys; a PR no chat has offers to start one, its words yours to change, in the PR's
// checkout, and it is that PR's from then on, through a /clear too; with no checkout here it says so; a narrow window has
// it on a tab, over the PR's own box; a chat opened from somewhere else shuts the place.
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture, prLinkLine } from '../fixture.mjs';
import { deskBoard, deskRepo, prUrl } from '../pr-desk.mjs';

const { root, cwd } = deskRepo();
const desk = deskBoard({ env: { ORG_DIR: root } });
const MINE = 'acme/widgets#61';
const THEIRS = 'acme/widgets#72';
const ELSEWHERE = 'acme/alpha#40';

const fixture = tmpDir('peix-desk-chats-');

const { chats } = makeFixture(fixture, [
  { cwd, title: 'Retry the export', lines: id => [prLinkLine({ id, url: prUrl(MINE) })] },
  { cwd: join(root, 'widgets'), title: 'Something else' },
]);

const [home, other] = chats;

export const meta = { ...desk.meta, fixture, fake: true };

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const { assert } = ctx;
  const row = key => `document.querySelector('.pprow[data-url="${prUrl(key)}"]')`;
  const pick = key => run(`${row(key)}.click()`);

  const rect = id =>
    run(
      `(r => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }))(document.querySelector('${id}').getBoundingClientRect())`,
    );

  const shows = id => run(`document.querySelector('${id}').checkVisibility()`);
  const current = () => run(`window.peix.state().current`);
  const place = () => run(`!document.querySelector('#prs').hidden`);
  const open = () => run(`document.querySelector('#pphead .ppref').textContent`);
  const keys = () => run(`document.activeElement.closest('#prs, #chat, #ppstart')?.id || ''`);
  const until = (js, what, timeout = 10_000) => ctx.waitFor(js, { what, timeout });

  const said = text =>
    until(
      `${JSON.stringify(text)} && [...document.querySelectorAll('#ppstart .pslead')].some(p => p.textContent.includes(${JSON.stringify(text)}))`,
      `“${text}”`,
    );

  await ctx.openChat(other.id);
  await ctx.key('KeyY');
  await until(`document.querySelectorAll('#pplist .pprow').length === 5`, 'the list', 20_000);
  await pick(MINE);
  await until(`document.querySelector('#ppbody textarea')`, 'the PR');
  assert.equal(await shows('#chat'), false, 'the PR alone');

  // ---- ⌘2: its chat beside it
  await ctx.cmd('Digit2');
  await until(`document.querySelector('#log').dataset.sid === '${home.id}'`, 'its chat');
  await ctx.settle();
  const sheet = await rect('#prs');
  const beside = await rect('#chat');

  assert.equal(await place(), true, 'the PR is still there');
  assert.equal(await open(), 'widgets#61');
  assert.ok(beside.left >= sheet.right + 4 && beside.right - beside.left > 400, JSON.stringify({ sheet, beside }));
  assert.equal(Math.round(beside.top), Math.round(sheet.top));
  assert.ok(await shows('#ppbody textarea'), 'the comment to read');
  await ctx.shot('beside');

  // ---- the chat itself: resumed and written to there
  await run(`document.querySelector('#resume button').click()`);
  await until(`window.peix.session('${home.id}')?.terminal`, 'its drawer', 20_000);
  await until(`document.activeElement.closest('#chat .xterm')`, 'the keys in it');
  await ctx.type('what does mara mean?\r');
  await until(`window.peix.screen(0).some(line => line.includes('what does mara mean?'))`, 'what was typed');
  assert.equal(await place(), true);

  // ---- whose the keys are
  await ctx.cmd('Digit1');
  assert.equal(await run(`document.activeElement.id`), 'pplist', '⌘1: the PR’s');
  await ctx.cmd('Digit2');
  assert.equal(await keys(), 'chat', '⌘2: its Claude’s');

  // ---- a zsh opens there, and ⌘W is its own
  await ctx.key('KeyT');
  await until(`document.querySelectorAll('#ptabs .ptab').length === 2`, 'a zsh on a tab of it');
  assert.equal(await place(), true, 'beside the PR');
  await ctx.cmd('KeyW');

  await until(
    `document.querySelectorAll('#ptabs .ptab').length === 1 || document.querySelector('#ptabs').hidden`,
    'the zsh gone',
  );

  assert.equal(await place(), true, 'and the PR not');
  assert.equal(await shows('#chat'), true, 'nor its chat');

  // ---- down the list: the next one's chat, the list with the keys
  await ctx.cmd('Digit1');
  await pick(ELSEWHERE);
  await said('No chat has alpha#40. Its repo is not on this Mac');
  assert.equal(await shows('#chat'), false);

  assert.equal(
    await run(`document.querySelector('#ppstart textarea').value`),
    `look at ${prUrl(ELSEWHERE)} and say what it needs`,
  );

  await ctx.shot('none');
  await pick(MINE);
  await until(`document.querySelector('#chat').checkVisibility()`, 'its chat again');
  await ctx.settle();
  assert.notEqual(await keys(), 'chat', 'which takes no keys');

  // ---- one is started, in the PR's checkout, with your words
  await pick(THEIRS);
  await said('No chat has widgets#72.');
  await until(`document.querySelector('#ppstart .btn.main').textContent === 'Start a chat in widgets'`, 'where');
  assert.equal(await run(`document.querySelector('#ppstart textarea').value`), `review ${prUrl(THEIRS)}`);
  await ctx.fill('#ppstart textarea', 'only the tests, please');
  await run(`document.querySelector('#ppstart .btn.main').click()`);

  await until(
    `document.querySelector('#chat').checkVisibility() && window.peix.session(window.peix.state().current)?.terminal`,
    'the new chat',
    20_000,
  );

  const begun = await current();

  assert.ok(![home.id, other.id].includes(begun));
  assert.equal(await open(), 'widgets#72');

  await until(
    `window.peix.screen(0).some(line => line.includes('only the tests, please'))`,
    'your words, first',
    20_000,
  );

  await until(`document.activeElement.closest('#chat .xterm')`, 'the keys in it');
  assert.equal(await run(`window.peix.session('${begun}').cwd`), cwd);
  await ctx.shot('started');

  // ---- /clear: another chat to the board, this PR's still
  await ctx.type('/clear\r');
  await until(`window.peix.state().current !== '${begun}'`, 'the chat it became', 20_000);
  await ctx.settle();
  assert.equal(await place(), true, 'the PR stays');
  assert.equal(await shows('#chat'), true, 'and its chat beside it');

  // ---- put away, and left: the chat you came from
  await ctx.cmd('Digit1');
  await ctx.cmd('KeyW');
  assert.equal(await shows('#chat'), false, '⌘W: its chat first');
  assert.equal(await place(), true);
  await ctx.key('KeyY');

  await until(
    `document.querySelector('#prs').hidden && window.peix.state().current === '${other.id}'`,
    'where you were',
  );

  // ---- a narrow window: on a tab, over the PR's box
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 900,
    height: 760,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.key('KeyY');
  await pick(MINE);
  await ctx.cmd('Digit2');
  await until(`document.querySelector('#chat').checkVisibility()`, 'its chat on a tab');
  await ctx.settle();
  assert.equal(await run(`document.querySelector('.ppviews [aria-selected="true"]').textContent`), 'Claude');
  const box = await rect('#ppchat');
  const over = await rect('#chat');

  for (const side of ['left', 'top', 'right', 'bottom']) {
    assert.ok(Math.abs(box[side] - over[side]) < 1, JSON.stringify({ box, over }));
  }

  assert.equal(await shows('#shead'), false, 'the PR’s head is enough');
  await ctx.shot('tab');
  await ctx.cmd('Digit1');
  await run(`window.peixKey('Escape')`);

  assert.equal(
    await run(`document.querySelector('.ppviews [aria-selected="true"]').textContent`),
    'Overview',
    'esc: a step back',
  );

  assert.equal(await shows('#chat'), false);

  // ---- a chat opened from elsewhere is in its own column
  await ctx.cmd('Digit2');
  await ctx.openChat(other.id);
  await until(`document.querySelector('#prs').hidden`, 'the place shut');
  assert.equal(await current(), other.id);

  // ---- in the app: a page of the chat's and one of the PR's, side by side, and one of them with the keys at most
  await ctx.send('Emulation.clearDeviceMetricsOverride');

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => { window.__posts.push(m); } } } };`,
  });

  await ctx.reload();
  const paned = (test, what) => until(`(pane => ${test})(window.__posts.filter(m => m.type === 'pane').at(-1))`, what);
  const pages = `pane.panes.map(one => one.key.split(':')[0]).join()`;

  if (!(await place())) await ctx.key('KeyY');
  await until(`${row(MINE)}`, 'the list');
  await pick(MINE);
  await ctx.cmd('Digit2');
  await until(`document.querySelector('#log').dataset.sid === '${home.id}'`, 'its chat');
  await ctx.key('KeyG');
  await paned(`${pages} === 'gh' && pane.focus?.startsWith('gh:')`, 'the chat’s page, with the keys');
  await run(`document.querySelector('#pphead .ppref').click()`);
  await paned(`${pages} === 'pp,gh' && pane.focus?.startsWith('pp:')`, 'the PR’s too, and they are its');
  await ctx.settle();

  assert.ok(
    await run(
      `(([one, two]) => one.left + one.width <= two.left)(window.__posts.filter(m => m.type === 'pane').at(-1).panes)`,
    ),
    'neither over the other',
  );

  await run(`window.peixPaneFocus(window.__posts.filter(m => m.type === 'pane').at(-1).panes[1].key)`);
  await run(`document.querySelector('#pplist').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
  await paned(`pane.focus === null`, 'the board’s');
  await ctx.key('KeyY');
  await paned(`!pane.panes.length`, 'both gone with the place');
}
