// A server held up, then gone, then back: the page stays as it is, is never let go of for it, and what an alert's button
// could not do is said.
import assert from 'node:assert/strict';
import { sleep } from '../../lib/testserver.mjs';

export default async function ({ ask, page, desk, wait, chats, srv }) {
  const id = chats[0].id;
  const here = () => page('window.mark ?? null');
  const state = () => ask('state');
  const press = what => ask('act', { name: 'alert', what: [what, { kind: 'reply', sessionId: id, hash: '', at: '' }] });
  const notes = () => desk('notes');

  await wait('the list', () => page('!!document.querySelector("#slist > .card")'));
  await page('void (window.mark = 1)');

  // held up: a load asked for meanwhile waits, over the page there is, and is had once it answers
  process.kill(srv.proc.pid, 'SIGSTOP');

  try {
    await ask('act', { name: 'reload' });
    await sleep(6500); // past a look of the window's, which hears nothing for two seconds
    const { page: shown, tray } = await state();

    assert.deepEqual([shown, tray.down, await here()], ['board', false, 1], 'a slow server is taken for one gone');
  } finally {
    process.kill(srv.proc.pid, 'SIGCONT');
  }

  await wait('loaded again', async () => (await here()) === null);
  await wait('the list again', () => page('!!document.querySelector("#slist > .card")'));

  // gone: said in the tray, and the page stays, asked to load again or not
  await page('void (window.mark = 2)');
  const ended = new Promise(resolve => srv.proc.once('exit', resolve));

  srv.proc.kill();
  await ended;
  await wait('the tray says it', async () => (await state()).tray.down);
  await ask('act', { name: 'reload' });
  await sleep(2000);
  assert.deepEqual([(await state()).page, await here()], ['board', 2], 'the page was let go of');

  await press('done');
  await wait('what was not done, said', async () => (await notes()).length === 1);
  const [note] = await notes();

  assert.equal(note.title, 'Not marked done');
  assert.deepEqual(note.buttons ?? [], [], 'the same button again');

  // back: the same page goes on
  await srv.restart(); // on its own port
  await wait('the tray', async () => !(await state()).tray.down);
  assert.equal(await here(), 2, 'loaded again for a server that came back');
}
