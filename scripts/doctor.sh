#!/bin/sh
# What peixAIrada needs of a Linux, looked for: what is missing is named, with the command that installs it. Nothing is
# installed here. On a Mac it says nothing: the README's install covers it.
#   scripts/doctor.sh            # everything: exit 1 when something the board cannot run without is missing
#   scripts/doctor.sh --build    # only what `npm ci` needs, said only when it is missing (make server runs it first)
set -eu
[ "$(uname -s)" = Linux ] || exit 0
BUILD=; [ "${1:-}" = --build ] && BUILD=1
MISSING=; LESS=

has() { command -v "$1" >/dev/null 2>&1; }
# need|want <what it is for> <Fedora's package> <Debian's> <any one of these commands...>
look() {
  kind=$1 why=$2 dnf=$3 apt=$4; shift 4
  for c in "$@"; do if has "$c"; then [ -n "$BUILD" ] || echo "  ok       $c"; return 0; fi; done
  if [ "$kind" = need ]; then echo "  MISSING  $1 — $why"; MISSING=1; else echo "  without  $1 — $why"; LESS=1; fi
  DNF="${DNF:-}${dnf:+ $dnf}"; APT="${APT:-}${apt:+ $apt}"
}

if has node && node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a >= 24 || (a === 22 && b >= 16) ? 0 : 1)'; then
  [ -n "$BUILD" ] || echo "  ok       node $(node -v)"
else
  echo "  MISSING  Node 22.16, or 24 and later — $(has node && node -v || echo none is on the PATH): your distribution's, or mise use -g node@lts"; MISSING=1
fi
if has node && ! (node -e 'new Intl.Segmenter("en").segment("a")[Symbol.iterator]().next()') >/dev/null 2>&1; then
  echo "  MISSING  Node's language data — without it a chat's icon ends the server"; MISSING=1
  DNF="${DNF:-} nodejs$(node -p 'process.versions.node.split(".")[0]')-full-i18n"
fi
# node-pty has no Linux binary in its package: npm compiles it
if [ -n "${CXX:-}" ] && has "$CXX"; then [ -n "$BUILD" ] || echo "  ok       $CXX (CXX)"
else look need "a C++ compiler: npm compiles the terminals' module" gcc-c++ g++ g++ c++; fi
look need "npm compiles the terminals' module" make make make
look need "node-gyp runs on it" python3 python3 python3
if [ -z "$BUILD" ]; then
  look need "the chats' branches and changes" git git git
  look need "which processes run" procps-ng procps ps
  look need "the service's script asks the board whether it is up" curl curl curl
  look need "Claude Code itself: https://claude.com/claude-code" "" "" claude
  if [ -n "$(gjs -c 'const g = imports.gi; g.versions.Gtk = "4.0"; g.versions.Adw = "1"; g.versions.WebKit = "6.0"; g.Adw; g.WebKit; print("ok")' 2>/dev/null)" ]; then echo "  ok       gjs, with libadwaita and WebKitGTK"
  else
    echo "  without  gjs, libadwaita or WebKitGTK 6 — the board in a window of its own; it opens in your browser"; LESS=1
    DNF="${DNF:-} gjs libadwaita webkitgtk6.0"; APT="${APT:-} gjs gir1.2-adw-1 gir1.2-webkit-6.0"
  fi
  look want "a tab with the board's key opened for you" xdg-utils xdg-utils xdg-open
  look want "background commands known to have ended; VS Code Web" lsof lsof lsof
  look want "plugins installed from Settings: it asks you outside the page" zenity zenity zenity
  look want "a Jira token kept in the keyring" libsecret libsecret-tools secret-tool
  look want "the machine kept awake" systemd systemd systemd-inhibit
  look want "PR states" gh gh gh
fi
if [ -n "$MISSING$LESS" ] && [ -n "${DNF:-}" ]; then
  if has dnf; then echo "› sudo dnf install$DNF"; elif has apt-get; then echo "› sudo apt install$APT"
  else echo "› the packages, by Fedora's names:$DNF"; fi
fi
if [ -n "$MISSING" ] && ! has g++; then
  for g in $(printf '%s' "$PATH" | tr ':' '\n' | sed 's,$,/g++-[0-9]*,'); do
    [ -x "$g" ] || continue
    n=${g##*-}; echo "› or with the one there is: CXX=g++-$n CC=gcc-$n make install"; break
  done
fi
[ -z "$MISSING" ] || exit 1
[ -n "$BUILD" ] || echo "ok"
