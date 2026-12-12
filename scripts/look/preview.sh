#!/bin/sh
# The Graphite look on this Mac's own chats, beside the real board and out of its way:
#   scripts/look/preview.sh          → http://127.0.0.1:7399, then ⌥⌘Y › Graphite
# A second server from this checkout on its own port and its own state folder (its own key, drawers and ticks), so
# nothing it does reaches the board on 7331. It reads ~/.claude as the board does; the setup is copied without the
# chat, lunch and Jira, which would post, spend or poll twice. No notifications, no plan usage. ⌃C ends it.
set -eu
cd "$(dirname "$0")/../.."
dir="${LOOK_DIR:-/tmp/peix-look}"
port="${PORT:-7399}"
mkdir -p "$dir"
chmod 700 "$dir"
setup="${XDG_CONFIG_HOME:-$HOME/.config}/peixairada/config.json"
if [ -f "$setup" ] && [ ! -f "$dir/config.json" ]; then
  node -e '
    const { readFileSync, writeFileSync } = require("node:fs");
    const { chat, lunch, jira, ...rest } = JSON.parse(readFileSync(process.argv[1], "utf8"));
    writeFileSync(process.argv[2], JSON.stringify(rest, null, 2) + "\n", { mode: 0o600 });
  ' "$setup" "$dir/config.json"
fi
echo "Graphite preview on http://127.0.0.1:$port — pick it with ⌥⌘Y"
PORT="$port" STATE_FILE="$dir/state.json" NOTIFY=off USAGE=off KEY_MODE=lax exec node server.mjs
