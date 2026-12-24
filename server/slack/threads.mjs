// The Slack threads of a chat (2026-12-24): the permalinks its words hold, and each thread as its Claude read it, off
// the transcript as it is folded (slack/read.mjs reads the connector's answers). No Slack call is made for them, and
// they are kept in memory alone: Slack's terms let nothing found there be stored. Folded whatever the setup says, so
// the switch needs no chat read again; nothing of it is said to a page while the setup has no `slack`.
import { setup } from '../setup.mjs';
import { schedulePush } from '../sse.mjs';
import { sessions } from '../state.mjs';
import { plainSlack, readChannel, readSearch, readThread, slackLinks } from './read.mjs';

const CALL = /^mcp__[\w-]*slack[\w-]*__(slack_\w+)$/i;
const READS = new Set(['slack_read_thread', 'slack_read_channel']);
const LINKS_MAX = 24; // a chat's links kept, the latest said — and the one it came from
const THREADS_MAX = 16; // …and threads read
const THREAD_MESSAGES = 60;
const SHOWN = 8; // threads in a summary
const PLACES_MAX = 600;
const TITLE = 90;

/** Slack is on: Settings › Slack, the setup's `slack`. */
export const slackOn = () => !!setup.slack;

/** The connector's tool a call names, `slack_read_thread`, whatever its server is called here; '' for any other. */
export const slackTool = name => CALL.exec(String(name || ''))?.[1] || '';

/** Conversations by id, as any answer named them: a thread read by its channel's id alone does not say where it is. */
const places = new Map();

export function notePlace(place) {
  if (!place?.id || (!place.name && place.kind === 'channel')) return;
  places.delete(place.id);
  places.set(place.id, { kind: place.kind, name: place.name });
  if (places.size > PLACES_MAX) places.delete(places.keys().next().value);
}

/** Where a conversation is, `{kind, name}`: what an answer said, else what its id's first letter does. */
export const placeIn = channel =>
  places.get(channel) || {
    kind: channel?.startsWith('D') ? 'dm' : channel?.startsWith('G') ? 'group' : 'channel',
    name: '',
  };

/** What a chat has of Slack's: its links and threads, and the messages its Claude drafted (slack/drafts.mjs). */
export const bagOf = session =>
  (session.slack ||= {
    begun: false,
    from: null,
    links: [],
    threads: new Map(),
    calls: new Map(),
    drafts: new Map(), // a draft's call → where it goes and its words
    sends: new Map(), // a send of the chat's own Claude, till its answer
    sent: new Map(), // …and the draft that ended
    sending: new Map(), // a draft you sent, on its way or refused
  });

/** The Slack links in a message of the chat's. The one in its first words is the thread it came from. */
export function noteSlackWords(session, text, ts, by) {
  const links = text.includes('.slack.com/archives/') ? slackLinks(text) : [];

  if (!links.length && (by !== 'user' || session.slack?.begun)) return;
  const bag = bagOf(session);

  if (by === 'user' && !bag.begun) {
    bag.begun = true;
    bag.from = links[0] ? { ...links[0], said: ts, by } : null;
  }

  for (const link of links) {
    const at = bag.links.findIndex(known => known.key === link.key);
    const [was] = at >= 0 ? bag.links.splice(at, 1) : [null];

    bag.links.push({ ...link, said: ts, by: was?.by === 'user' ? 'user' : by });
    if (bag.links.length > LINKS_MAX) bag.links.shift();
  }
}

/** A call of the connector's that reads, kept till its answer. */
export function noteSlackCall(session, block) {
  const tool = slackTool(block.name);

  if (READS.has(tool) || tool.startsWith('slack_search_public')) {
    bagOf(session).calls.set(block.id, { tool, input: block.input || {} });
  }
}

/** Two readings of one thread as one: the fuller, with what the other has past its end. */
export function joinThreads(was, now) {
  if (!was) return now.part ? { ...now, part: true } : now;
  const timed = thread => thread.messages.every(message => message.ts);

  // names and words with no times never take the place of the same thread read whole, unless they say more
  if (!timed(now)) return !timed(was) || now.messages.length > was.messages.length ? now : { ...was, at: now.at };
  if (!timed(was)) return now.part ? was : now;
  const byTs = new Map([...was.messages, ...now.messages].map(message => [message.ts, message]));
  const messages = [...byTs.values()].sort((left, right) => left.ts.localeCompare(right.ts));

  return {
    ...now,
    place: now.place || was.place,
    part: was.part && now.part,
    count: Math.max(now.part ? was.count : 0, now.count, messages.length - 1),
    messages: now.part ? messages : now.messages,
  };
}

function keepThread(session, channel, found, at) {
  const bag = bagOf(session);
  const root = found.messages[0];
  const key = `${channel}:${root.ts || found.root}`;
  const thread = joinThreads(bag.threads.get(key), { ...found, channel, at });

  thread.messages = [thread.messages[0], ...thread.messages.slice(1).slice(-(THREAD_MESSAGES - 1))];
  bag.threads.delete(key);
  bag.threads.set(key, thread);

  // the thread the chat came from is never the one let go
  for (const old of bag.threads.keys()) {
    if (bag.threads.size <= THREADS_MAX) break;
    if (old !== bag.from?.key) bag.threads.delete(old);
  }
}

/** What the connector answered: a thread read, whole or its later part; a channel's or a search's messages, for where
 *  a conversation is. */
export function noteSlackResult(session, result, text, ts) {
  const call = session.slack?.calls.get(result.tool_use_id);

  if (!call) return;
  session.slack.calls.delete(result.tool_use_id);
  if (result.is_error) return;

  if (call.tool === 'slack_read_thread') {
    const found = readThread(text, call.input);
    const channel = found?.place?.id || call.input.channel_id;

    if (!found || !channel) return;
    notePlace(found.place);
    keepThread(session, channel, { ...found, root: String(call.input.message_ts || '') }, ts);
  } else if (call.tool === 'slack_read_channel') notePlace(readChannel(text, call.input)[0]?.place);
  else for (const message of readSearch(text)) notePlace({ ...message.place, id: message.channel });
}

/** The thread a link is of, as the chat's Claude read it, or null. */
export function threadOf(session, link) {
  const threads = session.slack?.threads;

  if (!threads?.size || !link) return null;
  if (threads.has(link.key)) return threads.get(link.key);

  // a link to an answer that says no thread_ts: the thread that has that message
  for (const thread of threads.values()) {
    if (thread.channel === link.channel && thread.messages.some(message => message.ts === link.ts)) return thread;
  }

  return null;
}

/** A thread in the page's few fields: the link, where it is, and once read its first words, whose, how many answered. */
function said(session, link) {
  const thread = threadOf(session, link);
  const root = thread?.messages[0];

  return {
    key: link.key,
    url: link.url,
    ws: link.ws,
    channel: link.channel,
    by: link.by,
    ...placeIn(link.channel),
    ...(thread && {
      title: plainSlack(root.text, TITLE),
      who: root.who,
      count: thread.count,
      at: thread.at,
      part: !!thread.part,
    }),
    ...(session.slack.from?.key === link.key && { from: true }),
  };
}

/** The chat's threads for its summary: the one it came from, then those you named, the latest first. Null for none, and
 *  while Slack is off. */
export function slackSaid(session) {
  const bag = session.slack;

  if (!bag || !slackOn()) return null;
  const named = bag.links.filter(link => link.by === 'user' && link.key !== bag.from?.key).reverse();
  const links = [...(bag.from ? [bag.from] : []), ...named].slice(0, SHOWN);

  return links.length ? links.map(link => said(session, link)) : null;
}

/** A thread of the chat's as its Claude read it, for the page to unfold: null when it was not read. */
export function slackThread(session, key) {
  const bag = session.slack;
  const link = slackOn() && bag && [bag.from, ...bag.links].find(known => known?.key === key);
  const thread = link && threadOf(session, link);

  return thread
    ? {
        ...said(session, link),
        messages: thread.messages.map(({ who, at, text, bot, files }) => ({ who, at, text, bot, files })),
      }
    : null;
}

/** The switch pressed: every chat with a thread says it, or no longer does. */
export function slackReset() {
  for (const session of sessions.values()) if (session.slack) schedulePush(session);
}
