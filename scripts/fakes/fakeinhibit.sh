#!/bin/sh
# A stand-in for systemd-inhibit: it takes no inhibitor and runs the command after its options, as the real one does once
# it holds one. FAKE_CAFFEINATE_PIDS, when set, gets a line with its pid and its arguments, as fakecaffeinate's does;
# FAKE_INHIBIT_FAIL is what it says as it refuses.
[ -z "${FAKE_CAFFEINATE_PIDS:-}" ] || printf '%s %s\n' "$$" "$*" >> "$FAKE_CAFFEINATE_PIDS"
[ -z "${FAKE_INHIBIT_FAIL:-}" ] || { printf '%s\n' "$FAKE_INHIBIT_FAIL" >&2; exit 1; }
while [ "${1#--}" != "$1" ]; do shift; done
"$@" & wait $!
