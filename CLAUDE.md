# peixAIrada — working notes

One board for every Claude Code chat on this Mac. It reads what Claude Code already writes to `~/.claude`, and uses no
private API.

**Three documents, three jobs.** [README.md](README.md) and [docs/GUIDE.md](docs/GUIDE.md) are for the user. This file
holds what a session must know to change the code without breaking it. Each bullet is the rule, the
names to grep for and the test that holds it (after →): no history, no dates, nothing a head comment or a test already
says. [docs/DECISIONS.md](docs/DECISIONS.md) holds open items, things decided against and standing product decisions.
**The why of a change goes in its commit body** (`git log -S <name>`). The app's shell has its own:
[mac/CLAUDE.md](mac/CLAUDE.md).

**Keep this file near 32 000 characters**; `npm run check` fails it over 36 000. A bullet that grows is cut back to
its rule, a feature's description goes to its file's head.

## Repo rules

* **No real names.** Nothing names the real org, its repos or the people on its PRs: use `acme` and other stand-ins.
  Commits carry GitHub's noreply address (this repo's `user.email`).
* **A commit message is a subject line, a blank line, then the body**, never one long line. The body says why.
* **A code comment never quotes a person.**
* **Run `npm run format` before a commit** (Prettier, then ESLint's fixes). `npm run check` fails what is left.
* **Plain JS, type-checked** (checkJs, strict off; types are JSDoc). The page's script is checked whole, as served
  (`scripts/typecheck-page.mjs`; `public/page.d.ts` declares the vendored globals). No `@ts-ignore`;
  `@ts-expect-error` only with its reason.
* **No empty catch.** Handle the error, or say in a comment why letting it go is safe.
* **No one-letter names** (`_` and `$` aside). Below, `s` is a session, `g` a half and `e` an event or error.
* **Parallel work goes in a worktree** (`scripts/worktree.sh new <name>`; its head says the rest). Land it on main by
  fast-forward, else cherry-pick, then `done <name>`. → `worktree-script.test.mjs`

## Run, build, check

```sh
make install | update  # npm ci, the login agent, the app; update pulls and rebuilds
scripts/launchd.sh restart [--after N]  # after a server change; drawers survive; wait N s first
scripts/worktree.sh new <name> | list | done <name>... | prune
mac/build.sh install  # the app into /Applications, after Swift changes
npm start  # by hand, on 7331
npm test  # node:test over test/, drawers too (≈80 s)
npm run check  # static: lint, types, the page, test rules, swiftc, doc budgets
npm run verify -- "<js>"  # one expression on the live board in headless Chrome
npm run webkit -- "<body>"  # in WebKit; --shot, the compositor's frame
npm run shell  # the real shell, checked by its window's pixels (≈20 s)
npm run perf  # the board's cost in WebKit, and the animation rules (≈40 s)
npm run scenario -- scripts/scenarios/<name>.mjs  # a browser check on its own server
npm run scenarios  # all (minutes); `-- drawer` narrows
```

* **The server is a launchd agent run from the repo; the app adopts whatever answers on 7331.** A page change is live
  on reload; a change to `server/` or `lib/` needs `restart`.
  Quitting or rebuilding the app touches no chat.
* **Node ≥ 22.13**. Every dependency version is exact. `public/vendor/` is a
  byte-for-byte copy of files in `node_modules` (`check.sh` compares), the editor's (`cm-*`) named by the
  page's import map (`check-modules.mjs`). Rebuild the app after `npm install` or a Node
  switch: it bundles both.
* **CI runs the full suites after a push** (`ci.yml`): a run here stays targeted.
* **A session in a drawer** finishes its work, notes and recap, then runs `restart --after 20` last.
  `launchd.sh` and `build.sh` detach from a drawer (`PEIXAIRADA_DRAWER`).

## Layout

| Path | What |
|---|---|
| `server.mjs`, `server/` | Entry (run: boots; imported: the tests' parts) and the backend |
| `lib/termhold.mjs` | The holder: one process per drawer |
| `lib/disclaim.c` | A drawer's claude goes through it; the server builds it |
| `lib/cdp.mjs`, `lib/testserver.mjs` | Harness: Chrome over CDP; a throwaway server |
| `public/index.html`, `lib/page.mjs` | The page's skeleton; `page.mjs` inlines each part as served |
| `public/css/`, `public/js/` | The page by concern. The script is one IIFE across its parts, in order |
| `public/vendor/` | marked, DOMPurify, highlight.js, xterm and its addons, UMD builds |
| `scripts/{verify,scenario,webkit,perf,shell}.mjs`, `scenarios/` | Chrome, WebKit, cost and real-shell checks |
| `scripts/fixture.mjs`, `scripts/fakes/` | A `~/.claude` look-alike; a fake for every CLI and service (each head lists its knobs) |

## How it reads Claude Code

| Signal | Source |
|---|---|
| Transcript | `~/.claude/projects/<cwd-slug>/<session-id>.jsonl`: `fs.watch(recursive)` from before the boot scan, live chats also stat'ed on the poll. Boot reads the last `TAIL_BYTES` (`headPrs` the first `HEAD_BYTES`); an opened chat is read whole (`readLines`) |
| Alive | `~/.claude/sessions/<pid>.json`, `process.kill(pid, 0)` and the pid's start time (`procAlive`). Polled every 10 s: pids die silently |
| Where it runs | `entrypoint` (`inVsCode()`). With several processes on one chat, the drawer's is `live`, the rest `rivals`. A background session (`kind: bg`, `jobOf`) attaches by `claude attach <job>`, ends by `claude stop` |
| Reply finished | `stop_reason` in `TURN_ENDS`, or the registry's `idle` after your last word (`statusOf`), never while a sub-agent works (`AGENT_STALE_MS`) |
| Waiting on you | **The registry's `status: "waiting"`** (`waitingOn()`), not `dialog open` (`NOT_ASKING`); the transcript's `s.ask` is only a fallback. The flip raises `needs-input` |
| Sub-agents | `.meta.json` and the agent transcript's first and last lines → `s.agentRows` (`noteAgents`); all of them, by round, `agentList`; a workflow's by its journal (`runsOf`). → `agent-rows.test.mjs`, `agents-list.test.mjs` |
| Background tasks | `Monitor`, `run_in_background`, `<task-notification>` → `s.tasks` (`pruneTasks`); a completion delivered mid-turn is found by `sweepTasks`' `lsof`. → `long-tasks.test.mjs` |
| Chat copies | Files sharing a first user line uuid: the oldest is the chat, the others `branch` links (`tieCopies`). → `chat-copies.test.mjs` |
| Child chats | A `derived-from` line, `via: launch` (`noteLaunched`) → a `launch` link; its replies go out `quiet` (`startedByClaude`). → `child-chats.test.mjs` |
| Chats talking | `origin.kind: "peer"` lines (`peerOf`), never your word. → `peers.test.mjs` |
| Title | Board title › `custom-title` › its own PR, under three › `ai-title` › last prompt (`summary()`) |
| PRs | `pr-link` lines, PR URLs and short refs like `widgets#12` (`refsIn`), not Claude's listings (`LIST_MIN`); a short ref shows once GitHub finds it (`shownPr`). → `pr-refs.test.mjs` |
| Jira tickets | `KEY-123`, browse links, `gitBranch` (`ticketsIn`); a bare key only in the site's projects, shown once Jira answers (`shownTickets`). → `jira.test.mjs` |
| Branch drift | `gitBranch` against each live checkout's HEAD (`sweepHeads`); a move the chat's own git doesn't explain (`ownMove`) waits `MOVE_SLACK_MS`. → `drift.test.mjs` |
| Plan usage | `…/api/oauth/usage` with Claude Code's token, never sent to the page; kept only per Settings › Usage, all off at first (`tracking`). → `tracking.test.mjs` |
| Skills, agents | Read where Claude Code reads them (`server/skills.mjs`, `server/agents/library.mjs`); who wins a name (`shadowed`). Uses are `Skill` and `Agent` calls or a typed `/name`. → `skills.test.mjs`, `agents-library.test.mjs` |
| Drawer chats | A holder runs `claude --resume <id>` or `claude` through `RUN_SHELL` (a Taskfile's launcher only where Claude Code trusts the folder, `claudeTrusts`). claude is found under the PTY's pid (`linkTermToRegistry`), following `/clear` and `/resume`. → `clear-done.test.mjs` |

**Nothing is ever written under `~/.claude`** but your own skills and agents (`writeWhy`); the fake claude refuses the
real one (by device and inode), and `inClaudeDir` refuses a chat folder inside it. **Never opened:** `sessions/*.key`,
`shell-snapshots/`, `history.jsonl`, team `inboxes/`. → `peer-keys.test.mjs`

## The server

* **One module per concern.** `server/env.mjs` imports nothing and loads first. No module reads another's binding at
  load time; another module's `let` is set through its `setX`. A route joins its group in `server/routes/` (`ROUTES`).
* **Only the board's own page may call it** (`foreign()`): an Origin not this server's, `null`, or a Host not a
  loopback name at its port is refused; with no Origin, `Sec-Fetch-Site` must be `same-origin` or `none` when sent.
  `/` is served under `pageCsp`: a new remote host goes there. → `origin.test.mjs`, `page-load.test.mjs`
* **Every route not in `KEY_OPEN` needs the board's key** (`<state dir>/key`, as `x-peix-key` or `?key=`). The app
  injects it; a browser trades a ticket for it (`keyTicket`), keeps it in `localStorage`, never a cookie, and sends
  nothing keyed until `/api/alive` proves the server holds it (`aliveProof`). **A new route is keyed; a new client
  sends the key** (`keyed()`, `keyHeaders()`; tests `srv.api`, `srv.ws`).
  → `key.test.mjs`, `key-proof.mjs`
* **Port first, then boot.** `main()` waits for `listen` before it reads state; an import never reads or saves state;
  every request waits for `booted`; a route writes its head only once its body is ready.
* **Nothing the server starts or accepts may emit an unhandled `'error'`.**
* **A chat re-read is silent and keeps what the transcript cannot say** (`indexFile`: `s.silent`; `live`, `rivals`,
  `startedAt`, `prev.tasks` carry over; the replaced object's timers are cleared). → `reindex.test.mjs`
* **`summary()` only reads**; `pruneTasks`, on the poll, deletes.
* **Bodies go through `jsonBody(req)`**: anything bad reads as `{}`; an oversized one is drained. → `body.test.mjs`
* **The state file is written beside itself and renamed over** (`saveState`, 0600); one that does not parse is kept as
  `state.json.bad-<ms>`. Its folder is 0700 (`privateDir`). → `state.test.mjs`
* **No secret rides argv**: the ticket goes on osascript's stdin, board.sh's key by `curl -K -`, Jira's by
  `security -i`. No chat id, task or agent name may start with `-` (`spawnTerm`, `TASK_NAME`). The Jira token goes
  only to its own site (`jiraTokenSite`). The log never writes `key=`, `tkn=` or `ticket=`.
* **One spawn per chat and kind at a time** (`spawnOnce`). **Only the registry's own process is signalled**:
  `endClaude(entry)` checks its start time (`sameProcess`), and again before SIGKILL.
  → `terminals.test.mjs`, `chat-remove.test.mjs`
* **The open chat's entries are numbered on the wire** (`gen`, `upto`): another `gen` or a gap means a refetch.
* **The holder socket is `setEncoding('utf8')` on both ends.**
* **Every CLI goes through `findBin()`**, `git` included: the app's server has a bare PATH (`<NAME>_BIN` overrides).
  The network calls are `gh`, `git` to a checkout's origin, the usage endpoint, Jira, GitHub's API, Instagram,
  `claude -p`, Wikipedia, VS Code's updates and Homebrew.
* **VS Code Web's token goes only to the serve-web this server started or this user's VS Code** (`vswebWhyNot`); a
  build is asked for by name, never serve-web's root. → `vsweb.test.mjs`
* **Self-update** (`checkUpdate`, off at first) fast-forwards **only to a tip signed by a key in
  `.github/allowed_signers`** (`signedBy`), follows a rewrite only through `.github/rewritten`, and never moves over a
  tracked change or a diverged branch. The new page must compile and the new server start first (`preflight`), else
  `git reset --keep`. Packages install with `--ignore-scripts`. → `update.test.mjs`, `update-signed.test.mjs`
* **A PR's turn and step are pure** (`prTurn`, `prStep`). A PR lives on one chat, its home (`pr.home`): only the home
  is raised (`callsChat`). A failed poll changes nothing (`sweepPrs`). → `pr-turn.test.mjs`, `pr-ties.test.mjs`
* **PRs lists what waits on you on GitHub** (`prs/desk.mjs`) **and writes there only at your press** (`prs/write.mjs`):
  bodies on stdin, no branch rule passed, a PR that moved refused, no loop's round. → `pr-{desk,claude}.test.mjs`,
  `prs-*.mjs`
* **The chat room (a GitHub issue) never reaches a drawer, a claude or `md()`**: it renders through `chatMd` only.
  → `chat.test.mjs`
* **Plugins** are the setup file's `plugins`, followed live (`syncPlugins`), folders this user's alone to write
  (`ownWhy`), the list and its clones changed one at a time (`inTurn`). **What no yes of yours covers asks in the
  Mac's own dialog** (`askMac`), never a PUT: an install, going back, an unsigned tip, one that changes the keys
  pinned at your last yes (`pinOf`); one those keys signed is a press, or taken once quiet (`busyWhy`). **The server
  imports none of their code**: a server part runs in a process of its own (`lib/pluginhost.mjs`, its `ctx`), ended
  when slow to start or its thread is held, tried again (`retrySoon`). No sandbox; your login shell's environment
  minus `BOARD_ENV`, never logged (`loginEnv`). **A hook added to `ctx` or `peix.ext` moves `PLUGIN_API`; one that
  breaks an older plugin `PLUGIN_API_MIN` too** (`plugin-range.mjs`). More needed is a generic hook, nothing of a
  workplace. → `plugins.test.mjs`, `plugin-*.test.mjs`
* **A `claude -p` reader only reads** (`ownReader`, `readerArgs`: `dontAsk`, writes and every MCP server denied):
  lunch's pictures, a PR's second opinion, a plugin's `ctx.reader`. → `lunch.test.mjs`, `plugin-reader.test.mjs`
* **Loops are the board's** (`server/loops/`, `loopsTick`). A run's claude keeps its own hidden chat (`loopArgs`:
  `dontAsk`, no MCP, never a push). **A goal's round never posts, sends or pushes**: it ends in a question (`ask`), and
  the board does what you press or what a review's `asks` let it (`postsAlone`); only a clean environment rebase is
  pushed unasked, by lease. The limits are `lib/loopgate/`'s (`may`), not the prompt's. → `loops.test.mjs`,
  `goals.test.mjs`, `loopgate.test.mjs`

## The page

### Drawing

* **Cards are reconciled, not rebuilt** (`renderSessionList` → `drawCards` keeps each node whose markup is unchanged).
* **Stream updates draw once a frame** (`renderBoardSoon`); a click draws at once (`renderBoard`).
* **A box redrawn on every update is written only when its markup changed** (`setHtml(el, html)`); an edit in place
  clears `el._drawn`.
* **Nothing that ticks is in the markup**: ages are `data-at` (`fillAges`; `dayOf(ts)` writes a day), counts
  `.rn[data-rk]` (`rn(key, count)`), the live line and agent rows slots filled after render (`fillLive`, `agFresh`).
  → `agent-rows.mjs`
* **Card size and parts are CSS only** (`#sessions[data-cards]`, `[data-hide]`, `CARD_PART`). → `card-sizes.mjs`,
  `card-parts.mjs`
* **A plugin's words never grow a card**: they share the move's row (`.xline`), and are never red. → `plugin-cards.mjs`
* **The list reads its geometry once a frame** (`listChanged()` → `listGeom()` → `drawEdges`, `drawTimeline`), and
  every frame while cards move (`follow()`, for any animation that moves them). **A read after a write is a layout.**
* **The status bar: left what waits on you, right the machine** (`renderBar`). Narrow, it gives way in `BAR_FIT`'s
  order, never the asking count or the clock. It never redraws `#sbSwim`. → `status-bar.mjs`, `bar-fit.mjs`
* **Every `pre` in the transcript is inside a `.codebox`** (`md()`): style it through the box.

### Motion

* **Only `transform` and `opacity` run off the main thread, and a CSS animation restarts on a rebuilt node.** What
  moves on a card is phased to the document clock after render (`phaseAnims()`, `PHASED`). Nothing continuous animates
  a custom property, a gradient or a colour, or eases by `steps()`.
* **A folding card is a `div.leaving` without its `data-id`**, so `#slist > .card` never sees it. List motion never
  runs on the first draw or under reduced motion; a row's own moves no transform. → `list-motion.mjs`
* **A press dips by the `scale` property**; `transform` belongs to the list's FLIP and the ring.
* **A closed dialog stays `display: block` for 140 ms** with `open` already off: read `open`, never `display`.
* **Every animation has a line in the one `prefers-reduced-motion` block** at the end of the CSS, and in
  `reduced-motion.mjs` if it shows a state.
* **A monitor's light is the one ring** (`.card.watching > .rg`). → `card-ring.mjs`
* **A hidden list is `display: none`**; whatever narrows the list shows it (`showList`).

### Style

* **Graphite is the look, in the base rules** (tokens.css: its palette and `--g-*`). → `graphite.mjs`
* **Type, corners, motion and colour are tokens** (`--fs-*`, `--r-*`, `--ease-out`, `--spring`): a colour is a token
  or `repoColor`, never a hex. → `project-colors.mjs`
* **Controls wear a fill, never a grey edge** (`--ctl`).
* **A chat's state glyph comes from one set** (`lanes.css`: `[data-rank]` sets `--gl`, `--glc`); a place draws
  `background: var(--glb); mask: var(--glm)`. → `lane-heads.mjs`
* **Your accent and ground are the setup's `colors`**: `colorsCss` tints the grounds and refits every small ink
  (`fitInk`). → `colors.mjs`, `inks.test.mjs`
* **A chat is painted by `chatColor(session)`** (its own › Claude Code's `/color` › its project's); its icon is the
  server's (`looks.mjs`), drawn by `iconHtml`. → `chat-look.mjs`, `chat-look.test.mjs`
* **The appearance is `<html data-theme>`, set before first paint, never `prefers-color-scheme`**; each half's palette
  is fitted to 4.5:1. → `appearance.mjs`, `dark-frame.mjs`
* **Never transition an inherited registered property**: all below it restyles each frame. `--repo` is unregistered.
* **What colour or motion says, hidden words say too** (`.vh`). A new small ink's contrast is checked. A done
  card dims by `filter: saturate`, never `opacity`.
* **`small-print.css` holds the shared lists** (tabular figures, the one `:focus-visible` ring,
  `overscroll-behavior: contain`): a new one joins them.
* **The sidebar is the only layout**: no attribute or class names it. → `sidebar-layout.mjs`
* **The header floats over the chat**: `#chat`'s rows are in column 1, `#groups` spans the header's. State goes in
  classes, never `:has()`. → `head-float.mjs`
* **Never name a modifier class after something the page also selects by**: the walkers take `#slist > .card`;
  `.note` is `note()`'s popup.

### Behaviour

* **A chat is ready, clauding or done**: every count goes through `bucket()`.
* **The list's order** (`RANK`, `rankOf`): pinned first, then by last word (`wordAt`). `wordAt` and `movedAt` are on
  server and page: change both. New replies and Pinned are filters (`FILTERS`), never lanes. → `lanes.mjs`,
  `seen.test.mjs`
* **A new chat has a card before its first word** (`visible()`, `startedAt`). Empty means no word, not no file
  (`/clear` writes lines): test `!s.lastActivity`. → `new-chat-card.mjs`
* **A project is a folder** (the registry's `cwd`, never the transcript's) **or a named set of folders**; a chat in
  `<repo>/.claude/worktrees/<name>` belongs to the repo (`projDir`). → `project-pins.mjs`
* **A snoozed chat is counted nowhere** (`asleep`); a muted one's alerts go out `quiet` and nothing that calls you
  counts it (`hushOf`). → `snooze.test.mjs`, `mute-chat.test.mjs`
* **Ticking the open chat moves on** (`tickDone`, `moveOn`); the page's copy is set first and restored if the server
  refuses (`heldTick`). → `tick-next.mjs`
* **A PR's step is said in words** (`data-step`, `needsYou`) wherever it shows, its label a link (`prLink`). A first
  sight of a CI state animates nothing (`prMoments`). → `pr-steps.mjs`
* **State lives in six places**: `state.json`; `db/board.db` (`server/db.mjs`: SQL literal, values bound by `?`,
  held by `check-sql.mjs`); `db/find.db`; the setup's `config.json`; `localStorage`
  (`peixairada-prefs`, `peixairada-choices`); `sessionStorage` for tabs.
  **`state`'s and `prefs`' keys are declared in their literals**; unknown prefs are deleted on load (`PREF_KEYS`), so
  a key that changes meaning gets a new name.
* **The setup is the user's file; nothing about one Mac is in the code** (`CONFIG_FILE`). It is read at boot, never on
  import; writes keep unknown keys; one that does not parse refuses every PUT (409). → `config.test.mjs`
* **The page calls the server through `api(method, url, body)`**; a throw carries the server's `error`. Every caller
  reports a failure where it happens or catches on purpose. What nothing catches goes to the server's log (`pageSay`,
  `/api/page-error`), as the server's lines: no control character, no key. → `page-error.test.mjs`
* **⌘F searches where the keys are, in one box** (`find/`: `findKind`, a place's `find`). A match is a highlight over the
  text as drawn (`findIn`, `foldText`), never markup. A chat Claude runs in here shows `#log` over its drawer meanwhile
  (`findsLog`). A page has a long chat from `logFrom()` on; before it the server finds (`whole.mjs`) and `logOlder` draws
  on top. A shell's are xterm decorations (`termHits`), nothing written to it. The list narrows on top of its filter
  (`listFound`); Loops by `narrowed`. What draws a searched place again calls `findDrawn`.
  → `find-*.mjs`, `find.test.mjs`
* **⇧⌘F asks the server's index** (`server/find/`): a thread of its own holds `db/find.db`; the
  switch off deletes it. Only what you and Claude said goes in. → `find-index.test.mjs`, `find-every.mjs`
* **A drawer drawn small never sends a resize** (`mountMini`), nor does a reply from a notification
  (`window.peixReply`). → `space-answer.mjs`, `notify-actions.mjs`
* **Hooks, slots, places and tab kinds are for plugins** (`hear`, `emit` over `HOOK_NAMES`; `slot`, `fill` over
  `SLOT_NAMES`; `cardSlot`; `place`; `tabKind`); a hearer draws by `renderBoardSoon`. A hook nothing hears goes. **No place names another**: opening one shuts the open one (`placeShut`). → `plugins.mjs`
* **What a plugin is lent to draw with** (`js/plugin/`) **ends with its place or tab** (`extKeep`). A row's pick is
  shared by its id, read fresh; a visit is written on no path (`choiceVisits`). An editor hears a key after the board,
  but for its own ⌘F and ⌘G (`cmFind`). → `plugin-{choices,editor,json,ask}.mjs`
* **In a project the board writes only `.claude/`** (`writeWhy`), never over a settings file that does not parse. An
  agent's settings are shown, never written; a plugin's agent that sets what a plugin's may not is never copied into a
  project (`copyAgent`). A file's save carries the hash it opened. → `skills.mjs`, `agents-library.test.mjs`,
  `skill-files.test.mjs`
* **A `title` is said in the board's box** (`#tip`, off `data-tip`; a test reads `dataset.tip ?? title`). → `tips.mjs`
* **A header control folds into ··· (`fitHeadPrs`), never away**; `#hmenu`'s rows each have an id, so `.click()`
  works shut. At the notch, all past the title is right of the housing (`layoutNotch`). → `head-menu.mjs`
* **A new main part of the page gets a step in `TOUR`.** → `tour.mjs`
* **A settings row is `.srow.set`**; a disabled one is `.off` with the reason, never hidden. `data-kw` feeds search, which
  opens a `.sfold`. → `settings-panes.mjs`, `plugin-pane.mjs`

## Hotkeys and the pane

* **Every key is a row of `KEYS`**, its codes in `KEYMAPS`: `HOTKEYS` the ⌥⌘ family, `CMDKEYS` plain ⌘, `CHOICEKEYS` ⌃
  and a digit while a place has a row of choices.
  `check-page.mjs` holds them against Keys.swift's `boardKeys` and `cmdKeys`. Handlers are `hot…`, in the capture
  phase, by `e.code` (with ⌥ held, `e.key` is a symbol). A `dialog[open]` swallows them; a held key is one press.
  → `hotkeys.mjs`
* **A late answer acts on its own chat only.** → `late-answers.mjs`
* **A launcher switch clicks the settings' own checkbox** (`SWITCHES`), so its handler runs. → `launcher.mjs`
* **Right-click menus never open on a text box, a terminal or the transcript's words.** → `context-menu.mjs`
* **One press makes one chat** (`pick.cloning`). → `new-chat-flow.mjs`
* **A chat in no folder runs in `<state dir>/no folder`** (`SCRATCH_DIR`), never `$HOME`, and names no project
  (`projSaid`). → `new-chat-nofolder.mjs`
* **One clone per target folder** (`clones`); a failure leaves nothing. A missing chat folder is cloned first
  (`cloneFor`), a gone worktree remade (`restoreTree`). → `folders.test.mjs`, `worktrees.test.mjs`
* **In the app the pane is a native view over the chat column. An open dialog lowers it**: `repostPane()` goes beside
  every `showModal()` (`npm run check`). `postPane` posts only what differs.
* **A plugin page's cookies go to the shell alone** (`pageCookies`), into that page's own store before it loads: never
  a key, storage, a log or an error. → `plugin-page.mjs`, `shell-checks/page-cookies.mjs`
* **What a plugin's place has over a box (`xPages`) is on no chat's tab**: a page (`pageIn`), its key never used, so no
  login meets an older store; a program's picture (`surfaceIn`). → `plugin-{page-in,surface}.mjs`,
  `shell-checks/{place-page,surface}.mjs`
* **The Dock badge and the page title count the chats asking plus new replies** (`wanting()`).
* **The page owns the tabs.** Keys: `chat`, `agents`, `shell:<id>`, `gh:<url>`, `ghk:<url>` (logged in, a store of its own,
  never a plain open's), `ide:<url>`, `new:<n>`, a plugin's `x:<plugin>:<kind>` (`xTabs`); the shell loads a key's URL
  past its first colon. → `pane-tabs.mjs`, `plugin-tabs.mjs`, `plugin-page.mjs`
* **The board zooms by the web view's `pageZoom`, never CSS `zoom` on the root.**

## The column's halves

* **⌘2 splits the column; on screen a half is a pane.** The first keeps the plain ids (`#ptabs`, `#term`,
  `#termBody`, `#log`); `GEL[g]` is a half's elements, `terms[g]` its xterm. → `split-halves.mjs`
* **A tab lives in exactly one half** (`placeOf(s)` from `keysIn(s, g)`); Claude keeps the first.
* **A closed tab folds as `.ptabgone`, never a `.ptab`**, and no selector takes `.paddr` alone. A zsh closed by ×
  waits `UNDO_CLOSE_MS` (0 in tests), then lingers with `exited` set: wait on that.
* **Split, every half has its strip, all one height**, so moving keys resizes no terminal (`tileSizes`). A filled half
  hides the rest without unsplitting (`zoomed`). → `half-zoom.mjs`
* **⌘⏎ never reaches a drawer** (xterm sends a plain ⏎: a sent draft). → `zoom-key.mjs`
* **A chat's agents are one tab** (`agents`; `agentsAt` has the agent and view it is on), polled only while in sight
  (`agvSeen`). What is asked of an agent is typed into its chat's Claude, unsent (`agSay`). → `agents-tab.mjs`
* **Per-chat maps** (`tabs`, `splits`, …) are pruned each snapshot, carried over a /clear (`carryChat`), kept over a
  reload (`keepTabs`). → `tabs-reload.mjs`
* **Git from the page never moves your folder**: the changes tab reads a copy of the index (`indexCopy`); Commit…,
  Push and PR… are typed into the chat's zsh, unrun, on a line of its own, else a fresh zsh (`typeInShell`,
  `lineBusy`); a PR's diff fetches into the object store alone (`prRange`); a PR's branch in the editor is a worktree
  (`ensureWorktree`), and only trees the board made are removed, clean and landed, never with `--force`
  (`worktreesMade`). → `changes.test.mjs`, `changes-pr.mjs`, `worktrees.test.mjs`, `shell-line.test.mjs`

### The transcript

* **One `#log`, moved, never copied** (`placeLog()` carries its scroll), **appended to, not rebuilt** (`renderLog`).
  **Fetch and stream are reconciled** (`takeEntries`, `mergeEntries`): only entries past `upto` are taken. `#log` has
  no `scroll-behavior`.
* **Anything appended goes before the presence line and the new-reply pill**; the last message is
  `:scope > .msg:last-of-type`. → `transcript-live.mjs`
* **Nothing in the transcript fetches from elsewhere**: images only from `data:`; DOMPurify (`MD_PURIFY`) strips any
  id, name, class (a code's `language-*` aside), `data-*` and `style`. → `transcript-markup.mjs`
* **`openExternal` opens only `OUT_OK` schemes**; the editor opens `<scheme>://file/<path>:<line>:<col>`, never
  `window.open`. → `chat-links.mjs`, `editors.test.mjs`
* **A scheme a plugin claims is its alone to open** (`CLAIMS`, `openClaimed`; kept by `mdPurify`), never one of
  `SCHEMES_KEPT`. → `plugin-schemes.mjs`

## The drawer

* **A drawer is a holder** (`lib/termhold.mjs`): a detached process owning the PTY and the screen (`holdscreen.mjs`) on
  `<state dir>/terms/<id>.sock` (**< 104 bytes**). The server proxies pages to it (`attachTermSocket`) and adopts
  holders at boot (`adoptHolders`). → `terminals.test.mjs`
* **A drawer shows while the chat runs here** and goes when the process exits; an idle one ends itself
  (`DRAWER_IDLE_MS`), never while asking. → `idle-drawer.test.mjs`
* **A page that attaches gets the save, then only what followed** (`seq ≤ upto` dropped). → `holdscreen.test.mjs`
* **A picked font is a web font on the page** (`/api/font`). A drawer's socket waits for it (`termFontSoon`).
  → `fonts.test.mjs`
* **The GPU draws the column's terminals when `prefs.termGpu` says so, never the tiles'**: WebKit keeps 16 WebGL
  contexts a page and takes the oldest for good (`GPU_MAX` is 8). A resize draws at once (`drawNow`). → `term-gpu.mjs`
* **Nothing reaches a screen while it refits**: the holder holds PTY output until `refit`'s `done`, and the page draws
  no frame between a resize and its repaint (`holdFrames`); a TUI's grid waits for its repaint (`paintsItself`).
  → `drawer-repaint.mjs`
* **A half's xterm that stops drawing is put right** (`term-heal.js`): one whose write queue stopped is replaced and its
  drawer attached again (`rebuildTerm`); a hold nothing is left to end is let go (`heldForNothing`). Every wait that
  adds to `refits` takes its own off, or leaves a hold, a nudge or a queued write that will. → `drawer-stuck.mjs`
* **Resizes are xterm's, both ends** (`refit.mjs`, `refitTerm`, `dropBelow`). → `refit.test.mjs`
* **An attach nudges only a snapshot that cannot stand** (`snapStands`, `nudgeTerm()`). → `drawer-switch.mjs`
* **Drawer geometry**: `grid-template-columns: minmax(0, 1fr)` on `#term` and `#chat`; `min-width: 0;
  overflow: hidden` and `box-sizing: content-box` on `.tbody`. → `drawer-fit.mjs`
* **What the board types is text, never keys** (`typable`, `forClaude`, `forShell`), **and never into a dialog**
  (`typeIn` types only while the registry says claude waits on nothing). → `typed-text.mjs`
* **A plugin's run is a shell tab of its own** (`spec.run`, `RUN_SH`): its command in the shell's environment, never
  argv; its end said as `ran`; never the chat's zsh (`drawerOf`, `zshsOf`). → `shell-run.test.mjs`, `plugin-run.mjs`
* **Shift+Enter sends `ESC CR`; ⌘K clears via the holder** (`clearTerm()`); Mac line-editing keys are `MAC_EDIT`.
  → `drawer-mackeys.mjs`
* **`termEnv()` strips `CLAUDECODE` and `CLAUDE_CODE_*`** (claude refuses to nest) and keeps `CLAUDE_DIR`;
  `drawerEnv()` drops every name the server reads (`BOARD_ENV`). → `board-env.test.mjs`. Exit 129 in a drawer is its holder ending.
* **A drawer's claude is its own responsible process for privacy prompts** (`lib/disclaim.c`; `DISCLAIM=off`), **run
  from one path whatever its version** (`steadyClaude`): macOS keys a grant by path. → `disclaim.test.mjs`,
  `steady-claude.test.mjs`
* **Live chats are never written to** (one writer a transcript). Take-over: SIGTERM the other process, wait, then
  spawn. A message for another chat's resume goes after `--` and is never logged. → `handoffs.test.mjs`

## Traps

* Transcript line types are undocumented: ignore unknown ones. Drop `isSidechain`, `isMeta`, `isCompactSummary`,
  `<local-command…>` lines and `<system-reminder>` blocks; strip reminders first, since a prompt can follow one.
* Load-bearing CSS: `.cards > * { flex: none }`; `.card { --repo: initial }` (custom properties inherit);
  `.card { isolation: isolate }` (the ring is at z-index -1), as on `#slist` and any new
  scroller of positioned boxes; `.shead { min-width: 0 }` and a fixed `flex-basis` on `.shead h2`.
* **A gradient is the document's first of its id**, and paints nothing from a box not drawn: one per place,
  `FISH_LOGO(where)`.
* **Every grid row in the chat column is placed by hand** (`#chat`'s, each half's, `#sessions`'): a hidden block
  slides its siblings up a row, a new one needs placing.
* **Move a running animation by its `currentTime`, never `startTime` alone**: WebKit's compositor never sees a later
  start.
* **In WebKit, one main-thread animation makes every frame a style pass and a walk of every layer.** Measure the web
  process (`sample <WebContent pid>`), never Chrome.
* **WebKit keeps every `animate()` that has a timeline**: `letGoEnded` cancels each when done.
  → `animations-let-go.mjs`
* **The small controls' hover ease is an `:is()` containing ids**: a `.btn` or `.act` with its own `transition` needs
  an id in its selector or it silently loses.
* **No in-page toasts.** Alerts are the badge and a system notification; off, they go out `quiet: true`, which every
  poster reads. → `notifications.mjs`
* **A change to tokens.css's `--frame` changes the hex pairs in Window.swift's `buildWindow` too.**
  → `shell-checks/window-ground.mjs`
* macOS has no `timeout(1)`: `perl -e 'alarm shift; exec @ARGV' 60 <cmd>`. BSD sed has no `\b`.
* `pkill -f server.mjs` also kills the app's server: stop test servers **by port**.
* Read or wipe an xterm's screen through `write('', cb)`, never right after `write()`: it parses later.
* **`openSession` sets the address before it fetches, and takes only its newest request's answer.**
* A listener a `setTimeout(0)` removes can outlive the next CDP step: make it `once`.

## Verifying changes

**Do not claim a UI change works without loading it in a real browser** and looking at the screenshots.
`check-page` only compiles the page; `npm test` loads it (`page-load.test.mjs`).

* **`npm run verify -- "<js>"`** (`--hash`, `--shot`, `URL=`), never `--dump-dom`: it fires before the SSE snapshot.
* **What only the app shows is checked in WebKit** (`npm run webkit`): a locked screen or sleeping display stops it. **A change to `mac/Sources/` or the bridge runs `npm run shell`, one to
  motion, the list or the page's structure `npm run perf` (`--against <ref>`), before it lands.**
* **`npm run scenario`** for anything with more than one step (`ctx` is in `scripts/scenario.mjs`'s head). Without
  `meta.prefs` a page starts with every lane open, large cards and the tour taken. Use `ctx.reload()`, never a reload
  and a sleep; read a rectangle only after `ctx.settle()`. Motion runs at 10× (`meta.realMotion` to measure it); the
  clock reads noon (`meta.tz`).
* **`npm run scenarios` retries a failure** (`FLAKY`, exit 0); `--no-retry` is the gate.
* **A terminal's text is read through `peix.screen(half)`** (`ctx.screen`), never `.xterm-rows`: on the GPU none of
  it is in the page. `TERM_GPU=1` puts a scenario's drawers on the GPU.
* **Every test server has nothing of this Mac's** (`lib/testserver.mjs`: its own `CLAUDE_DIR` and `STATE_FILE`, a
  fake for every CLI, fast clocks, `KEY_MODE=enforce`). Use `waitFor`, `srv.post` and `tmpDir()` (a bare
  `mkdtempSync` fails the check); a wait's timeout is for what never comes.
* **Test against the fake claude** (`scripts/fakes/fakeclaude.mjs`, `fake: true`). A test against the real `~/.claude`
  names it as `claudeDir`, only reads, uses a stale chat and deletes the terminals it made. The fake scrolls before it
  repaints on a shrink (`drawLive`).
* **Claude Code stops rendering while its terminal reports focus lost** (`launchChrome`'s `focus`). **A re-attach that
  moves the drawer resizes it**: reload, then `openChat`.
* Read the page's script through `window.peix` (`state()`, `session(id)`, `term()`, `motion()`) or the DOM.
* Logs: `~/Library/Logs/peixairada-app.log` (the app), `peixairada.log` beside it (the agent's server).
