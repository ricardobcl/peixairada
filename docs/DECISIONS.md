# peixAIrada — decisions

What is still open, what was decided against, and the product rules the user chose that the code and tests don't
make obvious. One bullet each, newest first, dated so `git log --since/--until` finds the commits around it.

The why of a change goes in its commit body, not here. Add a bullet only for something a later session would
otherwise redo, re-propose or "fix". Remove a bullet when it stops being true. `npm run check` keeps this file under
40 000 characters.

The dated log this file replaced (2026-09-19 to 2026-12-07) is in git: `git show fb9590c7:docs/DECISIONS.md`.

The real company, its repos and the people on its PRs go by stand-ins here (`acme`, made-up names), as everywhere in
the repo.

## Open

- (2026-12-14) Unchecked in the app: tab menus over a web page, a drop's words on a page's strip. A server restart in
  a closed zsh's 10 s brings it back.
- (2026-12-14) The README's and guide's clips and stills predate PR steps; their words still say *your move*.
- (2026-12-14) Loops' recipes not built: Ticket to chat, Flake hunter, Notes drift, Weekly digest. Slack's goal loops
  and a review posted unasked ran on fakes alone.
- (2026-12-12) Graphite, the base look since 2026-12-14: saved views are the browser's and unnamed; no launcher
  commands.
- (2026-12-12) The checklist is read from `TodoWrite` lists alone (`noteTodos`), unproven on real data;
  `TaskCreate`/`TaskUpdate` are not read. A server stopped inside a tick's hold leaves that claude running under a done
  chat.
- (2026-12-12) Home's rows have no keys. `docs/shots/home-dark.webp` is the old home.
- (2026-12-13) Agents: which of two same-named files in a folder Claude Code takes, and whether a custom agent named as
  a built-in (`Explore`) replaces it, are undocumented and untried; the page says so. The Agents tab's cost is
  unmeasured (`npm run perf` doesn't open Skills), and it wasn't looked at in the app.
- (2026-12-12) Skills: whether a running chat takes a `skillOverrides` change without a restart is untested; a plugin
  installed through Claude's Bash may want `-y`. The skill editor's typing in WebKit (an input method, dictation) is
  untested; only its layers' fit was checked.
- (2026-12-12) Graphite, the board's tooltip box and Skills were not looked at in the app, nor by `npm run
  perf`. A disabled button keeps the system's tooltip (it gets no pointer events).

- (2026-12-05) Opening a long chat for the first time reads its whole transcript; reading the tail first is still to do.
- (2026-12-03) Token counts by day or project are shown nowhere (`/api/tokens/days` has no page); the week's split by
  product isn't kept over time.
- (2026-12-01) Extra usage: a month's first days fill a sliver of the graph; samples with no reset time form a window
  of their own.
- (2026-12-01) The usage endpoint's own rate limit is unknown and shared with Claude Code; failures are logged to learn
  it.
- (2026-12-01) The usage-tracking switches govern what is stored, not what is shown, and aren't in the launcher's
  toggles.
- (2026-11-30) The board doesn't say when macOS has refused its notifications; Settings could point to System Settings.
- (2026-11-29) Not built: an alert when a usage window turns ahead of pace.
- (2026-11-27) A browser tab reloaded while another process holds port 7331 loads that page, which can read the key
  from the origin's storage. The app is unaffected.
- (2026-11-27) Unchecked in the app: dragging and double-clicking the drawn title row, and macOS's own full screen
  (`npm run shell -- --space` has never run).
- (2026-11-25) Chat pictures: no GIF search (Giphy and Tenor need a key of their own); Tenor page links and videos
  show as links.
- (2026-11-07) The two fixes for the fill taking focus back from a second screen are untested on two screens.
- (2026-11-06) Six lines of public history still name the real company. The rewrite (filter-repo, every commit signed
  again, `.github/rewritten` listing what it replaces) waits until the other boards run the updater that follows
  rewrites.
- (2026-11-05) A drawer resize still shows the old drawing for 30–60 ms.
- (2026-11-04) A background command started before a `/clear` whose shell outlives it has no line in the new
  transcript.
- (2026-11-01) Whether the README's screenshots still show Tiles (gone, its CSS too) is unchecked.
- (2026-11-01) A long lane's "N more" still brings its cards in by enter-and-FLIP; the lane-opening curtain should
  serve it.
- (2026-11-01) A web page's bottom corners are square on the chat sheet; rounding them is the shell's job.
- (2026-10-17) The board chat has no anonymous participants. If wanted: a keyed lane (device keypair, room secret in an
  invite link, signed, encrypted messages on free Nostr relays), or a Cloudflare Durable Object for history and bans.
- (2026-10-15) With the page open for hours, WebKit memory still grows ~6 MB a minute on a busy board; cause unknown.
- (2026-10-14) Left from the whole-board review: xterm's `onBinary` isn't byte-safe; the drawer snapshot lacks DECSCUSR;
  the worktree guard and sweep miss trees deleted by hand and editors open on a tree; ⌘R on a page can reload the wrong
  one; `drawer-switch` and `pr-turn` are flaky under load.
- (2026-10-14) A `Bash(scripts/worktree.sh:*)` allow rule, so worktree cleanup skips the auto-mode classifier, is the
  user's to add.
- (2026-10-13) The app's Restart Server reloads `/`, so it lands on home instead of the open chat.
- (2026-10-13) Branch drift is not reported for a chat resumed after its folder moved, or for an outside move within an
  hour of the chat's own branch command.
- (2026-10-13) Perf: opening a chat restyles the whole board once; something repaints at rest; a perf run's 1.0–1.2 GB
  peak is untraced.
- (2026-10-12) An update does not reinstall the launch agent's plist when `scripts/launchd.sh` changes.
- (2026-10-12) Not picked from the UI/UX review, still open: a motion budget, keyboard-reachable cards, pickers a
  screen reader can use, and type-to-resume.
- (2026-10-11) Orphaned VS Code Web servers from old builds are never cleaned up.
- (2026-10-09) ⌘Z as Claude Code's undo in the drawer. The Edit menu owns ⌘Z, so it would have to ask the board first,
  as it does for ⌘W.
- (2026-10-09) There is no alert when a PR's CI fails.
- (2026-10-09) The Touch ID sudo prompt for keeping the Mac awake with the lid closed has never been tried live.
- (2026-10-08) Usage for money-capped plans has never been checked on a real enterprise seat.
- (2026-10-08) Jira tickets don't title cards and have no "your move".
- (2026-10-03) The menu-bar tuck after a change of desktop hasn't been seen fixing a stuck bar.
- (2026-10-03) A link clicked inside VS Code Web replaces the editor; opening it in a new tab is undecided.
- (2026-10-03) Left from the code review: tint transitions after a chat switch (not measured), an approval older than
  the last twenty reviews is missed, `md()` parses each message three times, and the dark inks are written in four
  places in the CSS.

## Decided against

- (2026-12-14) A fish per chat in the status bar's lane (a trial): it repeated the list, Home's boats and Space.
- (2026-12-14) Dependency tide (a loop opening a draft PR of safe bumps every Monday): Dependabot and Renovate do it,
  and it alone would push on its own. Cloud routines (`/schedule`) on the board: later, read-only, if
  ever they can be read without touching `~/.claude`.
- (2026-12-14) Scenarios several at a time by default: `-j 3` took 7.4 min against 24, but on a busy Mac a scenario
  waiting on the machine fails on the clock. Opt-in; CI's four shards run one at a time each.
- (2026-12-13) Themes beside Graphite: the families (Tokyo Night to Flashbang), the board's own palette, the theme grid,
  your own themes and edits of the board's, and a theme's title bar in the app. Riso (2026-10-09, `docs/studies/`)
  neither.
- (2026-12-12) The overview (⌥⌘A): taken out. Home says what wants you and Space shows every chat; ⌥⌘A is Skills.
- (2026-12-12) A chip on the card and a count on the status bar for what runs behind the turn: the card's light says it.
- (2026-12-12) An inbox filter, and home's facts (version, counts, plan, Mac, theme): home is the inbox, and the status
  bar and About have the facts.
- (2026-12-12) Asking before leaving an unsaved skill edit: it is kept as a draft in this browser.
- (2026-12-12) CodeMirror 6 or Monaco for the skill editor: one needs a bundler, the other is several MB.
- (2026-12-11) A game on the board (Zé, and his walk along All caught up): taken out to keep the board simple.
- (2026-12-07) A per-chat toggle for merged PRs: only chats that pile PRs up need it. Unlinking merged PRs: a
  reviewer's chat would lose its record.
- (2026-12-06) Claude's mark drawn by hand, or in the brand's orange: it is Simple Icons' path, replaced whole, in the
  theme's accent.
- (2026-12-05) Holding the old card until the ✓ finishes drawing: the move redraws the card and the mark with it.
- (2026-12-03) Detecting installed fonts with a canvas: WebKit's canvas sees only system fonts.
- (2026-12-02) Backing off on network errors: a call that never left the Mac costs the endpoint nothing.
- (2026-12-01) `better-sqlite3`: its install script is skipped by the self-update and the app bundle; Node's own
  `node:sqlite` instead.
- (2026-12-01) A pace or reset for extra usage on a guessed month: the endpoint gives none; only documented resets are
  used.
- (2026-11-27) Moving AppKit's own traffic lights: AppKit puts them back after a resize, so the page draws them.
- (2026-11-27) Lint rules `no-use-before-define`, `func-style`, `no-nested-ternary`, `no-implicit-coercion`,
  `consistent-return`, `no-shadow`: hundreds to thousands of hits each.
- (2026-11-27) Release ideas: weekly releases proposed by Claude, notes written as changes land, per-board notes by
  `claude -p`.
- (2026-11-27) `--setting-sources project` for the Slack reader: it drops the user's MCP servers and maybe the Slack
  connector; named servers are denied instead.
- (2026-11-27) `make update` pulling by itself: it would take a tip nobody signed.
- (2026-11-25) ES modules or a build step for the page: a rewrite (imports per part, setters for shared `let`s; on
  2026-12-07 ~2 700 imports, 98 of 101 parts in one cycle, ~440 load-time reads module order could break). The page's
  script is type-checked whole instead.
- (2026-11-25) Write access to the chat repo for every member: anyone could delete others' words; pictures go to a
  private files repo.
- (2026-11-25) Auto-tiling: direction from the chat's split switch (every cut went one way); tidy as a spiral; an 80×15
  minimum (refuses the second terminal on a laptop).
- (2026-11-24) Waking a snooze on any activity: it wakes only at its time or on what it waits for.
- (2026-11-24) Pinned extras: a drag grip, a tick that removes the chat, timed focus, macOS Focus filters (the swiftc
  build can't make App Intents metadata), typed snooze times.
- (2026-11-24) Question answers as chips on a Space node: long questions don't fit and similar answers can't be told
  apart.
- (2026-11-23) Making the app the macOS privacy-responsible process for drawers: it isn't in any drawer's process
  chain.
- (2026-11-06) Passing a handoff prompt by file: the first words would be `@<path>`, and typing it after start races
  the TUI.
- (2026-11-04) Esc clearing the project filter: keys are usually in the drawer, where Esc interrupts Claude.
- (2026-11-03) Turning PRs found in transcripts into chips: polling them would un-tick long-done chats.
- (2026-11-01) In the fill, moving the header out of the menu bar's strip (the strip is the point of the fill), or
  keeping the bar's auto-hide (it still covers the row at every touch).
- (2026-10-31) Merging chats through a `claude -p` summary or a headless fork: costs tokens on a cold cache, while the
  transcripts' recap is free.
- (2026-10-31) Folding a chat by dragging one card onto another: cards have no drag, and one would fight the list's
  slides and clicks.
- (2026-10-31) Branching a chat into a new worktree: it needs a branch name and base, and the chat's uncommitted work
  would not follow.
- (2026-10-31) Posting straight to a chat's socket: the frame is undocumented and signing needs the chat's key.
- (2026-10-31) A dot for a row's project (reads as a state light); system blue for the open row (says nothing of the
  chat).
- (2026-10-30) Animating loops through custom properties, conic gradients, `background-position` or `box-shadow`:
  WebKit repaints them on the main thread every frame.
- (2026-10-28) Notes in `.claude/rules/`: the global gitignore drops `.claude`, so nobody else would get them.
- (2026-10-27) Reading whole transcripts at boot to find each chat's PRs: 2.3 GB in all.
- (2026-10-21) A hook bumping the version per commit: parallel sessions and cherry-picks would clash, amends bump twice.
- (2026-10-18) Organizations you only belong to as chat places: an employer's org is no place for your chat.
- (2026-10-17) Board chat on a git branch (write access is per repo, history public forever); true P2P (no history);
  hosted pub/sub (vendor key in a public repo).
- (2026-10-17) Auto-opening the timeline with a chat: it moves the panes; opens are for the transcript.
- (2026-10-16) Chat tabs in localStorage: it would restore tabs over native views that are gone, and every browser tab
  would share it.
- (2026-10-16) ⌥⌘G cycling PR tabs: it breaks the "same key again" rule.
- (2026-10-16) The board's key as a cookie: cookies are per host, not per port, so every local server would get it.
- (2026-10-15) A force update or rebase over local work: discarding work is the user's command, never the board's
  click.
- (2026-10-14) A real full-screen Space beside the notch: system full screen stops below the housing, and a private-API
  Space gets no Mission Control tile and needs SIP off.
- (2026-10-14) Bringing back the removed switches (simple colours, exact project colours, auto-resume countdown, edge
  light, live-tile stack): cut as experimental.
- (2026-10-14) Symlinking node_modules into in-repo worktrees: unneeded, and the classifier blocks removing it.
- (2026-10-13) A perf skill: the procedure lives in the script's flags and CLAUDE.md; a skill would be one more copy.
- (2026-10-13) Swapping done cards' saturate filter for colours (no measured gain); `content-visibility` on resting
  cards (chat opens ~10% slower).
- (2026-10-13) Zed inside the board (native app, no web build); installing it by its install.sh (a network script in
  the board's process).
- (2026-10-12) "Your move" and "New replies" as lanes: they are filters; the main view stays ordered by state, then last
  update.
- (2026-10-12) Sticky day labels: the list's top pill and slides would have to learn about them.
- (2026-10-12) Centring the conversation: bubbles stay right and Claude's words left. Prose is capped at 80ch instead.
- (2026-10-12) CSS `zoom` for text size: rectangles read back as CSS would be scaled twice. The app's page zoom is used.
- (2026-10-12) Answer buttons on a question's notification: the transcript only has the choices once answered.
- (2026-10-11) The live-notch animation: it added nothing and clashed with the floating header.
- (2026-10-11) A pixel dissolve at the header's project/title separator: the user picked a smooth fade.
- (2026-10-11) Keeping a new chat's drawer always below the floating header: it wastes the rows the floating header
  frees.
- (2026-10-11) Having the fish follow the pointer: steering would take the swim off the compositor.
- (2026-10-11) A PR-wide mute for "done for good": it would silence chats where the review is still going on.
- (2026-10-11) Telling a rebase-only force-push from a real change: it costs a call per PR per push.
- (2026-10-10) A repo snapshot at each prompt for "this turn" diffs: `git stash create` writes objects into the user's
  repo.
- (2026-10-10) Interactive tiles: resizing the PTY makes Claude Code repaint on every promotion.
- (2026-10-10) ⌥⌘/ for the keys sheet: on a Portuguese layout that key types `-`.
- (2026-10-09) A brightness threshold for lifting dark project colours: it switches looks at an arbitrary line. OKLCH
  lightness is clamped instead.
- (2026-10-09) Sticky lane heads: they fought the list's top pill and the timeline.
- (2026-10-09) Naming the failing CI check: the PR's page is a click away.
- (2026-10-08) Bundled fonts: the system font reads as well.
- (2026-10-08) A sub-agent list under a card: a tooltip is enough.
- (2026-10-08) A per-chat diff count on the poll: it would run git per folder on every poll.
- (2026-10-07) A reply box under an ended chat: it read as if the chat could still answer.
- (2026-10-03) A re-sync protocol between the page's terminal and the holder's after a resize: tried, and not needed
  once the line drift was fixed at its root.
- (2026-10-01) Named projects, pins and hidden projects in the config file: gestures make them, so they stay state.
- (2026-09-29) An "open in VS Code" desktop action: the user had it removed.
- (2026-09-28) Settings for code folding, date format, the port, the ⌥⌘ keys, the idle-drawer timeout and the shell:
  the user removed them or didn't want them.
- (2026-09-28) GitHub's notifications API as the PR trigger: it doesn't cover pushes.
- (2026-09-28) A first review request as "your move": the board's chats are ones you already worked in.
- (2026-09-25) A date axis for the timeline: the list is grouped by state first, so one date could sit in two places.
- (2026-09-21) Cloning with git instead of gh: gh already talks to GitHub for PRs, knows the account's protocol, and
  says plainly when a repo does not exist.
- (2026-09-21) A match count in a page's ⌘F find bar: WebKit only reports whether there is a match, and counting
  with injected JavaScript would fight GitHub's CSP. A miss turns the field red instead.
- (2026-09-21) ⌥⌘O as one flat list of oracle chats: the user picked environment first, then that environment's chats.
- (2026-09-21) Knowing a chat's environment only while its drawer runs: a stored record, because a cluster is what an
  oracle chat is about long after its drawer has gone.
- (2026-09-20) tmux to keep drawer chats alive across server restarts: its prefix key, status bar, smallest-client
  resizing and TMUX quirks get in Claude Code's way. A small holder process per drawer does the job.
- (2026-09-20) Rewriting a folder's `.vscode/settings.json` as JSON to set its Peacock colour: comments and formatting
  would be lost, so the board edits the JSONC as text.
- (2026-09-20) Computing Peacock's `workbench.colorCustomizations` on the board's side: Peacock does it when the colour
  changes.
- (2026-09-20) One web view per chat: several chats in one folder would each load a whole editor workbench, so
  views are kept per page.
- (2026-09-20) Finding node at launch through an interactive login shell: it kept breaking. The app ships the node that
  ran `npm install`, which also matches node-pty's ABI.
- (2026-09-20) Making VS Code's tab follow a chat the board took over: the extension only watches
  `~/.claude/sessions/`. The dead tab is an accepted cost of the takeover.
- (2026-09-20) Emoji for card glyphs: at small sizes they bring their own colours and weight. Glyphs are inline SVG in
  `currentColor`.
- (2026-09-19) Rewriting the app in Go or Rust: Node reads Claude Code's files and drives a PTY well; a rewrite would
  redo the transcript parser for nothing.
- (2026-09-19) Chatting through the Agent SDK instead of the real `claude` in a PTY: the TUI gives permission prompts,
  plan mode, slash commands and questions for free.
- (2026-09-19) Attaching to a live session through its own socket: it cannot answer a pending permission prompt, the
  only reason to want it, and its message format is undocumented.
- (2026-09-19) Hooks in `~/.claude/settings.json` to surface permission prompts: the board writes nothing under
  `~/.claude`.
- (2026-09-19) Signing the app for distribution: it is signed for this Mac only.

## Standing decisions

- (2026-12-21) ⌘F has one box and one word for the whole board, and searches where the keys are. A chat and a terminal
  are read from the end: the newest match first, ⏎ to an older one. A chat Claude runs in here is searched in its
  transcript, the tab turned to it while the box is open: a full-screen terminal holds one screen of the talk, and
  Claude Code's own search is in it already (⌃O, then /). Opening a chat takes ⌘F to that chat, its card clicked or not.
- (2026-12-19) A workplace's tools are a plugin in a repo of its own. Settings installs, updates or takes one back
  only on a yes in the Mac's dialog; no sandbox, said each time. Hooks, slots and places are for plugins.
- (2026-12-18) Beside a card's project, words with no box, each a card part: a launcher's first word, a worktree's
  mark, the agent, a mute, a message. A tie to another chat has no word on the card (its menu, ···, rows).
- (2026-12-18) A card draws four PR squares at most, then +N, and numbers only a lone PR its line doesn't name. A
  merged or closed PR leaves them a day after GitHub's last update (2026-12-07); a chat keeps its newest.
- (2026-12-17) A new reply marks the card's edge, never its glyph: a pip on the pie was too small to read.
- (2026-12-16) Pinned is a filter, never a section of the list: one order for the list, its lanes'. A pinned chat leads
  its lane in your order (2026-12-17), its pin filled over its glyph, no line under the run (tried); the list bar's pin,
  ⌥⌘U and + Filter's *Pinned only* show the pinned alone, in your order, holding nothing. Picked over a section under
  the live lanes, whose cards moved twice a turn. Its head reads as a lane's, its rows show no number.
- (2026-12-16) The rail's fish is Home, not About, and has no dot.
- (2026-12-15) Home's sea is the hour's at the time zone's city: dawn, day, dusk or night (the real moon, boats and
  buoys lit). It changes only as home comes back, never in view. No switch.
- (2026-12-14) The app's icon is the rail's fish, filled, on terracotta; unseen on macOS 13 to 26. Coral on graphite
  sat too near Claude's.
- (2026-12-14) Fixed controls stand in the chat header's row, alike in every state: ＋ (every kind of tab) while one
  pane, the layout (a picture of each), ✓ Done (*Bring back* when done, greyed at work; no key), ···, and the
  properties' switch (⌥⌘F; over the chat when narrow). ··· holds the rest in three groups, its toggles verbs; the
  settings are the rail's. This reverses 2026-09-24.
- (2026-12-14) A piece of the chat column is a pane, however many, each with its strip; split makes one, side by side or
  stacked. Tile is Auto-tiling's word alone, zoom text size's: a pane fills the column. A closed zsh can come back for
  10 s; a tab's edge drop splits only after a hold, and can be turned off.
- (2026-12-14) Space is experimental and says so: its switch is on the rail, over the list's, marked by a flask and in
  its name; Settings › Space's switch and ⌥⌘X stay.
- (2026-12-14) The people on the chats' PRs are faces in the status bar, folded behind GitHub's mark at first, beside +
  Filter's rows. They are the list's, as its bar is: a face narrows the list alone, and they are away while Space,
  Skills or Loops has its place.
- (2026-12-14) Loops on a clock: a run is a card only when it needs you; one the Mac slept through runs once, late;
  only you write a loop; two failures in a row tell you once and hold it. The three that cost no tokens start off.
  Runs a day are each loop's, Settings' or its own (2026-12-16).
- (2026-12-14) Loops with a goal: never merge; nothing posted, sent or pushed unasked but a clean environment rebase,
  a nudge you approved and a review you let post (2026-12-16); one chat a PR through every round; drafts and your own
  PRs passed by; no card, a row a loop.
- (2026-12-14) A PR lives on one chat, its home: the one that opened it, is on its branch or acted on it (a push, a
  review, a checkout); one you named in a prompt works there only while no other chat owns it. Its move un-ticks,
  raises and alerts the home alone, and a chat that only names it wears a hollow square. A PR nobody owns stays with
  the chat that said it last, or nothing on the board would say its move. *Make this chat its home* overrides all.
- (2026-12-14) A PR has one next step, the first that holds of reply · fix · review · merge · wait · draft · done,
  said the same on every surface. An approval is no move: it neither alerts nor brings a ticked chat back; approved
  and green the PR is *merge*, red it is *fix*. Fix is for a PR that is no draft. The board says a PR is ready; it
  never merges one.
- (2026-12-14) A chat's PRs are listed in the properties, a section a step, a stack one block where its lowest layer
  with work for you sits; the header's PR count shows them there, or unfolds the rows under the header with the
  properties put away or out of room. Past eight PRs the header counts by step
  and draws no square. A card says the most pressing PR in its step's word and counts the rest; the line of a reply
  or a review opens the timeline at the move, as *your move* did, a fix's or a merge's the properties at that step.
  *Merge…* types `gh pr merge` into the chat's zsh and runs nothing.
- (2026-12-14) Home lists every PR that needs you under its home chat, one row a chat, by step; a fix counts while
  Claude is not at work in that chat. PRs ready to merge are rows of their own after them, a ticked chat's too: said
  there and on the card, in no badge and no count of what wants you.
- (2026-12-14) The timeline shows by default the PRs that need you or are in a round, and the ones this chat acted
  on while they are open; one merged or closed is quiet. Two or more quiet PRs are one chip, a menu of links (Scope ▾
  still puts one in). A stack is one lane, named base to top. A PR is named with its repo wherever a chat's PRs span
  several — but on the card's own line, which is narrow and sits by squares grouped by repo — and its hue comes from
  its number then its repo, so api#12 and sdk#12 differ. The foot is a line a step.
- (2026-12-14) ⌥⌘Y is PRs, a place on the rail while a chat holds an open PR of yours: every PR the chats hold that
  you wrote, reviewed or are asked to review, once each on its home chat, where the chats are listed — lanes by step,
  Drafts and the ones done in the last day folded, a stack one block in the lane of its lowest layer with work for
  you. Only the list gives its place: the chat's column stays the chat's. A row opens its home chat with the PR on a
  tab beside it. It lists what the chats hold, not what GitHub has: a PR no chat names is not on it.
- (2026-12-14) Haiku's second opinion is off until Settings › PRs switches it on. It is asked only where the rules
  cannot tell: a PR you named in a chat that did nothing to it, while another chat owns it. Once per chat and PR, it
  reads what named the PR (`prs/opinion.mjs` says what) and says *works* or *reference*. *Works* makes the PR one of the chat's own; it moves no home, so no
  alert changes hands on a model's say. The square's card says whose reading it is, and Undo keeps the rules' own.
- (2026-12-14) Who wrote last in a review thread is asked in a look of its own, only for a PR of yours with threads
  open that GitHub updated since: ten points for twenty PRs, where the rest of a look costs one.
- (2026-12-14) A chat is titled by its own PR while it has one or two; with three or more of its own it keeps its own
  title (yours, Claude's).
- (2026-12-14) A reply of Claude's naming three PRs the chat never touched is a listing: heard, on no card. A list you
  paste is yours.
- (2026-12-14) A chat's pin and its project's sit together, worded alike: *Pin this chat* and its moves, then *Pin
  project <name>*, in the card's menu, the properties and the launcher.
- (2026-12-14) The properties say whether a chat is pinned, and where, in a row of its own whose menu is the card's pin
  rows; the Status menu has no pin.
- (2026-12-13) A drawer whose GPU context is lost for good is drawn as text and tried on the GPU again by its next attach
  from 30 s on, twice a terminal at most; never at once, since a context WebKit's limit took would take another's and
  three GPU crashes in 30 s end the web process. Every loss is a line in the server's log, given back or not. A crash of
  WebKit's GPU process is met by WebKit: the contexts came back within 100 ms, the board not reloaded.
- (2026-12-13) The drawers are drawn on the GPU at first (`termGpu`), and turned on once on a board saved before
  (`gpuOn`), which held it off whether turned or not; after that the switch is the user's. Scenarios run as text unless
  `TERM_GPU=1`, the harness naming the renderer either way.
- (2026-12-13) Agents live in Skills, a tab beside its skills, with no key and no rail glyph of their own. The board
  never writes an agent setting: an off switch (an `Agent(name)` deny rule) and a folder's default `agent` are shown,
  and changed by hand or by a chat.
- (2026-12-13) Under `~/.claude` the board writes only your own skills (`~/.claude/skills/<name>/`) and agents
  (`~/.claude/agents/`): never `synced/` (claude.ai's sync rewrites it), a plugin's or an old command, and never a
  settings file there. A move or copy home and a plugin install are a chat you watch.
- (2026-12-14) What the list's bar holds, its project and its person, narrows the list alone: Space shows every chat,
  as it shows no project or person to let go of, and its own `#project` chip narrows it. A project picked in Space
  leaves it for the list, as a filter does.
- (2026-12-12) A skill is edited in a text field over a coloured copy, not a code editor, so undo, input methods and
  dictation are the browser's own. A save never goes over a change made since it was opened; untouched, the editor
  takes the new text.
- (2026-12-12) "Wants you" has one meaning (`wantsWhy`): asking, your move, back, a new reply; never a muted, done or
  hidden chat.
- (2026-12-12) A tick that can be taken back holds its side effects on the server until the hold ends.
- (2026-12-12) Every `title` is said in the board's own box, not the system's tooltip.
- (2026-12-10) A chat folded into another, or merged into a new one, is done for good, its PRs forgotten: its work goes
  on in the other, and a move on one of them brought the old chat back. A merged chat at work stays as it is.
- (2026-12-10) ⌘D / ⇧⌘D split as iTerm's whatever Auto-tiling says, and the chat's ⌥⌘ arrows walk its panes from then
  on (split by a tab or ⌘2: the list). VS Code Web keeps them.
- (2026-12-05) Ticking the last chat to do goes home. Home with nothing to do opens the first chat that wants you,
  never in Space, under a search, behind a dialog, while typing, or with the window hidden.
- (2026-12-03) At least two minutes between usage polls: every board shares Claude Code's endpoint.
- (2026-12-14) Every plan's usage windows are status-bar meters, each named (5h, week, Fable, spend); no glyph.
- (2026-12-03) A settings row that depends on another is greyed with its reason, never hidden.
- (2026-12-01) No migration code or backward compatibility for a feature that hasn't shipped; main must still not
  break.
- (2026-12-01) Usage tracking: every kind off by default; turning one off deletes what it kept, asking first; turning
  one on backfills. A stored chat name is never the prompt.
- (2026-12-01) The database holds what the board learns over time; decisions stay in `state.json`, setup in
  `config.json`, files people read and edit.
- (2026-11-30) If macOS refuses notifications, the app posts none; the Dock badge still shows.
- (2026-11-29) Usage: nothing is estimated (no projections, weighted tokens, per-chat share or dollars); only what the
  endpoint says.
- (2026-11-29) Cards show output tokens only; the panel shows all four (cache reads are ~98% of tokens).
- (2026-11-27) Updates follow Releases by default; a release is a minor bump with notes for users, cut only when the
  user asks.
- (2026-11-25) A server behind its checkout is reported with a Restart button, never restarted by itself.
- (2026-11-25) Menu bar: chats asking, Show Board, Quit.
- (2026-11-25) Auto-tiling is off by default, tiles only zsh and vim, splits by the pane's shape, follows i3 for focus
  and moves, and takes VS Code Web's ⌥⌘⇧←→ and ⌃⌥⌘T only in a chat with pane keys.
- (2026-11-24) In Space a tick never moves to another chat; Space and the list are never shown together.
- (2026-11-24) The board types only into its own drawers, never another terminal.
- (2026-11-23) The board opens no browser window of its own; the lunch reader never logs in to Instagram.
- (2026-11-07) The app comes forward only when told: launch, Dock, menu bar, a notification, a drop.
- (2026-11-06) The self-update takes only tips signed by a key in `.github/allowed_signers`, with `--ignore-scripts`,
  exact versions and npm's seven-day cooldown.
- (2026-11-04) Delete keeps the transcript. ⌥ on a card's done button means delete.
- (2026-11-02) Mute silences everything, questions too, until unmuted; a word doesn't end it; `/clear` starts unmuted.
- (2026-11-02) Only your own word scrolls the list to the moved card. A card dropped on another always asks before
  folding.
- (2026-11-01) The sidebar is the only layout, in the base rules since 2026-12-14 (no attribute names it); Ring is
  gone: a row's state is its glyph, a monitor's the one light round a row.
- (2026-12-13) Your colours are an accent and a ground, each for both halves: the accent fitted to read in each, the
  ground a tint (its hue, a share of its chroma) at each ground's own lightness, so neither half's contrast moves. In
  the setup (`colors`), so the app and every browser agree; the app's first frame is Graphite's ground until the page
  paints, as nothing tells the shell.
- (2026-12-13) One look, Graphite, with a dark and a light half; Appearance (Auto/Dark/Light) picks the half. The
  chat is framed: the frame changes colour, never the window's shape.
- (2026-11-01) Hover shows one thing at a time: a PR square shows its PR card; the chat's popover waits for the pointer
  to rest.
- (2026-11-01) In the fill the menu bar stays hidden on every screen until a 1 s hold at the top edge.
- (2026-10-31) The board writes nothing under `~/.claude`, reads no session key, and never writes to a chat that is
  live elsewhere, so one transcript never has two writers: a stale chat is resumed instead. It types only what you
  wrote or a handoff you saw, and drives chats only through Claude.
- (2026-10-31) A fold types the handoff unsent. A message from another chat never counts as your word.
- (2026-10-30) The board fetches nothing at runtime, and no photo of a real person goes in the repo.
- (2026-10-21) Links open in the system browser unless their site is on the in-board list (github.com by default).
- (2026-10-21) Editors: in-app VS Code Web or vim; external VS Code or Zed. Closing vim asks it to quit, never kills
  it.
- (2026-10-19) Resuming a chat whose worktree is gone recreates the worktree.
- (2026-10-18) The board chat is one unnamed room; the code names no org or person; only the owner manages members;
  others' words never reach a drawer or Claude.
- (2026-10-18) Lunch reads Instagram stories without registering a view.
- (2026-10-16) Settings rows are one short line with no tooltips. The README is install plus the main flow, one clip
  per feature.
- (2026-10-16) Launchers run only in folders Claude Code trusts. Off loopback the board's key crosses the LAN in clear,
  and that is accepted.
- (2026-12-11) A chat's own icon and colour live in the state file by its id, so a /clear starts with none. Its colour
  beats Claude Code's /color, which beats its project's, wherever the chat itself is painted. No icon is kept on
  purpose and beats a title's emoji and Icons from titles (off by default). The icons a title calls for come from a
  table of work words: emojilib's keywords guessed wrong half the time. A card's right-click keeps its menu, with Icon
  and colour… in it. An icon can be a GitHub face (2026-12-14): `@login` in words.
- (2026-10-15) A project's colour lives only in the setup file.
- (2026-10-15) A poll missing a PR event takes nothing back, because GitHub can answer stale.
- (2026-10-13) The board never switches a shared checkout's branch and never force-removes a worktree. PR worktrees
  live inside the repo under `.claude/worktrees`. Nothing is installed in them automatically.
- (2026-10-13) In the fill, the red light quits the app. No key closes the chat's own tab.
- (2026-10-13) Auto-update is off by default and only fast-forwards; new commits are still announced.
- (2026-10-12) Ready means a last word from today or the three days before. Older chats are Idle. Idle and Done start
  folded. A clauding chat stays Clauding whatever its PRs say.
- (2026-10-12) Compact cards are the default. Large cards for the lanes that want you is an option, off by default.
- (2026-10-12) Each state has one word across the UI: "asking you", "your move" (PRs only), "watching", "Overview". UI
  text is English.
- (2026-10-12) The Dock badge and the menu-bar count are one number: chats asking you plus chats with a new reply.
- (2026-10-12) Every right-click action can also be reached through the launcher.
- (2026-10-11) The accent colour means the board is calling you. Tabs and panes wear the chat's colour, never the
  accent.
- (2026-10-11) The status bar shows only what may want you: since 2026-12-14 on its left (the red asking count, a
  click its list, no Next; one quiet chip), the machine on its right (awake one cup of three). Red is the count's and
  a meter's past 90 %; a fault amber with a !. Narrow it gives way in order (lane, words, figures, tags, faces), never
  the count or the 24-hour clock.
- (2026-10-11) A search shows matches in folded lanes too. An active filter is always visible.
- (2026-10-11) Cards show no +n counts. Only the open card and clauding cards get a coloured edge.
- (2026-10-11) A PR taken off a chat comes back only when the user names it. "Done for good" is per chat.
- (2026-10-11) Motion means something is running or just changed. A move made with a key is instant. One-off animations
  stay under 300 ms, and each animation has a reduced-motion rule. The status-bar fish always moves.
- (2026-10-11) There are no toasts. Sounds are off by default.
- (2026-10-11) The board never ends processes it didn't start, except a ticked chat's claude. Every new call that
  leaves the Mac goes in the README's list, with a way to turn it off.
- (2026-10-10) The board runs nothing that leaves the Mac for you. Commit, Push and PR type their command and leave ⏎
  to you. Git runs in a chat's folder only when you ask.
- (2026-10-09) CI status shows only in the chat header.
- (2026-10-09) A black project's card stays black, with grey lines.
- (2026-10-08) The Jira token never reaches the page.
- (2026-10-01) Setup lives in `~/.config/peixairada/config.json`. Usage state stays in Application Support.
- (2026-10-01) README screenshots come from a made-up board, never real chats.
- (2026-09-29) Controls use fills, not grey borders.
- (2026-09-27) Cards sort by the last word from either side. A tool call doesn't count; a PR coming round to you does.
- (2026-09-27) Idle drawers are ended after 24 h.
- (2026-09-27) ⌥⌘ chords act on the chat and are taken from a web page. Plain ⌘ acts on the panes. Keys are matched by
  key code.
- (2026-09-26) Cards are square.
- (2026-09-22) A split is the chat's, not the board's; only the divider's place is a preference.
- (2026-09-22) A "dialog open" wait (such as `/model`) doesn't count as asking you.
- (2026-09-22) Hiding a project never hides its chats.
- (2026-09-20) A chat is done only when the user ticks it. A chat with no live process is still ready: it resumes on
  the first write. Ticking done ends the chat's claude processes.
- (2026-09-20) The board can take over any live chat that is not in a drawer, VS Code chats included; the dead tab in
  VS Code is accepted, with a warning.
- (2026-09-20) A chat's PR rows under the header and the `#n` chips on its card both stay: you scan the card and read
  the header.
