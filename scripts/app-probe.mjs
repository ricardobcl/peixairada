// The Linux window as scripts/app.mjs drives it: the program itself (linux/app/app.mjs), and a line of JSON each way on
// its standard input and output. Not a door in the program: this file is another one, which nothing installed runs.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix?version=2.0';
import Gtk from 'gi://Gtk?version=4.0';
import { program } from '../linux/app/app.mjs';
import { said } from '../linux/app/web.mjs';

Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async', 'read_line_finish_utf8');

const { app, run, there } = program();

const asks = {
  /** The window said to be in front, or not: a compositor with no seat gives none the focus. */
  front: ({ on }) => void Object.defineProperty(there().window, 'is_active', { value: on, configurable: true }),
  /** The window as it stands. */
  state: () => {
    const { window, stack, pane, tray, title, board } = there();

    return {
      page: stack.visible_child_name,
      shown: board.shown,
      title: title.title,
      subtitle: title.subtitle,
      visible: window.visible,
      active: window.is_active,
      full: window.fullscreened,
      width: board.view.get_width(),
      height: board.view.get_height(),
      focus: pane.held() || (window.get_focus() === board.view ? 'board' : null),
      tray: { there: tray.there, asks: tray.asks, replies: tray.replies, down: tray.down },
      pages: pane.shown.map(key => {
        const view = pane.viewOf(key);
        const [, box] = view.compute_bounds(board.view);

        return {
          key,
          uri: view.uri,
          visible: view.get_mapped(),
          box: [box.origin.x, box.origin.y, box.size.width, box.size.height].map(Math.round),
        };
      }),
    };
  },
  /** A script in the board's page, or in a page beside it; its answer as JSON. */
  page: async ({ js, key = null }) => {
    const view = key ? there().pane.viewOf(key) : there().board.view;
    const answer = view && (await said(view, `JSON.stringify((() => (${js}))() ?? null)`));

    return answer === undefined || answer === null ? null : JSON.parse(answer);
  },
  /** The page of a tab, in sight or not: null once it is let go of. */
  kept: ({ key }) => {
    const view = there().pane.viewOf(key);

    return view && { muted: view.is_muted };
  },
  /** A press on the page beside the chat, as its gesture hears one. */
  pressed: ({ key }) => {
    const all = there().pane.viewOf(key).observe_controllers();

    Array.from({ length: all.get_n_items() }, (_, index) => all.get_item(index))
      .find(one => one instanceof Gtk.GestureClick && one.propagation_phase === Gtk.PropagationPhase.CAPTURE)
      .emit('pressed', 1, 5, 5);
  },
  /** Find on the page that has the keys, and what its box says. */
  find: async ({ key, word = null }) => {
    const { find } = there().pane;

    if (word === null) await there().pane.lookFor(key);
    else find.entry.text = word;
    const [, at] = find.bar.compute_bounds(find.overlay);

    return {
      on: find.key,
      word: find.entry.text,
      said: find.said.label,
      right: Math.round(at.get_x() + at.get_width()),
      top: Math.round(at.get_y()),
    };
  },
  /** The board's page ended, as a crash ends it; and the press that brings it back. */
  crash: () => void there().board.view.terminate_web_process(),
  again: () => void there().again.emit('clicked'),
  /** A plain key as the window hears it before any page does, by Linux's number for it: whether it kept it. */
  key: ({ number }) => {
    const all = there().window.observe_controllers();

    return Array.from({ length: all.get_n_items() }, (_, index) => all.get_item(index))
      .filter(one => one instanceof Gtk.EventControllerKey && one.propagation_phase === Gtk.PropagationPhase.CAPTURE)
      .some(one => one.emit('key-pressed', 0, number + 8, 0));
  },
  close: () => void there().window.close(),
  show: () => there().show(),
  act: ({ name, what = null }) =>
    void app.activate_action(name, what && new GLib.Variant('(ss)', [what[0], JSON.stringify(what[1])])),
  /** The window's picture. */
  shot: ({ file }) => {
    const { window } = there();
    const paintable = new Gtk.WidgetPaintable({ widget: window });
    const snapshot = new Gtk.Snapshot();

    paintable.snapshot(snapshot, window.get_width(), window.get_height());
    const node = snapshot.to_node(); // none before its first frame

    return !!node && window.get_renderer().render_texture(node, null).save_to_png(file);
  },
  /** Whether the menu's *Start at login* is ticked; null when it cannot be. */
  login: () => (app.get_action_enabled('login') ? app.get_action_state('login').get_boolean() : null),
  quit: () => void app.quit(),
};

async function hear() {
  const lines = new Gio.DataInputStream({ base_stream: new GioUnix.InputStream({ fd: 0 }) });

  for (;;) {
    const [line] = await lines.read_line_async(GLib.PRIORITY_DEFAULT, null);

    if (line === null) return app.quit(); // whoever drove it is gone
    const { id, ask, ...given } = JSON.parse(line);

    try {
      print(JSON.stringify({ id, value: (await asks[ask](given)) ?? null }));
    } catch (error) {
      print(JSON.stringify({ id, error: String(error.message || error) }));
    }
  }
}

app.connect_after('activate', () => print(JSON.stringify({ up: true })));
void hear();
await run();
