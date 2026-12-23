// A picture another program draws, over a box of a plugin's place (2026-12-23): the page's surfaceIn, Surface.h's messages.
import Cocoa
import IOSurface

/// One such picture: the port its program joins by, the layer that shows its surface, what the hand does sent back. The
/// surface is the program's own memory, so nothing is copied, coded or sent but a word that it changed: a phone's screen
/// is on this window's next frame. It knows nothing of what is in the picture.
final class SurfaceView: NSView {
  /// 32 hexadecimal digits each: the name nobody finds, the word nobody says by chance.
  let name = "dev.peixairada.surface." + SurfaceView.random()
  let word = SurfaceView.random()
  private let say: (String, String?) -> Void   // to the page: shown, gone, paste, still
  private let picture = CALayer()
  private var port = mach_port_t(MACH_PORT_NULL)
  private var events = mach_port_t(MACH_PORT_NULL)   // the program's; none until it gave a surface, and once it is gone
  private var from = audit_token_t()
  private var words: DispatchSourceMachReceive?
  private var end: DispatchSourceMachSend?
  private var surface: IOSurfaceRef?
  private var awake: NSObjectProtocol?
  private static let changed = NSSelectorFromString("setContentsChanged")   // the layer's word for "the same surface, drawn on again"
  private static let still = CIContext(options: [.cacheIntermediates: false])

  static func random() -> String { (0..<4).map { _ in String(format: "%08x", UInt32.random(in: .min ... .max)) }.joined() }

  init?(say: @escaping (String, String?) -> Void) {
    self.say = say
    super.init(frame: .zero)
    port = peix_open(name)
    guard port != mach_port_t(MACH_PORT_NULL) else { return nil }
    wantsLayer = true
    layerContentsRedrawPolicy = .never
    layer?.masksToBounds = true
    picture.contentsGravity = .resize
    picture.minificationFilter = .trilinear   // drawn at two thirds of its pixels, a word's strokes stay even
    picture.actions = ["contents": NSNull(), "bounds": NSNull(), "position": NSNull()]
    layer?.addSublayer(picture)
    let words = DispatchSource.makeMachReceiveSource(port: port, queue: .main)
    words.setEventHandler { [weak self] in self?.hear() }
    words.setCancelHandler { [port] in peix_port_end(port) }
    words.resume()
    self.words = words
  }
  required init?(coder: NSCoder) { nil }

  /// Its end, said to its program: the port, the program's, the picture.
  func close() {
    send(PEIX_END)
    words?.cancel(); words = nil
    letGo()
    removeFromSuperview()
  }
  private func letGo() {
    end?.cancel(); end = nil
    events = mach_port_t(MACH_PORT_NULL)
    keepAwake(false)
  }

  private func hear() {
    var changed = false
    while true {
      var given: IOSurfaceRef?, to = mach_port_t(MACH_PORT_NULL)
      let what = peix_next(port, word, &from, &given, &to)
      if what == 0 { break }
      if what == Int32(PEIX_CHANGED) { changed = true }
      if what == Int32(PEIX_SURFACE), let given { take(given, to) }
    }
    guard changed, surface != nil else { return }
    CATransaction.begin(); CATransaction.setDisableActions(true)
    if picture.responds(to: SurfaceView.changed) { picture.perform(SurfaceView.changed) }
    else { picture.contents = nil; picture.contents = surface }
    CATransaction.commit()
  }
  private func take(_ given: IOSurfaceRef, _ to: mach_port_t) {
    let first = surface == nil || events == mach_port_t(MACH_PORT_NULL)
    if to == events { mach_port_deallocate(mach_task_self_, to) }   // the right it had already, once more
    else {
      end?.cancel()
      events = to
      let end = DispatchSource.makeMachSendSource(port: to, eventMask: .dead, queue: .main)
      end.setEventHandler { [weak self] in
        guard let self, self.events == to else { return }
        self.letGo()
        self.say("gone", nil)
      }
      end.setCancelHandler { mach_port_deallocate(mach_task_self_, to) }
      end.resume()
      self.end = end
    }
    surface = given
    CATransaction.begin(); CATransaction.setDisableActions(true)
    picture.contents = given
    CATransaction.commit()
    guard first else { return }
    logLine("surface: \(IOSurfaceGetWidth(given))×\(IOSurfaceGetHeight(given)) from process \(audit_token_to_pid(from))")
    sayShown()
    if window?.firstResponder === self { send(PEIX_KEYS, phase: 1) }
    say("shown", nil)
  }

  /// Its place in the overlay, in points, and its box's corners.
  func put(_ rect: CGRect, corner: CGFloat) {
    let up = superview?.bounds.height ?? 0
    frame = (superview?.isFlipped ?? false) ? rect : NSRect(x: rect.minX, y: up - rect.maxY, width: rect.width, height: rect.height)
    layer?.cornerRadius = corner
  }
  override func setFrameSize(_ size: NSSize) {
    super.setFrameSize(size)
    picture.frame = CGRect(origin: .zero, size: size)
  }
  override var isHidden: Bool { didSet { if isHidden != oldValue { sayShown() } } }
  private func sayShown() {
    keepAwake(!isHidden && events != mach_port_t(MACH_PORT_NULL))
    send(PEIX_SHOWN, phase: isHidden ? 0 : 1)
  }
  /// On show, macOS must not slow this app's timers and messages down as it does for one it takes for idle; it may sleep.
  private func keepAwake(_ on: Bool) {
    if on, awake == nil { awake = ProcessInfo.processInfo.beginActivity(options: [.userInitiatedAllowingIdleSystemSleep, .latencyCritical], reason: "a program's picture on show") }
    if !on, let was = awake { ProcessInfo.processInfo.endActivity(was); awake = nil }
  }
  /// What it shows now, for the page to draw in its box while a dialog or a menu of the board's is over it.
  func stillPicture() -> String? {
    guard let surface else { return nil }
    let image = CIImage(ioSurface: surface), scale = min(1, bounds.width * 2 / max(1, image.extent.width))
    let small = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
          let data = SurfaceView.still.jpegRepresentation(of: small, colorSpace: space, options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.8]) else { return nil }
    return "data:image/jpeg;base64," + data.base64EncodedString()
  }

  // ---- what the hand does ----
  override var isFlipped: Bool { true }
  override var acceptsFirstResponder: Bool { true }
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  override func becomeFirstResponder() -> Bool { send(PEIX_KEYS, phase: 1); return true }
  override func resignFirstResponder() -> Bool { send(PEIX_KEYS, phase: 0); return true }
  override func updateTrackingAreas() {
    super.updateTrackingAreas()
    trackingAreas.forEach(removeTrackingArea)
    addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseMoved, .activeInKeyWindow, .inVisibleRect], owner: self))
  }

  private func send(_ kind: Int, phase: UInt = 0, _ event: NSEvent? = nil, fill: ((inout peix_event_t) -> Void)? = nil) {
    guard events != mach_port_t(MACH_PORT_NULL) else { return }
    var told = peix_event_t()
    told.kind = UInt32(kind); told.phase = UInt32(truncatingIfNeeded: phase)
    told.at = event?.timestamp ?? ProcessInfo.processInfo.systemUptime
    told.flags = UInt32(truncatingIfNeeded: (event?.modifierFlags ?? NSEvent.modifierFlags).rawValue)
    if let event, ![.keyDown, .keyUp, .flagsChanged].contains(event.type), bounds.width > 0, bounds.height > 0 {
      let at = convert(event.locationInWindow, from: nil)
      told.x = at.x / bounds.width; told.y = at.y / bounds.height
    }
    fill?(&told)
    _ = peix_say(events, &told)
  }
  private func press(_ kind: Int, _ event: NSEvent) { send(kind, event) { $0.clicks = UInt32(max(0, event.clickCount)) } }
  override func mouseDown(with event: NSEvent) { press(PEIX_DOWN, event) }
  override func mouseDragged(with event: NSEvent) { press(PEIX_DRAG, event) }
  override func mouseUp(with event: NSEvent) { press(PEIX_UP, event) }
  override func mouseMoved(with event: NSEvent) { send(PEIX_MOVE, event) }
  override func scrollWheel(with event: NSEvent) {
    let step: CGFloat = event.hasPreciseScrollingDeltas ? 1 : 10   // a wheel's are lines
    let size = CGSize(width: max(1, bounds.width), height: max(1, bounds.height))
    send(PEIX_SCROLL, phase: event.phase.rawValue, event) {
      $0.dx = event.scrollingDeltaX * step / size.width; $0.dy = event.scrollingDeltaY * step / size.height
      $0.momentum = UInt32(truncatingIfNeeded: event.momentumPhase.rawValue)
    }
  }
  override func magnify(with event: NSEvent) { send(PEIX_PINCH, phase: event.phase.rawValue, event) { $0.dx = event.magnification } }
  private func key(_ kind: Int, _ event: NSEvent) {
    send(kind, event) {
      $0.code = UInt32(event.keyCode)
      let typed = event.type == .flagsChanged ? "" : event.characters ?? ""
      withUnsafeMutableBytes(of: &$0.text) { room in
        for (at, byte) in typed.utf8.prefix(room.count - 1).enumerated() { room[at] = byte }
      }
    }
  }
  /// A key with ⌘ is the board's: its forwarder or its menu took it, and what neither wanted goes nowhere.
  override func keyDown(with event: NSEvent) { if !event.modifierFlags.contains(.command) { key(PEIX_KEY_DOWN, event) } }
  override func keyUp(with event: NSEvent) { if !event.modifierFlags.contains(.command) { key(PEIX_KEY_UP, event) } }
  override func flagsChanged(with event: NSEvent) { key(PEIX_FLAGS, event) }
  @objc func paste(_ sender: Any?) { say("paste", nil) }   // ⌘V, the Edit menu's: the plugin's to do
}

extension AppDelegate {
  /// A plugin's picture's key (`srf<n>:<plugin>`): the pane places it as it does a page, and it is no page.
  static func isSurface(_ key: String) -> Bool { key.range(of: #"^srf\d+:"#, options: .regularExpression) != nil }
  /// The view a pane key names, a page's or a picture's.
  func paneBox(_ key: String) -> NSView? { surfaces[key] ?? paneViews[key] }

  /// The page's `{type: 'surface', key}`: one made for that key, its name and its word told back.
  func openSurface(_ key: String) {
    let tell = { [weak self] (what: String, detail: String?) in
      self?.toBoard("window.peixSurface && window.peixSurface(\(jsLit(key)), \(jsLit(what)), \(detail.map { jsLit($0) } ?? "null"))", completionHandler: nil)
      if what == "gone" { logLine("surface: \(key): its program is gone") }
    }
    guard AppDelegate.isSurface(key), surfaces[key] == nil, surfaces.count < AppDelegate.surfacesMax, let made = SurfaceView(say: tell) else {
      logLine("surface: \(key): not opened"); return tell("refused", nil)
    }
    made.isHidden = true; made.autoresizingMask = [.minYMargin]
    paneOverlay.addSubview(made)
    surfaces[key] = made
    tell("open", made.name + " " + made.word)
  }
  /// The ones the page keeps no longer: closed, or a page before a reload.
  func pruneSurfaces(kept: [String]) {
    for (key, view) in surfaces where !kept.contains(key) { view.close(); surfaces[key] = nil }
  }
  /// One about to be hidden with its box still there — a dialog, a menu —: its picture to the page first, so the box is
  /// never empty, then out of the way.
  func hideSurface(_ key: String, _ view: SurfaceView, still: Bool) {
    guard still, let picture = view.stillPicture() else { view.isHidden = true; return }
    toBoard("window.peixSurface && window.peixSurface(\(jsLit(key)), 'still', \(jsLit(picture)))") { [weak self, weak view] _, _ in
      guard let self, !self.paneShownKeys.contains(key) else { return }
      view?.isHidden = true
      self.paneOverlay.isHidden = self.paneShownKeys.isEmpty && !self.surfaces.values.contains { !$0.isHidden }
    }
  }
  /// Up again: the page lets go of the still under it.
  func raiseSurface(_ key: String, _ view: SurfaceView) {
    guard view.isHidden else { return }
    view.isHidden = false
    toBoard("window.peixSurface && window.peixSurface(\(jsLit(key)), 'up', null)", completionHandler: nil)
  }
  static let surfacesMax = 4
}
