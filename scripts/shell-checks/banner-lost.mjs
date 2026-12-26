// A banner's reply that cannot be sent says so in a banner, with the words you wrote, which are nowhere else: the page's
// own for a chat it does not have, the shell's when the page is not there yet to be asked.
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

export default async function (ctx) {
  await ctx.board();

  const banner = count =>
    waitFor(async () => (list => list.length === count && list.at(-1))(await ctx.ask('banners')), {
      what: `${count} banners`,
    });

  await ctx.ask('answered', { chat: 'no-such-chat', text: 'keep the retry at three' });

  ctx.assert.deepEqual(await banner(1), [
    'Reply not sent',
    'it is not on the board. You wrote: “keep the retry at three”',
  ]);

  await ctx.js(`window.peixReply = null; return true`); // a page between two loads
  await ctx.ask('answered', { chat: 'no-such-chat', text: 'say why in the PR' });

  ctx.assert.deepEqual(await banner(2), ['Reply not sent', 'the board was not open. You wrote: “say why in the PR”']);
}
