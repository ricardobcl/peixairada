// What Slack's connector answers, made up (2026-12-24): the shapes server/slack/read.mjs reads, of people and
// channels that are nobody's. A message is {who, id?, at, text, bot?, reactions?: [name, count][], attached?: [name, type,
// size][]}, `at` a Date; its ts is that second's.
export const tsOf = (at, micro = 0) => `${Math.floor(at.getTime() / 1000)}.${String(micro).padStart(6, '0')}`;

const mail = who => `<${who.split(' ')[0].toLowerCase()}@acme.example>`;
const idOf = message => message.id || `U${message.who.replace(/\W/g, '').toUpperCase().padEnd(8, '0').slice(0, 8)}`;
const gmt = at => `${at.toISOString().slice(0, 19).replace('T', ' ')} GMT`;
const quoted = text => text.split('\n').map(line => `> ${line}`);
const channelLine = place => (place ? [`Channel: ${place.kind === 'dm' ? 'DM' : `#${place.name}`} (${place.id})`] : []);

const saidOf = ({ reactions = [], attached = [] }) => [
  ...(reactions.length ? [`Reactions: ${reactions.map(([name, count]) => `${name} (${count})`).join(', ')}`] : []),
  ...(attached.length
    ? [
        `Files: ${attached.map(([name, kind, size], at) => `${name} (ID: F0ACME000${at}, ${kind}, ${size})`).join(', ')}`,
      ]
    : []),
];

const block = (message, after = []) => [
  `From: ${message.who} ${mail(message.who)} (${idOf(message)})`,
  `Time: ${gmt(message.at)}`,
  `Message TS: ${message.ts || tsOf(message.at)}`,
  ...quoted(message.text),
  ...[...after, ...saidOf(message)].map(line => `> ${line}`),
];

/** slack_read_thread's answer: whole (the default) or concise. */
export function threadSaid(messages, { place = null, concise = false } = {}) {
  const [root, ...replies] = messages;

  const lines = concise
    ? [
        ...channelLine(place),
        `THREAD: ${root.text} [${root.who} ${mail(root.who)}]`,
        ...replies.map(message => `> ${message.who} ${mail(message.who)}: ${message.text}`),
        ...(replies.length ? [] : ['No thread replies']),
      ]
    : [
        ...channelLine(place),
        '=== THREAD PARENT MESSAGE ===',
        ...block(root, replies.length ? [`Thread: ${replies.length} replies (latest: ${gmt(replies.at(-1).at)})`] : []),
        '',
        `=== THREAD REPLIES (${replies.length} total) ===`,
        ...replies.flatMap((message, index) => [
          '',
          `--- Reply ${index + 1} of ${replies.length} ---`,
          ...block(message),
        ]),
      ];

  return JSON.stringify({ messages: lines.join('\n'), pagination_info: '' });
}

/** slack_search_public_and_private's answer: `found` messages, each with its `place`, `link` and, in a thread, `thread`. */
export function searchSaid(found, words = 'to:me') {
  const lines = [`# Search Results for: ${words}`, '', `## Messages (${found.length} results)`];

  found.forEach((message, index) => {
    const ts = message.ts || tsOf(message.at);

    lines.push(
      `### Result ${index + 1} of ${found.length}`,
      `Channel: ${message.place.kind === 'dm' ? 'DM' : `#${message.place.name}`} (ID: ${message.place.id})`,
      `From: ${message.bot ? `${message.who} (ID: ${idOf(message)})  [BOT]` : `${message.who} ${mail(message.who)} (ID: ${idOf(message)})`}`,
      `Time: ${gmt(message.at)}`,
      `Message_ts: ${ts}`,
      `Permalink: [link](https://acme.slack.com/archives/${message.place.id}/p${ts.replace('.', '')}${message.thread ? `?thread_ts=${message.thread}&cid=${message.place.id}` : ''})`,
      'Text:',
      ...quoted(message.text),
      '',
      '---',
      '',
    );
  });

  return JSON.stringify({ results: lines.join('\n'), pagination_info: '' });
}
