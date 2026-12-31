# peixAIrada — the app's shell

The notes for `mac/` alone: `Sources/`, `build.sh`, the icon. The
[root CLAUDE.md](../CLAUDE.md) keeps what the page does across the bridge
(`peixKey`, `peixFill`, `peixPane…`, the posts — its *Hotkeys and the pane*) and points here. Its rules hold here too,
how a note is written among them. **This file stays under 20 000 characters** (`npm run check`). **A note here rebuilds
nothing**: the app's stamp leaves `mac/*.md` out (`macSource` in server/update.mjs, build.sh's `SOURCE`).

## The sources

* **A file per concern**: `main.swift` the globals (`kPort`, the keys, the log, `handOn`) and the start;
  `AppDelegate.swift` every stored property, the launch, front and back, nobody looking, the watchdog;
  `ServerController.swift`; `Window.swift` (`buildWindow`, `wearBar`, `BoardWindow`); `FullScreen.swift` (⌃⌘F, the fill,
  `dockTick`); `Lights.swift`; `Pane.swift` (the pane's views, `PaneDelegate`), `PaneLoads.swift`, `PaneRoom.swift`,
  `Downloads.swift`; `FindBar.swift`; `Keys.swift` (the key monitors, `boardKeys`, `hotkeyCode`, `KeyboardMap`);
  `Bridge.swift` (`toBoard`, the hub's messages); `Surface.swift`, `Surface.h` (a program's picture); `BoardView.swift`
  (the board's view: its load, key and navigation, `BoardWebView`); `StatusItem.swift` (the fish, its menu, the badge);
  `Menus.swift`; `Notifications.swift`.
* **The icons are compiled by hand and committed** (`icon/compile.sh`): `icon/<name>/AppIcon.icon` is a source (Icon
  Composer's `icon.json`, an SVG a layer), and actool needs the whole Xcode, so build.sh only copies the picked one's
  `Assets.car` and `AppIcon.icns`. It writes the tab's (`public/icon/`) and `docs/icon.png` too. The page draws them by
  hand (`APP_ICONS`), the menu bar only the plain fish (`fishFace`). → `npm run check` compares each `AppIcon.sha256`
  with its source; `test/app-icon.test.mjs` the page's drawings.
* **Which icon is the setup's `icon`** (`lib/app-icon.mjs`, the first by default), read by every build. A pick in Settings
  runs `build.sh icon`: the installed app copied, its icon and `PeixIcon` replaced, signed and put back, nothing compiled
  (`wearIcon` in server/update.mjs). → `test/app-icon.test.mjs`, `app-icon.mjs`
* **The Dock never looks for a new icon by itself** (`icon/dock.sh`): an install that changes `Assets.car` deletes the
  Dock's own picture cache and restarts the Dock, once, and only with the app in the Dock. → `test/dock-icon.test.mjs`
* **The board's own rebuild puts the app back as it was** (build.sh's `--detached`): closed, behind (`kBehind`)
  or in front. → `shell-checks/opened-behind.mjs`
* **What the split holds to**: top-level code in `main.swift` alone, and its globals stay there — initialised in order as
  it runs, where another file's are lazy; an extension holds no stored property, so the class's are all in
  `AppDelegate.swift`; a member another file calls is internal, never `private`. build.sh, check.sh and shell.mjs take
  every `Sources/*.swift` in C's order as one module (`-wmo`), and
  check-page.mjs reads `boardKeys`, `cmdKeys` and `hotkeyCode` in `Keys.swift`.

## Keys and menus

* **⌘L is the board's (`peixKey`) from any page but VS Code Web's.** → `hotkeys.mjs`
* **⌘W is the Window menu's item, not the forwarder's**: a key equivalent goes to the key window's views before the
  menu, and a web view with the keys hands it to its page — so the menu hears only a ⌘W the page left alone.
  `closeHalfOrWindow` asks the board (`peixKey('KeyW','cmd')`) and calls `performClose` only on false. Anything else the
  board wants off a ⌘ a menu item claims goes the same way (⌘, does).
* **⌘W in VS Code Web with no editor open closes its tab** (`editorEmptyScript`, `closeWhenEmpty` →
  `window.peixPaneClose(key)` → the page's `dropTab`): the workbench's close-editor takes it whatever is open. A script
  in the `ide:` views alone takes it first only when the editor part is `.content.empty` (one group, no editor), and the
  tab of the view it came from goes, by its key. An editor open, ⌘W is VS Code's; ⌥⌘W closes the tab any time. →
  `tab-keys.mjs`.
* **The tiles' keys are the forwarder's only while the page says they are live** (`tiles` → `tileKeys`, `tileArrows`):
  ⌃⌥⌘T with the chat's tiles about (the page's `tilesOn`), ⌥⌘⇧←→ while the column is split too (`tileKeysOn`) — else a
  pane page keeps them, VS Code's column select. ⌘D ⇧⌘D (iTerm's split) and ⇧⌘⏎ (its Maximize Active Pane, the zoom, by
  key code 36) from any page but VS Code Web's (`hotkeyCode`'s `editor`). ⌃1 to ⌃9 the same way (`choices` →
  `choiceKeys`): only as many as the open place's row answers. → `shell-checks/tile-arrows.mjs`, `choice-keys.mjs` (the
  probe's `hotkey`).
* **A pane page's ⌘R is a key monitor, never a menu key equivalent** (in `installHotkeyForwarder`): a menu's takes the
  key first — VS Code Web's ⌘R is its own, and with no page up ⌘R goes on to whatever has the keys; the View menu's
  *Reload Page* carries none, *Reload Board* is ⌥⌘R (`reloadBoard`). Pinch zooms a page (`allowsMagnification`); each
  navigation is observed (KVO, `paneObs`) and told the page as `peixPaneUrl(key, url)`.
* **⌘F is the page's while it has the keys (`keysOnPage`), else the board's box** (`orBoard`: the board is asked first
  and says whether it took it); VS Code Web keeps its own. The bar (`buildFindBar`) is the box over a page: its place,
  the board's colours and its one word (`peixFindBar`, `peixFindWord`). WebKit's `find(_:configuration:)` steps, the
  match the page's selection, dropped on close (`kDropSelection`); how many is `kFindCount`, read-only and in a world of
  its own, and says nothing where it cannot see the match. A pane change closes it. → `shell-checks/page-find.mjs`.
* **VS Code Web is told the Mac's keyboard layout** (`KeyboardMap`, `ide:` views only): WebKit has no
  `navigator.keyboard`; a user script gives it Chrome's `getLayoutMap()` (`KeyboardMap.current()` over the
  `peixKeyboard` handler) and a `layoutchange` on a new input source (`layoutChanged`).

## The window

* **⌃⌘F's two full screens** (the page's `toggleFull` → `fullscreen` → `spaceMode`): on at quit, `peixairada.fill`, on
  again at launch; `kill -USR1 $(pgrep -x peixAIrada)` too. **Its own Space** is macOS's (`.fullScreenPrimary`), below
  the housing: the page hears no fill. **Up to the notch is the fill** (`toggleFill`; `BoardWindow`, borderless, the
  whole screen): **the menu bar hidden outright on every screen** (`placeFill`, `fillOptions()`), out after a 1 s hold
  at the top edge (`menuOut`, `menuHold`), back once the pointer is below its strip and it has hidden, a let-out one
  tucked after a change of desktop (`tuckMenuBar`); the Dock out after a hold at its edge (`dockTick`);
  `.fullScreenNone`, the green button's plain click the fill (`windowShouldZoom`); ⌘W leaves it first.
  `NSFullScreenMenuItemEverywhere` and `NSPrefersDisplaySafeAreaCompatibilityMode` are false; *Exit Full Screen*
  (View's, the fish's) is retitled in `validateMenuItem`. The page is told `peixFill(on, notch)`, the housing in CSS px.
  → `full-screen-pick.mjs`.
* **Filled on one screen of two, the fill's options hold only while the pointer is on its screen** (`pointerCrossed`,
  `elsewhere`, `elsewhereAfter`): elsewhere `[]` — the menu bars and the Dock as with any window —, what was let out put
  back. **A front no one gave the board is handed back** (`handBack`, `watchFront`): filled, in front within
  `handBackWithin` of a click outside the app that brought another regular app forward, the pointer off the window, it
  goes back to that app, once a click — macOS 27's MenuBarAgent (`SetMenuBars`) makes such an app front. One screen,
  neither. Logged `fill: the pointer`, `focus:`; who made what front is the window server's log (docs/DECISIONS.md,
  2026-11-07).
* **The lights come down with the menu bar** (`lightsTick`): a strip under it, over the pane too — the lights
  (`LightButton`), the title —, the menu bar held out over it (`lightsOut`) until the pointer is below. Both cover the
  head row, so only a hold brings them — the menu bar's own, or the Dock's (with the Dock out AppKit wants the menu bar
  auto-hidden).
* **A window's lights are on the board's top row** (`placeRowLights`; not filled): the bar clear, its title hidden
  (`wearBar`); the page says where (`lights` → `rowAt`, its px × the zoom: one spot whatever is open, every row making
  room, public/css/lights.css) and is told their size (`rowLightsBox`, in `tellFill`; null filled or in macOS's full
  screen). **Drawn** (`rowLights`: the bar's size and step, `barLights`; grey unless key or main; red closes, green
  `toggleFull`, ⌥ zooms): AppKit 27 puts a moved one of its own back (docs/DECISIONS.md); those shown in macOS's full
  screen alone. **A press on the row's bare ground** is the page's `bar` (`onBar`): one, `performDrag` with the press
  (`BoardWebView.lastDown`; its release given back to WebKit, `upAfterDrag`); two, `AppleActionOnDoubleClick`
  (`zoomByBar`); a first click there goes through (`barBand`). → `shell-checks/window-lights.mjs` (the probe's `hit`,
  `main`, `space`, `whole`).
* **In macOS's full screen is `ownSpace`, never the style mask** (`inSpace`): on as the way in starts, off as the way
  out does, the bar, the lights and the page told together. **Out of either full screen the window is whole on a screen
  there is** (`comeBackWhole`, `BoardWindow.whole`).
* **The pane's views**: a web view per page (`paneViews`; `makeRoom`: `paneRoomMost`, an editor four of them, less as
  macOS runs short), each load told to the page (`peixPaneLoad`), a closed tab's let go of after a minute
  (`paneClosed`), placed by the page's `{type:'pane'}`; **the overlay covers the page, not the window**: its top is the
  page's y = 0 — the window's, WebKit's own insets off —, a click on no page let through (`PaneOverlay.hitTest`). A rect
  from the page is in the overlay's terms: anything placed by one hangs from it. A page's new window is a tab beside it
  (`PaneDelegate.open` → `peixPaneOpen`); a link ⌘-clicked one behind it, the page staying in front, ⇧⌘ in front
  (`PaneDelegate.behind`); a link to another host the page's to judge (`PaneDelegate.linkOut` → `peixLinkOut`). A Slack
  page's view alone says which Safari it is (`slackAgent`). → `shell-checks/pane-{place,cmd-click,room}.mjs`,
  `page-{loads,closed}.mjs`.
* **A plugin's program's picture is a surface it shares** (`Surface.h` the messages, a plugin's copy of them the other
  half: change one and older programs break; `SurfaceView`, `surfaces`): `srf<n>:` keys, no page (`paneBox`, never
  `paneTarget`). Taken only with the word, from this user. What the hand does goes to its program, ⌘ aside. Lowered for
  a dialog, the page has its still first (`hideSurface`). → `shell-checks/surface.mjs` (the probe's `hand`).
* **The board starts at the window's top**, a window's bar clear over it, the window's ground and WebKit's `ground`,
  Graphite's frame (`wearBar`). In macOS's full screen the bar slides down over the head row on a ground of its own
  (`groundBar`): AppKit 27's opaque bar draws none. → `shell-checks/window-{ground,lights}.mjs`,
  `titlebar-full-screen.mjs` (`--space`).
* **A banner is the app's own or none** (`notify`): the permission read as each alert comes (`getNotificationSettings` →
  `useUN`), so one given in System Settings needs no relaunch; refused, nothing is posted (logged `notify: none`).
  osascript's — Script Editor's icon and click — only for an app the system cannot post for.
* **A loop's run that waits on you is a `loop` banner**: Review opens its chat, or with none its loop's page
  (`peixLoop`, its `hash` `loop:<loop>:<run>`); Later posts it again an hour on.
* **The badge and the Dock**: the page's `{type: 'state'}` is their number; `refreshBadges` redraws only on a change
  (`badged`), and what left its lists takes its banners back (`takeBack`, by category: `isOver`; →
  `shell-checks/banners-over.mjs`); a newly asking chat, the app behind, bounces the Dock once.
* **The fish in the menu bar** (round XIX; `drawFish`, `fishFace`): dim, nothing wants you (`appearsDisabled`); full,
  something does; its number the questions alone, the Dock's what wants you; belly-up under a waterline with no number
  once the watchdog's 15 s pass (`setServerDown`). **Its menu is the bare minimum** (`rebuildStatusMenu`): the chats
  asking you (a `sectionHeader`, a `subtitle` each, behind `#available`), Show Board, Quit; the server gone, Restart
  Server and its log instead. One `statusMenu`, drawn as it opens (`menuNeedsUpdate`), never while open. On 27.2 a
  status button's `NSApp.currentEvent` has no flags and its type swapped: read `NSEvent.modifierFlags`. Logged `fish:`.
  → `shell-checks/fish-menu.mjs` (the probe's `fish`).
* **About's Copy details asks the shell** (`details` → `tellDetails` → `peixDetails`): macOS, the window's shape and
  inset, the screen, where each page's view really is in the window's terms, never its address. →
  `shell-checks/details.mjs`.
* **The board's view opens the system's file panel** (`runOpenPanelWith` on `AppDelegate`, its `uiDelegate`): an
  `<input type=file>` there, the chat's picture button, is a sheet over the window. →
  `shell-checks/board-file-panel.mjs`.
* **Both web views are inspectable** (Safari → Develop). **A drop brings the app forward** (`onFiles`); in front, a view
  has the keys (`keysBack`, logged `focus:`) — **never made key from its own `didBecomeKey`**.
* **Nobody looking, the board is hidden** (`watchAway`, `showAway`): the screen locked, the display asleep, the screen
  saver up or the session switched away hides the window's content (WebKit stops every web view's frames) until all have
  cleared or the app comes forward; the first responder is put back (logged `away:`).

## What the shell trusts (the security audit)

* **The server proves itself before it is trusted**: every probe (`ServerController.probe`: ours · silent · slow ·
  stranger) sends `x-peix-nonce` and never the key; only an `x-peix-proof` that is the HMAC of it under the key file's
  key (`aliveProof` in server/key.mjs) is the board — adopted, its page loaded, the key script and the hub given. A
  listener that fails it gets nothing, and the window says so. Every load of the board's origin is proved in
  `decidePolicyFor`. → `test/key.test.mjs`, `shell-checks/port-stranger.mjs` (`meta.stranger`).
* **The board's view never leaves the board's origin**, by any kind of navigation (the shell's own `about:blank`
  messages aside), and every call into its page goes through `toBoard`, which says nothing off the board.
  → `board-stays.mjs`.
* **Everything handed to another app goes through `handOn`** (`kHandOn`: http, https, mailto, vscode, vscode-insiders,
  zed, x-github-client) — `external`, a link on the board, the strip's ↗, a pane page; a refusal is logged
  `open: <scheme>: refused`. `setPane` loads http(s) keys only. The board's own (`board`) as its `OUT_OK`: an editor
  only at a file (`kEditors`, `://file/`), no GitHub Desktop. A pane page hands one on only within 1 s of a press or key
  of yours in that view (`gestureAt`, `PaneDelegate.gestured`: WebKit calls a script's `click()` `.linkActivated`), and
  after a sheet naming the app and the link (`askOut`). The hub checks the origin's scheme too. → `scheme-out.mjs`,
  `pane-gesture.mjs`, `pane-ask-out.mjs` (the probe's `gesture`).
* **A plugin's page is logged in only in a store of its own** (`pageCookies`, `pageStores`): `nonPersistent()`, kept
  while the app runs; host-only; the view loaded once every `setCookie` is done; a new window of its host in it too
  (`storeOpened`); logged by count alone. `shut`, the view makes no peer connection (`pageShut`, a file's own page). →
  `shell-checks/{page-cookies,file-aside}.mjs`.
* **A file is saved only at a press of yours in its page** (`Downloads.swift`: `pressed`, `lately`), into Downloads,
  never over one there. → `shell-checks/pane-downloads.mjs`.
* **A page of this Mac's (`isLocalPage`) is never in the default store**, where any port's script reads VS Code Web's
  token: they share `localStore`, a web tab sent to one a new tab (`isStray`). → `shell-checks/local-pages.mjs`.
* **Hardened runtime, no entitlements** (`build.sh`'s codesign; `bundle-node.sh`'s node keeps its own signature).
  `PEIXAIRADA_PORT` and `PEIXAIRADA_NODE` only under `PEIX_PROBE`; the bundled server's environment drops `DYLD_*` and
  `NODE_OPTIONS`. Reply…, Yes, Done and Mute are `.authenticationRequired`; a reply or a yes is for its banner's turn
  (`at`), and a chat that starts asking takes its reply banners back (`state`). `logLine` writes through `redacted()`
  (no `tkn=`, `key=`, `token=`, `ticket=` value). build.sh's lock, log and index and launchd.sh's detached log live in
  `getconf DARWIN_USER_TEMP_DIR` (else `~/Library/Caches/peixairada`, 0700), never `/tmp`. → `log-secrets.mjs`.

## The server and the build

* **The app's server lifecycle** (`ServerController`, main-thread throughout): `start` adopts a server already
  answering, waits for the launchd agent when its plist is installed, else runs the bundled one — one at a time, its log
  appended (`O_APPEND`); `restart` is `launchctl kickstart -k` for an adopted agent, else waits for the probe to fail
  first; the 5 s watchdog probes (`probe`, `/api/alive` with a nonce) and brings the board back once the server proves
  itself. A board on screen (`boardShown`: from its page's commit) is never taken away for a server slow or gone, nor a
  load on its way begun again; one loaded again comes back where it was (`boardAt`). →
  `shell-checks/{server-gone,slow-page}.mjs` The bridge answers the board's own main frame only. **The app's own server
  gives the port back** (`portToAgent`): while it runs with the agent installed, the watchdog asks launchd (`agentPid`,
  `launchctl print`); the same pid on two looks is the agent waiting on the port — the app's own is stopped and the
  agent adopted (`restart`), once per pid.
* **`npm run shell` runs these very files** (`scripts/shell.mjs`, `shell-probe.swift`, `shell-checks/`): with the probe
  beside them and `-D PEIX_PROBE`, which build.sh does not set, on a throwaway server and fixture, a line of JSON each
  way; `ctx` is at the runner's head, and what a check believes is the window's pixels in sRGB (`ask('shot')`,
  `ask('runs')`). Out of the way of the app in use (`kProbeAside`): never in front, one pixel on the screen, its home a
  temp folder (`CFFIXED_USER_HOME`). **It differs from the app in seven places, each a hole in what it proves**: the
  activation policy, `probeBegin`, `BoardWindow`'s frame, `placeFill`, `tellFill`'s left edge, `notify` and `takeBack`
  (no Notification Center); keep them few, and a new command in the probe, not here. **A new check first fails on the
  bug it is for** (`--src <dir>`, a copy of `Sources/` with the fix out). A locked screen is `NOT RUN`, exit 3;
  `--space` is macOS's full screen, and takes the screen. → `shell-up.mjs`.
* **An optional call passed to `super` is one WKWebView answers** (`BoardWebView`'s `webEnds`, `webConcludes`): it has
  no `draggingEnded:`, and passing a text drag's end on ended the app. → `shell-checks/drag-not-files.mjs`.
* Swift: `Result<Void, String>` does not compile; `isReleasedWhenClosed = false` on the window; drop -999 in every
  navigation-failure callback; pin the deployment target (`-target`, `LSMinimumSystemVersion`); an Edit menu or no ⌘V.
  **The board's web view draws no ground** (`drawsBackground` off): the window's `backgroundColor` and
  `underPageBackgroundColor` are the page's `--frame` per appearance, two hex pairs in `buildWindow`.
* Sign with the one Apple Development identity (stable team → App Management grants survive installs); chmod
  node-pty's spawn-helper only when the bit is missing (a same-mode chmod is still a write to the bundle).
