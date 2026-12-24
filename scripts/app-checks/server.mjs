// No server, then a stranger on its port, then the board: said, never trusted, and shown once it proves itself.
import assert from 'node:assert/strict';

export const meta = { down: true, env: {}, app: { PORT: '1' } }; // nothing listens there

export default async function ({ ask, wait, asked, desk, log }) {
  await wait('it is said', async () => (await ask('state')).page === 'why');
  assert.match(asked(), /^--user start peixairada\.service$/m);
  await wait('the tray says it', async () => (await desk('item'))?.IconName === 'peixairada-down-symbolic');
  assert.ok((await desk('menu')).some(({ label }) => label === 'Restart the server'));
  await desk('press', { label: 'Restart' });
  await wait('systemd asked', () => /^--user restart peixairada\.service$/m.test(asked()));
  assert.doesNotMatch(log(), /[?&]key=[0-9a-f]/);
}
