// A plugin's own channel (2026-12-19): beside its JSON calls (/api/x/<name>/…), its server part may serve HTTP on a Unix
// socket of its own (`ctx.socketPath`), and the board hands it the page's requests under /x/<name>/… — streams and
// WebSockets too: a simulator's live screen, a log's tail. Only the board's own page, with its key, gets there (the
// request's checks, foreign() and keyWant, as every route's); the key, the cookies and the board's own headers never
// reach the plugin, nor does a cookie of its come back.
import { connect } from 'node:net';
import { request } from 'node:http';
import { json } from './http.mjs';
import { keyWant } from './key.mjs';
import { foreign } from './origin.mjs';
import { plugins } from './plugins.mjs';

export const SOCKET_PATH = /^\/x\/([a-z][a-z0-9-]{0,31})(\/.*)?$/;

const KEPT_OUT =
  /^(x-peix-key|x-peix-app|cookie|host|connection|upgrade|keep-alive|proxy-.*|te|trailer|transfer-encoding)$/i;

const servedBy = name => plugins.find(plugin => plugin.ok && plugin.name === name && plugin.socket) || null;

/** What a page has open there counted while it is: an update taken by itself waits for it (plugin-auto.mjs). */
function counted(plugin, open) {
  const { streams } = plugin; // this start's: one started again counts afresh

  streams.add(open);
  open.once('close', () => streams.delete(open));
}

/** Where the request goes on the plugin's side: its path past /x/<name>, its query without the key. */
function pathFor(url, sub) {
  url.searchParams.delete('key');
  return `${sub || '/'}${url.search}`;
}

/** A request under /x/<name>/, passed to that plugin's socket and its answer streamed back. */
export function socketRoute(name, sub, req, res, url) {
  const plugin = servedBy(name);

  if (!plugin) return json(res, 404, { error: `the ${name} plugin serves nothing of its own` });
  const headers = Object.fromEntries(Object.entries(req.headers).filter(([field]) => !KEPT_OUT.test(field)));

  counted(plugin, res);

  const upstream = request(
    {
      socketPath: plugin.socket,
      method: req.method,
      path: pathFor(url, sub),
      headers: { ...headers, host: 'localhost' },
    },
    answer => {
      const out = Object.fromEntries(
        Object.entries(answer.headers).filter(
          ([field]) => !/^(set-cookie|connection|keep-alive|transfer-encoding)$/i.test(field),
        ),
      );

      res.writeHead(answer.statusCode || 502, out);
      answer.pipe(res);
      answer.on('error', () => res.destroy());
    },
  );

  upstream.on('error', error => {
    if (!res.headersSent) json(res, 502, { error: `the ${name} plugin: ${error.message}` });
    else res.destroy();
  });

  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
}

/** A WebSocket under /x/<name>/: its upgrade written to the plugin's socket, then the two piped together. */
export function socketUpgrade(req, socket, head) {
  const refuse = status => {
    socket.write(`HTTP/1.1 ${status}\r\n\r\n`);
    socket.destroy();
  };

  if (foreign(req)) return refuse('403 Forbidden');
  const url = new URL(req.url || '/', 'http://localhost');

  if (keyWant(req, url)) return refuse('401 Unauthorized');
  const [, name, sub] = SOCKET_PATH.exec(url.pathname) || [];
  const plugin = name && servedBy(name);

  if (!plugin) return refuse('404 Not Found');
  counted(plugin, socket);
  const upstream = connect(plugin.socket);

  const lines = [
    `${req.method} ${pathFor(url, sub)} HTTP/1.1`,
    'Host: localhost',
    'Connection: Upgrade',
    `Upgrade: ${req.headers.upgrade || 'websocket'}`,
  ];

  for (let at = 0; at < req.rawHeaders.length; at += 2) {
    if (!KEPT_OUT.test(req.rawHeaders[at])) lines.push(`${req.rawHeaders[at]}: ${req.rawHeaders[at + 1]}`);
  }

  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
  socket.on('close', () => upstream.destroy());
  upstream.on('close', () => socket.destroy());

  upstream.on('connect', () => {
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (head?.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
}
