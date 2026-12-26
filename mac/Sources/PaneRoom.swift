// How many pages stay loaded behind the ones on show (2026-12-24): a page you return to is there as you left it.
import Cocoa
import WebKit

extension AppDelegate {
  /// Room for sixteen pages, an editor taking four of them: a whole workbench, its own processes behind it.
  static let paneRoomMost = 16
  static func paneWeight(_ key: String) -> Int { key.hasPrefix("ide:") ? 4 : 1 }

  /// Pages let go of until the rest fit, the least recently shown first: another chat's, then the open chat's own. Never
  /// one on show, nor `sparing`, the one being made; nor a logged-in page of the open chat's, which would come back
  /// somewhere else than you were in it, with what you typed gone.
  func makeRoom(sparing key: String? = nil) {
    let spare = { (one: String) in one == key || self.paneShownKeys.contains(one) }
    while paneViews.keys.reduce(0, { $0 + AppDelegate.paneWeight($1) }) > paneRoom,
          let old = paneOrder.first(where: { !spare($0) && !paneKeys.contains($0) })
            ?? paneOrder.first(where: { !spare($0) && !AppDelegate.isLoggedKey($0) }) {
      letGoOfPane(old)
      logLine("pane: let go of a page of \(AppDelegate.pageURL(of: old)?.host ?? "?") — room for \(paneRoom)")
    }
  }
  /// A closed tab's page, no chat's any more (2026-12-26): its sound stops at once, and it is let go of after a minute —
  /// its scripts and its connections ran on behind for as long as there was room.
  func paneClosed(_ key: String) {
    guard let view = paneViews[key] else { return }
    view.setAllMediaPlaybackSuspended(true)
    let go = DispatchWorkItem { [weak self] in
      self?.letGoOfPane(key)
      logLine("pane: let go of a closed tab's page of \(AppDelegate.pageURL(of: key)?.host ?? "?")")
    }
    paneGoing[key]?.cancel(); paneGoing[key] = go
    DispatchQueue.main.asyncAfter(deadline: .now() + AppDelegate.paneGoingAfter, execute: go)
  }
  /// …its tab back before that (⇧⌘T, a link to it): the page as you left it.
  func paneBack(_ key: String) {
    guard let go = paneGoing.removeValue(forKey: key) else { return }
    go.cancel()
    paneViews[key]?.setAllMediaPlaybackSuspended(false)
  }
  /// macOS says how short of memory the Mac is: half the room, a quarter, and all of it again.
  func watchMemory() {
    let source = DispatchSource.makeMemoryPressureSource(eventMask: [.normal, .warning, .critical], queue: .main)
    source.setEventHandler { [weak self, weak source] in
      guard let self, let word = source?.data else { return }
      self.memoryIs(word)
    }
    source.activate()
    memorySource = source
  }
  func memoryIs(_ word: DispatchSource.MemoryPressureEvent) {
    let room = AppDelegate.paneRoomMost / (word.contains(.critical) ? 4 : word.contains(.warning) ? 2 : 1)
    guard room != paneRoom else { return }
    paneRoom = room
    logLine("pane: memory \(room == AppDelegate.paneRoomMost ? "is fine again" : "is short") — room for \(room) pages")
    makeRoom()
  }
}
