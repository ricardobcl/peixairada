// A look at a page beside a chat, for its Claude (2026-12-24, the page's `pageLook`): a picture of it as it stands and the
// last errors it met. Only a page in a store of its own: this Mac's, or a plugin's opened as one that may be looked at.
// One in the store your own logins are in is refused here, whatever the board asks.
import Cocoa
import WebKit

extension AppDelegate {
  /// What keeps a page's last errors, put into the page itself: an uncaught one, a promise nobody caught, a
  /// console.error, a script or a picture that didn't load. Nothing leaves the page until a look is asked for.
  static let pageErrorsScript = """
    (() => {
      const kept = [];
      const keep = (kind, text) => { kept.push({ at: Date.now(), kind, text: String(text).slice(0, 600) }); if (kept.length > 30) kept.shift(); };
      const say = one => { try { return one instanceof Error ? `${one}${one.stack ? ` at ${one.stack}` : ''}` : typeof one === 'object' ? JSON.stringify(one) : String(one); } catch { return typeof one; } };
      addEventListener('error', event => {
        const from = event.target;
        if (from && from !== window && (from.src || from.href)) keep('load', `did not load: ${from.src || from.href}`);
        else keep('error', `${event.message}${event.filename ? ` (${event.filename}:${event.lineno})` : ''}`);
      }, true);
      addEventListener('unhandledrejection', event => keep('promise', say(event.reason)));
      const was = console.error;
      console.error = function (...given) { keep('console', given.map(say).join(' ')); return was.apply(this, given); };
      Object.defineProperty(window, '__peixErrors', { value: () => JSON.stringify(kept) });
    })();
    """
  static let lookLong: CGFloat = 1568   // pixels, a picture's long side: past it Claude is sent a smaller one anyway

  /// Whether a page may be looked at: what the board says of a plugin's (`looks`), and every page of this Mac's.
  func mayLook(_ key: String) -> Bool {
    guard let store = pageStores[key], store !== WKWebsiteDataStore.default() else { return false }
    return store === localStore || pageLooks.contains(key)
  }
  /// The view of a page that may be looked at, or why there is none to look at, in words.
  func lookable(_ key: String) -> (WKWebView?, String) {
    guard mayLook(key) else { logLine("pane: a look refused — not a page that may be looked at"); return (nil, "the app gives no picture of this page") }
    guard let view = paneViews[key], view.bounds.width > 1, view.bounds.height > 1 else { return (nil, "the page is not loaded") }
    // gone to another site, a sign-in's say: no longer the page that may be looked at
    let host = view.url?.host?.lowercased()
    let same = pageStores[key] === localStore ? view.url.map { AppDelegate.isLocalPage($0) } == true : host != nil && host == AppDelegate.pageURL(of: key)?.host?.lowercased()
    return same ? (view, "") : (nil, "the page went to another site")
  }
  /// The listener, in a view about to be made for such a page: before the page's own scripts, its main frame alone.
  func listenForErrors(_ config: WKWebViewConfiguration, _ key: String) {
    guard mayLook(key) else { return }
    config.userContentController.addUserScript(WKUserScript(source: AppDelegate.pageErrorsScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
  }
  /// `{type: 'pageLook', seq, key, cut?}` → `peixPageLook(seq, error, {png, width, height, title, errors})`: the picture as
  /// base64, `cut` a rect of the page's own px, `errors` the page's own words, which the board reads as such.
  /// One still loading is given five seconds to be there: before that its picture is white.
  func pageLook(_ seq: Int, key: String, cut: [String: Any]?, waited: Int = 0) {
    let answer: (String?, String) -> Void = { [weak self] error, got in
      self?.toBoard("window.peixPageLook && window.peixPageLook(\(seq), \(error.map { jsLit($0) } ?? "null"), \(got))", completionHandler: nil)
    }
    let (looked, why) = lookable(key)
    guard let view = looked else { return answer(why, "null") }
    if view.isLoading, waited < 25 {
      return DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.pageLook(seq, key: key, cut: cut, waited: waited + 1) }
    }
    let config = WKSnapshotConfiguration()
    config.afterScreenUpdates = !view.isHidden   // on a tab behind it is drawn no more: as it is, then (a shared page's look)
    let zoom = view.pageZoom * view.magnification
    var size = view.bounds.size
    if let cut {
      let d = { (name: String) in CGFloat((cut[name] as? NSNumber)?.doubleValue ?? 0) * zoom }
      let rect = CGRect(x: d("left"), y: d("top"), width: d("width"), height: d("height")).intersection(view.bounds)
      guard !rect.isNull, rect.width >= 1, rect.height >= 1 else { return answer("that is out of sight in the page", "null") }
      config.rect = rect; size = rect.size
    }
    let dots = view.window?.backingScaleFactor ?? 2
    config.snapshotWidth = NSNumber(value: Double(size.width * min(1, AppDelegate.lookLong / (max(size.width, size.height) * dots))))
    view.takeSnapshot(with: config) { image, error in
      guard let image, let drawn = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
            let png = NSBitmapImageRep(cgImage: drawn).representation(using: .png, properties: [:])
      else { logLine("pane: no picture of a page — \(error?.localizedDescription ?? "?")"); return answer("the app could not take a picture of it", "null") }
      view.evaluateJavaScript("typeof __peixErrors === 'function' ? String(__peixErrors()).slice(0, 40000) : '[]'") { said, _ in
        logLine("pane: a picture of a page, \(drawn.width) × \(drawn.height)")
        answer(nil, "{png: '\(png.base64EncodedString())', width: \(drawn.width), height: \(drawn.height), title: \(jsLit(view.title ?? "")), errors: \(jsLit(said as? String ?? "[]"))}")
      }
    }
  }
  /// `{type: 'pagePoint', seq, key, on}` → `peixPageLook(seq, error, thing)`: one thing in the page pointed at with a click,
  /// which the page never hears; null when it was left (Esc, `on: false`). The script runs in a world of its own: the
  /// page's scripts see a frame drawn over it, none of what is asked or answered.
  func pagePoint(_ seq: Int, key: String, on: Bool) {
    let world = AppDelegate.pointWorld
    guard on else { paneViews[key]?.evaluateJavaScript("window.__peixLeave?.()", in: nil, in: world, completionHandler: nil); return }
    let answer: (String?, String) -> Void = { [weak self] error, got in
      self?.toBoard("window.peixPageLook && window.peixPageLook(\(seq), \(error.map { jsLit($0) } ?? "null"), \(got))", completionHandler: nil)
    }
    let (looked, why) = lookable(key)
    guard let view = looked else { return answer(why, "null") }
    view.callAsyncJavaScript(AppDelegate.pointScript, arguments: [:], in: nil, in: world) { result in
      switch result {
      case .success(let said): answer(nil, (said as? String).map { jsLit(String($0.prefix(8000))) } ?? "null")
      case .failure: answer("the page moved on meanwhile", "null")   // gone to another address, or its view let go of
      }
    }
    if !view.isHidden { window.makeFirstResponder(view) }   // Esc on it is the board's, which leaves this
  }
  static let pointWorld = WKContentWorld.world(name: "peixPoint")   // held: one nobody holds goes, and what it knew with it
  static let pointScript = """
    const NAMED = 'button, a[href], input, select, textarea, label, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=radio], [role=switch], [role=option]';
    const TESTS = ['data-testid', 'data-test-id', 'data-test', 'data-cy', 'data-qa'];
    const ROLES = { A: 'link', BUTTON: 'button', SELECT: 'list', TEXTAREA: 'text box', IMG: 'image', svg: 'image', H1: 'heading', H2: 'heading', H3: 'heading', H4: 'heading', LABEL: 'label', NAV: 'navigation', TABLE: 'table', TD: 'cell', TH: 'column heading', LI: 'list item', DIALOG: 'dialog', FORM: 'form', P: 'text', SPAN: 'text' };
    const KINDS = { checkbox: 'checkbox', radio: 'radio button', submit: 'button', button: 'button', range: 'slider' };
    const testOf = el => TESTS.map(name => el.getAttribute?.(name)).find(Boolean) || '';
    const short = (text, max = 80) => { const one = (text || '').replace(/\\s+/g, ' ').trim(); return one.length > max ? `${one.slice(0, max - 1)}…` : one; };
    const roleOf = el => el.getAttribute('role') || (el.tagName === 'INPUT' ? KINDS[el.type] || 'text box' : ROLES[el.tagName]) || el.tagName.toLowerCase();
    // what it says, never what was typed into it
    const wordsOf = el => {
      const by = (el.getAttribute('aria-labelledby') || '').split(' ').map(id => id && document.getElementById(id)?.innerText).filter(Boolean).join(' ');
      const box = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
      return short(el.getAttribute('aria-label') || by || (box ? el.labels?.[0]?.innerText || el.placeholder || el.name : el.alt || el.innerText || el.title || el.querySelector?.('title')?.textContent));
    };
    const under = event => {
      let el = document.elementFromPoint(event.clientX, event.clientY);
      while (el?.shadowRoot) { const inner = el.shadowRoot.elementFromPoint(event.clientX, event.clientY); if (!inner || inner === el) break; el = inner; }
      if (!el) return null;
      return el.closest(NAMED) || el.ownerSVGElement || el;
    };
    window.__peixLeave?.();
    return new Promise(done => {
      // each style set on its element: a page's policy may refuse a sheet or a markup of anyone's
      const made = (name, style) => { const el = document.createElement(name); el.style.cssText = `all: initial; pointer-events: none; ${style}`; return el; };
      const host = made('div', 'position: fixed; inset: 0; z-index: 2147483647;');
      const root = host.attachShadow({ mode: 'closed' });
      const frame = made('div', 'position: absolute; box-sizing: border-box; border: 2px solid #c2512f; border-radius: 5px; background: rgb(194 81 47 / .12); display: none;');
      const tag = made('div', 'position: absolute; display: none; max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 3px 7px; border-radius: 5px; background: #c2512f; color: #fff; font: 500 11px/1.35 -apple-system, sans-serif;');
      const hint = made('div', 'position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); padding: 6px 12px; border-radius: 9px; background: #1d1c1a; color: #f4f2ec; font: 500 12px/1.4 -apple-system, sans-serif; white-space: nowrap; box-shadow: 0 4px 18px rgb(0 0 0 / .28);');
      hint.textContent = 'Click what Claude should look at · Esc to leave';
      root.append(frame, tag, hint);
      let on = null;
      const draw = () => {
        const at = on?.isConnected ? on.getBoundingClientRect() : null;
        frame.style.display = tag.style.display = at ? 'block' : 'none';
        if (!at) return;
        Object.assign(frame.style, { left: `${at.left - 3}px`, top: `${at.top - 3}px`, width: `${at.width + 6}px`, height: `${at.height + 6}px` });
        tag.textContent = testOf(on) || `${roleOf(on)}${wordsOf(on) ? ` “${short(wordsOf(on), 40)}”` : ''}`;
        Object.assign(tag.style, { left: `${Math.max(4, Math.min(at.left - 3, innerWidth - tag.offsetWidth - 4))}px`, top: `${at.top > 30 ? at.top - 28 : Math.min(at.bottom + 8, innerHeight - 26)}px` });
      };
      const thing = el => {
        const at = el.getBoundingClientRect(), up = [];
        for (let each = el.parentElement; each; each = each.parentElement) up.push(each);
        const home = up.find(each => testOf(each)), about = up.find(each => /^(DIALOG|FORM|SECTION|NAV|ASIDE|TABLE|MAIN)$/.test(each.tagName) || /^(dialog|region|form|navigation|table)$/.test(each.getAttribute('role') || ''));
        const heading = about?.querySelector('h1, h2, h3, h4, legend, caption');
        return { test: testOf(el), role: roleOf(el), words: wordsOf(el), tag: el.tagName.toLowerCase(), id: short(el.id, 60), home: home ? testOf(home) : '',
          about: about ? roleOf(about) : '', heading: short(about?.getAttribute('aria-label') || heading?.innerText || ''),
          left: Math.round(at.left), top: Math.round(at.top), width: Math.round(at.width), height: Math.round(at.height), wide: innerWidth, high: innerHeight };
      };
      const end = said => { for (const name of MINE) removeEventListener(name, hold, true); removeEventListener('scroll', draw, true); host.remove(); delete window.__peixLeave; done(said ? JSON.stringify(said) : null); };
      const hold = event => {
        if (event.type === 'keydown' && event.key !== 'Escape') return;
        event.preventDefault(); event.stopImmediatePropagation();
        if (event.type === 'pointermove') { const next = under(event); if (next !== on) { on = next; draw(); } }
        else if (event.type === 'keydown') end(null);
        else if (event.type === 'click') { on = under(event) || on; end(on ? thing(on) : null); }
      };
      const MINE = ['pointermove', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu', 'keydown'];
      for (const name of MINE) addEventListener(name, hold, true);
      addEventListener('scroll', draw, true);
      window.__peixLeave = () => end(null);
      document.documentElement.append(host);
    });
    """
}
