// ⇧⌘T brings back the tab you closed last (2026-12-24), where it was, and pressed again the one before it: the changes,
// a page, a zsh — that one only while the server holds its end (UNDO_CLOSE_MS, four seconds here), and skipped once it has
// ended. A pane that closing its only tab folded is made again. A file comes back as itself, at its line and with what
// Back returned to, kept from then on. ＋'s list names what would come back, and with nothing left the key says so.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const shop = realpathSync(tmpDir('peix-tab-back-'));

mkdirSync(join(shop, 'src'));
writeFileSync(join(shop, 'src/cart.js'), Array.from({ length: 80 }, (_, at) => `add(${at + 1});`).join('\n'));
writeFileSync(join(shop, 'src/till.js'), 'close();\n');

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: { UNDO_CLOSE_MS: '4000' },
  prefs: { autoTile: false },
};

const shapeOf = node => (!node ? null : 'g' in node ? node.g : [node.d, shapeOf(node.a), shapeOf(node.b)]);

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.webkit = { messageHandlers: { hub: { postMessage: () => {} } } };
      window.EventSource = class extends EventSource { constructor(...args) { super(...args); window.heard = this; } };`,
  });

  await ctx.reload();

  const strips = async () =>
    (await ctx.peix('state().strips')).map(keys =>
      keys.map(key => (key.startsWith('gh') ? 'page' : key.split(':')[0])),
    );

  const cmdShift = code =>
    ctx.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(code.replace(/^(?:Key|Digit)/, '').toLowerCase())}, metaKey: true, shiftKey: true, bubbles: true, cancelable: true }))`,
    );

  const same = async (want, what) => {
    await ctx.waitFor(
      `JSON.stringify(window.peix.state().strips.map(keys => keys.map(key => key.startsWith('gh') ? 'page' : key.split(':')[0]))) === ${JSON.stringify(JSON.stringify(want))}`,
      { what },
    );
  };

  const said = () => ctx.evaluate(`document.querySelector('.note')?.textContent || ''`);

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  ctx.assert.equal(await cmdShift('KeyT'), false, '⇧⌘T taken');
  await ctx.waitFor(`!!document.querySelector('.note')`, { what: 'a word: nothing closed yet' });
  ctx.assert.match(await said(), /No closed tab/);

  await ctx.key('KeyT');
  await ctx.waitFor(`window.peix.term(1).ws === 1`, { what: 'a zsh beside' });
  await ctx.key('KeyD');
  await ctx.key('KeyG');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'its PRs' });

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await same([['chat'], ['shell', 'changes', 'page']], 'a zsh, the changes and a PR beside');
  const page = (await ctx.peix('state().halves'))[1];
  const shell = (await ctx.peix('state().strips'))[1][0];

  // the page followed to its files, then all three closed: the page, the changes, the zsh last
  await ctx.evaluate(`window.peixPaneUrl(${JSON.stringify(page)}, ${JSON.stringify(`${page.slice(3)}/files`)})`);
  await ctx.key('KeyW');
  await same([['chat'], ['shell', 'changes']], 'the page closed');
  await ctx.key('KeyW');
  await same([['chat'], ['shell']], 'the changes closed');
  await ctx.key('KeyW');
  await same([['chat'], []], 'the zsh closed, its pane with it');
  ctx.assert.equal(await ctx.peix('state().split'), false);

  // ＋'s list says which tab would come back
  await ctx.evaluate(`document.querySelector('#plusBtn').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: '＋’s list' });
  await ctx.settle();
  await ctx.shot('plus');
  ctx.assert.match(await ctx.evaluate(`document.querySelector('#ctxm').textContent`), /Bring back \w*sh/);
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  await cmdShift('KeyT');
  await same([['chat'], ['shell']], '⇧⌘T: the zsh, beside the chat again');
  ctx.assert.equal((await ctx.peix('state().halves'))[1], shell, 'the same one');
  await cmdShift('KeyT');
  await same([['chat'], ['shell', 'changes']], 'again: the changes');
  await cmdShift('KeyT');
  await same([['chat'], ['shell', 'changes', 'page']], 'and again: the page');
  ctx.assert.equal((await ctx.peix('state().halves'))[1], page, 'in front');

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#ptabsB .purl').dataset.url`),
    /\/files$/,
    'at the address it stood at',
  );

  // a pane of its own, closed and back: the pane is made again where it was
  await ctx.cmd('Digit1');
  await cmdShift('KeyD');
  await ctx.waitFor(`JSON.stringify(window.peix.state().tiles || '').includes('"g":2')`, { what: '⇧⌘D: a third pane' });
  await ctx.waitFor(`window.peix.state().halves[2]?.startsWith('shell:')`, { what: 'its shell in it' });
  const shape = shapeOf(await ctx.peix('state().tiles'));

  await ctx.evaluate(`void (window.before = JSON.stringify(window.peix.session(${JSON.stringify(chat.id)})))`);
  await ctx.cmd('KeyW');
  await ctx.waitFor(`!JSON.stringify(window.peix.state().tiles).includes('"g":2')`, { what: 'back at two panes' });

  // the server's word from before the close, come after it: the zsh is no less closed
  await ctx.waitFor(`window.peix.session(${JSON.stringify(chat.id)}).shells.some(term => term.closing > 0)`, {
    what: 'the close, heard',
  });

  await ctx.evaluate(`window.heard.dispatchEvent(new MessageEvent('session', { data: window.before }))`);
  await cmdShift('KeyT');
  await ctx.waitFor(`JSON.stringify(window.peix.state().tiles).includes('"g":2')`, { what: 'the third pane again' });
  ctx.assert.deepEqual(shapeOf(await ctx.peix('state().tiles')), shape, 'as it was');

  // a zsh that has ended is not waited for: the tab closed before it comes instead
  await ctx.cmd('KeyW');
  await ctx.waitFor(`!JSON.stringify(window.peix.state().tiles).includes('"g":2')`, { what: 'closed once more' });
  await ctx.evaluate(`document.querySelector('#ptabsB .ptab[data-tab="changes"] .x').click()`);
  await same([['chat'], ['shell', 'page']], 'the changes closed after it');
  await cmdShift('KeyT');
  await same([['chat'], ['shell', 'changes', 'page']], 'the changes back');
  await ctx.waitFor(`!document.querySelector('.pundo')`, { what: 'the zsh’s time up', timeout: 8000 });
  await ctx.evaluate(`document.querySelectorAll('.note').forEach(el => el.remove())`);
  await cmdShift('KeyT');
  await ctx.waitFor(`!!document.querySelector('.note')`, { what: 'nothing left, said' });
  ctx.assert.match(await said(), /No closed tab/);

  // a file: closed on its line and back there, its Back too, no longer the next file's to take
  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: shop, title: 'The cart', prompt: 'add it up', reply: 'In src/cart.js.', at: new Date() },
  ]);

  await ctx.waitFor(`!!window.peix.session(${JSON.stringify(chats[0].id)})`, { what: 'the chat with files' });
  await ctx.openChat(chats[0].id);

  const row = path =>
    ctx.waitFor(
      `(() => { const row = document.querySelector('.fview:not([hidden]) .fvrow[data-go=${JSON.stringify(join(shop, path))}]'); row?.click(); return !!row; })()`,
      { what: `${path} in its folder’s list` },
    );

  await ctx.evaluate(`document.querySelector('#plusBtn').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: '＋’s list' });

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(button => button.textContent.startsWith('Its files')).click()`,
  );

  await row('src');
  await row('src/cart.js');
  const file = `file:${shop}/src/cart.js`;

  await ctx.waitFor(`window.peix.state().halves[1] === ${JSON.stringify(file)}`, { what: 'the file' });
  await ctx.waitFor(`!!document.querySelector('.fview:not([hidden]) .fcode')`, { what: 'its text' });
  await ctx.cmd('KeyW');

  await ctx.waitFor(`!window.peix.state().strips.flat().includes(${JSON.stringify(file)})`, {
    what: 'the file closed',
  });

  await cmdShift('KeyT');
  await ctx.waitFor(`window.peix.state().halves[1] === ${JSON.stringify(file)}`, { what: 'the file back' });
  await ctx.waitFor(`!!document.querySelector('.fview:not([hidden]) .fcode')`, { what: 'its text again' });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('.ptab[data-tab=${JSON.stringify(file)}]').classList.contains('loose')`),
    false,
    'its own tab from now on',
  );

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('.fview:not([hidden]) [data-bar="back"]').getAttribute('aria-label')`),
    /^Back to src/,
  );

  return { strips: await strips() };
}
