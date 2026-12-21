#!/bin/sh
# Compile the app's icons, one a folder here (their names are lib/app-icon.mjs's): each from its AppIcon.icon (Icon
# Composer's format: icon.json and an SVG a layer), and what is drawn from it, the browser tab's icon and, from the first,
# the README's picture. It needs the whole Xcode (actool); build.sh asks for the command line tools alone, so what this
# writes is committed and build.sh copies the one picked. Run it after a change to an AppIcon.icon, by its name or for all:
# `npm run check` compares each AppIcon.sha256 with the source.
#   mac/icon/compile.sh [name…]
set -eu
DIR=$(cd "$(dirname "$0")" && pwd -P)
ROOT=$(cd "$DIR/../.." && pwd -P)
xcrun --find actool >/dev/null 2>&1 || { echo "actool not found: install Xcode, and point xcode-select at it" >&2; exit 1; }
OUT=$(mktemp -d "${TMPDIR:-/tmp}/peixairada-icon.XXXXXX")
OUT=$(cd "$OUT" && pwd -P)   # whole paths only: actool's daemon keeps its first caller's folder
trap 'rm -rf "$OUT"' EXIT
MIN_OS=$(sed -n 's/^MIN_OS=//p' "$ROOT/mac/build.sh")
NAMES=$(node "$ROOT/lib/app-icon.mjs" --all)
FIRST=$(printf '%s\n' "$NAMES" | head -1)
[ $# -gt 0 ] || set -- $NAMES

for NAME in "$@"; do
  SRC="$DIR/$NAME"; TO="$OUT/$NAME"
  [ -f "$SRC/AppIcon.icon/icon.json" ] || { echo "no icon called $NAME in mac/icon" >&2; exit 1; }
  mkdir "$TO"
  xcrun actool "$SRC/AppIcon.icon" --compile "$TO" --app-icon AppIcon --include-all-app-icons \
    --platform macosx --target-device mac --minimum-deployment-target "$MIN_OS" \
    --output-partial-info-plist "$TO/partial.plist" --enable-on-demand-resources NO --development-region en >"$TO/log" ||
    { cat "$TO/log" >&2; exit 1; }
  for f in Assets.car AppIcon.icns; do
    [ -s "$TO/$f" ] || { cat "$TO/log" >&2; echo "actool wrote no $f for $NAME" >&2; exit 1; }
  done
  cp "$TO/Assets.car" "$TO/AppIcon.icns" "$SRC/"
  node "$ROOT/scripts/favicon.mjs" "$NAME"
  if [ "$NAME" = "$FIRST" ]; then
    iconutil -c iconset "$SRC/AppIcon.icns" -o "$TO/AppIcon.iconset"
    cp "$TO/AppIcon.iconset/icon_128x128@2x.png" "$ROOT/docs/icon.png"
  fi
  cat "$SRC"/AppIcon.icon/icon.json "$SRC"/AppIcon.icon/Assets/* | shasum -a 256 | cut -d' ' -f1 >"$SRC/AppIcon.sha256"
  echo "$NAME: wrote its Assets.car, AppIcon.icns and AppIcon.sha256, and public/icon/$NAME.ico"
done
