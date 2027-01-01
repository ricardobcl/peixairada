// The board's alerts on the desktop, with something to answer them with. The page says each (`alert`) and does what a
// press asks (`window.peixDone`…). Mac: mac/Sources/Notifications.swift.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { alertButtons, alertOver, asMarkup } from './rules.mjs';

/** Whether the desktop has GTK's own way for an alert, as GNOME does, which takes a body for words. GLib looks for the
 *  same name and else goes by the freedesktop one, as on KDE, where a body is markup, and escapes nothing. */
function takesWords(bus) {
  try {
    const name = new GLib.Variant('(s)', ['org.gtk.Notifications']);
    const at = ['org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'NameHasOwner'];

    return bus.call_sync(...at, name, null, Gio.DBusCallFlags.NONE, 1000, null).deepUnpack()[0];
  } catch {
    return false; // no bus to say: escaped shows badly at worst, and never does anything
  }
}

export class Alerts {
  #app;
  #up = new Map(); // a notification's id → its kind
  #words = null; // whether a body is words; asked at the first alert, as GLib does, and kept

  /** `does(what, alert)`: a press, `what` a button's word or 'open'. */
  constructor(app, does) {
    this.#app = app;

    const press = new Gio.SimpleAction({ name: 'alert', parameter_type: new GLib.VariantType('(ss)') });

    press.connect('activate', (_, given) => {
      const [what, alert] = given.deepUnpack();

      does(what, JSON.parse(alert)); // the window's own words, handed back by the desktop
    });

    app.add_action(press);
  }

  show(alert) {
    const { kind = 'reply', project = '', title = '', snippet = '', sessionId = '', hash = '', at = '' } = alert;

    const heading =
      alert.heading ||
      `${kind === 'reply' ? 'Claude replied' : 'Claude is asking you'}${project ? ` · ${project}` : ''}`;

    const target = what => new GLib.Variant('(ss)', [what, JSON.stringify({ kind, sessionId, hash, at })]);
    const banner = Gio.Notification.new(heading);

    const body = [title, snippet].filter(Boolean).join('\n');

    this.#words ??= takesWords(this.#app.get_dbus_connection());
    banner.set_body(this.#words ? body : asMarkup(body));
    banner.set_default_action_and_target('app.alert', target('open'));
    if (kind === 'needs-input') banner.set_priority(Gio.NotificationPriority.HIGH);
    for (const [label, what] of alertButtons(alert)) banner.add_button_with_target(label, 'app.alert', target(what));

    const id = kind === 'lunch' ? 'lunch' : kind === 'plugin' || !sessionId ? GLib.uuid_string_random() : sessionId;

    this.#up.set(id, kind);
    this.#app.send_notification(id, banner);
  }

  /** Taken back: what is over of the chats read or answered since, and all of one just muted.
   *  @param {{ read: Set<string>, answered: Set<string>, muted: Set<string> }} chats */
  takeBack({ read, answered, muted }) {
    for (const [id, kind] of this.#up) {
      if (!muted.has(id) && !alertOver(kind, { read: read.has(id), answered: answered.has(id) })) continue;
      this.#up.delete(id);
      this.#app.withdraw_notification(id);
    }
  }

  end() {
    for (const id of this.#up.keys()) this.#app.withdraw_notification(id); // nobody would hear a press
  }
}
