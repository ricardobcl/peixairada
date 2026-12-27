// A server held up, then gone, then back: the page stays as it is, never let go of for it.
import assert from 'node:assert/strict';
import { sleep } from '../../lib/testserver.mjs';

export default async function ({ ask, page, wait, srv }) {
  const here = () => page('window.mark ?? null');
  const state = () => ask('state');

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

  // back: the same page goes on
  await srv.restart(); // on its own port
  await wait('the tray', async () => !(await state()).tray.down);
  assert.equal(await here(), 2, 'loaded again for a server that came back');
}
