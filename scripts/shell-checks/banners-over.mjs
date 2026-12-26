// A chat's banner leaves Notification Center once what it said is over (2026-12-26): its reply read on the board, or its
// question answered, the question's put off for later with it; a chat that starts asking takes back its reply's. What
// else comes under the chat's id, a PR's turn, stays. That a board loading again says nothing
// till it has heard its chats is chat-mute.mjs's.
export const meta = {};

export default async function (ctx) {
  await ctx.board();
  const chats = ids => ids.map(id => ({ id, project: '', title: id }));

  const state = (needs, replied) =>
    ctx.js(
      `webkit.messageHandlers.hub.postMessage(${JSON.stringify({ type: 'state', needs: chats(needs), replied: chats(replied), mutes: [] })}); return true`,
    );

  const held = async () => (await ctx.ask('held')).map(banner => banner.join(' '));

  await state(['asks', 'asks too'], ['read', 'unread', 'turns']);

  await ctx.ask('held', {
    banners: [
      ['read', 'reply-drawer'],
      ['unread', 'reply'],
      ['turns', 'reply-yes'],
      ['asks', 'later'],
      ['asks-later', 'later'],
      ['asks too', 'later'],
      ['new', 'reply'], // its alert came before the state that counts it
    ],
  });

  await state(['asks too', 'turns'], ['unread']);
  ctx.assert.deepEqual(await held(), ['unread reply', 'asks too later', 'new reply']);

  // a PR's turn under the same chat's id
  await ctx.ask('held', { banners: [['unread', 'hour']] });
  await state(['asks too', 'turns'], []);
  ctx.assert.deepEqual(await held(), ['unread hour']);

  return { left: await held() };
}
