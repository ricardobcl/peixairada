// The chat with GitHub away: the panel read as up to date, its box as ready, and the only sign was a ! on the bar. What
// this checks: a line over the box says it is not, and why — no network, GitHub's limit, GitHub's own words —, the
// messages as they were; it goes with the first answer.
import { startFakeGitHub } from '../fakes/fakegithub.mjs';

const gh = await startFakeGitHub({
  users: ['me', 'ana'],
  orgs: { 'acme-chat': ['me'] },
  repos: {
    'acme-chat/room': {
      perms: { ana: 'pull' },
      rooms: [
        {
          title: 'General',
          comments: [
            ['ana', 'hello'],
            ['me', 'hi ana'],
          ],
        },
      ],
    },
  },
});

export const meta = {
  server: true,
  fixture: 'auto',
  env: { GITHUB_API: gh.url, FAKEGH_VIEWER: 'me', CHAT_FAST_MS: '250', CHAT_SLOW_MS: '250', CHAT_GAP_MS: '30' },
};

export default async function (ctx) {
  const { assert } = ctx;
  const line = `(el => el.hidden ? null : el.textContent)(document.querySelector('#rmdown'))`;

  try {
    await ctx.server.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat: { repo: 'acme-chat/room' } }),
    });

    await ctx.waitFor(`!!document.querySelector('#sbChat')`, { what: 'the chat on the bar' });
    await ctx.evaluate(`document.querySelector('#sbChat').click()`);
    await ctx.waitFor(`document.querySelectorAll('#rmlog .rmmsg').length === 2`, { what: 'its messages' });
    assert.equal(await ctx.evaluate(line), null);

    gh.fault = () => ({ drop: true });
    await ctx.waitFor(`${line} === '!Not up to date: there is no network'`, { what: 'no network, over the box' });
    assert.equal(await ctx.evaluate(`document.querySelectorAll('#rmlog .rmmsg').length`), 2, 'what was said stands');
    await ctx.settle();
    await ctx.shot('1-no-network');

    gh.fault = null;
    await ctx.waitFor(`${line} === null`, { what: 'the line gone' });

    gh.fault = () => ({ status: 429 });
    await ctx.waitFor(`/GitHub’s limit for you is reached for now/.test(${line})`, { what: 'the limit' });
  } finally {
    await gh.close();
  }
}
