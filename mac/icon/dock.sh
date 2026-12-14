#!/bin/sh
# Have the Dock show the app's icon as it is now. build.sh runs it once the app installed has another icon than the one it
# replaced; by hand, when the Dock shows an old one. The Dock keeps the pictures it drew in a file of its own and goes by
# that: an app replaced, touched or registered again redraws nothing, and a Dock started again reads the old picture back
# (macOS 27.2). So the file goes, and the Dock with it, which launchd starts again at once: it blinks, no window moves. By
# KILL, since a Dock that quits could write the file again on its way out. No peixAIrada in the Dock, and it is left alone.
set -eu
defaults read com.apple.dock 2>/dev/null | grep -qF '"net.peixairada.app"' || exit 0
CACHE=$(getconf DARWIN_USER_CACHE_DIR)
[ -n "$CACHE" ] || { echo "no cache folder: the Dock may show the old icon" >&2; exit 1; }
echo "› a new icon: the Dock starts again to show it"
rm -f "${CACHE%/}/com.apple.dock.iconcache"
killall -KILL -u "$(id -un)" Dock
