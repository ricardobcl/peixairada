# peixAIrada — working notes

One board for every Claude Code chat on this Mac, read off what it writes to `~/.claude`: no private API.

README.md and docs/GUIDE.md are for the user; docs/DECISIONS.md, what is open and decided. A bullet here is a
rule, the names to grep for and its test (after →). **The why of a change goes in its commit body** (`git log -S <name>`). The app's
shell has its own: mac/CLAUDE.md.

**Keep this file near 32 000 characters**, 36 000 at most (`npm run check`).

## Repo rules

* **No real names.** Nothing names the real org, its repos or the people on its PRs: use `acme` and stand-ins.
  Commits carry GitHub's noreply address (this repo's `user.email`).
* **A commit message is a subject line, a blank line, then the body.**
* **No comment quotes a person.**
* **`npm run format` before a commit.**
* **Plain JS, type-checked** (checkJs, strict off; types are JSDoc). The page's script is checked whole, as served
  (`typecheck-page.mjs`; `public/page.d.ts`: the vendored globals). No `@ts-ignore`;
  `@ts-expect-error` with its reason.
* **No empty catch**: handle it, or say why letting it go is safe.
* **No one-letter names**. Below, `s` is a session, `g` a half and `e` an event or error.
* **Parallel work goes in a worktree** (`scripts/worktree.sh new <name>`). Land it on main by
  fast-forward, else cherry-pick, then `done <name>`. → `worktree-script.test.mjs`

## Run, build, check

```sh
make install | update  # npm ci, the login agent, the app; update pulls and rebuilds
scripts/launchd.sh restart [--after N]  # drawers survive
scripts/worktree.sh new <name> | list | done <name>... | prune
mac/build.sh install  # the app, after Swift changes
npm test  # node:test
npm run check  # static checks, doc budgets
npm run verify -- "<js>"  # on the live board
npm run webkit -- "<body>"  # in WebKit; --shot
npm run shell  # the real shell, by its window's pixels
npm run perf  # the board's cost in WebKit, the animation rules
npm run scenario -- scripts/scenarios/<name>.mjs  # on a server of its own
npm run scenarios  # all; `-- drawer` narrows
```

* **The server is a launchd agent run from the repo; the app adopts what answers on 7331.** A page change is live on
  reload; `server/` or `lib/` needs `restart`.
* **Node 22.16 or ≥ 24**, every dependency version exact. `public/vendor/` copies `node_modules`' files byte for
  byte (`check.sh`), the editor's (`cm-*`) by the page's import map. Rebuild the app after
  `npm install` or a Node switch.
* **Linux is in files of its own** (docs/LINUX.md): no Mac path, `ps`, `open` or ⌘ goes past them.
  → `scripts/linux.sh`, `platform.test.mjs`
* **CI runs the full suites on a push**: run what you touched.
* **A session in a drawer** runs `restart --after 20` last, its recap written.

## Layout

| Path | What |
|---|---|
| `server.mjs`, `server/` | Entry (run: boots; imported: the tests' parts) and the backend |
| `lib/termhold.mjs` | The holder: one process per drawer |
| `lib/cdp.mjs`, `lib/testserver.mjs` | Harness: Chrome over CDP; a throwaway server |
| `public/index.html`, `lib/page.mjs` | The page's skeleton; `page.mjs` inlines each part as served |
| `public/css/`, `public/js/` | The page by concern: one IIFE across its parts, in order. `public/lazy/`: imported late |
| `scripts/{verify,scenario,webkit,perf,shell}.mjs`, `scenarios/` | The checks |
| `scripts/fixture.mjs`, `scripts/fakes/` | A `~/.claude` look-alike; a fake for every CLI and service |

## How it reads Claude Code

| Signal | Source |
|---|---|
| Transcript | `~/.claude/projects/<cwd-slug>/<session-id>.jsonl`: `fs.watch(recursive)` from before the boot scan, live chats also stat'ed on the poll. Boot reads the last `TAIL_BYTES` (`headPrs` the first `HEAD_BYTES`); an opened chat is read whole (`openChat`). What comes in mid-turn is a `queued_command` attachment (`takenIn`) |
| Alive | `~/.claude/sessions/<pid>.json`, `process.kill(pid, 0)` and the pid's start time (`procAlive`; no answer from `ps`, `askStarts`' null, ends nobody). Polled every 10 s: pids die silently |
| Where it runs | `entrypoint` (`inVsCode()`). With several processes on one chat, the drawer's is `live`, the rest `rivals`. A background session (`kind: bg`, `jobOf`) attaches by `claude attach <job>`, ends by `claude stop` |
| Reply finished | `stop_reason` in `TURN_ENDS`, or the registry's `idle` after your last word (`statusOf`), never while a sub-agent works (`AGENT_STALE_MS`) |
| Waiting on you | **The registry's `status: "waiting"`** (`waitingOn()`), not `dialog open` (`NOT_ASKING`), else the transcript's `s.ask`. Raises `needs-input` |
| Sub-agents | `.meta.json`, its transcript's first and last lines → `s.agentRows` (`noteAgents`); all, by round, `agentList`; a workflow's by its journal (`runsOf`). → `agent-rows.test.mjs`, `agents-list.test.mjs` |
| Background tasks | `Monitor`, `run_in_background`, `<task-notification>` → `s.tasks` (`pruneTasks`); one written nowhere, by `sweepTasks`' `lsof`. → `long-tasks.test.mjs` |
| Chat copies | Files sharing a first user line uuid: the oldest is the chat, the others `branch` links (`tieCopies`). → `chat-copies.test.mjs` |
| Child chats | A `derived-from` line, `via: launch` (`noteLaunched`) → a `launch` link; its replies are `quiet` (`startedByClaude`). → `child-chats.test.mjs` |
| Chats talking | `origin.kind: "peer"` lines (`peerOf`), its agents' (`fromAgents`): never your word. → `peers.test.mjs` |
| Title | Board title › `custom-title` › its own PR, under three › `ai-title` › last prompt (`summary()`) |
| PRs | `pr-link` lines, PR URLs and short refs like `widgets#12` (`refsIn`), not Claude's listings (`LIST_MIN`); a short ref shows once GitHub finds it (`shownPr`). → `pr-refs.test.mjs` |
| Jira tickets | `KEY-123`, browse links, `gitBranch` (`ticketsIn`); a bare key only in the site's projects, shown once Jira answers (`shownTickets`). → `jira.test.mjs` |
| Slack threads | The links in its words, what its Claude's connector answered: in memory alone, drawn by `slackHtml`, never `md()`. → `slack*.test.mjs`, `slack-*.mjs` |
| Links | What its words name, once read whole. → `said-links*` |
| Branch drift | `gitBranch` against each live checkout's HEAD (`sweepHeads`); a move the chat's own git doesn't explain (`ownMove`) waits `MOVE_SLACK_MS`. → `drift.test.mjs` |
| Plan usage | `…/api/oauth/usage` with Claude Code's token, never sent to the page, if `planOn`; kept per Settings › Usage, off at first (`tracking`). → `tracking.test.mjs` |
| Skills, agents | Read where Claude Code reads them (`server/skills.mjs`, `server/agents/library.mjs`; `shadowed`). → `skills.test.mjs`, `agents-library.test.mjs` |
| Drawer chats | A holder runs `claude --resume <id>` or `claude` through `RUN_SHELL` (a Taskfile's launcher only where Claude Code trusts the folder, `claudeTrusts`). claude is found under the PTY's pid (`linkTermToRegistry`), following `/clear` and `/resume`. → `clear-done.test.mjs` |

**Nothing is ever written under `~/.claude`** but your own skills and agents (`writeWhy`); the fake claude refuses the
real one, `inClaudeDir` a chat folder inside it. **Never opened:** `sessions/*.key`, `shell-snapshots/`,
`history.jsonl`, team `inboxes/`. → `peer-keys.test.mjs`

## The server

* **One module per concern.** `server/env.mjs` imports nothing and loads first. No module reads another's binding at
  load time; another module's `let` is set through its `setX`. A route joins its group in `server/routes/` (`ROUTES`).
* **Only the board's own page may call it** (`foreign()`): an Origin or a Host not its own is refused, and with no
  Origin a `Sec-Fetch-Site` of another's. `/` is served under `pageCsp`: a new remote host goes there. →
  `origin.test.mjs`, `page-load.test.mjs`
* **Every route not in `KEY_OPEN` needs the board's key** (`<state dir>/key`, as `x-peix-key` or `?key=`). A browser
  trades a ticket for it, keeps it in `localStorage`, no cookie, and sends none before `aliveProof`. **A
  new route is keyed, a new client sends it** (`keyHeaders()`; a script, `boardProven` first; tests `srv.api`). → `key*.mjs`
* **Port first, then boot.** `main()` waits for `listen` before it reads state; an import never reads or saves state;
  every request waits for `booted`; a route writes its head only once its body is ready.
* **Nothing the server starts or accepts emits an unhandled `'error'`.**
* **A chat re-read is silent and keeps what the transcript cannot say** (`indexFile`: `s.silent`,
  `CARRIED`, `prev.tasks`; the replaced object's timers are cleared). → `reindex.test.mjs`
* `summary()` only reads; `pruneTasks` deletes.
* **What keeps the server's thread 50 ms is in its log** (`held up`): slice it (`readSliced`).
* **Bodies go through `jsonBody(req)`**: a bad one reads as `{}`.
* **The state file is written beside itself and renamed over** (`saveState`, 0600); `state.json.lock` refuses a second
  server. **What did not read is never written over** (`readKept`): what makes no sense goes aside as `.bad-<ms>`, what
  can't be opened stays, and the bar says it (`lostState`). Another version's is copied first (`keepBefore`). →
  `state*.test.mjs`
* **No secret rides argv**: the ticket goes on osascript's stdin, board.sh's key by `curl -K -`, Jira's by
  `security -i`. No chat id, task or agent name may start with `-` (`spawnTerm`, `TASK_NAME`). The Jira token goes
  only to its own site (`jiraTokenSite`). The log never writes `key=`, `tkn=` or `ticket=`.
* **One spawn per chat and kind at a time** (`spawnOnce`). **Only the registry's own process is signalled**:
  `endClaude(entry)` checks its start time, and again before SIGKILL.
  → `terminals.test.mjs`, `chat-remove.test.mjs`
* **The open chat's entries are numbered on the wire** (`gen`, `upto`): another `gen` or a gap means a refetch; `was`,
  a long chat's end renumbered (`olderFill`). → `open-long.mjs`
* **The holder socket is `setEncoding('utf8')` at both ends.**
* **Every CLI goes through `findBin()`**, `git` included: the app's server has a bare PATH (`<NAME>_BIN` overrides).
  A new network call joins the GUIDE's list of what leaves the Mac.
* **VS Code Web's token goes only to the serve-web this server started or this user's VS Code** (`vswebWhyNot`); a
  build is asked for by name, never serve-web's root. → `vsweb.test.mjs`
* **Self-update** (`checkUpdate`) fast-forwards **only to a tip signed by a key in `.github/allowed_signers`**
  (`signedBy`), never over a tracked change; the new page and server must start first, on a copy of yours
  (`preflight`, `tryoutFolder`). → `update*.test.mjs`
* **A PR's turn and step are pure** (`prTurn`). A PR lives on one chat, its home (`pr.home`): only the home is
  raised (`callsChat`). `MERGED_STEPS` grows at its end alone. →
  `pr-turn.test.mjs`, `pr-ties.test.mjs`
* **PRs (`prs/desk.mjs`) writes to GitHub only at your press or yes** (`prs/write.mjs`): bodies on stdin, no branch rule
  passed, a yes for the commit on screen alone (`ppHeld`). → `pr-{desk,claude}.test.mjs`, `prs-*.mjs`
* **The chat room (a GitHub issue) never reaches a drawer, a claude or `md()`**: `chatMd` alone draws it.
  → `chat.test.mjs`
* **Plugins** are the setup file's `plugins`, followed live (`syncPlugins`), folders this user's alone to write
  (`ownWhy`), changed one at a time (`inTurn`). **What no yes of yours covers asks in the Mac's own dialog** (`askMac`),
  never a PUT: an install, going back, a tip not signed by the keys pinned at your last yes (`pinOf`). **The server
  imports none of their code**: a server part is a process of its own (`lib/pluginhost.mjs`), without
  `BOARD_ENV`. **A hook added to `ctx` or `peix.ext` moves `PLUGIN_API`; one that breaks an older plugin
  `PLUGIN_API_MIN` too** (`plugin-range.mjs`), and is no workplace's. → `plugins.test.mjs`, `plugin-*.test.mjs`
* **A tool a plugin lends Claude (`ctx.tool`) asks by the board's own answers** (`plugin-tools.mjs`); kubectl asks on any
  cluster no plugin calls free (`ctx.gate`, `lib/keepgate/`). A launcher gets both after `--`: flags, never words. →
  `{plugin-tools,kube-gate,launcher-gate}.test.mjs`
* **A `claude -p` reader only reads** (`ownReader`, `readerArgs`: `dontAsk`, writes and every MCP server denied). →
  `lunch.test.mjs`, `plugin-reader.test.mjs`
* **Loops are the board's** (`server/loops/`, `loopsTick`). A run has a hidden chat (`loopArgs`) or is its loop's chat's next
  message (`loops/chat.mjs`). **A goal's round never posts, sends or pushes**: it ends in a question (`ask`). **What goes
  unasked waits in the outbox** (`outbox.mjs`), by a standing yes (`auto.always`) or its loop's `asks`, never a merge.
  The limits are `lib/loopgate/`'s (`may`) and macOS's sandbox (`boxRules`), not the prompt's. What starts a claude by the clock asks `holdOf`. → `{loops,goals,outbox,loopgate}.test.mjs`
* **A chat that keeps going** (`server/keep/`, `keeps`) begins and ends by your words (`heardKeep`) or
  its Claude's own watch. A hook holds what it may do alone (`lib/keepgate/`), never a merge. → `{keeps,keep-gate}.test.mjs`, `keeps.mjs`
* **What the board types into a chat by itself** (`waits.mjs`, `standing.mjs`, `pickup.mjs`) **is marked, and no word of
  yours** (`lookIn`, `typedIn`). **What it sends goes by `typeAlone` alone**: never over a draft, read off the screen
  (`draftIn`); `sayTo` alone resumes a chat for words. → `waits.test.mjs`
* **A standing yes answers a chat only where `asks-send.mjs` knows every word of the question** (one PR; never a merge
  or Slack), a rule of its own (`chats`). → `standing.test.mjs`

## The page

### Drawing

* **Cards are reconciled, not rebuilt** (`drawCards` keeps each node whose markup is unchanged).
* **Stream updates draw once a frame** (`renderBoardSoon`); a click at once (`renderBoard`).
* **A box redrawn on every update is written only when its markup changed** (`setHtml`); an edit in place
  clears `el._drawn`.
* **Nothing that ticks is in the markup**: ages are `data-at` (`fillAges`; `dayOf(ts)` writes a day), counts
  `.rn[data-rk]` (`rn(key, count)`), the live line and agent rows slots filled after render (`fillLive`, `agFresh`).
  → `agent-rows.mjs`
* **A plugin's words never grow a card**: they share the move's row (`.xline`), never red. → `plugin-cards.mjs`
* **The list reads its geometry once a frame** (`listChanged()` → `listGeom()` → `drawEdges`, `drawTimeline`), and
  every frame while cards move (`follow()`, for any animation that moves them). **A read after a write is a layout.**
* **The status bar: left what waits on you, right the machine** (`renderBar`); narrow, by `BAR_FIT`'s order. → `status-bar.mjs`, `bar-fit.mjs`
* **The fish** (`js/fish/`, `server/fish/`): its box asks no Claude; its talk sends `boardWords`, never a transcript, and
  what it proposes goes at your press. → `fish-*.mjs`
* **Every `pre` in the transcript is inside a `.codebox`** (`md()`): style the box.

### Motion

* **Only `transform` and `opacity` run off the main thread, and a CSS animation restarts on a rebuilt node.** What
  moves on a card is phased to the document clock after render (`phaseAnims()`, `PHASED`). Nothing continuous animates
  a custom property, a gradient or a colour, or by `steps()`.
* **A folding card is a `div.leaving` without its `data-id`**, so `#slist > .card` never sees it. No list motion on the
  first draw or under reduced motion; a row's own moves no transform. → `list-motion.mjs`
* **A press dips by `scale`**: `transform` is the FLIP's.
* **A closed dialog stays `display: block` for 140 ms** with `open` off: read `open`, never `display`.
* **Every animation has a line in the one `prefers-reduced-motion` block** (→ `reduced-motion.mjs`).
* **A hidden list is `display: none`**; what narrows it shows it (`showList`).

### Style

* **Graphite is the look, in the base rules** (tokens.css: `--g-*`); controls wear a fill (`--ctl`), never a grey edge. → `graphite.mjs`
* **Type, corners, motion and colour are tokens** (`--fs-*`, `--r-*`, `--ease-out`, `--spring`): a colour is a token
  or `repoColor`, never a hex. → `project-colors.mjs`
* **A chat's state glyph is one set's** (`lanes.css`: `[data-rank]`): `background: var(--glb); mask: var(--glm)`.
* **Your accent and ground are the setup's `colors`** (`colorsCss`), every small ink refitted (`fitInk`). → `colors.mjs`, `inks.test.mjs`
* **A chat is painted by `chatColor(session)`** (its own › Claude Code's `/color` › its project's); its icon is the
  server's (`looks.mjs`), drawn by `iconHtml`. → `chat-look.mjs`, `chat-look.test.mjs`
* **The appearance is `<html data-theme>`, set before first paint, never `prefers-color-scheme`**; each half's palette
  is fitted to 4.5:1. → `appearance.mjs`, `dark-frame.mjs`
* **Never transition an inherited registered property**: all below it restyles.
* **What colour or motion says, hidden words say too** (`.vh`). A done
  card dims by `filter: saturate`, never `opacity`.
* **`small-print.css` holds the shared lists** (tabular figures, the focus ring, overscroll).
* **The header floats over the chat**: `#chat`'s rows are in column 1, `#groups` spans the header's. State goes in
  classes, never `:has()`. → `head-float.mjs`
* **Never name a modifier class after something the page selects by**: the walkers take `#slist > .card`; `.note` is
  `note()`'s popup.

### Behaviour

* **What is on trial is off, and nowhere, till Settings › Experimental has it on** (`trialOn`, `USED`; the page's
  `TRIAL_KEYS`, `data-trial`). → `trials.test.mjs`, `trials.mjs`
* **A chat is ready, clauding or done**: every count goes through `bucket()`, the badge's through `wanting()`.
* **The list's order** (`RANK`, `rankOf`): pinned first, then by last word (`wordAt`). `wordAt`, `movedAt`, `onBoard`
  (`onList`) and `unseenEach` (`unseenOut`) are on server and page: change both. New replies, Pinned and Keeps
  going are filters (`FILTERS`), never lanes. → `lanes.mjs`, `seen.test.mjs`
* **A new chat has a card before its first word** (`onBoard()`, `startedAt`). Empty means no word, not no file
  (`/clear` writes lines): test `!s.lastActivity`. → `new-chat-card.mjs`
* **A goal is one card, its main chat's; its parts are chats with none** (`server/goal/`, `js/goal/`: `visible` is
  `onBoard` less `partOfGoal`; what calls you asks `heardFrom`). Claude names parts and decisions (`lendOwn`), your
  press starts them (`startPlan`), their merge or your word ends them (`tend`).
  Gold is what is done; reached is said once (`reach`, `goalSeen`). → `goal*.test.mjs`, `goal-*.mjs`
* **A project is a folder** (the registry's `cwd`; its claude ended, `homeOf`) **or a named set**; a
  chat in `<repo>/.claude/worktrees/<name>` belongs to the repo (`projDir`). → `project-pins.mjs`
* **A snoozed chat is counted nowhere** (`asleep`); a muted one's alerts go out `quiet` and nothing that calls you
  counts it (`hushOf`). → `snooze.test.mjs`, `mute-chat.test.mjs`
* **A PR's step is said in words** (`data-step`, `needsYou`) wherever it shows, its label a link (`prLink`). A CI state first
  seen animates nothing (`prMoments`). → `pr-steps.mjs`
* **State lives in six**: `state.json`; `db/board.db` (`server/db.mjs`: SQL literal, values bound by `?`,
  `check-sql.mjs`); `db/find.db`; the setup's `config.json`; `localStorage`; `sessionStorage` for tabs and words not
  sent (`leaveWords`). **`state`'s and `prefs`' keys are declared in their literals**; unknown prefs go on load (`PREF_KEYS`),
  so a key that changes meaning gets a new name.
* **The setup is the user's file; nothing about one Mac is in the code** (`CONFIG_FILE`). A save writes what changed and
  keeps the refused (`withRefused`); one that does not parse refuses every PUT (409) and, since the boot, pauses every
  loop (`configUnread`). 1.x keeps its keys. → `{config,promises}.test.mjs`
* **The page calls the server through `api(method, url, body)`**; a throw carries the server's `error`. Every caller
  reports a failure where it happens or catches on purpose; what nothing catches goes to the server's log (`pageSay`).
* **⌘F searches where the keys are, in one box** (`find/`: `findKind`, a place's `find`). A match is a highlight over the
  text as drawn (`findIn`), never markup, a shell's an xterm decoration (`termHits`). A drawer's chat shows `#log`
  over it meanwhile (`findsLog`). What redraws a searched place calls `findDrawn`. → `find-*.mjs`
* **⇧⌘F asks the server's index** (`server/find/`, a thread of its own; the switch off deletes it). Only what you and
  Claude said goes in. → `find-index.test.mjs`, `find-every.mjs`
* **A drawer drawn small never sends a resize** (`mountMini`), nor does a reply from a notification
  (`window.peixReply`). **A question answered from outside its chat gets its number alone** (`askPress`), only while its
  screen shows it (`sameAsk`). → `space-answer.mjs`, `notify-actions.mjs`
* **Hooks, slots, places and tab kinds are for plugins** (`HOOK_NAMES`, `SLOT_NAMES`, `cardSlot`, `place`, `tabKind`); a
  hearer draws by `renderBoardSoon`. A hook nothing hears goes. **No place names another** (`placeShut`). An open one is
  back after a reload (`placeAgain`); no reload by itself over a plugin's or words it would lose (`reloadBusy`). → `plugins.mjs`
* **PRs shows a PR's own chat (`#chat`), no second terminal**: ask `placeHides()` or `placeHolds()`, not
  `placeOpen('main')`. → `prs-chat.mjs`
* **A place may stand `under` another's button** (`rail-menu.js`), a row of its menu; one that asks has its red button
  whatever. → `plugin-under.mjs`
* **A plugin's mark in the header** (`head`, `head-mark.js`) folds by `fitHeadPrs`; amber in `marks.css` is what is yours
  and wrong, alone. `ctx.out`: how far a PR is out. → `plugin-head.mjs`
* **What a plugin is lent to draw with** (`js/plugin/`) **ends with its place or tab** (`extKeep`). A pick is
  shared by its row's id; a visit is written nowhere (`choiceVisits`). → `plugin-{choices,editor,json,ask}.mjs`
* **In a project the board writes only `.claude/`** (`writeWhy`), never over a settings file that does not parse. An
  agent's settings are shown, never written (`copyAgent`). A file's save carries the hash it opened. → `skills.mjs`, `agents-library.test.mjs`,
  `skill-files.test.mjs`
* **A `title` is said in the board's box** (`#tip`; a test reads `dataset.tip ?? title`).
* **A header control folds into ··· (`fitHeadPrs`), never away**; `#hmenu`'s rows each have an id, so `.click()`
  works shut. At the notch, all past the title is right of the housing (`layoutNotch`). → `head-menu.mjs`
* **A settings row is `.srow.set`**; a disabled one is `.off` with the reason, never hidden. `data-kw` feeds search, which
  opens a `.sfold`. → `settings-panes.mjs`, `plugin-pane.mjs`

## Hotkeys and the pane

* **A key is a row of `KEYS`**, its codes in `KEYMAPS` (`HOTKEYS` ⌥⌘, `CMDKEYS` ⌘, `CHOICEKEYS` ⌃ and a digit);
  `check-page.mjs` holds them against Keys.swift's. Handlers are `hot…`, in the capture phase, by `e.code`. A
  `dialog[open]` swallows them; a held key is one press. With a place over the chat a key acts on no chat (`overPlace`;
  a new one that opens something there joins `OPENS_IN_CHAT`). → `hotkeys.mjs`
* **What you open has the keys; Esc, or a letter at a diff, gives them back to Claude** (`pane-keys.js`: `focusDrawn`,
  `keysToClaude`). A page that ends loading never takes them; what closes with them calls `keysBack()`. → `pane-keys.mjs`
* **What is opened or pressed is counted by `used(what)`** (`uses.js`), by `USE_WHAT`'s names (the server's: `counted.mjs`): never a path or a query. → `uses.mjs`
* **Right-click menus open on a thing Claude names, never a text box, plain words or a selection**; over a terminal the
  press stops before xterm (`hookWordMenu`). → `{context,word}-menu.mjs`
* **A press on a link goes by `wayOf()`**: beside, ⌘ behind, ⌥ outside (`openPlace`). A path, a commit or a ticket is a
  link only once found (`paths.js`, `namedIn`). → `link-clicks.mjs`, `named-links.mjs`
* **A file is a tab (`openFile`, `file:` keys), and `server/files.mjs` alone says what is shown** (`neverWhy`,
  `coveredWhy`; `reach`: outside the chat's folder, what the chat named or a box offered, `offer`). HTML, PDF or video comes off `server/aside.mjs`, a listener of its own, never the board's origin
  or key. → `files.test.mjs`, `aside.test.mjs`, `file-{tab,aside}.mjs`
* **What stands beside a chat reaches its Claude by `giveToChat` alone** (`chat/give.js`): the text whole, what does not
  show written out (`unseenEach`), typed apart from a draft, never sent. → `give-to-claude.mjs`
* **A block's button, key and ＋ row are one function** (`pressOffer`): a command is typed, never run (what it printed:
  `typed-out.js`); an `answer` runs only the read its label names, its rows under the block (`answers.js`, `over-term.js`).
  → `{block-button,offer-key,typed-out,answers}.mjs`
* **A page's picture and errors reach Claude at a press (`page-give.js`), or while you share its tab**
  (`server/shares.mjs`), never a page you are in as yourself, which the shell refuses too (`mayLook`). →
  `page-{give,share}.mjs`, `shares.test.mjs`, `shell-checks/page-look.mjs`
* **A chat in no folder runs in `<state dir>/no folder`** (`SCRATCH_DIR`), never `$HOME`. → `new-chat-nofolder.mjs`
* **One clone per target folder** (`clones`), made aside and renamed once whole. A missing chat folder is cloned first
  (`cloneFor`), a gone worktree remade (`restoreTree`). → `folders.test.mjs`, `worktrees.test.mjs`
* **In the app the pane is a native view over the chat column. An open dialog lowers it**: `repostPane()` goes beside
  every `showModal()` (`npm run check`). `postPane` posts only what differs.
* **A Slack link opens by `slackOpen` alone**, one Slack tab a chat. **In a drawer the board's plugin in its claude draws
  Slack** (`lib/claude-mod`, `slack/inchat.mjs`: `term.inChat`), or the page over it, on rows found by their
  ground (`laid.mjs`, `slack-cards.js`). → `slack-{side,inchat-real,cards-real}.mjs`
* **A Slack draft, a last word (`lastword.mjs`) or an answer goes by your second press alone**
  (`send.mjs`): its place off the server's record, one call (`may.once`), its end off the tool's answer.
  → `slack-{drafts,last,line}.mjs`
* **A catch-up's row stands on a message Slack's own answer holds** (`checkRows`), never the look's words; nothing
  Slack said is stored, the watch (`slack/watch.mjs`) keeps times alone. → `slack-{catchup,watch}.test.mjs`
* **A plugin page's cookies go to the shell alone** (`pageCookies`), into that page's own store before it loads: never
  a key, storage, a log or an error. → `plugin-page.mjs`, `shell-checks/page-cookies.mjs`
* **What a plugin has over a box, a place's or its tab's (`xPages`)**: a page (`pageIn`), its key never used before; a
  program's picture (`surfaceIn`). A tab a reload brought back starts nothing (`asked`). → `plugin-{page-in,surface}.mjs`
* **The page owns the tabs**: `chat`, `agents`, `file:<path>`, `shell:<id>`, `gh:<url>`, `ghk:<url>` (logged in, a
  store of its own), `ide:<url>`, `new:<n>`, a plugin's `x:<plugin>:<kind>` (`xTabs`); the shell loads a key's URL
  past its first colon. → `pane-tabs.mjs`, `plugin-tabs.mjs`, `plugin-page.mjs`

## The column's halves

* **⌘2 splits the column; on screen a half is a pane.** The first keeps the plain ids (`#ptabs`, `#term`,
  `#termBody`, `#log`); `GEL[g]` is a half's elements, `terms[g]` its xterm. → `split-halves.mjs`
* **A tab lives in exactly one half** (`placeOf(s)` from `keysIn(s, g)`); Claude keeps the first.
* **A closed tab folds as `.ptabgone`, never a `.ptab`.** A zsh closed by × waits `UNDO_CLOSE_MS` (0 in tests), then
  lingers with `exited`: wait on that.
* **⌘⏎ never reaches a drawer**: it would send a draft. → `zoom-key.mjs`
* **A tab's toolbar is `tabBar` (`tab-bar.js`), never its own**; what doesn't fit folds into ···. → `plugin-bar.mjs`
* **A tab has its place from the press** (`openWaiting`), keeps it as its key changes (`tabBecomes`), and comes back by
  ⇧⌘T (`closedTabs`). → `tab-{order,waits,back}.mjs`, `shell-checks/page-loads.mjs`
* **The changes' lines are `changes.files`, drawn in blocks**: ask the lines, never `.dl`; a row is 19 px. One commit
  (`openCommit`) is only read. → `changes-{big,commit}.mjs`
* **A chat's agents are one tab** (`agents`), polled only in sight. What is asked of an agent is typed into its chat's
  Claude, unsent (`agSay`). → `agents-tab.mjs`
* **Per-chat maps** (`tabs`, `splits`, …) are pruned each snapshot, carried over a /clear (`carryChat`), a reload (`keepTabs`)
  and a quit (localStorage, by `forDisk` alone). → `tabs-{reload,kept}.mjs`
* **Git from the page never moves your folder**: the changes tab reads a copy of the index (`indexCopy`); Commit…, Push
  and PR… are typed into a zsh, unrun, on a line of its own (`typeInShell`, `lineBusy`); a PR's diff fetches objects
  alone (`prRange`); only trees the board made (`worktreesMade`) are removed, landed and with nothing in them
  (`treeHolds`), by `removeTree`. → `{changes,worktrees,shell-line}.test.mjs`

### The transcript

* **One `#log`, moved, never copied** (`placeLog()` carries its scroll), **appended to, not rebuilt** (`renderLog`).
  **Fetch and stream are reconciled** (`takeEntries`, `mergeEntries`): only entries past `upto` are taken. `#log` has
  no `scroll-behavior`.
* **Anything appended goes before the presence line and the new-reply pill**; the last message is
  `:scope > .msg:last-of-type`. → `transcript-live.mjs`
* **Nothing in the transcript fetches**: images only from `data:`; DOMPurify (`MD_PURIFY`) strips any
  id, name, class (a code's `language-*` aside), `data-*` and `style`. → `transcript-markup.mjs`
* **`openExternal` opens only `OUT_OK` schemes**; the editor opens `<scheme>://file/<path>:<line>:<col>`, never
  `window.open`. → `chat-links.mjs`, `editors.test.mjs`
* **A scheme a plugin claims is its alone to open** (`CLAIMS`, `openClaimed`; kept by `mdPurify`), never one of
  `SCHEMES_KEPT`. → `plugin-schemes.mjs`

## The drawer

* **A drawer is a holder** (`lib/termhold.mjs`): a detached process owning the PTY and the screen (`holdscreen.mjs`) on
  `<state dir>/terms/<id>.sock` (**< 104 bytes**), adopted at boot (`adoptHolders`). It writes to the PTY by `toPty`
  alone. → `terminals.test.mjs`, `holder.test.mjs`
* **A drawer shows while the chat runs here**; an idle one ends itself (`DRAWER_IDLE_MS`), never while asking or set to
  wake. A resume brings a cron back (`hasWake`); one nothing runs the
  board types (`tendWakes`). → `{idle-drawer,wakes-kept}.test.mjs`
* **The GPU draws the column's terminals (`prefs.termGpu`), never the tiles'**: WebKit keeps 16 WebGL contexts
  (`GPU_MAX`: 8). A resize draws at once. → `term-gpu.mjs`
* **Nothing reaches a screen while it refits**: the holder waits for `refit`'s `done`; the page draws no frame from a
  resize to its repaint (`holdFrames`), a TUI's grid waits (`paintsItself`), what came before `sized` on the old
  one. → `drawer-{repaint,pause,late-lines}.mjs`
* **A half's xterm that stops drawing is put right** (`term-heal.js`). What adds to `refits` takes its own off, or
  leaves what will. → `drawer-stuck.mjs`
* **An xterm is emptied by `emptyScreen` alone**, never `xt.reset()`, and read by `write('', cb)`: it parses later.
  → `drawer-{leftovers,at-end}.mjs`
* **A late answer acts on its own chat**: `syncTerm` draws the open one alone, a command that waits for a shell keeps
  its own's (`typeOnShell`). → `late-answers.mjs`, `typed-elsewhere.mjs`
* **Keys typed while the server is away are kept, typed once** (`term-away.js`), never into a question. →
  `drawer-away.mjs`
* **Drawer geometry**: `minmax(0, 1fr)` on `#term` and `#chat`, `content-box` on `.tbody`. → `drawer-fit.mjs`
* **The chat's foot is one row, one thing in it** (`foot.js`; `footSaid` on the server), kept through the turn it
  begins: a row that comes or goes resizes the drawer. → `chat-foot.mjs`
* **A press on a link in a terminal is the board's alone** (`guardLinks`). The transcript's own links stand on the
  terminal over it (`term-read.js`), a row placed by its words. → `drawer-{hyperlinks,words}.mjs`
* **What the board types is text, never keys** (`typable`, `forClaude`), **never into a dialog** (`typeIn` only while the
  registry says claude waits on nothing). → `typed-text.mjs`
* **A plugin's run is a shell tab of its own** (`spec.run`, `RUN_SH`): its command in the shell's environment, never
  argv; its end said as `ran`; never the chat's zsh (`drawerOf`, `zshsOf`). → `shell-run.test.mjs`, `plugin-run.mjs`
* **`termEnv()` strips `CLAUDECODE` and `CLAUDE_CODE_*`** and keeps `CLAUDE_DIR`;
  `drawerEnv()` drops every name the server reads (`BOARD_ENV`). → `board-env.test.mjs`. Exit 129 in a drawer is its holder ending.
* **A drawer's claude is its own responsible process for privacy prompts** (`lib/disclaim.c`; `DISCLAIM=off`), **run
  from one path whatever its version** (`steadyClaude`): macOS keys a grant by path. → `{disclaim,steady-claude}.test.mjs`
* **Live chats are never written to.** Take-over: `whyNotHere` first, then SIGTERM the
  other, wait, spawn. A message for another chat's resume goes after `--`, never
  logged. → `handoffs.test.mjs`

## Traps

* Ignore unknown transcript lines. Drop `isSidechain`, `isMeta`, `isCompactSummary`,
  `<local-command…>` lines and `<system-reminder>` blocks, reminders first: a prompt can follow one.
* Load-bearing CSS: `#slist > * { flex: none }`; `.card { --repo: initial }`;
  `.card { isolation: isolate }`, as on `#slist` and any new scroller of positioned boxes; `.shead { min-width: 0 }` and
  a fixed `flex-basis` on `.shead h2`.
* **A gradient is the document's first of its id**; from a box not drawn it paints nothing.
* **Every grid row in the chat column is placed by hand** (`#chat`'s, each half's, `#sessions`'): a hidden block slides
  the rest up.
* **Move a running animation by its `currentTime`, never `startTime` alone**: WebKit's compositor misses it.
* **In WebKit, one main-thread animation makes every frame a style pass and a layer walk.** Measure the web
  process (`sample <pid>`).
* **WebKit keeps every `animate()` that has a timeline**: `letGoEnded` cancels each.
  → `animations-let-go.mjs`
* **The small controls' hover ease is an `:is()` of ids**: a `.btn`'s own `transition` needs one too.
* **No toasts.** Alerts are the badge and a system notification; off or gathered (`gather.mjs`), `quiet: true`. → `notifications.mjs`
* **tokens.css's `--frame` and the hex pairs in Window.swift's `buildWindow` change together.** →
  `shell-checks/window-ground.mjs`
* `pkill -f server.mjs` kills the app's too: stop test servers **by port**.
* **`openSession` sets the address before it fetches, and takes only its newest request's answer.**

## Verifying changes

**No UI change works till it is loaded in a real browser** and its pictures looked at.

* **`npm run verify -- "<js>"`** (`--hash`, `--shot`, `URL=`), never `--dump-dom`.
* **What only the app shows is checked in WebKit** (`npm run webkit`): a locked screen stops it. **A change to `mac/Sources/` or the bridge runs `npm run shell`, one to
  motion, the list or the page's structure `npm run perf` (`--against <ref>`), before it lands.**
* **`npm run scenario`** for more than one step (`ctx` is in its head; `--no-retry` is the gate). `ctx.reload()`, never a sleep; a
  rectangle after `ctx.settle()`.
* **A terminal's text is read through `peix.screen(half)`** (`ctx.screen`), never `.xterm-rows`: none on the GPU.
* **Every test server has nothing of this Mac's** (`lib/testserver.mjs`: its own `CLAUDE_DIR` and `STATE_FILE`, a fake
  for every CLI, fast clocks, `movedClock`, `KEY_MODE=enforce`). Use `waitFor`, `srv.post` and `tmpDir()`.
* **Test against the fake claude** (`fake: true`). One on the real `~/.claude` names it as `claudeDir`, only reads, uses
  a stale chat, ends its terminals.
* **Claude Code stops drawing while its terminal reports focus lost** (`launchChrome`'s `focus`). **A re-attach that
  moves the drawer resizes it**: reload, then `openChat`.
* Logs: `~/Library/Logs/peixairada*.log`.
