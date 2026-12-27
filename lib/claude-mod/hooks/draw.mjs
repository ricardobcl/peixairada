// What the plugin draws: a thread and a draft as trees of Claude Code's own elements. Slack's words go in as text alone,
// never as markdown: they are other people's.
import { plainLines, plainSlack } from './read.mjs';

const SHORT = 4; // messages a thread is drawn whole with
const LAST = 2; // …and of a longer one, how many of its last stand under its first
const ROWS = 3; // of a message, until the thread is unfolded
const LONG = 800; // characters past which a thread of few messages is folded too
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const placeWords = ({ kind, name } = { kind: '', name: '' }) =>
  kind === 'channel' ? (name ? `#${name}` : '') : name ? `a message with ${name}` : kind ? 'a direct message' : '';

/** When it was said, by this Mac's clock: the hour, and the day of another one. */
export function whenWords(at, now = new Date()) {
  const time = new Date(at);

  if (!at || Number.isNaN(time.getTime())) return '';
  const hour = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;

  return time.toDateString() === now.toDateString() ? hour : `${time.getDate()} ${MONTHS[time.getMonth()]} ${hour}`;
}

/** Whether a thread has more to it than its card shows folded. */
export const isLong = thread =>
  thread.messages.length > SHORT || thread.messages.reduce((sum, message) => sum + message.text.length, 0) > LONG;

const countWords = thread =>
  thread.part
    ? `${thread.messages.length} later ${thread.messages.length === 1 ? 'message' : 'messages'}`
    : `${thread.count + 1} ${thread.count ? 'messages' : 'message'}`;

const box = ({ Box }, ...children) =>
  h(
    Box,
    {
      flexDirection: 'column',
      borderStyle: 'round',
      borderColor: 'promptBorder',
      paddingX: 1,
      marginLeft: 2,
      alignSelf: 'flex-start',
    },
    ...children,
  );

const head = ({ Text }, title, ...rest) =>
  h(Text, null, h(Text, { color: 'success' }, '⏺'), ` ${title}`, h(Text, { dimColor: true }, ...rest));

const messageRow = ({ Text }, message, whole) =>
  h(
    Text,
    whole ? null : { maxLines: ROWS },
    h(Text, { bold: true }, message.who || 'Somebody'),
    h(Text, { dimColor: true }, ` ${whenWords(message.at)}  `),
    whole ? plainLines(message.text) : plainSlack(message.text, 600),
    message.files ? h(Text, { dimColor: true }, message.text ? ' (with a file)' : '(a file)') : '',
  );

/** A thread: `level` is `line`, its head alone, `short`, or `whole`; `press` takes the level a button asks for, `open`
 *  opens it in Slack. */
export function threadCard(ui, { id, thread, level, press, open = null }) {
  const { Box, Button } = ui;
  const { messages } = thread;
  const long = isLong(thread);
  const whole = level === 'whole' || !long;
  const place = placeWords(thread.place);
  const more = messages.length - 1 - LAST;
  const title = head(ui, 'Slack thread', place && ` · ${place}`, ` · ${countWords(thread)}`);

  if (level === 'line') {
    return h(
      Box,
      { gap: 1 },
      title,
      h(ui.Text, { dimColor: true, wrap: 'truncate-end' }, `“${plainSlack(messages[0].text, 60)}”`),
      h(Button, { key: `show-${id}`, onPress: () => press('whole') }, 'Show'),
    );
  }

  const shown = whole || more <= 0 ? messages : [messages[0], ...messages.slice(-LAST)];
  const rows = shown.map(message => messageRow(ui, message, whole));

  const foot = [
    long && whole && h(Button, { key: `fold-${id}`, onPress: () => press('short') }, 'Fold'),
    !whole && more <= 0 && h(Button, { key: `all-${id}`, onPress: () => press('whole') }, 'Show all of it'),
    open && h(Button, { key: `open-${id}`, onPress: open }, 'Open in Slack'),
  ].filter(Boolean);

  if (!whole && more > 0) {
    rows.splice(1, 0, h(Button, { key: `all-${id}`, onPress: () => press('whole') }, `${more} more`));
  }

  return h(
    Box,
    { flexDirection: 'column' },
    title,
    box(ui, ...rows, ...(foot.length ? [h(Box, { gap: 1 }, ...foot)] : [])),
  );
}

/** A line under a message, while its thread is read or once it was not. */
export const sayLine = ({ Text }, words, wrong = false) =>
  h(Text, wrong ? { color: 'error' } : { dimColor: true }, `  ${words}`);

/** A draft: its words, and what the board says became of it. `sure`: Send was pressed once.
 *  @param {{board: {[what: string]: any}, [part: string]: any}} draft */
export function draftCard(ui, draft) {
  const { id, text, to, board, sure, copied, does } = draft;
  const { Box, Button, Text } = ui;
  const { sent, sending, error, maybe, lost, inThread } = board;
  const place = placeWords(to);
  const where = `${place || 'Slack'}${inThread ? ', in the thread' : ''}`;

  const button = (key, label, onPress, primary = false) =>
    h(Button, { key: `${key}-${id}`, onPress, ...(primary && { variant: 'primary' }) }, label);

  // no word on one the board did not send: you may have sent it from Slack yourself
  const state = sent ? `sent ${whenWords(sent.at)}` : sending ? 'on its way' : maybe ? 'may have gone' : '';
  const foot = [];

  if (sent) {
    if (sent.link) foot.push(button('open', 'Open in Slack', does.open));
  } else if (sending) foot.push(h(Text, { dimColor: true }, 'On its way: it takes about 10 seconds…'));
  else if (sure) {
    foot.push(
      button('no', 'Not yet', does.unsure),
      button('now', maybe ? 'Send it again' : 'Send it now', does.send, true),
    );
  } else foot.push(button('sure', 'Send…', does.sure, true), button('copy', copied ? 'Copied' : 'Copy', does.copy));

  return h(
    Box,
    { flexDirection: 'column' },
    head(ui, 'Slack draft', ` · ${where}`, state && ` · ${state}`),
    box(
      ui,
      h(Text, null, text),
      ...(error && !sent && !sending ? [h(Text, { color: 'error' }, error)] : []),
      ...(lost && !sent
        ? [h(Text, { dimColor: true }, 'Slack did not take the draft: these words are here alone')]
        : []),
      ...(sure && !sending && !sent
        ? [
            h(
              Text,
              { dimColor: true },
              `It goes to ${place || 'where the draft is'} as you, and Slack marks it “Sent using @Claude”.`,
            ),
          ]
        : []),
      ...(foot.length ? [h(Box, { gap: 1 }, ...foot)] : []),
    ),
  );
}
