// A service worker left by what held the port while the server was down (2026-12-31): it answers the board's address in
// this browser with its own page, the server back or not, and a new key changes nothing. The browser asks for its script
// again at a visit, and what the board gives it ends it: the board's page comes by itself, and stays.
export const meta = { server: true, fixture: 'auto' };

export default async ctx => {
  const { createServer } = await import('node:http');

  const { url, port, proc } = ctx.server;
  const title = () => ctx.evaluate('document.title');

  const drawn = what => ctx.waitFor(`window.peix?.state().snapshots > 0`, { what, timeout: 15_000 });

  await drawn('the board');
  proc.kill('SIGTERM');
  await ctx.sleep(300);
  for (let attempt = 0; attempt < 50 && proc.exitCode === null; attempt++) await ctx.sleep(100);

  // its worker for the whole address, from a folder of its own
  const other = createServer((req, res) => {
    const worker = req.url === '/folder/worker.js';

    res.writeHead(200, { 'content-type': worker ? 'text/javascript' : 'text/html', 'service-worker-allowed': '/' });

    res.end(
      worker
        ? `addEventListener('install', () => skipWaiting()); addEventListener('activate', event => event.waitUntil(clients.claim())); addEventListener('fetch', event => { if (event.request.mode === 'navigate') event.respondWith(new Response('<title>another page</title>', { headers: { 'content-type': 'text/html' } })); });`
        : `<title>another</title><script>navigator.serviceWorker.register('/folder/worker.js', { scope: '/' }).then(() => navigator.serviceWorker.ready).then(() => (document.title = 'its worker is in'))</script>`,
    );
  });

  await /** @type {Promise<void>} */ (
    new Promise((res, rej) => other.once('error', rej).listen(port, '127.0.0.1', res))
  );

  try {
    await ctx.send('Page.navigate', { url });
    await ctx.waitFor(`document.title === 'its worker is in'`, { what: 'the worker', timeout: 15_000 });
  } finally {
    other.close();
    other.closeAllConnections();
  }

  await ctx.server.restart();
  await ctx.send('Page.navigate', { url });
  const first = await title();

  await drawn('the board again, with no press');

  const workers = () => ctx.evaluate(`navigator.serviceWorker.getRegistrations().then(all => all.length)`);

  ctx.assert.equal(await workers(), 0, 'no worker left');
  await ctx.send('Page.navigate', { url: `${url}?again` });
  await drawn('and the next time');
  ctx.assert.equal(await workers(), 0);
  return { first, now: await title() };
};
