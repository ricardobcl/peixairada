// Begun at login on a desktop with no tray: the window shows, since nothing else could bring it.
import assert from 'node:assert/strict';
import { sleep } from '../../lib/testserver.mjs';

export const meta = { app: { PEIX_START: 'tray' }, tray: false };

export default async function ({ ask, wait }) {
  assert.equal((await ask('state')).visible, false, 'a tray may still come');
  await sleep(12_000);
  await wait('the window', async () => (await ask('state')).visible);
}
