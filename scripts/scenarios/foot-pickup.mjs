// A reply cut off at the chat's foot (2026-12-24, server/pickup.mjs, chat/foot.js; the board's part is pickup.test.mjs).
// What this checks: the row says when it goes on and Go on now does not wait; typed by the board it is said as the
// board's; Not now leaves the reply and the row; switched off in Settings › Loops, Go on is yours; and its sentence is in
// Loops with what it did.
import { appendFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { apiErrorLines } from '../fixture.mjs';

// the network it waits for
const net = createServer(socket => socket.on('error', () => {}).end());

await new Promise(done => net.listen(0, '127.0.0.1', () => done(null)));
net.unref();

// its answer to the board's word: twenty lines, more than a second of a turn
const answer = join(tmpDir('peix-foot-pickup-'), 'answer');

writeFileSync(answer, Array.from({ length: 20 }, (_, line) => `Line ${line + 1} of the rest.`).join('\n'));

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: {
    REGISTRY_POLL_MS: '300',
    PICKUP_HOST: `127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (net.address()).port}`,
    FAKE_LOOK: answer,
    PICKUP_HOLD_MS: '4000',
    PICKUP_ASK_MS: '200',
  },
};

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;
  const { assert } = ctx;
  const row = `document.querySelector('#waitline')`;

  const cut = () =>
    appendFileSync(
      chat.file,
      `${apiErrorLines({ id: chat.id, cwd: chat.cwd })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const shows = (what, test) =>
    ctx.waitFor(`!${row}.hidden && ${test}.test(${row}.innerText.replace(/\\s+/g, ' '))`, { what, timeout: 9000 });

  const press = act => ctx.evaluate(`document.querySelector('#waitline [data-foot="${act}"]').click()`);
  const idle = what => ctx.waitFor(`window.peix.session('${chat.id}').status === 'idle'`, { what });
  const prompt = `window.peix.session('${chat.id}').lastPrompt`;

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  const before = await ctx.evaluate(prompt);

  // by itself
  cut();

  await shows(
    'when it goes on',
    '/^Goes on in 0:0\\d The connection dropped in the middle of the reply Go on now Not now$/',
  );

  await ctx.settle();
  await ctx.shot('1-goes');
  await shows('said for you', '/^Said for you “continue”/');
  await idle('its answer');
  assert.equal(await ctx.evaluate(prompt), before, 'no word of yours');

  // not now
  await ctx.sleep(20);
  cut();
  await shows('again', '/^Goes on in/');
  await press('cut');
  await ctx.waitFor(`${row}.hidden || !/Goes on|Cut off/.test(${row}.innerText)`, { what: 'left' });

  // now
  await ctx.sleep(20);
  cut();
  await shows('a third', '/^Goes on in/');
  await press('go');
  await ctx.waitFor(`${prompt} === 'continue'`, { what: 'your own word' });
  await idle('its answer');

  // the switch
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'Settings' });
  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="loops"]').click()`);
  await ctx.evaluate(`document.querySelector('#puOn').scrollIntoView({ block: 'center' })`);
  await ctx.settle();
  await ctx.shot('2-settings');
  await ctx.evaluate(`document.querySelector('#puOn').click()`);

  await waitFor(async () => (await ctx.server.api('api/loops')).body.auto.pickup.on === false, {
    what: 'switched off',
  });

  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.sleep(20);
  cut();
  await shows('yours', '/^Cut off The connection dropped in the middle of the reply Go on Not now$/');
  await ctx.settle();
  await ctx.shot('3-yours');

  // in Loops
  await ctx.evaluate('window.peix.loops()');
  const sentence = `document.querySelector('#lppage .lps[data-id="pickup"]')`;

  await ctx.waitFor(`/1 picked up/.test(${sentence}?.innerText)`, {
    what: 'its sentence, and what it did',
    timeout: 5000,
  });

  assert.ok(await ctx.evaluate(`${sentence}.classList.contains('off')`));
  await ctx.evaluate(`${sentence}.querySelector('[data-ls-open]').click()`);
  await ctx.waitFor(`document.querySelectorAll('#lppage .lprunrow').length === 1`, { what: 'the run' });
  await ctx.settle();
  await ctx.shot('4-loops');

  return { ok: true };
}
