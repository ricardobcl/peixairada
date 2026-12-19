// Routes: the plugins (2026-11-27) — what loaded and what did not, and each one's own under /api/x/<name>/, keyed as
// every route is (none of them in KEY_OPEN).
import { json, NEXT } from '../http.mjs';
import { pluginRoute, pluginState } from '../plugins.mjs';

const PLUGIN_PATH = /^\/api\/x\/([a-z][a-z0-9-]{0,31})(\/.*)?$/;

/** The plugins' state, and their own routes. */
export async function pluginRoutes(req, res, url, path) {
  if (req.method === 'GET' && path === '/api/plugins') return json(res, 200, pluginState());
  const match = PLUGIN_PATH.exec(path);

  if (!match) return NEXT;
  return pluginRoute(match[1], match[2] || '/', req, res, url);
}
