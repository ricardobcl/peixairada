// Pages stay loaded behind the ones on show, as many as there is room for (2026-12-24): nine of them are all still there
// when macOS has memory to spare, another chat's go first when it says there is little, and the open chat's after them,
// never the one in sight. One let go of comes back at the address it had been followed to, not where its tab was opened.
import { createServer } from 'node:http';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

export default async function (ctx) {
  const site = createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(`<!doctype html><title>acme</title><body>${req.url}</body>`);
  });

  await new Promise(up => site.listen(0, '127.0.0.1', () => up(true)));

  try {
    const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}`;
    const [one, two] = ctx.fixture.chats;
    const views = async () => Object.keys((await ctx.win()).panes).map(key => key.slice(key.lastIndexOf('/') + 1));

    const open = async name => {
      await ctx.link(`${base}/${name}`);
      const { key } = await ctx.halfOf(`${base}/${name}`);

      await waitFor(async () => (await ctx.win()).panes[key]?.up, { what: `${name} up` });
      return key;
    };

    await ctx.board();
    await ctx.openChat(two.id);
    await open('t1');
    await open('t2');
    await ctx.openChat(one.id);
    const first = await open('o1');

    await ctx.page(first, `location.href = '/o1/files'; return true`);

    await waitFor(async () => (await ctx.page(first, `return location.pathname`).catch(() => null)) === '/o1/files', {
      what: 'o1 followed',
    });

    for (const name of ['o2', 'o3', 'o4', 'o5', 'o6', 'o7']) await open(name);
    ctx.assert.equal((await views()).length, 9, 'all nine still there');

    // little memory: another chat's go, the open chat's stay
    ctx.assert.equal(await ctx.ask('memory', { word: 'warning' }), 8);
    ctx.assert.deepEqual((await views()).sort(), ['o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7', 't2']);

    // very little: the open chat's too, the least recently shown first, never the one in sight
    ctx.assert.equal(await ctx.ask('memory', { word: 'critical' }), 4);
    ctx.assert.deepEqual((await views()).sort(), ['o4', 'o5', 'o6', 'o7']);
    ctx.assert.equal(await ctx.ask('memory', { word: 'normal' }), 16);

    // its tab again: where it was followed to
    await ctx.js(`document.querySelector('.ptab[data-tab="${first}"]').click(); return true`);
    await waitFor(async () => (await ctx.win()).panes[first]?.up, { what: 'o1 made again' });
    ctx.assert.equal(await ctx.page(first, `return location.pathname`), '/o1/files');
    return { room: 16 };
  } finally {
    site.closeAllConnections();
    site.close();
  }
}
