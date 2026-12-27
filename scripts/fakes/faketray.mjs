// A desktop's tray and its notifications, for scripts/app.mjs, on the check's own bus: what a program puts there is said,
// a line of JSON each way, and a press is made when asked. gjs runs it.
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix?version=2.0';
import GLib from 'gi://GLib';

const WATCHER = `<node><interface name="org.kde.StatusNotifierWatcher">
  <method name="RegisterStatusNotifierItem"><arg type="s" direction="in"/></method>
  <property name="IsStatusNotifierHostRegistered" type="b" access="read"/>
</interface></node>`;

const NOTES = `<node><interface name="org.gtk.Notifications">
  <method name="AddNotification"><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="a{sv}" direction="in"/></method>
  <method name="RemoveNotification"><arg type="s" direction="in"/><arg type="s" direction="in"/></method>
</interface></node>`;

const FREE_NOTES = `<node><interface name="org.freedesktop.Notifications">
  <method name="GetCapabilities"><arg type="as" direction="out"/></method>
  <method name="GetServerInformation"><arg type="s" direction="out"/><arg type="s" direction="out"/><arg type="s" direction="out"/><arg type="s" direction="out"/></method>
  <method name="Notify"><arg type="s" direction="in"/><arg type="u" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/>
    <arg type="s" direction="in"/><arg type="as" direction="in"/><arg type="a{sv}" direction="in"/><arg type="i" direction="in"/><arg type="u" direction="out"/></method>
  <method name="CloseNotification"><arg type="u" direction="in"/></method>
  <signal name="ActionInvoked"><arg type="u"/><arg type="s"/></signal>
</interface></node>`;

const loop = new GLib.MainLoop(null, false);
const bus = Gio.bus_get_sync(Gio.BusType.SESSION, null);
const notes = new Map();
let item = null;
let badge = 0;
let watching = 0;

Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async', 'read_line_finish_utf8');
Gio._promisify(Gio.DBusConnection.prototype, 'call', 'call_finish');

const watcher = Gio.DBusExportedObject.wrapJSObject(WATCHER, {
  IsStatusNotifierHostRegistered: true,
  RegisterStatusNotifierItemAsync([path], invocation) {
    item = { name: invocation.get_sender(), path };
    invocation.return_value(null);
  },
});

const desk = Gio.DBusExportedObject.wrapJSObject(NOTES, {
  AddNotification: (from, id, note) => void notes.set(id, { from, ...note }),
  RemoveNotification: (_, id) => void notes.delete(id),
});

// as KDE takes them: by number, the body markup
const free = Gio.DBusExportedObject.wrapJSObject(FREE_NOTES, {
  GetCapabilities: () => ['actions', 'body', 'body-markup'],
  GetServerInformation: () => ['fake', 'peixairada', '1', '1.2'],
  Notify(from, _, icon, title, body, actions) {
    const id = notes.size + 1;

    notes.set(id, { from, title, body, actions });
    return id;
  },
  CloseNotification: id => void notes.delete(id),
});

const call = async (path, from, method, args, answer = null) =>
  (await bus.call(item.name, path, from, method, args, answer, Gio.DBusCallFlags.NONE, 5000, null))?.recursiveUnpack();

const MENU = 'com.canonical.dbusmenu';

const menu = async () => {
  await call(`${item.path}/Menu`, MENU, 'AboutToShow', new GLib.Variant('(i)', [0]));

  const [, [, , rows]] = await call(`${item.path}/Menu`, MENU, 'GetLayout', new GLib.Variant('(iias)', [0, -1, []]));

  return rows.map(([id, props]) => ({ id, ...props }));
};

const asks = {
  item: async () =>
    item &&
    (
      await call(
        item.path,
        'org.freedesktop.DBus.Properties',
        'GetAll',
        new GLib.Variant('(s)', ['org.kde.StatusNotifierItem']),
      )
    )[0],
  menu,
  /** By its words, or by a number it had. */
  press: async ({ label, row: id = null }) => {
    const row = id === null ? (await menu()).find(one => one.label?.includes(label)) : { id };

    if (!row) throw new Error(`no row says ${label}`);

    await call(
      `${item.path}/Menu`,
      MENU,
      'Event',
      new GLib.Variant('(isvu)', [row.id, 'clicked', new GLib.Variant('s', ''), 0]),
    );

    return row.label;
  },
  badge: () => badge,
  notes: () =>
    [...notes].map(([id, note]) => ({
      id,
      ...JSON.parse(JSON.stringify(note, (_, value) => value?.recursiveUnpack?.() ?? value)),
    })),
  clear: () => void notes.clear(),
  /** Alerts as KDE has them, not as GNOME: before the first is shown. */
  kde: () => {
    Gio.bus_unown_name(gtk);
    own('org.freedesktop.Notifications');
  },
  /** A press on one of KDE's, by what the button says; none, on the alert itself. */
  answer: ({ note, label = null }) => {
    const { actions } = notes.get(note);

    free.emit_signal(
      'ActionInvoked',
      new GLib.Variant('(us)', [note, label ? actions[actions.indexOf(label) - 1] : 'default']),
    );
  },
  /** The tray gone, or back. */
  tray: ({ on }) => {
    if (watching) Gio.bus_unown_name(watching);
    watching = on ? own('org.kde.StatusNotifierWatcher') : 0;
  },
};

const own = name => Gio.bus_own_name_on_connection(bus, name, Gio.BusNameOwnerFlags.NONE, null, null);

watcher.export(bus, '/StatusNotifierWatcher');
desk.export(bus, '/org/gtk/Notifications');
free.export(bus, '/org/freedesktop/Notifications');

bus.signal_subscribe(
  null,
  'com.canonical.Unity.LauncherEntry',
  'Update',
  null,
  null,
  Gio.DBusSignalFlags.NONE,
  (...given) => {
    badge = Number(given[5].recursiveUnpack()[1].count);
  },
);

const gtk = own('org.gtk.Notifications');

watching = own('org.kde.StatusNotifierWatcher');

(async () => {
  const lines = new Gio.DataInputStream({ base_stream: new GioUnix.InputStream({ fd: 0 }) });

  print(JSON.stringify({ up: true }));

  for (;;) {
    const [line] = await lines.read_line_async(GLib.PRIORITY_DEFAULT, null);

    if (line === null) return loop.quit();
    const { id, ask, ...given } = JSON.parse(line);

    try {
      print(JSON.stringify({ id, value: (await asks[ask](given)) ?? null }));
    } catch (error) {
      print(JSON.stringify({ id, error: String(error.message || error) }));
    }
  }
})();

loop.run();
