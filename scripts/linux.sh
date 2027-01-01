#!/bin/sh
# peixAIrada's checks on a Fedora of their own, in a container: the same on any machine with podman (or docker) and in CI.
#   scripts/linux.sh check                 # npm run check, and the shell scripts linted
#   scripts/linux.sh test [file...]        # npm test, or those files (SHARD=1/2 for a part)
#   scripts/linux.sh scenarios [args...]   # the browser scenarios, in its Chromium, or its Firefox: BROWSER=firefox (-- drawer, --shard 1/4)
#   scripts/linux.sh box                   # a goal's round in its sandbox, for real: a container that lets one be made in it
#   scripts/linux.sh service               # the systemd unit for real: installed, restarted, removed, in a booted Fedora
#   scripts/linux.sh shell                 # a shell in it, on a copy of the working tree
#   scripts/linux.sh build                 # the image alone
# The working tree is piped in — tracked files and new ones, never what git ignores — so nothing here is mounted and
# nothing in the checkout is written. No network but for the image's build: a test that reaches for one fails. The
# scenarios have one that leads nowhere: with no interface at all a browser's WebRTC is dead, and a check that a page
# gets nothing out by it would pass whatever the page did.
# ENGINE names podman or docker; OUT a folder the scenarios' pictures and logs are copied to.
set -eu
cd "$(dirname "$0")/.."
ENGINE="${ENGINE:-$(command -v podman || command -v docker || true)}"
[ -n "$ENGINE" ] || { echo "podman or docker is needed" >&2; exit 1; }
IMAGE=localhost/peixairada-linux
NAME="peixairada-linux-$$"
# Chromium's own sandbox needs chroot in its namespace; nothing else is given
CAPS="--cap-drop=ALL --cap-add=SYS_CHROOT --security-opt=no-new-privileges"
# ...and a user namespace to make it in (2026-12-26): podman's seccomp lets an unprivileged process have one, docker's
# only with CAP_SYS_ADMIN, so there Chromium finds no sandbox and aborts. Docker gets no seccomp filter; the rest holds.
case "$("$ENGINE" --version 2>/dev/null)" in
  *podman*) ;;
  *) CAPS="$CAPS --security-opt=seccomp=unconfined";;
esac

build() {
  # what the image is made of names it: built again only when that changes
  TAG=$(cat linux/Containerfile package.json package-lock.json | { sha256sum 2>/dev/null || shasum -a 256; } | cut -c1-16)
  "$ENGINE" image inspect "$IMAGE:$TAG" >/dev/null 2>&1 && return
  # twice: a mirror in the middle of its sync hands out a package that is not the one listed, and dnf refuses it
  "$ENGINE" build -t "$IMAGE:$TAG" -f linux/Containerfile . >&2 ||
    { sleep 30; "$ENGINE" build -t "$IMAGE:$TAG" -f linux/Containerfile . >&2; }
}

# A network with no way out of it (--internal), made once and kept. Firefox's WebRTC looks for the way out before it does
# anything: podman gives it a route that goes nowhere, docker cannot. The addresses are those kept for documentation.
NET=none
nowhere() {
  NET=peixairada-nowhere
  "$ENGINE" network inspect "$NET" >/dev/null 2>&1 && return
  "$ENGINE" network create --internal --subnet 192.0.2.0/24 --gateway 192.0.2.1 --route 0.0.0.0/0,192.0.2.1 "$NET" >/dev/null 2>&1 ||
    "$ENGINE" network create --internal "$NET" >/dev/null 2>&1 ||
    "$ENGINE" network inspect "$NET" >/dev/null # made meanwhile, by another part of the run
}

tree() { git ls-files -coz --exclude-standard | perl -0ne 'chomp; print "$_\0" if -e || -l' | tar --null -T - -cf -; }

# The commands in it get their words as arguments, never put together into a script.
# shellcheck disable=SC2016
UNPACK='tar -xf - && git init -q -b main && git add -A && git commit -qm tree && exec "$@"'

# shellcheck disable=SC2086
inside() {
  tree | "$ENGINE" run --rm -i --init --network="$NET" --name "$NAME" $CAPS \
    --pids-limit=8192 --shm-size=1g ${GITHUB_ACTIONS:+-e GITHUB_ACTIONS} ${BROWSER:+-e BROWSER} "$IMAGE:$TAG" sh -c "$UNPACK" sh "$@"
}

WHAT="${1:-}"; [ $# -eq 0 ] || shift
case "$WHAT" in
  build) build; echo "$IMAGE:$TAG";;
  check) build; inside npm run check;;
  test)
    build
    # shellcheck disable=SC2046  # no test's name has a space
    [ $# -gt 0 ] || set -- $(git ls-files -co --exclude-standard 'test/*.test.mjs')
    inside node --import ./test/env.mjs --test --test-concurrency="${JOBS:-6}" ${SHARD:+--test-shard="$SHARD"} "$@";;
  box)
    build
    # bubblewrap wants no capability at all and a /proc of its own, pasta the tunnel, and one inside the other that a
    # program may have more in a namespace than out of it (no-new-privileges stops that too). The other runs get none of it
    CAPS="--cap-drop=ALL --security-opt=label=disable --device=/dev/net/tun -e BOX=must"
    case "$("$ENGINE" --version 2>/dev/null)" in
      *podman*) CAPS="$CAPS --security-opt=unmask=/proc/*";;
      *) CAPS="$CAPS --security-opt=systempaths=unconfined --security-opt=seccomp=unconfined --security-opt=apparmor=unconfined";;
    esac
    set -f # the /proc/* above is podman's to read
    inside node --import ./test/env.mjs --test --test-name-pattern='in a box' test/goals.test.mjs;;
  scenarios)
    build; nowhere
    if [ -z "${OUT:-}" ]; then inside npm run scenarios -- "$@"; exit; fi
    # the pictures are in the container's /tmp: kept until they are copied out
    trap '"$ENGINE" rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
    CODE=0
    # shellcheck disable=SC2086
    tree | "$ENGINE" run -i --init --network="$NET" --name "$NAME" $CAPS \
      --pids-limit=8192 --shm-size=1g ${GITHUB_ACTIONS:+-e GITHUB_ACTIONS} ${BROWSER:+-e BROWSER} "$IMAGE:$TAG" sh -c "$UNPACK" sh npm run scenarios -- "$@" || CODE=$?
    mkdir -p "$OUT"; "$ENGINE" cp "$NAME:/tmp/peixairada-shots/." "$OUT" 2>/dev/null || true
    exit $CODE;;
  service) build; exec sh linux/service-test.sh "$ENGINE" "$IMAGE:$TAG";;
  shell)
    build
    trap '"$ENGINE" rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
    "$ENGINE" run -d --init --name "$NAME" "$IMAGE:$TAG" sleep infinity >/dev/null
    tree | "$ENGINE" exec -i "$NAME" tar -xf -
    "$ENGINE" exec -it "$NAME" zsh;;
  *) sed -n '2,14p' "$0"; exit 1;;
esac
