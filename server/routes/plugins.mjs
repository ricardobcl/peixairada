// Routes: the plugins (2026-11-27) — what the setup lists and what runs of it, Settings › Plugins' looks, installs,
// switches (2026-12-19, server/plugin-sources.mjs) and updates (plugin-updates.mjs, plugin-auto.mjs), and each one's own under
// /api/x/<name>/, keyed as every route is (none of them in KEY_OPEN).
import { json, jsonBody, NEXT } from '../http.mjs';
import { autoPlugins } from '../plugin-auto.mjs';
import { installLook, lookAt, removeEntry, setEntry } from '../plugin-sources.mjs';
import { SOCKET_PATH, socketRoute } from '../plugin-socket.mjs';
import { backEntry, checkPlugins, updateEntry } from '../plugin-updates.mjs';
import { alertPressed, PLUGIN_NAME, pluginRoute, pluginState, restartPlugin, sayPlugins } from '../plugins.mjs';
import { expandHome } from '../setup.mjs';
import { saveState, setPluginAuto } from '../state.mjs';

const PLUGIN_PATH = /^\/api\/x\/([a-z][a-z0-9-]{0,31})(\/.*)?$/;

/** What a source's call answered — `{status, body}` or `{status, error}` — as the response. */
const answer = (res, done) =>
  done.error
    ? json(res, done.status, { error: done.error })
    : json(res, done.status, { ...done.body, ...pluginState() });

const failed = (res, error) => json(res, error?.code === 409 ? 409 : 500, { error: String(error?.message || error) });

/** The plugins' state, Settings' acts on the list, and the plugins' own routes. */
export async function pluginRoutes(req, res, url, path) {
  if (req.method === 'GET' && path === '/api/plugins') return json(res, 200, pluginState());

  if (req.method === 'POST' && path.startsWith('/api/plugins/')) {
    const body = await jsonBody(req);
    const id = typeof body.id === 'string' ? body.id : '';

    try {
      switch (path) {
        case '/api/plugins/look': {
          const found = await lookAt(body.source);

          return found.error ? json(res, 400, { error: found.error }) : json(res, 200, found);
        }

        case '/api/plugins/install':
          return answer(res, await installLook(String(body.look || '')));
        case '/api/plugins/set':
          if (body.plugin != null && !PLUGIN_NAME.test(body.plugin)) return json(res, 400, { error: 'no such plugin' });
          return answer(res, await setEntry(id, { on: body.on, watch: body.watch, plugin: body.plugin }));
        case '/api/plugins/remove':
          return answer(res, await removeEntry(id));
        case '/api/plugins/check':
          await checkPlugins();
          return json(res, 200, pluginState());
        case '/api/plugins/auto':
          if (typeof body.on !== 'boolean') return json(res, 400, { error: 'expected {on: true|false}' });
          setPluginAuto(body.on);
          saveState();
          await autoPlugins(); // what waits said, or no more
          sayPlugins();
          return json(res, 200, pluginState());
        case '/api/plugins/update':
          return answer(res, await updateEntry(id));
        case '/api/plugins/back':
          return answer(res, await backEntry(id));
        case '/api/plugins/pressed':
          return alertPressed(String(body.plugin || ''), body.id, body.action, body.chat)
            ? json(res, 200, { told: true })
            : json(res, 404, { error: `no plugin ${body.plugin} running` });
        case '/api/plugins/restart':
          await restartPlugin(expandHome(String(body.dir || '')), true);
          return json(res, 200, pluginState());
      }
    } catch (error) {
      return failed(res, error);
    }

    return NEXT;
  }

  const own = SOCKET_PATH.exec(path); // its own socket's, streamed

  if (own) return socketRoute(own[1], own[2] || '/', req, res, url);
  const match = PLUGIN_PATH.exec(path);

  if (!match) return NEXT;
  return pluginRoute(match[1], match[2] || '/', req, res, url);
}
