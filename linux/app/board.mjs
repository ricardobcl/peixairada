// The board's own view: its load, its key, where it may go, and the bridge between its page and the window.
//
// The bridge is `webkit.messageHandlers.hub`, as the Mac app's page has it. WebKitGTK does not say which frame a message is
// from, and gives the handler to every one: so the real handler is in a script world of the window's own, which the page
// cannot reach, and what the page finds under that name is put there by a script that runs in its main frame alone, at the
// board's origin. A frame has none, and no way to its parent's.
import GLib from 'gi://GLib';
import WebKit from 'gi://WebKit?version=6.0';
import { isBoard, isWeb, mayHandOn } from './rules.mjs';
import { ORIGIN, PORT, boardKey, log, waitUp } from './server.mjs';
import { keepDownloads, openOutside, parsed, said, storeAt } from './web.mjs';

const WORLD = 'peixairada';
const SLOW_TRIES = 4;
const { TOP_FRAME } = WebKit.UserContentInjectedFrames;
const { START } = WebKit.UserScriptInjectionTime;

export class Board {
  #keyGiven = null;

  /** `heard(message)` each thing the page says; `trouble(why)` 'silent', 'slow', 'stranger' or 'gone'; `up()` it is there;
   *  `kept()` it was to load again and stays as it is, for want of a server. */
  constructor({ window, heard, trouble, up, kept, downloaded }) {
    this.window = window;
    this.trouble = trouble;
    this.kept = kept;
    this.shown = false;
    this.content = new WebKit.UserContentManager();
    this.content.register_script_message_handler('hub', WORLD);

    this.content.connect('script-message-received::hub', (_, value) => {
      if (!isBoard(parsed(this.view.uri), PORT)) return;

      try {
        const message = JSON.parse(value.to_string());

        if (typeof message?.type === 'string') heard(message);
      } catch (error) {
        log(`the bridge: ${error.message}`);
      }
    });

    this.view = new WebKit.WebView({
      user_content_manager: this.content,
      network_session: keepDownloads(storeAt('board'), { may: () => true, tell: downloaded }),
      hexpand: true,
      vexpand: true,
      settings: new WebKit.Settings({
        enable_developer_extras: !!GLib.getenv('PEIX_INSPECT'),
        enable_back_forward_navigation_gestures: false,
        javascript_can_access_clipboard: true, // a press on Copy, answered once the server has
        enable_smooth_scrolling: true,
      }),
    });

    this.view.connect('decide-policy', (_, decision, kind) => this.#policy(decision, kind));
    this.view.connect('context-menu', () => !GLib.getenv('PEIX_INSPECT')); // the page has its own

    this.view.connect('permission-request', (_, request) => {
      if (request instanceof WebKit.ClipboardPermissionRequest) request.allow();
      else request.deny();
      return true;
    });

    this.view.connect('load-changed', (_, event) => {
      if (event !== WebKit.LoadEvent.FINISHED || !isBoard(parsed(this.view.uri), PORT) || this.failed) return;
      this.shown = true;
      up();
    });

    this.view.connect('load-failed', (_, _event, _address, error) => {
      if (error.matches(WebKit.NetworkError, WebKit.NetworkError.CANCELLED)) return true;
      if (error.matches(WebKit.PolicyError, WebKit.PolicyError.FRAME_LOAD_INTERRUPTED_BY_POLICY_CHANGE)) return true;
      this.failed = true;
      this.lost('silent');
      return true;
    });

    this.view.connect('web-process-terminated', () => {
      log('board: its web process ended');
      this.lost('gone');
    });
  }

  /** Not to be shown any more, and why. */
  lost(why) {
    this.shown = false;
    this.trouble(why);
  }

  /** Loaded, or loaded again, with its key given first. `hash`: the chat it opens at. */
  load(hash = '') {
    this.#giveKey();
    this.failed = false;
    if (isBoard(parsed(this.view.uri), PORT)) this.view.reload();
    else this.view.load_uri(`${ORIGIN}/${hash ? `#${encodeURIComponent(hash)}` : ''}`);
  }

  /** The same, and whether the page was there to hear it. */
  async tell(call, ...args) {
    if (!this.shown || !isBoard(parsed(this.view.uri), PORT)) return false;
    if ((await said(this.view, `typeof window.${call} === 'function'`)) !== true) return false;
    void this.say(call, ...args);
    return true;
  }

  /** A word to the page, and only the board's: `call` one of its `window.peix…`, its arguments as JSON. */
  async say(call, ...args) {
    if (!isBoard(parsed(this.view.uri), PORT)) return undefined;

    const words = args.map(arg =>
      JSON.stringify(arg ?? null).replace(/[\u2028\u2029]/g, char => `\\u${char.charCodeAt(0).toString(16)}`),
    );

    return said(this.view, `window.${call}?.(${words.join(', ')})`);
  }

  open(hash) {
    if (this.shown) void said(this.view, `location.hash = ${JSON.stringify(String(hash))}; undefined`);
  }

  #giveKey() {
    const key = boardKey();

    if (key === this.#keyGiven) return;
    this.#keyGiven = key;
    this.content.remove_all_scripts();

    const origin = JSON.stringify(ORIGIN);

    const add = (source, world = null) =>
      this.content.add_script(
        world
          ? WebKit.UserScript.new_for_world(source, TOP_FRAME, START, world, null, null)
          : WebKit.UserScript.new(source, TOP_FRAME, START, null, null),
      );

    // a string goes between two worlds as it is; an object would not
    add(
      `if (location.origin === ${origin}) document.addEventListener('peix-hub', event => {
        if (typeof event.detail === 'string') webkit.messageHandlers.hub.postMessage(event.detail);
      });`,
      WORLD,
    );

    add(`if (location.origin === ${origin}) {
      const hub = Object.freeze({
        postMessage(message) { document.dispatchEvent(new CustomEvent('peix-hub', { detail: JSON.stringify(message) })); },
      });
      Object.defineProperty(window, 'webkit', { value: Object.freeze({ messageHandlers: Object.freeze({ hub }) }) });
      window.PEIX_CAN = ['shut'];
      ${key ? `window.PEIX_KEY = ${JSON.stringify(key)};` : ''}
    }`);
  }

  /** The board's view shows the board, and each load of it is proved first: the port may have changed hands. */
  #policy(decision, kind) {
    if (kind === WebKit.PolicyDecisionType.RESPONSE) return false;

    const action = decision.get_navigation_action();
    const address = action.get_request().get_uri();
    const at = parsed(address);
    const clicked = action.get_navigation_type() === WebKit.NavigationType.LINK_CLICKED;

    if (address === 'about:blank' && kind === WebKit.PolicyDecisionType.NAVIGATION_ACTION) return false;

    if (!isBoard(at, PORT) || kind === WebKit.PolicyDecisionType.NEW_WINDOW_ACTION) {
      decision.ignore();

      if (clicked && action.is_user_gesture() && mayHandOn(at, { board: true })) openOutside(address, this.window);
      else log(`board: ${at?.scheme}://${isWeb(at) ? at.host : ''} refused: its view shows the board`);
      return true;
    }

    const sans = text => (text || '').split('#')[0];
    const reload = action.get_navigation_type() === WebKit.NavigationType.RELOAD;

    if (!reload && address.includes('#') && this.shown && sans(address) === sans(this.view.uri)) return false; // within the page

    // a slow server is waited for: a page let go of now would be gone for a moment's work of its
    void waitUp(SLOW_TRIES).then(answer => {
      if (answer === 'ours') return decision.use();
      decision.ignore();
      log(`board: ${answer === 'stranger' ? 'something else answers' : 'nothing answers'} on ${PORT}`);
      if (this.shown && answer !== 'stranger') {
        this.kept();
      } // it finds its server again by itself
      else this.lost(answer);
    });

    return true;
  }
}
