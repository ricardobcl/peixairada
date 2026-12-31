// Routes: the page and its icon — put together from its parts (lib/page.mjs), stamped, served under its policy —, the
// modules it imports only when it needs them, and the vendored libraries.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PAGE_CLOCKS, ROOT, SINCE } from '../env.mjs';
import { json, NEXT } from '../http.mjs';
import { boardPage } from '../plugins.mjs';
import { boardConfig } from '../setup.mjs';

// The page follows a restart (2026-10-13): it is served with a stamp of itself and the boot of the server serving it
// (`SINCE`) in its head's meta, and every snapshot says which page is on disk now (`page`) — so a page that hears a
// server started since it was served, with another page on disk, reloads itself as an update's does (`pageFollows` in
// index.html): a restart by hand after a pull brings the page along. Put together from its parts each time, as it is
// served (lib/page.mjs): the agent serves the working tree's.
export const pageStamp = html => createHash('sha1').update(html).digest('hex').slice(0, 12);
// the page's clocks the environment set (PAGE_CLOCKS), a meta of their own after the stamp's: none on a live board
const clocks = Object.entries(PAGE_CLOCKS).filter(([, ms]) => ms > 0);

const clockMeta = clocks.length
  ? `\n<meta name="peix-clocks" ${clocks.map(([name, ms]) => `data-${name}="${ms}"`).join(' ')}>`
  : '';

// The page's policy (2026-11-06): its script is its own two inline blocks and its import map (2026-12-22) — by their
// hashes, worked out from the page as it is served, so an edit needs nothing here — and the vendored files; its
// connections this server alone, its pictures its own, data: and GitHub's faces; no plugin, frame, form target or
// <base>. It stands behind the sanitiser (md()): a script a reply's markup slipped past it, or an inline handler, would not run. Styles stay open — the page sets custom
// properties in style="" everywhere — and the app's own scripts (the key, the bridge's calls) are the shell's, outside it.
const PAGE_SCRIPTS = /<script(?: type="importmap")?>([\s\S]*?)<\/script>/g;
const SAFE_HOST = /^[\w.-]+(:\d+)?$|^\[[0-9a-f:.]+\](:\d+)?$/i;

function pageCsp(html, host) {
  const hashes = [...html.matchAll(PAGE_SCRIPTS)].map(
    match => `'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`,
  );

  const ws = SAFE_HOST.test(host || '') ? ` ws://${host}` : ''; // 'self' covers ws: in CSP 3; an older WebKit wants it named

  return [
    `default-src 'self'`,
    `script-src 'self' ${hashes.join(' ')}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: https://avatars.githubusercontent.com`,
    `connect-src 'self'${ws}`,
    `font-src 'self' data:`,
    `media-src 'self' data: blob:`,
    `worker-src 'self' blob:`,
    `object-src 'none'`,
    `frame-src 'none'`,
    `base-uri 'none'`,
    `form-action 'none'`,
    `frame-ancestors 'none'`,
  ].join('; ');
}

// A service worker is asked for by its script again at each visit, and the board has none (2026-12-31): one asked for was
// left in this browser by what held the port while the server was down, and it answers the board's address in the board's
// place for good, a new key made or not. So any gets this one instead, which ends it, and the pages it answered load again
// from here. The scope is said as one made for the whole address from a folder needs it, or the browser keeps the old one.
const LAST_WORKER = `addEventListener('install', () => skipWaiting());
addEventListener('activate', event => event.waitUntil(registration.unregister().then(() => clients.matchAll()).then(
  pages => Promise.all(pages.map(page => page.navigate(page.url.split('#')[0]).catch(() => {}))))));
`;

export function endWorker(res) {
  res.writeHead(200, {
    'content-type': 'text/javascript; charset=utf-8',
    'cache-control': 'no-store',
    'service-worker-allowed': '/',
  });

  res.end(LAST_WORKER);
}

/** The page, put together and stamped, under its policy. */
export async function pageRoute(req, res, url, path) {
  if (req.method === 'GET' && (path === '/' || path === '/index.html')) {
    const html = boardPage(); // the board's own, then the plugins' CSS and scripts (2026-11-27)

    const body = html.replace(
      '<meta name="peix-page" content="">',
      `<meta name="peix-page" content="${pageStamp(html)}" data-since="${SINCE}">${clockMeta}`,
    );

    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': pageCsp(body, req.headers.host),
      'x-frame-options': 'DENY',
    }); // nobody's frame (foreignTo)

    return res.end(body);
  }

  // The tab's icon (2026-12-01): the images of the app's icon the setup picks (scripts/favicon.mjs), a file the browser
  // keeps — open without the key (KEY_OPEN), as a favicon's fetch carries none. The page asks for it by the icon's name
  // (iconSync), so another pick is another address.
  if (req.method === 'GET' && path === '/favicon.ico') {
    const icon = readFileSync(join(ROOT, 'public', 'icon', `${boardConfig().icon}.ico`)); // the body in hand before the head (2026-12-03)

    res.writeHead(200, { 'content-type': 'image/x-icon', 'cache-control': 'public, max-age=86400' });
    return res.end(icon);
  }

  return NEXT;
}

// the emoji's data (2026-12-11), a font (2026-12-12: Graphite's Inter, the page's own file — font-src is 'self')
const VENDOR_TYPES = {
  js: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  woff2: 'font/woff2',
};

/** What the page imports only when it needs it (2026-12-24), from public/lazy/: modules, never kept by the browser, so a
 *  reload has the working tree's, as the page is. Open without the key (KEY_OPEN): an import can send no header, and
 *  they are code, as the page is, with nothing of the user's. */
export async function lazyRoute(req, res, url, path) {
  let match;

  if (req.method === 'GET' && (match = path.match(/^\/lazy\/([\w-]+\.js)$/))) {
    const file = join(ROOT, 'public', 'lazy', match[1]);

    if (!existsSync(file)) return json(res, 404, { error: 'not found' });
    const body = readFileSync(file);

    res.writeHead(200, { 'content-type': VENDOR_TYPES.js, 'cache-control': 'no-store' });
    return res.end(body);
  }

  return NEXT;
}

/** The vendored libraries, from public/vendor/ — and the emoji's data, and a font. */
export async function vendorRoute(req, res, url, path) {
  let match;

  if (req.method === 'GET' && (match = path.match(/^\/vendor\/([\w.-]+\.(js|css|json|woff2))$/))) {
    const file = join(ROOT, 'public', 'vendor', match[1]);

    if (!existsSync(file)) return json(res, 404, { error: 'not found' });
    const body = readFileSync(file);

    res.writeHead(200, {
      'content-type': VENDOR_TYPES[match[2]],
      'cache-control': 'public, max-age=86400',
    });

    return res.end(body);
  }

  return NEXT;
}
