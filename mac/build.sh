#!/bin/sh
# Build peixAIrada.app — a native WKWebView shell that bundles the board and its server.
#   mac/build.sh            build mac/build/peixAIrada.app
#   mac/build.sh install    build, then move it into /Applications and open it (the board's own rebuild: as it was)
#   mac/build.sh icon       give the installed app the icon the setup picks, nothing compiled: it quits and opens again
#   mac/build.sh clean      remove build artefacts
# Requires the Xcode command line tools (swiftc) and node: the node that runs this is bundled, with node_modules.
set -eu
DIR=$(cd "$(dirname "$0")" && pwd -P)
ROOT=$(cd "$DIR/.." && pwd -P)
command -v node >/dev/null || { echo "node not found on PATH — the one that ran npm install is bundled" >&2; exit 1; }
VERSION=$(node "$ROOT/lib/version.mjs" "$ROOT")   # the one version, counted from the checkout's history (2026-10-21) — the About box shows it
BUILD="$DIR/build"
APP="$BUILD/peixAIrada.app"
# The deployment target must be explicit. swiftc's default follows the *toolchain*, not this Mac:
# a beta Xcode stamped the binary "minos 28.0" on a 27.0 machine and LaunchServices refused to
# open it (-10825, kLSIncompatibleSystemVersionErr) — after the old app had already been removed.
MIN_OS=13.0
TARGET="$(uname -m)-apple-macosx$MIN_OS"

case "${1:-build}" in
  clean) rm -rf "$BUILD" "$DIR/icon/makeicon" "$DIR/icon/peixAIrada.iconset" "$DIR/icon/peixAIrada.icns" "$DIR"/icon/preview-*.png; echo "cleaned"; exit 0;;
  build|install) ;;
  icon) [ -d /Applications/peixAIrada.app ] || { echo "peixAIrada is not in /Applications: mac/build.sh install puts it there, in its icon" >&2; exit 1; };;
  *) sed -n '2,7p' "$0"; exit 1;;
esac

[ "${1:-build}" = icon ] || command -v swiftc >/dev/null || { echo "swiftc not found — install the Xcode command line tools (xcode-select --install)" >&2; exit 1; }

# Run from a terminal drawer *inside* the app, the install would kill itself: quitting the app ends its
# server, the server owns the drawer's PTY, and the signal lands on this script somewhere between the
# quit and the cp — possibly after the rm, leaving no app at all. The drawer's environment inherits the
# app's bundle id, so detect that and rebuild detached: nohup, no tty, output to a log. The chat in the
# drawer ends with the app and is resumed from the board (>_) or with `claude --resume <id>`.
# The detached copy is marked by an *argument*, never an environment variable: `open` hands the
# caller's environment to the app, the app to its server, the server to every drawer, and an env marker
# came back round to the next install from a drawer, which then ran inline and killed itself.
# This user's own temporary folder (2026-11-06), never /tmp: another account could make the lock there first and stop
# every build (the board's own rebuild with them), or put a link where the log is written.
MINE=$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null) || MINE=
[ -n "$MINE" ] && [ -d "$MINE" ] && [ -O "$MINE" ] || { MINE="$HOME/Library/Caches/peixairada"; mkdir -p -m 700 "$MINE"; }
MINE="${MINE%/}"
if [ "${1:-build}" != build ] && [ "${2:-}" != --detached ] && [ "${__CFBundleIdentifier:-}" = net.peixairada.app ]; then
  LOG="$MINE/peixairada-build.log"
  echo "› this terminal lives in a peixAIrada drawer, which dies with the app: rebuilding detached instead"
  echo "  log: $LOG — this chat ends when the app quits; resume it from the board once it is back"
  nohup "$0" "$1" --detached >"$LOG" 2>&1 </dev/null &
  exit 0
fi

# One build at a time, from any checkout (2026-10-14): the board rebuilds the app by itself when it is behind, and two
# installs at once remove each other's app. A lock whose builder is gone is taken over.
LOCK="$MINE/peixairada-build.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  OTHER=$(cat "$LOCK/pid" 2>/dev/null || true)
  if [ -n "$OTHER" ] && kill -0 "$OTHER" 2>/dev/null; then echo "another build of the app is running (pid $OTHER) — nothing done" >&2; exit 1; fi
  rm -rf "$LOCK"; mkdir "$LOCK"
fi
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT

# The icon the setup picks (Settings › Appearance; the first of lib/app-icon.mjs's unless it says), compiled beforehand and
# committed (mac/icon/compile.sh): actool comes with the whole Xcode alone. Assets.car has its layers, light, dark and clear
# (CFBundleIconName); the .icns is the flat one for what reads no catalog (CFBundleIconFile). PeixIcon in Info.plist says
# which the app wears.
ICON=$(node "$ROOT/lib/app-icon.mjs")

if [ "${1:-build}" = icon ]; then
  # The app there as it is, its icon aside: the stamp of what it was built from stays, so one behind is still said to be.
  echo "› the $ICON icon"
  rm -rf "$BUILD"; mkdir -p "$BUILD"
  cp -cR /Applications/peixAIrada.app "$APP" 2>/dev/null || { rm -rf "$APP"; cp -R /Applications/peixAIrada.app "$APP"; }   # an APFS clone where it can be
  cp "$DIR/icon/$ICON/Assets.car" "$DIR/icon/$ICON/AppIcon.icns" "$APP/Contents/Resources/"
  # the first two for an app from before the layered icon, which names none
  for key in CFBundleIconFile=AppIcon CFBundleIconName=AppIcon "PeixIcon=$ICON"; do
    plutil -replace "${key%%=*}" -string "${key#*=}" "$APP/Contents/Info.plist"
  done
else   # built whole, down to its Info.plist

# What it is built from (2026-10-14), stamped into Info.plist as PeixSource: mac/'s tree as it stands, uncommitted changes
# in, through an index of its own (the checkout's is not touched). The board compares it with HEAD's mac/ (readApp in
# server/update.mjs) to tell an app older than its checkout — commits made here as much as pulled ones. Empty outside git.
# mac/'s notes (*.md, 2026-10-28) are left out on both sides (macSource): a note is no rebuild.
IDX="$MINE/peixairada-src.$$"
SOURCE=$( { cd "$ROOT" && export GIT_INDEX_FILE="$IDX" && git read-tree HEAD && git add -A -- mac \
  && git ls-files -z -- 'mac/*.md' | git update-index --force-remove -z --stdin && git write-tree --prefix=mac/; } 2>/dev/null ) || SOURCE=
rm -f "$IDX" "$IDX.lock"

echo "› compile"
rm -rf "$BUILD"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
# Every file in Sources (2026-11-25: main.swift alone before), in C's order, the one shell.mjs and check.sh take them in;
# one module optimized whole (-wmo), as the one file was: per file, a call into another is never inlined.
cd "$DIR/Sources"
swiftc -swift-version 5 -O -wmo -import-objc-header Surface.h -lbsm -target "$TARGET" $(printf '%s\n' *.swift | LC_ALL=C sort) -o "$APP/Contents/MacOS/peixAIrada"

echo "› bundle"
cp "$DIR/icon/$ICON/Assets.car" "$DIR/icon/$ICON/AppIcon.icns" "$APP/Contents/Resources/"
cp "$ROOT/server.mjs" "$APP/Contents/Resources/server.mjs"
cp -R "$ROOT/server" "$APP/Contents/Resources/server"   # its modules (2026-11-25)
cp -R "$ROOT/lib" "$APP/Contents/Resources/lib"   # the terminal holder and the plumbing the server imports
# The node that runs the server travels with the app, the one that ran npm install, so node-pty's native addon matches its
# ABI. The app never looks for node again.
"$DIR/bundle-node.sh" "$APP/Contents/Resources/node"
cp "$ROOT/package.json" "$APP/Contents/Resources/package.json"
# the bundled server has no history to count: its package.json says the version it was built at
node -e 'const fs = require("fs"), [f, v] = process.argv.slice(1), p = JSON.parse(fs.readFileSync(f, "utf8")); p.version = v; fs.writeFileSync(f, JSON.stringify(p, null, 2) + "\n")' "$APP/Contents/Resources/package.json" "$VERSION"
cp -R "$ROOT/public" "$APP/Contents/Resources/public"
# The server imports ws and node-pty, so the bundle carries node_modules — installed here first if
# it is missing. The xterm packages are dev-only (vendored copies live in public/vendor) and are
# pruned from the copy; node-pty's spawn-helper keeps its executable bit through cp -R. Installed as the updater does
# (2026-11-27): `npm ci`, the lockfile's packages and nothing else, no install scripts — node-pty runs from its prebuilt
# binaries, and package.json's postinstall, the helper's bit, is done here.
[ -d "$ROOT/node_modules/node-pty" ] || (cd "$ROOT" && npm ci --ignore-scripts --no-audit --no-fund &&
  { chmod +x node_modules/node-pty/prebuilds/*/spawn-helper 2>/dev/null || true; })
cp -R "$ROOT/node_modules" "$APP/Contents/Resources/node_modules"
# Nothing dev-only travels (2026-11-25): the linters, the formatter and the vendored builds' sources are pruned by the
# lockfile, offline. A prune that fails leaves them in, a bigger app and nothing else.
cp "$ROOT/package-lock.json" "$APP/Contents/Resources/package-lock.json"
(cd "$APP/Contents/Resources" && npm prune --omit=dev --offline --ignore-scripts --no-audit --no-fund --loglevel=error) || echo "  (dev packages not pruned — the app carries them)"
rm -f "$APP/Contents/Resources/package-lock.json"
find "$APP/Contents/Resources/node_modules" -maxdepth 2 -type d -empty -delete
# The xterm *client* packages are dev-only sources for public/vendor; @xterm/headless, addon-serialize and
# addon-unicode-graphemes are the server's (the screen snapshot on attach) and stay.
rm -rf "$APP/Contents/Resources/node_modules/@xterm/xterm" "$APP/Contents/Resources/node_modules/@xterm/addon-fit" "$APP/Contents/Resources/node_modules/@xterm/addon-web-links"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>peixAIrada</string>
  <key>CFBundleDisplayName</key><string>peixAIrada</string>
  <key>CFBundleExecutable</key><string>peixAIrada</string>
  <key>CFBundleIdentifier</key><string>net.peixairada.app</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleIconName</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>PeixSource</key><string>$SOURCE</string>
  <key>PeixIcon</key><string>$ICON</string>
  <key>LSMinimumSystemVersion</key><string>$MIN_OS</string>
  <key>NSHighResolutionCapable</key><true/>
  <!-- ⌃⌘F fills the screen up to the camera housing: never the shrunken compatibility mode for a window behind it -->
  <key>NSPrefersDisplaySafeAreaCompatibilityMode</key><false/>
  <key>NSHumanReadableCopyright</key><string>Local tool — not distributed</string>
  <!-- a page in a tab may be plain http, as in a browser; the shell's own requests stay on this Mac -->
  <key>NSAppTransportSecurity</key><dict>
    <key>NSAllowsLocalNetworking</key><true/>
    <key>NSAllowsArbitraryLoadsInWebContent</key><true/>
  </dict>
</dict></plist>
PLIST
fi
plutil -lint "$APP/Contents/Info.plist" >/dev/null

# Signing. An ad-hoc signature is a new identity every build, and macOS keys its privacy grants (App
# Management, notifications) to the signature: every install reset them. Worse, an ad-hoc app has no
# team, so its own writes into /Applications/peixAIrada.app — the install from a drawer, node-pty's
# chmod at start — count as "another developer modifying an app" and raise the "prevented from
# modifying apps on your Mac" banner. A real identity gives a stable designated requirement and a
# team, and an app may touch apps of its own team. CODESIGN_ID picks it (a hash or a name from
# `security find-identity -v -p codesigning`), and scripts/launchd.sh install hands it to the agent, whose server rebuilds
# the app by itself; unset, the single valid identity in the keychain is used, or of several the first Apple Development
# one (2026-12-31: several were signed ad-hoc); none, or CODESIGN_ID=-, means ad-hoc as before. The first signing asks
# for the key once.
ID="${CODESIGN_ID:-}"
IDS=$(security find-identity -v -p codesigning 2>/dev/null || true)
if [ -z "$ID" ]; then
  OURS=$(printf '%s\n' "$IDS" | grep '^ *[0-9][0-9]*) ' || true)
  [ "$(printf '%s\n' "$OURS" | wc -l)" -eq 1 ] || OURS=$(printf '%s\n' "$OURS" | grep '"Apple Development: ' || true)
  ID=$(printf '%s\n' "$OURS" | sed -n '1s/^ *[0-9]*) \([0-9A-F]*\) .*/\1/p')
fi
[ -n "$ID" ] || ID=-
if [ "$ID" = - ]; then echo "› sign (ad-hoc — privacy grants will not survive the next install; docs/GUIDE.md, Install in full, has the way out)"
else echo "› sign ($(printf '%s\n' "$IDS" | grep -F "$ID" | sed 's/.*"\(.*\)".*/\1/'))"; fi
codesign --force --deep --options runtime -s "$ID" "$APP"   # the hardened runtime (2026-11-06): no DYLD_ libraries, no code but the bundle's own
# not `verify && echo`: set -e lets the left side of an && fail, and an app that does not verify went on to be installed
codesign --verify --deep "$APP" || { echo "the signature does not verify — not installing" >&2; exit 1; }
echo "  signature OK"

if [ "${1:-build}" != build ]; then
  echo "› install"
  # Asked for at a terminal, it opens in front. The board's own (--detached: an update, an icon picked, a build from a
  # drawer) puts the app back as it was: closed, behind the app you are in, or in front (2026-12-31).
  WAS=front
  if [ "${2:-}" = --detached ]; then
    if ! pgrep -xq peixAIrada; then WAS=closed
    elif FRONT=$(lsappinfo info -only bundleid "$(lsappinfo front)" 2>/dev/null) && [ -n "$FRONT" ]; then
      case "$FRONT" in *net.peixairada.app*) ;; *) WAS=behind;; esac
    fi
  fi
  osascript -e 'quit app "peixAIrada"' 2>/dev/null || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do pgrep -xq peixAIrada || break; sleep 0.5; done   # the copy must not land on a running app (a fixed second did not always cover the quit)
  if pgrep -xq peixAIrada; then echo "peixAIrada is still running after 5 s — quit it and run this again (nothing was replaced)" >&2; exit 1; fi
  # another icon than the app there has (one from before Assets.car has none): the Dock is told, below
  NEW_ICON=
  [ ! -d /Applications/peixAIrada.app ] ||
    cmp -s /Applications/peixAIrada.app/Contents/Resources/Assets.car "$APP/Contents/Resources/Assets.car" || NEW_ICON=1
  rm -rf /Applications/peixAIrada.app
  cp -R "$APP" /Applications/
  # notifications are tied to the bundle's identity, so register the installed copy explicitly
  /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister \
    -f /Applications/peixAIrada.app 2>/dev/null || true
  [ -z "$NEW_ICON" ] || "$DIR/icon/dock.sh" || echo "  the Dock may show the old icon until mac/icon/dock.sh is run" >&2
  case "$WAS" in
    front) open /Applications/peixAIrada.app;;
    behind) open -g /Applications/peixAIrada.app --args --behind;;
    closed) echo "  the app was closed, and stays so";;
  esac
  echo "installed → /Applications/peixAIrada.app"
else
  echo "built → $APP"
  echo "run with: open '$APP'    (or mac/build.sh install)"
fi
