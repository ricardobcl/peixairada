// Nothing said in the chat is lost (2026-12-26), over a fake GitHub (scripts/fakes/fakegithub.mjs) that can be slow and
// can fail. What this checks: a message ana writes while the board's server starts again is in the panel once it opens,
// and the bar's count goes; with the panel open meanwhile, hers comes in and one deleted goes; a message of yours whose
// answer was lost — GitHub's, or the board's as its server started again — says it may have gone, and is there once.
// And of what you type: a message half written is back in the box once an edit is saved, and an edit GitHub is slow to
// take, or does not, ends without touching the one begun since. A page loaded again has the half, the edit's words, what
// did not go and, as one that may have, what was on its way.
import { waitFor } from '../../lib/testserver.mjs';
import { startFakeGitHub } from '../fakes/fakegithub.mjs';

const gh = await startFakeGitHub({
  users: ['me', 'ana'],
  orgs: { 'acme-chat': ['me'] },
  since: Date.now(),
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

    // yours went, and GitHub's gateway said it did not: it may have gone, till a look brings it
    const enter = () =>
      ctx.evaluate(
        `${query('#rmbox')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))`,
      );

    const outs = `document.querySelectorAll('#rmlog .rmmsg.out').length`;
    const times = async body => (await said()).filter(words => words === body).length;
    const posts = (method, path) => method === 'POST' && path.endsWith('/comments');

    gh.fault = (method, path) =>
      posts(method, path)
        ? { status: 502, done: true }
        : method === 'GET' && path.endsWith('/issues/comments')
          ? { wait: 2500 }
          : null;

    await ctx.fill('#rmbox', 'I am in');
    await enter();
    await ctx.waitFor(`!!${query('#rmlog .rmmsg.out.fail')}`, { what: 'its answer lost' });

    out.lost = await ctx.evaluate(
      `[...document.querySelectorAll('#rmlog .rmfail > *')].map(el => el.textContent).join(' | ')`,
    );

    ctx.assert.match(out.lost, /^It may have gone: .* \| Send again \| Edit$/);
    await ctx.settle();
    await ctx.shot('may-have-gone');
    gh.fault = null;
    await ctx.waitFor(`${outs} === 0`, { what: 'the look that brings it' });
    ctx.assert.equal(await times('I am in'), 1, 'once');

    // the server starting again with a send under way: the same
    gh.fault = (method, path) => (posts(method, path) ? { wait: 9000 } : null);
    await ctx.fill('#rmbox', 'see you there');
    await enter();
    const inRoom = body => gh.repo('acme-chat/room').issues[0].comments.filter(comment => comment.body === body).length;

    await waitFor(() => inRoom('see you there') === 1, { what: 'the message on GitHub' });
    await restart(() => {});

    await ctx.waitFor(`${outs} === 0 && /see you there/.test(${query('#rmlog')}.textContent)`, {
      what: 'it, read back',
    });

    ctx.assert.deepEqual([await times('see you there'), inRoom('see you there')], [1, 1], 'once, and sent once');

    // half a message in the box, and an old one edited: saved, the half is back
    const edit = words =>
      ctx.evaluate(
        `[...document.querySelectorAll('#rmlog .rmmsg')].find(message => message.querySelector('.rmbody').textContent.trim() === ${JSON.stringify(words)}).querySelector('[data-rm="editmsg"]').click()`,
      );

    const box = () => ctx.evaluate(`[${query('#rmbox')}.value, !${query('#rmediting')}.hidden]`);

    await ctx.fill('#rmbox', 'half of a long');
    await edit('I am in');
    ctx.assert.deepEqual(await box(), ['I am in', true]);
    await ctx.fill('#rmbox', 'I am in too');
    await enter();
    await ctx.waitFor(`${query('#rmediting')}.hidden`, { what: 'the edit saved' });
    ctx.assert.deepEqual(await box(), ['half of a long', false], 'the half, back');

    // the first still on its way as a second is typed: its end leaves the second alone, whether it was taken or not
    const edits = method => method === 'PATCH';

    gh.fault = method => (edits(method) ? { wait: 1200 } : null);
    await edit('I am in too');
    await ctx.fill('#rmbox', 'I am in, late');
    await enter();
    await edit('see you there');
    await ctx.fill('#rmbox', 'see you there, once the');
    await waitFor(() => inRoom('I am in, late') === 1, { what: 'the first edit on GitHub' });
    await ctx.waitFor(`!${query('#rmlog .rmmsg.saving')}`, { what: 'the first edit over' });
    await ctx.sleep(400);
    ctx.assert.deepEqual(await box(), ['see you there, once the', true], 'the second goes on');

    gh.fault = method => (edits(method) ? { status: 422, wait: 1200 } : null);
    await enter();
    await edit('I am in, late');
    await ctx.fill('#rmbox', 'I am in, after all');
    await ctx.waitFor(`!/once the/.test(${query('#rmlog')}.textContent)`, { what: 'what was not taken, as it was' });
    ctx.assert.deepEqual(await box(), ['I am in, after all', true], 'one not taken leaves it alone too');
    gh.fault = null;
    await edit('see you there');
    ctx.assert.deepEqual(await box(), ['see you there, once the', true], 'its words are there for the next edit');
    await click('#rmediting [data-rm="unedit"]');
    ctx.assert.deepEqual(await box(), ['half of a long', false], 'and the half is back at the end');

    // the page loaded again: one refused, one on its way and never answered, one behind it, an edit and the half
    gh.fault = (method, path) => (posts(method, path) ? { status: 422 } : null);
    await ctx.fill('#rmbox', 'refused');
    await enter();
    await ctx.waitFor(`!!${query('#rmlog .rmmsg.out.fail')}`, { what: 'one refused' });
    const lateAsk = [];

    gh.fault = (method, path) => {
      if (!posts(method, path)) return null;
      lateAsk.push(path);
      return { status: 502, wait: 5000 };
    };

    await ctx.fill('#rmbox', 'on its way');
    await enter();
    await ctx.fill('#rmbox', 'behind it');
    await enter();
    await waitFor(() => lateAsk.length === 1, { what: 'GitHub asked' });
    await ctx.fill('#rmbox', 'half of\na longer one\n\nin a few lines');
    await edit('see you there');
    await ctx.fill('#rmbox', 'see you there at noon');
    await ctx.reload();
    await ctx.waitFor(`!!${query('#sbChat')}`, { what: 'the chat in the bar again' });
    await click('#sbChat');
    await ctx.waitFor(`document.querySelectorAll('#rmlog .rmmsg.out').length === 3`, { what: 'what did not go' });

    out.back = await ctx.evaluate(
      `[...document.querySelectorAll('#rmlog .rmmsg.out')].map(message => message.querySelector('.rmbody').textContent.trim() + ' / ' + message.querySelector('.rmfail span').textContent)`,
    );

    ctx.assert.match(out.back[0], /^refused \/ Not sent: /);
    ctx.assert.match(out.back[1], /^on its way \/ It may have gone: /);
    ctx.assert.match(out.back[2], /^behind it \/ (Not sent|It may have gone): /);
    ctx.assert.deepEqual(await box(), ['half of\na longer one\n\nin a few lines', false], 'the half, kept');

    ctx.assert.ok(
      await ctx.evaluate(`${query('#rmbox')}.clientHeight >= ${query('#rmbox')}.scrollHeight - 2`),
      'all of it in sight',
    );

    await ctx.settle();
    await ctx.shot('after-a-reload');
    await edit('see you there');
    ctx.assert.deepEqual(await box(), ['see you there at noon', true], "the edit's words, kept");
    await click('#rmediting [data-rm="unedit"]');

    return out;
  } finally {
    await gh.close();
  }
}
