// The window's lights: on the board's own top row in a window (2026-11-27), and filled, a title strip that comes down
// with the menu bar (2026-10-13).
import Cocoa

extension AppDelegate {
  // ---- the lights ----------------------------------------------------------------------------------
  // (2026-10-13) Filled, the window is borderless: no title bar, no lights, and the one way out in sight was View's item
  // behind the hidden menu bar. So the lights come down with the menu bar, as the system's full screen shows its title
  // bar: when the menu bar comes out — after its hold at the top edge (menuOut; beside a housing a touch, till 2026-11-01) — a
  // strip slides in under it, the three lights on the left and the window's title (the page's chat) in the middle,
  // over the board and the pane's pages alike. Green leaves the fill, yellow minimizes, red quits the app
  // (2026-10-13: the window is the app, so its close is the app's). While the strip is down the menu bar is held out (fillOptions), or it would slide away as the
  // pointer left it for the lights; both go once the pointer is below the strip. Drawn here (LightButton): a
  // borderless window's standard buttons only beep, and show no marks outside a title bar.

  /// The lights' part of dockTick. Down when the pointer is within the menu bar's height of the top and the menu bar is
  /// out — the system asked only then, so the tick costs nothing more anywhere else; up when the pointer is below the
  /// strip or off the screen, but not while a menu of the app's is open (the run loop is tracking it).
  func lightsTick(_ p: NSPoint, _ f: NSRect) {
    let on = f.insetBy(dx: -2, dy: -2).contains(p)
    if lightsOut {
      if !on || p.y < f.maxY - lightsBand, RunLoop.current.currentMode != .eventTracking { lightsUp("the pointer left") }
    } else if on, p.y >= f.maxY - fillMenuH, NSMenu.menuBarVisible() { lightsDown() }
  }
  func lightsDown() {
    let top = fillMenuH
    lightsBand = top + AppDelegate.lightsH + 12
    lightsTitle.stringValue = window.title
    lightsOut = true
    NSApp.presentationOptions = fillOptions()
    lightsGroup.hover = false
    lights.alphaValue = 0; lights.isHidden = false
    let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion   // Reduce Motion: a fade, no slide
    lightsTopC.constant = still ? top : top - 6
    NSAnimationContext.runAnimationGroup { ctx in
      ctx.duration = 0.18
      ctx.timingFunction = CAMediaTimingFunction(name: .easeOut)
      lights.animator().alphaValue = 1
      lightsTopC.animator().constant = top
    }
    logLine("fill: lights down (menu bar \(Int(top)) pt)")
  }
  /// The strip up and the menu bar let go: auto-hidden again, and hidden outright once the system has hidden it with
  /// the pointer below its strip (dockTick). Not tucked (2026-11-01; beside a housing it was, half a second on, and the
  /// log never once found the bar out then): forced, it would pull the bar from under a status item's menu the pointer
  /// went down into, which the run loop does not track.
  func lightsUp(_ why: String) {
    guard lightsOut else { return }
    lightsOut = false
    lightsGroup.hover = false
    if fillSaved != nil { NSApp.presentationOptions = fillOptions() }
    NSAnimationContext.runAnimationGroup({ ctx in ctx.duration = 0.15; lights.animator().alphaValue = 0 }, completionHandler: { [weak self] in
      guard let self, !self.lightsOut else { return }
      self.lights.isHidden = true
    })
    logLine("fill: lights up (\(why))")
  }
  /// Yellow: a borderless window cannot be miniaturized, so the fill's gains the flag (toggleFill sets the mask whole
  /// again), the keys kept where they were.
  @objc func lightsMinimize(_ sender: Any?) {
    lightsUp("minimize")
    let keys = window.firstResponder
    window.styleMask.insert(.miniaturizable)
    window.makeFirstResponder(keys)
    window.miniaturize(nil)
  }
  func buildLights() {
    buildRowLights()
    lights = NSVisualEffectView()
    lights.material = .titlebar
    lights.blendingMode = .withinWindow
    lights.state = .active
    lights.translatesAutoresizingMaskIntoConstraints = false
    lights.isHidden = true
    let (size, step) = barLights()
    lightsGroup = LightsGroup([
      LightButton(.close, size: size, target: NSApp, action: #selector(NSApplication.terminate(_:))),
      LightButton(.minimize, size: size, target: self, action: #selector(lightsMinimize(_:))),
      LightButton(.fill, size: size, target: self, action: #selector(toggleFill(_:))),
    ], step: step)
    lightsGroup.filled = true
    lightsTitle = NSTextField(labelWithString: "")
    lightsTitle.font = NSFont.titleBarFont(ofSize: NSFont.systemFontSize)
    lightsTitle.lineBreakMode = .byTruncatingTail
    lightsTitle.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    let rule = NSBox(); rule.boxType = .separator
    for v in [lightsGroup!, lightsTitle!, rule] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = false; lights.addSubview(v) }
    content.addSubview(lights)   // the last: over the board, the pane's pages and the find bar
    lightsTopC = lights.topAnchor.constraint(equalTo: content.topAnchor, constant: 0)
    let mid = lightsTitle.centerXAnchor.constraint(equalTo: lights.centerXAnchor)
    mid.priority = .defaultHigh   // centred while it fits between the lights and the edge, truncated otherwise
    NSLayoutConstraint.activate([
      lightsTopC, lights.leadingAnchor.constraint(equalTo: content.leadingAnchor), lights.trailingAnchor.constraint(equalTo: content.trailingAnchor),
      lights.heightAnchor.constraint(equalToConstant: AppDelegate.lightsH),
      lightsGroup.leadingAnchor.constraint(equalTo: lights.leadingAnchor, constant: 7), lightsGroup.centerYAnchor.constraint(equalTo: lights.centerYAnchor),
      mid, lightsTitle.centerYAnchor.constraint(equalTo: lights.centerYAnchor),
      lightsTitle.leadingAnchor.constraint(greaterThanOrEqualTo: lightsGroup.trailingAnchor, constant: 20),
      lightsTitle.trailingAnchor.constraint(lessThanOrEqualTo: lights.trailingAnchor, constant: -20),
      rule.leadingAnchor.constraint(equalTo: lights.leadingAnchor), rule.trailingAnchor.constraint(equalTo: lights.trailingAnchor),
      rule.bottomAnchor.constraint(equalTo: lights.bottomAnchor),
    ])
  }

  // ---- a window's lights on the board's top row ------------------------------------------------------
  // (2026-11-27) In a window the bar shows no title (wearBar): it is clear, the board runs up under it, and the page keeps
  // room for the lights in its top left corner, one spot whatever is open (2026-12-23), level with the chat's toolbar —
  // and says where (`lights` → rowAt, in its px), as Chrome keeps them in its tab strip. They are drawn there
  // (rowLights, as the fill's strip draws its own): AppKit's own cannot be moved on macOS 27 — laid out again at every
  // turn, a frame set on one put back, the bar's container moved and the minimize and zoom buttons left behind after a
  // resize (measured: docs/DECISIONS.md). So the bar's own are hidden in a window and shown in macOS's full screen, where
  // they come down with its bar; filled, the strip's are the lights (lightsDown). Either way the page keeps no room
  // (tellFill says null).

  /// The row's lights where the page keeps room for them, its px × the zoom — in a window only —, and the bar's own
  /// hidden but in macOS's full screen. On every change of the page's word, of the zoom, of style (a new mask makes the
  /// bar's buttons anew, shown).
  func placeRowLights() {
    guard let rowLights else { return }
    let windowed = !ownSpace && fillSaved == nil
    let x = rowAt.x * zoom, y = rowAt.y * zoom
    for kind in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
      if let button = window.standardWindowButton(kind), button.isHidden == ownSpace { button.isHidden = !ownSpace }
    }
    web.barBand = windowed ? 2 * y : 0
    rowLights.isHidden = !windowed
    if rowLeftC.constant != x { rowLeftC.constant = x }
    if rowMidC.constant != y { rowMidC.constant = y }
  }
  /// What the page is told of the row's lights (tellFill): their size in its px in a window, null filled or in macOS's
  /// full screen.
  func rowLightsBox() -> String {
    guard fillSaved == nil, !ownSpace else { return "null" }
    let size = rowLights.intrinsicContentSize
    return "{w: \(size.width / zoom), h: \(size.height / zoom)}"
  }
  /// The size and the step of macOS's own lights, as this one lays them out (14 pt, 23 apart on macOS 27): the drawn
  /// ones are theirs.
  func barLights() -> (CGFloat, CGFloat) {
    let close = window.standardWindowButton(.closeButton), mini = window.standardWindowButton(.miniaturizeButton)
    return (close?.frame.width ?? 14, close.flatMap { c in mini.map { $0.frame.minX - c.frame.minX } } ?? 23)
  }
  /// A press on the page's top row where nothing of its own takes it (2026-11-27; the page's `bar`): the title bar's. One
  /// click drags the window, the press still held — the window server moves it (performDrag, Tauri's way) —; two do what
  /// System Settings says a title bar's double-click does. Only in a window.
  func barPress(clicks: Int) {
    guard fillSaved == nil, !ownSpace else { return }
    if clicks >= 2 {
      switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
      case "Minimize": window.miniaturize(nil)
      case "None": break
      default: zoomByBar = true; window.zoom(nil); zoomByBar = false
      }
      return
    }
    guard NSEvent.pressedMouseButtons & 1 != 0, let down = web.lastDown,
          ProcessInfo.processInfo.systemUptime - down.timestamp < 2 else { return }
    window.performDrag(with: down)
    web.upAfterDrag()
  }
  /// Red: the window's close, ⌘W's last step (performClose).
  @objc func rowClose(_ sender: Any?) { window.performClose(nil) }
  /// Green: the full screen Settings picks (toggleFull), the bar's own green's plain click (windowShouldZoom); ⌥-click zooms.
  @objc func rowFull(_ sender: Any?) {
    if NSEvent.modifierFlags.contains(.option) { zoomByBar = true; window.zoom(nil); zoomByBar = false } else { toggleFull(nil) }
  }
  /// The row's three, drawn as macOS lays its own out (barLights), over the board, the pane's pages and the find bar
  /// (the fill's strip over them, added after).
  func buildRowLights() {
    let (size, step) = barLights()
    rowLights = LightsGroup([
      LightButton(.close, size: size, target: self, action: #selector(rowClose(_:))),
      LightButton(.minimize, size: size, target: self, action: #selector(lightsMinimize(_:))),
      LightButton(.fill, size: size, target: self, action: #selector(rowFull(_:))),
    ], step: step)
    rowLights.translatesAutoresizingMaskIntoConstraints = false
    content.addSubview(rowLights)
    rowLeftC = rowLights.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: rowAt.x)
    rowMidC = rowLights.centerYAnchor.constraint(equalTo: content.topAnchor, constant: rowAt.y)
    NSLayoutConstraint.activate([rowLeftC, rowMidC])
    // the main window's changes too (2026-12-23): with a panel's keys gone to another app, this one stops being main and
    // had no key to lose, and its lights stayed lit behind
    for name in [NSWindow.didBecomeKeyNotification, NSWindow.didResignKeyNotification, NSWindow.didBecomeMainNotification, NSWindow.didResignMainNotification] {
      NotificationCenter.default.addObserver(forName: name, object: window, queue: .main) { [weak self] _ in self?.rowLights.refresh() }
    }
  }
}

/// One of the lights (2026-10-13; the window's too since 2026-11-27), drawn as macOS draws its own: a disc in the system's
/// colour, a shade darker while pressed, grey while the window is not key, and its mark while the pointer is over the
/// three (LightsGroup) — the close cross, the minimize bar, and full screen's two corners: pointing out in a window,
/// in when filled, which is leaving it; ⌥ held in a window, the zoom's plus.
final class LightButton: NSButton {
  enum Kind { case close, minimize, fill }
  let kind: Kind
  let size: CGFloat
  var hover = false { didSet { if hover != oldValue { needsDisplay = true } } }
  var filled = false { didSet { if filled != oldValue { needsDisplay = true; words() } } }
  init(_ kind: Kind, size: CGFloat, target: AnyObject, action: Selector) {
    self.kind = kind
    self.size = size
    super.init(frame: NSRect(x: 0, y: 0, width: size, height: size))
    title = ""; isBordered = false; setButtonType(.momentaryPushIn)
    self.target = target; self.action = action
    setAccessibilitySubrole(kind == .close ? .closeButton : kind == .minimize ? .minimizeButton : .fullScreenButton)
    words()
  }
  required init?(coder: NSCoder) { fatalError("not from a nib") }
  private func words() {
    let tip = switch kind {
      case .close: filled ? "Quit peixAIrada" : "Close"
      case .minimize: "Minimize"
      case .fill: filled ? "Exit Full Screen (⌃⌘F)" : "Enter Full Screen (⌃⌘F) · ⌥-click zooms"
    }
    toolTip = tip; setAccessibilityLabel(tip)
  }
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }   // a light works on the window behind others, as the bar's own
  override func draw(_ dirtyRect: NSRect) {
    let r = NSRect(x: (bounds.width - size) / 2, y: (bounds.height - size) / 2, width: size, height: size).insetBy(dx: 0.5, dy: 0.5)
    let key = window.map { $0.isKeyWindow || $0.isMainWindow } ?? true
    let (lit, ink): (NSColor, NSColor) = switch kind {
      case .close: (NSColor(srgbRed: 1, green: 0.373, blue: 0.341, alpha: 1), NSColor(srgbRed: 0.3, green: 0, blue: 0, alpha: 0.9))
      case .minimize: (NSColor(srgbRed: 0.996, green: 0.737, blue: 0.18, alpha: 1), NSColor(srgbRed: 0.6, green: 0.34, blue: 0, alpha: 0.9))
      case .fill: (NSColor(srgbRed: 0.157, green: 0.784, blue: 0.251, alpha: 1), NSColor(srgbRed: 0, green: 0.39, blue: 0, alpha: 0.9))
    }
    let on = key || hover
    let disc = on ? lit : NSColor.tertiaryLabelColor.withAlphaComponent(0.35)
    (isHighlighted ? disc.blended(withFraction: 0.2, of: .black) ?? disc : disc).setFill()
    NSBezierPath(ovalIn: r).fill()
    NSColor.black.withAlphaComponent(on ? 0.15 : 0.06).setStroke()
    let rim = NSBezierPath(ovalIn: r.insetBy(dx: 0.25, dy: 0.25)); rim.lineWidth = 0.5; rim.stroke()
    guard hover else { return }
    let unit = r.width / 12   // the marks drawn on a 12 pt disc, scaled to this one
    let at = { (x: CGFloat, y: CGFloat) in NSPoint(x: r.minX + x * unit, y: self.isFlipped ? r.minY + y * unit : r.maxY - y * unit) }   // from its top left
    let mark = NSBezierPath()
    mark.lineCapStyle = .round
    ink.set()
    switch kind {
    case .close:
      mark.move(to: at(3.6, 3.6)); mark.line(to: at(8.4, 8.4)); mark.move(to: at(8.4, 3.6)); mark.line(to: at(3.6, 8.4))
      mark.lineWidth = 1.1 * unit; mark.stroke()
    case .minimize:
      mark.move(to: at(3, 6)); mark.line(to: at(9, 6)); mark.lineWidth = 1.2 * unit; mark.stroke()
    case .fill where !filled && NSEvent.modifierFlags.contains(.option):
      mark.move(to: at(3, 6)); mark.line(to: at(9, 6)); mark.move(to: at(6, 3)); mark.line(to: at(6, 9))
      mark.lineWidth = 1.2 * unit; mark.stroke()
    case .fill:
      let corners = filled
        ? [(at(2.7, 5.6), at(5.6, 5.6), at(5.6, 2.7)), (at(9.3, 6.4), at(6.4, 6.4), at(6.4, 9.3))]   // pointing in: leaving
        : [(at(3.2, 3.2), at(7.4, 3.2), at(3.2, 7.4)), (at(8.8, 8.8), at(4.6, 8.8), at(8.8, 4.6))]   // pointing out: going in
      for (a, b, c) in corners { mark.move(to: a); mark.line(to: b); mark.line(to: c); mark.close() }
      mark.fill()
    }
  }
}

/// The three lights side by side, the bar's step apart (2026-10-13): their marks show together while the pointer is over
/// any of them, and green's plus follows ⌥ meanwhile.
final class LightsGroup: NSView {
  let buttons: [LightButton]
  let step: CGFloat
  private var flags: Any?
  var hover = false {
    didSet {
      buttons.forEach { $0.hover = hover }
      if hover, flags == nil {
        flags = NSEvent.addLocalMonitorForEvents(matching: .flagsChanged) { [weak self] event in self?.refresh(); return event }
      } else if !hover, let monitor = flags { NSEvent.removeMonitor(monitor); flags = nil }
    }
  }
  var filled = false { didSet { buttons.forEach { $0.filled = filled } } }
  init(_ buttons: [LightButton], step: CGFloat) {
    self.buttons = buttons
    self.step = step
    super.init(frame: .zero)
    for (i, b) in buttons.enumerated() { b.frame.origin = NSPoint(x: CGFloat(i) * step, y: 0); addSubview(b) }
    addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self))
  }
  required init?(coder: NSCoder) { fatalError("not from a nib") }
  override var intrinsicContentSize: NSSize {
    let size = buttons.first?.size ?? 14
    return NSSize(width: CGFloat(max(0, buttons.count - 1)) * step + size, height: size)
  }
  func refresh() { buttons.forEach { $0.needsDisplay = true } }
  override func mouseEntered(with event: NSEvent) { hover = true }
  override func mouseExited(with event: NSEvent) { hover = false }
}
