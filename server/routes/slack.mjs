// Routes: Slack in the board (2026-12-24) — a chat's thread, as its Claude read it.
import { json, NEXT } from '../http.mjs';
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

  return NEXT;
}
