#!/bin/sh
# Static checks, ten seconds: the code is linted (ESLint, which parses every script it lints: no `node --check` of its
# own) and formatted (Prettier), the page's inline script compiles, the tests keep to a state and temp dirs of their own
# and name every route (scripts/check-tests.mjs), the shell scripts parse, the app's Swift type-checks against the
# deployment target build.sh uses, with the shell's probe too, and the WebKit check's against this Mac. `npm run check`.
# No network, no server.
set -eu
cd "$(dirname "$0")/.."
SHA256="shasum -a 256"; command -v shasum >/dev/null 2>&1 || SHA256=sha256sum   # a Linux may have coreutils' alone
# The nearest node_modules up the folders, as Node finds it: a worktree inside the repo has none of its own (2026-10-14).
NM=$PWD; while [ ! -d "$NM/node_modules" ] && [ "$NM" != / ]; do NM=$(dirname "$NM"); done; NM="$NM/node_modules"
# The code as one hand wrote it (2026-11-25): ESLint's recommended rules, the page's script linted as it runs, and
# Prettier's layout — `npm run format` writes it, `npm run lint` says what is left.
[ -x "$NM/.bin/eslint" ] && [ -x "$NM/.bin/prettier" ] || { echo "ESLint or Prettier is missing from $NM — npm install" >&2; exit 1; }
echo "› lint"
"$NM/.bin/eslint" . || { echo "npm run format fixes what ESLint can" >&2; exit 1; }
node scripts/lint-page.mjs || { echo "npm run format fixes what ESLint can" >&2; exit 1; }
echo "› format"
"$NM/.bin/prettier" --check --log-level warn . || { echo "not formatted: npm run format" >&2; exit 1; }
echo "› the page's script"
node scripts/check-page.mjs public/index.html
# The types, from JSDoc (TypeScript's checkJs): the server, lib/, the scripts and the tests by tsconfig.json, and the
# page's script whole, as it is served (scripts/typecheck-page.mjs), and the modules it imports when it needs them by a
# config of their own, with the browser's types (public/lazy/tsconfig.json). `npm run typecheck`.
echo "› types"
[ -x "$NM/.bin/tsc" ] || { echo "TypeScript is missing from $NM — npm install" >&2; exit 1; }
"$NM/.bin/tsc" -p .
"$NM/.bin/tsc" -p public/lazy
node scripts/typecheck-page.mjs
echo "› the tests: their environment, their temp dirs, every route named"
node scripts/check-tests.mjs
echo "› SQL: literal text, every value bound"
node scripts/check-sql.mjs
# The holder's headless xterm is pinned to the vendored client's version (the screen is drawn by one and read by the
# other), and public/vendor is copied from node_modules by hand: a drift on either side shows here, not in a drawer.
# The page's markdown, its sanitiser and its highlighter too (2026-11-06): pinned in package.json, so npm audit and
# Dependabot see them, and the copy is the registry's file byte for byte — a hand-picked CDN build is no longer one.
# Every emoji and their words too (2026-12-11), fetched by the chat's icon popover the first time it opens.
# Each with its package's licence beside it, <name>-LICENSE.txt, which MIT, BSD and OFL ask of every copy (2026-12-31).
echo "› vendored libraries = node_modules"
for p in @xterm/xterm/lib/xterm.js:xterm.js @xterm/xterm/css/xterm.css:xterm.css @xterm/addon-fit/lib/addon-fit.js:xterm-addon-fit.js @xterm/addon-web-links/lib/addon-web-links.js:xterm-addon-web-links.js @xterm/addon-webgl/lib/addon-webgl.js:xterm-addon-webgl.js \
    @xterm/addon-unicode-graphemes/lib/addon-unicode-graphemes.js:xterm-addon-unicode-graphemes.js \
    dompurify/dist/purify.min.js:purify.min.js marked/lib/marked.umd.js:marked.min.js @highlightjs/cdn-assets/highlight.min.js:highlight.min.js \
    unicode-emoji-json/data-by-group.json:emoji-groups.json emojilib/dist/emoji-en-US.json:emoji-words.json \
    @fontsource-variable/inter/files/inter-latin-wght-normal.woff2:inter-latin-wght-normal.woff2; do
  [ -f "$NM/${p%%:*}" ] || { echo "$NM/${p%%:*} is missing — npm install" >&2; exit 1; }
  cmp -s "$NM/${p%%:*}" "public/vendor/${p##*:}" || { echo "public/vendor/${p##*:} differs from $NM/${p%%:*}" >&2; exit 1; }
  case $p in @*) pkg=$(echo "$p" | cut -d/ -f1,2) ;; *) pkg=${p%%/*} ;; esac
  own=${p##*:}; own="public/vendor/${own%%.*}-LICENSE.txt"
  cmp -s "$NM/$pkg/LICENSE" "$own" || { echo "$own is not $NM/$pkg/LICENSE: copy it" >&2; exit 1; }
done
NM="$NM" node scripts/check-modules.mjs
# The drawers' terminal engine (2026-12-19): libghostty-vt's official WebAssembly, held to the SHA-256 its binding names
# (lib/ghostty-vt.mjs, where its source and signature are said), as every load holds it.
echo "› lib/vendor = its SHA-256"
for f in lib/vendor/ghostty-vt-*.wasm; do
  sum=$($SHA256 "$f" | cut -d' ' -f1)
  grep -q "GHOSTTY_VT_SHA256 = '$sum'" lib/ghostty-vt.mjs || { echo "$f is not the build lib/ghostty-vt.mjs names (SHA-256 $sum)" >&2; exit 1; }
done
# What no package here brings has its licence from where it is published (2026-12-31): Ghostty's, those of the Unicode
# tables it is built with (uucode), and that of GitHub's icons, drawn in public/js/helpers.js.
for f in lib/vendor/ghostty-vt-LICENSE.txt lib/vendor/uucode-LICENSE.txt lib/vendor/uucode-LICENSE-unicode.txt \
    lib/vendor/uucode-LICENSE-hoehrmann.txt public/vendor/octicons-LICENSE.txt; do
  grep -q 'Permission is hereby granted' "$f" || { echo "$f, the licence of what is copied here, is missing" >&2; exit 1; }
done
# The app's icons are compiled by hand (mac/icon/compile.sh), since actool needs the whole Xcode: a source changed without it
# would ship the old icon.
echo "› the app's icons are compiled from their sources"
for name in $(node lib/app-icon.mjs --all); do
  [ "$(cat "mac/icon/$name/AppIcon.icon/icon.json" "mac/icon/$name"/AppIcon.icon/Assets/* | $SHA256 | cut -d' ' -f1)" = "$(cat "mac/icon/$name/AppIcon.sha256")" ] ||
    { echo "mac/icon/$name/AppIcon.icon has changed since it was compiled: run mac/icon/compile.sh $name" >&2; exit 1; }
done
echo "› shell"
# the gate every drawer's claude asks and the loops' gh and git too (2026-12-31); the two fakes are sh in a file node reads
for f in scripts/launchd.sh scripts/systemd.sh scripts/service.sh scripts/doctor.sh scripts/linux.sh linux/service-test.sh \
    scripts/check.sh scripts/worktree.sh scripts/board.sh lib/keepgate/gate.sh lib/loopgate/bin/gh lib/loopgate/bin/git \
    scripts/fakes/fakepmset.mjs scripts/fakes/fakecaffeinate.mjs; do sh -n "$f"; done
if command -v shellcheck >/dev/null 2>&1; then shellcheck -s sh scripts/systemd.sh scripts/service.sh scripts/doctor.sh scripts/linux.sh linux/service-test.sh; fi
bash -n mac/build.sh
sh -n mac/bundle-node.sh
sh -n mac/icon/compile.sh
sh -n mac/icon/dock.sh
# The notes' budgets, in characters as Claude Code counts them. CLAUDE.md is loaded into every session in this repo;
# mac/CLAUDE.md once a session reads a file under mac/. Over budget, a bullet has grown past its rule: the why of a
# change goes in its commit body, not in the notes. docs/DECISIONS.md holds only open items, things decided against and
# standing decisions, one bullet each.
echo "› notes size"
node -e 'for (const [f, max] of [["CLAUDE.md", 36000], ["mac/CLAUDE.md", 20000], ["docs/DECISIONS.md", 40000]]) { const n = require("fs").readFileSync(f, "utf8").length;
if (n > max) { console.error(`${f} is ${n} characters, over its ${max}: cut each bullet back to its rule; the why of a change goes in its commit body`); process.exit(1); } }'
# the drawers' launcher (2026-11-23): the server builds it as it runs, where an error is only a drawer with no microphone
if [ -d "$(xcode-select -p 2>/dev/null)" ]; then echo "› cc lib/disclaim.c"; cc -fsyntax-only -Wall -Wextra -Werror lib/disclaim.c; fi
if command -v swiftc >/dev/null 2>&1; then
  MIN_OS=$(sed -n 's/^MIN_OS=\(.*\)$/\1/p' mac/build.sh)
  echo "› swiftc -typecheck (macOS $MIN_OS)"
  # the app's files (2026-11-25), in C's order — the one build.sh compiles them in and shell.mjs hashes them in —, one module
  # checked whole (-wmo: one job, not one a file)
  SWIFT=$(printf '%s\n' mac/Sources/*.swift | LC_ALL=C sort)
  swiftc -typecheck -wmo -swift-version 5 -import-objc-header mac/Sources/Surface.h -target "$(uname -m)-apple-macosx${MIN_OS:-13.0}" $SWIFT
  swiftc -typecheck -swift-version 5 scripts/webkit.swift
  # …and the shell as `npm run shell` builds it (2026-11-04); that run is what looks at it, so a change it has not seen is said
  swiftc -typecheck -wmo -swift-version 5 -import-objc-header mac/Sources/Surface.h -D PEIX_PROBE -target "$(uname -m)-apple-macosx${MIN_OS:-13.0}" $SWIFT scripts/shell-probe.swift
  [ "$(cat $SWIFT mac/Sources/Surface.h scripts/shell-probe.swift | $SHA256 | cut -d' ' -f1)" = "$(cat "$NM/.cache/peixairada/shell-passed" 2>/dev/null)" ] ||
    echo "› note: the shell has changed since \`npm run shell\` last passed: run it before this lands"
else echo "› swiftc not found — the app is not type-checked here"; fi
echo "ok"
