// The system's notifications: an alert posted, and answered where it shows.
import Cocoa
import UserNotifications

extension AppDelegate {
  // ---- notifications ----------------------------------------------------------------------------

  func setUpNotifications() {
    guard Bundle.main.bundleIdentifier != nil else { return }
    let center = UNUserNotificationCenter.current()
    center.delegate = self
    // What an alert can be answered with where it shows (2026-10-12): a reply — written into the chat's Claude when its
    // drawer runs here —, done (the card's ✓), or later (the same alert again in 15 minutes). A question is opened, or
    // put off; a ✓ is not offered on it, since a tick ends the chat's processes and a question is Claude waiting. Any of
    // them can mute the chat that sent it (2026-11-02).
    // Later on a reply, a PR's turn or a chat back is the chat snoozed for an hour (2026-11-24, round XXX's S3, `peixSnooze`):
    // its card leaves the list and comes back with a banner of its own. A question's stays the banner again in 15 minutes:
    // a question wakes a snooze.
    let later = UNNotificationAction(identifier: "snooze", title: "In 15 minutes", options: [])
    let hour = UNNotificationAction(identifier: "snooze-hour", title: "In an hour", options: [])
    // What acts on a chat asks for the Mac unlocked first (2026-11-06): Reply… types into its claude and presses ⏎, Done
    // ends its processes, Mute quiets it — none of them anybody's at a locked screen. The snooze changes nothing.
    let done = UNNotificationAction(identifier: "done", title: "Done", options: [.authenticationRequired])
    let mute = UNNotificationAction(identifier: "mute", title: "Mute this chat", options: [.authenticationRequired])
    let reply = UNTextInputNotificationAction(identifier: "reply", title: "Reply…", options: [.authenticationRequired], textInputButtonTitle: "Send", textInputPlaceholder: "to Claude, in its drawer")
    // A reply that ends on a question a yes answers has one, first (2026-12-24): the page types it into the chat (`peixYes`)
    let yes = UNNotificationAction(identifier: "yes", title: "Yes", options: [.authenticationRequired])
    center.setNotificationCategories([
      UNNotificationCategory(identifier: "reply-yes-drawer", actions: [yes, reply, done, hour, mute], intentIdentifiers: [], options: []),
      UNNotificationCategory(identifier: "reply-yes", actions: [yes, done, hour, mute], intentIdentifiers: [], options: []),
      UNNotificationCategory(identifier: "reply-drawer", actions: [reply, done, hour, mute], intentIdentifiers: [], options: []),
      UNNotificationCategory(identifier: "reply", actions: [done, hour, mute], intentIdentifiers: [], options: []),
      UNNotificationCategory(identifier: "later", actions: [later, mute], intentIdentifiers: [], options: []),
      UNNotificationCategory(identifier: "hour", actions: [hour, mute], intentIdentifiers: [], options: []),
      // lunch time (2026-10-18): the menus (the board in front, ⌥⌘M's chalkboard), Going, or the reminder again in 15
      // minutes — the server's In 15 min, so every page's sign agrees, and its alert comes back by itself
      // a loop's run that waits on you (2026-12-14): Review — its chat, or its loop's page —, or the banner again in an hour
      UNNotificationCategory(identifier: "loop", actions: [
        UNNotificationAction(identifier: "loop-review", title: "Review", options: [.foreground]),
        UNNotificationAction(identifier: "loop-later", title: "Later", options: []),
      ], intentIdentifiers: [], options: []),
      UNNotificationCategory(identifier: "lunch", actions: [
        UNNotificationAction(identifier: "lunch-menus", title: "Menus", options: [.foreground]),
        UNNotificationAction(identifier: "lunch-going", title: "Going", options: []),
        UNNotificationAction(identifier: "lunch-snooze", title: "In 15 minutes", options: []),
      ], intentIdentifiers: [], options: []),
    ])
    center.getNotificationSettings { settings in
      logLine("notifications: current authorization = \(settings.authorizationStatus.rawValue)")
    }
    center.requestAuthorization(options: [.alert, .sound]) { [weak self] granted, error in
      DispatchQueue.main.async {
        self?.useUN = granted && error == nil
        self?.tellNotify()
        logLine("notifications: granted=\(granted) error=\(error?.localizedDescription ?? "none") → useUN=\(granted && error == nil)")
      }
    }
  }

  /// Whether macOS refuses the app's banners, told to the page (`peixNotify`), which says so on its bar and in Settings: as
  /// the board loads, as the app comes forward, and as an alert finds it out.
  func tellNotify() {
    #if PEIX_PROBE
    toBoard("window.peixNotify?.(\(probeRefused))", completionHandler: nil)
    #else
    guard Bundle.main.bundleIdentifier != nil else { return }
    UNUserNotificationCenter.current().getNotificationSettings { [weak self] settings in
      let refused = settings.authorizationStatus == .denied
      DispatchQueue.main.async { self?.toBoard("window.peixNotify?.(\(refused))", completionHandler: nil) }
    }
    #endif
  }
  /// The app's own pane of System Settings, where a refusal is taken back: the page can name no such address (kHandOn).
  func openNotifySettings() {
    #if PEIX_PROBE
    probeAsked += 1
    #else
    guard let id = Bundle.main.bundleIdentifier,
          let url = URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=\(id)") else { return }
    logLine("notify: System Settings › Notifications opened")
    NSWorkspace.shared.open(url)
    #endif
  }

  /// The banners of replies `read` and of questions `answered` taken out of Notification Center, a question's put off for
  /// later with them, there or still to come.
  func takeBack(read: Set<String>, answered: Set<String>) {
    guard !read.isEmpty || !answered.isEmpty else { return }
    #if PEIX_PROBE
    return probeOver(read, answered)
    #else
    guard useUN else { return }
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: answered.map { $0 + "-later" })
    center.getDeliveredNotifications { list in
      let over = list.map { ($0.request.identifier, $0.request.content.categoryIdentifier) }.filter { AppDelegate.isOver($0.0, kind: $0.1, read, answered) }
      if !over.isEmpty { center.removeDeliveredNotifications(withIdentifiers: over.map(\.0)) }
    }
    #endif
  }
  /// By its category: a PR's turn, a branch that moved and the rest come under their chat's id as well, and stay.
  static func isOver(_ id: String, kind: String, _ read: Set<String>, _ answered: Set<String>) -> Bool {
    kind.hasPrefix("reply") ? read.contains(id) : kind == "later" && answered.contains(id.hasSuffix("-later") ? String(id.dropLast(6)) : id)
  }

  /// `heading` is the server's own when it has one (a PR come round to you: "Your move · repo#n"), else the kind's.
  /// `hash` is where a click lands when it is not the chat alone — a PR's alert, its timeline on that PR (2026-10-17).
  /// `at` is the alert's time: a reply from its banner is for that turn alone (2026-11-27, `peixReply`), and so is `yes`,
  /// offered when that turn ends on a question a yes answers (`peixYes`).
  /// `actions` are a plugin's buttons (2026-12-19, kind `plugin`, its `hash` `<plugin>:<id>`): {id, title}, three at most.
  func notify(kind: String, heading given: String, project: String, title: String, snippet: String, sessionId: String, drawer: Bool = false, hash: String = "", at: String = "", yes: Bool = false, actions: [[String: Any]] = []) {
    let heading = !given.isEmpty ? given : (kind == "reply" ? "Claude replied" : "Claude is asking you") + (project.isEmpty ? "" : " · \(project)")
    let body = [title, snippet].filter { !$0.isEmpty }.joined(separator: "\n")
    #if PEIX_PROBE
    if probeTold(heading, body) { return }   // kept for the check to read: no banner of the Mac's
    #endif
    // The permission is read as each alert comes (2026-11-30), not at launch alone: allowed in System Settings, the next
    // banner is the app's own; refused, there is none — the Dock's badge and its bounce still say it —, never one posted
    // as Script Editor's in spite of the answer. osascript is for an app the system cannot post for, or not asked yet.
    guard Bundle.main.bundleIdentifier != nil else { return notifyViaAppleScript(heading, title, snippet) }
    UNUserNotificationCenter.current().getNotificationSettings { [weak self] settings in
      let status = settings.authorizationStatus
      DispatchQueue.main.async {
        guard let self else { return }
        self.useUN = status == .authorized || status == .provisional
        if status == .denied { self.tellNotify(); return logLine("notify: none (notifications are refused in System Settings)") }
        guard self.useUN else {
          logLine("notify: falling back to osascript (authorization = \(status.rawValue))")
          return self.notifyViaAppleScript(heading, title, snippet)
        }
        let content = UNMutableNotificationContent()
        content.title = heading
        content.body = body
        content.sound = .default
        content.userInfo = ["sessionId": sessionId, "hash": hash, "kind": kind, "at": at]
        // a reply the page refused (`unsent`, 2026-11-27) takes the banner's place, with nothing to answer it with
        let buttons: [(String, String)] = kind == "plugin" ? Array(actions.compactMap { act in
          guard let id = act["id"] as? String, let name = act["title"] as? String, !id.isEmpty, !name.isEmpty else { return nil }
          return (id, name)
        }.prefix(3)) : []
        content.categoryIdentifier = kind == "plugin" ? (buttons.isEmpty ? "" : "plugin:" + buttons.map { $0.0 }.joined(separator: ",") + ":" + buttons.map { $0.1 }.joined(separator: ",")) : kind == "lunch" ? "lunch" : kind == "loop" ? "loop" : sessionId.isEmpty || kind == "unsent" ? "" : kind == "reply" || kind == "back" ? (yes ? "reply-yes" : "reply") + (drawer ? "-drawer" : "") : kind == "needs-input" ? "later" : "hour"
        let req = UNNotificationRequest(identifier: kind == "lunch" ? "lunch" : kind == "plugin" || sessionId.isEmpty ? UUID().uuidString : sessionId,
                                        content: content, trigger: nil)
        let post = { [weak self] in
          UNUserNotificationCenter.current().add(req) { [weak self] err in
            logLine("notify: UN add \(err.map { "failed: \($0.localizedDescription)" } ?? "ok")")
            if err != nil { DispatchQueue.main.async { self?.notifyViaAppleScript(heading, title, snippet) } }
          }
        }
        if buttons.isEmpty { post() } else { self.pluginCategory(content.categoryIdentifier, buttons, then: post) }
      }
    }
  }

  /// A plugin's buttons (2026-12-19): a category made of them the first time that set comes, beside the app's own —
  /// which every launch sets afresh. A press asks for the Mac unlocked, as Done does, and goes back to the page
  /// (`peixPluginAct`), which tells the plugin.
  func pluginCategory(_ id: String, _ buttons: [(String, String)], then post: @escaping () -> Void) {
    let center = UNUserNotificationCenter.current()
    center.getNotificationCategories { have in
      if !have.contains(where: { $0.identifier == id }) {
        let made = UNNotificationCategory(identifier: id, actions: buttons.map {
          UNNotificationAction(identifier: "x-act:\($0.0)", title: $0.1, options: [.authenticationRequired])
        }, intentIdentifiers: [], options: [])
        center.setNotificationCategories(have.union([made]))
      }
      DispatchQueue.main.async(execute: post)
    }
  }

  /// Fallback when the system cannot post for the app (an unsigned build, an add that failed) — never for a refusal.
  private func notifyViaAppleScript(_ heading: String, _ subtitle: String, _ body: String) {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
    // its words after `--` (2026-11-27), as the server's own: a heading that starts with a dash is no option to osascript
    p.arguments = ["-e", "on run argv",
                   "-e", "display notification (item 3 of argv) with title (item 1 of argv) subtitle (item 2 of argv) sound name \"Glass\"",
                   "-e", "end run", "--", heading, subtitle, body]
    try? p.run()
  }

  /// A banner's answer, given to the page (`peixReply`, `peixYes`), which says itself what it could not send, and its other
  /// buttons (2026-12-31). With no page of the board's there to take it — still loading, the server down — it is said
  /// here, with the words you wrote.
  func bannerAnswer(_ call: String, _ id: String, _ args: [String], wrote text: String = "", not heading: String = "Reply not sent", chat: String? = nil) {
    let given = ([id] + args).map(jsLit).joined(separator: ", ")
    toBoard("!!window.\(call) && (window.\(call)(\(given)), true)") { [weak self] took, _ in
      guard took as? Bool != true else { return }
      logLine("notify: \(call) for \(id.prefix(8)) not taken: the board was not open")
      self?.notify(kind: "unsent", heading: heading, project: "", title: "",
                   snippet: "the board was not open" + (text.isEmpty ? "" : ". You wrote: “\(text)”"), sessionId: chat ?? id)
    }
  }

  func userNotificationCenter(_ center: UNUserNotificationCenter,
                              didReceive response: UNNotificationResponse,
                              withCompletionHandler completionHandler: @escaping () -> Void) {
    let id = response.notification.request.content.userInfo["sessionId"] as? String ?? ""
    let hash = response.notification.request.content.userInfo["hash"] as? String ?? ""
    let kind = response.notification.request.content.userInfo["kind"] as? String ?? ""
    let at = response.notification.request.content.userInfo["at"] as? String ?? ""
    switch response.actionIdentifier {
    case let act where act.hasPrefix("x-act:"):   // a plugin's button (2026-12-19): to the page, which tells the plugin
      logLine("notify: plugin \(hash) \(act.dropFirst(6))")
      bannerAnswer("peixPluginAct", hash, [String(act.dropFirst(6)), id], not: "Your press did nothing", chat: id)
    case _ where kind == "plugin":   // the banner itself: what its alert said to open (2026-12-20, `peixPluginOpen`), else its chat
      showWindow(nil)
      toBoard("window.peixPluginOpen?.(\(jsLit(hash)), \(jsLit(id))) ?? false") { [weak self] said, _ in
        if (said as? Bool) != true, !id.isEmpty { self?.open(sessionId: id, hash: "") }
      }
    case "lunch-going", "lunch-snooze":
      logLine("notify: lunch \(response.actionIdentifier)")
      bannerAnswer("peixLunch", response.actionIdentifier == "lunch-going" ? "going" : "snooze", [], not: "Your press did nothing", chat: "")
    case "lunch-menus":
      showWindow(nil); toBoard("window.peixLunch?.('menus')", completionHandler: nil)
    case _ where kind == "lunch":   // the banner itself: the menus
      showWindow(nil); toBoard("window.peixLunch?.('menus')", completionHandler: nil)
    case "loop-later":   // a loop's run: the banner again in an hour
      let again = UNNotificationRequest(identifier: UUID().uuidString, content: response.notification.request.content,
                                        trigger: UNTimeIntervalNotificationTrigger(timeInterval: 60 * 60, repeats: false))
      UNUserNotificationCenter.current().add(again) { err in logLine("notify: loop later \(err.map { "failed: \($0.localizedDescription)" } ?? "in an hour")") }
    case _ where kind == "loop" && id.isEmpty:   // Review, or the banner: the run on its loop's page
      showWindow(nil); toBoard("window.peixLoop?.(\(jsLit(hash)))", completionHandler: nil)
    case "reply" where !id.isEmpty:   // into the chat's Claude, by the page (peixReply): the drawer's socket is the page's to speak
      let text = (response as? UNTextInputNotificationResponse)?.userText ?? ""
      logLine("notify: reply to \(id.prefix(8)) (\(text.count) chars)")
      if !text.isEmpty { bannerAnswer("peixReply", id, [text, at], wrote: text) }
    case "yes" where !id.isEmpty:
      logLine("notify: yes to \(id.prefix(8))")
      bannerAnswer("peixYes", id, [at])
    case "done" where !id.isEmpty:
      logLine("notify: done \(id.prefix(8))")
      bannerAnswer("peixDone", id, [], not: "Not marked done")
    case "mute" where !id.isEmpty:
      logLine("notify: mute \(id.prefix(8))")
      bannerAnswer("peixMute", id, [], not: "Not muted")
    case "snooze-hour" where !id.isEmpty:   // the chat snoozed an hour, by the page (2026-11-24): the server wakes it, with its own banner
      logLine("notify: snooze \(id.prefix(8)) an hour")
      bannerAnswer("peixSnooze", id, [], not: "Not put off")
    case "snooze":
      let again = UNNotificationRequest(identifier: (id.isEmpty ? UUID().uuidString : id) + "-later", content: response.notification.request.content,
                                        trigger: UNTimeIntervalNotificationTrigger(timeInterval: 15 * 60, repeats: false))
      UNUserNotificationCenter.current().add(again) { err in logLine("notify: later \(err.map { "failed: \($0.localizedDescription)" } ?? "in 15 min")") }
    default:
      if !id.isEmpty { open(sessionId: id, hash: hash) } else { showWindow(nil) }
    }
    completionHandler()
  }

  func userNotificationCenter(_ center: UNUserNotificationCenter,
                              willPresent notification: UNNotification,
                              withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    completionHandler([.banner, .sound])
  }
}
