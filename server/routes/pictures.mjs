// Routes: what Claude is given of a page beside its chat (2026-12-24) — a picture the app took, kept for a day.
import { readRaw } from '../attach.mjs';
import { json, NEXT } from '../http.mjs';
import { keepPicture, PICTURE_MAX } from '../pictures.mjs';

export async function pictureRoutes(req, res, url, path) {
  if (req.method !== 'PUT' || path !== '/api/pictures') return NEXT;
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
