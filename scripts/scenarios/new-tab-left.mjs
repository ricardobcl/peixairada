// One word and ⏎ in a new tab waits for the folder's files, and you may have gone to another chat by then. What this
// checks, that answer held back: the other chat's column keeps its own Claude, which hears what is typed there, and the
// new tab still has its word when you are back.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const cwd = realpathSync(tmpDir('peix-newtab-'));

mkdirSync(join(cwd, 'src'));
writeFileSync(join(cwd, 'src/cart.js'), 'x\n');

export const meta = { server: true, fake: true, fixture: 'auto', prefs: { autoTile: false } };

export default async function (ctx) {
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      window.webkit = { messageHandlers: { hub: { postMessage: () => {} } } };
      const real = window.fetch;
      window.fetch = async (url, options) => {
        if (/named-files/.test(String(url))) await new Promise(done => setTimeout(done, 700));
        return real(url, options);
      };`,
  });

  await ctx.reload();

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'The cart', prompt: 'add it up', reply: 'In src/cart.js.', at: new Date(Date.now() - 60_000) },
    { cwd, title: 'The till', prompt: 'and here?', reply: 'Nothing.', at: new Date(Date.now() - 120_000) },
  ]);

  const [cart, till] = chats.map(chat => chat.id);

  await ctx.waitFor(`!!window.peix.session('${cart}') && !!window.peix.session('${till}')`, { what: 'both chats' });

  for (const id of [till, cart]) {
    await ctx.openChat(id);
    await ctx.key('KeyC');
    await ctx.waitPrompt();
  }

  await ctx.evaluate(`document.querySelector('#plusBtn').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the ＋ menu' });

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(row => /page|address|new tab/i.test(row.textContent)).click()`,
  );

  await ctx.waitFor(`document.activeElement?.matches('.paddr')`, { what: 'a new tab’s box' });
  await ctx.fill('.paddr', 'zzyqx');
  await ctx.sleep(60);

  await ctx.evaluate(
    `document.querySelector('.paddr').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.openChat(till);
  const tills = await ctx.evaluate(`window.peix.session('${till}').terminal.id`);

  // every terminal the column shows meanwhile: only its own
  const seen = await ctx.evaluate(`(async () => {
    const seen = new Set();
    const until = performance.now() + 2000;
    while (performance.now() < until) {
      seen.add(window.peix.state().termId);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    return [...seen];
  })()`);

  ctx.assert.deepEqual(seen, [tills], 'its own Claude in the column all along');

  await ctx.openChat(cart);

  ctx.assert.equal(
    await ctx.waitFor(`document.querySelector('.paddr')?.value`, { what: 'the new tab again' }),
    'zzyqx',
    'its word kept',
  );
}
