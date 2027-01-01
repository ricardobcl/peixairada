// The pages beside a chat: a pull request, a dev server, VS Code Web. The board's page says which are on show and where
// (`pane`), and each is a web view of its own laid over it there. Mac: mac/Sources/Pane.swift, PaneLoads.swift, PaneRoom.swift.
//
// Three kinds of store. The web's, on disk, has your logins and VS Code Web's token. This computer's own pages share
// another, for a cookie has no port. A page opened logged in has one of its own, in memory.
import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject?version=2.0';
import Gtk from 'gi://Gtk?version=4.0';
import Soup from 'gi://Soup?version=3.0';
import WebKit from 'gi://WebKit?version=6.0';
import {
  COOKIES_MAX,
  addressOf,
  cookieOk,
  isAttachment,
  isEditor,
  isLocal,
  isLogged,
  isStray,
  isWeb,
  letGo,
  mayAskOut,
  maySave,
  cut,
} from './rules.mjs';
import { Find } from './find.mjs';
import { log } from './server.mjs';
import { keepDownloads, openOutside, parsed, said, storeAt } from './web.mjs';

/** How long a closed tab's page is kept, for its tab to come back to. */
const CLOSED_S = Number(GLib.getenv('PEIX_CLOSED_S')) || 60;

/** A page's place: as big as the board says, whatever the view in it would like to be. */
const Place = GObject.registerClass(
  class Place extends Gtk.Widget {
    #size = [1, 1];

    constructor(view) {
      super({ halign: Gtk.Align.START, valign: Gtk.Align.START, overflow: Gtk.Overflow.HIDDEN, visible: false });
      this.view = view;
      view.set_parent(this);
    }

    put(left, top, width, height) {
      this.box = { left, top, width, height };
      if (this.halign === Gtk.Align.FILL) return; // all of the window's, till it is let go
      this.margin_start = left;
      this.margin_top = top;
      this.#size = [Math.max(1, width), Math.max(1, height)];
      this.queue_resize();
    }

    /** All of the window, for a page gone full screen, or its box again. */
    fill(on) {
      this.halign = this.valign = on ? Gtk.Align.FILL : Gtk.Align.START;
      this.margin_start = this.margin_top = 0;
      if (!on) this.put(this.box.left, this.box.top, this.box.width, this.box.height);
    }

    vfunc_measure(orientation) {
      const size = this.#size[orientation === Gtk.Orientation.HORIZONTAL ? 0 : 1];

      return [size, size, -1, -1];
    }

    vfunc_size_allocate(width, height, baseline) {
      this.view.measure(Gtk.Orientation.HORIZONTAL, -1); // GTK wants a widget measured before it is given its room
      this.view.allocate(width, height, baseline, null);
    }

    letGo() {
      this.view.unparent();
    }
  },
);

export class Pane {
  #pages = new Map(); // key → {view, place, seen, load}, the least recently shown first
  #stores = new Map(); // a logged-in page's, kept when its view goes
  #opened = new Map(); // an address → the store its opener was in
  #web = null;
  #local = null;
  #kept = [];
  #going = new Map(); // a closed tab's page → the timer it is let go of by
  shown = [];
  focus = null;
  full = null; // the page that has the whole screen: a video's

  constructor({ window, overlay, board, downloaded, tell }) {
    this.window = window;
    this.overlay = overlay;
    this.board = board;

    this.downloads = {
      may: view => this.#maySave(view),
      tell: (what, ...more) => downloaded(what, ...more),
    };

    this.tell = tell;

    this.find = new Find({
      overlay,
      word: text => void board.say('peixFindWord', text),
      shut: () => this.takeKeys(),
    });
  }

  #store(key) {
    const at = parsed(addressOf(key));

    if (isLogged(key)) {
      if (!this.#stores.has(key)) {
        const address = addressOf(key);

        const store = this.#opened.get(address) || keepDownloads(WebKit.NetworkSession.new_ephemeral(), this.downloads);

        this.#opened.delete(address);
        this.#stores.set(key, store);
      }

      return this.#stores.get(key);
    }

    if (!isEditor(key) && isLocal(at)) return (this.#local ||= keepDownloads(storeAt('local'), this.downloads));
    return (this.#web ||= keepDownloads(storeAt('web'), this.downloads));
  }

  /** The page of `key`, made at its first show. */
  #page(key) {
    const had = this.#pages.get(key);

    if (had) {
      this.#pages.delete(key);
      this.#pages.set(key, had); // the last shown is the last to go
      return [had, false];
    }

    const view = new WebKit.WebView({
      network_session: this.#store(key),
      settings: new WebKit.Settings({
        enable_developer_extras: true, // Inspect Element, as in a browser
        enable_webrtc: false, // a page cut off has no other way out, and none here needs it
        enable_back_forward_navigation_gestures: true,
      }),
    });

    const page = { view, place: new Place(view), seen: false, load: null, ours: true, asked: false, pressedAt: 0 };

    this.#pages.set(key, page);
    view.connect('decide-policy', (_, decision, kind) => this.#policy(key, view, decision, kind));
    view.connect('notify::uri', () => this.#tellUrl(key));
    view.connect('notify::estimated-load-progress', () => this.#progress(key));
    view.connect('load-changed', (_, event) => this.#step(key, event));
    view.connect('load-failed', (_, _event, address, error) => this.#failed(key, address, error));

    view.connect('enter-fullscreen', () => {
      if (!page.place.visible) return true; // not one you cannot see
      if (this.find.key) this.find.close();
      this.full = key;
      page.place.insert_before(this.overlay, this.find.bar); // over the other half's
      page.place.fill(true);
      this.tell(`${parsed(view.uri)?.host || 'A page'} is full screen · Esc ends it`);
      return false;
    });

    view.connect('leave-fullscreen', () => {
      this.#small(key);
      return false;
    });

    view.connect('web-process-terminated', () => {
      if (this.full === key) this.window.unfullscreen();
      this.#small(key);
      log(`pane: the web process of ${parsed(view.uri)?.host} ended`);
      this.#failed(key, view.uri, new Error('The page’s process ended.'));
    });

    const press = new Gtk.GestureClick({ button: 0, propagation_phase: Gtk.PropagationPhase.CAPTURE });

    press.connect('pressed', () => {
      page.pressedAt = Date.now();
      void this.board.say('peixPaneFocus', key); // its half has the keys now
    });

    view.add_controller(press);

    const typed = new Gtk.EventControllerKey({ propagation_phase: Gtk.PropagationPhase.CAPTURE });

    typed.connect('key-pressed', () => {
      page.pressedAt = Date.now();
      return false; // the page's
    });

    view.add_controller(typed);
    page.place.insert_before(this.overlay, this.find.bar); // under the find box

    const order = [...this.#pages.keys()];

    for (const old of letGo(order, { shown: this.shown, kept: this.#kept, sparing: key })) this.#drop(old);
    return [page, true];
  }

  /** Whether a file `view` gives was asked for: a page let go of since has nobody to ask. */
  #maySave(view) {
    const page = [...this.#pages.values()].find(one => one.view === view);

    if (!page || !maySave(page, Date.now())) return false;
    page.asked = false; // one load, one file
    return true;
  }

  #small(key) {
    if (this.full !== key) return;
    this.full = null;
    this.#pages.get(key)?.place.fill(false);
  }

  /** The page that has the whole screen gives it back. */
  endFull() {
    const page = this.#pages.get(this.full);

    if (page) void said(page.view, 'void document.exitFullscreen()');
  }

  /** A closed tab's page, no chat's any more: silent at once, and gone after a while, its scripts with it. */
  #closed(key) {
    const { view } = this.#pages.get(key);

    this.#back(key);
    view.is_muted = true;

    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, CLOSED_S, () => {
      this.#going.delete(key);
      this.#drop(key);
      return GLib.SOURCE_REMOVE;
    });

    this.#going.set(key, timer);
  }

  /** …its tab back before that: the page as you left it. */
  #back(key) {
    const timer = this.#going.get(key);

    if (!timer) return;
    this.#going.delete(key);
    GLib.source_remove(timer);
    this.#pages.get(key).view.is_muted = false;
  }

  #drop(key) {
    const page = this.#pages.get(key);

    if (!page) return;
    this.#back(key);
    if (this.full === key) this.window.unfullscreen();
    this.#small(key);
    if (this.find.key === key) this.find.close({ keys: false });
    this.#pages.delete(key);
    this.overlay.remove_overlay(page.place);
    page.view.terminate_web_process();
    page.place.letGo();
  }

  /** The page's word on what is on show: made, moved, hidden. */
  place({ keys = [], panes = [], focus = null }, zoom) {
    const before = JSON.stringify([this.shown, this.focus]);
    const places = panes.filter(pane => typeof pane?.key === 'string' && isWeb(parsed(addressOf(pane.key))));

    this.#kept = keys.map(String);
    for (const key of this.#kept) this.#back(key);
    this.shown = places.map(pane => pane.key);

    for (const place of places) {
      const [page, fresh] = this.#page(place.key);
      const px = name => Math.max(0, Math.round((Number(place[name]) || 0) * zoom));

      page.place.put(px('left'), px('top'), px('width'), px('height'));

      if (fresh) {
        page.load = { part: 0, told: 0, up: false, why: null };
        page.view.load_uri(this.#whereItWas(place));
      }

      this.#tellUrl(place.key);
      this.#tellAgain(place.key);
    }

    this.focus = this.shown.includes(focus) ? focus : null;
    this.#show();

    if (this.find.key) {
      if (this.focus === this.find.key) this.find.put(this.#pages.get(this.focus).place.box);
      else this.find.close({ keys: false });
    }

    if (JSON.stringify([this.shown, this.focus]) === before) return;
    this.takeKeys();
    void this.board.say('peixPane', this.shown.length > 0, Math.round(this.#page0()?.left ?? 0));
  }

  #page0() {
    const page = this.#pages.get(this.focus || this.shown[0]);

    return page && { left: page.place.margin_start };
  }

  /** A page made again goes on where the board last had it, if its view may go there. */
  #whereItWas({ key, at }) {
    const first = addressOf(key);
    const [page, last] = [parsed(first), parsed(at || '')];

    if (!isWeb(last) || isEditor(key) || isLocal(last) !== isLocal(page)) return first;
    return isLogged(key) && last.host !== page.host ? first : at;
  }

  #show() {
    for (const [key, page] of this.#pages) {
      page.place.visible = this.shown.includes(key) && !(page.load && !page.load.up);
    }

    if (this.full && !this.#pages.get(this.full).place.visible) this.endFull();
  }

  /** The keyboard to the page the board says, once it has something to show, else to the board. */
  takeKeys() {
    const page = this.#pages.get(this.focus);

    (page?.place.visible ? page.view : this.board.view).grab_focus();
  }

  /** Find, on the page that has the keyboard, on the board's own word. */
  async lookFor(key) {
    const page = this.#pages.get(key);

    if (!page || isEditor(key) || this.full) return; // VS Code has its own
    if (this.find.key === key) return void this.find.entry.grab_focus();
    const look = await said(this.board.view, 'JSON.stringify(window.peixFindBar?.() ?? {})');

    if (page.place.visible) this.find.open(key, page.view, page.place.box, JSON.parse(look || '{}').word);
  }

  /** The key of the page that has the keyboard, its find box counted, or null. */
  held() {
    if (this.find.held) return this.find.held;

    const has = this.window.get_focus();

    if (!has) return null;
    for (const [key, { view }] of this.#pages) if (has === view || has.is_ancestor(view)) return key;
    return null;
  }

  viewOf(key) {
    return this.#pages.get(key)?.view || null;
  }

  // ---- a load, as its tab says it ----

  #tell(key, what, value = null) {
    void this.board.say('peixPaneLoad', key, what, value);
  }

  #tellUrl(key) {
    const url = this.#pages.get(key)?.view.uri;

    if (url) void this.board.say('peixPaneUrl', key, url);
  }

  #tellAgain(key) {
    const page = this.#pages.get(key);

    if (!page?.load) return;
    if (page.load.why) return this.#tell(key, 'failed', { why: page.load.why, back: page.seen });
    this.#tell(key, 'start', page.load.up);
    this.#tell(key, 'progress', page.load.part);
  }

  #progress(key) {
    const page = this.#pages.get(key);

    if (!page?.load || page.load.why) return;
    page.load.part = Math.round(page.view.estimated_load_progress * 100) / 100;
    if (page.load.part - page.load.told < 0.04) return;
    page.load.told = page.load.part;
    this.#tell(key, 'progress', page.load.part);
  }

  #step(key, event) {
    const page = this.#pages.get(key);

    if (!page) return;

    if (event === WebKit.LoadEvent.STARTED) {
      page.load = { part: 0, told: 0, up: page.seen, why: null };
      this.#tell(key, 'start', page.seen);
    } else if (event === WebKit.LoadEvent.COMMITTED && page.load && !page.load.why) {
      page.seen = true;
      page.asked = false; // what was pressed for is here: a file after it is the page's own doing
      page.load.up = true;
      this.#show();
      this.#tell(key, 'up');
    } else if (event === WebKit.LoadEvent.FINISHED && page.load && !page.load.why) {
      page.load = null;
      this.#tell(key, 'done');
    }
  }

  #failed(key, address, error) {
    const page = this.#pages.get(key);

    if (!page) return true;

    const cancelled = error.matches?.(WebKit.NetworkError, WebKit.NetworkError.CANCELLED);

    const handedOn = error.matches?.(WebKit.PolicyError, WebKit.PolicyError.FRAME_LOAD_INTERRUPTED_BY_POLICY_CHANGE);

    if (cancelled || (handedOn && page.seen)) {
      if (page.seen) {
        page.load = null;
        this.#tell(key, 'done');
      }

      return true;
    }

    const why = handedOn ? 'It is a file to download, not a page to show.' : error.message;

    log(`pane: could not load ${parsed(address)?.host}: ${why}`);
    page.load = { part: 0, told: 0, up: false, why, url: address };

    const had = this.held() === key;

    this.#show();
    if (had) this.board.view.grab_focus();
    this.#tell(key, 'failed', { why, back: page.seen });
    return true; // no page of WebKit's own over it: the tab says why
  }

  // ---- what its strip asks ----

  nav(what, key = null, url = null) {
    const named = key || this.focus || this.shown[0];
    const page = this.#pages.get(named);

    if (!page) return;

    const { view, load } = page;

    if (['go', 'retry', 'reload', 'back', 'forward'].includes(what)) page.ours = true;

    if (what === 'retry' || (what === 'reload' && load?.why)) {
      page.load = null;
      return view.load_uri(load?.url || view.uri || addressOf(named));
    }

    if (what === 'under' && page.seen && load?.why) {
      page.load = null;
      this.#show();
      return this.#tell(named, 'done');
    }

    if (what === 'closed') return this.#closed(named);

    if (what === 'stop') {
      view.stop_loading();
      if (!page.seen) this.#drop(named);
    } else if (what === 'back') view.go_back();
    else if (what === 'forward') view.go_forward();
    else if (what === 'reload') view.reload();
    else if (what === 'external') {
      const now = load?.url || view.uri;

      if (isWeb(parsed(now))) openOutside(now, this.window);
    } else if (what === 'go' && isWeb(parsed(url))) {
      // over a page of this computer's, whose store has no login of yours: a tab of its own
      if (!isLogged(named) && !isEditor(named) && isLocal(parsed(addressOf(named))) !== isLocal(parsed(url))) {
        return void this.#open(named, view, url, false);
      }

      view.load_uri(url);
      if (page.place.visible) view.grab_focus();
    } else if (what === 'keys' && page.place.visible) view.grab_focus();
    else if (what === 'end' && isLogged(named) && !this.shown.includes(named)) {
      this.#drop(named);
      this.#stores.delete(named);
    }
  }

  // ---- where it may go ----

  /** A new window of a page's: a tab beside it if the board has one for it, else loaded where it came from. */
  async #open(key, view, address, behind) {
    const at = parsed(address);

    if (isLogged(key) && at.host === parsed(addressOf(key))?.host) this.#opened.set(address, this.#stores.get(key));
    if ((await this.board.say('peixPaneOpen', key, address, behind)) === true) return;
    this.#opened.delete(address);
    if (this.#pages.has(key) && !isStray(key, at, {}, parsed(addressOf(key)))) view.load_uri(address);
  }

  #policy(key, view, decision, kind) {
    if (kind === WebKit.PolicyDecisionType.RESPONSE) {
      const headers = decision.get_response().get_http_headers();

      if (decision.is_mime_type_supported() && !isAttachment(headers?.get_one('Content-Disposition'))) return false;
      decision.download();
      return true;
    }

    const action = decision.get_navigation_action();
    const address = action.get_request().get_uri();
    const at = parsed(address);
    const yours = action.is_user_gesture();
    const clicked = yours && action.get_navigation_type() === WebKit.NavigationType.LINK_CLICKED;
    const held = action.get_modifiers();
    const behind = !!(held & Gdk.ModifierType.CONTROL_MASK) && !(held & Gdk.ModifierType.SHIFT_MASK);
    const middle = action.get_mouse_button() === 2;
    const page = this.#pages.get(key);

    if (page && kind === WebKit.PolicyDecisionType.NAVIGATION_ACTION) {
      // the board's load is your press on it; one the page begins by itself ends what you had asked for
      page.asked = yours || page.ours || (page.asked && action.is_redirect());
      page.ours = false;
    }

    if (!isWeb(at)) {
      if (['about', 'blob', 'data'].includes(at?.scheme)) return false;
      decision.ignore();
      if (clicked && mayAskOut(at)) this.#askOut(view, address);
      else log(`pane: ${at?.scheme}: not opened, from ${parsed(view.uri)?.host}`);
      return true;
    }

    // A page of this computer's, in a store that has the web's logins. Only a press of yours makes it a tab: the
    // engine does not say when it is a frame of the page that asks.
    if (isStray(key, at, {}, parsed(addressOf(key)))) {
      decision.ignore();
      if (yours) void this.#open(key, view, address, clicked && behind);
      else log(`pane: ${at.host} asked for by ${parsed(view.uri)?.host}: not loaded`);
      return true;
    }

    if (kind === WebKit.PolicyDecisionType.NEW_WINDOW_ACTION) {
      decision.ignore();
      if (yours) void this.#open(key, view, address, clicked && (behind || middle));
      return true;
    }

    if (clicked && (middle || held & Gdk.ModifierType.CONTROL_MASK)) {
      decision.ignore();
      void this.#open(key, view, address, behind || middle);
      return true;
    }

    // to another site: the board says whether it is the browser's (Settings › General › Links)
    if (clicked && at.host !== parsed(view.uri)?.host) {
      void this.board.say('peixLinkOut', address).then(out => {
        const apart =
          out !== true && !isLogged(key) && !isEditor(key) && isLocal(parsed(addressOf(key))) && !isLocal(at);

        if (out !== true && !apart) return decision.use();
        decision.ignore();
        if (apart) void this.#open(key, view, address, false);
        else openOutside(address, this.window);
      });

      return true;
    }

    return false;
  }

  /** A link to another program, asked about first: a page can lay one over its whole view. */
  #askOut(view, address) {
    const dialog = new Adw.AlertDialog({
      heading: 'Open a link in another program?',
      body: `${parsed(view.uri)?.host || 'This page'} wants to open:\n\n${cut(address, 400)}`,
      close_response: 'cancel',
      default_response: 'cancel',
    });

    dialog.add_response('cancel', 'Cancel');
    dialog.add_response('open', 'Open');

    dialog.connect('response', (_, answer) => {
      if (answer === 'open') openOutside(address, this.window);
    });

    dialog.present(this.window);
  }

  // ---- a page opened logged in ----

  /** Its cookies set in a store of its own, and only then is the board told, which opens its tab. */
  async cookies({ seq, key, url, cookies = [] }) {
    const answer = error => void this.board.say('peixPageReady', Number(seq) || 0, error);
    const at = parsed(addressOf(String(key)));

    if (
      !isLogged(String(key)) ||
      addressOf(key) !== url ||
      !at?.host ||
      !(at.scheme === 'https' || (at.scheme === 'http' && isLocal(at)))
    ) {
      return answer('not a page the app opens with cookies');
    }

    if (!Array.isArray(cookies) || cookies.length > COOKIES_MAX) return answer(`more than ${COOKIES_MAX} cookies`);

    const bad = cookies.findIndex(cookie => !cookieOk(cookie));

    if (bad >= 0) return answer(`cookie ${bad + 1}: not one the app makes`);

    try {
      const jar = this.#store(key).get_cookie_manager();

      await Promise.all(cookies.map(cookie => jar.add_cookie(this.#cookie(cookie, at.host), null)));
    } catch (error) {
      return answer(error.message);
    }

    this.#pages.get(key)?.view.load_uri(url);
    answer(null);
  }

  #cookie({ name, value, path, secure, httpOnly, sameSite, expires }, host) {
    const made = Soup.Cookie.new(name, value, host, path, -1); // no leading dot: this host's alone
    const policy = { Lax: Soup.SameSitePolicy.LAX, Strict: Soup.SameSitePolicy.STRICT }[sameSite];

    made.set_secure(secure === true);
    made.set_http_only(httpOnly === true);
    if (policy !== undefined) made.set_same_site_policy(policy);

    if (Number.isFinite(expires) && expires > 0) {
      made.set_max_age(Math.max(0, Math.round((expires - Date.now()) / 1000)));
    }

    return made;
  }
}
