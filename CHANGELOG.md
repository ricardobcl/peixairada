# Changelog

What each release of peixAIrada brought, newest first. A board on *Releases* (Settings › Updates & access › Follow, the
default) takes the newest one and shows its notes; *Every commit* follows main.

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

