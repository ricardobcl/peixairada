<!-- The server on Bun (2026-12-18): Bun 1.5.0 and `bun compile` measured against Node 26.13.1 on this Mac, what broke,
what a port would take, and why it was held off. The spike's code and measuring scripts are on the branch `bun-spike`. -->

# The server on Bun

Bun 1.5.0 came out on 2026-12-18 and was measured the same day against Node 26.13.1, on this Mac and on the real
`~/.claude` (46–50 chats, 1.8 GB, read only). **The verdict: held off.** Bun saves memory, about 30 MB on the server and
20 MB a drawer, and a tenth of a second the first time a huge chat opens. Nothing else a person waits on changes,
because the server is 2–10 ms of almost every wait. The costs are for good: two runtimes, a move across the update
path, and a bigger app or a Node fallback.

The spike is on the branch `bun-spike`, one commit on `abb5ec3b` (main that day), never to land as it is:

- `lib/termhold.mjs`: node-pty's place taken by `Bun.Terminal` under Bun (below).
- `lib/testserver.mjs`: `PEIX_RUNTIME` starts a test server under another runtime, and `PEIX_BOOT_POLL_MS` polls its
  boot faster, so `npm test`, the scenarios and the benchmarks run the server and its holders on Bun while the tests
  stay on Node.
- `server/terminals/spawn.mjs`: `HOLDER_BIN` runs a holder built by `bun compile`.
- `scripts/bun-spike/`: the measuring scripts, each with its knobs in its head.

## Measured (2026-12-18)

The server and its holders on each runtime, the test runner on Node. The holder then kept its screen in xterm's
headless build; it has moved to libghostty-vt since (`docs/studies/ghostty.md`).

| What | Node 26.13 | Bun 1.5.0 | Bun, compiled |
|---|---|---|---|
| Server start, empty | ~100 ms | ~57 ms | ~45 ms |
| Server start on the real chats | 236–268 ms | 195–243 ms | 113–217 ms |
| Indexing the chats at start | 142–170 ms | 141–192 ms | |
| First open of the 155 MB chat | 240–265 ms | 155–172 ms | 98 ms |
| Reopening it | 1–3 ms | 1–2 ms | |
| Idle memory (4 min, side by side) | ~100 MB | ~72 MB | ~49 MB |
| Idle CPU | 0.50 s a minute | 0.50 s a minute | 0.37 s a minute |
| One drawer's holder | 62 MB | 40 MB | 24 MB |
| 40 MB of output through a drawer | 1.74 s, 630 ms CPU | 1.66 s, 650 ms CPU | 2.6 s, 1450 ms CPU |
| `npm test` (461 tests) | 68.9 s, 195 s CPU | 67.0 s, 172 s CPU | |
| The same, the update tests left out (444) | 53.0 s, 69 s CPU | 51.5 s, 48 s CPU | 50.9 s, 37 s CPU |

Reading the whole 155 MB chat at once peaked at 1.2–1.4 GB on Bun, against 0.9 GB on Node.

**Where a person's wait goes** (`perceived.mjs`, headless Chrome on the real chats):

| What you do | The wait | The server's share |
|---|---|---|
| Type in a drawer | 1.6 ms to the page (Bun 1.3) | all of it |
| First open of a 2 / 27 / 155 MB chat after a restart | 92 / 164 / 388 ms | 11 / 65 / 232 ms (Bun 7 / 49 / 197) |
| Switch to a chat opened before | 44–75 ms (WebKit 98) | 3–10 ms |
| Reload the page | ~100 ms | ~20 ms |
| Switch to a drawer and type at once | 225–306 ms | 2–15 ms |

The last was the page's own hold after an attach, built away since (`69e0c8fc`, `3eb0467e`). Two more would be felt,
and neither is the runtime's:

- **Switching chats**: keep the drawn transcripts of the last few chats, or draw a transcript's visible end first. Both
  touch how the page keeps one `#log` and appends to it.
- **The first open of a huge chat**: the server reads the whole file to send its last 800 entries. Reading back from
  the end, as boot does (`truncatedHead`), would make it as fast whatever the size. Built on 2026-12-25
  (`server/transcript/open.mjs`).

## What broke on Bun 1.5.0

- **node-pty**: its child exits at once, with no output, so every drawer died. `Bun.Terminal` behind node-pty's shape
  replaced it, about 35 lines; it would also drop the app's only native module and `ptyHelper`'s fix-up. Its own exit
  callback says the terminal closed, not how the process ended, so exit goes by the child's `exited`:

  ```js
  const bunPty = {
    spawn(file, args, { name, cols, rows, cwd, env }) {
      const decoder = new TextDecoder();
      const onData = [];
      const onExit = [];
      const child = Bun.spawn([file, ...args], {
        cwd,
        env: { ...env, TERM: name },
        terminal: {
          cols,
          rows,
          name,
          data(_term, bytes) {
            const text = decoder.decode(bytes, { stream: true });

            if (text) for (const fn of onData) fn(text);
          },
        },
      });

      child.exited.then(() => {
        for (const fn of onExit) fn({ exitCode: child.exitCode ?? 0, signal: child.signalCode });
      });

      return {
        pid: child.pid,
        onData: fn => onData.push(fn),
        onExit: fn => onExit.push(fn),
        write: data => child.terminal.write(data),
        resize: (cols, rows) => child.terminal.resize(cols, rows),
        kill: (signal = 'SIGHUP') => child.kill(signal),
      };
    },
  };
  ```

- **A failed `fetch`** carries its code on the error, not on its `cause`: one test of 461. `server/goat.mjs` and
  `server/usage.mjs` read the cause; a line each.
- **Passed unchanged**: the drawer's websocket, `node:sqlite`, the recursive `fs.watch` (its 4096-path bug fixed in
  1.5; `~/.claude/projects` had 586), the event stream, the holders' Unix sockets, the self-update tests. Bun swaps
  the `ws` package for its own port (234 of `ws`'s 271 tests); the board uses none of what it dropped, pings and idle
  timeouts.
- **The drawer scenarios**: 16 of 17 on Bun, 17 of 17 compiled. The one, `drawer-under-head`, is flaky on Node too.

## `bun compile`

`bun compile server.mjs --compile-in-place` builds a 68 MB server in 0.7 s; in place, it still reads `public/` from
disk, so a page change stays live on reload, but the binary runs only on the Mac that built it.

- **Start and memory win, sustained work loses.** The holder's parsing took 2.2× the CPU. Its `--explain` says why:
  only 44% of xterm's property lookups and 35% of the server's run at full speed, on loosely shaped objects.
- **Everything run as `process.execPath <script>` boots a second server**: the holder's spawn, the loop gate's hooks
  and its `git` and `gh` wrappers (`PEIX_NODE`), self-update's preflight (the page compiled, the new server started),
  lunch's fallback reader. A test started a stray compiled server posing as `git`. `BUN_BE_BUN` is refused: the Bun
  command line is not in the binary. Each place needs a runtime on disk or a binary of its own.
- **The server becomes a build**: a compile before every restart, in self-update (whose signed-commit check would have
  to cover it) and in `mac/build.sh`.
- Bun's own help still calls it experimental.

Never the holder, then, the one place with sustained work. The server, compiled, is 2–3 days on top of a port.

## A plain Bun port

About 3–4 days: 1–2 for the code, 1–2 for the update path, the app and the docs, then weeks on this Mac alone.

**The code**: the wrapper done properly beside node-pty, since the holder has to run on both while anything runs the
server on Node; the fetch errors; the places that assume Node by `process.execPath` (the holder's spawn,
`lib/testserver.mjs`, `server/update.mjs`, which also looks for `npm` beside it); `scripts/launchd.sh`,
`mac/build.sh`, CI, `engines`, the docs. Then the full scenarios, `npm run shell` and `npm run perf`.

**Dependencies**: Node stays, for `npm ci`, `make update`, the tests, the checks and the fakes. Bun can come by npm,
pinned in the lockfile: `npm ci --ignore-scripts`, as self-update runs it, installs a working one at
`node_modules/@oven/bun-darwin-aarch64/bin/bun`. `.bin/bun` needs the skipped install script, so the board points at
the package's path, and on an Intel Mac picks between Bun's normal and baseline builds itself. about 139 MB more in
`node_modules`, a download each time its version moves. macOS 13 at least, as the README already says.

**The update path**, where a plain swap breaks:

- The login agent's plist names node's path, and an update only runs `launchd.sh restart`. Every install stays on Node
  until the plist is rewritten: an update would run the new checkout's `launchd.sh`.
- The preflight starts the new server on the runtime running now. It would have to start it on Bun, through the new
  checkout's `lib/testserver.mjs`, or a Bun failing on that Mac takes the board down.
- Open drawers survive: their holders keep running on Node, and the Bun server adopts them through the same socket.
- A way back: a setting that points the plist at Node again.

**For good**:

- Two runtimes. Sixteen test files import server modules in Node, so the server cannot use Bun's own APIs, and a
  Bun-only bug shows only in a test that starts a whole server.
- The app bundles node and `node_modules` as its fallback server: Bun as well, or keep Node's and the holder's two paths.
- macOS keys its privacy grants by binary: each held by node asked again once, naming bun.
- Bun's debugger cannot evaluate or take a heap snapshot, which matters for a leak in a server up for days.

**Bun's own APIs** (`Bun.serve`, `bun:sqlite`, `bun test`) instead: 1–2 weeks, most of it the 93 test files (no
`node --test` mode, and `test/env.mjs` expects a process a file), and no Node fallback left. Not worth it.

**Other runtimes**: Deno runs on V8, as Node does, so no gain. Go, Rust or Zig is a rewrite of 33k lines, months, for
memory and start time; a huge chat's first open is the one wait it would shorten, and Node already parses it at about
670 MB/s.

## To look again

**When**: a 1.5.x patch release or later, with node-pty working or `Bun.Terminal` grown up; memory as a goal, many
drawers open; or the app wanting one runtime.

**What changed since**: the holder's screen is libghostty-vt's WebAssembly build. Under Bun that runs on
JavaScriptCore's WebAssembly, unmeasured; the compiled holder's 2.2× was xterm's JavaScript and may not hold.

**How**:

1. Bun from its release (`https://github.com/oven-sh/bun/releases/download/bun-v<version>/bun-darwin-aarch64.zip`) or
   npm (`npm install --ignore-scripts bun@<version>`, the binary in `node_modules/@oven/`).
2. The spike's three changes onto main in a worktree (`scripts/worktree.sh new bun`, then
   `git cherry-pick -n bun-spike`). `lib/termhold.mjs` has changed since and conflicts: the wrapper goes where node-pty is imported.
3. `PEIX_RUNTIME=<bun> npm test`, `PEIX_RUNTIME=<bun> npm run scenarios -- drawer --no-retry`, and the scripts:
   `PEIX_RUNTIME=<bun> node scripts/bun-spike/bench-server.mjs`, `perceived.mjs`, `bench-idle.mjs`; `bench-holder.mjs`
   and `bench-parse.mjs` run under each runtime themselves. Node's numbers again beside them, same hour.
4. If it goes ahead: opt-in first (say `launchd.sh install --bun`), Node the default until it has run for weeks.

## Sources

- [Bun 1.5](https://bun.com/blog/bun-v1.5), and Bun's docs on Node compatibility, `Bun.Terminal` and compiled
  executables
