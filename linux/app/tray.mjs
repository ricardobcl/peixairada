// The fish in the tray, its menu, and the count on the dock's icon.
//
// A tray is a StatusNotifierItem (https://specifications.freedesktop.org/status-notifier-item-spec/latest/) with a menu of
// com.canonical.dbusmenu's: KDE and others show one as they come, GNOME by its AppIndicator extension. The count is
// com.canonical.Unity.LauncherEntry's, which Dash to Dock, Ubuntu's dock and KDE's task bar read.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { cut, waited, wantsSaid } from './rules.mjs';
import { log } from './server.mjs';

const WATCHER = 'org.kde.StatusNotifierWatcher';
const ITEM_PATH = '/StatusNotifierItem';
const MENU_PATH = '/StatusNotifierItem/Menu';
const BADGE_PATH = '/net/peixairada/Board';

const ITEM = `<node><interface name="org.kde.StatusNotifierItem">
  <property name="Category" type="s" access="read"/><property name="Id" type="s" access="read"/>
  <property name="Title" type="s" access="read"/><property name="Status" type="s" access="read"/>
  <property name="IconName" type="s" access="read"/><property name="IconThemePath" type="s" access="read"/>
  <property name="ToolTip" type="(sa(iiay)ss)" access="read"/>
  <property name="ItemIsMenu" type="b" access="read"/><property name="Menu" type="o" access="read"/>
  <property name="XAyatanaLabel" type="s" access="read"/><property name="XAyatanaLabelGuide" type="s" access="read"/>
  <method name="Activate"><arg type="i" direction="in"/><arg type="i" direction="in"/></method>
  <method name="SecondaryActivate"><arg type="i" direction="in"/><arg type="i" direction="in"/></method>
  <method name="ContextMenu"><arg type="i" direction="in"/><arg type="i" direction="in"/></method>
  <method name="Scroll"><arg type="i" direction="in"/><arg type="s" direction="in"/></method>
  <method name="ProvideXdgActivationToken"><arg type="s" direction="in"/></method>
  <signal name="NewIcon"/><signal name="NewToolTip"/><signal name="NewStatus"><arg type="s"/></signal>
  <signal name="XAyatanaNewLabel"><arg type="s"/><arg type="s"/></signal>
</interface></node>`;

const MENU = `<node><interface name="com.canonical.dbusmenu">
  <property name="Version" type="u" access="read"/><property name="Status" type="s" access="read"/>
  <property name="TextDirection" type="s" access="read"/><property name="IconThemePath" type="as" access="read"/>
  <method name="GetLayout"><arg type="i" direction="in"/><arg type="i" direction="in"/><arg type="as" direction="in"/>
    <arg type="u" direction="out"/><arg type="(ia{sv}av)" direction="out"/></method>
  <method name="GetGroupProperties"><arg type="ai" direction="in"/><arg type="as" direction="in"/>
    <arg type="a(ia{sv})" direction="out"/></method>
  <method name="GetProperty"><arg type="i" direction="in"/><arg type="s" direction="in"/><arg type="v" direction="out"/></method>
  <method name="Event"><arg type="i" direction="in"/><arg type="s" direction="in"/><arg type="v" direction="in"/>
    <arg type="u" direction="in"/></method>
  <method name="EventGroup"><arg type="a(isvu)" direction="in"/><arg type="ai" direction="out"/></method>
  <method name="AboutToShow"><arg type="i" direction="in"/><arg type="b" direction="out"/></method>
  <method name="AboutToShowGroup"><arg type="ai" direction="in"/><arg type="ai" direction="out"/><arg type="ai" direction="out"/></method>
  <signal name="ItemsPropertiesUpdated"><arg type="a(ia{sv})"/><arg type="a(ias)"/></signal>
  <signal name="LayoutUpdated"><arg type="u"/><arg type="i"/></signal>
</interface></node>`;

const text = value => new GLib.Variant('s', value);
const flag = value => new GLib.Variant('b', value);

export class Tray {
  #bus;
  #item;
  #menu;
  #rows = new Map(); // the menu's, by id, in order
  #ids = new Map(); // what a row is → its id, never another's: a row may go while the menu is open
  #revision = 1;
  #token = null;
  #icons;
  #desktop;
  #do;
  #watch;
  there = false; // a tray that shows it
  asks = [];
  replies = 0;
  down = false;

  /** `does`: {open(chat), show(), restart(), quit()}, each given the desktop's leave to raise a window, if it has one. */
  constructor({ bus, icons, desktop, does, changed }) {
    this.#bus = bus;
    this.#icons = icons;
    this.#desktop = desktop;
    this.#do = does;
    this.#item = Gio.DBusExportedObject.wrapJSObject(ITEM, this.#itemObject());
    this.#menu = Gio.DBusExportedObject.wrapJSObject(MENU, this.#menuObject());
    this.#item.export(bus, ITEM_PATH);
    this.#menu.export(bus, MENU_PATH);
    this.#build();

    const gone = () => {
      if (!this.there) return;
      this.there = false;
      changed();
    };

    // one that comes later, or comes back after GNOME's extensions were reloaded, is told again
    this.#watch = Gio.bus_watch_name_on_connection(
      bus,
      WATCHER,
      Gio.BusNameWatcherFlags.NONE,
      () => {
        bus.call(
          WATCHER,
          '/StatusNotifierWatcher',
          WATCHER,
          'RegisterStatusNotifierItem',
          new GLib.Variant('(s)', [ITEM_PATH]),
          null,
          Gio.DBusCallFlags.NONE,
          -1,
          null,
          (_, result) => {
            try {
              bus.call_finish(result);
              this.there = true;
              changed();
            } catch (error) {
              log(`tray: ${error.message}`);
              gone();
            }
          },
        );
      },
      gone,
    );
  }

  #leave() {
    const token = this.#token;

    this.#token = null;
    return token;
  }

  // named apart from the launcher's icon: KDE takes `peixairada-quiet-symbolic` for `peixairada` once that is installed
  #icon() {
    if (this.down) return 'peixtray-down-symbolic';
    return this.asks.length + this.replies ? 'peixtray-wants-symbolic' : 'peixtray-quiet-symbolic';
  }

  #label() {
    return this.asks.length && !this.down ? String(this.asks.length) : '';
  }

  #itemObject() {
    const tray = this;

    return {
      Category: 'ApplicationStatus',
      Id: 'peixairada',
      Title: 'peixAIrada',
      Status: 'Active',
      ItemIsMenu: false,
      Menu: MENU_PATH,
      XAyatanaLabelGuide: '99',
      get IconName() {
        return tray.#icon();
      },
      IconThemePath: this.#icons,
      get ToolTip() {
        return ['', [], 'peixAIrada', wantsSaid(tray.asks.length, tray.replies, tray.down)];
      },
      get XAyatanaLabel() {
        return tray.#label();
      },
      Activate: () => tray.#do.show(tray.#leave()),
      SecondaryActivate: () => tray.#do.show(tray.#leave()),
      ContextMenu() {}, // the menu is the desktop's to draw
      Scroll() {},
      ProvideXdgActivationToken(token) {
        tray.#token = token;
      },
    };
  }

  /** The chats asking you, the longest wait first as the page sorts them; the server gone, what brings it back. */
  #build() {
    const now = Date.now();
    const plain = (label, act = null, is = label) => ({ label, act, is });

    const rows = [
      ...(this.down
        ? [plain('The server isn’t answering'), plain('Restart the server', () => this.#do.restart()), null]
        : this.asks.length
          ? [
              plain(`Asking you · ${this.asks.length}`, null, 'asking'),
              ...this.asks.map(({ id, title, project, since }) =>
                plain(
                  [cut(title || 'A chat', 58), project, waited(since, now)].filter(Boolean).join('  ·  '),
                  leave => this.#do.open(id, leave),
                  `chat ${id}`,
                ),
              ),
              null,
            ]
          : []),
      plain('Show the board', leave => this.#do.show(leave)),
      plain('Quit', () => this.#do.quit()),
    ];

    this.#rows = new Map(rows.map(row => [this.#idOf(row?.is ?? 'line'), row]));
  }

  #idOf(is) {
    if (!this.#ids.has(is)) this.#ids.set(is, this.#ids.size + 1);
    return this.#ids.get(is);
  }

  #props(id) {
    if (id === 0) return { 'children-display': text('submenu') };

    const row = this.#rows.get(id);

    if (row === undefined) return {};
    if (row === null) return { type: text('separator') };
    return { label: text(row.label.replaceAll('_', '__')), enabled: flag(!!row.act) }; // one underscore marks a key
  }

  #press(id, event) {
    if (event !== 'clicked') return;
    this.#rows.get(id)?.act?.(this.#leave());
  }

  #menuObject() {
    const tray = this;
    const ids = asked => (asked.length ? asked : [0, ...tray.#rows.keys()]);

    return {
      Version: 3,
      Status: 'normal',
      TextDirection: 'ltr',
      IconThemePath: [],
      GetLayoutAsync([parent, depth], invocation) {
        const children =
          parent === 0 && depth !== 0
            ? [...tray.#rows.keys()].map(id => new GLib.Variant('(ia{sv}av)', [id, tray.#props(id), []]))
            : [];

        invocation.return_value(
          new GLib.Variant('(u(ia{sv}av))', [tray.#revision, [parent, tray.#props(parent), children]]),
        );
      },
      GetGroupProperties: asked => ids(asked).map(id => [id, tray.#props(id)]),
      GetProperty: (id, name) => tray.#props(id)[name] ?? text(''),
      Event: (id, event) => tray.#press(id, event),
      EventGroup(events) {
        for (const [id, event] of events) tray.#press(id, event);
        return [];
      },
      AboutToShow() {
        tray.#rebuilt(); // "waited 12 min" is right whenever you look
        return true;
      },
      AboutToShowGroup(asked) {
        tray.#rebuilt();
        return [asked, []];
      },
    };
  }

  #rebuilt() {
    this.#build();
    this.#revision++;
    this.#menu.emit_signal('LayoutUpdated', new GLib.Variant('(ui)', [this.#revision, 0]));
  }

  /** What wants you, or whether the server is gone. */
  say({ asks = this.asks, replies = this.replies, down = this.down }) {
    const key = JSON.stringify([asks, replies, down]);

    if (key === this.said) return;
    this.said = key;
    Object.assign(this, { asks, replies, down });
    this.#rebuilt();
    this.#item.emit_signal('NewIcon', null);
    this.#item.emit_signal('NewToolTip', null);
    this.#item.emit_signal('XAyatanaNewLabel', new GLib.Variant('(ss)', [this.#label(), '99']));
    this.#badge(down ? 0 : asks.length + replies);
  }

  #badge(count) {
    this.#bus.emit_signal(
      null,
      BADGE_PATH,
      'com.canonical.Unity.LauncherEntry',
      'Update',
      new GLib.Variant('(sa{sv})', [
        `application://${this.#desktop}`,
        { count: new GLib.Variant('x', count), 'count-visible': flag(count > 0) },
      ]),
    );
  }

  end() {
    this.#badge(0);
    Gio.bus_unwatch_name(this.#watch);
    this.#item.unexport();
    this.#menu.unexport();
  }
}
