#!/bin/sh
# The systemd unit for real (scripts/linux.sh service): a Fedora booted with systemd in a container, a user with a manager
# of its own, and scripts/systemd.sh run as that user runs it — installed, answering, restarted with a drawer kept,
# stopped, removed. Nothing of the machine it runs on is touched: its systemd is the container's.
#   linux/service-test.sh <podman|docker> <image>
set -eu
ENGINE=$1 IMAGE=$2 NAME="peixairada-service-$$"
# --systemd=always is podman's alone, and docker would want --privileged for the same
[ "${ENGINE##*/}" = podman ] || { echo "the service's test needs podman: docker boots no systemd without --privileged" >&2; exit 1; }
trap '"$ENGINE" rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
"$ENGINE" run -d --name "$NAME" --network=none --user 0 --systemd=always --tmpfs /tmp "$IMAGE" /usr/sbin/init >/dev/null
root() { "$ENGINE" exec -i --user 0 "$NAME" "$@"; }
dev() {
  "$ENGINE" exec -i --user dev -w /work -e XDG_RUNTIME_DIR=/run/user/1000 \
    -e DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus "$NAME" "$@"
}
until_ok() { # <seconds> <what> <command...>
  LEFT=$1 WHAT=$2; shift 2
  while ! "$@" >/dev/null 2>&1; do
    LEFT=$((LEFT - 1)); [ $LEFT -gt 0 ] || { echo "FAIL: $WHAT" >&2; dev journalctl --user -u peixairada -n 30 --no-pager >&2 || true; exit 1; }
    sleep 1
  done
  echo "ok: $WHAT"
}
until_ok 30 "systemd is up" root systemctl is-active dbus.socket
root loginctl enable-linger dev
until_ok 30 "the user's manager is up" dev systemctl --user is-active default.target
git ls-files -coz --exclude-standard | perl -0ne 'chomp; print "$_\0" if -e || -l' | tar --null -T - -cf - | dev tar -xf -
dev git init -q -b main
# the fake claude, in the place Claude Code's own is
dev sh -c 'mkdir -p ~/.local/bin ~/.claude && ln -s /work/scripts/fakes/fakeclaude.mjs ~/.local/bin/claude'

STATE=/home/dev/.local/state/peixairada
alive() { dev curl -fsS -m 3 http://127.0.0.1:7331/api/alive; }
pid() { dev systemctl --user show -P MainPID peixairada.service; }
# shellcheck disable=SC2016  # expanded in there
api() { # <method> <path>: the key on stdin, never an argument
  dev sh -c 'printf "header = \"x-peix-key: %s\"\n" "$(cat "$1/key")" | curl -fsS -m 10 -K - -X "$2" -H "content-type: application/json" ${4:+-d "$4"} "http://127.0.0.1:7331/$3"' sh "$STATE" "$@"
}

check() { # <what> <command...>
  WHAT=$1; shift
  if "$@" >/dev/null 2>&1; then echo "ok: $WHAT"; else echo "FAIL: $WHAT" >&2; exit 1; fi
}
# what it listens on, by lsof: 127.0.0.1 and no other address
local_only() { [ "$(dev lsof -nP -iTCP:7331 -sTCP:LISTEN -Fn | grep '^n')" = "n127.0.0.1:7331" ]; }
keyless() { [ "$(dev curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:7331/api/config)" = 401 ]; }
private() { [ "$(dev stat -c '%a' "$STATE" "$STATE/key" | tr '\n' ' ')" = "700 600 " ]; }
another() { [ "$(pid)" != "$WAS" ]; }
unanswered() { ! alive; }
# what the holder starts is in its group too
scoped() { root cat "/proc/$HOLDER/cgroup" | grep -q '/peixairada-drawer-[^/]*\.scope$'; }

dev scripts/service.sh install
until_ok 30 "installed, and the board answers" alive
check "the unit is sound" dev systemd-analyze --user verify /home/dev/.config/systemd/user/peixairada.service
check "the state folder and the key are the user's alone" private
check "it listens on this machine alone" local_only
check "no key, no answer" keyless

HOLDER=$(api POST api/terminals '{"cwd":"/work"}' | sed 's/.*"holderPid":\([0-9][0-9]*\).*/\1/')
check "a drawer opened" root kill -0 "$HOLDER"
check "in a group of its own, not the board's" scoped
WAS=$(pid)
dev scripts/service.sh restart
until_ok 30 "restarted, and it answers" alive
check "another process" another
check "the drawer lived through the restart" root kill -0 "$HOLDER"

WAS=$(pid)
root kill -9 "$WAS"
until_ok 30 "killed, it comes back" alive
check "another process again" another
check "and the drawer lived through that" root kill -0 "$HOLDER"

DATA=/home/dev/.local/share
check "a launcher, which the desktop's own check passes" dev desktop-file-validate $DATA/applications/net.peixairada.Board.desktop
check "and its icon" dev sh -c "file $DATA/icons/hicolor/256x256/apps/peixairada.png | grep -q 'PNG image data, 256 x 256'"
AUTOSTART=/home/dev/.config/autostart/net.peixairada.Board.desktop
# shellcheck disable=SC2016  # expanded in there
dev sh -c 'mkdir -p "${1%/*}" && node --input-type=module -e "import { readFileSync } from \"node:fs\"; import { loginEntry } from \"/work/linux/app/rules.mjs\"; process.stdout.write(loginEntry(readFileSync(process.argv[1], \"utf8\")))" "$2" > "$1"' sh $AUTOSTART $DATA/applications/net.peixairada.Board.desktop
check "the window's start at login is an entry of the same kind" dev desktop-file-validate $AUTOSTART
dev systemctl --user stop peixairada.service
until_ok 15 "stopped" unanswered
# what the launcher runs, off its own line; nothing opens in here, where there is no browser to open
dev sh -c "eval \"\$(sed -n 's/^Exec=\\(.*\\) app\$/\\1 open/p' $DATA/applications/net.peixairada.Board.desktop)\""  || true
until_ok 15 "the launcher starts a stopped board" alive

dev scripts/service.sh uninstall
until_ok 15 "removed: nothing answers" unanswered
check "the unit is gone" dev test ! -e /home/dev/.config/systemd/user/peixairada.service
check "and the launcher" dev test ! -e $DATA/applications/net.peixairada.Board.desktop
check "and the start at login" dev test ! -e $AUTOSTART
check "the state is kept" dev test -s "$STATE/state.json"
echo "the service: all ok"
