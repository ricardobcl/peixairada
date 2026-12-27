// An alert where the desktop takes it the freedesktop way, as KDE does: its body is markup there, and a chat's words are not.
import assert from 'node:assert/strict';

export const meta = { env: { NOTIFY: 'native', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/nowhere' } };

export default async function ({ ask, page, desk, wait, chats }) {
  const id = chats[0].id;
  const post = message => page(`void window.webkit.messageHandlers.hub.postMessage(${JSON.stringify(message)})`);

  await wait('the list', () => page('!!document.querySelector("#slist > .card")'));
  await desk('kde');
  await ask('close');
  await wait('hidden', async () => !(await ask('state')).visible);

  const alert = {
    type: 'alert',
    kind: 'reply',
    project: 'repo-a',
    title: 'if a < b & c',
    snippet: '<a href="https://example.invalid/">here</a> <img src="file:///x.png">',
    sessionId: id,
    at: 'then',
  };

  await post(alert);

  await wait('the alert', async () => (await desk('notes')).length === 1);
  const [note] = await desk('notes');

  assert.equal(note.from, 'peixAIrada');
  assert.equal(note.title, 'Claude replied · repo-a');

  assert.equal(
    note.body,
    'if a &lt; b &amp; c\n&lt;a href="https://example.invalid/"&gt;here&lt;/a&gt; &lt;img src="file:///x.png"&gt;',
  );

  // a press comes back by the desktop's word for it
  await page('void (window.pressed = null, window.peixDone = (...given) => (pressed = given))');
  await desk('answer', { note: note.id, label: 'Done' });
  await wait('done', () => page('window.pressed'));
  assert.deepEqual(await page('window.pressed'), [id]);

  // the alert itself opens the chat; another one, for a press is the end of it
  await post(alert);
  await wait('another', async () => (await desk('notes')).length === 2);
  await desk('answer', { note: (await desk('notes'))[1].id });
  await wait('the chat', async () => (await page('location.hash')).includes(id));
}
