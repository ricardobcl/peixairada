#!/bin/sh
# Before every tool a drawer's claude calls that could post, merge, set a clock, write a file or change a cluster
# (2026-12-27; server/keep/gate.mjs gives it to each claude the board starts): $1 is node, $2 the file with the chats that
# keep going; beside it, kubectl.json, the clusters kubectl may change unasked, there while a plugin says so
# (server/keep/kube.mjs). A chat that does not keep going, with no kubectl in its call, goes on at once: node starts for the
# others alone. No answer from node lets the call on, but never one with a merge in it, nor a kubectl that changes something.
kube=${2%/*}/kubectl.json
[ -s "$2" ] || [ -s "$kube" ] || exit 0
call=$(cat)
kept=
asks=
edits= # a file written: whose it is alone is asked, for no word in it is a command
case $call in
  *'"tool_name":"Edit"'* | *'"tool_name":"MultiEdit"'* | *'"tool_name":"Write"'* | *'"tool_name":"NotebookEdit"'*) edits=1 ;;
esac
if [ -s "$2" ]; then
  id=${call#*\"session_id\":\"}
  id=${id%%\"*}
  grep -qF "\"$id\"" "$2" 2>/dev/null && kept=$2
fi
[ -n "$edits" ] || case $call in *kubectl*) [ -s "$kube" ] && asks=$kube ;; esac
[ -n "$kept$asks" ] || exit 0
printf '%s' "$call" | "$1" "${0%/*}/gate.mjs" "$kept" "$asks" &
node=$!
# Claude Code lets a call on once its hook takes too long: one that hangs is ended before that, and counts as no answer
# (perl beside it, not around it: node started by way of perl's exec takes macOS a second)
if [ -x /usr/bin/perl ]; then
  /usr/bin/perl -e 'sleep 20; kill 9, @ARGV' "$node" >/dev/null 2>&1 &
else
  # a Linux may have none: a shell that takes its sleep along when it is ended
  (trap 'kill "$nap"; exit' TERM; sleep 20 & nap=$!; wait "$nap"; kill -9 "$node") >/dev/null 2>&1 &
fi
guard=$!
wait "$node" 2>/dev/null
code=$?
{ kill "$guard" && wait "$guard"; } 2>/dev/null # waited for: the shell would say that it was terminated
case $code in 0 | 2) exit $code ;; esac
if [ -n "$kept" ] && [ -z "$edits" ]; then
  case $call in
    *merge* | *Merge*)
      echo "the board could not check this, and a chat that keeps going never merges" >&2
      exit 2
      ;;
  esac
fi
if [ -n "$asks" ]; then
  case $call in
    *'"tool_name":"Bash"'* | *'"tool_name":"Monitor"'*)
      if printf '%s' "$call" | sed 's/"description":"[^"]*"//' |
        grep -Eq 'kubectl.*[^[:alnum:]_-](exec|cp|create|apply|delete|patch|edit|scale|autoscale|expose|restart|undo|pause|resume|set|label|annotate|drain|cordon|uncordon|taint|debug|run|attach|replace|reconcile|certificate)([^[:alnum:]_-]|$)'; then
        echo "the board could not check this command, and it may change production: ask the user to run it" >&2
        exit 2
      fi
      ;;
  esac
fi
exit 0
