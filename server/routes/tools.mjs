// Routes: a tool a plugin lends Claude (2026-12-28, server/plugin-tools.mjs), as the board's plugin in a chat asks for it.
import { json, jsonBody, NEXT } from '../http.mjs';
import { askTool, runTool } from '../plugin-tools.mjs';

export async function toolRoutes(req, res, url, path) {
  if (req.method !== 'POST' || !path.startsWith('/api/tools/')) return NEXT;
  const does = path === '/api/tools/ask' ? askTool : path === '/api/tools/run' ? runTool : null;

  if (!does) return NEXT;
  let answer;

  try {
    answer = await does(await jsonBody(req));
  } catch (error) {
    return json(res, 502, { error: String(error?.message || error) }); // its words are for whoever asked, and no log's
  }

  return answer ? json(res, 200, answer) : json(res, 409, { error: 'the board was not asked about this call' });
}
