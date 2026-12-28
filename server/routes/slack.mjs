// Routes: Slack in the board (2026-12-24) — a chat's thread, as its Claude read it; a link opened in Slack's own app; a
// draft's words, and a draft sent; Home's catch-up.
import { json, jsonBody, NEXT } from '../http.mjs';
import { oneLink, openInSlack } from '../slack/app.mjs';
import { catchUp, lookSaid, RANGES } from '../slack/catchup.mjs';
import { draftWords, putAway } from '../slack/drafts.mjs';
import {
  chatNews,
  giveFromChat,
  noteCards,
  noteThings,
  openBeside,
  showInChat,
  shownInChat,
} from '../slack/inchat.mjs';
import { dropLast, lastSaid, writeLast } from '../slack/lastword.mjs';
import { sendAnswer, sendDraft } from '../slack/send.mjs';
import { slackOn, slackThread } from '../slack/threads.mjs';
import { threadSeen } from '../slack/watch.mjs';
import { sessions } from '../state.mjs';

export async function slackRoutes(req, res, url, path) {
  if (!path.startsWith('/api/slack')) return NEXT;

  // the plugin of a drawer's claude (slack/inchat.mjs): its chat's news, held till there is some, that Slack is off too
  if (req.method === 'GET' && path === '/api/slack/chat') {
    const heard = chatNews(url.searchParams.get('term') || '', url.searchParams.get('seen') || '', res);

    return heard || json(res, 404, { error: 'no drawer of the board has that name' });
  }

  if (req.method === 'POST' && path === '/api/slack/shown') {
    const body = await jsonBody(req);

    return json(res, 200, { heard: shownInChat(String(body.ask || ''), body.shown === true) });
  }

  if (!slackOn()) return json(res, 409, { error: 'Slack is off — Settings › Slack' });

  if (req.method === 'GET' && path === '/api/slack/thread') {
    const session = sessions.get(url.searchParams.get('chat') || '');
    const thread = session && slackThread(session, url.searchParams.get('key') || '');

    return thread ? json(res, 200, { thread }) : json(res, 404, { error: 'that thread was not read in this chat' });
  }

  // Home's catch-up: as it stands, and a look begun — the pages hear of the rest on their stream (`slack`)
  if (req.method === 'GET' && path === '/api/slack/catchup') return json(res, 200, lookSaid());

  if (req.method === 'POST' && path === '/api/slack/catchup') {
    const { range } = await jsonBody(req);

    if (!RANGES.includes(range)) return json(res, 400, { error: `range: one of ${RANGES.join(', ')}` });
    catchUp(range);
    return json(res, 202, lookSaid());
  }

  // you opened a chat's thread: its new replies are seen
  if (req.method === 'POST' && path === '/api/slack/seen') {
    threadSeen(String((await jsonBody(req)).key || ''));
    return json(res, 200, { ok: true });
  }

  if (req.method === 'GET' && path === '/api/slack/draft') {
    const session = sessions.get(url.searchParams.get('chat') || '');
    const text = session && draftWords(session, url.searchParams.get('draft') || '');

    return text ? json(res, 200, { text }) : json(res, 404, { error: 'that draft is not in this chat' });
  }

  // a Slack link pressed in a chat's terminal: shown there, or the page opens it
  if (req.method === 'POST' && path === '/api/slack/show') {
    const body = await jsonBody(req);
    const session = sessions.get(String(body.chat || ''));

    return json(res, 200, { shown: !!session && (await showInChat(session, String(body.url || ''))) });
  }

  // the PRs and tickets that chat's threads name: its news says where they stand from here on
  if (req.method === 'POST' && path === '/api/slack/things') {
    const { term, things } = await jsonBody(req);

    return noteThings(String(term || ''), things)
      ? json(res, 200, { ok: true })
      : json(res, 404, { error: 'no drawer of the board has that name' });
  }

  // what its cards hold, for the page to draw as its own
  if (req.method === 'POST' && path === '/api/slack/cards') {
    const { term, cards } = await jsonBody(req);

    return noteCards(String(term || ''), cards)
      ? json(res, 200, { ok: true })
      : json(res, 404, { error: 'no drawer of the board has that name' });
  }

  // Open in Slack, pressed in the chat itself
  if (req.method === 'POST' && path === '/api/slack/beside') {
    const body = await jsonBody(req);

    return openBeside(String(body.term || ''), String(body.url || ''))
      ? json(res, 200, { ok: true })
      : json(res, 400, { error: 'not a Slack link of a chat in a drawer' });
  }

  // Give to Claude, pressed on a message of a thread's card
  if (req.method === 'POST' && path === '/api/slack/give') {
    const { term, title, text } = await jsonBody(req);

    return giveFromChat(String(term || ''), String(title || ''), String(text || ''))
      ? json(res, 200, { ok: true })
      : json(res, 400, { error: 'no words, or no chat in a drawer' });
  }

  if (req.method === 'POST' && path === '/api/slack/away') {
    const body = await jsonBody(req);
    const session = sessions.get(String(body.chat || ''));

    return session && putAway(session, String(body.draft || ''))
      ? json(res, 200, { ok: true })
      : json(res, 404, { error: 'that draft is not in this chat' });
  }

  // your press on a draft's Send, twice: the words as the box has them, the place as the draft has it
  // a draft, or an answer written in a thread's card
  if (req.method === 'POST' && (path === '/api/slack/send' || path === '/api/slack/answer')) {
    const body = await jsonBody(req);
    const session = sessions.get(String(body.chat || ''));
    const text = String(body.text || '');

    if (!session) return json(res, 404, { error: 'that chat is not on the board' });

    return (
      path === '/api/slack/send'
        ? sendDraft(session, String(body.draft || ''), text)
        : sendAnswer(session, String(body.key || ''), text)
    ).then(
      sent => json(res, 200, sent),
      error => json(res, error.status || 502, { error: error.message, ...(error.maybe && { maybe: true }) }),
    );
  }

  // the last word to a chat's thread, its PRs merged: written at your press, or put away
  if (req.method === 'POST' && path === '/api/slack/last') {
    const body = await jsonBody(req);
    const session = sessions.get(String(body.chat || ''));

    if (!session) return json(res, 404, { error: 'that chat is not on the board' });

    if (body.do === 'no') dropLast(session);
    else if (body.do === 'write') {
      try {
        await writeLast(session);
      } catch (error) {
        return json(res, error.status || 502, { error: error.message });
      }
    } else return json(res, 400, { error: 'do: write or no' });

    return json(res, 200, { last: lastSaid(session) });
  }

  if (req.method === 'POST' && path === '/api/slack/open') {
    const { url, team } = await jsonBody(req);
    const link = oneLink(String(url || ''));

    if (!link) return json(res, 400, { error: "that is not a Slack message's link" });

    return openInSlack(link, String(team || '')).then(
      () => json(res, 200, { opened: true }),
      error => json(res, 502, { error: `Slack did not open it: ${error.message}` }),
    );
  }

  return NEXT;
}
