// A page on its way, in the real shell (2026-12-24, `peixPaneLoad`): its tab is there and its view down till there is
// something to see, the board's words where it will be; then it is up, with the keys. An address nobody answers says
// why and stays, its view down and the keys with the board; Retry loads what did not open, once something answers there.
// A load cancelled before anything came leaves no view behind. A page followed to one that does not open can go back.
import { createServer } from 'node:http';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

export default async function (ctx) {
  const held = [];

  const answer = (req, res) => {
    res.setHeader('content-type', 'text/html');
    if (req.url === '/slow' || req.url === '/never') held.push(res);
    else res.end(`<!doctype html><title>acme</title><body>${req.url}</body>`);
  };

  const site = createServer(answer);

  await new Promise(up => site.listen(0, '127.0.0.1', () => up(true)));
  const port = server => /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  const base = `http://127.0.0.1:${port(site)}`;
  const later = createServer(answer);

  await new Promise(up => later.listen(0, '127.0.0.1', () => up(true)));
  const shut = port(later);

  await new Promise(down => later.close(() => down(true))); // a port nobody answers on, for now

  try {
    const [chat] = ctx.fixture.chats;
    const pane = async key => (await ctx.win()).panes[key];

    const card = () =>
      ctx.js(`return document.querySelector('.gwait:not(.quiet)')?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);

    const says = (want, what) => waitFor(async () => want.test((await card()) || ''), { what, timeout: 10_000 });

    await ctx.board();
    await ctx.openChat(chat.id);

    // slow: the tab, the words, no view; then the page, up
    await ctx.link(`${base}/slow`);
    const { key } = await ctx.halfOf(`${base}/slow`);

    await says(/^Opening 127\.0\.0\.1:\d+…/, 'what it waits for');
    ctx.assert.equal((await pane(key))?.up, false, 'its view down meanwhile');
    held.pop().end('<!doctype html><title>acme</title><body>slow</body>');
    await waitFor(async () => (await pane(key))?.up, { what: 'the page up' });
    await waitFor(async () => (await card()) === null, { what: 'the words gone' });

    // ⌘L from the page: its address in a box, the keys with the board; VS Code Web's is its own
    const cmdL = editor => ctx.ask('hotkey', { code: 37, chars: 'l', mods: ['cmd'], editor });

    ctx.assert.deepEqual(await cmdL(false), ['KeyL', 'cmd']);
    ctx.assert.equal(await cmdL(true), null);
    await ctx.key('KeyL', 'cmd');
    await ctx.until(`document.activeElement?.matches('.pedit')`, 'its address in a box');

    await ctx.js(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return true`,
    );

    // nobody answers: why, and Retry once somebody does
    const dead = `http://127.0.0.1:${shut}/there`;

    await ctx.link(dead);
    const { key: deadKey } = await ctx.halfOf(dead);

    await says(/did not open .+ Retry/, 'why it did not open');
    ctx.assert.equal((await pane(deadKey)).up, false);
    const again = createServer(answer);

    await new Promise(up => again.listen(shut, '127.0.0.1', () => up(true)));

    try {
      await ctx.js(`document.querySelector('.gwait [data-w="retry"]').click(); return true`);
      await waitFor(async () => (await pane(deadKey))?.up, { what: 'the page, on Retry', timeout: 10_000 });
      ctx.assert.equal(await ctx.page(deadKey, `return document.body.textContent`), '/there');
    } finally {
      again.closeAllConnections();
      await new Promise(down => again.close(() => down(true)));
    }

    // followed to one that does not open, and back to the page it was on
    await ctx.page(deadKey, `location.href = '/gone'; return true`);
    await says(/Back to the page/, 'the page under it offered');
    await ctx.js(`document.querySelector('.gwait [data-w="under"]').click(); return true`);
    await waitFor(async () => (await pane(deadKey))?.up, { what: 'the page it was on' });
    ctx.assert.equal(await ctx.page(deadKey, `return document.body.textContent`), '/there');

    // cancelled before anything came: no view left loading
    await ctx.link(`${base}/never`);
    const { key: never } = await ctx.halfOf(`${base}/never`);

    await waitFor(() => held.length, { what: 'it asked' });

    await waitFor(async () => ctx.js(`return !!document.querySelector('.gwait [data-w="cancel"]')`), {
      what: 'Cancel',
      timeout: 8000,
    });

    await ctx.js(`document.querySelector('.gwait [data-w="cancel"]').click(); return true`);
    await waitFor(async () => !(await pane(never)), { what: 'its view gone' });
    return { key };
  } finally {
    for (const res of held) res.destroy();
    site.closeAllConnections();
    site.close();
  }
}
