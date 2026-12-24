// A file that is a page, a PDF or a video, shown beside its chat (2026-12-24): from a listener of its own, never the
// board's. An HTML file Claude wrote runs its scripts, so it is given an address with nothing of the board on it: another
// port, no key, and a name nobody can guess, which ends with the tab. Under that name are the file and what sits beside
// it that a page is made of — no dotfile, nothing covered (files.mjs), nothing a link leads out to.
// **It is cut off from the internet** until Allow is pressed for it. The file is in a frame of a page of ours: its own
// policy (CSP) names this address alone and boxes it (`sandbox`), and ours, which it cannot touch, refuses the frame
// another address, so it cannot leave by going somewhere. Another file here is loaded for it but never read by it: a
// script's own request (`Sec-Fetch-Dest: empty`) is given no leave (CORS), pressed or not.
// No CSP holds WebRTC back. The app's view has none, and Chrome is told by a header of its own, from 152 on; Firefox,
// Safari and an older Chrome know neither, and a script there could say what the page holds to any address: theirs runs
// none until Allow (`runs`).
import { constants } from 'node:fs';
import { open, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, relative } from 'node:path';
import { coveredWhy, inside, neverWhy, no, reach } from './files.mjs';

const ASIDES_MAX = 40; // the names held at once: past them the oldest ends

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
};

const SHOWN = /^\.(?:html?|pdf|mp4|m4v|mov|webm)$/i;
const asides = new Map(); // the unguessable name → {real, dir, alone, net, app}
let listening = null; // up, once asked for
let port = 0;

const escaped = text => text.replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`);

const SHUTS_FROM = 152; // the first Chrome to heed Connection-Allowlist by itself (file/page.js says it too)

/** Whether a page's scripts run where it is asked for from: allowed out, or somewhere that can shut in all of it. */
const runs = (aside, req) =>
  aside.net || aside.app || Number(/Chrome\/(\d+)/.exec(req.headers['user-agent'] || '')?.[1]) >= SHUTS_FROM;

/** What a page here may do: its own address, or, once allowed, the internet's. Boxed either way. */
function policyOf(aside, origin, name, scripts) {
  const here = `${origin}/${name}/f/`;

  const rules = aside.net
    ? [
        "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'",
        "base-uri 'self'",
        'sandbox allow-scripts allow-forms allow-popups',
      ]
    : [
        "default-src 'none'",
        `script-src ${here} blob: 'unsafe-inline' 'unsafe-eval'`,
        `style-src ${here} 'unsafe-inline'`,
        `img-src ${here} data: blob:`,
        `media-src ${here} data: blob:`,
        `font-src ${here} data:`,
        `frame-src ${here}`,
        'worker-src blob:',
        'connect-src data: blob:',
        "form-action 'none'",
        "base-uri 'none'",
        scripts ? 'sandbox allow-scripts' : 'sandbox',
      ];

  return [...rules, `frame-ancestors ${origin}`].join('; ');
}

/** The page of ours round the file, which it cannot reach: the frame it is in, or a video's player. */
function frameOf(aside, origin, name, scripts) {
  const file = basename(aside.real);
  const at = `f/${encodeURIComponent(file)}`;
  const page = /^\.html?$/i.test(extname(file));
  const frames = aside.net ? 'http: https:' : `${origin}/${name}/f/`;

  return {
    policy: `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; ${page ? `frame-src ${frames}` : `media-src ${origin}/${name}/f/`}`,
    html: `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>${escaped(file)}</title><style>html,body{height:100%;margin:0;overflow:hidden}iframe,video{display:block;width:100%;height:100%;border:0}iframe{background:#fff}video{background:#000}</style>${
      page
        ? `<iframe src="${at}" title="${escaped(file)}" sandbox="${scripts ? 'allow-scripts' : ''}${aside.net ? ' allow-forms allow-popups' : ''}" referrerpolicy="no-referrer"></iframe>`
        : `<video src="${at}" controls playsinline preload="metadata"></video>`
    }</html>`,
  };
}

/** The part of a file a player asks for, `{from, to}`; null for all of it, false for one it has not. */
function rangeOf(said, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(said || '');

  if (!match || (!match[1] && !match[2])) return null;
  const from = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const to = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;

  return from > to || from >= size ? false : { from, to };
}

/** The file a path under a name is: the one asked for, or one beside it that a page is made of. Null for no such. */
async function besideOf(aside, path) {
  if (path.split('/').some(part => !part || part.startsWith('.')) && path !== basename(aside.real)) return null;
  const real = await realpath(join(aside.dir, path)).catch(() => null);

  if (real === aside.real) return real;
  if (!real || aside.alone || !inside(real, aside.dir) || !TYPES[extname(real).toLowerCase()]) return null;

  const hidden = relative(aside.dir, real)
    .split('/')
    .some(part => part.startsWith('.'));

  return hidden || neverWhy(real) || coveredWhy(real) ? null : real;
}

async function answer(req, res) {
  const origin = `http://127.0.0.1:${port}`;
  const [, name, rest] = /^\/([\w-]{32})\/([^?#]*)/.exec(req.url) || [];
  const aside = asides.get(name);

  const head = {
    'cache-control': 'no-store',
    'cross-origin-opener-policy': 'same-origin',
    'permissions-policy':
      'camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), usb=(), serial=(), hid=()',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-dns-prefetch-control': 'off',
    // every connection, WebRTC's too, which no CSP holds back: Chrome's; in the app the view itself has none (Pane.swift)
    ...(!aside?.net && { 'connection-allowlist': `("${origin}/${name}/f/*")` }),
  };

  const none = status => {
    res.writeHead(status, {
      ...head,
      'content-type': 'text/plain; charset=utf-8',
      'content-security-policy': "default-src 'none'",
    });

    res.end('Not here');
  };

  if (req.headers.host !== `127.0.0.1:${port}` || !aside) return none(404); // another name for this Mac is no page of ours
  if (req.method !== 'GET' && req.method !== 'HEAD') return none(405);

  if (!rest) {
    const { policy, html } = frameOf(aside, origin, name, runs(aside, req));

    res.writeHead(200, { ...head, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': policy });
    return res.end(html);
  }

  let path = null;

  try {
    path = rest.startsWith('f/') ? decodeURIComponent(rest.slice(2)) : null;
  } catch {
    // no such name
  }

  const real = path && !path.includes('\0') ? await besideOf(aside, path) : null;

  if (!real) return none(404);
  const handle = await open(real, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);

  try {
    const stats = await handle.stat();

    if (!stats.isFile()) return none(404);
    const range = rangeOf(req.headers.range, stats.size);

    if (range === false) return none(416);
    const type = TYPES[extname(real).toLowerCase()];
    // a module, a style and a font are asked for with leave wanted, from a page that has no origin; a script's own
    // request has none, so what lies beside the page is never its to read and send on
    const lent = /^(?:script|style|font|worker)$/.test(String(req.headers['sec-fetch-dest'] || ''));

    res.writeHead(range ? 206 : 200, {
      ...head,
      'accept-ranges': 'bytes',
      'content-length': range ? range.to - range.from + 1 : stats.size,
      ...(range && { 'content-range': `bytes ${range.from}-${range.to}/${stats.size}` }),
      'content-security-policy':
        type === 'application/pdf'
          ? "default-src 'none'; style-src 'unsafe-inline'; object-src 'self'; plugin-types application/pdf"
          : policyOf(aside, origin, name, runs(aside, req)),
      'content-type': type,
      ...(lent && { 'access-control-allow-origin': '*' }),
    });

    if (req.method === 'HEAD' || !stats.size) return res.end();

    await new Promise(done => {
      const stream = handle.createReadStream({ autoClose: false, ...(range && { start: range.from, end: range.to }) });

      stream.on('error', () => res.destroy());
      res.on('close', () => done(stream.destroy()));
      stream.pipe(res);
    });
  } finally {
    await handle.close();
  }
}

/** The listener, up once, at a port of its own. */
function listen() {
  listening ||= new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      answer(req, res).catch(error => {
        if (!res.headersSent) res.writeHead(404, { 'content-type': 'text/plain' });
        res.end();
        if (error.code !== 'ENOENT') console.error(`[peixairada] a file beside: ${error.code || error.message}`);
      });
    });

    server.on('clientError', (_error, socket) => socket.destroy());

    server.on('error', error => {
      listening = null;
      reject(error);
    });

    server.listen(0, '127.0.0.1', () => {
      port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
      resolve(port);
    });

    server.unref();
  });

  return listening;
}

/** An address for a chat's file, its own from now on: `{url}`. `net`: the internet is allowed it. `was`: the address it
 *  had, which ends; with no path, that is all. */
export async function asideOf({ session, path, said = null, net = false, app = false, was = null }) {
  asides.delete(/^http:\/\/127\.0\.0\.1:\d+\/([\w-]{32})\//.exec(String(was))?.[1]);
  if (!path) return { url: null };
  const real = await reach(session, path, said);

  if (!SHOWN.test(extname(real)) || !(await stat(real)).isFile()) throw no(415, 'It is no page, PDF or video');
  const covered = coveredWhy(real);

  if (covered) throw no(403, `${covered}: not shown as a page`);
  await listen();
  const name = randomBytes(24).toString('base64url');
  const dir = dirname(real);

  asides.set(name, { real, dir, alone: inside(homedir(), dir), net: net === true, app: app === true });
  for (const old of [...asides.keys()].slice(0, -ASIDES_MAX)) asides.delete(old);
  const pdf = extname(real).toLowerCase() === '.pdf'; // a PDF is its own page: a frame has no viewer for it

  return { url: `http://127.0.0.1:${port}/${name}/${pdf ? `f/${encodeURIComponent(basename(real))}` : ''}` };
}
