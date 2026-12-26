// A page on its way, as the board's tab says it (2026-12-24, the page's js/chat/waiting.js).
import Cocoa
import WebKit

/// A page being loaded, or one that could not be: none once it is there.
struct PaneLoad {
  var part = 0.0        // how much of it is in, as WebKit guesses
  var told = 0.0        // …and as the board was last told
  var up: Bool          // whether its view has something to show: this page, or the one it was on before
  var why: String?      // why it did not open
  var url: URL?         // …and what did not
}

extension AppDelegate {
  // Every step crosses the bridge as `peixPaneLoad(key, what, value)`: `start` (is there a page to see under it),
  // `progress` (a share of one), `up` once there is something to see, `done`, `failed` ({why, back}: whether the page it
  // was on is still there). A view with nothing in it, or whose page did not open, is down: the tab's own words are the
  // board's to draw where it would be, and Esc, Cancel and Retry the board's to hear. When there is a page the view comes
  // up, and the board says whether the keys go to it (`nav`'s `keys`): only if they were waiting there.
  enum LoadStep { case start, commit, done, failed(Error) }

  func paneLoad(_ view: WKWebView, _ step: LoadStep) {
    guard let key = paneViews.first(where: { $0.value === view })?.key else { return }
    switch step {
    case .start:
      paneLoads[key] = PaneLoad(up: paneSeen.contains(key))
      tellLoad(key, "start", paneSeen.contains(key) ? "true" : "false")
    case .commit:
      paneSeen.insert(key)
      paneLoads[key, default: PaneLoad(up: true)].up = true
      uncover(key)
      tellLoad(key, "up")
    case .done:
      paneLoads[key] = nil
      tellLoad(key, "done")
    case .failed(let error):
      let said = error as NSError
      let seen = paneSeen.contains(key)
      // WebKit's own code for a load it gave up for another end, a download or a link handed on: nothing to say over a page
      let handedOn = said.domain == "WebKitErrorDomain" && said.code == 102
      if isCancelled(error) || (handedOn && seen) {
        if seen { paneLoads[key] = nil; tellLoad(key, "done") }
        return   // …and with none under it, whatever cancelled it starts another, or lets the view go
      }
      let url = said.userInfo[NSURLErrorFailingURLErrorKey] as? URL ?? view.url ?? AppDelegate.pageURL(of: key)
      let why = handedOn ? "It is a file to download, not a page to show." : error.localizedDescription
      logLine("pane: could not load \(url?.host ?? "?"): \(why)")
      paneLoads[key] = PaneLoad(up: false, why: why, url: url)
      if paneShownKeys.contains(key) {
        view.isHidden = true
        if let held = window.firstResponder as? NSView, held.isDescendant(of: view) { window.makeFirstResponder(web) }
        layoutFindBar()
      }
      tellFailed(key)
    }
  }
  /// How much of it is in, a step at a time: WebKit's guess moves many times a second.
  func paneProgress(_ key: String, _ part: Double) {
    guard var load = paneLoads[key], load.why == nil else { return }
    load.part = part
    if part - load.told >= 0.04 { load.told = part; tellLoad(key, "progress", String(format: "%.2f", part)) }
    paneLoads[key] = load
  }
  /// Whether a page has nothing to show, so that the board's words are in its place.
  func paneCovered(_ key: String) -> Bool { paneLoads[key].map { !$0.up } ?? false }
  /// Where the keys are to be: the page the board says, once there is one to have them, else the board.
  var keysView: NSView { paneFocus.flatMap { paneCovered($0) ? nil : paneBox($0) } ?? web }
  /// The view up, where its place is on show.
  private func uncover(_ key: String) {
    guard paneShownKeys.contains(key), let view = paneViews[key], view.isHidden else { return }
    view.isHidden = false
    layoutFindBar()
  }
  /// A page asked for again, its reason with it: what did not open, not the page it was on before.
  func paneRetry(_ key: String) {
    guard let view = paneViews[key], let url = paneLoads[key]?.url ?? view.url ?? AppDelegate.pageURL(of: key) else { return }
    paneLoads[key] = nil
    paneDelegate.pressed.insert(ObjectIdentifier(view))   // Retry on a file is a press for it
    view.load(URLRequest(url: url))
  }
  /// Back to the page under one that did not open.
  func paneBackUnder(_ key: String) {
    guard paneSeen.contains(key), paneLoads[key]?.why != nil else { return }
    paneLoads[key] = nil
    uncover(key)
    tellLoad(key, "done")
  }
  /// A load let go of by its Cancel, or with its tab: a view that never showed anything goes with it.
  func paneStop(_ key: String) {
    guard let view = paneViews[key] else { return }
    view.stopLoading()
    if !paneSeen.contains(key) { letGoOfPane(key) }
  }
  /// Said again with every pane message: a board just reloaded knows of none.
  func tellLoadAgain(_ key: String) {
    guard let load = paneLoads[key] else { return }
    if load.why != nil { return tellFailed(key) }
    tellLoad(key, "start", load.up ? "true" : "false")
    tellLoad(key, "progress", String(format: "%.2f", load.part))
  }
  private func tellFailed(_ key: String) {
    tellLoad(key, "failed", "{ why: \(jsLit(paneLoads[key]?.why ?? "")), back: \(paneSeen.contains(key)) }")
  }
  private func tellLoad(_ key: String, _ what: String, _ value: String = "null") {
    toBoard("window.peixPaneLoad && window.peixPaneLoad(\(jsLit(key)), \(jsLit(what)), \(value))", completionHandler: nil)
  }
}
