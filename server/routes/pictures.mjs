// Routes: what Claude is given of a page beside its chat (2026-12-24) — a picture the app took, kept for a day; and a page
// shared with it, which it looks at by itself: begun and ended by the board's page, asked by scripts/page-look.mjs with
// the word its leave holds (no board's key: KEY_OPEN), answered by the page that shares it.
import { readRaw } from '../attach.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import { keepPicture, PICTURE_MAX } from '../pictures.mjs';
import { answerShare, endShare, lookAtShare, startShare } from '../shares.mjs';
import { sessions } from '../state.mjs';

const PAGE = /^[\w-]{8,64}$/;

async function pictureKept(req, res) {
  let bytes;

  try {
    bytes = await readRaw(req, PICTURE_MAX);
  } catch (error) {
    res.setHeader('connection', 'close');
    return json(res, 413, { error: `a picture larger than ${PICTURE_MAX / 1048576} MB (${error.message})` });
  }

  try {
    return json(res, 200, { path: keepPicture(bytes) });
  } catch (error) {
    return json(res, 400, { error: error.message });
  }
}

export async function pictureRoutes(req, res, url, path) {
  if (req.method === 'PUT' && path === '/api/pictures') return pictureKept(req, res);
  if (!path.startsWith('/api/shares')) return NEXT;

  if (req.method === 'POST' && path === '/api/shares') {
    const { chat, page } = await jsonBody(req);

    if (!sessions.has(chat)) return json(res, 404, { error: 'no such chat' });
    if (!PAGE.test(page || '')) return json(res, 400, { error: 'which page shares it?' });

    try {
      return json(res, 200, startShare({ chat, page, base: `http://${req.headers.host}` })); // foreign() judged the Host
    } catch (error) {
      return json(res, 409, { error: error.message });
    }
  }

  const [, id, what = ''] = /^\/api\/shares\/([0-9a-f]{16})(?:\/(look|answer))?$/.exec(path) || [];

  if (!id) return NEXT;
  if (req.method === 'DELETE' && !what) return json(res, 200, { ok: endShare(id, 'you stopped it') });
  if (req.method === 'POST' && what === 'answer') return json(res, 200, { ok: answerShare(id, await jsonBody(req)) });

  if (req.method === 'GET' && what === 'look') {
    const { status, body } = await lookAtShare(id, req.headers['x-peix-share']);

    return json(res, status, body);
  }

  return NEXT;
}
