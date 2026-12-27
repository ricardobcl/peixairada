// The board in a window of its own on a GNOME desktop: GTK, libadwaita and WebKitGTK, by gjs, run from the checkout with
// nothing to build. What the Mac app is (mac/Sources), on the same page and the same bridge.
//   gjs -m linux/app/main.mjs      (scripts/service.sh app; the launcher runs it)
// server.mjs finds and proves the server; board.mjs is the board's view; pane.mjs the pages beside a chat; tray.mjs the
// tray and the dock's count; alerts.mjs the notifications; rules.mjs what they decide. The window closed, it stays in the
// tray, where there is one. PORT as the server's; PEIX_START=tray begins there, as at login (login.mjs); PEIX_INSPECT=1
// for WebKit's inspector.
import Adw from 'gi://Adw?version=1';
import GLib from 'gi://GLib';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';
import WebKit from 'gi://WebKit?version=6.0';
import { Alerts } from './alerts.mjs';
import { Board } from './board.mjs';
import { Login } from './login.mjs';
import { Pane } from './pane.mjs';
import { codeOf, cut, forwarded, mayHandOn, notDone, typedAt } from './rules.mjs';
import { PORT, log, probe, service, sleep, stateDir, waitUp } from './server.mjs';
import { Tray } from './tray.mjs';
import { openOutside, parsed } from './web.mjs';

const ID = 'net.peixairada.Board'; // its launcher's name too, by which the desktop knows the window
const HERE = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const KEPT = GLib.build_filenamev([stateDir, 'window.json']);
const LOOK_EVERY_S = 5;
const TRAY_WAIT_MS = 15_000; // a desktop still coming up may show its tray late
const SLOW_TRIES = 6; // of two seconds each, when it takes the call and says nothing
const RESTART_TRIES = 40;
const PRESS_TRIES = 12;
const GONE_AGAIN_MS = 60_000; // a page that ends twice in it is not loaded a third time by itself

const TROUBLE = {
  silent: ['The board isn’t answering', 'Its server is not running, or is still starting.'],
  slow: ['The board is slow to answer', 'Its server is there, and busy. The board is shown as soon as it answers.'],
  stranger: [
    'That is not your board',
    `Something else answers on port ${PORT}, and could not prove it holds your board’s key. It was given nothing.`,
  ],
  gone: ['The page ended', 'Its process ran out of memory, or crashed.'],
};

/** The window's size as it was, and the board's own dark or light. */
function kept() {
  try {
    return JSON.parse(new TextDecoder().decode(GLib.file_get_contents(KEPT)[1])) || {};
  } catch {
    return {}; // the first time, or a file that is no more JSON: the defaults
  }
}

class App {
  #zoom = 1;
  #live = { tiles: false, arrows: false, choices: 0 };
  #had = { asks: new Set(), replies: new Set(), muted: new Set() }; // what the page said last of its chats
  #wanted = ''; // the chat to open once the board is there
  #starting = null;
  #goneAt = -Infinity;
  #gaveUp = false;

  constructor(app) {
    this.app = app;
    this.kept = kept();
    this.look(this.kept.dark);
    this.window = this.#build();

    // a file's name and a site's are words, never markup
    const toasted = (title, more = {}) => new Adw.Toast({ title, use_markup: false, ...more });

    const downloaded = (what, name, more) => {
      if (what === 'refused') {
        return this.toasts.add_toast(toasted(`A file from ${cut(name, 60)}, not asked for, was not saved`));
      }

      if (what === 'failed') return this.toasts.add_toast(toasted(`${cut(name, 60)} was not saved: ${more}`));
      const toast = toasted(`Downloaded ${name}`, { button_label: 'Show' });

      toast.connect('button-clicked', () =>
        new Gtk.FileLauncher({ file: Gio.File.new_for_path(more) }).open_containing_folder(this.window, null, null),
      );

      this.toasts.add_toast(toast);
    };

    this.board = new Board({
      window: this.window,
      heard: message => this.#heard(message),
      trouble: why => this.#trouble(why),
      up: () => this.#up(),
      kept: () => this.toasts.add_toast(toasted('The board’s server isn’t answering: not loaded again')),
      downloaded,
    });

    this.overlay.child = this.board.view;

    this.pane = new Pane({
      window: this.window,
      overlay: this.overlay,
      board: this.board,
      downloaded,
      tell: words => this.toasts.add_toast(toasted(words, { timeout: 3 })),
    });

    this.alerts = new Alerts(app, (what, alert) => this.#pressed(what, alert));

    this.tray = new Tray({
      bus: app.get_dbus_connection(),
      icons: GLib.build_filenamev([HERE, 'icons']),
      desktop: `${ID}.desktop`,
      does: {
        open: (chat, leave) => this.open(chat, leave),
        show: leave => this.show(leave),
        restart: () => void this.restart(),
        quit: () => app.quit(),
      },
      changed: () => {
        this.window.hide_on_close = this.tray.there;
        if (!this.tray.there && !this.window.visible) this.show(); // never out of reach
      },
    });

    this.#keys();
    this.#drops();

    GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, LOOK_EVERY_S, () => {
      void this.#look();
      return GLib.SOURCE_CONTINUE;
    });

    void this.start();
  }

  #build() {
    const menu = new Gio.Menu();
    const about = new Gio.Menu();

    menu.append('Reload the board', 'app.reload');
    menu.append('Open in the browser', 'app.browser');
    menu.append('Restart the server', 'app.restart');
    about.append('Start at login', 'app.login');
    about.append('Quit', 'app.quit');
    menu.append_section(null, about);

    this.title = new Adw.WindowTitle({ title: 'peixAIrada' });
    this.overlay = new Gtk.Overlay();
    this.why = new Adw.StatusPage({ icon_name: 'peixtray-down-symbolic' });

    const again = new Gtk.Button({
      label: 'Try again',
      halign: Gtk.Align.CENTER,
      css_classes: ['pill', 'suggested-action'],
    });

    again.connect('clicked', () => void (this.silent ? this.restart() : this.start()));
    this.why.child = this.again = again;

    const waits = new Adw.StatusPage({ title: 'Starting the board' });

    // libadwaita's from 1.6 on: Ubuntu 24.04 has 1.5
    waits.child = Adw.Spinner
      ? new Adw.Spinner({ height_request: 32 })
      : new Gtk.Spinner({ height_request: 32, spinning: true });

    this.stack = new Gtk.Stack({ transition_type: Gtk.StackTransitionType.CROSSFADE });
    this.stack.add_named(waits, 'waits');
    this.stack.add_named(this.why, 'why');
    this.stack.add_named(this.overlay, 'board');

    this.head = new Adw.HeaderBar({ title_widget: this.title });

    this.head.pack_end(
      new Gtk.MenuButton({
        icon_name: 'open-menu-symbolic',
        menu_model: menu,
        tooltip_text: 'Main menu',
        primary: true,
      }),
    );

    const frame = new Adw.ToolbarView({ content: this.stack });

    frame.add_top_bar(this.head);
    this.toasts = new Adw.ToastOverlay({ child: frame });

    const window = new Adw.ApplicationWindow({
      application: this.app,
      title: 'peixAIrada',
      icon_name: 'peixairada',
      content: this.toasts,
      default_width: this.kept.width || 1280,
      default_height: this.kept.height || 860,
      width_request: 480,
      height_request: 360,
    });

    if (this.kept.maximized) window.maximize();
    window.connect('close-request', () => this.#keep());
    window.connect('notify::is-active', () => void this.board.say('peixFront', window.is_active));
    window.connect('notify::fullscreened', () => (frame.reveal_top_bars = !window.fullscreened));
    return window;
  }

  #keep() {
    const [width, height] = this.window.get_default_size();
    const { dark } = this.kept;

    try {
      GLib.mkdir_with_parents(stateDir, 0o700);
      GLib.file_set_contents(KEPT, JSON.stringify({ width, height, maximized: this.window.maximized, dark }));
    } catch (error) {
      log(`the window's size is not kept: ${error.message}`);
    }

    return false;
  }

  /** The board's dark or light, whatever the desktop shows; undefined or null: the desktop's. */
  look(dark) {
    const { DEFAULT, FORCE_DARK, FORCE_LIGHT } = Adw.ColorScheme;

    Adw.StyleManager.get_default().color_scheme = dark === true ? FORCE_DARK : dark === false ? FORCE_LIGHT : DEFAULT;
    this.kept.dark = typeof dark === 'boolean' ? dark : undefined;
  }

  // ---- the server ----

  /** The board there, the service started for it if nothing answers. One at a time. */
  start() {
    this.#gaveUp = false;

    return (this.#starting ||= (async () => {
      this.stack.visible_child_name = 'waits';

      let answer = await probe();

      if (answer === 'slow') answer = await waitUp(SLOW_TRIES); // there already: a second one would find the port taken

      if (answer === 'silent') {
        const why = await service('start');

        if (why) log(`the service: ${why}`);
        answer = await waitUp(why ? 4 : 40);
      }

      if (answer === 'ours') this.board.load(this.#wanted);
      else this.#trouble(answer);
    })().finally(() => {
      this.#starting = null;
    }));
  }

  /** The page stays where it is shown: it finds the new server by itself, with your words and its place in it. */
  async restart() {
    if (!this.board.shown) this.stack.visible_child_name = 'waits';

    const why = await service('restart');

    if (why) log(`the service: ${why}`);
    if (!this.board.shown) return this.start();

    const answer = await waitUp(RESTART_TRIES);

    this.tray.say({ down: answer === 'silent' || answer === 'stranger' });
    if (answer === 'stranger') this.board.lost(answer);
  }

  #up() {
    this.stack.visible_child_name = 'board';
    this.#gaveUp = false;
    this.tray.say({ down: false });
    if (this.#wanted) this.board.open(this.#wanted);
    this.#wanted = '';
    this.board.view.zoom_level = this.#zoom;
    void this.board.say('peixFront', this.window.is_active);
    this.pane.takeKeys();
  }

  #trouble(why) {
    const [title, description] = TROUBLE[why];

    Object.assign(this.why, { title, description });
    this.silent = why === 'silent';
    this.again.label = this.silent ? 'Restart the server' : 'Try again';
    this.stack.visible_child_name = 'why';
    this.tray?.say({ down: why === 'silent' || why === 'stranger' });
    if (why !== 'gone') return;

    const now = Date.now();

    this.#gaveUp = now - this.#goneAt < GONE_AGAIN_MS;
    this.#goneAt = now;
    if (!this.#gaveUp) this.board.load(this.#wanted);
  }

  /** Every few seconds: a server gone is said in the tray, and a board that could not be shown is, once it answers. */
  async #look() {
    if (this.#starting) return;

    const answer = await probe();

    if (this.#starting) return;
    this.tray.say({ down: answer === 'silent' || answer === 'stranger' });
    if (answer !== 'ours' || this.#gaveUp || this.board.shown || this.board.view.is_loading) return;
    this.board.load(this.#wanted);
  }

  // ---- in front ----

  show(leave = null) {
    if (leave) this.window.set_startup_id(leave); // the desktop's leave to raise it
    this.window.present();
  }

  /** Begun in the tray, as at login; with none to be in, the window is shown after all. */
  async wait() {
    await sleep(TRAY_WAIT_MS);
    if (!this.tray.there && !this.window.visible) this.show();
  }

  open(chat, leave = null) {
    if (this.board.shown) this.board.open(chat);
    else this.#wanted = chat;
    this.show(leave);
  }

  // ---- what the page says ----

  #heard(message) {
    const { type } = message;

    const one = {
      state: () => this.#wants(message),
      alert: () => this.#alert(message),
      pane: () => this.pane.place(message, this.#zoom),
      nav: () => this.pane.nav(message.what, message.key, message.url),
      pageCookies: () => void this.pane.cookies(message),
      chat: () => this.#named(message),
      zoom: () => {
        this.#zoom = Math.min(2, Math.max(0.5, Number(message.value) || 1));
        this.board.view.zoom_level = this.#zoom;
      },
      tiles: () => Object.assign(this.#live, { tiles: !!message.on, arrows: !!message.arrows }),
      choices: () => (this.#live.choices = Number(message.count) || 0),
      focus: () => this.board.view.grab_focus(),
      appearance: () => {
        this.look(message.dark);
        this.#keep();
      },
      key: () => this.board.load(),
      details: () =>
        void this.board.say('peixDetails', {
          app: `linux/app, GTK ${[Gtk.get_major_version(), Gtk.get_minor_version(), Gtk.get_micro_version()].join('.')}, WebKitGTK ${[WebKit.get_major_version(), WebKit.get_minor_version(), WebKit.get_micro_version()].join('.')}`,
          desktop: `${GLib.getenv('XDG_CURRENT_DESKTOP') || '?'}, ${GLib.getenv('XDG_SESSION_TYPE') || '?'}`,
          window: `${this.window.is_fullscreen() ? 'full screen' : this.window.is_maximized() ? 'maximized' : 'a normal window'}, ${this.window.get_width()}×${this.window.get_height()}, zoom ${this.#zoom}`,
        }),
      external: () => {
        if (mayHandOn(parsed(message.url), { board: true })) openOutside(message.url, this.window);
        else log(`open: ${parsed(message.url)?.scheme}: refused`);
      },
      chooseFolder: () => this.#folder(message.dir),
    }[type];

    one?.(); // the rest is a Mac's: its lights, its trackpad, its full screens
  }

  #wants({ needs, replied, mutes }) {
    const list = Array.isArray(needs) ? needs : [];
    const ids = given => new Set((Array.isArray(given) ? given : []).map(one => String(one?.id ?? one)));
    const [asks, replies, muted] = [ids(needs), ids(replied), ids(mutes)];
    const had = this.#had;
    const left = (from, now) => [...from].filter(id => !now.has(id)); // Set's own is newer than some gjs

    this.alerts.takeBack({
      read: new Set([...left(had.replies, replies), ...left(asks, had.asks)]),
      answered: new Set(left(had.asks, asks)),
      muted: new Set(left(muted, had.muted)),
    });

    this.#had = { asks, replies, muted };

    this.tray.say({
      asks: list.map(({ id, title, project, since }) => ({
        id: String(id),
        title: String(title || ''),
        project: String(project || ''),
        since,
      })),
      replies: replies.size,
    });
  }

  #alert(alert) {
    // a chat's reply is on its card there; a plugin's words (`front`) are nowhere else
    if ((this.window.is_active && !alert.front) || alert.quiet || alert.serverNotify) return;
    this.alerts.show(alert);
  }

  #named({ title, project }) {
    this.title.title = title || 'peixAIrada';
    this.title.subtitle = title ? project || '' : '';
    this.window.title = [project, title].filter(Boolean).join(' · ') || 'peixAIrada';
  }

  /** A press on an alert, or on one of its buttons. */
  #pressed(what, { kind, sessionId, hash, at }) {
    const say = (...words) => void this.board.say(...words);

    /** Told to the page, which says itself what a chat would not take; the window says it when there was no page, or no
     *  server for it: the page would say that where nobody looks. One restarting is waited for. */
    const tell = async (...words) => {
      if ((await waitUp(PRESS_TRIES)) === 'ours' && (await this.board.tell(...words))) return;
      log(`an alert's ${what.replace(/:.*/, '')}: the board was not there`);
      const snippet = 'The board was not there to do it. Press this to open the chat.';

      this.alerts.show({ kind: 'unsent', heading: notDone(what), snippet, sessionId, hash });
    };

    if (what.startsWith('act:')) return void tell('peixPluginAct', hash, what.slice(4), sessionId);
    if (what === 'yes') return void tell('peixYes', sessionId, at);
    if (what === 'done') return void tell('peixDone', sessionId);
    if (what === 'mute') return void tell('peixMute', sessionId);
    if (what === 'snooze') return void tell('peixSnooze', sessionId);
    if (what === 'lunch-going' || what === 'lunch-snooze') return void tell('peixLunch', what.slice(6));
    this.show();
    if (kind === 'lunch') return say('peixLunch', 'menus');
    if (kind === 'loop' && !sessionId) return say('peixLoop', hash);

    if (kind === 'plugin') {
      return void this.board.say('peixPluginOpen', hash, sessionId).then(done => {
        if (done !== true && sessionId) this.open(sessionId);
      });
    }

    if (sessionId) this.open(hash || sessionId);
  }

  #folder(dir) {
    const start = String(dir || '').replace(/^~(?=\/|$)/, GLib.get_home_dir());

    const dialog = new Gtk.FileDialog({
      title: 'The folder your git checkouts sit in',
      accept_label: 'Use This Folder',
    });

    if (start.startsWith('/')) dialog.initial_folder = Gio.File.new_for_path(start);

    dialog.select_folder(this.window, null, (_, result) => {
      let path = null;

      try {
        path = dialog.select_folder_finish(result)?.get_path() ?? null;
      } catch {
        // dismissed: the page is told there is none
      }

      void this.board.say('peixFolder', path);
    });
  }

  // ---- keys and drops ----

  /** A page beside the chat has the keyboard: the board's keys are taken from it, and handed on. */
  #keys() {
    const keys = new Gtk.EventControllerKey({ propagation_phase: Gtk.PropagationPhase.CAPTURE });
    let down = null; // a key held is one press, but the arrows walk on

    keys.connect('key-pressed', (_, value, keycode, state) => {
      const code = codeOf(keycode);
      const has = mask => !!(state & mask);
      const { CONTROL_MASK, ALT_MASK, SHIFT_MASK, SUPER_MASK } = Gdk.ModifierType;

      const press = {
        ctrl: has(CONTROL_MASK),
        alt: has(ALT_MASK),
        shift: has(SHIFT_MASK),
        meta: has(SUPER_MASK),
        key: String.fromCodePoint(Gdk.keyval_to_unicode(value)),
        code,
      };

      const plain = !press.ctrl && !press.alt && !press.shift && !press.meta;

      if (!code) return false;

      if (this.pane.full && plain && ['Escape', 'F11'].includes(code)) {
        this.pane.endFull();
        return true;
      }

      if (code === 'F11' && plain) {
        this.window.fullscreened = !this.window.fullscreened;
        return true;
      }

      const key = this.pane.held();

      if (!key) return false;

      if (code === 'Escape' && plain) {
        void this.board.say('peixKey', 'Escape');
        return true;
      }

      const editor = key.startsWith('ide:');
      const typed = typedAt(press);

      if (!editor && ((code === 'F5' && plain) || (typed === 'KeyR' && press.ctrl && !press.alt && !press.shift))) {
        this.pane.nav('reload', key);
        return true;
      }

      const plainCtrl = press.ctrl && !press.alt && !press.meta;

      // a browser's own key for it, and the board's
      if (!editor && plainCtrl && typed === 'KeyF') {
        void this.pane.lookFor(key);
        return true;
      }

      if (!editor && plainCtrl && typed === 'KeyG' && this.pane.find.key) {
        this.pane.find.step(press.shift ? -1 : 1);
        return true;
      }

      const hot = forwarded(press, { editor, ...this.#live });

      if (!hot) return false;
      if (down !== keycode || hot[0].startsWith('Arrow')) void this.board.say('peixKey', ...hot);
      down = keycode;
      return true;
    });

    keys.connect('key-released', () => (down = null));
    this.window.add_controller(keys);
  }

  /** Files dropped on the board: a page only ever gets their bytes, and Claude wants their paths. */
  #drops() {
    const drop = new Gtk.DropTarget({
      actions: Gdk.DragAction.COPY,
      formats: Gdk.ContentFormats.new_for_gtype(Gdk.FileList.$gtype),
      propagation_phase: Gtk.PropagationPhase.CAPTURE,
    });

    drop.connect('enter', () => {
      void this.board.say('peixDragging', true);
      return Gdk.DragAction.COPY;
    });

    drop.connect('leave', () => void this.board.say('peixDragging', false));

    drop.connect('drop', (_, list) => {
      const paths = list.get_files().flatMap(file => file.get_path() ?? []);

      void this.board.say('peixDragging', false);
      if (paths.length) void this.board.say('peixDrop', paths);
      return paths.length > 0;
    });

    this.board.view.add_controller(drop);
  }

  end() {
    this.#keep();
    this.alerts.end();
    this.tray.end();
  }
}

/** The program: `run()` until it ends. `there()`: its window's parts, once it has one, for scripts/app-probe.mjs. */
export function program() {
  GLib.set_application_name('peixAIrada'); // on an alert where the desktop goes by it; it is gjs's else

  const app = new Adw.Application({ application_id: ID });
  let board = null;

  const action = (name, does, keys = []) => {
    const made = new Gio.SimpleAction({ name });

    made.connect('activate', does);
    app.add_action(made);
    if (keys.length) app.set_accels_for_action(`app.${name}`, keys);
  };

  app.connect('startup', () => {
    const look = Gtk.Settings.get_default();

    // a desktop that says no size for text: WebKit would divide by it, and show pages with nothing on them
    if (look.gtk_xft_dpi <= 0) look.gtk_xft_dpi = 96 * 1024;
    Gtk.IconTheme.get_for_display(Gdk.Display.get_default()).add_search_path(GLib.build_filenamev([HERE, 'icons']));
    action('quit', () => app.quit(), ['<Control><Shift>q']);
    action('reload', () => board.board.load());
    action('restart', () => void board.restart());

    const login = new Login(ID);
    const atLogin = Gio.SimpleAction.new_stateful('login', null, GLib.Variant.new_boolean(login.on));

    atLogin.enabled = login.can;

    atLogin.connect('change-state', (_, wanted) => {
      try {
        login.set(wanted.get_boolean());
      } catch (error) {
        log(`at login: ${error.message}`);
      }

      atLogin.set_state(GLib.Variant.new_boolean(login.on)); // as it is, whatever was asked
    });

    app.add_action(atLogin);

    action('browser', () => {
      // the server opens it, with a ticket for the key: none goes by here
      const script = GLib.build_filenamev([HERE, '..', '..', 'scripts', 'systemd.sh']);

      Gio.Subprocess.new([script, 'open'], Gio.SubprocessFlags.NONE);
    });
  });

  app.connect('activate', () => {
    const first = !board;

    board ||= new App(app);
    if (first && GLib.getenv('PEIX_START') === 'tray') void board.wait();
    else board.show();
  });

  app.connect('shutdown', () => board?.end());
  return { app, run: () => app.runAsync([]), there: () => board };
}
