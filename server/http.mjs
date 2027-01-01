// HTTP: the server, who may ask and with what key, and the routes (server/routes/), tried in order; a WebSocket's
// upgrade to a drawer, or to a plugin's own socket.
import { createServer } from 'node:http';
import { SERVER_LOG } from '../lib/platform.mjs';
import { readRaw } from './attach.mjs';
import { KEY_OPEN, keyWant } from './key.mjs';
import { foreign } from './origin.mjs';
import { autoRoutes } from './routes/auto.mjs';
import { boardRoutes, projectRoutes } from './routes/board.mjs';
import { chatActionRoutes, chatReadRoutes } from './routes/chats.mjs';
import { editorRoutes } from './routes/editors.mjs';
import { eventRoutes } from './routes/events.mjs';
import { fileRoutes } from './routes/files.mjs';
import { fishRoutes } from './routes/fish.mjs';
import { goalRoutes } from './routes/goal.mjs';
import { changeRoutes } from './routes/git.mjs';
import { keyRoutes } from './routes/key.mjs';
import { machineRoutes, usageRoute } from './routes/machine.mjs';
import { openBoxRoutes } from './routes/open-box.mjs';
import { endWorker, lazyRoute, pageRoute, vendorRoute } from './routes/page.mjs';
import { socketUpgrade } from './plugin-socket.mjs';
import { pictureRoutes } from './routes/pictures.mjs';
import { pluginRoutes } from './routes/plugins.mjs';
import { prRoutes } from './routes/prs.mjs';
import { setupRoutes } from './routes/setup.mjs';
import { loopRoutes } from './routes/loops.mjs';
import { skillRoutes } from './routes/skills.mjs';
import { slackRoutes } from './routes/slack.mjs';
import { shellRoute, startRoutes, terminalRoutes } from './routes/terminals.mjs';
import { toolRoutes } from './routes/tools.mjs';
import { attachTermSocket } from './terminals/socket.mjs';
import { held, routeName } from './stalls.mjs';
import { setLastTouchAt } from './update.mjs';

export function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

const BODY_MAX = 1e6;

/** The JSON object in the body, or {} — none, unparseable, not an object, or too large all read as empty. Decoded
 *  whole (2026-10-03: a chunk at a time before, so a character split across two chunks came out as two U+FFFD). */
export const jsonBody = req =>
  readRaw(req, BODY_MAX)
    .then(buffer => {
      const parsed = JSON.parse(buffer.toString('utf8') || '{}');

      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    })
    .catch(() => ({}));

// What answers a request, tried in this order — the order the routes were written in, so a path two could answer is the
// first's. A route group returns NEXT when the request is none of its own.
export const NEXT = Symbol('not this route');

const ROUTES = [
  pageRoute,
  keyRoutes,
  lazyRoute,
  vendorRoute,
  chatReadRoutes,
  changeRoutes,
  fileRoutes,
  openBoxRoutes,
  shellRoute,
  boardRoutes,
  machineRoutes,
  chatActionRoutes,
  projectRoutes,
  usageRoute,
  startRoutes,
  setupRoutes,
  terminalRoutes,
  editorRoutes,
  skillRoutes,
  loopRoutes,
  autoRoutes,
  prRoutes,
  fishRoutes,
  goalRoutes,
  pictureRoutes,
  slackRoutes,
  toolRoutes,
  eventRoutes,
  pluginRoutes, // last (2026-11-27): a plugin's path is its own, /api/x/<name>/…, never one the board answers
];

// Requests wait for the boot, which starts once the port is ours (main()). Everything a route does is inside the try,
// and every answer's head is written only once its body is in hand: a throw after a writeHead used to throw again in
// the catch's own writeHead, and the rejection nobody handled ended the server (2026-10-03).
export const booted = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers());

/** What a person reads of a throw nothing caught: one of the board's own is said in words; of any other (a TypeError, an
 *  ENOENT) where it was written down. */
const ownWords = error =>
  error?.constructor === Error && !('code' in error)
    ? error.message
    : `the server failed, and its log says why: ${SERVER_LOG}`;

export const server = createServer(async (req, res) => {
  try {
    await booted.promise;
    const why = foreign(req);

    if (why) return json(res, 403, { error: `not the board's own page (${why})` });
    if (req.headers['service-worker'] === 'script') return endWorker(res); // with no key: a browser sends none for it
    const url = new URL(req.url, 'http://localhost'); // the path and the query: the Host was foreign()'s to judge
    const path = url.pathname;
    const want = !KEY_OPEN.test(path) && keyWant(req, url);

    if (want) {
      res.setHeader('connection', 'close');
      return json(res, 401, {
        error: want === 'wrong' ? "not this board's key" : 'this board wants its key',
        key: want,
      });
    } // its body unread: the socket goes

    // something done on the board: no update until it rests. A reply shown, and the paths and commits it names looked up,
    // are the page's own doing
    if (
      req.method !== 'GET' &&
      path !== '/api/update' &&
      path !== '/api/chat/watch' &&
      !/\/(?:seen|paths|commits)$/.test(path)
    ) {
      setLastTouchAt(Date.now());
    }

    const name = routeName(req.method, path);

    for (const route of ROUTES) if ((await held(name, () => route(req, res, url, path))) !== NEXT) return;
    json(res, 404, { error: 'not found' });
  } catch (error) {
    console.error(
      `[peixairada] ${req.method} ${String(req.url).replace(/([?&](?:key|tkn|ticket)=)[^&#]*/gi, '$1…')}:`,
      error,
    ); // the key never in the log (2026-11-06)

    if (res.headersSent) res.destroy();
    else json(res, 500, { error: ownWords(error) });
  }
});

// Node takes its own 'error' listener off a socket it hands to 'upgrade', and the WebSocket server adds one only in
// handleUpgrade, after the boot: a reset in between — a holder that never says hello holds the boot HELLO_MS — was an
// unheard 'error' that ended the server (2026-10-14). So one goes on first, and ends the socket alone.
server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => socket.destroy());

  booted.promise
    .then(() => (/^\/x\//.test(req.url || '') ? socketUpgrade(req, socket, head) : attachTermSocket(req, socket, head))) // a plugin's own (2026-12-19)
    .catch(error => {
      console.error('[peixairada] upgrade:', error);
      socket.destroy();
    });
});
