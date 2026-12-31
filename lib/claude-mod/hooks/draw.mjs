// What the plugin draws: a thread and a draft as cards of Claude Code's own elements, on a ground of their own (colors.mjs).
// Slack's words go in as text alone, never as markdown: they are other people's. How they were set is words.mjs'.
import { colorsOf, HUES } from './colors.mjs';
import { emojiOf } from './emoji.mjs';
import { plainSlack, withFiles } from './read.mjs';
import { blocksOf } from './words.mjs';

const SHORT = 4; // messages a thread is drawn whole with
const LAST = 2; // …and of a longer one, how many of its last stand under its first
const ROWS = 4; // of a message, until the thread is unfolded
const LONG = 800; // characters past which a thread of few messages is folded too
const WIDE = 92; // columns, at the most: a line past it is no easier to read
const FACES = 5; // of who is folded away
const FACE = 5; // columns a face and its gap take
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const placeWords = ({ kind, name } = { kind: '', name: '' }) =>
  kind === 'channel' ? (name ? `#${name}` : '') : name ? `a message with ${name}` : kind ? 'a direct message' : '';

/** Where a message goes, as a button names it: a channel, or somebody; '' where neither is known. */
export const placeTo = place => (place?.name ? (place.kind === 'channel' ? `#${place.name}` : place.name) : '');

const dayOf = at => (at ? new Date(at).toDateString() : '');

/** When it was said, by this Mac's clock: the hour, and the day where it is not `before`'s — another message's, or today. */
export function whenWords(at, now = new Date(), before = now) {
  const time = new Date(at);

  if (!at || Number.isNaN(time.getTime())) return '';
  const hour = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  const day = dayOf(time);

  if (day === dayOf(before)) return hour;
  if (day === dayOf(now)) return `today ${hour}`;
  const yesterday = new Date(now);

  yesterday.setDate(now.getDate() - 1);
  if (day === dayOf(yesterday)) return `yesterday ${hour}`;
  const year = time.getFullYear() === now.getFullYear() ? '' : ` ${time.getFullYear()}`;

  return `${time.getDate()} ${MONTHS[time.getMonth()]}${year} ${hour}`;
}

/** Whether a thread has more to it than its card shows folded. */
export const isLong = thread =>
  thread.messages.length > SHORT || thread.messages.reduce((sum, message) => sum + message.text.length, 0) > LONG;

const countWords = thread =>
  thread.part
    ? `${thread.messages.length} later ${thread.messages.length === 1 ? 'message' : 'messages'}`
    : `${thread.count + 1} ${thread.count ? 'messages' : 'message'}`;

/** What a card is drawn with: Claude Code's elements, the colours of the board's look, the columns it has, and where
 *  the PRs and tickets named stand, `{[address or key]: {words, tone, more}}`. */
export const drawnWith = (elements, { dark = true, columns = 100, things = {} } = {}) => ({
  ...elements,
  things,
  colors: colorsOf(dark),
  wide: Math.max(24, Math.min(WIDE, columns - 6)),
});

/** A thread's card in its head's words. */
export function titleOf(thread) {
  const place = placeWords(thread.place) || 'Slack thread';

  return { title: place[0].toUpperCase() + place.slice(1), count: countWords(thread) };
}

// ---- faces ----

const hues = new Map(); // somebody → which of the colours is theirs, by who came first in this chat

export function hueOf(who) {
  if (!hues.has(who)) hues.set(who, HUES[hues.size % HUES.length]);
  return hues.get(who);
}

/** Two letters for somebody, one for a name of one word. */
export function initials(who) {
  const letters = String(who || '')
    .split(/[\s._-]+/)
    .map(part => /[\p{L}\p{N}]/u.exec(part)?.[0])
    .filter(Boolean);

  return ([letters[0], letters.length > 1 && letters.at(-1)].filter(Boolean).join('') || '?').toUpperCase();
}

const face = ({ Text }, who) =>
  h(Text, { backgroundColor: hueOf(who), color: '#ffffff', bold: true }, ` ${initials(who).padEnd(2)} `);

// ---- words ----

function part({ Text, colors, things }, { text, code, at, you, href, thing, bold, italic, struck }) {
  const set = { ...(bold && { bold }), ...(italic && { italic }), ...(struck && { strikethrough: true }) };

  if (code) return h(Text, { ...set, color: colors.code, backgroundColor: colors.codeOn }, ` ${text} `);
  if (you) return h(Text, { ...set, color: colors.you, backgroundColor: colors.youOn, bold: true }, text);
  if (at) return h(Text, { ...set, color: colors.men, backgroundColor: colors.menOn }, text);

  if (href) {
    const link = h(Text, { ...set, color: colors.men, underline: true }, text);
    const stands = things[thing];

    if (!stands) return link;
    const more = stands.more ? [h(Text, { color: colors.dim }, ` · ${stands.more}`)] : [];

    return h(Text, null, link, h(Text, { color: colors[stands.tone] }, ` ${stands.words}`), ...more);
  }

  return Object.keys(set).length ? h(Text, set, text) : text;
}

const lengthOf = ({ text, parts = [] }) => text?.length ?? parts.reduce((sum, one) => sum + one.text.length, 0);

/** A message's words, a block under the other; `rows` cuts it there. */
function wordsDrawn(ui, text, { me = null, rows = Infinity, wide = ui.wide } = {}) {
  const { Box, Text, colors } = ui;
  const out = [];

  for (const block of blocksOf(text, me)) {
    if (rows <= 0) break;

    const high =
      block.kind === 'code'
        ? block.text.split('\n').length
        : Math.max(1, Math.ceil(lengthOf(block) / Math.max(10, wide)));

    const cut = high > rows && { maxLines: rows };
    const said = () => h(Text, { color: colors.ink, ...cut }, ...block.parts.map(one => part(ui, one)));

    rows -= high;

    if (block.kind === 'code') {
      out.push(
        h(
          Box,
          { backgroundColor: colors.codeOn, paddingX: 1, alignSelf: 'flex-start' },
          h(Text, { color: colors.code, ...cut }, block.text),
        ),
      );
    } else if (block.kind === 'line') out.push(block.parts.length ? said() : h(Text, null, ' '));
    else {
      const mark = block.kind === 'quote' ? '▎' : block.mark;

      out.push(
        h(
          Box,
          { gap: 1, paddingLeft: (block.deep || 0) * 2 },
          h(Box, { flexShrink: 0 }, h(Text, { color: block.kind === 'quote' ? colors.faint : colors.dim }, mark)),
          h(Box, { flexShrink: 1 }, said()),
        ),
      );
    }
  }

  return out;
}

const pill = ({ Text, colors }, key, ...said) =>
  h(Text, { key, backgroundColor: colors.card2, color: colors.ink }, ' ', ...said, ' ');

/** A message's files, each by its name and size, and how it was answered. */
function under(ui, message) {
  const { Box, Text, colors } = ui;
  const { attached = [], reactions = [], files } = message;
  const row = pills => h(Box, { gap: 1, flexWrap: 'wrap' }, ...pills);

  return [
    attached.length > 0 &&
      row(
        attached.map(({ name, size }, at) =>
          pill(
            ui,
            `f${at}`,
            h(Text, { color: colors.dim }, '▣ '),
            name,
            size && h(Text, { color: colors.dim }, `  ${size}`),
          ),
        ),
      ),
    files && !attached.length && h(Text, { color: colors.dim }, message.text ? 'with a file' : 'a file'),
    reactions.length > 0 &&
      row(reactions.map(({ name, count }) => pill(ui, name, emojiOf(name) || `:${name}:`, count > 1 && ` ${count}`))),
  ].filter(Boolean);
}

// ---- a thread ----

/** One under the other on the card's ground, a row of it over the first and under the last. No half rows (▄): a terminal
 *  whose rows are taller than its letters shows a seam under them. */
const card = ({ Box, colors, wide }, props, ...rows) =>
  h(
    Box,
    {
      flexDirection: 'column',
      marginLeft: 2,
      marginTop: 1,
      width: wide,
      backgroundColor: colors.card,
      flexShrink: 0,
      paddingLeft: 2,
      paddingRight: 2,
      ...props,
    },
    ...rows,
  );

/** A press that is a word, underlined. */
const wordPress = ({ Button, Text, colors }, key, label, onPress) =>
  h(Button, { key, plain: true, onPress }, h(Text, { color: colors.dim, underline: true }, label));

/** A press that is a button: its words on a ground of their own, the green one what sends. */
const press = ({ Button, Text, colors }, key, label, onPress, go = false) =>
  h(
    Button,
    { key, plain: true, onPress },
    h(
      Text,
      { backgroundColor: go ? colors.go : colors.card2, color: go ? colors.goInk : colors.ink, bold: true },
      ` ${label} `,
    ),
  );

const samePerson = (one, other) => (one.id && other.id ? one.id === other.id : one.who === other.who);

/** A message: who, when, and its words. `before` is the one drawn over it, and says what need not be said again. `act`:
 *  what can be done with it, which shows while the pointer is on it. */
function messageRow(ui, message, { before, me, whole, act }) {
  const { Box, Text, colors, wide } = ui;
  const again = !!before && samePerson(before, message) && dayOf(before.at) === dayOf(message.at);
  const who = message.id && message.id === me ? 'You' : message.who || 'Somebody';
  const when = whenWords(message.at, new Date(), before?.at || undefined);
  const inner = wide - 4 - FACE;

  return h(
    Box,
    { key: act.key, marginTop: again ? 0 : 1, hover: { backgroundColor: colors.card2 } },
    h(Box, { width: FACE, flexShrink: 0 }, again ? null : face(ui, message.who || '?')),
    h(
      Box,
      { flexDirection: 'column', width: inner },
      ...(again
        ? []
        : [
            h(Text, null, h(Text, { bold: true, color: colors.ink }, who), h(Text, { color: colors.dim }, `  ${when}`)),
          ]),
      ...wordsDrawn(ui, message.text, { me, wide: inner, rows: whole ? Infinity : ROWS }),
      ...under(ui, message),
    ),
    h(
      Box,
      { position: 'absolute', top: 0, right: 0, display: 'none', hover: { display: 'flex' }, gap: 1 },
      ...act.does.map(([label, onPress]) =>
        press({ ...ui, colors: { ...colors, card2: colors.card } }, `${act.key}-${label}`, label, onPress),
      ),
    ),
  );
}

/** Who is folded away and how many they said, as one press. */
function foldedRow(ui, id, hidden, press) {
  const { Box, Button, Text, colors } = ui;
  const who = [...new Set(hidden.map(message => message.who || '?'))];

  return h(
    Box,
    { marginTop: 1 },
    h(
      Button,
      { key: `all-${id}`, plain: true, onPress: press },
      ...who.slice(0, FACES).map(one => face(ui, one)),
      h(
        Text,
        { color: colors.men, bold: true },
        `${who.length > FACES ? ' …' : ''}  ${hidden.length} more ${hidden.length === 1 ? 'message' : 'messages'} ▾`,
      ),
    ),
  );
}

/** A thread: `level` is `line`, one row of it, `short`, or `whole`; `press` takes the level a button asks for, `open`
 *  opens it in Slack. `me`: your id there. `does(message, key)`: what can be done with a message, `[label, onPress]` each. */
export function threadCard(ui, { id, thread, level, press: levelTo, open = null, me = null, does = null }) {
  const { Box, Text, colors, wide } = ui;
  const { messages } = thread;
  const long = isLong(thread);
  const whole = level === 'whole' || !long;
  const said = titleOf(thread);
  const title = h(Text, { color: colors.ink, bold: true }, said.title);
  const count = h(Text, { color: colors.dim }, said.count);

  if (level === 'line') {
    return card(
      ui,
      null,
      h(
        Box,
        { gap: 1 },
        h(Box, { flexShrink: 0 }, title),
        h(
          Box,
          { flexShrink: 1, flexGrow: 1 },
          h(Text, { color: colors.dim, wrap: 'truncate-end' }, plainSlack(messages[0].text, 160)),
        ),
        h(
          Box,
          { flexShrink: 0, gap: 1 },
          count,
          wordPress(ui, `show-${id}`, 'Show ▾', () => levelTo('whole')),
        ),
      ),
    );
  }

  const hidden = whole ? [] : messages.slice(1, -LAST);
  const shown = hidden.length ? [messages[0], ...messages.slice(-LAST)] : messages;

  const row = (message, before) => {
    const key = `m${messages.indexOf(message)}-${id}`;

    return messageRow(ui, message, { before, me, whole, act: { key, does: does?.(message, key) || [] } });
  };

  const rows = shown.map((message, at) => row(message, shown[at - 1]));

  if (hidden.length) {
    // the name is said again past the fold: who came before is not in sight
    rows[1] = row(shown[1], { at: shown[0].at });

    rows.splice(
      1,
      0,
      foldedRow(ui, id, hidden, () => levelTo('whole')),
    );
  }

  const foot = [
    open && wordPress(ui, `open-${id}`, 'Open in Slack', open),
    long && whole && wordPress(ui, `fold-${id}`, 'Fold ▴', () => levelTo('short')),
    !whole && !hidden.length && wordPress(ui, `all-${id}`, 'Show all of it ▾', () => levelTo('whole')),
  ].filter(Boolean);

  return card(
    ui,
    { paddingY: 1 },
    h(Box, { justifyContent: 'space-between', width: wide - 4 }, title, count),
    ...rows,
    ...(foot.length ? [h(Box, { gap: 3, marginTop: 1, paddingLeft: FACE }, ...foot)] : []),
  );
}

/** A line under a message, while its thread is read or once it was not. */
export const sayLine = ({ Text, colors }, words, wrong = false) =>
  h(Text, { color: wrong ? colors.bad : colors.dim }, `  ${words}`);

// ---- a draft ----

/** One that went: a line, with what it said and where it is. */
function sentLine(ui, { id, text, sent, to, open }) {
  const { Box, Text, colors, wide } = ui;

  return h(
    Box,
    { marginLeft: 2, marginTop: 1, gap: 1, width: wide },
    h(
      Box,
      { flexShrink: 0 },
      h(
        Text,
        { color: colors.dim },
        h(Text, { color: colors.ok, bold: true }, '✓ Sent'),
        `${to && ` to ${to}`} · ${whenWords(sent.at)}`,
      ),
    ),
    h(
      Box,
      { flexShrink: 1 },
      sent.edited // what went is not kept anywhere
        ? h(Text, { color: colors.dim }, 'with your changes')
        : h(Text, { color: colors.ink, wrap: 'truncate-end' }, `“${plainSlack(text, 200)}”`),
    ),
    sent.link && h(Box, { flexShrink: 0 }, wordPress(ui, `open-${id}`, 'Open', open)),
  );
}

/** A draft: its words, and what the board says became of it. `sure`: Send was pressed once.
 *  @param {{board: {[what: string]: any}, [part: string]: any}} draft */
export function draftCard(ui, draft) {
  const { id, text, to: place, board, sure, copied, does, me = null } = draft;
  const { Box, Client, Text, colors, wide } = ui;
  const { sent, sending, error, maybe, lost, inThread, files, url } = board;
  const to = placeTo(place);
  const say = (words, color = colors.dim) => h(Text, { color }, words);

  if (sent) return sentLine(ui, { id, text, sent, to, open: does.open });

  const foot = sending
    ? h(Client, {
        key: `going-${id}`,
        module: './pulse.mjs',
        height: 1,
        props: { on: colors.ok, off: colors.faint, ink: colors.dim, words: `on its way${to && ` to ${to}`}` },
      })
    : h(
        Box,
        { gap: 1, flexWrap: 'wrap' },
        ...(sure
          ? [
              press(ui, `now-${id}`, `Send${maybe ? ' again' : ''}${to ? ` to ${to}` : ' it'} now`, does.send, true),
              press(ui, `no-${id}`, 'Not yet', does.unsure),
              say('as you, marked “Sent using @Claude”'),
            ]
          : [
              files
                ? url && press(ui, `slack-${id}`, 'Open in Slack', does.open, true)
                : press(ui, `sure-${id}`, 'Send', does.sure, true),
              press(ui, `copy-${id}`, copied ? 'Copied' : 'Copy', does.copy),
              files && say('Slack alone sends its files'),
            ].filter(Boolean)),
      );

  return card(
    ui,
    { paddingY: 1 },
    h(
      Text,
      null,
      h(Text, { backgroundColor: colors.youOn, color: colors.you, bold: true }, ' Draft '),
      say(
        `  ${to ? `to ${to}` : 'for Slack'}${inThread ? ', in the thread' : ''}${files ? `, ${withFiles(files)}` : ''}${maybe && !sending ? ' · it may have gone' : ''}`,
      ),
    ),
    h(Box, { flexDirection: 'column', marginY: 1 }, ...wordsDrawn(ui, text, { me, wide: wide - 4 })),
    ...(error && !sending ? [h(Box, { marginBottom: 1 }, say(error, colors.bad))] : []),
    ...(lost ? [h(Box, { marginBottom: 1 }, say('Slack did not take the draft: these words are here alone'))] : []),
    foot,
  );
}
