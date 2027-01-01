<div align="center">

<img src="docs/icon.png" alt="" width="120">

# peixAIrada

**Every Claude Code chat on your Mac, on one board — the one waiting for you on top.**

[![node](https://img.shields.io/badge/node-22.16%20or%2024%2B-3c873a?logo=node.js&logoColor=white)](https://nodejs.org)
[![macOS](https://img.shields.io/badge/macOS-27%20on%20Apple%20silicon-1c1c1a?logo=apple&logoColor=white)](mac/)
[![build step](https://img.shields.io/badge/build%20step-none-c96442)](public/index.html)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/shots/board-dark.webp">
  <img src="docs/shots/board-light.webp" alt="The board: the chats on the left, each tagged with its project, in lanes — asking you, clauding, watching, ready — and the open chat on the right">
</picture>

Each chat is a card, sorted by who owes whom. Open one and everything it needs is beside it — Claude Code itself, a
shell, its PR, its editor, its changes. It reads what Claude Code already writes to `~/.claude`, with nothing to
install or set up in Claude Code, and writes nothing there but the skills and agents you edit. The Claudes it starts get a
small plugin and a hook of the board's, [for that run alone](docs/GUIDE.md#what-a-claude-the-board-starts-is-given).

## 🚀 Install

It is made and run on macOS 27 with Apple silicon, and its checks run on macOS 15; an older one, or an Intel Mac, may work.
You need the Xcode Command Line Tools (`xcode-select --install`), Node 22.16, or 24 and later, and Claude Code
2.1.358 or later, signed in — and, for PRs, the [GitHub CLI](https://cli.github.com) signed in (`gh auth login`). From
the shell you use every day (the server takes its `PATH`, which is how it finds `claude`, `gh` and `code`):

```sh
git clone https://github.com/ricardobcl/peixairada.git && cd peixairada
make install                   # the packages, the server started at login on 127.0.0.1:7331, the Mac app
scripts/launchd.sh open        # …or the board in your browser (make server installs it without the app)
```

`make install` is `npm ci` (the packages exactly as the lockfile pins them), `scripts/launchd.sh install` and
`mac/build.sh install`; `make update`, later, takes the newest release and prints its notes — the board's own *Update
now*, from the terminal. What each release brought is in [CHANGELOG.md](CHANGELOG.md).

On **Linux** the board is a window of its own or your browser, without the Mac app: `make install`, then peixAIrada from
your programs, or `scripts/service.sh open`. What it needs, and its keys: [docs/LINUX.md](docs/LINUX.md).

On first open it asks where your repos live (its guess from your chats already filled in) and shows you round in a
couple of minutes. Updating, removing, the optional extras and every setting: **[the guide](docs/GUIDE.md)**.

## 🚦 One board for every chat

Every chat on the Mac — run from the board, iTerm or VS Code — is a card tagged in its project's colour, in lanes:
**asking you** (a red edge and the question on the card), **clauding** (its glyph turns, a row for each sub-agent),
then the rest by their last word. A chat that lands moves up to Ready; tick it ✓ when it's done and it folds away
until something new happens in it. The Dock badge and a notification say when one needs you.

<img src="docs/shots/clip-board.webp" alt="A chat lands and moves from Clauding to Ready, a chat is ticked done and folds away, and the one asking a question is opened">

## 💬 One pane per chat

A chat opens into one pane: its transcript, and on tabs beside it whatever it needs — its changes (⇧⌘C), a shell in
its folder (⌥⌘T), its PR (⌥⌘G), its editor (⌥⌘E). The column splits in two halves when there's more than one thing
to look at (⌘2, or ⌥⌘2 one over the other); press a tab's key again from it and its half fills the column.

<img src="docs/shots/clip-pane.webp" alt="A card clicked open; ⇧⌘C puts the chat's uncommitted diff in a second half, ⌥⌘T a zsh in its folder running git status">

## 🖥️ Claude Code itself, in the pane

⌥⌘C runs the real Claude Code in the pane — resumes a chat that ended, or takes over one running in iTerm or VS Code.
It's a real terminal, and it outlives the board: restart the server or quit the app and the chat is still there.

<img src="docs/shots/clip-terminal.webp" alt="⌥⌘C resumes Claude Code in the pane; a prompt typed into it is answered">

## 🐙 PRs link themselves

A PR a chat opens or mentions — a link, `#482`, `storefront#482` — becomes a square on its card and in its header, in the
colour of what it needs next, with nothing to set up but `gh`. A chat is named after its PR — and keeps its own title once it has three or more.

<img src="docs/shots/clip-prs.webp" alt="A question answered, Claude opens a draft PR, and its chip comes in on the card and in the header while the chat takes the PR's title">

## ✅ What each PR needs

Each PR says its **next step**: *reply* when someone wrote or pushed after your last word or a review thread waits on
you, *fix* when its checks fail or it conflicts, *review* when yours is asked, *merge* when it is approved and green —
else it waits. A reply or a review puts its word on the chat and brings a ticked chat back; a card counts the rest
(*2 reply · 1 fix · 1 merge*) and the properties list them by step, a stack as one block, **Merge…** typing
`gh pr merge` into the chat's shell for you to run. A PR lives on the chat that opened it or works on it: a chat that
only names it wears a hollow square, and is left alone. Nothing to do yet? ⌥-click *reply* to let the round go; the
next move tells you. Where you name in one chat a PR another chat opened, Haiku can say whether that chat is to work
on it or only refers to it — off until you switch it on in Settings › PRs; it reads that message, the reply after it,
the two chats' titles and the PR's title, author and branch, once, and its answer has an Undo. **⌥⌘Y** is every PR on GitHub
that waits on you, a chat's or not, by what to do: answer, approve, run a failed check again or merge right there, and
have Claude write a review that you edit and post.

<img src="docs/shots/clip-pr-status.webp" alt="The PR rows under the header: a PR at your move and a draft whose CI goes from failing to passed; ⌥-click lets the round go">

## 🧩 VS Code beside the chat

⌥⌘E opens VS Code Web on the chat's folder in the pane, a tab of the chat like any other — or vim, in a terminal there,
if that is your pick (Settings › General › In-app editor); ⌥⌘V opens the folder in your external editor, VS Code or
Zed, in its own window — and a ⌥-click on a file path in the chat opens it there, at its line.

<img src="docs/shots/clip-vscode.webp" alt="⌥⌘E opens VS Code Web on the chat's repo beside the transcript; pressed again it fills the column; a file opened from Quick Open">

## 🔗 What Claude names, beside the chat

Click a file, a commit, a PR, a ticket or a page of this Mac that Claude names, and it opens on a tab beside the chat: code
in colour, a CSV as a table, a page as the page it is. Select what you see there, or press the lines, and **Give to
Claude** types it into the prompt for you to send. A command Claude wrote has a button that types it into the chat's
shell, unrun. ⇧⌘A has every sub-agent the chat has run: what each was asked, what it is at and what it answered.

## ✋ Every question in one sitting

**Answer the 4 that ask you**, on Home, goes through whatever waits on you — a chat's question, a review Claude has ready, a
loop's — one key each. A chat that ends on a question has a **Yes** at its foot; **Always…** beside it gives that kind a
standing yes, which waits in an outbox where you can still stop it. A merge or a Slack message always asks.

## 📚 Every skill, and whether Claude picks it

⌥⌘A lists every skill your chats can reach — the project's, yours, claude.ai's, your Claude Code plugins', Claude Code's own —
with the chats that used each, whether Claude picked it or you typed it, and what its line costs in every chat's
context. Turn one off or down for a project, see what a marketplace's Claude Code plugins bring, or start a new one: described, learnt
from a chat, or blank. Edit a skill right on its page — coloured, with what Claude will see of it as you type, and never
over a change a chat made meanwhile. The Agents tab beside it does the same for custom agents: where each lives, its
runs per chat and the ones at work now, edited, made new or copied. The board edits a project's skills and agents and
yours, nothing else under `~/.claude`.

## 🔁 Loops that outlive the chat

Say it in the chat: *keep reviewing every open PR in widgets*. It keeps going till you say stop: the board wakes it when a
PR moves or a new one opens, after a night's sleep or a restart too, and it spends nothing in between. Its foot says what it
keeps at, what wakes it and what it may do by itself: ask before it posts, post, or approve. It never merges. ⌥⌘Z shows
the chats that keep going, with what each did last.

A chat's reminders and schedules are the board's once its Claude has ended, told in the chat at their time. And a clock can
be a chat that comes back: a brief of what merged and what waits on you each morning, a question of yours every Monday, each
answer under the last. Settings › Loops has those, with a switch each.

## ⌨️ Everything a key away

⌥⌘L finds any chat, project, skill, PR, ticket, action or switch by a word; ⌥⌘K finds a chat (`/`, a skill or an agent),
⌥⌘N starts a chat, ⌥⌘↑ ⌥⌘↓ walk the list. ⌘F finds in what you last clicked — a chat, a shell, the changes, the list — and
⇧⌘F in what you and Claude said, in every chat Claude Code still has. The rail down the window's left has the same places — Home, Chats, PRs,
Skills, Keeps going, Find — and your saved views; the list's bar narrows the list by project, filter or person, and the open chat's
properties sit at its right. `?` lists every key.

<img src="docs/shots/clip-launcher.webp" alt="⌥⌘L, the launcher: 'node' finds a chat and its PRs, and ⏎ opens the chat">

## 🗺️ Every agent at once

Space is an experiment still, off until Settings › Experimental has it on. ⌥⌘X, or the rail's switch over the list's, then swaps
the chat list for it: every chat as a node with its name and folder,
its agents docked to it in a pod per type — each agent its type's two letters in its colour, its state on the corner —,
filtered by state on top, your starred chats first, ⌘F to find one, a ✓ to tick one done, a question answered from its node, chats tied together joined by a line, laid out by state, project or last word, its open PRs counted on its edge, zoomed in or out to fit, over a night sky in the dark. Point at an agent for its card: its type, how
long it has been at it, what it was asked and is doing now, its model and effort. Click a node and the chat opens on the right, every key working as
ever, a × to close it; its agents line up on one clock under the nodes.

## 🗨️ A chat with the people you share it with

Optional, and off until you set it up: one chat, in a private GitHub repo — an issue whose comments are the
messages, so there is no server to run, read with the `gh` login every board already has. Its owner invites and removes people
(the people of your PRs suggested); the others join from Settings › Chat. A poll — *who's going to lunch?* — takes a
click to answer, everyone's votes shown by name. See [the guide](docs/GUIDE.md#chat-with-the-people-you-share-it-with).

## 💬 Slack, a fish and plugins

**The fish** on the status bar shows what waits on you at a press; Settings › General turns it off, and Settings ›
Experimental lets it answer questions about the board, each asked on your Claude plan. The other two are off or absent until you ask for them. **Slack**
(Settings › Slack): the thread a chat's link names, read in the chat; the messages Claude drafts, sent by your second
press; and a catch-up on Home. It needs the Slack connector on in your Claude (claude.ai › Connectors). **Plugins** (Settings › Plugins) add your workplace's own tools, from a repo or a folder:
[how to use one](docs/GUIDE.md#plugins), [how to write one](docs/PLUGINS.md).

## 🔒 Good to know

- The server listens on `127.0.0.1` only and answers nothing but its own page without the board's key — a file
  only you can read; the app has it, a browser gets it once from `scripts/launchd.sh open`. Keep it on `127.0.0.1`.
- It reads `~/.claude` and writes there only the skills and agents you edit; the chats' peer keys, your shell snapshots and your prompt history
  it never opens. A chat running elsewhere is never written to: take it over, or continue it where it is.
- Your plan's usage is shown once you say so (Settings › Usage): the board then reads Claude Code's own login from your keychain,
  which macOS asks you about first, and sends it to Anthropic for those numbers alone.
- What it asks the network for, and what of yours goes along, is one list: [What leaves your machine](docs/GUIDE.md#what-leaves-your-machine).

**More**: [the guide](docs/GUIDE.md) — every feature, settings and the setup file, keys, updating, and
[what 1.x keeps](docs/GUIDE.md#what-1x-keeps) from one release to the next; [CLAUDE.md](CLAUDE.md)
holds the working notes, [docs/DECISIONS.md](docs/DECISIONS.md) what is open, decided against and decided.
[SECURITY.md](SECURITY.md) says how to report a hole, and what holds whatever runs without you.

peixAIrada is an independent project, not made or endorsed by Anthropic. Claude and its mark are Anthropic's.

No licence is given for the board's own code yet. What it carries of others, in `public/vendor/` and `lib/vendor/`, has
its licence beside it.

<div align="center"><br><sub>🐟 A <i>peixarada</i> is a Portuguese fish feast — more than anyone planned for.</sub></div>
