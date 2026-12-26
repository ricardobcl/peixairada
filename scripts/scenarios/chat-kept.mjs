// Nothing said in the chat is lost (2026-12-26), over a fake GitHub (scripts/fakes/fakegithub.mjs) that can be slow and
// can fail. What this checks: a message ana writes while the board's server starts again is in the panel once it opens,
// and the bar's count goes; with the panel open meanwhile, hers comes in and one deleted goes.
import { waitFor } from '../../lib/testserver.mjs';
import { startFakeGitHub } from '../fakes/fakegithub.mjs';

const gh = await startFakeGitHub({
  users: ['me', 'ana'],
  orgs: { 'acme-chat': ['me'] },
  since: Date.now() - 3600_000,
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
  const out = {};

  try {
    const query = sel => `document.querySelector(${JSON.stringify(sel)})`;
    const click = sel => ctx.evaluate(`${query(sel)}.click()`);

    const said = () =>
      ctx
        .evaluate(
          `JSON.stringify([...document.querySelectorAll('#rmlog .rmmsg')].map(message => message.querySelector('.rmbody').textContent.trim()))`,
        )
        .then(JSON.parse);

    const ready = () => waitFor(async () => (await ctx.server.api('api/chat')).body.ready, { what: 'the chat read' });

    /** The server started again, `during` done once it is out of hearing: its last look is never answered. */
    const restart = async during => {
      gh.fault = (method, path) => {
        if (path === '/user') gh.fault = null; // the new server's first call

        return path.endsWith('/issues/comments') ? { wait: 9000 } : null;
      };

      const restarted = ctx.server.restart();

      during();
      await restarted;
      await ready();
    };

    await ctx.server.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat: { repo: 'acme-chat/room' } }),
    });

    await ready();
    await ctx.waitFor(`!!${query('#sbChat')}`, { what: 'the chat in the bar' });
    await click('#sbChat');
    await ctx.waitFor(`document.querySelectorAll('#rmlog .rmmsg').length === 2`, { what: 'the messages' });

    // the panel shut, the server starting again as ana writes: told to no page, and there as the panel opens
    await click('#rmClose');
    await restart(() => gh.say('acme-chat/room', 1, 'ana', 'said while you restarted'));
    await ctx.waitFor(`${query('#sbChat')}?.textContent === 'chat1'`, { what: 'the unread in the bar' });
    await click('#sbChat');

    await ctx.waitFor(`/said while you restarted/.test(${query('#rmlog')}.textContent)`, {
      what: "ana's, in the panel",
    });

    await ctx.waitFor(`${query('#sbChat')}.textContent === 'chat'`, { what: 'read once shown' });
    out.opened = await said();
    ctx.assert.deepEqual(out.opened, ['hello', 'hi ana', 'said while you restarted']);

    // the panel open meanwhile: the same, and one deleted goes
    await restart(() => {
      gh.say('acme-chat/room', 1, 'ana', 'and again');
      gh.drop(gh.repo('acme-chat/room').issues[0].comments[1].id);
    });

    await ctx.waitFor(`/and again/.test(${query('#rmlog')}.textContent)`, { what: "ana's second, in the open panel" });
    out.open = await said();
    ctx.assert.deepEqual(out.open, ['hello', 'said while you restarted', 'and again']);

    return out;
  } finally {
    await gh.close();
  }
}
