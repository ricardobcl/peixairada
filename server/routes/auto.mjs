// Routes: what the board does by itself (2026-12-23) — each habit's switch and words, the setup's `auto`.
import { cleanAuto } from '../auto.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import { boardConfig, setup } from '../setup.mjs';
import { saveSetup } from './loops.mjs';

export async function autoRoutes(req, res, url, path) {
  if (path !== '/api/auto') return NEXT;
  if (req.method !== 'PUT') return json(res, 405, { error: 'not this way' });
  const { auto, error } = cleanAuto(await jsonBody(req), true);

  if (error) return json(res, 400, { error });
  const kept = { ...setup.auto };

  for (const [name, value] of Object.entries(auto)) kept[name] = { ...kept[name], ...value };
  const failed = saveSetup({ auto: kept });

  return failed ? json(res, failed.code, { error: failed.error }) : json(res, 200, { auto: boardConfig().auto });
}
