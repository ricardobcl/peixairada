// In the app the tabs and the split are back after it is quit and opened (2026-12-24): the pages where they had been
// followed to, the changes, a closed tab ⇧⌘T still has. Nothing loads but what is looked at: the editor's tab has its
// folder alone, asks for its address when it is in front, and VS Code Web's token is never written down; nor is a page a
// plugin opened logged in, nor an address with a secret in it, nor a new tab with nothing on it. A chat that is gone
// takes its tabs along, and a browser's new tab starts clean. A file's tab is back too, read again. The app's bridge is faked, and so is quitting it: a load
// with an empty sessionStorage, which is a new web view's.
import { realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const shop = realpathSync(tmpDir('peix-kept-'));

writeFileSync(join(shop, 'README.md'), '# The shop\n');

export const meta = { server: true, fake: true, fixture: 'auto', prefs: { autoTile: false } };

export default async function (ctx) {
  const [chat, plain] = ctx.fixture.chats;

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      window.__posts = [];
      if (!localStorage.__browser) window.webkit = { messageHandlers: { hub: { postMessage: msg => {
        window.__posts.push(msg);
        if (msg.type === 'pageCookies') setTimeout(() => window.peixPageReady(msg.seq, null));
      } } } };
      if (localStorage.__quit) { sessionStorage.clear(); delete localStorage.__quit; }
      window.__asked = 0;
      const real = window.fetch;
      window.fetch = (url, opts) => { if (/vscode-web$/.test(String(url))) window.__asked++; return real(url, opts); };`,
  });

  await ctx.reload();

  const quit = async () => {
    await ctx.sleep(500); // written a moment after the last change
    await ctx.evaluate(`addEventListener('pagehide', () => { localStorage.__quit = '1'; })`);
    await ctx.reload();
  };

  const strips = () => ctx.peix('state().strips');
  const kinds = async () => (await strips()).map(keys => keys.map(key => key.split(':')[0]));
  const [firstPr, secondPr] = await ctx.peix(`session(${JSON.stringify(chat.id)}).prs.map(pr => pr.url)`);

  const open = url =>
    ctx.evaluate(`void window.peixPaneOpen(window.peix.state().halves[1], ${JSON.stringify(url)}, false)`);

  await ctx.openChat(chat.id);
  await ctx.key('KeyD');
  await ctx.key('KeyE');

  await ctx.waitFor(`/^ide:http/.test(window.peix.state().halves[1] || '')`, {
    what: 'the editor on a tab',
    timeout: 15_000,
  });

  const ide = (await ctx.peix('state().halves'))[1];

  ctx.assert.match(ide, /[?&]tkn=./, 'its address has the token');
  await open(firstPr);
  await ctx.waitFor(`window.peix.state().halves[1] === ${JSON.stringify(`gh:${firstPr}`)}`, { what: 'a PR' });
  await ctx.evaluate(`window.peixPaneUrl(${JSON.stringify(`gh:${firstPr}`)}, ${JSON.stringify(`${firstPr}/files`)})`);
  await open('https://files.acme.dev/report?access_token=hush-hush');
  await open(secondPr);
  await ctx.waitFor(`window.peix.state().halves[1] === ${JSON.stringify(`gh:${secondPr}`)}`, { what: 'the other PR' });
  await ctx.cmd('KeyW');

  // a page a plugin opened logged in, and a new tab
  await ctx.evaluate(`
    window.__acme = window.peix.ext.register('acme', {});
    window.__acme.openPage(${JSON.stringify(chat.id)}, 'https://admin.acme.dev/people', { cookies: [{ name: 'sid', value: 'hush-hush' }] })`);

  await ctx.waitFor(`/^ghk/.test(window.peix.state().halves[1] || '')`, { what: 'the logged-in page' });
  await ctx.cmd('KeyT');
  await ctx.waitFor(`/^new:/.test(window.peix.state().halves[1] || '')`, { what: 'a new tab' });
  await ctx.evaluate(`document.querySelector('#ptabsB .ptab[data-tab=${JSON.stringify(`gh:${firstPr}`)}]').click()`);
  ctx.assert.deepEqual(await kinds(), [['chat'], ['changes', 'gh', 'gh', 'ghk', 'ide', 'new']]);

  // on disk: no token, no login, no secret
  await ctx.sleep(500);
  const disk = await ctx.evaluate(`JSON.stringify(Object.entries(localStorage))`);

  ctx.assert.ok(disk.includes('peixairada-tabs-kept'), 'kept');

  for (const secret of ['tkn=', new URL(ide.slice(4)).searchParams.get('tkn'), 'hush-hush', 'admin.acme.dev']) {
    ctx.assert.ok(!disk.includes(secret), `${secret} is on no disk`);
  }

  await quit();

  await ctx.waitFor(`window.peix.state().halves[1] === ${JSON.stringify(`gh:${firstPr}`)}`, {
    what: 'the chat as it was',
  });

  ctx.assert.deepEqual(await kinds(), [['chat'], ['changes', 'gh', 'ide']], 'its tabs, but those that may not be kept');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#ptabsB .purl').dataset.url`), `${firstPr}/files`);
  await ctx.settle();
  await ctx.shot('back');

  // only what is looked at loads: the PR, where it was; the editor asks when it is in front
  const panes = await ctx.evaluate(`window.__posts.filter(msg => msg.type === 'pane').flatMap(msg => msg.panes)`);

  ctx.assert.deepEqual([...new Set(panes.map(pane => pane.key))], [`gh:${firstPr}`]);
  ctx.assert.equal(panes.at(-1).at, `${firstPr}/files`, 'told where it was');
  ctx.assert.equal(await ctx.evaluate(`window.__asked`), 0, 'the editor not asked for');
  await ctx.evaluate(`document.querySelector('#ptabsB .ptab[data-tab^="ide:"]').click()`);

  await ctx.waitFor(`/^ide:http.*tkn=/.test(window.peix.state().halves[1] || '')`, {
    what: 'the editor, its address asked for',
    timeout: 15_000,
  });

  ctx.assert.equal(await ctx.evaluate(`window.__asked`), 1);
  ctx.assert.deepEqual(await kinds(), [['chat'], ['changes', 'gh', 'ide']], 'on the same tab');

  // the tab closed before the quit is still one ⇧⌘T has
  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT', key: 'T', metaKey: true, shiftKey: true, bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`window.peix.state().halves[1] === ${JSON.stringify(`gh:${secondPr}`)}`, {
    what: 'the closed PR back',
  });

  // a file beside a chat: its name and its place are kept, and it is read again
  const { chats: more } = makeFixture(ctx.fixture.dir, [
    { cwd: shop, title: 'The shop', prompt: 'what is it?', reply: 'A shop.', at: new Date() },
  ]);

  await ctx.waitFor(`!!window.peix.session(${JSON.stringify(more[0].id)})`, { what: 'the chat with a file' });
  await ctx.openChat(more[0].id);
  await ctx.evaluate(`document.querySelector('#plusBtn').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: '＋’s list' });

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.trim().startsWith('Its files')).click()`,
  );

  await ctx.waitFor(`!!document.querySelector('.fview:not([hidden]) .fvrow')`, { what: 'its files' });
  await ctx.evaluate(`document.querySelector('.fview:not([hidden]) .fvrow').click()`);
  const shown = `document.querySelector('.fview:not([hidden]) .fvbody h1')?.textContent`;

  await ctx.waitFor(`${shown} === 'The shop'`, { what: 'the file' });
  writeFileSync(join(shop, 'README.md'), '# The shop, moved\n');
  await quit();
  await ctx.openChat(more[0].id);
  await ctx.waitFor(`${shown} === 'The shop, moved'`, { what: 'the file, as it is now' });
  ctx.assert.deepEqual((await strips())[1], [`file:${shop}/README.md`]);

  // a chat that is gone, and a browser: neither has any
  await ctx.openChat(plain.id);
  await ctx.sleep(500);

  await ctx.evaluate(`{
    const kept = JSON.parse(localStorage['peixairada-tabs-kept']);
    kept.gh.push(['00000000-0000-4000-8000-000000000000', ['gh:https://acme.dev/gone']]);
    addEventListener('pagehide', () => { localStorage['peixairada-tabs-kept'] = JSON.stringify(kept); });
  }`);

  await quit();
  await ctx.openChat(chat.id);
  await ctx.key('KeyJ');
  await ctx.sleep(600);

  ctx.assert.ok(
    !(await ctx.evaluate(`localStorage['peixairada-tabs-kept']`)).includes('acme.dev/gone'),
    'a gone chat’s tabs go',
  );

  await ctx.evaluate(`localStorage.__browser = '1'`);
  await quit();
  await ctx.openChat(chat.id);
  ctx.assert.deepEqual(await kinds(), [['chat'], []], 'a browser starts clean');
  return { disk: disk.length };
}
