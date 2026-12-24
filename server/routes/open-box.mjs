// Routes: what the boxes that open anything look for on this Mac.
import { json, NEXT } from '../http.mjs';
import { filesFor, newestDownloads } from '../open-box.mjs';
import { sessions } from '../state.mjs';

/** The files a typed text means in a chat, and the newest in Downloads: read when he types for them, or opens the box
 *  in a chat, never by the board itself. */
export async function openBoxRoutes(req, res, url, path) {
  let match;

  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/named-files$/))) {
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    return json(res, 200, { files: await filesFor(session, url.searchParams.get('q')) });
  }

  if (req.method === 'GET' && path === '/api/downloads') return json(res, 200, await newestDownloads());
  return NEXT;
}
