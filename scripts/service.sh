#!/bin/sh
# The board as a service of this user's, by whatever this system has for one: launchd (scripts/launchd.sh) on a Mac,
# systemd (scripts/systemd.sh) on Linux. The commands are the same: install, restart, open, uninstall, status, logs,
# print; and on Linux, app: the board in its window.
set -eu
DIR=$(dirname "$0")
case "$(uname -s)" in
  Darwin) exec "$DIR/launchd.sh" "$@";;
  Linux)
    command -v systemctl >/dev/null 2>&1 || { echo "no systemd here: run the board by hand with npm start" >&2; exit 1; }
    exec "$DIR/systemd.sh" "$@";;
  *) echo "no service for $(uname -s): run the board by hand with npm start" >&2; exit 1;;
esac
