// The Slack messages a chat's Claude drafted (2026-12-24), off the transcript as it is folded: to whom, in which thread,
// and the words, for the board to show as a box you can edit, copy and send (slack/send.mjs). The draft itself is in
// Slack, where the connector put it. In memory, as the threads are; which were sent, and when, is the board's own
// (state.mjs's `slackKept`): a send is remembered by its draft's call.
import { schedulePush } from '../sse.mjs';
import { keepSlack, slackKept } from '../state.mjs';
import { lastDraft } from './lastword.mjs';
import { filesOf, isConversation, isTs, permalink, plainSlack, slackLinks } from './read.mjs';
import { bagOf, notePlace, placeIn, slackOn, slackTool } from './threads.mjs';

const DRAFTS_MAX = 24;
const WORDS_MAX = 12_000;

// a send whose end the board did not hear: its server went in the middle of it, or Slack never answered (2026-12-26)
export const UNHEARD = {
  error: 'It may have gone: the board did not hear the end of it. Look in Slack before you send it again',
  maybe: true,
};

/** What a call drafts, `{channel, thread, text, files?}`, or null: a call that is none, or whose fields are not Slack's.
 *  @returns {any} */
function draftIn(input) {
  const { channel_id: channel, thread_ts: thread, message } = input;
  const files = filesOf(input);

  if (!isConversation(channel) && !/^[UW][A-Z0-9]{7,13}$/.test(channel)) return null;
  if (typeof message !== 'string' || !message.trim() || (thread && !isTs(thread))) return null;
  return { channel, thread: thread || null, text: message.slice(0, WORDS_MAX), ...(files && { files }) };
}

/** A call of the chat's Claude that drafts a message, or sends one: the draft, for its entry to carry. */
export function noteDraftCall(session, block, ts) {
  const tool = slackTool(block.name);

  if (tool !== 'slack_send_message_draft' && tool !== 'slack_send_message') return null;
  const draft = draftIn(block.input || {});

  if (!draft) return null;
  const bag = bagOf(session);

  if (tool === 'slack_send_message') {
    bag.sends.set(block.id, draft);
    return null;
  }

  draft.at = ts;
  bag.drafts.set(block.id, draft);
  if (bag.drafts.size > DRAFTS_MAX) bag.drafts.delete(bag.drafts.keys().next().value);
  return draft;
}

/** Slack's answer to one: where a draft is, `{name, kind}`, for its entry; a message its Claude sent itself is the end of
 *  the draft it had for that place. */
export function noteDraftResult(session, result, text, ts) {
  const bag = session.slack;
  const sent = bag?.sends.get(result.tool_use_id);

  if (sent) {
    bag.sends.delete(result.tool_use_id);
    if (result.is_error) return null;

    const ids = [...bag.drafts]
      .filter(([, draft]) => draft.channel === sent.channel && draft.thread === sent.thread)
      .map(([id]) => id);

    if (ids.length) bag.sent.set(ids.at(-1), { at: ts, link: linkIn(text, sent.channel), by: 'claude' });
    return null;
  }

  const draft = bag?.drafts.get(result.tool_use_id);

  if (!draft) return null;
  draft.lost = true; // till Slack's answer says it has it

  try {
    const { channel_info: info, channel_link: at } = JSON.parse(text);
    const ws = /^https:\/\/([\w-]+(?:\.enterprise)?)\.slack\.com\//.exec(at)?.[1];

    if (ws && ws !== 'app') draft.ws = ws;
    if (isConversation(info?.channel_id)) draft.conv = info.channel_id;
    draft.lost = !!result.is_error || !(at || info);
    if (info?.name) notePlace({ id: draft.channel, kind: info.is_dm ? 'dm' : 'channel', name: String(info.name) });
  } catch {
    // an error's words: where it goes is said by what else named the place
  }

  return draft.lost ? null : placeIn(draft.channel); // refused: its answer keeps its line
}

/** The link Slack gives a message it took, if it is one, in that conversation. */
export function linkIn(text, channel) {
  try {
    const { message_link: url } = JSON.parse(text);
    const [link] = slackLinks(url);

    return link?.url === url && (link.channel === channel || !isConversation(channel)) ? url : null;
  } catch {
    return null; // no link said: the message is there all the same
  }
}

/** Where a draft opens in Slack: its thread, else its conversation; null while no word of the chat's names the workspace. */
function openOf(session, draft) {
  const bag = session.slack;
  const channel = isConversation(draft.channel) ? draft.channel : draft.conv;
  const links = [bag.from, ...bag.links].filter(Boolean);
  const ws = draft.ws || (links.find(link => link.channel === channel) || links.at(-1))?.ws;

  if (!ws || !channel) return null;
  return draft.thread ? permalink(ws, channel, draft.thread, null) : `https://${ws}.slack.com/archives/${channel}`;
}

/** A draft for the page: where it goes, its first words, and what became of it. `old`: Claude drafted that place again;
 *  `lost`: Slack did not take it, so the words are here alone; `own`: the board's, never in Slack; `away`: its line under
 *  the drawer put away. */
function said(session, id, draft, last) {
  const bag = session.slack;
  const thread = draft.thread && bag.threads.get(`${draft.channel}:${draft.thread}`);
  const sent = slackKept.sent[id] || bag.sent.get(id);

  return {
    id,
    ...placeIn(draft.channel),
    url: openOf(session, draft),
    words: plainSlack(draft.text, 90),
    ...(draft.at && { at: draft.at }),
    inThread: !!draft.thread,
    ...(draft.files && { files: draft.files }),
    ...(thread && { title: plainSlack(thread.messages[0].text, 90) }),
    ...(last !== id && { old: true }),
    ...(draft.lost && { lost: true }),
    ...(draft.own && { own: true }),
    ...(slackKept.away[id] && { away: true }),
    ...(sent ? { sent } : bag.sending.get(id) || (slackKept.maybe[id] && UNHEARD)),
  };
}

/** The chat's drafts for its summary, the latest last: null for none, and while Slack is off. */
export function draftsSaid(session) {
  if (!session.slack || !slackOn()) return null;
  const drafts = new Map([...session.slack.drafts, lastDraft(session)].filter(Boolean));

  if (!drafts.size) return null;
  const lasts = new Map([...drafts].map(([id, draft]) => [`${draft.channel}:${draft.thread}`, id]));

  return [...drafts].map(([id, draft]) => said(session, id, draft, lasts.get(`${draft.channel}:${draft.thread}`)));
}

/** One draft of the chat's: its Claude's, or the last word the board had written (slack/lastword.mjs). */
export function draftOf(session, id) {
  const last = lastDraft(session);

  return session.slack?.drafts.get(id) || (last?.[0] === id ? last[1] : null);
}

/** …its words, for a box outside the transcript. */
export const draftWords = (session, id) => (slackOn() && draftOf(session, id)?.text) || null;

/** Its line under the drawer put away, for good: the draft stays in the chat, its properties and its ···. */
export function putAway(session, id) {
  if (!slackOn() || !draftOf(session, id)) return false;
  keepSlack('away', id, new Date().toISOString());
  schedulePush(session);
  return true;
}
