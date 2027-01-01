// An alert on the desktop: shown once and by the window, answered where it stands, taken back when it would answer wrongly.
import assert from 'node:assert/strict';

// a server that shows alerts itself, with no bus to show one on: it would say so in its log
export const meta = { env: { NOTIFY: 'native', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/nowhere' } };

export default async function ({ ask, page, desk, wait, chats, srv }) {
  const id = chats[0].id;
  const post = message => page(`void window.webkit.messageHandlers.hub.postMessage(${JSON.stringify(message)})`);

  const alert = {
    type: 'alert',
    kind: 'reply',
    project: 'repo-a',
    title: 'Two PRs',
    snippet: 'Both <b>reviewed</b>',
    sessionId: id,
    at: 'then',
    yes: true,
  };

  const notes = () => desk('notes');

  await wait('the list', () => page('!!document.querySelector("#slist > .card")'));
  // in front a chat's is on its card, and a plugin's nowhere else
  await ask('front', { on: true });
  await post(alert);
  await post({ ...alert, kind: 'plugin', heading: 'Lunch', sessionId: '', front: true });
  await wait('a plugin’s', async () => (await notes()).some(({ title }) => title === 'Lunch'));
  assert.equal((await notes()).length, 1, 'a chat’s was shown over its own card');
  await desk('clear');
  await ask('front', { on: false });

  await ask('close'); // behind: in front it would say nothing
  await wait('hidden', async () => !(await ask('state')).visible);

  await post({ ...alert, quiet: true });
  await post(alert);
  await wait('the alert', async () => (await notes()).length === 1);

  const [note] = await notes();

  assert.equal(note.id, id);
  assert.equal(note.title, 'Claude replied · repo-a');
  assert.equal(note.body, 'Two PRs\nBoth <b>reviewed</b>');

  assert.deepEqual(
    note.buttons.map(({ label }) => label),
    ['Yes', 'Done', 'In an hour'],
  );

  // a button does its work in the page, and brings nothing to the front
  await page('void (window.pressed = null, window.peixDone = (...given) => (pressed = given))');
  await ask('act', { name: 'alert', what: ['done', { kind: 'reply', sessionId: id, hash: '', at: 'then' }] });
  await wait('done', () => page('window.pressed'));
  assert.deepEqual(await page('window.pressed'), [id]);
  assert.equal((await ask('state')).visible, false);

  // the chat asks now: a yes to the reply would answer the question
  await post({ type: 'state', needs: [{ id, title: 'x', project: 'y', since: 0 }], replied: [], mutes: [] });
  await wait('it is taken back', async () => (await notes()).length === 0);

  // read somewhere else, a reply goes from the desktop; a question stays till it is answered; a PR's turn stays
  const brief = { id, title: 'x', project: 'y', since: 0 };
  const say = (needs, replied) => post({ type: 'state', needs, replied, mutes: [] });

  await say([], [brief]);
  await post(alert);
  await wait('the reply', async () => (await notes()).length === 1);
  await say([], []);
  await wait('read, it goes', async () => (await notes()).length === 0);

  await say([brief], []);
  await post({ ...alert, kind: 'needs-input' });
  await wait('the question', async () => (await notes()).length === 1);
  await say([brief], [{ ...brief, id: 'another' }]);
  await say([brief], []);
  assert.equal((await notes()).length, 1, 'another chat’s reply read took it');
  await say([], []);
  await wait('answered, it goes', async () => (await notes()).length === 0);

  await say([], [brief]);
  await post({ ...alert, kind: 'pr', heading: 'Your move · repo-a#1' });
  await wait('a PR’s turn', async () => (await notes()).length === 1);
  await say([], []);
  await page('new Promise(resolve => setTimeout(resolve, 200))');
  assert.equal((await notes()).length, 1, 'a PR’s turn went as its chat was read');
  await post({ type: 'state', needs: [], replied: [], mutes: [id] });
  await wait('muted, it goes', async () => (await notes()).length === 0);

  // the alert itself opens the chat
  await ask('act', { name: 'alert', what: ['open', { kind: 'reply', sessionId: id, hash: '', at: '' }] });
  await wait('the window', async () => (await ask('state')).visible);
  await wait('the chat', async () => (await page('location.hash')).includes(id));

  // one of the server's own, the whole way: shown once, by the window, the server's told to keep out of it
  await ask('close');
  await wait('hidden again', async () => !(await ask('state')).visible);
  await srv.api('api/test-notify', { method: 'POST' });
  await wait('the server’s alert', async () => (await notes()).length === 1);
  assert.doesNotMatch(srv.logText(), /a notification:/, 'the server tried to show it too');
}
