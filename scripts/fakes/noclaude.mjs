#!/usr/bin/env node
// What a test server runs for `claude` when the test did not ask for the stand-in (2026-10-14): the server's search found
// ~/.local/bin/claude before, so a test that reached a spawn without `fake: true` ran the real CLI on the real ~/.claude.
// It runs nothing, and says so in the drawer and the holder's log, last: the board keeps the end of what a claude printed,
// and the command's settings are long (2026-12-31). Ask for scripts/fakes/fakeclaude.mjs — `startTestServer({
// fake: true })`, a scenario's `meta.fake` — or name the real one outright (`env: { CLAUDE_BIN: … }`).
console.error(
  `asked: claude ${process.argv.slice(2).join(' ')}\nnoclaude: this test server runs no claude — ask for the fake (fake: true) or name CLAUDE_BIN`,
);

process.exit(2);
