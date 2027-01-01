// A tab is there at the press and says what it waits for (2026-12-24): a shell, vim, VS Code Web, a page. Quick ones say
// nothing (300 ms); a slow one names what is on its way, and after three seconds how long, with Cancel. A failure stays
// on its tab with the reason and Retry; a shell cancelled as it starts is ended when it comes. A page's load is the
// shell's word (peixPaneLoad): its line on the tab, the same words, and its keys, its failure's too, only while nothing
// else has them.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  // a Linux shows a file through busctl: heard by the same stand-in as a Mac's `open`
  env: { UNDO_CLOSE_MS: '0', BUSCTL_BIN: fileURLToPath(new URL('../fakes/fakemacopen.mjs', import.meta.url)) },
  prefs: { autoTile: false },
};

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;

  // the answers of what starts things are held, or refused, as the check says; the shell's bridge is heard
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      window.__posted = [];
      window.webkit = { messageHandlers: { hub: { postMessage: msg => window.__posted.push(msg) } } };
      window.__hold = {};
      const real = window.fetch;
      window.fetch = async (url, opts) => {
        const what = /\\/(shell|vscode-web|worktrees)$/.exec(String(url))?.[1];
        const held = what && window.__hold[what];
        if (!held) return real(url, opts);
        if (held.answer) { await new Promise(go => { held.go = go; }); }
        if (held.error) return new Response(JSON.stringify({ error: held.error }), { status: 500, headers: { 'content-type': 'application/json' } });
        if (held.json) return new Response(JSON.stringify(held.json), { headers: { 'content-type': 'application/json' } });
        return real(url, opts);
      };`,
  });

  await ctx.reload();
  const hold = (what, how) => ctx.evaluate(`void (window.__hold[${JSON.stringify(what)}] = ${JSON.stringify(how)})`);
  const go = what => ctx.evaluate(`void window.__hold[${JSON.stringify(what)}].go()`);

  const card = () =>
    ctx.evaluate(`document.querySelector('.gwait:not(.quiet)')?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);

  const press = what => ctx.evaluate(`document.querySelector('.gwait [data-w="${what}"]').click()`);
  const kinds = async () => (await ctx.peix('state().strips')).map(keys => keys.map(key => key.split(':')[0]));

  const labels = () =>
    ctx.evaluate(`[...document.querySelectorAll('#ptabsB .ptab[data-tab]')].map(tab => tab.textContent.trim())`);

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  // a shell on its way: its tab at once, quiet, then its words, then the seconds and Cancel
  await hold('shell', { answer: true });
  await ctx.key('KeyT');
  await ctx.waitFor(`window.peix.state().split === true`, { what: 'its pane at once' });
  ctx.assert.deepEqual(await kinds(), [['chat'], ['wait']]);

  ctx.assert.equal(
    (await labels())[0],
    await ctx.evaluate(`document.querySelector('#ptabsB .ptab').textContent.trim()`),
  );

  ctx.assert.equal(await card(), null, 'nothing said at first');
  await ctx.waitFor(`!!document.querySelector('.gwait:not(.quiet)')`, { what: 'what it waits for' });
  ctx.assert.match(await card(), /^Starting \w*sh…$/);
  ctx.assert.equal(await ctx.evaluate(`document.activeElement.className`), 'gwait', 'the keys on it, not on Claude');
  await ctx.waitFor(`!!document.querySelector('.gwait [data-w="cancel"]')`, { what: 'Cancel', timeout: 5000 });
  ctx.assert.match(await card(), /3 s Cancel$/);
  await ctx.settle();
  await ctx.shot('waiting');

  // Cancel: the tab goes, and the shell that comes after all is ended
  await press('cancel');
  await ctx.waitFor(`window.peix.state().split === false`, { what: 'its pane folded' });
  await go('shell');

  for (let tries = 0; ; tries++) {
    const shells = (await ctx.server.terminals()).filter(term => term.shell);

    if (shells.length && shells.every(term => term.exited !== null)) break;
    ctx.assert.ok(tries < 60, `the late shell is ended: ${JSON.stringify(shells)}`);
    await ctx.sleep(100);
  }

  ctx.assert.deepEqual(await kinds(), [['chat'], []], 'and has no tab');

  // a failure stays, with Retry; it becomes the shell, where it stood, the keys in it
  await hold('shell', { error: 'too many terminals are open' });
  await ctx.key('KeyT');
  await ctx.waitFor(`!!document.querySelector('.gwait.failed')`, { what: 'the failure' });
  ctx.assert.match(await card(), /^\w*sh did not start Too many terminals are open Retry Close the tab$/);
  await ctx.settle();
  await ctx.shot('failed');
  await ctx.sleep(700);
  ctx.assert.ok(await card(), 'it stays');
  await hold('shell', null);
  await press('retry');
  await ctx.waitFor(`window.peix.term(1).ws === 1`, { what: 'the shell' });
  ctx.assert.deepEqual(await kinds(), [['chat'], ['shell']]);
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('.gwait')`), false, 'nothing over it');
  ctx.assert.equal(await ctx.peix('state().focusG'), 1);
  await ctx.type('echo there-1\r', 1);
  await ctx.waitFor(`window.peix.screen(1).some(r => /^there-1/.test(r.trim()))`, { what: 'the keys in it' });

  // Esc gives the keys back to Claude and leaves it waiting; what comes takes nothing
  await hold('vscode-web', { answer: true, json: { url: 'http://127.0.0.1:1/', token: 'sekret' } });
  await ctx.key('KeyE');
  await ctx.waitFor(`!!document.querySelector('.gwait:not(.quiet)')`, { what: 'the editor on its way' });
  ctx.assert.match(await card(), /^Starting VS Code Web…$/);
  ctx.assert.deepEqual(await labels(), [(await labels())[0], 'VS Code']);

  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`window.peix.state().focusG === 0`, { what: 'the keys back with Claude' });
  await go('vscode-web');
  await ctx.waitFor(`window.peix.state().halves[1].startsWith('ide:')`, { what: 'the editor’s tab' });
  ctx.assert.equal(await ctx.peix('state().focusG'), 0, 'Claude keeps the keys');
  const ide = (await ctx.peix('state().halves'))[1];

  // its page's load, as the shell tells it
  const load = (what, value) =>
    ctx.evaluate(
      `void window.peixPaneLoad(${JSON.stringify(ide)}, ${JSON.stringify(what)}, ${JSON.stringify(value ?? null)})`,
    );

  const line = () => ctx.evaluate(`document.querySelector('#ptabsB .ptab.on .pload').style.opacity`);

  const posted = what =>
    ctx.evaluate(`window.__posted.filter(msg => msg.type === 'nav' && msg.what === ${JSON.stringify(what)}).length`);

  await load('start', false);
  await load('progress', 0.4);
  ctx.assert.equal(await line(), '0', 'no line for what is quick');
  await ctx.waitFor(`document.querySelector('#ptabsB .ptab.on .pload').style.opacity === '1'`, { what: 'its line' });
  ctx.assert.match(await card(), /^Opening VS Code Web…$/);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#ptabsB .ptab.on .pload').style.transform`),
    'scaleX(0.4)',
  );

  await ctx.settle();
  await ctx.shot('loading');
  await load('up');
  ctx.assert.equal(await card(), null, 'something to see: the words go');
  ctx.assert.equal(await posted('keys'), 0, 'the keys stay with Claude');
  await load('done');

  await ctx.waitFor(`document.querySelector('#ptabsB .ptab.on .pload').style.opacity === '0'`, {
    what: 'the line gone',
  });

  // one that fails while you write elsewhere leaves you there, its pane the one you were in before
  await load('start', false);
  await ctx.evaluate(`document.querySelector('#ptabsB .ptab.on').click()`);
  ctx.assert.equal((await ctx.peix('state()')).focusG, 1);
  await ctx.evaluate(`document.querySelector('#gbar [data-bar="find"]').click()`);
  await ctx.waitFor(`document.activeElement?.matches('#flist input')`, { what: 'Find a chat' });
  await load('failed', { why: 'It took too long.', back: false });
  await ctx.waitFor(`!!document.querySelector('.gwait.failed')`, { what: 'its failure' });
  ctx.assert.ok(await ctx.evaluate(`document.activeElement.matches('#flist input')`), 'the keys still in Find a chat');
  await ctx.evaluate(`document.activeElement.blur()`);
  await load('start', false);

  // one that failed: the reason, Retry asks the shell again, and with the keys on it the page has them once it is there
  await load('failed', { why: 'Could not connect to the server.', back: false });

  ctx.assert.match(
    await card(),
    /^VS Code Web did not open Could not connect to the server\. Retry Open in the browser Close the tab$/,
  );

  await ctx.shot('page-failed');
  await ctx.evaluate(`document.querySelector('#ptabsB .ptab.on').click()`);
  await hold('vscode-web', { json: { url: 'http://127.0.0.1:1/', token: 'sekret' } });
  await press('retry'); // its server is asked for first: it may have gone

  await ctx.waitFor(`window.__posted.some(msg => msg.type === 'nav' && msg.what === 'retry')`, {
    what: 'its page again',
  });

  await load('start', false);
  await load('up');
  ctx.assert.equal(await posted('keys'), 1, 'the page has the keys that waited on it');

  // a file a page gave (2026-12-26, peixSaved), said by the chat's name, over the page's own view; and shown in the Finder
  const file = join(ctx.server.env.DOWNLOADS_DIR, 'every-order-of-december-2026-by-shop.csv');

  writeFileSync(file, '');

  await ctx.evaluate(
    `void window.peixSaved('every-order-of-december-2026-by-shop.csv', 'saved', ${JSON.stringify(file)})`,
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('.note').firstChild.textContent`),
    'Saved every-order-of-de…-by-shop.csv',
  );

  await ctx.settle();
  await ctx.shot('saved');

  ctx.assert.ok(
    await ctx.evaluate(
      `document.querySelector('.note').getBoundingClientRect().bottom <= document.querySelector('#ptabsB').getBoundingClientRect().bottom`,
    ),
    'above where a page is drawn',
  );

  await ctx.evaluate(`document.querySelector('.note button').click()`);

  await waitFor(
    () => {
      try {
        const log = readFileSync(ctx.server.env.FAKE_MACOPEN_LOG, 'utf8');

        return log.includes(process.platform === 'darwin' ? `"-R",${JSON.stringify(file)}` : pathToFileURL(file).href);
      } catch {
        return false; // nothing opened yet
      }
    },
    { what: 'it shown in the Finder' },
  );

  // closed before there was anything to see: the shell is told to stop
  await load('start', false);
  await ctx.cmd('KeyW');
  await ctx.waitFor(`!window.peix.state().strips[1].some(key => key.startsWith('ide:'))`, { what: 'closed' });
  ctx.assert.equal(await posted('stop'), 1);
  return { strips: await kinds() };
}
