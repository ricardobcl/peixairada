// Routes over the files a chat names: what each path is, and one of them for its tab, read and never written. Which one a
// path is rests on the files its tools were given, so a chat held by its end alone is read whole before any is answered.
import { asideOf } from '../aside.mjs';
import { fileOf, pictureOf } from '../files.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import { pathsOf } from '../paths.mjs';
import { linksOf } from '../said-links.mjs';
import { wholeChat } from '../transcript/open.mjs';

export async function fileRoutes(req, res, url, path) {
  let match;

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/paths$/))) {
    const { words } = await jsonBody(req);
    const session = await wholeChat(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    if (!Array.isArray(words)) return json(res, 400, { error: 'which paths?' });
    return json(res, 200, await pathsOf(session, words));
  }

  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/links$/))) {
    // every page, artifact and file its words name (2026-12-31)
    const session = await wholeChat(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    return json(res, 200, await linksOf(session));
  }

  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/(file|picture)$/))) {
    const session = await wholeChat(match[1]);
    const query = url.searchParams;

    if (!session) return json(res, 404, { error: 'unknown session' });

    const asked = {
      session,
      path: query.get('path'),
      ref: query.get('ref'),
      said: query.get('said'),
      show: query.get('show') === '1',
      end: query.get('end') === '1',
      seen: query.get('seen'),
      base: query.get('base') === '1',
      after: query.has('from')
        ? { ino: query.get('ino'), end: Number(query.get('from')) || 0, mark: query.get('mark') }
        : null,
    };

    try {
      if (match[2] === 'file') return json(res, 200, await fileOf(asked));
      const { type, bytes } = await pictureOf(asked);

      // for an <img>: opened as a page of its own, a drawing with a script in it runs none
      res.writeHead(200, {
        'content-type': type,
        'content-length': bytes.length,
        'cache-control': 'no-store',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'x-content-type-options': 'nosniff',
      });

      return res.end(bytes);
    } catch (error) {
      if (!error.status && !error.code) throw error;
      return json(res, error.status || 500, {
        error: error.status ? error.message : `It could not be read (${error.code})`,
        ...(error.unnamed && { unnamed: true }), // the box opens it
      });
    }
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/aside$/))) {
    const { path: file, said, net, app, was } = await jsonBody(req);
    const session = await wholeChat(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });

    try {
      return json(res, 200, await asideOf({ session, path: file, said, net, app, was }));
    } catch (error) {
      if (!error.status && !error.code) throw error;
      return json(res, error.status || 500, {
        error: error.status ? error.message : `It could not be read (${error.code})`,
      });
    }
  }

  return NEXT;
}
