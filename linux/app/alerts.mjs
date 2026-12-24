// The board's alerts on the desktop, with something to answer them with. The page says each (`alert`) and does what a
// press asks (`window.peixDone`…). Mac: mac/Sources/Notifications.swift.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { alertButtons } from './rules.mjs';

export class Alerts {
  #app;
  #up = new Map(); // a notification's id → its kind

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

    banner.set_body([title, snippet].filter(Boolean).join('\n'));
    banner.set_default_action_and_target('app.alert', target('open'));
    if (kind === 'needs-input') banner.set_priority(Gio.NotificationPriority.HIGH);
    for (const [label, what] of alertButtons(alert)) banner.add_button_with_target(label, 'app.alert', target(what));

    const id = kind === 'lunch' ? 'lunch' : kind === 'plugin' || !sessionId ? GLib.uuid_string_random() : sessionId;

    this.#up.set(id, kind);
    this.#app.send_notification(id, banner);
  }

  /** Taken back: a chat muted, or one that asks now, whose reply's buttons would answer the wrong thing. */
  takeBack(chat, { replies = false } = {}) {
    if (!this.#up.has(chat) || (replies && this.#up.get(chat) === 'needs-input')) return;
    this.#up.delete(chat);
    this.#app.withdraw_notification(chat);
  }

  end() {
    for (const id of this.#up.keys()) this.#app.withdraw_notification(id); // nobody would hear a press
  }
}
