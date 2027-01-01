// The header's ＋ (2026-12-14): with the column one pane, a new tab is a press away. What this checks: ＋ stands in the
// row before the layout and Done; a press lists every kind the chat can open where it runs, each with its key — in a
// browser a zsh, the changes and the timeline, then a zsh in a new pane beside or below; ↑ ↓ walk the rows; a press on
// ＋ while its list is up shuts it; a row opens its kind as its key does (the timeline: a tab beside the chat, the
// column split), and split, the header has no ＋ (the strips add tabs). In the app the list adds the editor, the PR and
// a web page.
import { userInfo } from 'node:os';
import { basename } from 'node:path';

export const meta = { server: true, fixture: 'auto' };

// a tab is the login shell, as the server reads it (LOGIN_SHELL): zsh on a Mac as it comes, bash for a runner's account
const LOGIN = basename(userInfo().shell || 'zsh');
const rows = `[...document.querySelectorAll('#ctxm > *')].map(el => el.matches('hr') ? '—' : el.matches('.chd') ? '# ' + el.textContent : el.querySelector('.cx').textContent + ' ' + (el.querySelector('.ckk')?.textContent || ''))`;

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};

  await ctx.openChat(two.id);
  await ctx.waitFor(`!!document.querySelector('#plusBtn')`, { what: 'the ＋' });

  out.row = await ctx.evaluate(`[...document.querySelectorAll('#shead > button')].map(b => b.id).filter(Boolean)`);
  ctx.assert.ok(out.row.join().includes('plusBtn,layoutBtn,doneBtn'), `＋, then the layout and Done: ${out.row}`);

  await ctx.evaluate(`document.querySelector('#plusBtn').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'its list' });
  await ctx.settle();
  out.browser = await ctx.evaluate(rows);

  ctx.assert.deepEqual(
    out.browser,
    [
      '# A new tab',
      `A ${LOGIN} ⌥⌘T`,
      'Changes ⇧⌘C',
      'Timeline ⌥⌘J',
      'Its files ',
      '—',
      `A ${LOGIN} in a new pane beside ⌘D`,
      `A ${LOGIN} in a new pane below ⇧⌘D`,
    ],
    'in a browser: the kinds a browser has, each with its key',
  );

  out.place = await ctx.evaluate(
    `(([m, b]) => ({ right: Math.abs(Math.round(b.right - m.right)), below: Math.round(m.top - b.bottom) }))([document.querySelector('#ctxm').getBoundingClientRect(), document.querySelector('#plusBtn').getBoundingClientRect()])`,
  );

  // the ＋ stands on half a pixel where a font's lines do: rounded, 4 or 5
  ctx.assert.ok(
    out.place.right === 0 && [4, 5].includes(out.place.below),
    `under the ＋, its right edge at the ＋’s: ${JSON.stringify(out.place)}`,
  );

  await ctx.shot('1-list-light', { x: 900, y: 0, width: 800, height: 320 });

  // ↑ ↓ walk it, as every menu of the board
  const focused = () => ctx.evaluate(`document.activeElement.querySelector('.cx')?.textContent`);

  ctx.assert.equal(await focused(), `A ${LOGIN}`, 'the first row has the keys');

  await ctx.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'ArrowDown',
    code: 'ArrowDown',
    windowsVirtualKeyCode: 40,
  });

  ctx.assert.equal(await focused(), 'Changes', '↓ the next');

  // a press on ＋ with its list up shuts it
  const plus = await ctx.evaluate(
    `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector('#plusBtn').getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: plus.x,
    y: plus.y,
    button: 'left',
    clickCount: 1,
  });

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: plus.x,
    y: plus.y,
    button: 'left',
    clickCount: 1,
  });

  await ctx.settle();
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#ctxm').open`), false, 'a press on ＋ shuts its list');

  // a row opens its kind as its key does: the timeline on a tab beside the chat; split, the header has no ＋
  await ctx.evaluate(`document.querySelector('#plusBtn').click()`);

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(b => b.querySelector('.cx')?.textContent === 'Timeline').click()`,
  );

  await ctx.waitFor(`window.peix.state().tab === 'timeline'`, { what: 'the timeline tab' });
  await ctx.settle();

  out.split = {
    split: await ctx.peix('state().split'),
    plus: await ctx.evaluate(`!!document.querySelector('#plusBtn')`),
  };

  ctx.assert.deepEqual(out.split, { split: true, plus: false }, 'split: no ＋ in the header');

  // in the app: the editor, its PR and a web page too
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();
  await ctx.openChat(two.id);
  if (await ctx.peix('state().split')) await ctx.cmd('Digit0'); // one pane again
  await ctx.waitFor(`!!document.querySelector('#plusBtn')`, { what: 'the ＋, one pane' });
  await ctx.evaluate(`document.querySelector('#plusBtn').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'its list, in the app' });
  out.app = await ctx.evaluate(rows);

  ctx.assert.deepEqual(
    out.app.filter(row => /VS Code|GitHub|web page/.test(row)),
    ['VS Code Web ⌥⌘E', 'Its PR on GitHub ⌥⌘G', 'A web page ⌘T'],
    `in the app, the editor, its PR and a page too: ${out.app}`,
  );

  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await ctx.settle();
  await ctx.shot('2-list-app-dark', { x: 900, y: 0, width: 800, height: 400 });
  return out;
}
