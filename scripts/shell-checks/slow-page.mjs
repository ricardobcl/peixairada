// A board that takes long to load is let load (2026-12-26): the watchdog, which looks every five seconds and finds the
// server answering, asked for the page again each time and cut the one on its way, so it never came. Here what stands
// before the board answers its proof at once and holds the page itself for twelve seconds.
import { createServer, request } from 'node:http';

const HELD_MS = 12_000;
const asked = [];

export const meta = {
  front: server =>
    new Promise(up => {
      const front = createServer((req, res) => {
        const mine = `127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (front.address()).port}`;
        const theirs = `127.0.0.1:${server.port}`;

        const headers = Object.fromEntries(
          Object.entries(req.headers).map(([name, value]) => [name, String(value).replaceAll(mine, theirs)]),
        );

        const page = req.url === '/';

        const pass = () => {
          const on = request(
            { host: '127.0.0.1', port: server.port, path: req.url, method: req.method, headers },
            got => {
              res.writeHead(got.statusCode, got.headers);
              got.pipe(res);
            },
          );

          on.on('error', () => res.destroy());
          res.on('close', () => on.destroy());
          req.pipe(on);
        };

        if (!page) return pass();
        asked.push(Date.now());
        setTimeout(pass, HELD_MS);
      });

      front.listen(0, '127.0.0.1', () => up(front));
    }),
};

export default async function (ctx) {
  await ctx.until(`!!window.peix && peix.state().snapshots > 0`, 'the board', 40_000);
  ctx.assert.equal(asked.length, 1, 'its page asked for once');
  return { asked: asked.length };
}
