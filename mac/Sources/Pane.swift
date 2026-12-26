// The pane: a web view per page over the chat column, where the board puts it.
import Cocoa
import WebKit

extension AppDelegate {
  // ---- the pane --------------------------------------------------------------------------------
  // github.com sends `frame-ancestors 'none'`, so the board cannot iframe a pull request. The app
  // shows the chat's pages — its PRs, its folder's VS Code Web — in web views of its own instead: the
  // same window, their own history, the default (persistent) website data store, so the GitHub login
  // survives a relaunch. Since 2026-09-20 (late) the page owns the tabs: each half's strip lists the
  // chat's pages beside the claude/chat and zsh tabs, and every change comes over the bridge as one
  // {type: "pane", id, keys, panes: [{key, left, top, width, height}], focus} — the chat's pages (the
  // last to be let go of), where each page on show goes (a half of the chat column, in the board's CSS
  // px, points here) and which one has the keys. Since 2026-09-22 that list can hold two, one per half.
  // A web view per page, made on first show and never reloaded on a switch; as many as
  // there is room for stay alive (PaneRoom.swift), the least recently shown goes. Esc
  // with the pane up goes to the page (peixKey('Escape')), which puts the chat tab back and hides the
  // pane; ‹ › ↻ ↗ sit in the strip too ({type: "nav", what}).

  func buildPaneOverlay() {
    paneOverlay = PaneOverlay()
    paneOverlay.wantsLayer = true
    paneOverlay.layer?.backgroundColor = NSColor.clear.cgColor
    paneDelegate.open = { [weak self] w, url, behind in self?.paneOpen(w, url, behind: behind) }
    paneDelegate.linkOut = { [weak self] url, done in self?.paneLinkOut(url, done) ?? done(false) }
    paneDelegate.strays = { [weak self] w, url, framed in self?.isStray(w, url, framed: framed) ?? false }
    paneDelegate.loads = { [weak self] w, step in self?.paneLoad(w, step) }
    paneDelegate.isLocal = { [weak self] w in w.configuration.websiteDataStore === self?.localStore }
    paneDelegate.lately = { [weak self] w in self?.gestureAt[ObjectIdentifier(w)].map { Date().timeIntervalSince($0) < 5 } ?? false }
    paneDelegate.told = { [weak self] name, what, more in
      self?.toBoard("window.peixSaved?.(\(jsLit(name)), \(jsLit(what)), \(more.map(jsLit) ?? "null"))")
    }
    paneDelegate.gestured = { [weak self] w in self?.gestureAt[ObjectIdentifier(w)].map { Date().timeIntervalSince($0) < 1 } ?? false }
  }
  /// A page's new window, for the board to put on a tab beside it (2026-10-21) — or, the board saying no (a view not
  /// the open chat's), loaded where it came from, as before. `behind`: a ⌘-click's, the page it came from staying in
  /// front (2026-12-10).
  private func paneOpen(_ w: WKWebView, _ url: URL, behind: Bool) {
    guard let key = paneViews.first(where: { $0.value === w })?.key else { w.load(URLRequest(url: url)); return }
    let stray = isStray(w, url)
    if AppDelegate.isLoggedKey(key), let store = pageStores[key], let host = url.host?.lowercased(), host == AppDelegate.pageURL(of: key)?.host?.lowercased() {
      storeOpened[url.absoluteString] = store   // the same site's new window, logged in as its opener: its tab's view in that store
    }
    toBoard("window.peixPaneOpen ? !!window.peixPaneOpen(\(jsLit(key)), \(jsLit(url.absoluteString)), \(behind)) : false") { [weak self, weak w] v, _ in
      let taken = (v as? Bool) == true
      logLine("pane: a new \(behind ? "tab behind" : "window") from \(key) — \(url.host ?? "?") \(taken ? "on a tab of its own" : stray ? "not opened" : "loaded where it was asked")")
      if taken { return }
      self?.storeOpened.removeValue(forKey: url.absoluteString)
      if !stray { w?.load(URLRequest(url: url)) }   // no tab to take it; a stray has nowhere else to go
    }
  }
  /// Whether a link out of a page goes to the browser (2026-10-21): the board's rule (`peixLinkOut`, its Links setting).
  /// No board to ask, or no answer: the page keeps it, as before.
  private func paneLinkOut(_ url: URL, _ done: @escaping (Bool) -> Void) {
    toBoard("window.peixLinkOut ? !!window.peixLinkOut(\(jsLit(url.absoluteString))) : false") { v, _ in done((v as? Bool) == true) }
  }
  /// The web view for a page, made on first use (and then loaded by the caller). Touches the recency order
  /// and lets the oldest go once there are too many (makeRoom).
  private func paneView(for key: String) -> (WKWebView, Bool) {
    if let w = paneViews[key] { paneOrder.removeAll { $0 == key }; paneOrder.append(key); return (w, false) }
    let config = WKWebViewConfiguration()   // the default store, persistent: GitHub's login survives a relaunch
    // A logged-in page's (`ghk:`), never a plain one's: the store its cookies were set in, a new window of one's, or one
    // of its own that holds nothing yet (after a relaunch: its cookies went with the app) — never the default store.
    if AppDelegate.isLoggedKey(key), let page = AppDelegate.pageURL(of: key) {
      let store = pageStores[key] ?? storeOpened.removeValue(forKey: page.absoluteString) ?? WKWebsiteDataStore.nonPersistent()
      config.websiteDataStore = store; pageStores[key] = store
    } else if !key.hasPrefix("ide:"), let page = AppDelegate.pageURL(of: key), AppDelegate.isLocalPage(page) {
      config.websiteDataStore = localStore; pageStores[key] = localStore
    }
    if pageShut.contains(key) { config.preferences.setValue(false, forKey: "peerConnectionEnabled") }
    if AppDelegate.isSlack(key) { config.applicationNameForUserAgent = AppDelegate.slackAgent }
    listenForErrors(config, key)
    let w = WKWebView(frame: .zero, configuration: config)
    w.navigationDelegate = paneDelegate
    w.uiDelegate = paneDelegate
    w.allowsBackForwardNavigationGestures = true
    w.allowsMagnification = true                 // pinch to zoom, Safari's own gesture — off by default in a WKWebView
    if w.responds(to: Selector(("setInspectable:"))) { w.setValue(true, forKey: "inspectable") }
    closeWhenEmpty(w, key)
    if key.hasPrefix("ide:") { keyboardMap.install(on: w) }   // the editor: which layout the keys type in
    w.translatesAutoresizingMaskIntoConstraints = false
    w.isHidden = true
    w.wantsLayer = true
    window.effectiveAppearance.performAsCurrentDrawingAppearance {   // the board's appearance, which may not be macOS's
      w.layer?.backgroundColor = NSColor.windowBackgroundColor.cgColor   // the overlay is clear: a page still loading needs its own
    }
    paneOverlay.addSubview(w)
    let frame = [w.leadingAnchor.constraint(equalTo: paneOverlay.leadingAnchor, constant: 0),
                 w.topAnchor.constraint(equalTo: paneOverlay.topAnchor, constant: 0),
                 w.widthAnchor.constraint(equalToConstant: 100), w.heightAnchor.constraint(equalToConstant: 100)]
    NSLayoutConstraint.activate(frame)
    paneFrameC[key] = frame
    paneViews[key] = w; paneOrder.append(key)
    // Every navigation, a link followed or a pushState inside GitHub included: the strip shows where the view is.
    paneObs[key] = w.observe(\.url) { [weak self] v, _ in self?.tellPaneUrl(key, v.url?.absoluteString) }
    paneLoadObs[key] = w.observe(\.estimatedProgress) { [weak self] v, _ in self?.paneProgress(key, v.estimatedProgress) }
    makeRoom(sparing: key)
    return (w, true)
  }
  /// A page's view gone — its place, its watch, its press —, made again the next time the page is shown. Its store, if
  /// it had one of its own, is kept (`pageStores`).
  func letGoOfPane(_ key: String) {
    if let view = paneViews[key] { gestureAt[ObjectIdentifier(view)] = nil; paneDelegate.pressed.remove(ObjectIdentifier(view)); view.removeFromSuperview() }
    paneViews[key] = nil; paneOrder.removeAll { $0 == key }; paneShownKeys.removeAll { $0 == key }
    paneObs[key]?.invalidate(); paneObs[key] = nil
    paneFrameC[key] = nil; paneRects[key] = nil
    paneLoads[key] = nil; paneSeen.remove(key); paneLoadObs[key]?.invalidate(); paneLoadObs[key] = nil
    paneGoing.removeValue(forKey: key)?.cancel()
  }
  /// Where a page made again goes on: the address the board last had it at, if it is one its view may take. The editor's
  /// goes only where its key says, a page of this Mac's stays one, in its store, and a logged-in one on its own site.
  static func whereIt(was at: String?, page: URL, key: String) -> URL {
    guard let at, let url = URL(string: at), ["http", "https"].contains(url.scheme?.lowercased() ?? ""), !key.hasPrefix("ide:"),
          isLocalPage(url) == isLocalPage(page), !isLoggedKey(key) || url.host?.lowercased() == page.host?.lowercased() else { return page }
    return url
  }
  /// The page a pane key names, past its `gh:`, `gh2:`, `ghk:`, `ide:`.
  static func pageURL(of key: String) -> URL? { URL(string: String(key.drop(while: { $0 != ":" }).dropFirst())) }
  /// A page of Slack's (2026-12-24), by the address its tab opened with. Slack serves its client to browsers it knows by
  /// their name, and a web view has none: refused, sign-in and all. So its pages alone are told what the engine is, the
  /// Safari of this Mac, and whose view it is. Its client is never narrower than 668 px: in a narrower half its page is
  /// drawn smaller, whole.
  static func isSlack(_ key: String) -> Bool {
    guard let host = pageURL(of: key)?.host?.lowercased() else { return false }
    #if PEIX_PROBE
    if host == "localhost" { return true }   // the shell's check: a page of its own that stands for Slack's
    #endif
    return host == "slack.com" || host.hasSuffix(".slack.com")
  }
  static let slackWide: CGFloat = 668
  static let slackAgent: String = {
    let info = { (bundle: Bundle?) in bundle?.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String }
    let safari = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Safari").flatMap { info(Bundle(url: $0)) }
    let system = ProcessInfo.processInfo.operatingSystemVersion
    let version = (safari ?? "\(system.majorVersion).\(system.minorVersion)").split(separator: ".").prefix(2).joined(separator: ".")
    return "Version/\(version) Safari/605.1.15 peixAIrada/\(info(Bundle.main) ?? "0")"
  }()
  /// A logged-in page's key (`ghk:<url>`, `ghk2:<url>`…): a plugin's, with a store of its own. A plain open of the same
  /// page is a `gh:` key, so it never lands in that store, nor a logged-in page in a plain view.
  static func isLoggedKey(_ key: String) -> Bool { key.range(of: #"^ghk\d*:"#, options: .regularExpression) != nil }
  /// A page of this Mac's own: a dev server, a report. A cookie has no port, so in the default store it would read those
  /// of every other one there, VS Code Web's token with them.
  static func isLocalPage(_ url: URL) -> Bool {
    guard let host = url.host?.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "[].")) else { return false }
    return host == "localhost" || host.hasSuffix(".localhost") || host == "::1" || host == "0.0.0.0" || host.hasPrefix("127.") || host.hasPrefix("::ffff:127.")
  }
  /// Whether a view is about to take a page of this Mac's into the default store: a link, a redirect or an address typed
  /// in a web page's tab. The editor's own view may go only where its key opened it; its frames are the editor's to say.
  func isStray(_ w: WKWebView, _ url: URL, framed: Bool = false) -> Bool {
    guard AppDelegate.isLocalPage(url), let key = paneViews.first(where: { $0.value === w })?.key, pageStores[key] == nil else { return false }
    guard key.hasPrefix("ide:"), let page = AppDelegate.pageURL(of: key) else { return true }
    return !framed && (url.host?.lowercased() != page.host?.lowercased() || url.port != page.port)
  }
  /// A plugin's page opened logged in (2026-12-20, the page's `openPage`, `{type: 'pageCookies', seq, key, url, cookies}`):
  /// the cookies set in a store of the page's own, and only once that store says they are all set is the page told
  /// (`peixPageReady(seq, error)`), which then opens the tab — its view made then, in that store, and loaded; one already
  /// in it is loaded again. A view in another store is let go of first, to be made again in this one. The store is
  /// `nonPersistent()`: the cookies never reach the disk, nor the default store every other page and the board share — a
  /// cookie has no port, so one for 127.0.0.1 there would ride every local page's requests —, and they go with the app.
  /// Each cookie is the URL's host's alone: its domain the host, no leading dot, which Foundation reads as host-only.
  /// `shut` (2026-12-24): a page of a file's, cut off from the internet by its own address (server/aside.mjs), whose CSP
  /// holds back every request but not WebRTC, which would tell a server anything: its view makes no peer connection. Only
  /// where this WebKit can: else the page is refused, never shown half cut off.
  func pageCookies(_ seq: Int, key: String, url: String, cookies: [[String: Any]], shut: Bool = false, looks: Bool = false) {
    let answer: (String?) -> Void = { [weak self] error in
      self?.toBoard("window.peixPageReady && window.peixPageReady(\(seq), \(error.map { jsLit($0) } ?? "null"))", completionHandler: nil)
    }
    guard AppDelegate.isLoggedKey(key), let page = AppDelegate.pageURL(of: key),
          page.absoluteString == url, let host = page.host?.lowercased(), !host.isEmpty,
          page.scheme?.lowercased() == "https" || (page.scheme?.lowercased() == "http" && ["localhost", "127.0.0.1", "::1", "[::1]"].contains(host))
    else { logLine("pane: cookies refused — not a page's key, or not https"); return answer("not a page the app opens with cookies") }
    if shut, !WKPreferences().responds(to: Selector(("_setPeerConnectionEnabled:"))) { return answer("this macOS cannot cut a page off") }
    if shut { pageShut.insert(key) } else { pageShut.remove(key) }
    guard cookies.count <= AppDelegate.pageCookiesMax else { return answer("more than \(AppDelegate.pageCookiesMax) cookies") }
    var made: [HTTPCookie] = []
    for (at, given) in cookies.enumerated() {
      guard let cookie = AppDelegate.pageCookie(given, page: page, host: host) else { return answer("cookie \(at + 1): not one the app makes") }
      made.append(cookie)
    }
    let store = pageStores[key] ?? WKWebsiteDataStore.nonPersistent()
    pageStores[key] = store
    if looks { pageLooks.insert(key) } else { pageLooks.remove(key) }
    if let view = paneViews[key], view.configuration.websiteDataStore !== store { letGoOfPane(key) }
    let all = DispatchGroup()
    for cookie in made { all.enter(); store.httpCookieStore.setCookie(cookie) { all.leave() } }
    all.notify(queue: .main) { [weak self] in
      guard let self else { return }
      logLine("pane: \(made.count) cookie\(made.count == 1 ? "" : "s") set for \(host), then \(key) loads")
      if let view = self.paneViews[key] { view.load(URLRequest(url: page)) }
      answer(nil)
    }
  }
  static let pageCookiesMax = 20
  /// A cookie as the page checked it (plugins.js's `extCookies`), checked again: a token's name, a value of printable
  /// ASCII but `;`, 4096 bytes the two, a path from `/`; `secure`, `httpOnly`, `sameSite`, `expires` (epoch ms) as given.
  static func pageCookie(_ given: [String: Any], page: URL, host: String) -> HTTPCookie? {
    let token = Set("!#$%&'*+-.^_`|~0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz".unicodeScalars)
    let printable = { (text: String, space: Bool) in
      text.unicodeScalars.allSatisfy { ($0.value > 0x20 || (space && $0.value == 0x20)) && $0.value < 0x7f && $0 != ";" }
    }
    guard let name = given["name"] as? String, let value = given["value"] as? String, let path = given["path"] as? String,
          !name.isEmpty, name.unicodeScalars.allSatisfy({ token.contains($0) }), printable(value, true),
          name.utf8.count + value.utf8.count <= 4096, path.hasPrefix("/"), path.utf8.count <= 1024, printable(path, false)
    else { return nil }
    var props: [HTTPCookiePropertyKey: Any] = [.name: name, .value: value, .path: path, .domain: host, .originURL: page]
    if given["secure"] as? Bool == true { props[.secure] = "TRUE" }   // present is set, whatever it says: only when asked
    if given["httpOnly"] as? Bool == true { props[HTTPCookiePropertyKey("HttpOnly")] = "TRUE" }
    switch given["sameSite"] as? String {
    case "Lax": props[.sameSitePolicy] = HTTPCookieStringPolicy.sameSiteLax.rawValue
    case "Strict": props[.sameSitePolicy] = HTTPCookieStringPolicy.sameSiteStrict.rawValue
    default: break   // None, or not said: no policy
    }
    if let ms = (given["expires"] as? NSNumber)?.doubleValue, ms.isFinite, ms > 0 { props[.expires] = Date(timeIntervalSince1970: ms / 1000) }
    return HTTPCookie(properties: props)
  }
  /// The page's word on the pane: the open chat's pages, which of them are up and where, and which has the keys.
  /// A page shown for the first time loads then; a switch between loaded pages loads nothing. Nothing up hides the
  /// overlay and the board takes the keyboard back.
  func setPane(chat id: String?, keys: [String], places: [PanePlace], focus: String?, lowered: Bool = false) {
    paneKeys = keys
    keys.forEach(paneBack)
    pruneSurfaces(kept: keys)
    var shown: [String] = []
    for pl in places {
      if AppDelegate.isSurface(pl.key) {   // a program's picture (Surface.swift): placed as a page is, with nothing to load
        guard let view = surfaces[pl.key] else { continue }
        view.put(pl.rect, corner: pl.corner)
        paneRects[pl.key] = pl.rect
        shown.append(pl.key)
        continue
      }
      guard let url = URL(string: String(pl.key.drop(while: { $0 != ":" }).dropFirst())) else { continue }
      // a pane's page is a web page (2026-11-06): the board names its keys, and a key's URL is loaded as it is named
      guard ["http", "https"].contains(url.scheme?.lowercased() ?? "") else { logLine("pane: \(url.scheme ?? "no scheme"): not loaded — a pane shows web pages"); continue }
      if !paneKeys.contains(pl.key) { paneKeys.append(pl.key) }
      let (w, fresh) = paneView(for: pl.key)
      let first = AppDelegate.whereIt(was: pl.at, page: url, key: pl.key)
      if fresh { paneLoads[pl.key] = PaneLoad(up: false); w.load(URLRequest(url: first)) }   // down till there is something to see
      if let c = paneFrameC[pl.key] {
        c[0].constant = max(0, pl.rect.minX); c[1].constant = max(0, pl.rect.minY)
        c[2].constant = max(1, pl.rect.width); c[3].constant = max(1, pl.rect.height)
      }
      if AppDelegate.isSlack(pl.key) { w.pageZoom = min(1, max(0.5, pl.rect.width / AppDelegate.slackWide)) }
      paneRects[pl.key] = pl.rect
      shown.append(pl.key)
      tellPaneUrl(pl.key, w.url?.absoluteString ?? first.absoluteString)
      tellLoadAgain(pl.key)
    }
    let was = paneShownKeys, wasFocus = paneFocus
    for (key, v) in paneViews { v.isHidden = !shown.contains(key) || paneCovered(key) }
    paneShownKeys = shown
    for (key, view) in surfaces {
      if shown.contains(key) { raiseSurface(key, view) } else if !view.isHidden { hideSurface(key, view, still: lowered) }
    }
    paneOverlay.isHidden = shown.isEmpty && !surfaces.values.contains { !$0.isHidden }   // …the last one hides itself
    paneFocus = focus.flatMap { shown.contains($0) ? $0 : nil }   // none: the board keeps the keys, a page beside them or not
    layoutFindBar()
    guard shown != was || paneFocus != wasFocus else { return }
    closeFind(focusPage: false)
    window.makeFirstResponder(keysView)
    tellPane()
    logLine("pane: \(shown.isEmpty ? "hidden" : shown.joined(separator: " | ")) focus=\(paneFocus ?? "-") pages=\(keys.count)")
  }
  /// The page cannot see the pane — native views over its chat column — so it is told whether one is up and where
  /// the focused one starts (points, which are the board view's CSS px). window.peix reports it for the harness.
  func tellPane() {
    let left = (paneTarget.flatMap { paneRects[$0]?.minX } ?? 0) / zoom
    toBoard("window.peixPane && window.peixPane(\(paneOverlay.isHidden ? "false" : "true"), \(Int(left)))", completionHandler: nil)
  }
  /// Where a page is now, for the strip to show and copy — with the key it belongs to, since the board may have
  /// moved on to another tab by the time a load finishes. Sent on every pane message too: a board reload forgets it.
  func tellPaneUrl(_ key: String, _ url: String?) {
    guard let url = url, !url.isEmpty else { return }
    toBoard("window.peixPaneUrl && window.peixPaneUrl(\(jsLit(key)), \(jsLit(url)))", completionHandler: nil)
  }
  // ⌘W in VS Code Web with no editor open closes its tab (2026-10-14), as it closes desktop VS Code's window. A page
  // in the pane hears ⌘W before the Window menu does — AppKit offers a key equivalent to the key window's views first,
  // and WKWebView takes it for the page, handing it back only when the page leaves it alone — and the workbench never
  // leaves it: its close-editor is ⌘W with no condition, so with nothing to close the key was swallowed. This script
  // takes ⌘W first only when the editor area is empty, one group and no editor in it: the editor part's own `empty`
  // (its isEmpty, `count === 1 && activeGroup.isEmpty`, which VS Code's CSS styles by — 1.139 to 1.141 alike). The
  // board then drops the tab of the view it came from, by its key. An editor open, ⌘W is VS Code's; a key held down is
  // one press; an event the page made itself (a webview's keys, passed on) is left alone.
  static let editorEmptyScript = """
    addEventListener('keydown', e => {
      if (!e.isTrusted || !e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'w') return;
      const parts = document.querySelectorAll('.monaco-workbench .part.editor > .content');
      if (parts.length !== 1 || !parts[0].classList.contains('empty')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) webkit.messageHandlers.peixPaneClose.postMessage('empty');
    }, true);
    """
  /// The editor's views (`ide:`) get the script and its handler — once per content controller, should views share one.
  private func closeWhenEmpty(_ w: WKWebView, _ key: String) {
    let ucc = w.configuration.userContentController
    guard key.hasPrefix("ide:"), !ucc.userScripts.contains(where: { $0.source == AppDelegate.editorEmptyScript }) else { return }
    ucc.addUserScript(WKUserScript(source: AppDelegate.editorEmptyScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    ucc.add(EditorEmpty { [weak self] in self?.editorEmpty($0) }, name: "peixPaneClose")
  }
  /// Heard from an editor's view: its main frame, at the origin of the page its key opened, and nothing else.
  private func editorEmpty(_ m: WKScriptMessage) {
    let o = m.frameInfo.securityOrigin
    guard let key = paneViews.first(where: { $0.value === m.webView })?.key, key.hasPrefix("ide:"),
          let page = URL(string: String(key.dropFirst(4))), m.frameInfo.isMainFrame, o.host == page.host, o.port == page.port ?? 0 else { return }
    logLine("pane: ⌘W on an empty editor — \(key) closed")
    toBoard("window.peixPaneClose && window.peixPaneClose(\(jsLit(key)))", completionHandler: nil)
  }
  /// ‹ › ↻ ↗ from the strip, for the page on top — or for the page `key` names: its address edited in the strip
  /// (2026-10-27), `go` loads what was typed in that view, its history kept, and `keys` hands the page the keys back.
  func paneNav(_ what: String, key: String? = nil, url: String? = nil) {
    guard let key = key ?? paneTarget, let w = paneViews[key] else { return }
    switch what {
    case "retry": paneRetry(key)
    case "under": paneBackUnder(key)
    case "stop": paneStop(key)
    case "closed": paneClosed(key)
    case "reload" where paneLoads[key]?.why != nil: paneRetry(key)
    case "back": w.goBack()
    case "forward": w.goForward()
    case "reload": w.reload()
    case "external": if let u = paneLoads[key]?.url ?? w.url { handOn(u, from: "the strip's ↗") }   // a data: or blob: page has nowhere to go
    case "go":
      guard let u = url.flatMap({ URL(string: $0) }), ["http", "https"].contains(u.scheme?.lowercased() ?? "") else { return }
      // a web address typed over a page of this Mac's: its tab's store has no login of yours, so a tab of its own
      if w.configuration.websiteDataStore === localStore, !AppDelegate.isLocalPage(u) { return paneOpen(w, u, behind: false) }
      paneDelegate.pressed.insert(ObjectIdentifier(w))   // typed, or a link of the board's
      w.load(URLRequest(url: u)); if !w.isHidden { window.makeFirstResponder(w) }
    case "keys": if !w.isHidden { window.makeFirstResponder(w) }
    case "end":   // a plugin's page closed (2026-12-24): its view and its login, which nobody can come back to
      guard AppDelegate.isLoggedKey(key), !paneShownKeys.contains(key) else { return }
      letGoOfPane(key); pageStores[key] = nil; pageShut.remove(key); pageLooks.remove(key)
    default: break
    }
  }
}

/// The pane's own delegate: it navigates *inside* the pane (the board's delegate would send every
/// non-local link to the system browser), keeps GitHub's target=_blank links in the pane — a web
/// view with no UI delegate silently drops those — and hands non-web schemes (mailto:, vscode:) out.
final class PaneDelegate: NSObject, WKNavigationDelegate, WKUIDelegate {
  var open: ((WKWebView, URL, Bool) -> Void)?   // a new window's web page, to the board, behind or not (AppDelegate.paneOpen)
  var linkOut: ((URL, @escaping (Bool) -> Void) -> Void)?   // whether a link out goes to the browser, the board's word (AppDelegate.paneLinkOut)
  var strays: ((WKWebView, URL, Bool) -> Bool)?   // whether it is a page of this Mac's that view may not take, in a frame or not (AppDelegate.isStray)
  var isLocal: ((WKWebView) -> Bool)?   // whether that view is in the store this Mac's pages share
  var loads: ((WKWebView, AppDelegate.LoadStep) -> Void)?   // a load's steps, for its tab to say (AppDelegate.paneLoad)
  var gestured: ((WKWebView) -> Bool)?   // a press or a key of the user's in that view within the second (AppDelegate.gestureAt)
  // A file saved off a page (Downloads.swift)
  var lately: ((WKWebView) -> Bool)?   // …a press or a key there within five: a file the page makes first comes a little after
  var told: ((String, String, String?) -> Void)?   // what became of a file, for the board to say: its name, saving, saved, failed or refused, its path or why
  var pressed: Set<ObjectIdentifier> = []   // the views whose load on its way followed a press of yours, its redirects with it
  var saving: [(download: WKDownload, file: URL)] = []
  /// A page's new window — a link with target=_blank, a window.open — is a tab of the chat's own, as a browser's new tab
  /// (2026-10-21). It was loaded in the view it came from: VS Code Web opens every link out that way, and the editor's
  /// tab has no strip, so GitHub filled its half with no address and no way back. Not a web page: loaded here, where
  /// the policy below hands it on or not.
  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
               for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    guard let url = navigationAction.request.url else { return nil }
    if let open, ["http", "https"].contains(url.scheme?.lowercased() ?? "") { open(webView, url, PaneDelegate.behind(navigationAction)) }
    else { webView.load(URLRequest(url: url)) }
    return nil
  }
  /// A link ⌘-clicked (2026-12-10), as a browser's: a tab beside, the page staying in front — ⇧⌘ brings it forward.
  static func behind(_ action: WKNavigationAction) -> Bool {
    action.navigationType == .linkActivated && action.modifierFlags.contains(.command) && !action.modifierFlags.contains(.shift)
  }
  /// What a page in the pane may hand to another app (2026-10-14): a link clicked in its own main frame — not a script, a
  /// redirect or a frame inside it — and only to these, mail, the editors and GitHub Desktop. Any other scheme not the
  /// web's is cancelled: every one went to NSWorkspace, file: included, with no click at all. A script's click() is a
  /// link clicked to WebKit, so the click must be the user's (2026-11-06): a press or a key in that view a moment before.
  static let outSchemes = kHandOn.subtracting(["http", "https"])
  /// …and asked about first (2026-11-27, an outside audit's note), as a browser asks before it hands a link to an app: a
  /// sheet naming the app and the whole link. A page can lay a link over its whole view, and one click was enough.
  static func askOut(_ url: URL, from webView: WKWebView) {
    let scheme = url.scheme?.lowercased() ?? "", site = webView.url?.host ?? "this page"
    let app = NSWorkspace.shared.urlForApplication(toOpen: url).map { FileManager.default.displayName(atPath: $0.path) }
    let alert = NSAlert()
    alert.messageText = app.map { "Open \($0)?" } ?? "Open a link to another app?"
    var link = url.absoluteString
    if link.count > 400 { link = String(link.prefix(400)) + "…" }
    alert.informativeText = "\(site) wants to open this in \(app ?? "an app for \(scheme):"):\n\n\(link)"
    alert.addButton(withTitle: "Open")
    alert.addButton(withTitle: "Cancel")
    logLine("pane: \(scheme): asked before it is handed on, from \(site)")
    let then = { (r: NSApplication.ModalResponse) in
      if r == .alertFirstButtonReturn { handOn(url, from: "a page in the pane") } else { logLine("pane: \(scheme): not opened — cancelled") }
    }
    if let w = webView.window, w.attachedSheet == nil { alert.beginSheetModal(for: w, completionHandler: then) }
    else { logLine("pane: \(scheme): not opened — a sheet is up already") }
  }
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
               decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
    if let url = action.request.url, let scheme = url.scheme?.lowercased(), !["http", "https", "about", "blob", "data"].contains(scheme) {
      let clicked = action.navigationType == .linkActivated && action.sourceFrame.isMainFrame, yours = gestured?(webView) ?? false
      if clicked && yours && PaneDelegate.outSchemes.contains(scheme) { PaneDelegate.askOut(url, from: webView) }
      else { logLine("pane: \(scheme): not opened, from \(webView.url?.host ?? "?") — \(!clicked ? "no link clicked in the page" : !yours ? "no click or key of yours there" : "not a scheme handed on")") }
      return decisionHandler(.cancel)
    }
    // A page of this Mac's, in a view whose store has the web's logins and the editor's token: a tab of its own, in the
    // store such pages share. In a frame of a web page it is not loaded.
    let framed = action.targetFrame?.isMainFrame == false
    if let url = action.request.url, ["http", "https"].contains(url.scheme?.lowercased() ?? ""), strays?(webView, url, framed) == true {
      if framed { logLine("pane: \(url.host ?? "?") in a frame of \(webView.url?.host ?? "?") — not loaded") }
      else { open?(webView, url, PaneDelegate.behind(action)) }
      return decisionHandler(.cancel)
    }
    // A file: a link with a `download`, one the page's script made (2026-12-26). At a press of yours, no other.
    if action.shouldPerformDownload {
      guard lately?(webView) ?? false else { unasked(webView); return decisionHandler(.cancel) }
      return decisionHandler(.download)
    }
    if !framed {
      if gestured?(webView) ?? false { pressed.insert(ObjectIdentifier(webView)) }
      else if !webView.isLoading { pressed.remove(ObjectIdentifier(webView)) }   // loading: a redirect, which goes with what it redirects
    }
    // A link ⌘-clicked or ⇧⌘-clicked in a page (2026-12-10): a tab of its own, as a browser's — beside, the page staying
    // in front, or brought forward. The board decides, its own sites or the browser, as for a new window. Only a press of
    // yours there (a script's click() with metaKey is the page's), and only the web's: the rest is the policy above's.
    if let url = action.request.url, let open, action.navigationType == .linkActivated, action.modifierFlags.contains(.command),
       ["http", "https"].contains(url.scheme?.lowercased() ?? ""), gestured?(webView) ?? false {
      open(webView, url, PaneDelegate.behind(action))
      return decisionHandler(.cancel)
    }
    // A link to another site clicked in a page (2026-10-21): the board says whether it goes to the browser — Settings ›
    // General › Links, *in the browser* but for the sites it keeps. The page's own site, a script, a redirect, a frame:
    // here, as ever. A new window's link is the board's already (open, above).
    if let url = action.request.url, let ask = linkOut, action.navigationType == .linkActivated, action.targetFrame?.isMainFrame == true,
       url.host?.lowercased() != webView.url?.host?.lowercased(), gestured?(webView) ?? false {   // a script's: here, as a redirect
      return ask(url) { [weak self] out in
        if out { logLine("pane: a link to \(url.host ?? "?") — to the browser"); handOn(url, from: "a page in the pane") }
        // off a page of this Mac's, whose store has no login of yours: a tab of its own, in the web's
        let apart = !out && !AppDelegate.isLocalPage(url) && self?.isLocal?(webView) == true
        if apart { self?.open?(webView, url, false) }
        decisionHandler(out || apart ? .cancel : .allow)
      }
    }
    decisionHandler(.allow)
  }
  func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { loads?(webView, .start) }
  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { pressed.remove(ObjectIdentifier(webView)); loads?(webView, .commit) }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loads?(webView, .done) }
  /// Part of it is there: what came is shown, as a browser does.
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { loads?(webView, .done) }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    if !isCancelled(error) { pressed.remove(ObjectIdentifier(webView)) }   // cancelled: another load took its place
    loads?(webView, .failed(error))
  }
  /// A page's web process gone: WebKit leaves the view blank and reloads nothing — the editor most of all, the
  /// heaviest page there is.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    logLine("pane: the web process of \(webView.url?.absoluteString ?? "?") ended — reloading it")
    webView.reload()
  }
  // What a browser tab does and a web view does not until asked (2026-10-03): an <input type=file> opens the system's
  // panel — GitHub's "attach files" did nothing — and alert(), confirm() and prompt() are sheets over the window:
  // without them alert() was silent and confirm() always said no, so a GitHub button that asks first never went on.
  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo,
               completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void) {
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection
    panel.canChooseDirectories = parameters.allowsDirectories
    panel.canChooseFiles = true
    guard let w = webView.window else { return completionHandler(panel.runModal() == .OK ? panel.urls : nil) }
    panel.beginSheetModal(for: w) { completionHandler($0 == .OK ? panel.urls : nil) }
  }
  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
               completionHandler: @escaping @MainActor @Sendable () -> Void) {
    sheet(alert(frame, message, ["OK"]), over: webView) { _ in completionHandler() }
  }
  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
               completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
    sheet(alert(frame, message, ["OK", "Cancel"]), over: webView) { completionHandler($0 == .alertFirstButtonReturn) }
  }
  func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo,
               completionHandler: @escaping @MainActor @Sendable (String?) -> Void) {
    let a = alert(frame, prompt, ["OK", "Cancel"])
    let field = NSTextField(string: defaultText ?? ""); field.frame = NSRect(x: 0, y: 0, width: 280, height: 24)
    a.accessoryView = field; a.window.initialFirstResponder = field
    sheet(a, over: webView) { completionHandler($0 == .alertFirstButtonReturn ? field.stringValue : nil) }
  }
  private func alert(_ frame: WKFrameInfo, _ text: String, _ buttons: [String]) -> NSAlert {
    let a = NSAlert()
    a.messageText = frame.securityOrigin.host.isEmpty ? "This page says" : "\(frame.securityOrigin.host) says"
    a.informativeText = text
    for b in buttons { a.addButton(withTitle: b) }
    return a
  }
  private func sheet(_ a: NSAlert, over v: WKWebView, _ done: @escaping (NSApplication.ModalResponse) -> Void) {
    if let w = v.window { a.beginSheetModal(for: w, completionHandler: done) } else { done(a.runModal()) }
  }
}

/// What an editor's view says when ⌘W finds it empty (2026-10-14, AppDelegate.closeWhenEmpty): a page in the pane is not
/// the board, so it is heard apart from the board's bridge.
final class EditorEmpty: NSObject, WKScriptMessageHandler {
  private let heard: (WKScriptMessage) -> Void
  init(_ heard: @escaping (WKScriptMessage) -> Void) { self.heard = heard }
  func userContentController(_ ucc: WKUserContentController, didReceive m: WKScriptMessage) { heard(m) }
}

/// The pane's overlay covers the whole window so each page can sit where the board puts it. A click that lands on
/// none of them belongs to the board underneath, so the overlay never claims one for itself.
final class PaneOverlay: NSView {
  override func hitTest(_ point: NSPoint) -> NSView? { let v = super.hitTest(point); return v === self ? nil : v }
}

/// A page on show and the rect the board gave it, in the board view's CSS px (points here); `at`, where it last was.
struct PanePlace { let key: String; let rect: CGRect; var corner: CGFloat = 0; var at: String? = nil }
