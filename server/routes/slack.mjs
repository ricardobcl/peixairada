// Routes: Slack in the board (2026-12-24) — a chat's thread, as its Claude read it; a link opened in Slack's own app.
import { json, jsonBody, NEXT } from '../http.mjs';
import { oneLink, openInSlack } from '../slack/app.mjs';
import { slackOn, slackThread } from '../slack/threads.mjs';
import { sessions } from '../state.mjs';

export async function slackRoutes(req, res, url, path) {
  if (!path.startsWith('/api/slack')) return NEXT;
  if (!slackOn()) return json(res, 409, { error: 'Slack is off — Settings › Slack' });

  if (req.method === 'GET' && path === '/api/slack/thread') {
    const session = sessions.get(url.searchParams.get('chat') || '');
    const thread = session && slackThread(session, url.searchParams.get('key') || '');

    return thread ? json(res, 200, { thread }) : json(res, 404, { error: 'that thread was not read in this chat' });
  }

  if (req.method === 'POST' && path === '/api/slack/open') {
    const link = oneLink(String((await jsonBody(req)).url || ''));

    if (!link) return json(res, 400, { error: "that is not a Slack message's link" });

    return openInSlack(link).then(
      () => json(res, 200, { opened: true }),
      error => json(res, 502, { error: `Slack did not open it: ${error.message}` }),
    );
  }

  return NEXT;
}
