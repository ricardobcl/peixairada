#!/bin/sh
# The node that runs the board's server, put into the app being built, and its version said (2026-12-31).
#   mac/bundle-node.sh <the app's Contents/Resources/node>
# The one on PATH, the one that ran npm install, says its own path: mise's `node` and asdf's are shims, another program by
# that name, and mise itself went into the app. The copy is started here as it has to start there, alone and with nothing in
# its environment. Homebrew's cannot: it is a stub that looks for its library beside it, which wants some 25 more. For such a
# one a line that runs the installed node goes in, by the path a brew upgrade keeps (opt/, not Cellar/<version>). A node that
# answers in neither way ends the build: the app went out with a server that never started, and nothing said so.
set -eu
DEST="${1:?the path in the app it goes to}"
NODE=$(node -p process.execPath)
WANT=$(node -p process.version)
starts() { [ "$(env -i "$DEST" --version 2>/dev/null)" = "$WANT" ]; }

rm -f "$DEST"
cp "$NODE" "$DEST"
chmod +x "$DEST"
if starts; then echo "  node $WANT bundled"; exit 0; fi

KEPT=$(printf '%s' "$NODE" | sed 's|/Cellar/\([^/]*\)/[^/]*/|/opt/\1/|')
[ "$KEPT" -ef "$NODE" ] || KEPT=$NODE
rm -f "$DEST"
printf "#!/bin/sh\nexec '%s' \"\$@\"\n" "$(printf '%s' "$KEPT" | sed "s/'/'\\\\''/g")" > "$DEST"
chmod +x "$DEST"
starts || { rm -f "$DEST"; echo "node $WANT ($NODE) does not start from inside the app, nor by its own path: the app would have no server" >&2; exit 1; }
echo "  node $WANT, a copy of which does not start by itself: the app runs $KEPT"
