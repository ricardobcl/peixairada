# peixAIrada from a terminal (2026-11-27), in the checkout:
#   make install   the packages, the server as a login agent, the Mac app: the README's install in one
#   make server    the packages and the login agent alone (any browser is the board: scripts/launchd.sh open)
#   make app       the Mac app alone, built and put in /Applications
#   make update    the board's Update now: signed commits fast-forwarded, only what they changed started again
.PHONY: help install server app update node
help:
	@sed -n '2,5p' Makefile | cut -c3-
# The app comes last and posts the notifications itself (Reply, Yes and Done on them), so the agent is told not to: at
# its own install there is no app yet, and it would take them on for good.
install: export NOTIFY ?= off
install: server app
# A Node the server does not start on (2026-12-31): npm only warns, and the agent went in to crash for good, its log alone
# saying why.
node:
	@case "$$(node -v)" in v[0-9].*|v1[0-9].*|v2[01].*) echo "nothing installed: the board needs Node 22.16, or 24 and later, and this shell's is $$(node -v)" >&2; exit 1;; esac
server: node
	npm ci
	scripts/launchd.sh install
app: node
	mac/build.sh install
update:
	@node scripts/update.mjs
