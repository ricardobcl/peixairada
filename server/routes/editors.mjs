// Routes: the editors, and the Finder.
import { showInFinder } from '../finder.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import { ensureVsWeb, noteVsWeb } from '../vsweb.mjs';
import { editorState, installZed } from '../zed.mjs';

/** The editors: Zed installed, VS Code Web for the pane; a file shown in the Finder. */
export async function editorRoutes(req, res, url, path) {
  if (req.method === 'GET' && path === '/api/editors') return json(res, 200, editorState()); // whether Zed is on this Mac, and its install (2026-10-13)

  if (req.method === 'POST' && path === '/api/editors/zed/install') {
    // Zed picked and not here: brew installs it
    const result = installZed();

    return result.error
      ? json(res, result.code, { error: result.error })
      : json(res, result.zed.installing ? 202 : 200, result);
  }

  if (req.method === 'POST' && path === '/api/finder') {
    const shown = await showInFinder((await jsonBody(req)).path);

    return json(res, shown.code || 200, shown);
  }

  if (req.method === 'POST' && path === '/api/vscode-web') {
    // VS Code Web for the pane: start it if need be, say where it is and its token
    const result = await ensureVsWeb();

    if (result.ok) noteVsWeb();

    return json(
      res,
      result.ok ? 200 : result.code,
      result.ok ? { url: result.url, token: result.token, started: result.started } : { error: result.error },
    );
  }

  return NEXT;
}
