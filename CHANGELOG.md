# Changelog

What each release of peixAIrada brought, newest first. A board on *Releases* (Settings › Updates & access › Follow, the
default) takes the newest one and shows its notes; *Every commit* follows main.

## 1.0 — 31 December 2026

The board looks different, four keys do something else, and it now does a few things by itself. **Changed** says what moved, what runs without you and how to turn it off. The biggest additions are chats that keep going, and places for your PRs and your skills. What is still being tried out is off unless you had used it, in Settings › Experimental.

### Changed

- **One look, dark or light.** The themes are gone for good, the ones you made too. Settings › Appearance picks Auto, Dark or Light, and has your own colours in *Accent* and *Ground*. The app's icon is new, with three others to pick.
- **Four keys changed.** ⌥⌘Y was the themes and is PRs. ⌥⌘A was the overview and is Skills. ⌥⌘Z was the game and shows the chats that keep going. ⌥⌘F filtered the list and now shows or hides the open chat's properties; ⌘F does the finding. The overview and the game are gone. ⇧⌘C is new, for a chat's changes, since macOS keeps ⌥⌘D for the Dock. `?` lists every key.
- **A new layout.** A rail on the left has Home, your chats, PRs, Skills, the chats that keep going and Find, with the launcher and the settings at its foot. **+ Filter**, how cards are drawn and a new chat are over the list, where **Save view** keeps a filter as a button on the rail. The open chat's properties are a column on the right.
- **A reply cut off by sleep or a lost connection goes on** once you and the network are back: the board types *continue*, after a ten-second countdown at the chat's foot. Settings › Loops › *Goes on by itself* turns it off.
- **A reminder outlives its Claude.** When a chat set itself a reminder or a schedule and its Claude has ended since, the board opens the chat at that time and types it. One set before this update runs only if you say so, at the chat's foot. Tick the chat done to drop its reminders, or hold them all with Settings › Loops › *Pause every loop*.
- **The fish in the status bar has a box.** Click it for the chats and reviews that wait on you. By itself it says who has waited for your review, and which chat asked while you were away. None of that uses your Claude plan.
- **A click on a link opens it beside the chat**, a file too, which used to open in your editor. ⌘-click opens it on a tab behind, ⌥-click in your editor or browser. Other sites still go where Settings › General › Links says.
- **PRs say what they need.** A square's colour is now the PR's next step, and a card shows four at most. A merged or closed PR leaves the card after a day, unless Settings › Chat list says otherwise. A PR calls you on one chat, the one that works on it, and an approval alone no longer calls you.
- **Pinned chats no longer have a section.** Each is at the top of its own lane, in your order. ⌥⌘U still shows them alone, and no longer hushes the rest.
- **Cards**: a chat at work has a turning mark instead of the ring, and a new reply is a bar on the card's left edge.
- **Home** (⌥⌘0) says what wants you and why. Ticking the last chat takes you there. A tick or a delete can be undone for four seconds.
- **The status bar** has what waits on you on the left and the Mac on the right, with a meter for each of your plan's windows. A goat counts Ronaldo's goals to 1,000, read from Wikipedia: right-click the bar to hide it.
- **Terminals are drawn on the GPU**, which is lighter while Claude writes. If a font's icons go blank, turn off Settings › Terminal › *Draw on the GPU*.
- **Each Claude the board starts gets a small plugin and a hook of the board's**, for that run alone. They draw the board's cards and questions in the chat, and refuse what a chat may not do by itself. Nothing is written to your Claude Code settings.

### New

- **Chats that keep going.** Say *keep reviewing all open PRs in widgets*, or press **Keep going** in the header's menu, and the chat goes on till you stop it. It wakes when a PR moves, catches up after the Mac slept, and spends nothing in between. Two lines at its foot say what it keeps at and what it may do by itself, with **Stop** beside them. It asks before it posts, unless your words or what it already did alone say more, and a merge by its Claude is refused.
- **PRs** (⌥⌘Y) lists every open PR on GitHub that waits on you, with a chat on it or none, by what to do (reply, fix, review or merge) or by who has waited longest. Answer, approve, run failed checks again or merge right there, or have Claude write a review, or a fix for a PR of yours. Nothing goes to GitHub until you press. If your folders name their GitHub owners (Settings › Projects), it keeps to those. Settings › PRs can have Claude read each PR before you open it (off at first).
- **Skills** (⌥⌘A) shows every skill and agent your chats can reach, which chats used it and what it costs in their context. Turn a skill off for one project, edit yours on its page, or have a chat write a new one.
- **Slack** (Settings › Slack, off at first): a thread Claude reads and a message it drafts are cards in its chat, and a draft goes out as you, at your second press. Home sums up what's new when you ask. It all goes through your Claude's own Slack connector.
- **Loops** (Settings › Loops) run on a clock while no chat does: a brief on weekday mornings, a Friday sweep of old worktrees, a command, or one you describe in your own words. Each is off until you start it, never merges, and asks before it posts, sends or pushes unless you tell it not to. Home may offer you one for something you keep typing by hand.
- **Always…**, beside a yes to a review, an approval or a push, lets that kind go without asking from then on. Each one waits a few minutes over the list first, where **Stop** takes the yes back. Merges and Slack messages always ask.
- **⌘F searches where you are**: the list, a chat, a shell, the changes or a page. **⇧⌘F searches every chat**, done ones too. For that the board keeps an index of what was said, on this Mac, and needs Node 22.16, or 24 and later. Settings › General › *Search every chat* turns it off and deletes it.
- **Files open beside the chat.** A path Claude names is a link, and so are commits and Jira tickets. A file's tab follows what Claude writes and marks what changed since your last word. Select some lines, and *Give to Claude* puts them in its prompt. A right-click on any of these has more.
- **Tabs and panes**: ＋ in a chat's header lists all it can open, and a new tab's box takes a file, a port, a PR, a ticket or an address. Drag a tab to a pane's edge to split it. ⇧⌘⏎ makes a pane fill the column, and ⇧⌘T brings back a closed tab. The app keeps them all when you quit it.
- **Answer everything in one go**: a button on Home takes you through every question that waits on you, the longest wait first. A reply that ends on a yes-or-no question has a **Yes** under the chat, and on its notification.
- **Paste a PR's or a Slack thread's link on the list** (⌘V), and it goes to the chat that has it, or to a new one in the right folder, with the words you set in Settings › Loops. You have ten seconds to undo it.
- **A chat's links are listed in its properties**, by type: artifacts, files, GitHub, documents and web pages, the last named first. A row's ⋯ has *Where it was said*, which goes to that message however far up.
- **Sub-agents have a tab** (⇧⌘A): what each was asked, what it did and what it reported, a workflow's by phase. From there you can tell one something, stop it, or make it a chat.
- **A chat that waits on somebody can look again by itself** (off at first): when its PR moves, the board types *check again* into it, and you hear of it only if there is something to decide. Each look uses your plan, 40 a day at most. The switch is at the chat's foot, and Settings › Loops › *Looks again by itself* is for all of them.
- **A chat past 200k tokens** offers to compact itself, or to have its PR reviewed by a sub-agent that starts fresh.
- **A chat can have an icon and a colour of its own**: click the mark before its title, or right-click its card.
- **Fewer banners**: Settings › General › *Gather what asks nothing* (off at first) puts replies that only report into one, a quarter of an hour after the first. Questions still ring at once.
- **What 1.x keeps** is in the guide: the settings, the plugin hooks and the saved data that stay as they are through every 1.x.
- **Your board's files are looked after**: a new version first keeps a copy of what the last one left, and one that can't be read is never written over. From now on an update is also tried on a copy first.
- **The board says when it can't see**: GitHub not read, macOS refusing its notifications, a login that ran out, a tool or a plugin that is missing, each with what to do.
- **Plugins** (Settings › Plugins) add tools of your own to the board, from a GitHub repo or a folder. One can lend Claude a tool, such as a database to read, whose answer you see first, or have kubectl ask you before it changes production. A plugin runs as you, so the Mac asks before one is installed.

### Experimental, off at first

Each has a switch in Settings › Experimental, on already if your board had used it. They may change, or go.

- **Goals**, for work too large for one chat. Say *make this a goal* and Claude lays it out in parts, each a chat of its own on a branch of its own. Nothing starts until you press **Start**; then two work at a time, and a part is over once its PRs are merged. If one stops on your plan's limit, the rest wait for it to be back. One card and one sheet show how much is done and whose move it is. Each part costs a whole chat's worth of your plan. Needs Claude Code 2.1.358 or later.
- **The fish answers questions** about your chats, your PRs or a setting. A question uses roughly 7,000 tokens of your Claude plan, more as the talk grows.
- **A command Claude wrote has a button** that types it into the chat's shell, for you to run. Once it has run, the same button gives Claude what it printed. ⌥⌘⏎ does the same for the last one.
- **Show Claude a page.** In the app, a page this Mac serves has two marks after its address: one gives Claude its picture and its errors, the other just the part you click next. A right-click on its tab lets Claude look by itself, for an hour at most.
- **Space, the pond in PRs, the board's own Slack cards, the lunch menu, and the older kinds of loops**, which a chat that keeps going replaces.

### Security

- What you paste into a terminal goes in as text and nothing else, and a message can no longer draw outside its own place. VS Code Web is kept apart from the other local pages you open in the app, and two of the board's packages are on their fixed versions. Nothing to do, though a local page may ask you to sign in once more.

### Fixed

- Claude starts in the board again if you installed it through Volta or mise.
- A chat left alone for a day keeps the words you had typed and not sent.
- A reply's last lines no longer go missing when the pane changes size as Claude writes them.
- Notifications have their Reply, Yes and Done buttons on a new install. If yours never had them, run `scripts/launchd.sh install` once in the checkout.
- The app no longer quits when you drag text or a link over it.
- macOS asks for Claude Code's permissions once, not after each of its updates. It may ask once more now.
- Text in a terminal stays lined up after an emoji, and a terminal that stops drawing comes back by itself.
- A long chat opens at once, on its last words.
- ⌘ keys follow the letters of your keyboard, on AZERTY and Dvorak too, and an accent picked from a held key's popup reaches the terminal.
- Home's count, its rows and the rail say the same number, and its day is whole after a restart.
- What you type while Claude works is in the transcript, and what you type while the server restarts is no longer lost.
- The changes tab still shows this turn's edits after Claude commits them.
- PRs and tickets are up to date again a minute after the network is back.
- And many smaller fixes.

Looked at on Claude Code 2.1.358, on macOS 27.

## 0.3 — 4 December 2026

### Changed

- **In a window, the app has no title bar.** The board runs to the window's top, with the three window buttons on its
  top row. Drag any bare part of that row to move the window, and double-click it to zoom. Full screen and the fill
  are unchanged.
- **The plan usage in the status bar** is a ring with the session as a pie inside and the week around it. A Max plan
  keeps a meter for each window (5H, W, F). Click it for a panel with each window's bar and reset, whether you are
  ahead of pace, a graph over time, the week by product, and tokens per project.

### New

- **Make your own themes** (⌥⌘Y › ＋ New theme). Start from a few colours, from any theme, or from a theme file
  (VS Code, iTerm2, kitty, Ghostty, Alacritty, WezTerm, base16…), and watch the board change as you go. **Paint**
  lets you point at any part of the board and change its colour. The built-in themes can be edited too, and reset to
  how they shipped. ⌥⌘Y lists yours and the built-in ones, each with a ⋯ menu to duplicate, edit or delete, and a
  double-click wears one.
- **What the board keeps of your usage is up to you** (Settings › Usage): usage over time, and tokens per chat with
  their names, projects and models. All are off at first, and turning one off deletes what it kept. With tokens on,
  each card shows its output tokens.
- **A chat stopped by a plan limit** says which limit it hit and when it is back.
- **The drawers' font** (Settings › Terminal › Font): any monospace font on your Mac, or one by name, with a
  preview. A Nerd Font draws a Powerline prompt's arrows and branch.
- **⌥⌘K finds a Jira ticket**: type its key or paste its link, and every chat that mentions it shows up.
- **Double-click a card** to show only its project's chats. Double-click again to show every project.
- The board's browser tab has the app's icon.

### Fixed

- In Space, clicking a face in the status bar shows only the chats with that person's PRs.
- With notifications turned off for the app in macOS, the board no longer posts banners that open Script Editor.

## 0.2 — 27 November 2026

### Changed

- **Your board now updates to releases** instead of every commit on main. The status bar says when one is out,
  Settings › Updates shows what it brings, and What's new shows these notes once you have it (⌥⌘L › Release notes
  shows them again). To keep getting every commit the day it lands, pick **Every commit** under Settings › Updates ›
  Follow.
- The status bar no longer shows PR moves or Next, the list's filter lost *Your move*, and the fish's menu keeps only
  what people use.
- A board running older code than its checkout says so, and **Update now** restarts it.

### New

- **Space** (⌥⌘X) shows every chat as a node with its agents around it. Answer a question from its node without
  opening the chat, find chats with ⌘F (`is:asking`, `pr:changes`, `@agent`, `#project`), see where each PR's review
  stands, and mark several chats done at once.
- **Pinned** keeps the chats you pin in a section above the lanes, in the order you set. ⌥⌘U shows only them.
- **Snooze** (⌥⌘S) puts a chat away until a time, until its PR comes back to you, its checks finish or Claude replies.
  It comes back on its own.
- **Auto-tiling** gives every new terminal a tile of its own, with i3-style keys to move between tiles and rearrange
  them. A switch in Settings › Terminal, off by default.
- The team chat takes **pictures and GIFs**, and you can edit your messages and react to any.
- **Dictation works in drawers**: a drawer's claude now asks macOS for the microphone itself.
- Choose how a working chat shows it: a ring, an arc or a still edge (Settings › Chat list). The ring is calmer, one
  lap in 4 s.
- `make install` and `make update` in the terminal.

### Security

- Fixes from an outside security audit. Among them, a notification's Reply can no longer approve a tool call. Nothing
  to do on your side.

### Fixed

- Links in a drawer open when clicked, and about 40 smaller fixes.

