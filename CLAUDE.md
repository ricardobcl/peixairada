# peixAIrada — working notes

One board for every Claude Code chat on this Mac. It reads what Claude Code already writes to `~/.claude`. It uses no
private API and needs nothing from Claude Code itself.

**Three documents, three jobs.** [README.md](README.md) and [docs/GUIDE.md](docs/GUIDE.md) are for the user. This file
holds the current invariants: what a session must know to change the code without breaking it. Each bullet gives the
rule, the names to grep for, and the test that holds it (after →). A bullet is not a story: no history, no dates, no
who asked. [docs/DECISIONS.md](docs/DECISIONS.md) holds only open items, things decided against (with the reason) and
standing product decisions, one bullet each, under a 40 000-character budget. **The why of a change goes in its
commit body**; `git log -S <name>` finds it. The app's shell has its own notes, [mac/CLAUDE.md](mac/CLAUDE.md), loaded
once a session reads a file under `mac/`.

**Keep this file near 40 000 characters**; `npm run check` fails it over 45 000. When a bullet grows, cut it back to
its rule. Don't repeat what a file's head comment or a test already says.

## Repo rules

* **No real names.** Nothing names the real org, its repos or the people on its PRs. Use `acme` and other stand-ins
  in the code, the tests and the docs. Commits carry GitHub's noreply address (this repo's `user.email`).
* **A commit message is a subject line, a blank line, then the body**, never one long line. The body says why.
* **A code comment never quotes a person**; the code is shared.
* **Run `npm run format` before a commit** (Prettier, then ESLint's fixes). `npm run check` fails what is left.
* **Plain JS, type-checked** (`tsconfig.json`: checkJs, strict off). Types are JSDoc. The page's script is checked
  whole, as served (`scripts/typecheck-page.mjs`); `public/page.d.ts` declares the vendored globals. No
  `@ts-ignore`; `@ts-expect-error` only with its reason.
* **No empty catch** (ESLint `no-empty`). Handle the error, or say in a comment why letting it go is safe.
* **No one-letter names** (`_` and `$` aside). In these notes, `s` is a session, `t` a terminal, `g` a half and `e`
  an event or error.
* **Parallel work goes in a worktree** (`scripts/worktree.sh`). `new <name>` makes `.claude/worktrees/<name>` on a new
  branch from the local main, with no node_modules (Node finds the checkout's). Land it on main by fast-forward, else
  cherry-pick, then `done <name>`. `done` removes the worktree and its branch only when every commit is on main (by
  patch), nothing is uncommitted and no process runs inside. `prune` does it for every finished one older than an
  hour. → `worktree-script.test.mjs`

## Run, build, check

```sh
make install | update  # npm ci, the login agent, the app; update pulls and rebuilds (scripts/update.mjs)
scripts/launchd.sh restart [--after N]  # after a server change; drawers survive (holders); wait N s first
scripts/worktree.sh new <name> | list | done <name>... | prune  # parallel work beside other sessions
mac/build.sh install  # the native app into /Applications, after Swift changes
npm start  # node server.mjs → http://127.0.0.1:7331, by hand
npm test  # node:test over test/, drawers end to end too (≈80 s)
npm run check  # static: lint, format, types, page compiles, test rules, swiftc, doc budgets
npm run typecheck  # the types alone, the Node side and the page's script
npm run verify -- "<js>"  # one expression on the live board in headless Chrome
npm run webkit -- "<body>"  # the same in WebKit, the app's engine; --shot is the compositor's frame
npm run shell  # the real shell on a throwaway server, checked by the window's pixels (≈20 s)
npm run perf  # the board's cost in WebKit, and the animation rules (≈40 s)
npm run scenario -- scripts/scenarios/<name>.mjs  # a multi-step browser check on its own server
npm run scenarios  # all, with a verdict (minutes); `-- drawer` narrows; `--shard i/n`; `-j N`, no gate
node scripts/team-probe.mjs [min]  # a teammate's kind wrong in Space: the spawn calls and .meta.json there, read-only
```

* **The server is a launchd agent run from the repo. The app adopts whatever answers on 7331.** Quitting or
  rebuilding the app touches no chat. A page change is live on reload (the agent serves the working tree's
  `public/`). A change to `server/` or `lib/` needs `restart`. The app's bundled server is only a fallback.
* **Node ≥ 22.13** (global WebSocket, `node:sqlite`); `npm install` first. Every dependency version is exact.
  `public/vendor/` is a byte-for-byte copy of files in `node_modules` (`check.sh` compares). Rebuild the app after
  `npm install` or a Node switch, since it bundles both.
* **CI runs the full suites after a push** (`.github/workflows/ci.yml`), so a run here stays targeted.
* **A session running in a drawer** finishes its work, notes and recap first, and runs `restart --after 20` last.
  `scripts/board.sh /api/terminals` lists the chats in drawers. `launchd.sh` and `build.sh` detach themselves when run
  from a drawer (`PEIXAIRADA_DRAWER`).

## Layout

| Path | What |
|---|---|
| `server.mjs`, `server/` | Entry (run: boots; imported: the tests' parts) and the backend, one module per concern |
| `lib/termhold.mjs` | The holder: one process per drawer, owning the PTY, the exact screen and a Unix socket |
| `lib/disclaim.c` | Launcher that makes a drawer's claude its own responsible process; built by the server |
| `lib/cdp.mjs`, `lib/testserver.mjs` | Harness: Chrome over CDP; a throwaway server (`waitFor`, `post`) |
| `public/index.html`, `lib/page.mjs` | The page's skeleton; `page.mjs` inlines each part as served |
| `public/css/`, `public/js/` | The page by concern. The script is one IIFE across its parts, in order |
| `public/vendor/` | marked, DOMPurify, highlight.js, xterm (+ fit, web-links, webgl), UMD builds |
| `scripts/verify.mjs`, `scenario.mjs`, `scenarios/` | Browser harness |
| `scripts/webkit.mjs`, `perf.mjs`, `shell.mjs` | WebKit, cost and real-shell checks |
| `scripts/fixture.mjs`, `scripts/fakes/` | A `~/.claude` look-alike; fakes for every CLI and service (each head lists its knobs) |
| `scripts/check.sh`, `check-*.mjs`, `lint-page.mjs` | Static checks |

## How it reads Claude Code

| Signal | Source |
|---|---|
| Transcript | `~/.claude/projects/<cwd-slug>/<session-id>.jsonl`. `fs.watch(recursive)` starts before the boot scan; live chats are also stat'ed on the poll. Boot reads the last `TAIL_BYTES` (`headPrs` the first `HEAD_BYTES`). An opened chat is read whole, in chunks (`readLines`) |
| Alive | `~/.claude/sessions/<pid>.json`, `process.kill(pid, 0)`, and the pid's start time against `procStart` (`procAlive`). Watched and polled every 10 s: pids die silently |
| Where it runs | `entrypoint` (`inVsCode()`). With several processes on one chat, the drawer's is `live`; the rest are `rivals`. A background session (`kind: bg`, `jobOf`) attaches by `claude attach <job>`, ends by `claude stop` |
| Reply finished | `stop_reason` in `TURN_ENDS`, or the registry's `idle` after your last word (`statusOf`; `/compact` writes no assistant line). Not while a sub-agent works (`scanAgents()`, `AGENT_STALE_MS`) |
| Waiting on you | **The registry's `status: "waiting"`** (`waitingOn()`). `dialog open` is not asking (`NOT_ASKING`). The transcript cannot tell (the question is written with its answer), so `s.ask` is only a fallback. The flip raises the `needs-input` alert (`loadRegistry`) |
| Sub-agents | `.meta.json` and the agent transcript's first and last lines → `s.agentRows` (`noteAgents`). → `agent-rows.test.mjs`, `team.test.mjs` |
| Background tasks | `Monitor`, `run_in_background`, `<task-notification>` → `s.tasks` (`pruneTasks`, `taskOverdue`). A completion delivered mid-turn never becomes a line, so `sweepTasks` runs one `lsof` per poll over the output files and does nothing when lsof fails. The registry's `shell` status means a task runs (`findTasks`). → `long-tasks.test.mjs`, `watch-lane.test.mjs` |
| Chat copies | Files sharing a first user line uuid: the oldest is the chat, the others `branch` links (`tieCopies`). → `chat-copies.test.mjs` |
| Chats talking | `origin.kind: "peer"` lines (`peerOf`). Never your word. → `peers.test.mjs` |
| Title | Board title › `custom-title` › its own PR, under three › `ai-title` › last prompt (`summary()`) |
| PRs | `pr-link` lines, PR URLs and short refs like `widgets#12` (`refsIn`). Claude's listings don't count (`LIST_MIN`). A short ref shows only once GitHub finds the PR (`shownPr`). → `pr-refs.test.mjs` |
| Jira tickets | `KEY-123`, browse links, `gitBranch` (`ticketsIn`). A bare key is asked about only when its project is the site's (`jiraProjects`) and shown once Jira answered (`shownTickets`). → `jira.test.mjs` |
| Branch drift | `gitBranch` and each live checkout's HEAD (`sweepHeads`). A change the chat's own git commands don't explain (`ownMove`) waits `MOVE_SLACK_MS` before it shows (`settleDrift`). → `drift.test.mjs` |
| Plan usage | `…/api/oauth/usage` with Claude Code's token, never sent to the page. Kept only per Settings › Usage, all off at first (`tracking`). A failure keeps the last numbers. Nothing is estimated. → `tracking.test.mjs`, `usage-ask.test.mjs` |
| Skills | Where Claude Code reads them (`server/skills.mjs`: `projectRoots`, `synced/`, plugins', `commands/`); who wins a name (`shadowed`); a state is a `skillOverrides` key. Uses are a `Skill` call or a typed `/name`; a chat's `skill_listing` names Claude Code's own (`builtinsFrom`, `skills-usage.mjs`). → `skills.test.mjs` |
| Agents | One reader (`server/agents/library.mjs`): folders walking up, yours, plugins', three deep; the nearest wins (`shadowed`). Runs are `Agent` calls, totals from the result, the notice or the agent's lines; `agent_listing_delta` names Claude Code's own (`agentUsage`). → `agents-library.test.mjs`, `agent-usage.test.mjs` |
| Drawer chats | A holder runs `claude --resume <id>` or `claude` through `RUN_SHELL`. A Taskfile that launches claude is used only where Claude Code trusts the folder (`claudeTrusts`). claude is found under the PTY's pid (`linkTermToRegistry`), which also follows `/clear` and `/resume` to the new session id. → `clear-done.test.mjs` |

**Nothing is ever written under `~/.claude`** but your own skills and agents, `skills/<name>/` and `agents/` (`writeWhy`). The fake claude refuses the real one too (by device and inode).
`inClaudeDir` refuses a chat folder inside it. **Never opened:** `sessions/*.key`, `shell-snapshots/`,
`history.jsonl`, team `inboxes/`. → `peer-keys.test.mjs`

## The server

* **One module per concern.** `server/env.mjs` imports nothing and loads first. No module reads another's binding at
  load time; another module's `let` is set through its `setX`. A route joins its group in `server/routes/` (`ROUTES`
  sets the order).
* **Only the board's own page may call it.** Every route and the terminal upgrade refuse an Origin that is not this
  server's, or a Host that is not a loopback name at its port (`foreign()`). No Origin passes (curl, the app, tests);
  `null` is refused. With no Origin, `Sec-Fetch-Site` must be `same-origin` or `none` when sent. `/` is served under
  `pageCsp`; a new remote host must be added there, and a CSP violation fails a scenario. → `origin.test.mjs`,
  `page-load.test.mjs`
* **Every route except the page and its icon needs the board's key** (`keyWant`, `KEY_OPEN`): `<state dir>/key`, 0600,
  sent as `x-peix-key` or `?key=`. The app injects it (`PEIX_KEY`). A browser gets it by trading a ticket on a tab
  the server opens (`keyTicket`) and keeps it in `localStorage`, never a cookie. The page sends nothing keyed until
  `/api/alive` has proven the server holds the key (`aliveProof`, `keySafe`). **A new route is keyed unless listed in
  `KEY_OPEN`. A new client sends the key** (`keyed()`, `keyHeaders()`; in tests `srv.api`, `srv.ws`).
  → `key.test.mjs`, `key-proof.mjs`
* **Port first, then boot.** `main()` waits for `listen` before it reads the state file. Importing a module never
  reads or saves state. Every request waits for `booted`. A route writes its head only once its body is ready.
* **Nothing the server starts or accepts may emit an unhandled `'error'`**: every socket and spawn gets a handler.
* **A chat re-read is silent and keeps what the transcript cannot say** (`indexFile`): `s.silent` stops
  `queueNotify`; `live`, `rivals`, `startedAt`, `headNow` and the like carry over, a tail re-read keeps `prev.tasks`,
  and the replaced object's timers are cleared. → `reindex.test.mjs`
* **`summary()` only reads.** `pruneTasks` (on the poll) deletes expired tasks.
* **Bodies go through `jsonBody(req)`**: anything bad reads as `{}`. An oversized body is drained, not destroyed, so
  the 413 reaches the client. → `body.test.mjs`
* **The state file is written beside itself and renamed over** (`saveState`, 0600). One that does not parse is kept
  as `state.json.bad-<ms>`, never overwritten. The state folder is 0700 and must be this user's (`privateDir`).
  → `state.test.mjs`
* **No secret rides argv** (`ps` shows it): the ticket goes on osascript's stdin, board.sh's key by `curl -K -`,
  Jira's by `security -i`. No chat id, task or agent name may start with `-` (`spawnTerm`, `TASK_NAME`); osascript's
  words follow `--`. The Jira token goes only to its own site (`jiraTokenSite`). The log never writes `key=`, `tkn=`
  or `ticket=`.
* **One spawn per chat and kind at a time** (`spawnOnce`). **Only the registry's own process is signalled**:
  `endClaude(entry)` compares `procStart` with `ps -o lstart=` in UTC (`sameProcess`), again before SIGKILL, because a
  dead claude's file lingers and its pid can be reused. → `terminals.test.mjs`, `chat-remove.test.mjs`
* **The open chat's entries are numbered on the wire**: `gen` and `upto` on `/messages` and every `entries` event.
  Another `gen` or a gap means a refetch.
* **The holder socket is `setEncoding('utf8')` on both ends.**
* **Every CLI goes through `findBin()`**, `git` included: the app's server has a bare PATH. `<NAME>_BIN` overrides.
  The server's network calls are `gh`, `git` to a checkout's origin, the usage endpoint, Jira, GitHub's REST API for
  the chat room, Instagram and `claude -p` for lunch, VS Code's update service, and Homebrew for Zed.
* **The lid switch** runs `pmset -a disablesleep` as root (`lidRuns`). Its setting is the system's: read from
  `pmset -g` (`readPower`), never stored. → `awake.test.mjs`
* **VS Code Web needs the board's token** (`vsweb-token`). No request carries it unless the listener, checked just
  before, is the serve-web this server started or this user's VS Code (`vswebWhyNot`). A new build is asked for by
  name, `/<quality>-<commit>/`, never serve-web's root, which starts a server. → `vsweb.test.mjs`
* **Self-update** (`checkUpdate`) is off by default. It fast-forwards **only to a tip signed by a key in
  `.github/allowed_signers`** (`signedBy`), even for *update now*. A rewritten history is followed only through
  `.github/rewritten` (`reset --keep`). It never updates over a tracked change or a diverged branch. **Preflight
  first**: the new page must compile and the new server start on a spare port, else `git reset --keep` undoes it
  (`preflight`, `updateHeld`). Packages install with `npm ci --ignore-scripts`; the app is rebuilt when its
  `PeixSource` stamp is not HEAD's (`macSource`). → `update.test.mjs`, `update-signed.test.mjs`,
  `update-release.test.mjs`, `auto-update.mjs`
* **The page follows a restart**: `/` carries `<meta name="peix-page">`; a snapshot from a server with another page
  reloads it. **A server older than its checkout says so** (`codeStamp`, `staleParts`). → `restart-page.mjs`,
  `update-stale.test.mjs`
* **PR polling** (`sweepPrs`, `PR_POLL`) slows as its chat goes untouched. A failed call changes nothing
  and backs off; a refused batch is halved (`prSplit`), a refused PR asked without `PR_MORE`. Thread
  authors are a second look (`threadsDue`). → `pr-poll.test.mjs`
* **A PR's turn** (`prTurn`, pure) is `you` when someone else moved after your last word or review; a bot is nobody,
  an approval no move. A round let go (`waiveTurn`) holds until the next. **Its step** (`prStep`, pure) is the first
  of `STEPS` that holds. → `pr-turn.test.mjs`, `pr-step.test.mjs`, `let-go.mjs`
* **A PR lives on one chat, its home** (`pr.home`, `settleTie`, `prs/ties.mjs`): its move un-ticks, raises and
  alerts the home alone (`callsChat`; the page's `callsYou`, `farPr`). A chat done for good (`forgotten(s)`) is no
  home. A fold or a merge ticks its chats for good (`foldGo`, `mergedDone`).
  → `pr-ties.test.mjs`, `pr-home.mjs`, `handoffs.test.mjs`, `merge-chats.mjs`
* **A PR's history** (`prLogs`) merges events by id; a short or stale look removes nothing. A round closes `answered`
  only by your word after the move. → `pr-rounds.test.mjs`, `pr-ledger.test.mjs`
* **The chat room (a GitHub issue, `chatTick`) never reaches a drawer, a claude or `md()`.** Its messages render
  through `chatMd` only. → `chat.test.mjs`
* **Lunch's picture reader (`claude -p`) is not a chat and only reads** (`ownReader`, `readerArgs`: `dontAsk`, writes
  and every allowed MCP server denied). Each picture is read once (`reads.json`). → `lunch.test.mjs`
* **Loops are the board's** (`server/loops/`): the setup's `loops` and `loopRules`, run by `loopsTick`, runs in
  `<state dir>/loops.json`. A run's claude keeps its chat (`--session-id`; `loopArgs`: `dontAsk`, no MCP, never a
  push), off the list and quiet till it lands as one (`runOfChat`, `hiddenRun`, `ownRun`). → `loops.test.mjs`

## The page

### Drawing

* **Cards are reconciled, not rebuilt.** `renderSessionList` builds `{id, html}` items; `drawCards` keeps each node
  whose markup is unchanged. An update that changes nothing touches nothing. A card's DOM edited by hand is lost at
  its next markup change.
* **Stream updates draw once a frame** (`renderBoardSoon`). A click draws at once (`renderBoard`).
* **A box redrawn on every update is written only when its markup changed** (`setHtml(el, html)`, `el._drawn`).
  Anything that edits such a box in place must clear `_drawn`. The chat header works the same way (`renderHead`);
  an in-place edit resets `drawn.head`.
* **Ages are `data-at`, never words in markup.** `fillAges(root)` fills them after each render and on a 30 s tick,
  so the clock never changes a card's html. `dayOf(ts)` is the one way to write a day.
* **Counts are plain text in `.rn[data-rk]`** (`rn(key, count)`), so `setHtml` compares the same strings while a
  count rolls.
* **The live line is a slot filled after render** (`fillLive`), so a tool call keeps the card's node. Agent rows are
  too; a new node is filled before `drawCards` measures (`agFresh`). → `agent-rows.mjs`
* **Card size and parts are CSS only.** `cardHtml` writes every part; `#sessions[data-cards]` and `[data-hide]`
  (`CARD_PART`) hide them, so changing them re-renders nothing. → `card-sizes.mjs`, `card-parts.mjs`
* **The list reads its geometry once a frame** (`listChanged()` → `listGeom()` → `drawEdges(g)`, `drawTimeline(g)`).
  It draws every frame while cards slide or fold (`follow()`); a new animation that moves cards goes through
  `follow`. **A read after a write is a layout**: `listGeom`, `fitHeadPrs` and `layoutNotch` read everything first.
* **The status bar is what waits on you, the PRs' faces (`renderPeople`, the list's alone) and the machine**
  (`#sbLeft`, `#sbRight`, redrawn by `renderBar`); getting around — the list's switch, Find, a filter, the link to the
  server — is the rail's and the list's bar's (`rail.js`, `list/bar.js`). It never redraws `#sbSwim`: the fish's pace
  is its animation's length (`swimPaceTo`, never `updatePlaybackRate`); its parts are two svgs, never SVG groups.
  → `status-bar.mjs`, `people-row.mjs`
* **Every `pre` in the transcript is inside a `.codebox`** (`md()`). A rule that targets a `pre` goes through the box.

### Motion

* **Only `transform` and `opacity` run off the main thread, and a CSS animation restarts on a rebuilt node.** Anything
  that moves on a card is phased to the document clock after render (`phaseAnims()`; a new animation joins
  `PHASED`). Nothing continuous animates a custom property, a gradient or a colour, or eases by `steps()`.
* **A folding card is wrapped in `div.leaving` without its `data-id`**, so `#slist > .card` never sees it. List motion
  never runs on the first draw or under reduced motion, and a row's own animation moves no transform (`g-fade`): the
  slide measures with transforms. → `list-motion.mjs`, `tick-motion.mjs`
* **A press dips by the `scale` property**; `transform` belongs to the list's FLIP and the ring. → `small-motions.mjs`
* **A closed dialog stays `display: block` for 140 ms** (`@starting-style`) with `open` already off: read `open`,
  never `display`.
* **Every animation has a line in the one `@media (prefers-reduced-motion: reduce)` block** at the end of the CSS,
  and in `reduced-motion.mjs` if it shows a state.
* **A monitor's light is the one ring** (`.card.watching > .rg`, a conic `::before` turned by `transform`); a row at
  work says it by its glyph. → `card-signals.mjs`, `card-ring.mjs`
* **A hidden list is `display: none`**, so no card animates. Whatever narrows the list shows it (`showList`).

### Style

* **Graphite is the look, in the base rules**: tokens.css holds its palette and `--g-*`; the rail, the list's bar and
  the properties are `rail.css`, `bar.css`, `props.css`. → `graphite.mjs`
* **Type, corners and motion are tokens** (`--fs-*`, `--r-*`, `--ease-out`, `--spring`). A new rule uses one.
* **Controls wear a fill, never a grey edge** (`--ctl`, set on `*` so it follows a borrowed `--ink`).
* **A chat's state glyph comes from one set** (`lanes.css`: `[data-rank]` sets `--gl`, `--glc`; `.newreply` adds the
  pip). A place draws `background: var(--glb); mask: var(--glm)`, never a shape of its own; a half changes only
  `--glc`. → `graphite.mjs`, `lane-heads.mjs`
* **Colour comes from tokens or `repoColor`, never a hex**, or a half and your colours cannot reach it.
  → `project-colors.mjs`
* **Your accent and ground are the setup's `colors`** (prefs a copy): `colorsCss` tints the grounds at their own
  lightness and fits every small ink again, and white's fill (`--g-primary`) always (`fitInk`, held over a range by
  `inks.test.mjs`). → `colors.mjs`
* **A chat is painted by `chatColor(session)`**: its own colour (`chatLooks`, `PUT /api/sessions/:id/look`) over
  Claude Code's `/color` (`promptColor`) over its project's. Its icon is the server's (`server/looks.mjs`: its own, `''`
  none on purpose, a title's leading emoji, Icons from titles); the page reads `iconOf`. A project's own places (lane
  heads, project rows) keep `repoColor`. What the page set is held in `lookHeld` until a summary carries it.
  → `chat-look.mjs`, `chat-look.test.mjs`
* **The appearance is `<html data-theme>`, set before first paint, never `prefers-color-scheme`.** Each half's
  palette is tokens.css's, fitted to 4.5:1; the dark half's also paints the dark frame. → `appearance.mjs`,
  `dark-frame.mjs`, `inks.test.mjs`
* **Never transition an inherited registered property**: every element below it is restyled each frame. `--repo`
  stays unregistered.
* **Accessibility is kept by rule.** What colour or motion says, hidden words say too (`.vh`). **A new small-text
  colour gets its contrast checked.** A done card dims by `filter: saturate`, never `opacity`.
* **`small-print.css` holds the shared lists**: tabular figures, the one `:focus-visible` ring,
  `overscroll-behavior: contain`. A new number, list or control joins them.
* **The sidebar is the only layout**, in the base rules: no attribute or class names it. → `sidebar-layout.mjs`
* **The header floats over the chat**: every row of `#chat` is placed in column 1, and `#groups` spans the header's
  rows. State goes in classes (`.grp.nostrip`, `.gbody.haslog`), never `:has()`. → `head-float.mjs`
* **Never name a modifier class after something the page also selects by**: the walkers take `#slist > .card`;
  `.note` is `note()`'s popup.

### Behaviour

* **A chat is ready, clauding or done** (`bucket()`); every count goes through `bucket()`.
* **The list's order** (`RANK`, `rankOf`) sorts within each lane by last word (`wordAt`). `wordAt` and `movedAt` exist
  on both server and page; change both. New replies is a filter (`FILTERS`), never a lane. → `lanes.mjs`,
  `seen.test.mjs`
* **A new chat has a card before its first word** (`visible()`, `startedAt`). Empty means no word, not no file:
  `/clear` writes lines. Test `!s.lastActivity`. → `new-chat-card.mjs`
* **A project is a folder** (the registry's `cwd`, never the transcript's) **or a named set of folders**. A chat in
  `<repo>/.claude/worktrees/<name>` belongs to the repo (`projDir`). A pinned one leads ⌥⌘P's and ⌥⌘N's lists in the
  order pinned and says `pinned` there (`state.pins`, `projectList`, `pinProject`). → `project-pins.mjs`
* **A snoozed chat is counted nowhere** (`asleep`). A muted chat's alerts go out `quiet`, and nothing that calls you
  counts it (`hushOf`, `askingLoud`). → `snooze.test.mjs`, `mute-chat.test.mjs`
* **Ticking the open chat moves on** (`tickDone`, `moveOn`). The page's copy is set first (`heldTick`) and restored if
  the server refuses. → `tick-next.mjs`
* **A PR's step is said in words** (`data-step`, `needsYou`, pr-steps.js): a card's line and counts, the header's
  chip, counts past `HEAD_SQUARES`; the properties by step (`gpPrs`), the header's rows with them away (`prsShow`).
  Its label is a link (`prLink`, `refLinks`). A first sight of a CI state animates nothing (`prMoments`). **The rail's PRs
  list every chat's PRs of yours by step in the list's place** (`pp`, prs-place.js); `showList` leaves it.
  → `pr-steps.mjs`, `pr-links.mjs`, `pr-checks.mjs`, `prs-place.mjs`
* **State lives in five places**: `state.json` (`STATE_FILE`); `db/board.db` (`server/db.mjs`: SQL literal, values
  bound by `?`, held by `check-sql.mjs`); the user's `config.json`; `localStorage` `peixairada-prefs`; `sessionStorage`
  for tabs. **`state`'s and `prefs`' keys are declared in their literals**; unknown prefs are deleted on load
  (`PREF_KEYS`), so a pref needs no one-time move: a key that changes meaning gets a new name. → `sidebar-layout.mjs`,
  `check-page.mjs`
* **The setup is the user's file; nothing about one Mac is in the code** (`CONFIG_FILE`, beside `STATE_FILE` when
  that is set). It is read at boot, never on import. Writes keep unknown keys. A file that does not parse sets
  `error`: a PUT is a 409 and nothing overwrites it. → `config.test.mjs`
* **The page calls the server through `api(method, url, body)`**; a throw carries the server's `error` (`e.status`).
  Every caller reports a failure where it happens or catches on purpose.
* **A drawer drawn small never sends a resize** (`mountMini`, Space's hidden mini): the PTY keeps the chat's size.
  Neither does a reply from a notification (`window.peixReply`). A clicked answer types its digit; ⏎ only onto its own
  ring (`spEnter`). → `space-answer.mjs`, `notify-actions.mjs`
* **Hooks and slots are for add-ons** (`hear`, `emit` over `HOOK_NAMES`; `cardSlot`; a filter's `scope`, `why`,
  `sort`); a hearer draws by `renderBoardSoon`. The core calls its own parts, and a hook nothing hears goes. The rail,
  the list's bar and the properties are drawn by `drawSides` (`rail.js`). `wantsWhy` says what wants you;
  `…/done {hold}` holds off a tick's ends (`undoHold`). → `graphite.mjs`
* **With no chat open the column is home: what wants you** (`showHome`, `drawHome`): chats by `wantsWhy`, each row
  saying why (`HOME_WHY`; a PR ready to merge is said, never counted), then those at work; the sea rests after
  `SEA_REST_MS`, a boat per chat at work, a buoy per question (`seaTell`). Each row is its own child (`setKids`): a redraw keeps a pressed one.
  → `today.test.mjs`, `home.mjs`, `home-wants-you.mjs`
* **⌥⌘A is Skills** (`sk`, `main.skills`): the library in the list's place, a skill's page in the chat's. `skillsOn()`
  reads `#main`, since `postPane` asks at load. **The board writes a project's `.claude/` and your skills and agents**
  (`writeWhy`): a state (never over a settings file that does not parse), a blank skill or agent, a copy, a file. A
  plugin's agent that sets what a plugin's may not is never copied into a project (`copyAgent`). A move or copy home, a
  plugin, a described or learnt one are a chat it starts (`skChat`). → `skills.mjs`, `agents-library.test.mjs`
* **Agents are Skills' other tab** (`skKind`, `prefs.skTab`, `agents.js`): one selection per tab (`sk.sels`). Agent
  settings are shown, never written. Runs at work are the chats' `agentRows` (`skaNow`). → `agents.mjs`
* **A skill's or an agent's file is edited in its page** (`skill-edit.js`, `ED_KIND`): a text field over its
  highlight.js copy, every metric shared (`.skedstack`), put back after each draw (`skEdAttach`). A save carries the
  hash it opened (a 409 has the text as it is now); an unsaved edit is a draft (`peixairada-skill-drafts`).
  → `skill-edit.mjs`, `skill-files.test.mjs`
* **⌥⌘Z is Loops** (`lp`, `main.loops`, `loopsOn()`), laid out as Skills: a loop's page, or its composer (`lcDraw`,
  drawn only on its own changes), in the chat's column. A run lands on Home (`lpHomeBlocks`) or waits on you
  (`wantsWhy`'s `loop`, counted with the replies). A chat's own loop is Keep it's draft (`keepDraft`). → `loops.mjs`
* **A `title` is said in the board's box** (`#tip`, `tipParts`), off the element only under the pointer (`data-tip`;
  a test reads `dataset.tip ?? title`). → `tips.mjs`
* **The chat header's buttons are rows of `#hmenu`**, a non-modal `<dialog>`. They keep their ids for the hotkeys and
  the harness; `.click()` works on a closed menu. → `head-menu.mjs`
* **A new main part of the page gets a tour step** (`TOUR`). → `tour.mjs`
* **A settings row** is `.srow.set`; a disabled one is `.off` with the reason, never hidden. `data-kw` feeds search.
  → `settings-panes.mjs`

## Hotkeys and the pane

* **`HOTKEYS` is the ⌥⌘ family; every key is a row of `KEYS`** with its codes in `KEYMAPS`. `check-page.mjs` fails a
  code with no row, a row no map answers, or a ⌥⌘ key Keys.swift's `boardKeys` does not forward. Handlers are
  `hot…`. Capture phase, by `e.code` (with ⌥ held, `e.key` is a symbol). A `dialog[open]` swallows them. A held key
  is one press. → `hotkeys.mjs`
* **A late answer acts on its own chat only.** → `late-answers.mjs`
* **Plain ⌘ keys are in `CMDKEYS`.** `peixKey(code, mods)` returns whether the key was taken. Keys.swift's `cmdKeys`
  is the forwarder's copy, held by `npm run check`.
* **`layoutNotch()` lays the top row around the notch.** Measure the title with a `Range`, never `scrollWidth`.
  → `notch.mjs`
* **A launcher switch clicks the settings' own checkbox** (`SWITCHES`) so its handler runs. → `launcher.mjs`
* **Right-click menus never open on a text box, a terminal or the transcript's words.** → `context-menu.mjs`
* **One press makes one chat**: while a step is answering, the picker ignores further presses (`pick.cloning`).
  → `new-chat-flow.mjs`
* **A chat in no folder runs in `<state dir>/no folder`** (`SCRATCH_DIR`), never `$HOME`. Where a project names one
  chat (card, header, alert, row) it names none (`projSaid`, `alertProject`); `no folder` names their group.
  → `new-chat-nofolder.mjs`
* **One clone per target folder** (`clones`); a spawn inside one waits until it is done; a failure removes what git
  left. A missing chat folder is cloned before the chat starts (`cloneFor`), and a gone worktree is recreated by its
  resume (`restoreTree`). → `folders.test.mjs`, `worktrees.test.mjs`
* **In the app the pane is a native view over the chat column**, so a key pressed there never reaches the page;
  `installHotkeyForwarder()` forwards it. **An open dialog lowers the pane**: `repostPane()` goes beside every
  `showModal()` (`npm run check` holds it). `postPane` posts only what differs.
* **The Dock badge and the page title count the chats asking plus new replies** (`wanting()`, `postState`).
* **The page owns the tabs.** Keys: `chat`, `shell:<id>`, `gh:<url>` (`gh2:`…), `ide:<url>`, `new:<n>`. The shell
  loads a key's URL past its first colon. In a browser only chat and zsh tabs exist (`inApp`). → `pane-tabs.mjs`
* **The board zooms by the web view's `pageZoom`; never CSS `zoom` on the root.**

## The chat column's two halves

* **⌘2 splits the column.** Both halves show tabs of the one open chat. The left half keeps the plain ids (`#ptabs`,
  `#term`, `#termBody`, `#log`) the harness uses. `GEL` maps a half to its elements; `terms[g]` owns its xterm and
  socket. → `split-halves.mjs`, `split-stacked.mjs`
* **A tab lives in exactly one half**: one transcript element, one xterm per half, one web view per page. `placeOf(s)`
  is derived from `keysIn(s, g)`, so a gone key falls away. Claude keeps the first half (`splitChat()`).
* **A closed tab folds as `.ptabgone`, never a `.ptab`**, so tab counts count real ones. It carries a copy of `.paddr`;
  a selector never takes `.paddr` alone. A zsh closed by × lingers with `exited` set; wait on that.
* **Split, every half and tile has its strip**, one tab or many, all one height, so moving the keys resizes no
  terminal (`renderTabs`, `tileSizes`). One half, the strip hides while the chat is its only tab.
* **A zoomed half hides the other without unsplitting**: its terminal is not resized (`fitTerm` reads no size from a
  hidden body). ⇧⌘⏎ toggles it (`hotZoomPane`); the list stays. → `half-zoom.mjs`, `zoom-key.mjs`
* **⌘ over ⏎ never reaches a drawer**: xterm sends it as a plain ⏎, a sent draft. A text box outside a terminal keeps
  its ⇧⌘⏎ (`boxKeeps`). → `zoom-key.mjs`
* **Per-chat maps** (`tabs`, `splits`, `state.paneGh`…) are pruned on each snapshot, carried across a /clear
  (`carryChat`) and kept across a reload (`keepTabs`). → `tabs-reload.mjs`
* **The changes tab reads git on a copy of the index** (`indexCopy`). Commit…, Push and PR… type the command into the
  chat's zsh, unrun (`typeInShell`). → `changes.test.mjs`, `changes-tab.mjs`
* **A PR's diff never touches the folder** (`prRange`): a fetch into the object store alone (`--refmap=`,
  `--no-write-fetch-head`), else `gh pr diff`. → `changes-pr.mjs`
* **A PR's branch in the editor is a worktree, never the folder switched** (`ensureWorktree`). Nothing is installed.
  **Only trees the board made are removed** (`worktreesMade`), only when clean and landed, never with `--force`.
  → `worktrees.test.mjs`, `editor-branch.mjs`

### The transcript

* **One `#log`, moved, never copied**: `placeLog()` reparents it and carries its scroll by hand. **It is appended
  to, not rebuilt** (`renderLog`, `logView`). **Fetch and stream are reconciled** (`takeEntries`, `mergeEntries`):
  while a fetch is out, stream entries wait; only those past `upto` are taken. `#log` has no `scroll-behavior`.
* **Anything appended goes before the presence line and the new-reply pill.** "The last message" is
  `:scope > .msg:last-of-type`. → `transcript-live.mjs`
* **Nothing in the transcript fetches from elsewhere**: images only from `data:`. DOMPurify (`MD_PURIFY`) also strips
  any id, name, class (a code's `language-*` aside), `data-*` and `style`. → `transcript-markup.mjs`
* **`openExternal` opens only `OUT_OK` schemes.** The external editor opens `<scheme>://file/<path>:<line>:<col>`,
  never `window.open`. → `chat-links.mjs`, `editors.test.mjs`

## The drawer

* **A drawer is a holder** (`lib/termhold.mjs`): a detached process that owns the PTY and the exact screen
  (`@xterm/headless`), listening on `<state dir>/terms/<id>.sock`. **The socket path must stay under 104 bytes.** The
  server proxies pages (`attachTermSocket`) and adopts holders at boot (`adoptHolders`). node-pty's spawn-helper is
  made executable before each spawn (`ptyHelper`). → `terminals.test.mjs`, `pty-helper.test.mjs`
* **The drawer is automatic**: it shows while the chat runs here and goes when the process exits. An idle drawer
  ends itself (`sweepDrawers`, `DRAWER_IDLE_MS`), never while asking. → `idle-drawer.test.mjs`
* **A page that attaches gets the serialized screen, then only what followed** (`ws.hold`, drop `seq ≤ upto`).
* **A picked font is a web font on the page** (`loadTermFont`, `/api/font`): xterm measures its cell on a canvas, and
  WebKit's resolves the system's fonts alone. A drawer's socket waits for it (`termFontSoon`), so the PTY is told one
  size. → `fonts.test.mjs`, `term-font-file.mjs`
* **The GPU draws the column's terminals when `prefs.termGpu` says so** (`wearGpu`, `gpuOn`; `TERM_GPU`), never the
  tiles': WebKit keeps 16 WebGL contexts a page and takes the oldest for good, so `GPU_MAX` is 8. A context lost for
  good leaves that drawer as text till a later attach (`gpuAgain`); each loss is logged (`/api/gpu-lost`). Whoever
  changes the renderer refits. **A resize draws at once** (`drawNow`). → `term-gpu.mjs`, `shell-checks/gpu-crash.mjs`
* **Nothing reaches a screen while it refits.** The holder holds PTY output until `refit`'s `done`, one resize at a
  time; the page does the same (`tm.refits`), and draws no frame between a grid's resize and its repaint parsed
  (`holdFrames`: xterm lets a frame through every 12 ms of parsing). → `drawer-repaint.mjs`
* **A growing terminal must pull its scrollback down** (`lib/refit.mjs` and the page's `refitTerm`): xterm only does
  it when the cursor is on the last line. → `refit.test.mjs`
* **`nudgeTerm()` follows every attach** so Claude repaints over the snapshot; output is held until that repaint is in.
  → `drawer-switch.mjs`
* **A TUI's grid waits for its repaint** (`paintsItself`, `tm.hold`). → `drawer-repaint*.mjs`, `drawer-soak*.mjs`
* **Drawer geometry**: `grid-template-columns: minmax(0, 1fr)` on `#term` and `#chat`; `min-width: 0; overflow:
  hidden` and `box-sizing: content-box` on `.tbody`. → `drawer-fit.mjs`
* **What the board types is text, never keys** (`typable`, `forClaude`, `forShell`): control and bidi characters are
  dropped. **Never typed into a dialog**: `typeIn` types only while the claude's registry file says it waits on
  nothing. → `typed-text.mjs`
* **Shift+Enter sends `ESC CR`. ⌘K clears via the holder** (`clearTerm()`), so every attached page agrees. Mac
  line-editing keys are in `MAC_EDIT`. → `drawer-mackeys.mjs`, `drawer-altkeys.mjs`
* **`termEnv()` strips `CLAUDECODE` and `CLAUDE_CODE_*`** (the CLI refuses to nest) and keeps `CLAUDE_DIR`.
  `drawerEnv()` also drops every name the server reads (`BOARD_ENV`). → `board-env.test.mjs`. Exit code 129 in a
  drawer is SIGHUP from its holder ending, not a crash.
* **A drawer's claude is its own responsible process for macOS privacy prompts** (`lib/disclaim.c`, `disclaimBin`);
  never a zsh, vim or launcher. `DISCLAIM=off` turns it off. → `disclaim.test.mjs`. **It runs from one path whatever
  its version** (`steadyClaude`): macOS keys a bare binary's grants by path, so it is a clone at the install's path with
  `current` for the version (Claude Code reads its install kind off it). → `steady-claude.test.mjs`
* **Live chats are never written to** (a second writer on one transcript). Take-over: SIGTERM the other process,
  wait, then spawn. A message for another chat's resume goes after `--` and is never logged. → `handoffs.test.mjs`

## Traps

* Transcript line types are undocumented. Ignore unknown ones. Drop `isSidechain`, `isMeta`, `isCompactSummary`,
  `<local-command…>` lines and `<system-reminder>` blocks; strip reminders first, since a prompt can follow one.
* `.cards > * { flex: none }` is load-bearing. So are `.card { --repo: initial }` (custom properties inherit) and
  `.card { isolation: isolate }`: the ring sits at z-index -1 under the card's background only inside its own
  stacking context. `#slist { isolation: isolate }` too, as for any new scroller of positioned boxes.
* `.shead { min-width: 0 }` and a fixed `flex-basis` on `.shead h2`.
* **A gradient is the document's first of its id**, and paints nothing from a box not drawn: one per place,
  `FISH_LOGO(where)`.
* **Every grid row in the chat column is placed by hand**: `#chat`'s, each half's, and `#sessions`'. A hidden block is
  `display: none`, which slides its siblings up a row. A new block needs placing.
* **Move a running animation by its `currentTime`, never `startTime` alone.** WebKit's compositor never sees a start
  set later; Chrome does.
* **In WebKit, one main-thread animation makes every frame a style pass and a walk of every layer.** Measure the web
  process (`sample <WebContent pid>`), never Chrome.
* **WebKit keeps every `animate()` that has a timeline.** `letGoEnded` cancels each one when done.
  → `animations-let-go.mjs`
* **The small controls' hover ease is an `:is()` containing ids**, so it weighs an id. A `.btn` or `.act` with its own
  `transition` needs an id in its selector or it silently loses.
* **No in-page toasts.** Alerts are the badge plus a system notification. With notifications off, every alert still
  goes out with `quiet: true`, and all three posters (Notifications.swift, the page's `Notification`, the server's
  osascript) skip it. A new poster reads `quiet`. → `notifications.mjs`
* **A change to tokens.css's `--frame` changes the two hex pairs in Window.swift's `buildWindow` too.**
  → `shell-checks/window-ground.mjs`
* macOS has no `timeout(1)`: use `perl -e 'alarm shift; exec @ARGV' 60 <cmd>`. BSD sed has no `\b`.
* `pkill -f server.mjs` also kills the app's server. Stop test servers **by port**.
* xterm parses writes on its own schedule. Read or wipe a screen through `write('', cb)`, never right after `write()`.
* **`openSession` sets the address before it fetches, and takes only its newest request's answer.**
* A listener left for a `setTimeout(0)` to remove can outlive the next CDP step; the drag's click swallow is `once`.

## Verifying changes

**Do not claim a UI change works without loading it in a real browser** and looking at the screenshots.
`check-page` only compiles the page; a `const` read before its line kills the board at load. `npm test` loads the
page (`page-load.test.mjs`); `npm run verify` reads the live one.

* **`npm run verify -- "<js>"`** (`--hash`, `--shot`, `URL=`): never `--dump-dom`, which fires before the SSE snapshot.
* **What only the app shows is checked in WebKit** (`npm run webkit`); the scenarios run in Chrome. The window must be
  on screen by at least one pixel; a locked screen or sleeping display stops it.
* **A change to `mac/Sources/` or to what crosses the bridge runs `npm run shell` before it lands.**
* **A change to motion, the list or the page's structure runs `npm run perf` before it lands.** `--against <ref>`
  runs the same board on another commit beside it.
* **`npm run scenario -- scripts/scenarios/<name>.mjs`** for anything with more than one step. **Without `meta.prefs`,
  a page starts with every lane open, large cards and the tour taken.** Use `ctx.reload()`, never a reload and a
  sleep. **Read a rectangle only after `ctx.settle()`.** `ctx` is listed at the head of `scripts/scenario.mjs`.
* **`npm run scenarios` retries a failure**: passing then is `FLAKY`, exit 0. `--no-retry` is the gate; `--gpu` adds
  the drawer-* ones on the GPU, as the app draws them.
* **Scenarios run motion at 10×**; `meta.realMotion` where one measures motion or reads it in flight.
* **A terminal's text is read through `peix.screen(half)`** (`ctx.screen`, `watchFrames`), never `.xterm-rows`: drawn on
  the GPU, none of it is in the page. `TERM_GPU=1` puts a scenario's drawers on the GPU.
* **A scenario's clock reads noon** (an `Etc/GMT±N` zone; `meta.tz` overrides). The harness makes no sound.
* **Every test server gets fast clocks, an empty org dir and nothing of this Mac's** (`lib/testserver.mjs`): its own
  `CLAUDE_DIR` and `STATE_FILE`, a fake for every CLI, `KEY_MODE=enforce`. Use `waitFor`, `srv.post` and `tmpDir()`;
  a bare `mkdtempSync` fails `npm run check`. A wait's timeout is for what never comes.
* **Test against the fake claude** (`scripts/fakes/fakeclaude.mjs`, `fake: true`), not real chats. A test against the
  real `~/.claude` names it as `claudeDir`, reads only, uses a stale chat and deletes the terminals it made. The fake
  claude scrolls before it repaints on a shrink (`drawLive`), so a red drawer scenario can be its geometry.
* **Claude Code stops rendering while its terminal reports focus lost** (`launchChrome`'s `focus`). **A re-attach
  that moves the drawer resizes it**: reload, then `openChat`.
* Read the page's script through `window.peix` (`state()`, `session(id)`, `term()`, `motion()`) or the DOM.
* The terminals test is the reference for the API and the socket.
* Logs: `~/Library/Logs/peixairada-app.log` (the app), `peixairada.log` beside it (the agent's server).
