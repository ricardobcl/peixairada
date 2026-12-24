// Routes over the files a chat names: what each path is.
import { json, jsonBody, NEXT } from '../http.mjs';
import { pathsOf } from '../paths.mjs';
import { sessions } from '../state.mjs';

export async function fileRoutes(req, res, url, path) {
  let match;

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/paths$/))) {
    const session = sessions.get(match[1]);
    const { words } = await jsonBody(req);

    if (!session) return json(res, 404, { error: 'unknown session' });
    if (!Array.isArray(words)) return json(res, 400, { error: 'which paths?' });
    return json(res, 200, await pathsOf(session, words));
  }

  return NEXT;
}
