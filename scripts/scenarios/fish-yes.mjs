// What becomes of a row in the fish's box (2026-12-28). What this checks: Not now puts a chat off, here and on Home alike,
// till it asks something else or the foot brings it back, the next chat in its place, and with the last of all the box goes.
import { appendFileSync } from 'node:fs';
import { makeFixture, replyLines } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const ago = minutes => new Date(Date.now() - minutes * 60_000);

export const meta = { fixture: 'auto', fake: true, size: [1440, 900], env: { REGISTRY_POLL_MS: '500' } };

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const read = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
  const names = () => read(`[...document.querySelectorAll('#fishBox .fbwho')].map(one => one.textContent)`);
  const rowOf = chat => `#fishBox .fbrow[data-key="chat:${chat.id}"]`;
  const shut = () => run(`document.querySelector('#fishBox').hidden`);

  const middle = selector =>
    read(
      `(box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
    );

  const mouse = (type, at) => ctx.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });

  const over = async selector =>
    ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...(await middle(selector)) });

  const away = () => ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 200 });

  /** Pressed where it stands, once it takes a press again. */
  const press = async selector => {
    await ctx.sleep(450);
    const at = await middle(selector);

    await mouse('mousePressed', at);
    await mouse('mouseReleased', at);
  };

  const cwd = tmpDir('peix-acme-');

  const chats = makeFixture(
    ctx.fixture.dir,
    ['Front', 'Alpha', 'Bravo', 'Charlie', 'Delta'].map((title, at) => ({
      cwd,
      title,
      prompt: title.toLowerCase(),
      reply: title === 'Front' ? 'Done.' : `It is in.\n\nWant me to go on with ${title}?`,
      at: ago(10 + 2 * at),
    })),
  ).chats;

  const [front, alpha, bravo, charlie, delta] = chats;

  for (const chat of ctx.fixture.chats) await ctx.server.post(`api/sessions/${chat.id}/done`, { done: true });

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: {} }),
  });

  await ctx.waitFor(
    `${JSON.stringify([alpha, bravo, charlie, delta].map(chat => chat.id))}.every(id => peix.session(id)?.foot?.ask) && document.querySelector('.fhit')`,
    { what: 'who asks', timeout: 20_000 },
  );

  await ctx.openChat(front.id);
  await press('.fhit');
  await ctx.settle();
  assert.deepEqual(await names(), ['Alpha', 'Bravo', 'Charlie']);
  assert.match(await text('#fishFirst'), /^4 chats ask you/);

  // ---- Not now: there while you are at the row, over no word of it; the next chat comes in its place, and Home has it so
  const seen = chat => run(`getComputedStyle(document.querySelector('${rowOf(chat)} .fbnot')).opacity`);

  assert.equal(await seen(alpha), '0');
  await over(`${rowOf(alpha)} .fbq`);
  assert.equal(await seen(alpha), '1');

  assert.ok(
    await run(
      `(row => row.querySelector('.fbw time').getBoundingClientRect().right <= row.querySelector('.fbnot').getBoundingClientRect().left)(document.querySelector('${rowOf(alpha)}'))`,
    ),
    'clear of the name and its time',
  );

  await ctx.shot('not-now');
  await press(`${rowOf(alpha)} .fbnot`);
  await ctx.settle();
  assert.deepEqual(await names(), ['Delta', 'Bravo', 'Charlie']);
  assert.match(await text('#fishFirst'), /^3 chats ask you/);
  assert.equal(await run(`peix.session('${alpha.id}').foot.ask !== null`), true, 'it asks yet');
  await away();
  await ctx.waitFor(`/^Bring back the one put off$/.test(document.querySelector('#fishBox .fbfoot').textContent)`);
  await press('.fhit'); // away with it
  assert.equal(await shut(), true);
  await ctx.key('Digit0');

  await ctx.waitFor(`document.querySelector('#home .sitgo')?.innerText === 'Answer the 3 that ask you'`, {
    what: 'Home without it',
    timeout: 10_000,
  });

  // …till it asks something else
  await ctx.openChat(front.id);

  appendFileSync(
    alpha.file,
    `${replyLines({ id: alpha.id, cwd, text: 'The tests pass.\n\nShall I merge Alpha?', at: new Date() })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await press('.fhit');
  await ctx.waitFor(`document.querySelector('${rowOf(alpha)}')`, { what: 'Alpha again', timeout: 20_000 });

  // …or you bring it back; and the last of all put off, the box goes
  await over(`${rowOf(alpha)} .fbq`);

  for (const chat of [alpha, bravo, charlie, delta]) {
    await ctx.waitFor(`document.querySelector('${rowOf(chat)}')`, { what: 'its row' });
    await press(`${rowOf(chat)} .fbnot`);
    await ctx.settle();
  }

  assert.equal(await shut(), true, 'nothing else there: it went home');
  await press('.fhit');
  await ctx.settle();
  assert.match(await text('#fishFirst'), /^Nothing waits on you/);
  assert.equal(await text('#fishBox .fbfoot'), 'Bring back the 4 put off');
  await over('#fishBox .fbfoot');
  await press('#fishBox [data-fb="back"]');
  await ctx.settle();
  assert.deepEqual(await names(), ['Alpha', 'Bravo', 'Charlie']);

  return { ok: true };
}
