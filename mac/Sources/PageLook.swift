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
    guard mayLook(key) else { logLine("pane: a look refused — not a page that may be looked at"); return answer("the app gives no picture of this page", "null") }
    guard let view = paneViews[key], view.bounds.width > 1, view.bounds.height > 1 else { return answer("the page is not loaded", "null") }
    // gone to another site, a sign-in's say: no longer the page that may be looked at
    let host = view.url?.host?.lowercased()
    guard pageStores[key] === localStore ? view.url.map({ AppDelegate.isLocalPage($0) }) == true : host != nil && host == AppDelegate.pageURL(of: key)?.host?.lowercased()
    else { return answer("the page went to another site", "null") }
    if view.isLoading, waited < 25 {
      return DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.pageLook(seq, key: key, cut: cut, waited: waited + 1) }
    }
    let config = WKSnapshotConfiguration()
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
}
