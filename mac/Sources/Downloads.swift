// A file a page beside a chat gives you to save (2026-12-26): into your Downloads, at your press alone, and said.
import Cocoa
import CoreServices
import WebKit

extension PaneDelegate: WKDownloadDelegate {
  /// A page's answer that is a file: one WebKit cannot show, or one sent to be saved. Saved when the load followed a press
  /// of yours (`pressed`); else a page that is there stays, not taken away by a file. A tab opened on such a file shows
  /// what it can of it, as does a frame.
  func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
               decisionHandler: @escaping @MainActor @Sendable (WKNavigationResponsePolicy) -> Void) {
    let sent = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased() ?? ""
    guard !response.canShowMIMEType || sent.hasPrefix("attachment") else { return decisionHandler(.allow) }
    if response.isForMainFrame ? pressed.contains(ObjectIdentifier(webView)) : lately?(webView) ?? false { return decisionHandler(.download) }
    let there = webView.backForwardList.currentItem?.url
    if response.canShowMIMEType, !response.isForMainFrame || there == nil || there == response.response.url { return decisionHandler(.allow) }
    if there != nil { unasked(webView) }
    decisionHandler(.cancel)
  }
  /// A file no press of yours asked for: not saved, and said where its page is in sight.
  func unasked(_ webView: WKWebView) {
    let site = webView.url?.host ?? "a page"
    logLine("pane: a file from \(site) not saved — no click or key of yours there")
    if !webView.isHidden { told?(site, "refused", nil) }
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
  func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

  /// On its way it is `<name>.download`, and has its name once it is whole: half a file is never taken for one.
  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                completionHandler: @escaping @MainActor @Sendable (URL?) -> Void) {
    guard let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first else { return completionHandler(nil) }
    let file = freeFile(PaneDelegate.fileName(suggestedFilename), in: folder)
    saving.append((download, file))
    logLine("pane: a file from \(response.url?.host ?? "a page") — on its way to Downloads")
    told?(file.lastPathComponent, "saving", nil)
    completionHandler(PaneDelegate.half(file))
  }
  func downloadDidFinish(_ download: WKDownload) {
    guard let asked = ended(download) else { return }
    var half = PaneDelegate.half(asked), marks = URLResourceValues()
    // marked as a browser marks one, so that macOS looks at an app or a script in it before it first runs
    marks.quarantineProperties = [kLSQuarantineTypeKey as String: kLSQuarantineTypeWebDownload as String, kLSQuarantineAgentNameKey as String: "peixAIrada"]
    do { try half.setResourceValues(marks) } catch { logLine("pane: a file not marked as downloaded: \(error.localizedDescription)") }
    do {
      let file = PaneDelegate.there(asked) ? freeFile(asked.lastPathComponent, in: asked.deletingLastPathComponent()) : asked   // taken meanwhile
      try FileManager.default.moveItem(at: half, to: file)
      logLine("pane: the file is in Downloads")
      told?(file.lastPathComponent, "saved", file.path)
    } catch { unsaved(asked, error) }   // whole, under its other name
  }
  func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
    let file = ended(download)
    if let file { try? FileManager.default.removeItem(at: PaneDelegate.half(file)) }   // there may be none of it
    unsaved(file, error)
  }
  private func unsaved(_ file: URL?, _ error: Error) {
    logLine("pane: a file not saved: \(error.localizedDescription)")
    told?(file?.lastPathComponent ?? "The file", "failed", error.localizedDescription)
  }
  private func ended(_ download: WKDownload) -> URL? {
    guard let at = saving.firstIndex(where: { $0.download === download }) else { return nil }
    return saving.remove(at: at).file
  }
  private static func half(_ file: URL) -> URL { file.appendingPathExtension("download") }
  private static func there(_ file: URL) -> Bool { (try? FileManager.default.attributesOfItem(atPath: file.path)) != nil }   // a dead link too

  /// A page's name for a file, as one of a folder: no path in it, nothing that hides it or its end, none too long.
  static func fileName(_ given: String) -> String {
    let flat = given.components(separatedBy: CharacterSet(charactersIn: "/:\\")).last ?? ""
    let plain = String(String.UnicodeScalarView(flat.unicodeScalars.filter { !CharacterSet.controlCharacters.contains($0) }))
      .trimmingCharacters(in: .whitespaces)
    let name = String(plain.drop { $0 == "." })
    guard !name.isEmpty else { return "download" }
    let end = (name as NSString).pathExtension
    let tail = end.isEmpty || end.utf8.count > 20 ? "" : ".\(end)"
    var stem = String(name.dropLast(tail.count))
    while stem.utf8.count > 200 { stem.removeLast() }
    return stem + tail
  }
  /// The first of `name.zip`, `name 2.zip`… that nothing in the folder has, nor a file on its way there.
  private func freeFile(_ name: String, in folder: URL) -> URL {
    let end = (name as NSString).pathExtension, stem = (name as NSString).deletingPathExtension
    var file = folder.appendingPathComponent(name), copy = 1
    while saving.contains(where: { $0.file == file }) || PaneDelegate.there(file) || PaneDelegate.there(PaneDelegate.half(file)) {
      copy += 1
      file = folder.appendingPathComponent("\(stem) \(copy)\(end.isEmpty ? "" : ".\(end)")")
    }
    return file
  }
}
