#!/bin/sh
# Compile the app's icon from AppIcon.icon (Icon Composer's format: icon.json and an SVG a layer), and what is drawn from
# it: the browser tab's icon and the README's picture. It needs the whole Xcode (actool); build.sh asks for the command
# line tools alone, so what this writes is committed and build.sh copies it. Run it after a change to AppIcon.icon:
# `npm run check` compares AppIcon.sha256 with the source.
set -eu
DIR=$(cd "$(dirname "$0")" && pwd -P)
ROOT=$(cd "$DIR/../.." && pwd -P)
xcrun --find actool >/dev/null 2>&1 || { echo "actool not found: install Xcode, and point xcode-select at it" >&2; exit 1; }
OUT=$(mktemp -d "${TMPDIR:-/tmp}/peixairada-icon.XXXXXX")
OUT=$(cd "$OUT" && pwd -P)   # whole paths only: actool's daemon keeps its first caller's folder
trap 'rm -rf "$OUT"' EXIT
MIN_OS=$(sed -n 's/^MIN_OS=//p' "$ROOT/mac/build.sh")

xcrun actool "$DIR/AppIcon.icon" --compile "$OUT" --app-icon AppIcon --include-all-app-icons \
  --platform macosx --target-device mac --minimum-deployment-target "$MIN_OS" \
  --output-partial-info-plist "$OUT/partial.plist" --enable-on-demand-resources NO --development-region en >"$OUT/log" ||
  { cat "$OUT/log" >&2; exit 1; }
for f in Assets.car AppIcon.icns; do
  [ -s "$OUT/$f" ] || { cat "$OUT/log" >&2; echo "actool wrote no $f" >&2; exit 1; }
done
cp "$OUT/Assets.car" "$OUT/AppIcon.icns" "$DIR/"

node "$ROOT/scripts/favicon.mjs"
iconutil -c iconset "$DIR/AppIcon.icns" -o "$OUT/AppIcon.iconset"
cp "$OUT/AppIcon.iconset/icon_128x128@2x.png" "$ROOT/docs/icon.png"
cat "$DIR"/AppIcon.icon/icon.json "$DIR"/AppIcon.icon/Assets/* | shasum -a 256 | cut -d' ' -f1 >"$DIR/AppIcon.sha256"
echo "wrote mac/icon/Assets.car, AppIcon.icns and AppIcon.sha256, public/favicon.ico, docs/icon.png"
