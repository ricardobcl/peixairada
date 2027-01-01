#!/bin/sh
# Run peixAIrada as a systemd user service: starts at login, restarts if it dies. What scripts/launchd.sh is on a Mac.
#   scripts/systemd.sh install     # write ~/.config/systemd/user/peixairada.service, enable it, start (or restart) it
#   scripts/systemd.sh restart [--after N]   # restart after a change to the server — the drawers stay (each hangs off
#                                  # its own holder, lib/termhold.mjs); N seconds first, for a recap to land
#   scripts/systemd.sh app         # the board in its window (linux/app), or as `open` does where GTK's libraries are missing
#   scripts/systemd.sh open        # the board in the default browser, with its key (a tab the server opens with a ticket)
#   scripts/systemd.sh uninstall   # stop it, disable it, remove the unit and the launcher
#   scripts/systemd.sh status      # is it loaded / running?
#   scripts/systemd.sh logs        # follow the journal
#   scripts/systemd.sh print       # show the unit that would be installed
# PORT / NOTIFY env vars, this shell's PATH and its node are written into the unit at install time — after switching Node
# versions or moving a CLI, install again. CHROME, when this shell has one, too.
#
# KillMode=process: a stop or a restart ends the server alone. A holder that got no scope of its own
# (server/linux/scope.mjs) is in the unit's cgroup, and with the default
# every drawer's claude would go with it. OOMPolicy=continue for the same reason: a build killed for memory in one drawer
# is not the service's end.
# No sandboxing (NoNewPrivileges, ProtectHome, PrivateTmp, a UMask): a drawer is your own shell, started by this service,
# and would inherit every one of them — sudo, your files and your umask would not be what they are in a terminal.
set -eu
UNIT=peixairada.service
DIR=$(cd "$(dirname "$0")/.." && pwd -P)
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
PORT="${PORT:-7331}"
NOTIFY="${NOTIFY:-native}"
case "$PORT" in ''|*[!0-9]*) echo "PORT is not a number: $PORT" >&2; exit 1;; esac

# In a unit `%` begins a specifier, `$` a variable of an Exec line and `\` an escape; a newline would begin a line of its own.
quoted() {
  case "$1" in *'
'*) echo "a newline in a path cannot go in the unit" >&2; exit 1;; esac
  printf '"%s"' "$(printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/%/%%/g')"
}
word() { quoted "$1" | sed -e 's/\$/$$/g'; }   # of an Exec line

node_path() {
  NODE=$(command -v node || true)
  [ -n "$NODE" ] || { echo "node not found in PATH" >&2; exit 1; }
  # the program itself, not a version manager's shim, which needs a shell set up for it
  NODE=$(node -p process.execPath)
  node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a >= 24 || (a === 22 && b >= 16) ? 0 : 1)' ||
    { echo "Node 22.16, or 24 and later, is needed: $NODE is $(node -v)" >&2; exit 1; }
}

# In a desktop session the service waits for it: xdg-open, a dialog and a drawer's clipboard need its WAYLAND_DISPLAY,
# which the session hands systemd as it comes up. With none (ssh, a server), or a session that never reaches the target
# (Xfce, MATE, i3, plain Sway), it starts with the user's manager, and looks for the display when it needs it
# (findDisplay, server/linux/desktop.mjs).
target() {
  if systemctl --user is-active --quiet graphical-session.target 2>/dev/null; then echo graphical-session.target
  else echo default.target; fi
}

# The folders of $1 the service may look for programs in: absolute, there, once each, and nobody else's to write in — a
# mount of an AppImage's under /tmp is on many a PATH, and once it is gone anyone may make that folder and fill it. Nor
# Claude Code's own, there for one session.
safe_path() {
  OUT=
  OLD_IFS=$IFS; IFS=:; set -f
  for d in $1; do
    case "$d" in /tmp/*|/var/tmp/*|/dev/shm/*|/run/*|"$HOME"/.claude/*) continue;; /*) ;; *) continue;; esac
    case ":$OUT:" in *":$d:"*) continue;; esac
    [ -n "$(find -H "$d" -maxdepth 0 -type d \( -user "$(id -u)" -o -user 0 \) ! -perm -0002 2>/dev/null)" ] || continue
    OUT="${OUT:+$OUT:}$d"
  done
  IFS=$OLD_IFS; set +f
  printf '%s' "$OUT"
}

unit() {
  node_path
  AGENT_PATH=$(safe_path "$PATH:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin")
  TARGET=$(target)
  cat <<UNITFILE
# Written by $(printf '%s' "$DIR" | tr -d '\n')/scripts/systemd.sh install: an edit here is lost at the next one.
# Yours go in a drop-in: systemctl --user edit $UNIT
[Unit]
Description=peixAIrada, one board for every Claude Code chat
$([ "$TARGET" = default.target ] || echo "After=$TARGET")

[Service]
Type=exec
ExecStart=$(word "$NODE") $(word "$DIR/server.mjs")
WorkingDirectory=$(printf '%s' "$DIR" | sed -e 's/%/%%/g')
Environment=$(quoted "PORT=$PORT")
Environment=$(quoted "NOTIFY=$NOTIFY")
Environment=$(quoted "PATH=$AGENT_PATH")
Environment=PEIXAIRADA_UNIT=1
$([ -z "${CHROME:-}" ] || echo "Environment=$(quoted "CHROME=$CHROME")")
KillMode=process
OOMPolicy=continue
Restart=always
RestartSec=2

[Install]
WantedBy=$TARGET
UNITFILE
}

answers() { curl -sf -o /dev/null --max-time 2 "http://127.0.0.1:$PORT/api/alive"; }

wait_up() {
  i=0
  while [ $i -lt 40 ]; do answers && return 0; sleep 0.5; i=$((i+1)); done
  echo "the board is not answering on $PORT yet — scripts/systemd.sh logs says why" >&2
  return 1
}

# From a drawer the shell hangs off a holder, and a restart leaves both; still, what restarts the server is not left to
# end with the terminal it was typed in: a scope of its own, as launchd.sh detaches.
case "${1:-}" in install|restart|uninstall)
  case " $* " in *" --detached "*) ;; *)
    if [ -n "${PEIXAIRADA_DRAWER:-}" ]; then
      OUT="${XDG_STATE_HOME:-$HOME/.local/state}/peixairada"
      mkdir -p "$OUT" && chmod 700 "$OUT"
      OUT="$OUT/service.log"
      echo "› this terminal is a peixAIrada drawer: running detached so the change outlives it — log: $OUT"
      nohup setsid "$0" "$@" --detached >"$OUT" 2>&1 </dev/null &
      exit 0
    fi;;
  esac;;
esac

# what the window needs of the system, beside gjs: asked of gjs itself, for a library's file may be there and not its types
window_there() {
  command -v gjs >/dev/null 2>&1 && gjs -c 'const g = imports.gi; g.versions.Gtk = "4.0"; g.versions.Adw = "1"; g.versions.WebKit = "6.0"; g.versions.Soup = "3.0"; g.Adw; g.WebKit; g.Soup;' 2>/dev/null
}

case "${1:-}" in
  app)
    if window_there; then PORT="$PORT" exec gjs -m "$DIR/linux/app/main.mjs"; fi
    [ "${PEIX_START:-}" != tray ] || exit 0   # at login: no tab nobody asked for
    echo "› no window here (scripts/doctor.sh says what is missing): the browser" >&2
    exec "$0" open;;
  install)
    mkdir -p "$UNIT_DIR"
    # checked before the old one goes: a unit systemd refuses must not leave none at all
    TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
    unit > "$TMP/$UNIT"
    if command -v systemd-analyze >/dev/null 2>&1; then
      # systemd 250's: without it, a fault in a unit this one names would count as its own
      ONLY=; ! systemd-analyze --help 2>/dev/null | grep -q -e --recursive-errors || ONLY=--recursive-errors=no
      systemd-analyze --user verify $ONLY "$TMP/$UNIT" || { echo "the unit does not verify — nothing was changed" >&2; exit 1; }
    fi
    # moved to another target since the last install: its old link goes
    systemctl --user disable "$UNIT" >/dev/null 2>&1 || true
    install -m 600 "$TMP/$UNIT" "$UNIT_DIR/$UNIT"
    systemctl --user daemon-reload
    systemctl --user enable --quiet "$UNIT"
    systemctl --user restart "$UNIT"
    # the board among the desktop's programs: its launcher, and the name and icon of its notifications
    PORT="$PORT" "$NODE" "$DIR/scripts/desktop-entry.mjs" install || echo "no launcher: the board opens by scripts/service.sh open" >&2
    wait_up
    echo "installed $UNIT → http://127.0.0.1:$PORT   (scripts/service.sh open; logs: scripts/service.sh logs)";;
  restart)
    AFTER=0; shift
    while [ $# -gt 0 ]; do case "$1" in --after) AFTER="${2:-0}"; shift; [ $# -eq 0 ] || shift;; *) shift;; esac; done
    if [ "$AFTER" -gt 0 ] 2>/dev/null; then echo "› restarting in $AFTER s"; sleep "$AFTER"; fi
    systemctl --user restart "$UNIT"
    wait_up
    echo "restarted $UNIT — the drawers hang off their holders and stay";;
  open)
    # from the launcher too, with nobody to read what it prints: a board that was stopped is started
    answers || { systemctl --user start "$UNIT" && wait_up; } || exit 1
    # the desktop's leave to bring a window to the front, which the browser needs: the server is who starts it
    RAISE=$(printf '%s' "${XDG_ACTIVATION_TOKEN:-}" | tr -cd 'A-Za-z0-9_./:+-')
    if curl -sf -o /dev/null -X POST -H 'content-type: application/json' -d "{\"raise\":\"$RAISE\"}" "http://127.0.0.1:$PORT/api/key/open"; then echo "› a tab with the board's key is opening in your browser"
    else echo "the board did not open one — not answering on $PORT, or a tab was opened a moment ago (scripts/service.sh logs)" >&2; exit 1; fi;;
  uninstall)
    systemctl --user disable --now "$UNIT" 2>/dev/null || true
    rm -f "$UNIT_DIR/$UNIT"
    systemctl --user daemon-reload
    node "$DIR/scripts/desktop-entry.mjs" uninstall || echo "the launcher stays: no node to remove it with" >&2
    echo "removed $UNIT (drawers still open stay until you close them)";;
  status) systemctl --user --no-pager --lines=0 status "$UNIT" 2>/dev/null || echo "$UNIT is not running";;
  logs) exec journalctl --user -u "$UNIT" -n 50 -f;;
  print) unit;;
  *) sed -n '2,13p' "$0"; exit 1;;
esac
