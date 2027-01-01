// The tray and the dock's count: what wants you is there, a press opens it, and the window closes into it.
import assert from 'node:assert/strict';

export default async function ({ ask, page, desk, wait, chats }) {
  const post = message => page(`void window.webkit.messageHandlers.hub.postMessage(${JSON.stringify(message)})`);

  await wait('the item', () => desk('item'));
  assert.equal((await desk('item')).IconName, 'peixtray-quiet-symbolic');

  assert.deepEqual(
    (await desk('menu')).map(({ label }) => label),
    ['Show the board', 'Quit'],
  );

  const needs = [{ id: chats[1].id, title: 'May_I <b>', project: 'repo-b', since: Date.now() - 12 * 60_000 }];

  const asking = { type: 'state', needs, replied: [{ id: chats[0].id }], mutes: [] };

  // said again till it stands: the page says its own whenever that changes, as when a chat is opened
  await wait('the count', async () => {
    await post(asking);
    return (await desk('badge')) === 2;
  });

  const item = await desk('item');

  assert.equal(item.IconName, 'peixtray-wants-symbolic');
  assert.equal(item.XAyatanaLabel, '1', 'a reply is no number: it would drown a question');
  assert.equal(item.ToolTip[3], '1 asking you, 1 new reply');
  assert.equal((await desk('menu'))[1].label, 'May__I <b>  ·  repo-b  ·  waited 12 min');

  // closed, it is in the tray, and a question there opens its chat
  await ask('close');
  await wait('the window gone', async () => !(await ask('state')).visible);
  await desk('press', { label: 'repo-b' });
  await wait('the window back', async () => (await ask('state')).visible);
  await wait('at the chat', async () => (await page('location.hash')).includes(chats[1].id));

  // a press on a row that went while the menu was open is no press on what stands there now
  await ask('close');
  await wait('the window gone once more', async () => !(await ask('state')).visible);
  let asked = null;

  await wait('its row', async () => {
    await post(asking);
    asked = (await desk('menu')).find(({ label }) => label?.includes('repo-b')); // by its words: the second may be Quit
    return asked;
  });

  await post({ type: 'state', needs: [], replied: [], mutes: [] });
  await wait('no one asking', async () => (await desk('menu')).length === 2);
  await desk('press', { row: asked.id });
  await desk('press', { row: asked.id + 1 });
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal((await ask('state')).visible, false, 'a row that went did something');
  await ask('show');

  // no tray, no hiding: a window nobody could bring back
  await ask('close');
  await wait('the window gone again', async () => !(await ask('state')).visible);
  await desk('tray', { on: false });
  await wait('the window out of a tray that went', async () => (await ask('state')).visible);
  await desk('tray', { on: true });
  await wait('in the tray again', async () => (await ask('state')).tray.there);
}
