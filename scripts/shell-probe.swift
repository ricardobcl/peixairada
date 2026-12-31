// The real shell, driven (2026-11-04). scripts/shell.mjs compiles mac/Sources with this file beside it and
// -D PEIX_PROBE, and talks to it over stdin and stdout, a line of JSON each way: `{id, do, …}` in, `{id, ok, value | error}`
// out. Nothing here is in the app: build.sh does not compile it, and AppDelegate.swift calls it behind the flag.
// What it is for: the page and the shell each right in their own terms and wrong together — Chrome with a fake bridge
// sees the one, a probe built like buildWindow a copy of the other. So the window, the overlay, the pane's views, the
// fill and the bridge are the app's own code here, and what a check believes is the window's pixels (`shot`, `runs`).
// Out of the way of the app in use (kProbeAside): no activation, no Dock icon, no fish; on top, on every Space, with no
// mouse, one pixel on the main screen — wholly off a screen WebKit runs no frames. The fill keeps that frame: its style
// mask and its word to the page are the real ones, the screen is not taken. Its files are the fake home's (CFFIXED_USER_HOME).
// stdin's end is the driver gone, and this goes with it.
import AppKit
import WebKit

private typealias Capture = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
// unavailable in the SDK since macOS 15, still in the system: looked up by name, as scripts/webkit.swift does
private let capture = unsafeBitCast(dlsym(dlopen(nil, RTLD_NOW), "CGWindowListCreateImage"), to: Capture.self)

/// The window as last captured, in sRGB as the pages' colours are written (the capture is in the display's space).
private final class Shot {
  let ctx: CGContext, width: Int, height: Int, scale: CGFloat
  init?(_ img: CGImage, points: CGFloat) {
    guard let ctx = CGContext(data: nil, width: img.width, height: img.height, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: img.width, height: img.height))
    self.ctx = ctx; width = img.width; height = img.height; scale = CGFloat(img.width) / points
  }
  /// [r, g, b] of a pixel, from the top left.
  func px(_ x: Int, _ y: Int) -> [Int] {
    let p = ctx.data!.assumingMemoryBound(to: UInt8.self), at = y * ctx.bytesPerRow + x * 4
    return [Int(p[at]), Int(p[at + 1]), Int(p[at + 2])]
  }
  /// One line of pixels as runs of one colour, in points: down the column at `at`, or across the row.
  func runs(down: Bool, at: CGFloat) -> [[String: Any]] {
    let fixed = Int((at * scale).rounded()), n = down ? height : width
    guard fixed >= 0, fixed < (down ? width : height) else { return [] }
    var out: [[String: Any]] = [], start = 0, ink = down ? px(fixed, 0) : px(0, fixed)
    let close = { (a: [Int], b: [Int]) in zip(a, b).allSatisfy { abs($0 - $1) <= 6 } }
    for i in 1...n {
      let c = i < n ? (down ? px(fixed, i) : px(i, fixed)) : []
      if i < n && close(c, ink) { continue }
      out.append(["c": ink, "at": CGFloat(start) / scale, "len": CGFloat(i - start) / scale])
      start = i; if i < n { ink = c }
    }
    return out
  }
}
private var shot: Shot?
private var probeInput = Data()

/// A drag as AppKit hands a view one (2026-12-04, `drag`): NSDraggingInfo is AppKit's to make, so a stand-in over a
/// pasteboard of its own, at a point of the window.
private final class ProbeDrag: NSObject, NSDraggingInfo {
  let draggingPasteboard: NSPasteboard
  let draggingLocation: NSPoint
  weak var draggingDestinationWindow: NSWindow?
  init(_ pasteboard: NSPasteboard, at point: NSPoint, in window: NSWindow) {
    draggingPasteboard = pasteboard; draggingLocation = point; draggingDestinationWindow = window
  }
  var draggingSourceOperationMask: NSDragOperation { [.copy, .link, .generic] }
  var draggedImageLocation: NSPoint { draggingLocation }
  var draggedImage: NSImage? { nil }
  var draggingSource: Any? { nil }
  var draggingSequenceNumber: Int { 1 }
  func slideDraggedImage(to screenPoint: NSPoint) {}
  override func namesOfPromisedFilesDropped(atDestination dropDestination: URL) -> [String]? { nil }
  var draggingFormation: NSDraggingFormation = .default
  var animatesToDestination = false
  var numberOfValidItemsForDrop = 1
  func enumerateDraggingItems(options enumOpts: NSDraggingItemEnumerationOptions = [], for view: NSView?, classes classArray: [AnyClass],
                              searchOptions: [NSPasteboard.ReadingOptionKey: Any] = [:],
                              using block: (NSDraggingItem, Int, UnsafeMutablePointer<ObjCBool>) -> Void) {}
  var springLoadingHighlight: NSSpringLoadingHighlight { .none }
  func resetSpringLoading() {}
}

private var probeBanners: [[String]] = []   // [heading, body]

var probeRefused = false   // whether macOS refuses its notifications, for tellNotify
var probeAsked = 0   // how many times System Settings would have opened for them

private var probeHeld: [[String]] = []   // the banners Notification Center would hold: [id, category]

extension AppDelegate {
  func probeTold(_ heading: String, _ body: String) -> Bool { probeBanners.append([heading, body]); return true }
  func probeOver(_ read: Set<String>, _ answered: Set<String>) { probeHeld.removeAll { AppDelegate.isOver($0[0], kind: $0[1], read, answered) } }
  /// Right after the window is built, before the server is looked for.
  func probeBegin() {
    statusItem.isVisible = false
    if kProbeAside {
      window.ignoresMouseEvents = true
      window.level = .screenSaver   // a pixel covered is a page hidden: above the Dock and whatever else comes to that corner
      window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
      guard probeTuck() else { probeFail("no corner of the main screen is clear of the others") }
      window.orderFrontRegardless()
    }
    FileHandle.standardInput.readabilityHandler = { h in
      let d = h.availableData
      DispatchQueue.main.async { self.probeHear(d) }
    }
    probeSay(["ready": true, "pid": ProcessInfo.processInfo.processIdentifier, "unseen": probeUnseen() as Any])
  }

  private func probeFail(_ why: String) -> Never { FileHandle.standardError.write(Data((why + "\n").utf8)); exit(1) }
  private func probeSay(_ o: [String: Any]) {
    guard let d = try? JSONSerialization.data(withJSONObject: o) else { return }
    FileHandle.standardOutput.write(d + Data("\n".utf8))
  }
  /// A colour as the window wears it now, "rrggbb" in sRGB (a dynamic one resolved under the window's appearance, or `look`'s).
  private func probeHex(_ c: NSColor, under look: NSAppearance? = nil) -> String {
    var out = ""
    (look ?? window.effectiveAppearance).performAsCurrentDrawingAppearance {
      guard let s = c.usingColorSpace(.sRGB) else { return }
      out = String(format: "%02x%02x%02x", Int((s.redComponent * 255).rounded()), Int((s.greenComponent * 255).rounded()), Int((s.blueComponent * 255).rounded()))
    }
    return out
  }
  /// The lights as the window has them (2026-11-27), each [x, y, w, h] from its top left in points: the row's drawn ones
  /// while they show (a window), the fill's strip while it is down, the bar's own while they show (macOS's full screen),
  /// whether the bar shows a title, and the ground under its own lights: its colour there, null when they have none.
  private func probeLights() -> [String: Any] {
    let h = window.frame.height
    let rect = { (v: NSView) -> [CGFloat] in let r = v.convert(v.bounds, to: nil); return [r.minX, h - r.maxY, r.width, r.height] }
    var out: [String: Any] = ["at": [rowAt.x, rowAt.y], "band": web.barBand, "title": window.titleVisibility == .visible,
                              "drawn": rowLights.isHidden ? NSNull() : rect(rowLights), "strip": lights.isHidden ? NSNull() : rect(lights)]
    for (name, kind) in [("close", NSWindow.ButtonType.closeButton), ("minimize", .miniaturizeButton), ("zoom", .zoomButton)] {
      if let b = window.standardWindowButton(kind), b.window != nil, !b.isHidden { out[name] = rect(b) }
    }
    if let bar = barGround.superview, bar === window.standardWindowButton(.closeButton)?.superview, bar.subviews.first === barGround, barGround.frame == bar.bounds {
      out["ground"] = probeHex((barGround as? NSBox)?.fillColor ?? .clear, under: barGround.effectiveAppearance)
    }
    return out
  }
  /// Why nobody could be looking, which is why WebKit would run no frames: the check cannot be run now.
  private func probeUnseen() -> String? {
    let s = CGSessionCopyCurrentDictionary() as? [String: Any]
    if (s?["CGSSessionScreenIsLocked"] as? Bool) == true { return "the screen is locked" }
    if CGDisplayIsAsleep(CGMainDisplayID()) != 0 { return "the display is asleep" }
    return nil
  }
  /// One pixel of the window on the main screen, in the first corner where the rest falls on no other screen: a mirror of
  /// the main screen has its frame, and is not another screen the window could show on (scripts/webkit.swift's).
  private func probeTuck() -> Bool {
    guard let main = NSScreen.screens.first else { return false }
    let f = main.frame, W = window.frame.width, H = window.frame.height
    let corners = [(f.maxX - 1, f.minY - H + 1), (f.minX - W + 1, f.minY - H + 1), (f.maxX - 1, f.maxY - 1), (f.minX - W + 1, f.maxY - 1)]
    let others = NSScreen.screens.dropFirst().filter { $0.frame != f }
    guard let (x, y) = corners.first(where: { c in others.allSatisfy { !$0.frame.intersects(NSRect(x: c.0, y: c.1, width: W, height: H + 40)) } }) else { return false }
    window.setFrameOrigin(NSPoint(x: x, y: y))
    return true
  }
  private func probeHear(_ d: Data) {
    if d.isEmpty { exit(0) }   // the driver gone
    probeInput.append(d)
    while let nl = probeInput.firstIndex(of: 10) {
      let line = probeInput.subdata(in: probeInput.startIndex..<nl)
      probeInput.removeSubrange(probeInput.startIndex...nl)
      guard let o = try? JSONSerialization.jsonObject(with: line) as? [String: Any], let id = o["id"] else { continue }
      let reply = { (value: Any?, error: String?) in
        self.probeSay(error.map { ["id": id, "ok": false, "error": $0] } ?? ["id": id, "ok": true, "value": value ?? NSNull()])
      }
      probeDo(o, reply)
    }
  }
  private func probeDo(_ o: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
    let answered = { (r: Result<Any, Error>) in
      switch r {
      case .success(let v): reply(v, nil)
      case .failure(let e): reply(nil, (e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? "\(e)")
      }
    }
    switch o["do"] as? String ?? "" {
    case "js":     // a body of script on the board: an async function's, what it returns JSON's
      web.callAsyncJavaScript("return JSON.stringify(await (async () => { \(o["code"] as? String ?? "") })()) ?? 'null'", arguments: [:], in: nil, in: .page) { answered($0.map { $0 as Any }) }
    case "page":   // …on a page in the pane, by its key
      guard let v = paneViews[o["key"] as? String ?? ""] else { return reply(nil, "no view for \(o["key"] ?? "?") among \(Array(paneViews.keys))") }
      v.callAsyncJavaScript("return JSON.stringify(await (async () => { \(o["code"] as? String ?? "") })()) ?? 'null'", arguments: [:], in: nil, in: .page) { answered($0.map { $0 as Any }) }
    case "memory":   // macOS's word of how short of memory the Mac is (2026-12-24)
      memoryIs(["warning": .warning, "critical": .critical][o["word"] as? String ?? ""] ?? .normal); reply(paneRoom, nil)
    case "going":   // how long a closed tab's page is kept (2026-12-26): in seconds, a minute's stand-in
      AppDelegate.paneGoingAfter = o["after"] as? Double ?? 60; reply(true, nil)
    case "full":   // ⌃⌘F, whichever it is
      toggleFull(nil); reply(true, nil)
    case "size":   // the window dragged to another size, its corner where it was
      let f = window.frame, w = (o["w"] as? Double).map { CGFloat($0) } ?? f.width, h = (o["h"] as? Double).map { CGFloat($0) } ?? f.height
      window.setFrame(NSRect(x: f.minX, y: f.minY, width: w, height: h), display: true)
      if kProbeAside { _ = probeTuck() }
      reply(true, nil)
    case "window":
      let h = window.frame.height
      var panes: [String: Any] = [:]
      for (k, v) in paneViews {
        let r = v.convert(v.bounds, to: nil)   // from the window's bottom left
        panes[k] = ["x": r.minX, "y": h - r.maxY, "w": r.width, "h": r.height, "up": !v.isHidden && !paneOverlay.isHidden]
      }
      for (k, v) in surfaces {   // a program's picture is placed as a page is (2026-12-23)
        let r = v.convert(v.bounds, to: nil)
        panes[k] = ["x": r.minX, "y": h - r.maxY, "w": r.width, "h": r.height, "up": !v.isHidden && !paneOverlay.isHidden, "corner": v.layer?.cornerRadius ?? 0]
      }
      reply(["w": window.frame.width, "h": h, "titled": window.styleMask.contains(.titled), "fill": fillSaved != nil, "full": window.styleMask.contains(.fullScreen),
             "inset": content.bounds.height - paneOverlay.frame.maxY, "zoom": zoom, "active": NSApp.isActive, "seen": window.occlusionState.contains(.visible), "unseen": probeUnseen() as Any,
             "webTop": content.bounds.height - web.frame.maxY, "barClear": window.titlebarAppearsTransparent,
             "ground": probeHex(window.backgroundColor), "under": probeHex(web.underPageBackgroundColor), "panes": panes,
             "sheet": window.attachedSheet.map { String(describing: type(of: $0)) } as Any, "lights": probeLights()], nil)
    case "main":   // the window the app's main one, or no longer (2026-12-23): an app never in front has none, so the window
      // is had to say so, and AppKit's word of the change is given
      let on = o["on"] as? Bool ?? false
      let says: @convention(block) (AnyObject) -> Bool = { _ in on }
      _ = class_replaceMethod(BoardWindow.self, #selector(getter: NSWindow.isMainWindow), imp_implementationWithBlock(says), "B@:")
      NotificationCenter.default.post(name: on ? NSWindow.didBecomeMainNotification : NSWindow.didResignMainNotification, object: window)
      reply(window.isMainWindow, nil)
    case "front":   // AppKit's word that the app came forward (2026-12-31), the front not taken
      applicationDidBecomeActive(Notification(name: NSApplication.didBecomeActiveNotification))
      reply(true, nil)
    case "space":   // AppKit's word of its full screen (2026-12-23), the screen not taken: willEnter, didEnter, willExit, didExit
      let note = Notification(name: NSWindow.willEnterFullScreenNotification, object: window)
      switch o["step"] as? String ?? "" {
      case "willEnter": windowWillEnterFullScreen(note)
      case "didEnter": windowDidEnterFullScreen(note)
      case "willExit": windowWillExitFullScreen(note)
      case "didExit":
        let everywhere = window.collectionBehavior   // the probe's: on every Space, or it is on none in sight
        windowDidExitFullScreen(note)
        window.collectionBehavior = everywhere
      default: return reply(nil, "no such step")
      }
      reply(true, nil)
    case "whole":   // where a window's frame goes among the screens' visible frames, the first of them its own (2026-12-23): [x, y, w, h] each
      let rect = { (r: [Double]) in r.count == 4 ? NSRect(x: r[0], y: r[1], width: r[2], height: r[3]) : .zero }
      let rooms = (o["rooms"] as? [[Double]] ?? []).map(rect)
      guard let home = rooms.first else { return reply(nil, "no screens") }
      let r = BoardWindow.whole(rect(o["frame"] as? [Double] ?? []), in: rooms, home: home)
      reply([r.minX, r.minY, r.width, r.height], nil)
    case "hit":   // the view a press at a point would go to, from the window's top left in points (2026-11-27): the theme frame's own hit test
      let at = NSPoint(x: o["x"] as? Double ?? 0, y: window.frame.height - (o["y"] as? Double ?? 0))
      reply((window.contentView?.superview?.hitTest(at)).map { String(describing: type(of: $0)) }, nil)
    case "shot":   // optionIncludingWindow (1 << 3), boundsIgnoreFraming (1 << 0)
      guard let img = capture(.null, 1 << 3, UInt32(window.windowNumber), 1)?.takeRetainedValue(), let s = Shot(img, points: window.frame.width) else { return reply(nil, "no image of the window") }
      shot = s
      if let path = o["path"] as? String, let cg = s.ctx.makeImage(), let png = NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:]) {
        do { try png.write(to: URL(fileURLWithPath: path)) } catch { return reply(nil, "cannot write \(path): \(error)") }
      }
      reply(["width": s.width, "height": s.height, "scale": s.scale], nil)
    case "runs":   // on the last shot, in points: { down: true, at: x } or { down: false, at: y }
      guard let s = shot else { return reply(nil, "no shot yet") }
      reply(s.runs(down: o["down"] as? Bool ?? true, at: CGFloat(o["at"] as? Double ?? 0)), nil)
    case "unsheet":   // the sheet over the window let go, as its Cancel would (2026-11-25: the board's file panel)
      guard let sheet = window.attachedSheet else { return reply(false, nil) }
      window.endSheet(sheet, returnCode: .cancel); reply(true, nil)
    case "fish":   // the menu bar's fish, and its menu as it is drawn on opening (2026-11-25)
      menuNeedsUpdate(statusMenu)
      let rows: [[String: Any]] = statusMenu.items.map { i in
        var r: [String: Any] = ["title": i.isSeparatorItem ? "—" : i.title, "on": i.isEnabled]
        if #available(macOS 14.4, *), let sub = i.subtitle { r["sub"] = sub }
        return r
      }
      let b = statusItem.button
      reply(["title": b?.title ?? "", "tip": b?.toolTip ?? "", "dim": b?.appearsDisabled ?? false, "rows": rows], nil)
    case "hotkey":   // a key pressed on a pane page, as the forwarder reads it (2026-11-26): what it hands the board, or null;
      // `editor`: pressed in VS Code Web's view (2026-12-10)
      let named: [String: NSEvent.ModifierFlags] = ["cmd": .command, "alt": .option, "shift": .shift, "ctrl": .control]
      let flags = (o["mods"] as? [String] ?? []).reduce(NSEvent.ModifierFlags()) { $0.union(named[$1] ?? []) }
      let chars = o["chars"] as? String ?? ""
      guard let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: flags, timestamp: 0, windowNumber: window.windowNumber,
                                     context: nil, characters: chars, charactersIgnoringModifiers: chars, isARepeat: false,
                                     keyCode: UInt16(o["code"] as? Int ?? 0)) else { return reply(nil, "no such key event") }
      if let h = AppDelegate.hotkeyCode(e, editor: o["editor"] as? Bool ?? false) { reply([h.code, h.mods], nil) } else { reply(nil, nil) }
    case "hand":   // a press, a drag, a scroll or a key on a program's picture (2026-12-23), as AppKit gives one to the view at that
      // point: { key, kind, x, y } in shares of the picture, a scroll's dx, dy in points and its phase. An event sent to a window kept aside reaches no view.
      guard let v = surfaces[o["key"] as? String ?? ""] else { return reply(nil, "no picture for \(o["key"] ?? "?") among \(Array(surfaces.keys))") }
      let at = v.convert(NSPoint(x: v.bounds.width * (o["x"] as? Double ?? 0.5), y: v.bounds.height * (o["y"] as? Double ?? 0.5)), to: nil)
      let kinds: [String: NSEvent.EventType] = ["down": .leftMouseDown, "drag": .leftMouseDragged, "up": .leftMouseUp]
      let hit = window.contentView?.superview?.hitTest(at)
      guard hit === v else { return reply(nil, "a press there goes to \(hit.map { String(describing: type(of: $0)) } ?? "nothing")") }
      if let kind = kinds[o["kind"] as? String ?? ""],
         let e = NSEvent.mouseEvent(with: kind, location: at, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) {
        switch kind { case .leftMouseDown: v.mouseDown(with: e); case .leftMouseDragged: v.mouseDragged(with: e); default: v.mouseUp(with: e) }
        return reply(true, nil)
      }
      if o["kind"] as? String == "scroll",
         let wheel = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: Int32(o["dy"] as? Int ?? 0), wheel2: Int32(o["dx"] as? Int ?? 0), wheel3: 0) {
        wheel.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1)
        wheel.setIntegerValueField(.scrollWheelEventScrollPhase, value: [1: 1, 4: 2, 8: 4][o["phase"] as? Int ?? 0] ?? 0)   // NSEvent's, as Quartz numbers them
        wheel.location = CGPoint(x: at.x, y: (NSScreen.screens.first?.frame.height ?? 0) - at.y)   // of no window: its place there is its place on the screen
        guard let e = NSEvent(cgEvent: wheel) else { return reply(nil, "no scroll") }
        v.scrollWheel(with: e); return reply(true, nil)
      }
      guard let chars = o["chars"] as? String,
            let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                     context: nil, characters: chars, charactersIgnoringModifiers: chars, isARepeat: false, keyCode: UInt16(o["code"] as? Int ?? 0)) else { return reply(nil, "no such thing for a hand to do") }
      guard window.makeFirstResponder(v) else { return reply(nil, "it does not take the keys") }
      v.keyDown(with: e); reply(true, nil)
    case "gesture":   // a press of the user's in a pane page's view, as the event monitors mark one (2026-11-27)
      guard let v = paneViews[o["key"] as? String ?? ""] else { return reply(nil, "no view for \(o["key"] ?? "?")") }
      gestureAt[ObjectIdentifier(v)] = Date(); reply(true, nil)
    case "policy":   // the pane's delegate asked about a link clicked in a page with `mods` held (2026-12-10), as WebKit asks
      // for a click of the user's: a script's click() carries no modifier to the navigation, and an AppKit event sent
      // to a window kept aside reaches no page. Marked the user's, as the monitor would; answers allow or cancel.
      guard let v = paneViews[o["key"] as? String ?? ""], let url = URL(string: o["url"] as? String ?? "") else { return reply(nil, "no view or no url") }
      let named: [String: NSEvent.ModifierFlags] = ["cmd": .command, "alt": .option, "shift": .shift, "ctrl": .control]
      let flags = (o["mods"] as? [String] ?? []).reduce(NSEvent.ModifierFlags()) { $0.union(named[$1] ?? []) }
      gestureAt[ObjectIdentifier(v)] = Date()
      paneDelegate.webView(v, decidePolicyFor: ProbeLinkClick(url: url, mods: flags)) { reply($0 == .cancel ? "cancel" : "allow", nil) }
    case "drag":   // a drag of text or a link over the board's view (2026-12-04): AppKit's calls in the order given, what each
      // returned. Never files: the view takes those, and a drop types into a drawer and brings the app forward.
      let steps = o["steps"] as? [String] ?? [], known = ["entered", "updated", "exited", "prepare", "perform", "conclude", "ended"]
      if let odd = steps.first(where: { !known.contains($0) }) { return reply(nil, "no such step of a drag: \(odd)") }
      let pb = NSPasteboard.withUniqueName()
      pb.clearContents()
      if let link = (o["link"] as? String).flatMap(URL.init(string:)) { pb.writeObjects([link as NSURL]) }
      if let text = o["text"] as? String { pb.setString(text, forType: .string) }
      let drag = ProbeDrag(pb, at: web.convert(NSPoint(x: web.bounds.midX, y: web.bounds.midY), to: nil), in: window)
      let said: [Any] = steps.map { step in
        switch step {
        case "entered": return web.draggingEntered(drag).rawValue
        case "updated": return web.draggingUpdated(drag).rawValue
        case "exited": web.draggingExited(drag); return true
        case "prepare": return web.prepareForDragOperation(drag)
        case "perform": return web.performDragOperation(drag)
        case "conclude": web.concludeDragOperation(drag); return true
        default: web.draggingEnded(drag); return true
        }
      }
      DispatchQueue.main.asyncAfter(deadline: .now() + 2) { pb.releaseGlobally() }   // WebKit may read it after
      reply(said, nil)
    case "gpu":   // WebKit's GPU process (2026-12-13): its pid, 0 while none runs; `kill` ends it as WebKit's own tests do
      // (GPUProcess.mm: the pool's private `_gpuProcessIdentifier`, then SIGKILL), which the page meets as a crash
      guard let pool = web.configuration.value(forKey: "processPool") as? NSObject,
            pool.responds(to: NSSelectorFromString("_gpuProcessIdentifier")),
            let pid = (pool.value(forKey: "_gpuProcessIdentifier") as? NSNumber)?.int32Value else { return reply(nil, "no _gpuProcessIdentifier in this WebKit") }
      if pid > 0, o["kill"] as? Bool == true, kill(pid, SIGKILL) != 0 { return reply(nil, "kill \(pid): errno \(errno)") }
      reply(Int(pid), nil)
    case "held":   // what Notification Center would hold (2026-12-26): put there with `banners`, then what is left of it
      if let banners = o["banners"] as? [[String]] { probeHeld = banners }
      reply(probeHeld, nil)
    case "die":   // the board's web process ended as a crash would (2026-12-26): what it runs is lost, and WebKit tells the shell
      guard let pid = (web.value(forKey: "_webProcessIdentifier") as? NSNumber)?.int32Value, pid > 0 else { return reply(nil, "no web process") }
      reply(kill(pid, SIGKILL) == 0, nil)
    case "find":   // ⌘F's bar over a page (2026-12-21): the menu's own actions, a word typed, the keys given to a page — then what it says
      switch o["act"] as? String ?? "" {
      case "open": findInPage(nil)
      case "next": findNext(nil)
      case "previous": findPrevious(nil)
      case "done": findDone(nil)
      case "type":
        findField.stringValue = o["word"] as? String ?? ""
        controlTextDidChange(Notification(name: NSControl.textDidChangeNotification, object: findField))
      case "keys": window.makeFirstResponder((o["key"] as? String).flatMap { paneViews[$0] } ?? web)
      default: break
      }
      let bar = findBar.convert(findBar.bounds, to: nil), page = paneTarget.flatMap { paneViews[$0] }.map { $0.convert($0.bounds, to: nil) } ?? .zero
      reply(["on": findOn, "word": findField.stringValue, "count": findCount.stringValue, "typing": findField.currentEditor() != nil,
             "onPage": keysOnPage, "right": page.maxX - bar.maxX, "top": page.maxY - bar.maxY, "wide": bar.width, "high": bar.height,
             "ink": probeHex(findField.textColor ?? .clear), "ground": probeHex(findBar.layer?.backgroundColor.flatMap { NSColor(cgColor: $0) } ?? .clear),
             "said": probeHex(findCount.textColor ?? .clear)], nil)
    case "keys":   // which view has them (2026-12-28), "board" or a page by its key; first, a press on one, as `press` names it: the monitor's word, then the keys
      if let on = o["press"] as? String {
        if on != "board" { toBoard("window.peixPaneFocus && window.peixPaneFocus(\(jsLit(on)))", completionHandler: nil) }
        window.makeFirstResponder(on == "board" ? web : paneViews[on])
      }
      let holder = window.firstResponder as? NSView
      reply(holder.map { view in view.isDescendant(of: web) ? "board" : paneViews.first { view.isDescendant(of: $0.value) }?.key ?? "" } ?? "", nil)
    case "type":   // keys typed with the board's view holding them (2026-12-31): NSEvents to the web view, as AppKit hands it a person's
      window.makeFirstResponder(web)
      for ch in o["text"] as? String ?? "" {
        for kind in [NSEvent.EventType.keyDown, .keyUp] {
          guard let e = NSEvent.keyEvent(with: kind, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                         context: nil, characters: String(ch), charactersIgnoringModifiers: String(ch), isARepeat: false, keyCode: ch == "\r" ? 36 : 0) else { return reply(nil, "no such key event") }
          if kind == .keyDown { web.keyDown(with: e) } else { web.keyUp(with: e) }
        }
      }
      reply(true, nil)
    case "paste":   // Edit's Paste with the board's keys (2026-12-24): whether the menu offers it, and pressed when it does. The Mac's own clipboard is never written, nor said
      window.makeFirstResponder(web)
      let item = NSMenuItem(title: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "")
      let offered = web.validateUserInterfaceItem(item)
      if offered, o["press"] as? Bool == true { NSApp.sendAction(#selector(NSText.paste(_:)), to: web, from: nil) }
      reply(offered, nil)
    case "answered":   // a banner answered (2026-12-26): Reply… with `text`, Done with `done`, else Yes — then every banner the app would have shown so far
      let text = o["text"] as? String ?? ""
      if o["done"] as? Bool == true { bannerAnswer("peixDone", o["chat"] as? String ?? "", [], not: "Not marked done") }
      else if text.isEmpty { bannerAnswer("peixYes", o["chat"] as? String ?? "", [""]) } else { bannerAnswer("peixReply", o["chat"] as? String ?? "", [text, ""], wrote: text) }
      reply(probeBanners, nil)
    case "banners": reply(probeBanners, nil)
    case "clicked":   // a banner clicked (2026-12-31): its chat opened
      open(sessionId: o["chat"] as? String ?? ""); reply(true, nil)
    case "refuse":   // macOS's word on its notifications, as the app comes forward to it; how often System Settings was asked for
      if let on = o["on"] as? Bool { probeRefused = on; tellNotify() }
      reply(probeAsked, nil)
    case "quit": exit(0)
    default: reply(nil, "no such thing to do: \(o["do"] ?? "?")")
    }
  }
}

extension BoardWindow {
  /// Kept aside with a sheet up as well: AppKit slides a window until its sheet is whole on the screen, and back when it goes.
  override func setFrameOrigin(_ point: NSPoint) {
    if !kProbeAside || attachedSheet == nil { super.setFrameOrigin(point) }
  }
}

/// A link clicked in a page's main frame with `mods` held, as WebKit describes one to the pane's delegate (2026-12-10).
final class ProbeLinkClick: WKNavigationAction {
  private let url: URL, mods: NSEvent.ModifierFlags
  init(url: URL, mods: NSEvent.ModifierFlags) { self.url = url; self.mods = mods; super.init() }
  override var request: URLRequest { URLRequest(url: url) }
  override var navigationType: WKNavigationType { .linkActivated }
  override var modifierFlags: NSEvent.ModifierFlags { mods }
  override var targetFrame: WKFrameInfo? { nil }
}
