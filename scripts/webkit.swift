// The page as the app's engine draws it (2026-10-11, late night): the harness is Chrome, and a bug of WebKit's alone
// passes every scenario — rings in step read their start back from the script and drew each ring where it began.
// This loads a page in a WKWebView, runs a body of script on it and, asked, captures the window as WebKit's compositor
// drew it — CGWindowListCreateImage on its own window, which needs no Screen Recording grant. The window is opaque and
// on screen by one pixel, in a corner of the main screen no other screen touches: wholly off a screen, WebKit hides
// the page and runs no frames; at 1 % alpha the capture comes back premultiplied, its colours in steps of 85.
// Over all else, on every Space, no mouse, and never hidden for being covered (2026-12-31): a window over that one pixel hid
// the page, whose clock stood still for the rest of the run, and nothing said so. A page hidden at any time all the same
// fails the run. WK_PIDFILE is given the web process's pid. WK_BORDERS and WK_COUNTERS draw
// WebKit's compositing borders and repaint counters into the page (what is a layer, what repaints), and a body can ask
// this side for the compositor's layer tree, the web process's memory, or a line said at once (2026-10-13; see `Asks`),
// and for what the window really showed, frame by frame, or a new size for it (2026-11-05; `burst`).
// Driven by scripts/webkit.mjs, which compiles it:
//   webkit <url> <body> <shot.png or ""> <then or "">
import AppKit
import WebKit

let env = ProcessInfo.processInfo.environment
let args = CommandLine.arguments
func fail(_ s: String, _ code: Int32 = 1) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(code) }
guard args.count == 5, let url = URL(string: args[1]) else { fail("usage: webkit <url> <body> <shot.png|\"\"> <then|\"\">", 2) }
let body = args[2], shotPath = args[3], then = args[4]
let W = Double(env["WK_W"] ?? "1600") ?? 1600, H = Double(env["WK_H"] ?? "900") ?? 900
let settle = Double(env["WK_WAIT"] ?? "0.3") ?? 0.3, timeout = Double(env["WK_TIMEOUT"] ?? "30") ?? 30

// What every body has at hand: frames, sleeps, a poll; and the board ready — its snapshot, and the chat of --hash open.
let tools = """
  const frame = () => new Promise(r => requestAnimationFrame(r)), sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 10000, what = String(fn)) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v;
    if (Date.now() - t0 > ms) throw new Error('timed out waiting for ' + what); await sleep(50); } };
  const ask = what => window.webkit.messageHandlers.wk.postMessage(what);
  const layers = () => ask('layers'), footprint = () => ask('footprint'), muted = () => ask('muted'), say = line => ask('say:' + line);
  const burst = (ms, rect, dir = '') => ask('burst:' + JSON.stringify({ ms, rect, dir })), resize = (w, h) => ask('resize:' + w + 'x' + h);
  const wheel = (x, y, dy) => ask('wheel:' + [x, y, dy].join(','));
  """
let ready = """
  if (document.visibilityState === 'hidden') throw new Error('the page is hidden (the screen locked, or asleep?): WebKit runs no frames then');
  if (window.peix) await until(() => peix.state().snapshots > 0, 12000, 'the board\\'s snapshot');
  if (HASH) { location.hash = HASH; await until(() => peix.state().current === HASH && document.querySelector('#log')?.dataset.sid === HASH, 8000, 'the chat to open'); }
  """
// The captured frame, for --then: `shot.px(x, y)` → [r, g, b] at a point in CSS px; `shot.where(test, [x, y, w, h])` →
// how many pixels pass test(r, g, b) in that rect (the window by default), and their centroid in CSS px.
let shotTools = """
  const img = new Image(); img.src = 'data:image/png;base64,' + PNG; await img.decode();
  const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const D = cx.getImageData(0, 0, cv.width, cv.height).data, S = cv.width / innerWidth;
  const at = (i, j) => { const k = (j * cv.width + i) * 4; return [D[k], D[k + 1], D[k + 2]]; };
  const shot = { width: cv.width, height: cv.height, scale: S, px: (x, y) => at(Math.round(x * S), Math.round(y * S)),
    where(test, [x, y, w, h] = [0, 0, innerWidth, innerHeight]) { let n = 0, sx = 0, sy = 0;
      for (let j = Math.max(0, Math.round(y * S)); j < Math.min(cv.height, Math.round((y + h) * S)); j++)
        for (let i = Math.max(0, Math.round(x * S)); i < Math.min(cv.width, Math.round((x + w) * S)); i++) if (test(...at(i, j))) { n++; sx += i; sy += j; }
      return n ? { n, x: +(sx / n / S).toFixed(1), y: +(sy / n / S).toFixed(1) } : { n: 0 }; } };
  """
// The page's prefs start empty (a store of its own) but for what's new, seen (2026-11-24), WK_PREFS over them; WK_KEY is the board's key, as the app gives it
// (2026-10-16).
let seed = """
  window.PEIX_KEY = \((env["WK_KEY"] ?? "").debugDescription);
  document.addEventListener('visibilitychange', () => { if (document.hidden) window.__wkHid ??= Math.round(performance.now()); });
  window.__wkErrs = []; addEventListener('error', e => __wkErrs.push(String(e.message) + ' @' + e.lineno));
  addEventListener('unhandledrejection', e => __wkErrs.push('unhandled rejection: ' + String(e.reason)));
  try { const k = 'peixairada-prefs', p = JSON.parse(localStorage.getItem(k) || '{}'); if (!('newsSeen' in p)) p.newsSeen = ['space', 'panes']; Object.assign(p, \(env["WK_PREFS"] ?? "{}"));
    localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage, or prefs that do not read: the page starts from its own defaults */ }
  """

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: W, height: H), styleMask: [.borderless], backing: .buffered, defer: false)
let config = WKWebViewConfiguration()
config.websiteDataStore = .nonPersistent()
config.userContentController.addUserScript(WKUserScript(source: seed, injectionTime: .atDocumentStart, forMainFrameOnly: true))
// WebKit's own debug drawing, by preference setters the SDK does not declare
func setPref(_ name: String) {
  let sel = Selector(name), p = config.preferences
  guard p.responds(to: sel) else { return FileHandle.standardError.write("this WebKit has no \(name)\n".data(using: .utf8)!) }
  typealias Set = @convention(c) (AnyObject, Selector, Bool) -> Void
  unsafeBitCast(p.method(for: sel), to: Set.self)(p, sel, true)
}
if env["WK_BORDERS"] != nil { setPref("_setCompositingBordersVisible:") }
if env["WK_COUNTERS"] != nil { setPref("_setCompositingRepaintCountersVisible:") }
let wv = WKWebView(frame: win.contentView!.bounds, configuration: config)
win.contentView!.addSubview(wv)
// What a body can ask of this side (2026-10-13): `layers()`, the compositor's tree of CALayers as text, one
// `(layer bounds …)` a layer (1,325 for 400 cards was that day's explosion); `footprint()`, the web process's memory as
// Activity Monitor counts it, `{ now, peak }` in MB; `say(line)`, the line on stderr at once — a run's progress, which
// scripts/perf.mjs reads to start `sample` on a phase.
final class Asks: NSObject, WKScriptMessageHandlerWithReply {
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
    let what = m.body as? String ?? ""
    if what.hasPrefix("say:") {
      FileHandle.standardError.write((what.dropFirst(4) + "\n").data(using: .utf8)!)
      return replyHandler(true, nil)
    }
    if what.hasPrefix("resize:") {
      let p = what.dropFirst(7).split(separator: "x").compactMap { Double($0) }
      guard p.count == 2 else { return replyHandler(nil, "resize: <w>x<h>") }
      win.setContentSize(NSSize(width: p[0], height: p[1])); wv.frame = win.contentView!.bounds
      return replyHandler(true, nil)
    }
    // a turn of the wheel at a point of the page, given to the web view alone: with no window of its own an event's place
    // is the screen's, so the page's point is written there (2026-12-28)
    if what.hasPrefix("wheel:") {
      let p = what.dropFirst(6).split(separator: ",").compactMap { Double($0) }
      guard p.count == 3, let turn = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: Int32(-p[2]), wheel2: 0, wheel3: 0) else { return replyHandler(nil, "wheel: x,y,dy") }
      turn.location = CGPoint(x: p[0], y: (NSScreen.screens.first?.frame.height ?? 0) - (wv.bounds.height - p[1]))
      if let event = NSEvent(cgEvent: turn) { wv.scrollWheel(with: event) }
      return replyHandler(true, nil)
    }
    if what.hasPrefix("burst:") {
      guard let o = (try? JSONSerialization.jsonObject(with: Data(what.dropFirst(6).utf8))) as? [String: Any], let ms = (o["ms"] as? NSNumber)?.doubleValue,
            let r = (o["rect"] as? [NSNumber])?.map({ $0.doubleValue }), r.count == 4 else { return replyHandler(nil, "burst: ms, [x, y, w, h], dir") }
      return burst(ms: ms, rect: r, dir: o["dir"] as? String ?? "", window: UInt32(win.windowNumber), points: win.contentView!.bounds.width) { replyHandler($0, nil) }
    }
    switch what {
    case "layers": replyHandler((wv.perform(Selector(("_caLayerTreeAsText")))?.takeUnretainedValue() as? String) ?? "", nil)
    case "muted": replyHandler((wv.value(forKey: "_mediaMutedState") as? NSNumber)?.intValue == 1, nil)
    case "footprint":
      guard let pid = (wv.value(forKey: "_webProcessIdentifier") as? NSNumber)?.int32Value else { return replyHandler(nil, "no web process") }
      var info = rusage_info_current()
      let rc = withUnsafeMutablePointer(to: &info) { $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_CURRENT, $0) } }
      if rc != 0 { return replyHandler(nil, "proc_pid_rusage: \(String(cString: strerror(errno)))") }
      replyHandler(["now": Double(info.ri_phys_footprint) / 1_048_576, "peak": Double(info.ri_lifetime_max_phys_footprint) / 1_048_576], nil)
    default: replyHandler(nil, "no such ask: \(what)")
    }
  }
}
wv.configuration.userContentController.addScriptMessageHandler(Asks(), contentWorld: .page, name: "wk")
win.ignoresMouseEvents = true
win.level = .screenSaver   // as the shell's probe: above the Dock and whatever else comes to that corner
// …and what is covered is not hidden: a switch of WebKit's own, undeclared as the ones above
let occlusion = Selector(("_setWindowOcclusionDetectionEnabled:"))
if wv.responds(to: occlusion) { typealias Set = @convention(c) (AnyObject, Selector, Bool) -> Void; unsafeBitCast(wv.method(for: occlusion), to: Set.self)(wv, occlusion, false) }
else { FileHandle.standardError.write("this WebKit has no _setWindowOcclusionDetectionEnabled:, a window over the page's corner hides it\n".data(using: .utf8)!) }
win.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
// one pixel of it on the main screen, in the first corner where the rest falls on no other screen
if let main = NSScreen.screens.first {
  let f = main.frame, corners = [(f.maxX - 1, f.minY - H + 1), (f.minX - W + 1, f.minY - H + 1), (f.maxX - 1, f.maxY - 1), (f.minX - W + 1, f.maxY - 1)]
  // a mirror of the main screen has its frame (2026-10-13: a display mirrored left no corner clear): the same pixels,
  // not another screen the window could show on
  let others = NSScreen.screens.dropFirst().filter { $0.frame != f }
  let spot = corners.first { c in others.allSatisfy { !$0.frame.intersects(NSRect(x: c.0, y: c.1, width: W, height: H)) } }
  if let (x, y) = spot { win.setFrameOrigin(NSPoint(x: x, y: y)) } else { fail("no corner of the main screen is clear of the others") }
}
win.orderFrontRegardless()

func run(_ js: String, _ argv: [String: Any], _ done: @escaping (String) -> Void) {
  wv.callAsyncJavaScript("return JSON.stringify(await (async () => { \(js) })()) ?? 'undefined'", arguments: argv, in: nil, in: .page) { r in
    switch r {
    case .success(let v): done(v as? String ?? "\(String(describing: v))")
    case .failure(let e): fail("EXCEPTION: " + ((e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? "\(e)"))
    }
  }
}
// The window's pixels in sRGB, as the page's colours are written: the capture is in the display's space.
func srgb(_ img: CGImage) -> NSBitmapImageRep {
  let ctx = CGContext(data: nil, width: img.width, height: img.height, bitsPerComponent: 8, bytesPerRow: 0,
                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  ctx.draw(img, in: CGRect(x: 0, y: 0, width: img.width, height: img.height))
  return NSBitmapImageRep(cgImage: ctx.makeImage()!)
}
typealias Capture = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
// unavailable in the SDK since macOS 15, still in the system: looked up by name
let capture = unsafeBitCast(dlsym(dlopen(nil, RTLD_NOW), "CGWindowListCreateImage"), to: Capture.self)

// What the window showed, frame by frame, for ms: the window server's own frames, not the page's idea of them, taken as fast
// as they come (about 1 ms each at nominal resolution). A capture is kept only when the part asked for (x, y, w, h in CSS px)
// differs from the last kept, judged on a small copy, since 2400×1300 held per capture is gigabytes. Each kept: `t` ms from the
// start, `ink` the share of the part not its commonest colour, `bands` that by thirty bands from the top (`.` none, `-` a
// trace, `+` some, `#` much), so a screen with its bottom gone shows; `file` its PNG in dir, if one is given (2026-11-05).
func burst(ms: Double, rect r: [Double], dir: String, window: UInt32, points: Double, done: @escaping ([String: Any]) -> Void) {
  DispatchQueue.global(qos: .userInteractive).async {
    let sW = 400, sH = 220, space = CGColorSpace(name: CGColorSpace.sRGB)!, raw = CGImageAlphaInfo.noneSkipLast.rawValue
    let small = CGContext(data: nil, width: sW, height: sH, bitsPerComponent: 8, bytesPerRow: sW * 4, space: space, bitmapInfo: raw)!
    var kept: [(Double, CGImage)] = [], caps = 0, last = 0; let t0 = Date()
    while Date().timeIntervalSince(t0) * 1000 < ms {
      // optionIncludingWindow (1 << 3); boundsIgnoreFraming (1 << 0), nominalResolution (1 << 4)
      guard let img = capture(.null, 1 << 3, window, 1 | (1 << 4))?.takeRetainedValue() else { continue }
      caps += 1
      let s = Double(img.width) / points
      guard let part = img.cropping(to: CGRect(x: r[0] * s, y: r[1] * s, width: r[2] * s, height: r[3] * s)) else { continue }
      small.draw(part, in: CGRect(x: 0, y: 0, width: sW, height: sH))
      let d = small.data!.assumingMemoryBound(to: UInt8.self); var hash = 5381
      for i in stride(from: 0, to: sW * sH * 4, by: 4) { hash = (hash &* 33) &+ Int(d[i]) &+ Int(d[i + 1]) << 8 }
      if hash != last { last = hash; kept.append((Date().timeIntervalSince(t0) * 1000, part)) }
    }
    if !dir.isEmpty { try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true) }
    let frames: [[String: Any]] = kept.enumerated().map { i, f in
      let w = f.1.width, h = f.1.height, c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space, bitmapInfo: raw)!
      c.draw(f.1, in: CGRect(x: 0, y: 0, width: w, height: h))
      let d = c.data!.assumingMemoryBound(to: UInt8.self), key = { (o: Int) in Int(d[o] >> 3) << 10 | Int(d[o + 1] >> 3) << 5 | Int(d[o + 2] >> 3) }
      var hist = [Int: Int]()
      for y in stride(from: 0, to: h, by: 2) { for x in stride(from: 0, to: w, by: 2) { hist[key((y * w + x) * 4), default: 0] += 1 } }
      let mode = hist.max { $0.value < $1.value }?.key ?? 0, total = hist.values.reduce(0, +)
      var ink = [Int](repeating: 0, count: 30), n = ink
      for y in stride(from: 0, to: h, by: 2) { let b = min(29, y * 30 / max(1, h)); for x in stride(from: 0, to: w, by: 2) { n[b] += 1; if key((y * w + x) * 4) != mode { ink[b] += 1 } } }
      let bands = zip(ink, n).map { a, m -> String in let v = m > 0 ? Double(a) / Double(m) : 0; return v == 0 ? "." : v < 0.02 ? "-" : v < 0.08 ? "+" : "#" }.joined()
      var row: [String: Any] = ["t": Int(f.0), "ink": Double(total - (hist[mode] ?? 0)) / Double(max(1, total)), "bands": bands]
      if !dir.isEmpty, let im = c.makeImage(), let png = NSBitmapImageRep(cgImage: im).representation(using: .png, properties: [:]) {
        let file = dir + "/" + String(format: "%03d.png", i); try? png.write(to: URL(fileURLWithPath: file)); row["file"] = file
      }
      return row
    }
    DispatchQueue.main.async { done(["caps": caps, "frames": frames]) }
  }
}

func finish() {
  wv.evaluateJavaScript("JSON.stringify([window.__wkErrs || [], window.__wkHid ?? null])") { v, _ in
    let said = (v as? String).flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [Any] } ?? []
    if let errs = said.first as? [String], !errs.isEmpty { fail("page JS errors: \(errs)") }
    if let at = said.last as? Int { fail("the page was hidden \(at) ms after its load began, and WebKit runs no frames then: what this printed, drew or measured is of a page that stood still") }
    exit(0)
  }
}
final class Loaded: NSObject, WKNavigationDelegate {
  var once = false
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    if once { return }; once = true
    // the web process's pid, for a caller that reads its CPU time (scripts/perf.mjs, 2026-10-13)
    if let f = env["WK_PIDFILE"], let pid = webView.value(forKey: "_webProcessIdentifier") as? NSNumber {
      try? "\(pid.intValue)".write(toFile: f, atomically: true, encoding: .utf8)
    }
    // No sound from the harness (2026-11-01), by a private setter as the preferences above: _WKMediaAudioMuted, which WebKit
    // hands on to Web Audio's destination.
    let mute = Selector(("_setPageMuted:"))
    if wv.responds(to: mute) { typealias Set = @convention(c) (AnyObject, Selector, UInt) -> Void; unsafeBitCast(wv.method(for: mute), to: Set.self)(wv, mute, 1) }
    else { FileHandle.standardError.write("this WebKit has no _setPageMuted:, the page can make a sound\n".data(using: .utf8)!) }
    run(tools + ready + body, ["HASH": env["WK_HASH"] ?? ""]) { out in
      print(out)
      if shotPath.isEmpty && then.isEmpty { return finish() }
      DispatchQueue.main.asyncAfter(deadline: .now() + settle) {
        // optionIncludingWindow (1 << 3), boundsIgnoreFraming (1 << 0)
        guard let img = capture(.null, 1 << 3, UInt32(win.windowNumber), 1)?.takeRetainedValue() else { fail("no image of the window") }
        let png = srgb(img).representation(using: .png, properties: [:])!
        if !shotPath.isEmpty {
          do { try png.write(to: URL(fileURLWithPath: shotPath)) } catch { fail("cannot write \(shotPath): \(error)") }
          FileHandle.standardError.write("screenshot → \(shotPath)\n".data(using: .utf8)!)
        }
        if then.isEmpty { return finish() }
        run(tools + shotTools + then, ["PNG": png.base64EncodedString()]) { out in print(out); finish() }
      }
    }
  }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { fail("load failed: \(error.localizedDescription)") }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    fail("load failed: \(error.localizedDescription) — is the server running at \(CommandLine.arguments[1])?")
  }
}
let loaded = Loaded()
wv.navigationDelegate = loaded
if url.isFileURL { wv.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent()) } else { wv.load(URLRequest(url: url)) }
DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { fail("timed out after \(Int(timeout)) s") }
app.run()
