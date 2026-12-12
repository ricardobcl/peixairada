# Plugins: what is left to build here — 2026-12-12

The loader is built: folders the setup file names, each with rows in a chat's menus and the launcher, links in the
transcript, words and a value per chat, routes, events, a section in Settings, and a chat started with words typed in.
How it works is in the heads of `server/plugins.mjs` and `lib/pluginhost.mjs` and in `public/js/plugins.js`; the
rules are in `CLAUDE.md` (_The server_) and `docs/DECISIONS.md`.

This is the plan for the rest. None of it is built, and the shapes below are proposals. Which plugins want which hook
is kept in the plugins' own repo: nothing of a workplace belongs in this one.

## Rules every hook keeps

- **A board with no plugin has nothing of it**: no process, no markup, no pane. `plugins.mjs` checks the pane.
- **The plugin gives plain fields, the board draws them** (escaped, in its own classes). A hook that takes HTML is a
  hook whose look and safety are nobody's.
- **A hook that throws is the plugin's**: caught, said in the console or counted in Settings, and the rest is drawn.
- **A command is typed, unrun**, as _Commit…_ and _Push_ are, unless the plugin says to send it.
- A new hook moves the API (1 below), gets a line in `test/plugins.test.mjs` and in the `plugins.mjs` scenario, and is
  tried with a plugin that misuses it.

## In order

### 1. An API range, before any new hook

`loadPlugins` refuses a plugin whose `api` is not exactly `PLUGIN_API`. So every hook added would switch off every
plugin written before it, on every board that updates first.

Keep two numbers: `PLUGIN_API`, the newest, and `PLUGIN_API_MIN`, the oldest still served. A plugin loads when its
`api` is between them. A hook added moves the first alone; a hook changed or removed moves both. A plugin newer than the
board is told to update the board, an older one to update the plugin. `window.peix.ext.api` in `public/js/plugins.js`
says the newest, and must follow (it is a literal today).

### 2. A segment on the status bar

A hook `bar()` → `[{id, text, title, tone?, fn}]`, and `redraw()` on the handle for when its data changed.

- Drawn in `renderBar` (`public/js/status-bar.js`), pushed into `left` or `right` with the board's own segments, so
  `setHtml` still skips a bar that did not change. The click is found by `data-` attribute from `#sbar`'s one listener.
- **Red on the bar means a chat is asking, and nothing else** (`bar-one-red.mjs`). A plugin's warning is the ink and a
  `!`, or amber. `tone` offers those only.
- Decide what gives way when the bar is full: the plugins' segments should go first.

### 3. A command in a terminal tab

`run({chat, cmd, send})` on the handle: a fresh zsh on a tab of the chat, the command typed into it.

- Most of it is there: `startShell(session, true)` (`public/js/chat/shells.js`) opens the tab, and `typeInShell`
  (`public/js/chat/changes.js`) waits for its socket and types through `forShell`. `typeInShell` always uses the open
  chat's first zsh (`hotShell`), so it needs to take a shell.
- **Open question: no chat open.** A zsh belongs to a chat (`POST /api/sessions/:id/shell`), and a status bar segment
  can be clicked with none. Either the row is off with the reason, or the board learns a terminal with no chat, which 7
  wants too.

### 4. A chip on a card, and rows in the header's ···

`chips(chat)` → `[{id, text, title, tone?, href | fn}]`, read from what the server part said of the chat (`x.<name>`
on its summary).

- Drawn in `cardHtml` (`public/js/list/card.js`), in the top row before the tickets; several can be a `chipStack`.
- Cards are reconciled by their markup: a chip's text must not carry an age or anything that changes by itself (an age
  is `data-at`).
- It joins `CARD_PART` and `CARD_PARTS` (`public/js/settings/card-lab.js`) so it can be hidden, and is looked at in all
  four card sizes and both themes; small text holds 4.5:1.
- The header's ··· (`#hmenu`) can take the `rows` hook as it is, with `where` as `'header'`.

### 5. A link that opens a file in the editor

`extLinks` takes http(s) alone. Let a link return `{file, line}` instead of an `href`, and have the board build the
editor's address as it does for a path in the transcript (`fileUrl`). The plugin never hands over a scheme of its own.

### 6. Alerts with buttons

`ctx.alert({title, snippet, chat?, actions: [{id, title}]})`, and the button pressed comes back to the plugin.

- The server broadcasts an `alert` like any other, so it carries `quiet` and every poster keeps to it. `onAlert`
  (`public/js/alerts.js`) needs a branch for its kind, as lunch and the chat have.
- The app's buttons are categories registered at launch (`mac/Sources/Notifications.swift`); lunch's is fixed there.
  They have to be made from the alert, one category per distinct set of actions, and the press handed to the page.
- It is Swift: the app has to be rebuilt, an app not rebuilt yet shows the alert without buttons, and `npm run shell`
  runs before it lands. What acts on something asks for the Mac unlocked, as Done and Reply do.

### 7. A process that outlives the board's restart

For a port-forward or a dev server: `ctx.run({id, argv, cwd})`, kept across a restart, its end told to the plugin.

- The holder (`lib/termhold.mjs`) already runs a command through the login shell and outlives the server, and the server
  adopts holders at boot. `spawnTerm` knows claude, a task, a shell and an editor; it needs a command of a plugin's, an
  array, never a string for a shell to read.
- It belongs to no chat. Its output wants the same terminal with no chat as 3.
- Decide what ends it: the plugin off, the plugin gone from the setup file, the idle sweep (which must leave it be).

### 8. Panels

A dialog of the plugin's own. Its page script can already draw in the page; what is missing is a box that keeps the
board's rules: the pane lowered while it is up (`repostPane`), Esc, the hotkeys, reduced motion, a theme's inks.

### 9. Signed updates for a plugin's checkout

Wanted before more than one person runs a plugin repo. Today it is `git pull` and a restart of the board.

- The rules are the updater's (`server/update.mjs`): fetch the upstream, fast-forward only, to a tip signed by a key in
  the checkout's own `.github/allowed_signers` as HEAD has it, releases or every commit, never over a change made here.
- That code works on one checkout: `gitIn` runs in `UPDATE_DIR`, and what it knows is one module's `upd`. The work is
  giving `readCheckout`, `signedBy`, `newestRelease` and `whyNot` a checkout to work on, without changing what the
  board's own updates do (`update*.test.mjs`).
- The trial start (`preflight`) uses the throwaway server, which has an empty setup: to try a plugin it needs a
  `CONFIG_FILE` that names the new checkout.
- Plugins load at boot, so an update taken wants a restart, and Settings should say so (`pending` says it for the list
  of folders alone).

### Small

- `meta.plugins` in the scenario runner; a scenario writes its own setup file and passes `CONFIG_FILE` today.
- The second-board recipe: `PORT`, `VSWEB_PORT`, `STATE_FILE`, `NOTIFY=off` and `USAGE=off` in a clean environment run
  a board beside the daily one, with plugins only there.

## Before the loader goes on main

`npm run check`, `npm test`, `npm run scenarios` compared with plain main by name, and `npm run perf` and
`npm run shell`, which need the screen unlocked. A branch that waits goes stale fast: 135 commits on main in ten days
put 7 of its 27 files in conflict.
