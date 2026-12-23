// ⌘F on a page in the pane.
import Cocoa
import WebKit

extension AppDelegate {
  // ---- find in page ------------------------------------------------------------------------------
  // The board has one find box, where the keys are, and one word for all of it (public/js/find/). A page in the pane is a
  // native view over the board, so over one the box is this bar: in the same place — the top right of the page that has the
  // keys, from the rect the board last gave it — and in the same dress, its colours the board's as it comes up
  // (`peixFindBar`), on the board's word, which it gives back as it is typed (`peixFindWord`). WKWebView's
  // `find(_:configuration:)` steps the matches (it selects one and scrolls to it); it says only whether there is one, so
  // how many, and which this is, are counted on the page (`kFindCount`). It lives in the window's content view, added after
  // the pane, so a web view made later cannot cover it.
  // ⏎ / ⇧⏎ and ⌘G / ⇧⌘G step, Esc closes it (the pane stays — that Esc never reaches the page), a miss is None in red.

  var findOn: Bool { findBar != nil && !findBar.isHidden }

  /// Whether the keys are a page's in the pane, or its find bar's: else ⌘F is the board's.
  var keysOnPage: Bool {
    guard paneOverlay != nil, !paneOverlay.isHidden, let first = window.firstResponder as? NSView else { return false }
    if first is SurfaceView { return false }   // a program's picture has no words to find
    return first.isDescendant(of: paneOverlay) || first.isDescendant(of: findBar)
  }

  private static let findWorld = WKContentWorld.world(name: "find")

  func buildFindBar() {
    findBar = NSView()
    findBar.wantsLayer = true
    findBar.layer?.cornerRadius = 10
    findBar.layer?.cornerCurve = .continuous
    findBar.layer?.borderWidth = 1
    findBar.layer?.shadowOpacity = 0.3
    findBar.layer?.shadowRadius = 9
    findBar.layer?.shadowOffset = CGSize(width: 0, height: -5)
    findBar.translatesAutoresizingMaskIntoConstraints = false
    findBar.isHidden = true

    findField = NSTextField()
    findField.placeholderString = "On this page"
    findField.setAccessibilityLabel("Find on this page")
    findField.delegate = self
    findField.isBordered = false
    findField.drawsBackground = false
    findField.focusRingType = .none
    findField.font = NSFont.systemFont(ofSize: 13)
    findField.lineBreakMode = .byTruncatingTail
    findField.cell?.isScrollable = true
    findField.setContentHuggingPriority(.defaultLow, for: .horizontal)
    findField.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)

    findCount = NSTextField(labelWithString: "")
    findCount.font = NSFont.monospacedDigitSystemFont(ofSize: 12, weight: .regular)
    findCount.setContentHuggingPriority(.required, for: .horizontal)

    let glass = NSImageView(image: findGlyph("magnifyingglass", 11, "Find"))
    let up = findStep("chevron.up", "The match above · ⇧⏎ · ⇧⌘G", #selector(findPrevious(_:)))
    let down = findStep("chevron.down", "The match below · ⏎ · ⌘G", #selector(findNext(_:)))
    let shut = findStep("xmark", "Close · esc", #selector(findDone(_:)))
    findButtons = [glass, up, down, shut]

    let stack = NSStackView(views: [glass, findField, findCount, up, down, shut])
    stack.orientation = .horizontal
    stack.spacing = 2
    stack.setCustomSpacing(7, after: glass)
    stack.setCustomSpacing(6, after: findField)
    stack.setCustomSpacing(6, after: findCount)
    stack.edgeInsets = NSEdgeInsets(top: 4, left: 11, bottom: 4, right: 4)
    stack.translatesAutoresizingMaskIntoConstraints = false
    findBar.addSubview(stack)
    content.addSubview(findBar)
    findWide = findBar.widthAnchor.constraint(equalToConstant: 320)
    findRightC = findBar.trailingAnchor.constraint(equalTo: content.leadingAnchor, constant: 0)
    findTopC = findBar.topAnchor.constraint(equalTo: paneOverlay.topAnchor, constant: 8)   // the page's rect is in the overlay's terms
    NSLayoutConstraint.activate([
      stack.leadingAnchor.constraint(equalTo: findBar.leadingAnchor), stack.trailingAnchor.constraint(equalTo: findBar.trailingAnchor),
      stack.topAnchor.constraint(equalTo: findBar.topAnchor), stack.bottomAnchor.constraint(equalTo: findBar.bottomAnchor),
      findBar.heightAnchor.constraint(equalToConstant: 34), findWide, findRightC, findTopC
    ])
  }
  /// The bar sits over the top right of the page that has the keys — whichever half that is.
  func layoutFindBar() {
    guard findBar != nil, let r = paneTarget.flatMap({ paneRects[$0] }) else { return }
    findRightC.constant = r.maxX - 14
    findTopC.constant = r.minY + 8
    findWide.constant = max(180, min(320, r.width - 28))
  }

  private func findGlyph(_ symbol: String, _ size: CGFloat, _ said: String) -> NSImage {
    let image = NSImage(systemSymbolName: symbol, accessibilityDescription: said) ?? NSImage()
    return image.withSymbolConfiguration(.init(pointSize: size, weight: .medium)) ?? image
  }
  private func findStep(_ symbol: String, _ tip: String, _ action: Selector) -> NSButton {
    let b = NSButton(image: findGlyph(symbol, 10.5, tip), target: self, action: action)
    b.isBordered = false
    b.toolTip = tip
    NSLayoutConstraint.activate([b.widthAnchor.constraint(equalToConstant: 26), b.heightAnchor.constraint(equalToConstant: 26)])
    return b
  }

  /// The bar in the board's colours, as it says them: `{word, dark, raise, edge, ink, muted, miss}`, each `[r, g, b, a]`.
  private func dressFind(_ look: [String: Any]) {
    func color(_ name: String) -> NSColor? {
      guard let c = look[name] as? [Double], c.count == 4 else { return nil }
      return NSColor(srgbRed: c[0] / 255, green: c[1] / 255, blue: c[2] / 255, alpha: c[3] / 255)
    }
    findBar.appearance = NSAppearance(named: look["dark"] as? Bool == true ? .darkAqua : .aqua)
    findBar.layer?.backgroundColor = (color("raise") ?? .windowBackgroundColor).cgColor
    findBar.layer?.borderColor = (color("edge") ?? .separatorColor).cgColor
    findField.textColor = color("ink") ?? .labelColor
    findMuted = color("muted") ?? .secondaryLabelColor
    findMiss = color("miss") ?? .systemRed
    for view in findButtons {
      (view as? NSButton)?.contentTintColor = findMuted
      (view as? NSImageView)?.contentTintColor = findMuted
    }
  }

  /// The bar up on the board's word, in its colours; `then` once it is.
  private func openFind(_ then: @escaping () -> Void) {
    toBoard("window.peixFindBar && window.peixFindBar()") { [weak self] said, _ in
      guard let self, !self.paneOverlay.isHidden else { return }
      let look = said as? [String: Any] ?? [:]
      self.dressFind(look)
      if let word = look["word"] as? String, !word.isEmpty { self.findQuery = word }
      self.findBar.isHidden = false
      self.findField.stringValue = self.findQuery
      self.sayFind(nil)
      then()
    }
  }

  /// ⌘F, the Edit menu's too: the page's when it has the keys, else the board's — and the page's again when the board has
  /// nothing there to search: the keys on a page's own tab. The bar comes up with the word selected, so typing replaces it.
  @objc func findInPage(_ sender: Any?) {
    orBoard("KeyF", "cmd") { me in
      me.openFind {
        me.window.makeFirstResponder(me.findField)
        me.findField.currentEditor()?.selectAll(nil)
        me.runFind(fromTop: true, forward: true)
      }
    }
  }
  @objc func findNext(_ sender: Any?) { orBoard("KeyG", "cmd") { $0.stepFind(forward: true) } }
  @objc func findPrevious(_ sender: Any?) { orBoard("KeyG", "cmdshift") { $0.stepFind(forward: false) } }
  @objc func findDone(_ sender: Any?) { closeFind() }

  private func orBoard(_ code: String, _ mods: String, _ onPage: @escaping (AppDelegate) -> Void) {
    if keysOnPage { return onPage(self) }
    toBoard("!!(window.peixKey && window.peixKey('\(code)', '\(mods)'))") { [weak self] took, _ in
      guard let self else { return }
      if took as? Bool == true { return self.closeFind(focusPage: false) }   // one box at a time
      guard !self.paneOverlay.isHidden, let page = self.paneTarget, !page.hasPrefix("ide:") else { return }
      onPage(self)
    }
  }

  /// ⌘G with the bar closed opens it again rather than searching invisibly — on the board's word.
  func stepFind(forward: Bool) {
    guard !paneOverlay.isHidden, paneTarget != nil else { return }
    if findOn { return runFind(fromTop: false, forward: forward) }
    openFind { [weak self] in self?.runFind(fromTop: false, forward: forward) }
  }

  func controlTextDidChange(_ note: Notification) {
    guard (note.object as? NSTextField) === findField else { return }
    findQuery = findField.stringValue
    toBoard("window.peixFindWord && window.peixFindWord(\(jsLit(findQuery)))")
    runFind(fromTop: true, forward: true)
  }

  /// One pass over the page on top. A query that just changed starts from the top of the document — that means
  /// dropping the selection first, since WebKit's find carries on from wherever the last match left it.
  private func runFind(fromTop: Bool, forward: Bool) {
    guard !paneOverlay.isHidden, let w = paneTarget.flatMap({ paneViews[$0] }) else { return }
    findAsked += 1
    let q = findQuery.trimmingCharacters(in: .whitespaces), asked = findAsked
    guard !q.isEmpty else { sayFind(nil); clearFindSelection(); return }
    let go = { [weak self] in
      let cfg = WKFindConfiguration()
      cfg.backwards = !forward
      cfg.caseSensitive = false
      cfg.wraps = true
      w.find(q, configuration: cfg) { res in
        guard let self, self.findAsked == asked else { return }
        if res.matchFound { self.countFind(w, q, asked) } else { self.sayFind([0, 0]) }
      }
    }
    if fromTop { w.evaluateJavaScript(kDropSelection) { _, _ in go() } } else { go() }
  }

  private func countFind(_ w: WKWebView, _ q: String, _ asked: Int) {
    w.callAsyncJavaScript(kFindCount, arguments: ["q": q, "max": kFindMax], in: nil, in: AppDelegate.findWorld) { [weak self] res in
      guard let self, self.findAsked == asked, self.findOn else { return }
      let said = (try? res.get()) as? [Int]
      self.sayFind(said?.first ?? 0 > 0 ? said : nil)   // found where the count does not look: no number rather than a wrong one
    }
  }

  /// `[at, total]` in words; nil for nothing to say.
  private func sayFind(_ said: [Int]?) {
    let none = said.map { $0[1] == 0 } ?? false
    findCount.stringValue = said.map { none ? "None" : "\($0[0]) of \($0[1])\($0[1] >= kFindMax ? "+" : "")" } ?? ""
    findCount.textColor = none ? findMiss : findMuted
  }

  private func clearFindSelection() {
    paneTarget.flatMap({ paneViews[$0] })?.evaluateJavaScript(kDropSelection, completionHandler: nil)
  }

  /// The bar goes, the match's highlight with it (it is the page's selection), and the page takes the keyboard back.
  /// `focusPage` is false when the caller is about to hand the keyboard somewhere itself.
  func closeFind(focusPage: Bool = true) {
    guard findOn else { return }
    findBar.isHidden = true
    findAsked += 1
    clearFindSelection()
    guard focusPage else { return }
    let page = paneOverlay.isHidden ? nil : paneFocus.flatMap({ paneBox($0) })
    window.makeFirstResponder(page ?? web)
  }
}
