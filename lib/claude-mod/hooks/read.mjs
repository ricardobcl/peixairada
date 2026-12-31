// Slack's words as Claude Code's transcripts hold them (2026-12-24): permalinks, and what Slack's connector answered
// when a chat's Claude read a thread, a channel or a search. Pure: text in, plain objects out, no state and no I/O.
//
// The connector's answers are text made for a model, and nobody documents them. Three shapes of a thread were seen over
// a month of them, all read here: the whole one (`=== THREAD PARENT MESSAGE ===`, a block a message with its From, Time
// and Message TS), and the concise one, `THREAD: <words> [<who>]` with a line a reply — no time on any —, with or
// without its Channel line. An answer of another shape is nothing (null, []): a link is then just a link.
const PERMALINK =
  /https:\/\/([\w-]+(?:\.enterprise)?)\.slack\.com\/archives\/([A-Z0-9]{8,14})\/p(\d{10})(\d{6})([^\s<>"'`)\]|]*)/g;

const MAIL = /\s*<[^<>\s]+@[^<>\s]+>/;
const TS = /^\d{10}\.\d{6}$/;
const MESSAGES_MAX = 80; // of a thread kept
const TEXT_MAX = 4000; // of one message

/** @typedef {{ who: string | null, id: string | null, bot: boolean, text: string, ts?: string, at?: string,
 *   files?: boolean, replies?: number, reactions?: { name: string, count: number }[],
 *   attached?: { name: string, kind: string, size: string }[] }} SlackMessage `ts` and `at` where the answer said when */
/** @typedef {{ id: string | null, kind: 'channel' | 'dm' | 'group', name: string }} SlackPlace */
/** @typedef {{ place: SlackPlace | null, part: boolean, count: number, messages: SlackMessage[] }} SlackThread */

export const isTs = value => TS.test(String(value ?? ''));
export const isConversation = value => /^[CDG][A-Z0-9]{7,13}$/.test(String(value ?? ''));

/** The Slack permalinks in a text, in order, each once: `{at, url, ws, channel, ts, thread, key}` — `thread` the ts of the
 *  message its thread hangs from, itself when it is in none, and `key` the conversation and that. */
export function slackLinks(text) {
  const out = [];

  for (const match of String(text || '').matchAll(PERMALINK)) {
    const [whole, ws, channel, seconds, rest, query] = match;
    const ts = `${seconds}.${rest}`;
    const root = /[?&](?:amp;)?thread_ts=(\d{10}\.\d{6})/.exec(query)?.[1] || ts;
    const url = whole.replace(/[.,;:!?…]+$/, '');

    if (!out.some(link => link.url === url)) {
      out.push({ at: match.index, url, ws, channel, ts, thread: root, key: `${channel}:${root}` });
    }
  }

  return out;
}

/** A permalink the board makes itself, from what Slack said of the message — never one a message or a model gives. */
export const permalink = (ws, channel, ts, thread = null) =>
  `https://${ws}.slack.com/archives/${channel}/p${ts.replace('.', '')}${thread && thread !== ts ? `?thread_ts=${thread}&cid=${channel}` : ''}`;

/** The files a call puts on its message: no other call takes them along, so a message with any is sent from Slack alone. */
export function filesOf({ file_ids: ids } = /** @type {any} */ ({})) {
  if (typeof ids === 'string') return ids.split(',').filter(id => id.trim()).length;
  return Array.isArray(ids) ? ids.length : 0;
}

/** `with 2 files`, or ''. */
export const withFiles = count => (count ? `with ${count === 1 ? 'a file' : `${count} files`}` : '');

/** The words of an answer: the field of the connector's JSON that holds them, or the text as it stands. */
export function wordsOf(text, field) {
  try {
    const answer = JSON.parse(text);

    return typeof answer?.[field] === 'string' ? answer[field] : null;
  } catch {
    return null; // an error's words, or a shape not known: nothing to read
  }
}

/** Who wrote it, off `Name <mail> (U…)`, `Name (ID: U…) [BOT]`, `Name <mail>`: the address is dropped here. */
function personOf(text) {
  const said = String(text || '').trim();
  const id = /\((?:ID: )?([UW][A-Z0-9]{2,13})(?:,[^()]*)?\)/.exec(said)?.[1] || null;

  const name = said
    .replace(/\s*\[BOT\]\s*$/i, '')
    .replace(/\s*\((?:ID: )?[UW][A-Z0-9]{2,13}(?:,[^()]*)?\)\s*$/, '')
    .replace(MAIL, '')
    .trim();

  return { who: name || null, id, bot: /\[BOT\]\s*$/i.test(said) || /^U(?:SLACKBOT|00)$/.test(id || '') };
}

/** Where it was said: `{id, kind, name}` — a channel by its name, a direct message or a group's by who is in it.
 *  @returns {SlackPlace | null} */
function placeOf(line, people = '', id = null) {
  const said = /^Channel:\s*(.*?)\s*(?:\((?:ID: )?([CDG][A-Z0-9]{7,13})\))?\s*$/.exec(line || '');

  if (!said) return null;
  const kind = /^group dm/i.test(said[1]) ? 'group' : /^dm\b/i.test(said[1]) ? 'dm' : 'channel';

  const names = people
    .replace(/^Participants:\s*/, '')
    .split(/,\s*(?=[^,()]*\((?:ID: )?[UW])/)
    .map(one => personOf(one).who)
    .filter(Boolean);

  return { id: said[2] || id, kind, name: kind === 'channel' ? said[1].replace(/^#/, '') : names.join(', ') };
}

/** One `> ` off each line that has it. */
const unquote = lines => lines.map(line => line.replace(/^> ?/, ''));

const AFTER = /^(?:Thread: \d+ repl|Reactions: .*\(\d+\)|Files: .*\(ID: )/;

/** A message's own text, less what the connector says about it after the words (Thread, Reactions, Files). */
function textOf(lines) {
  const kept = [...lines];

  while (kept.length && !kept.at(-1).trim()) kept.pop();

  for (;;) {
    const at = kept.length - 1;

    if (!AFTER.test(kept[at] || '')) break;
    kept.pop();
  }

  return kept.join('\n').trim().slice(0, TEXT_MAX);
}

/** What the connector says after a message's words: its reactions, one of each whatever its skin tone, and its files. */
function saidAfter(words) {
  const line = name => words.findLast(one => one.startsWith(`${name}: `))?.slice(name.length + 2) || '';
  const counts = new Map();

  for (const [, name, count] of line('Reactions').matchAll(/([\w+'-]+)(?:::skin-tone-\d)?:? \((\d+)\)/g)) {
    counts.set(name, (counts.get(name) || 0) + Number(count));
  }

  return {
    reactions: [...counts].map(([name, count]) => ({ name, count })),
    attached: [
      ...line('Files').matchAll(
        /(?:^|, )(.+?) \(ID: F[A-Z0-9]+(?:, ([\w.+-]+\/[\w.+-]+))?(?:, ([\d.,]+ ?[KMG]?B))?[^()]*\)/gi,
      ),
    ].map(([, name, kind = '', size = '']) => ({ name, kind, size })),
  };
}

const isoOf = ts => new Date(Number(ts) * 1000).toISOString();

/** A block of the whole shape: From, Time and Message TS, then its quoted words.
 *  @returns {SlackMessage | null} */
function messageOf(block) {
  const lines = block.split(/^=== THREAD REPLIES /m)[0].split('\n');
  const field = name => lines.find(line => line.startsWith(`${name}: `))?.slice(name.length + 2) || '';
  const ts = field('Message TS').trim();
  const from = field('From');
  const head = lines.findIndex(line => line.startsWith('Message TS: '));

  if (!from || !isTs(ts)) return null;
  const body = lines.slice(head + 1);
  // quoted, as they have been for a while; an older answer's words stood bare
  const words = body.some(line => line.startsWith('>')) ? unquote(body.filter(line => line.startsWith('>'))) : body;

  return {
    ...personOf(from),
    ts,
    at: isoOf(ts),
    text: textOf(words),
    files: words.some(line => /^Files: .*\(ID: /.test(line)),
    ...saidAfter(words),
    replies: Number(/^Thread: (\d+) repl/m.exec(words.join('\n'))?.[1]) || 0,
  };
}

/** The concise shape: the first words with who wrote them in brackets after, then a reply a line. No times.
 *  @returns {SlackMessage[] | null} */
function conciseThread(body) {
  const lines = body.slice(body.indexOf('THREAD: ') + 8).split('\n');
  const firstReply = lines.findIndex(line => /^> (?!> |>$)(?:.*<[^<>\s]+@[^<>\s]+>|[^>:\n]{1,60}):(?:\s|$)/.test(line));
  const head = lines.slice(0, firstReply < 0 ? lines.length : firstReply);

  while (head.length && (!head.at(-1).trim() || /^No thread replies/.test(head.at(-1)))) head.pop();
  const said = head.join('\n');
  // who wrote it stands in brackets at the end of its first line, or of its last
  const by = /\s*\[([^[\]]*<[^<>\s]+@[^<>\s]+>|[^[\]]{1,80})\]\s*$/m.exec(said);
  const parent = { ...personOf(by?.[1]), text: '' };

  parent.text = textOf(
    unquote(unquote((by ? said.slice(0, by.index) + said.slice(by.index + by[0].length) : said).split('\n'))),
  );

  const messages = [parent];

  for (const line of firstReply < 0 ? [] : unquote(lines.slice(firstReply))) {
    const start = !line.startsWith('>') && /^(.*?<[^<>\s]+@[^<>\s]+>|[^:]{1,60}):(?:\s(.*))?$/.exec(line);

    if (start) messages.push({ ...personOf(start[1]), text: start[2] || '' });
    else if (messages.length > 1) {
      messages.at(-1).text += `${messages.at(-1).text ? '\n' : ''}${line.replace(/^> ?/, '')}`;
    }
  }

  for (const message of messages) message.text = message.text.trim().slice(0, TEXT_MAX);
  return parent.who || parent.text ? messages : null;
}

/** A thread as slack_read_thread answered it: `{place, messages, count, part}` — the first message is the one it hangs
 *  from, `count` its answers as Slack counts them, `part` whether only the later ones were asked for —, or null.
 *  @returns {SlackThread | null} */
export function readThread(text, input = {}) {
  const body = wordsOf(text, 'messages');

  if (!body) return null;

  const place = placeOf(
    /^Channel:.*$/m.exec(body)?.[0],
    /^Participants:.*$/m.exec(body)?.[0],
    input.channel_id || null,
  );

  const part = !!input.oldest;

  if (body.includes('=== THREAD PARENT MESSAGE ===')) {
    const blocks = body.split(/^(?:=== THREAD PARENT MESSAGE ===|--- Reply \d+ of \d+ ---)$/m).slice(1);
    const messages = blocks.map(messageOf).filter(Boolean);

    if (!messages.length) return null;
    const said = Number(/=== THREAD REPLIES \((?:\d+ of )?(\d+)/.exec(body)?.[1]);

    return {
      place,
      part,
      count: said || messages[0].replies || messages.length - 1,
      messages: messages.slice(0, MESSAGES_MAX),
    };
  }

  if (!body.includes('THREAD: ')) return null;
  const messages = conciseThread(body);

  return messages && { place, part, count: messages.length - 1, messages: messages.slice(0, MESSAGES_MAX) };
}

/** The messages of a channel's read, newest first as Slack gives them: those of the whole shape alone. */
export function readChannel(text, input = {}) {
  const body = wordsOf(text, 'messages');

  if (!body?.includes('=== Message from ')) return [];

  const place = placeOf(
    /^Channel:.*$/m.exec(body)?.[0],
    /^Participants:.*$/m.exec(body)?.[0],
    input.channel_id || null,
  );

  return body
    .split(/^=== Message from /m)
    .slice(1)
    .map(block => {
      const [head, ...rest] = block.split('\n');

      const message = messageOf(`From: ${head.replace(/ at \d{4}-\d\d-\d\d .*$/, '')}\n${rest.join('\n')}`);

      return message && place?.id ? { ...message, channel: place.id, place, thread: message.ts } : null;
    })
    .filter(Boolean);
}

/** The messages a search found, in its order: `{…, channel, ts, thread, replies, ws, place}`, those of the whole shape. */
export function readSearch(text) {
  const body = wordsOf(text, 'results');

  if (!body) return [];
  const out = [];

  for (const block of body.split(/^### Result \d+ of \d+\s*$/m).slice(1)) {
    const lines = block.trim().split('\n');
    const field = name => lines.find(line => line.startsWith(`${name}: `))?.slice(name.length + 2) || '';

    const place = placeOf(
      lines.find(line => line.startsWith('Channel: ')),
      lines.find(line => line.startsWith('Participants: ')),
    );

    const ts = field('Message_ts').trim();
    const [link] = slackLinks(field('Permalink'));
    const from = lines.findIndex(line => /^Text:/.test(line));
    const words = [];

    for (const line of from < 0 ? [] : lines.slice(from + 1)) {
      if (!line.startsWith('>')) break; // its context, or the rule before the next
      words.push(line);
    }

    // where it is is the permalink's, which Slack wrote: the block's own words could spell another
    if (!isTs(ts) || !place || !link || link.ts !== ts) continue;

    out.push({
      ...personOf(field('From')),
      ts,
      at: isoOf(ts),
      text: textOf(unquote(words)),
      replies: Number(field('Reply count')) || 0,
      channel: link.channel,
      thread: link.thread,
      ws: link.ws,
      place,
    });
  }

  return out;
}

/** @type {[RegExp, string][]} */
const MARKS = [
  [/<([a-z]+:[^<>|\s]+)\|([^<>]*)>/gi, '$2'],
  [/<(https?:\/\/[^<>|\s]+)>/g, '$1'],
  [/<[@#][A-Z0-9]+\|([^<>]*)>/g, '$1'],
  [/<@[A-Z0-9]+>/g, 'somebody'],
  [/<!(here|channel|everyone)(?:\|[^<>]*)?>/g, '@$1'],
  [/<!subteam\^[A-Z0-9]+(?:\|([^<>]*))?>/g, '$1'],
  [/```/g, ''],
  [/(^|[\s(])([*_~])(?=\S)([^\n]*?\S)\2(?=[\s).,;:!?]|$)/gm, '$1$3'],
  [/&lt;/g, '<'],
  [/&gt;/g, '>'],
  [/&amp;/g, '&'],
];

/** Slack's marks taken off, the lines kept. */
export function plainLines(text) {
  let said = String(text || '');

  for (const [mark, to] of MARKS) said = said.replace(mark, to);
  return said.replace(/[ \t]+$/gm, '').trim();
}

/** A message in plain words, on one line, no longer than `max`: Slack's marks taken off. */
export function plainSlack(text, max = 140) {
  const said = plainLines(text).replace(/\s+/g, ' ');

  return said.length > max ? `${said.slice(0, max - 1).trimEnd()}…` : said;
}
