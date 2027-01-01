// Begun at login: in the tray with no window, awake there, and the menu's switch for it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const meta = { app: { PEIX_START: 'tray' } };

export default async function ({ ask, page, desk, wait, chats, home }) {
  await wait('the tray', () => desk('item'));
  assert.equal((await ask('state')).visible, false, 'a window nobody asked for');

  // the board's page runs with no window: what wants you is counted
  const needs = [{ id: chats[1].id, title: 'A chat', project: 'repo-b', since: Date.now() }];

  // said again till it stands: the page says its own as it starts
  await wait('the count', async () => {
    await page(
      `void window.webkit.messageHandlers.hub.postMessage(${JSON.stringify({ type: 'state', needs, replied: [] })})`,
    );

    return (await desk('badge')) === 1;
  });

  await desk('press', { label: 'Show the board' });
  await wait('the window', async () => (await ask('state')).visible);

  const file = join(home, 'config', 'autostart', 'net.peixairada.Board.desktop');

  assert.equal(await ask('login'), false);
  await ask('act', { name: 'login' });
  await wait('it is on', () => ask('login'));
  assert.match(readFileSync(file, 'utf8'), /^Exec=env PEIX_START=tray PORT=7331 /m);
  await ask('act', { name: 'login' });
  await wait('it is off', async () => !(await ask('login')));
  assert.ok(!existsSync(file));
}
