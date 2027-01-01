// A notification on a Linux desktop, asked of it over the session bus (bus.mjs) as every desktop takes one:
// specifications.freedesktop.org/notification-spec/latest/. The connection stays open, for a press is heard on it;
// GNOME takes a named program's notifications away once its connection ends, so none is left that nobody would hear.
import { openBus } from './bus.mjs';
import { openUrl } from './desktop.mjs';

const NAME = 'org.freedesktop.Notifications';
const WHERE = { destination: NAME, path: '/org/freedesktop/Notifications', interface: NAME };
const KEPT_MAX = 200; // the presses still listened for: a desktop that never says one is closed fills nothing

let bus = null; // the connection, as a promise; null: the next alert opens one
const urls = new Map(); // a notification's id → what a press opens
const leaves = new Map(); // …→ the desktop's leave to raise a window, said just before the press

// A body is markup to a desktop that has it (GNOME's, KDE's): a reply's `<a href>` or `<img>` would be one. Escaped, it is
// the words.
const asMarkup = text =>
  String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** What `Notify` is called with. Pure. */
export const notifyValues = (title, subtitle, body) => [
  'peixAIrada',
  0, // replaces none
  'peixairada', // the icon, the launcher's (scripts/desktop-entry.mjs)
  String(title),
  [subtitle, body].filter(Boolean).map(asMarkup).join('\n'),
  ['default', 'Open'], // `default` is a press on the notification itself
  [
    ['desktop-entry', ['s', 'net.peixairada.Board']],
    ['category', ['s', 'im.received']],
  ],
  -1, // shown as long as the desktop shows one
];

const notSaid = error => console.error(`[peixairada] a notification: ${String(error.message).slice(0, 80)}`); // never the words

function heard({ interface: from, member, body: [id, what] }) {
  if (from !== NAME || !urls.has(id)) return; // another program's: every notification's signals come to all who listen
  if (member === 'ActivationToken') leaves.set(id, String(what));

  if (member === 'ActionInvoked' && what === 'default') {
    try {
      openUrl(urls.get(id), leaves.get(id));
    } catch (error) {
      notSaid(error);
    }
  }

  if (member === 'NotificationClosed') {
    urls.delete(id);
    leaves.delete(id);
  }
}

async function connect() {
  const mine = await openBus({
    heard,
    gone: () => {
      bus = null;
      urls.clear();
      leaves.clear();
    },
  });

  await mine.listen(`type='signal',sender='${NAME}',interface='${NAME}'`);
  return mine;
}

/** The connection there is, or a new one. One that failed is not kept: the next alert tries again. */
function connected() {
  bus ||= connect().catch(error => {
    bus = null;
    throw error;
  });

  return bus;
}

/** Shown on the desktop; pressed, `url` opens in the browser. With no desktop to show it, the log says so. */
export async function notify(title, subtitle, body, url) {
  try {
    const [id] = await (await connected()).call(WHERE, 'Notify', 'susssasa{sv}i', notifyValues(title, subtitle, body));

    urls.set(id, url);
    if (urls.size > KEPT_MAX) urls.delete(urls.keys().next().value);
  } catch (error) {
    notSaid(error);
  }
}
