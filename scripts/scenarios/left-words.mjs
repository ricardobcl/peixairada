// Words you had not sent, after the app was quit and opened again (2026-12-31; an update of the app quits it by itself):
// half a message in the people chat and half a question to the fish are back in their boxes, and one that was sent since
// is not. In a browser a new tab begins without them. The app's bridge is faked, and so is quitting it: a load with an
// empty sessionStorage, which is a new web view's.
import { waitFor } from '../../lib/testserver.mjs';
import { startFakeGitHub } from '../fakes/fakegithub.mjs';

const gh = await startFakeGitHub({
  users: ['me', 'ana'],
  orgs: { 'acme-chat': ['me'] },
  since: Date.now(),
  repos: { 'acme-chat/room': { perms: { ana: 'pull' }, rooms: [{ title: 'General', comments: [['ana', 'hello']] }] } },
});

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: { GITHUB_API: gh.url, FAKEGH_VIEWER: 'me', CHAT_FAST_MS: '250', CHAT_SLOW_MS: '250', CHAT_GAP_MS: '30' },
};

export default async function (ctx) {
  try {
    await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        if (!localStorage.__browser) window.webkit = { messageHandlers: { hub: { postMessage() {} } } };
        if (localStorage.__quit) { sessionStorage.clear(); delete localStorage.__quit; }`,
    });

    await ctx.server.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat: { repo: 'acme-chat/room' } }),
    });

    await waitFor(async () => (await ctx.server.api('api/chat')).body.ready, { what: 'the chat read' });

    const again = async () => {
      await ctx.reload();
      await ctx.waitFor(`document.querySelector('#sbChat')`, { what: 'the chat in the bar' });
      await ctx.evaluate(`document.querySelector('#sbChat').click()`);
      await ctx.waitFor(`document.querySelector('#rmlog .rmmsg')`, { what: 'the messages' });
    };

    const quit = async () => {
      await ctx.evaluate(`addEventListener('pagehide', () => { localStorage.__quit = '1'; })`);
      await again();
    };

    const words = () => ctx.evaluate(`['#rmbox', '#fishAsk'].map(sel => document.querySelector(sel).value)`);

    await again();
    await ctx.fill('#rmbox', 'half a message');
    await ctx.fill('#fishAsk', 'half a question');
    await quit();
    ctx.assert.deepEqual(await words(), ['half a message', 'half a question'], 'back in their boxes');

    // one sent, the other rubbed out
    await ctx.evaluate(`document.querySelector('#rmbox').focus()`);

    await ctx.evaluate(
      `document.querySelector('#rmbox').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))`,
    );

    await ctx.waitFor(`document.querySelectorAll('#rmlog .rmmsg:not(.out)').length === 2`, { what: 'it sent' });
    await ctx.fill('#fishAsk', '');
    await quit();
    ctx.assert.deepEqual(await words(), ['', ''], 'what went, or was rubbed out, stays gone');

    // a browser's new tab
    await ctx.evaluate(`localStorage.__browser = '1'`);
    await again();
    await ctx.fill('#fishAsk', 'half a question');
    await ctx.reload();
    ctx.assert.equal((await words())[1], 'half a question', 'over a reload');
    await quit();
    ctx.assert.equal((await words())[1], '', 'a new tab begins without them');
  } finally {
    await gh.close();
  }
}
