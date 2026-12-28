// A pane's own + (2026-12-14; another of the kind in front from 2026-12-10): split, every strip ends in a + whatever is
// in front, and a press opens the header's list of kinds, headed for this pane, each with its key. What it opens lands
// in that pane, whichever pane the keys were in: a new zsh there, never a new pane (Auto-tiling on or not), the
// timeline there, and the timeline already open in another pane moved there. One pane, the header's ＋ is the one. In
// the app (its bridge faked here) the list has a web page and the PR, which land in their pane too.
import { userInfo } from 'node:os';
import { basename } from 'node:path';

export const meta = { server: true, fake: true, fixture: 'auto', prefs: { autoTile: true } };

const LOGIN = basename(userInfo().shell || 'zsh'); // the login shell the server names a tab by (LOGIN_SHELL): never "zsh" here

const rows = `[...document.querySelectorAll('#ctxm > *')].map(el => el.matches('hr') ? '—' : el.matches('.chd') ? '# ' + el.textContent : el.querySelector('.cx').textContent + ' ' + (el.querySelector('.ckk')?.textContent || ''))`;

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.evaluate(`location.reload()`);

  await ctx.waitFor(`window.__posts && document.querySelectorAll('.card').length > 0`, {
    what: 'the board again, with the bridge',
  });

  const kinds = () => ctx.peix('state().strips').then(strips => strips.map(keys => keys.map(key => key.split(':')[0])));

  const plus = () =>
    ctx
      .evaluate(`JSON.stringify(['#ptabs', '#ptabsB'].map(id => !!document.querySelector(id + ' .pnew')))`)
      .then(JSON.parse);

  const pick = async (strip, name) => {
    await ctx.evaluate(`document.querySelector('${strip} .pnew').click()`);
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: `the list of ${strip}'s +` });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(b => b.querySelector('.cx')?.textContent === ${JSON.stringify(name)}).click()`,
    );
  };

  await ctx.openChat(two.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  ctx.assert.deepEqual(await plus(), [false, false], 'one pane: no strip, the header’s ＋');

  // ⌥⌘T: a zsh beside claude — a + on both strips, whatever is in front
  await ctx.key('KeyT');
  await ctx.waitFor(`window.peix.state().split === true && window.peix.term(1).ws === 1`, { what: 'the zsh beside' });
  ctx.assert.deepEqual(await plus(), [true, true], 'split: a + on each strip, over claude too');
  const tree = await ctx.peix('state().tiles');

  // the keys in claude's pane, the + of the zsh's pressed: its list, headed for this pane, each kind with its key
  await ctx.cmd('Digit1');
  await ctx.settle(); // the strips where they stay: the list is put under the + as it stands at the press
  await ctx.evaluate(`document.querySelector('#ptabsB .pnew').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'its list' });
  await ctx.settle();
  out.list = await ctx.evaluate(rows);

  ctx.assert.deepEqual(
    out.list.filter(row => !/VS Code|GitHub|web page/.test(row)),
    [
      '# A new tab in this pane',
      `Another ${LOGIN} ⌥⌘⇧T`,
      'Changes ⌥⌘D',
      'Timeline ⌥⌘J',
      'Its files ',
      '—',
      `A ${LOGIN} in a new pane beside ⌘D`,
      `A ${LOGIN} in a new pane below ⇧⌘D`,
    ],
    'the kinds, for this pane, each with its key',
  );

  ctx.assert.deepEqual(
    out.list.filter(row => /VS Code|GitHub|web page/.test(row)),
    ['VS Code Web ⌥⌘E', 'Its PR on GitHub ⌥⌘G', 'A web page ⌘T'],
    'in the app, the editor, its PR and a page',
  );

  out.place = await ctx.evaluate(
    `(([m, b]) => ({ right: Math.round(b.right - m.right), below: Math.round(m.top - b.bottom) }))([document.querySelector('#ctxm').getBoundingClientRect(), document.querySelector('#ptabsB .pnew').getBoundingClientRect()])`,
  );

  ctx.assert.deepEqual(out.place, { right: 0, below: 4 }, 'under the +, its right edge at the +’s');
  await ctx.shot('1-list', { x: 700, y: 0, width: 1000, height: 420 });

  // a press on the + with its list up shuts it
  const at = await ctx.evaluate(
    `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector('#ptabsB .pnew').getBoundingClientRect())`,
  );

  for (const type of ['mousePressed', 'mouseReleased']) {
    await ctx.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  }

  await ctx.settle();
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#ctxm').open`), false, 'a press on the + shuts it');
  await ctx.sleep(450); // past ctxJustShut's moment: the next press opens it again

  // Another zsh: on that strip, in front, the keys with it — no pane cut, Auto-tiling on
  await pick('#ptabsB', `Another ${LOGIN}`);

  await ctx.waitFor(`window.peix.state().strips[1]?.length === 2 && window.peix.term(1).ws === 1`, {
    what: 'a second zsh on that strip, attached',
  });

  ctx.assert.deepEqual(await kinds(), [['chat'], ['shell', 'shell']], 'two zsh tabs on the right, claude alone left');
  ctx.assert.equal(await ctx.peix('state().focusG'), 1, 'the keys went to it');
  ctx.assert.deepEqual(await ctx.peix('state().tiles'), tree, 'Auto-tiling on, and still no pane cut');

  // the timeline from claude's +: in claude's pane, not beside it as ⌥⌘J puts it
  await pick('#ptabs', 'Timeline');
  await ctx.waitFor(`window.peix.state().strips[0]?.includes('timeline')`, { what: 'the timeline in claude’s pane' });

  ctx.assert.deepEqual(
    await kinds(),
    [
      ['chat', 'timeline'],
      ['shell', 'shell'],
    ],
    'in the pane whose + it was',
  );

  ctx.assert.equal((await ctx.peix('state().halves'))[0], 'timeline', 'in front there');
  ctx.assert.equal(await ctx.peix('state().focusG'), 0, 'the keys with it');

  // …and from the other pane's +, the same timeline moves there
  await pick('#ptabsB', 'Timeline');
  await ctx.waitFor(`window.peix.state().strips[1]?.includes('timeline')`, { what: 'the timeline moved' });
  ctx.assert.deepEqual(await kinds(), [['chat'], ['shell', 'shell', 'timeline']], 'one timeline, moved to that pane');
  ctx.assert.equal((await ctx.peix('state().halves'))[1], 'timeline', 'in front there');

  // a web page from claude's +: a blank tab there, its address to type in
  await pick('#ptabs', 'A web page');

  await ctx.waitFor(`(window.peix.state().halves[0] || '').startsWith('new:')`, {
    what: 'a blank tab in claude’s pane',
  });

  ctx.assert.deepEqual(
    await kinds(),
    [
      ['chat', 'new'],
      ['shell', 'shell', 'timeline'],
    ],
    'on claude’s strip',
  );

  await ctx.waitFor(`document.activeElement?.matches('#ptabs .ptab.blank .paddr')`, {
    what: 'its address box to type in',
  });

  // its PR, picked from ⌥⌘G's picker a moment later: still in the pane whose + it was
  await pick('#ptabsB', 'Its PR on GitHub');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the PR picker' });

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`(window.peix.state().halves[1] || '').startsWith('gh:')`, { what: 'the PR in the right pane' });

  ctx.assert.deepEqual(
    await kinds(),
    [
      ['chat', 'new'],
      ['shell', 'shell', 'timeline', 'gh'],
    ],
    'beside the zsh',
  );

  await ctx.settle();
  await ctx.shot('2-strips');

  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await ctx.evaluate(`document.querySelector('#ptabs .pnew').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the left pane’s list' });
  await ctx.settle();
  await ctx.shot('3-list-dark', { x: 300, y: 0, width: 1000, height: 420 });
  out.strips = await kinds();
  return out;
}
