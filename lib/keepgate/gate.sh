#!/bin/sh
# Before every tool a drawer's claude calls that could post, merge or set a clock (2026-12-27; server/keep/gate.mjs gives
# it to each claude the board starts): $1 is node, $2 the file with the chats that keep going. A chat that is not in it
# goes on at once, and node starts for the others alone. No answer from node lets the call on, but never one with a merge
# in it.
[ -s "$2" ] || exit 0
call=$(cat)
id=${call#*\"session_id\":\"}
id=${id%%\"*}
grep -qF "\"$id\"" "$2" 2>/dev/null || exit 0
printf '%s' "$call" | "$1" "${0%/*}/gate.mjs" "$2"
code=$?
case $code in 0 | 2) exit $code ;; esac
case $call in
  *merge* | *Merge*)
    echo "the board could not check this, and a chat that keeps going never merges" >&2
    exit 2
    ;;
esac
exit 0
