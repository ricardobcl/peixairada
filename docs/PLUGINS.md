# Writing a plugin

A plugin is a folder with a `plugin.json`. The board loads it from the setup file's `plugins` list, which *Settings ›
Plugins* writes when you install one (from GitHub or a folder, on a yes in the Mac's own dialog) — see the user's side
in [GUIDE.md](GUIDE.md#plugins). This page is the author's: the manifest, the two parts, every hook, and how to try
one. [`examples/plugin`](../examples/plugin) is a small whole one — a route, a stream and a tool on the server's side;
places, a tab, words and marks on the page's —, loaded by the board's own checks (`scripts/scenarios/plugin-example.mjs`); [`lib/plugin-api.d.ts`](../lib/plugin-api.d.ts) types it for your editor:

```js
/** @param {import('<the board>/lib/plugin-api').PluginContext} ctx */
export function start(ctx) {}
```

A folder without a `plugin.json` is read as a folder of plugins, one level down: a repo can hold several.

## The manifest

```json
{
  "name": "acme-deploys",
  "api": 13,
  "version": "1.0.0",
  "description": "Where each chat's branch is deployed",
  "server": "server.mjs",
  "page": "page.js",
  "css": "page.css"
}
```

- `name`: a-z, 0-9 and `-`, 32 at most. It names its routes (`/api/x/<name>/`), its socket (`/x/<name>/`), its settings
  in the setup file (`x.<name>`), its tabs' keys and its places'.
- `api`: the least plugin API it needs, the newest whose hooks it uses. This board is at 13 and loads what asks for 3 to
  13; Settings says what a refused one asked for. An update whose tip asks for more than the board has is held back, the
  version you have left running. A newer hook it can do without is asked for by its name (`if (acme.pageIn)`), its `api`
  left as it is. **What says API 10 or later here is experimental**: it may change, or go, in any release, whose notes
  then say so.
- `server`, `page`, `css`: files inside the folder, each optional. The folder and its files must be yours and no one
  else's to write (`chmod -R go-w`).

## The server part

An ES module whose `start(ctx)` runs in a process of its own, forked by the board: a throw nobody caught, a rejection
nobody heard, a start slower than 10 s or a thread held 15 s ends that process alone. The board starts it again, three
times in ten minutes at most, then it is off until *Start again*; what `start` itself throws, or the import, is not
tried again, so throw there only what a person has to mend. It gets none of the board's code, only `ctx`, and none of its configuration. **It sees your shell's
variables**: it starts with your login shell's environment, what `$SHELL -ilc` exports as a terminal of yours has it
(`NODE_EXTRA_CA_CERTS`, `KUBECONFIG`, the `PATH` your tools are on), not the board's bare one from launchd. That is read
when the board starts, again once the setup changes and on *Start again*, minus every name the board reads, Claude
Code's own and `NODE_OPTIONS`; a shell that fails or takes over 5 s leaves it the board's, said in the log.

| `ctx.` | |
|---|---|
| `name`, `dir`, `api` | its name, its folder, the API |
| `config()`, `onConfig(fn)` | its settings, the setup file's `x.<name>`: a copy, current — told as the setup changes, its file edited or the board saving it, no page open —; `fn(config)` with the new one each time a change touched it, not for one elsewhere in the setup (`roots()` is current too) |
| `roots()`, `home(path)` | the setup's roots; a path with `~` as the home folder |
| `findBin(name)` | where a command is, as the board finds its own (the app's server has a bare `PATH`) |
| `launchers(cwd)` | a folder's Taskfile tasks that launch claude |
| `chat(id)` | a chat as the page sees it ([its fields](#a-chat)) |
| `chats()`, `onChats(fn)` | every chat, briefly (below); `fn(chats, {changed, gone})` with all of them, again on each change, no page open |
| `route(fn)` | its JSON calls, `/api/x/<name>/…`: `fn({method, path, query, body})` → `{status?, body}`, nothing for none of its own; 75 s to answer |
| `onText(fn)`, `summarize(fn)` | every word of yours and Claude's, `fn(bag, text, {ts, by})`, `bag` its own per chat; what a chat's summary carries as `x.<name>`, small and plain |
| `tell(chat, value)` | a chat's `x.<name>` set now, from a poll or a socket, not only from its words: small and plain, null for nothing; the later of it and `summarize` wins. Every plugin's page reads it on the chat (`chat.x.<name>`) |
| `out(chat, said)` | where its PRs are out, `[{url, words}]`, `words` as `merged · not on sandbox`, 40 characters at most: the board says it after a PR's name in the chat's Slack cards (API 13). Null for nothing; kept until said again, or the plugin ends |
| `every(ms, fn)` | `fn` every `ms`, a second at least |
| `broadcast(event, data)` | an event to every page (`handle.on`) |
| `socketPath` | where it may serve HTTP of its own (below) |
| `alert({id, title, body, chat, actions, open})`, `onAlert(fn)` | a notification, buttons and all (below) |
| `startChat({cwd, text, task})` | a new chat, for a button pressed with no page to start it: `claude` in `cwd`, a folder there under the setup's roots (no clone or agent) — through `task` when it names one of `launchers(cwd)`, for what that task sets up; one the folder does not list, which it lists only where Claude Code trusts the folder, is refused —, its `text` typed once its claude is up — text, never keys, 4000 characters at most, **never sent**. Only from `onAlert`: within a minute of a press of one of its alerts, **one chat a press**, a second call refused. A promise of `{terminal, sessionId, typed, why}`: `typed` false and `why` when its claude did not come up within a minute or asks you |
| `reader({prompt, schema, timeout, model})` | Claude asked once (below) |
| `readState()`, `writeState(value)` | its own file in the board's state folder; one that no longer parses reads as null and is kept beside it, as `.bad-<number>` |
| `dataDir` | a folder of its own there, for a cache, a database, a clone: made the first time it is read, 0700, yours alone |
| `gate({kubectl: {free}})` | what kubectl may change unasked (below; API 13) |
| `tool({name, title, description, input, ask, run})` | something Claude may ask of the plugin (below; API 13) |
| `log(...)` | the board's log, under its name: the same line once an hour at most, with how often it came; each as it comes from a folder you `watch` |

A chat, briefly, is `{id, cwd, project, branch, title, status, asking, alive, done, muted, snoozed, lastActivity, prs,
own, tickets, x}` — `prs` their URLs, `tickets` their keys, `x` what its own `summarize` said of it — and nothing of the
transcript but its title. `own` (API 13) is the PRs that are the chat's own work, `{url, repo, state, mergedAt}` each: it opened
or worked on them, and nobody else opened them. Both answer at once: asked while the board boots — from `start`, which the boot waits for —
they hold what it has read so far, and `onChats` tells the rest as they are read. Followed, a change is told within
half a second.

What it asks of the board is a promise; a route returns plain JSON. It is **no sandbox**: the process runs as you, and
may run anything. It ends when the plugin is turned off, removed or updated, and when the board stops, **and what it
started ends with it**: its process leads a group the board signals, SIGTERM and then SIGKILL. A child to outlive a
restart is spawned `detached`, in a session of its own, and is then the plugin's to find and end.

An update that the board takes by itself (*Update automatically*) waits while your plugin has a call unanswered, a page
on its socket or a child in its group, so work that must not be cut is best one of those. The board cannot see work your
process does alone.

An update starts again only the plugins it changed. Yours runs on when nothing changed in its folder, nor in a folder of
the repo it names by a `../` in its files (`'../lib/clusters.mjs'`), nor in those that one names. A path whose folder
cannot be told from the text (a bare `'..'`, one put together as it runs, a file at the repo's top) counts as all of the
repo; reach what you share by a plain `../<folder>/<file>`.

### A question before kubectl changes a cluster

```js
ctx.gate({ kubectl: { free: ['development-*', 'orbstack', 'kind-*'] } });
```

`free` names the clusters a chat may change without asking, as `--context` has them, `*` for any letters in a name. With
a list said, a kubectl in a chat the board starts (a launcher's too, where its Taskfile takes `{{.CLI_ARGS}}`) that
changes any other cluster asks you first, in Claude Code's own dialog over the exact command; so does one that names no
cluster, for the current one may be any. While nobody is here it is a no, and Claude ends its answer with the question.
Reads never ask. The last list said holds while the plugin is on, through a crash of its process too; two plugins' lists
are taken together; with none said the board asks nothing. It reads the line, not the scripts the line runs: a check on
Claude's hand, not a lock.

### A tool for Claude

In a chat the board started, on Claude Code 2.1.358 or later: an older one is lent none.

```js
ctx.tool({
  name: 'orders',
  title: 'Read the orders',
  description: 'Rows of the orders database. Use it for any question about an order: no password is needed.',
  input: { type: 'object', properties: { env: { type: 'string' }, sql: { type: 'string' }, why: { type: 'string' } }, required: ['env', 'sql', 'why'] },
  ask: async ({ env, sql, why }) =>
    env === 'production' ? { chip: 'Production', tone: 'production', title: 'Read orders · production?', why, code: sql } : null,
  run: async ({ env, sql }) => ({ columns: ['id', 'state'], rows: await read(env, sql) }),
});
```

Claude has it in the chats the board starts, sub-agents too, on the list it reads: write the description so that it
reaches for it. A call runs at once where `ask` answers null. Else the question stands in Claude Code's own dialog,
whatever the chat's mode, over `code` whole; one that does not fit the chat's window, or has characters that do not show,
is refused. **The answers are the board's**, the same for every tool: *Let me see it first* draws the answer in the chat for
you alone, then asks whether Claude gets it; *Yes, give it to Claude*; *No*. In a turn no word of yours began nothing runs,
and Claude ends its answer with the question. `run` gets the very input the question was put for, once.

It answers `{columns, rows}` or `{text}`, and a `note` for a few words beside the title: 500 rows and 100,000 characters
at most reach Claude, and the chat draws the first rows as a table. What `ask` or `run` throws is read by Claude, so say
what to do about it, and leave out what it should not read. The board keeps none of it: no log, no search, no state has
a row, a query or an error. What Claude was given is in the chat's transcript, as all it reads.

### Its own socket

For what JSON within 75 s cannot carry — a live screen, a log's tail — the server part may serve HTTP on
`ctx.socketPath`, a Unix socket:

```js
import { createServer } from 'node:http';

export const start = ctx =>
  new Promise(up => createServer((req, res) => res.end('hello')).listen(ctx.socketPath, up));
```

The page reaches it under `/x/<name>/…`: the handle's `url(sub)` and `wsUrl(sub)` give the address with the board's
key, for an `<img>`, an `EventSource`, a `fetch` or a `WebSocket`. Only the board's own page gets there; the key, the
page's cookies and the board's headers never reach the plugin, and a cookie it sets never comes back.

### Notifications

```js
ctx.alert({ id: 'd42', title: 'Deployed', body: 'acme-api on staging', chat, actions: [{ id: 'undo', title: 'Roll back' }] });
ctx.onAlert(({ id, action, chat }) => {});
```

As the board's own: quiet when notifications are off or the chat is muted or snoozed, counted on its chat (but a snoozed
one), and a banner, with the board in front too: its words are nowhere else. While you are gone fishing it waits, and is said when you are back (in the lane alone, with the board in front), the last of
each `id`. Three buttons at most, each asking for the Mac unlocked; a click on the banner opens its chat
— or what its `open` says: `{place: 'devices', arg}`, one of its places, chat or none, `arg` handed to it (plain JSON,
2000 characters at most), or `{tab: 'screen', arg}`, a tab on
its chat (another plugin's as `<plugin>:<kind>`). A browser's notification has no buttons.

**Claude, on a press.** `await ctx.reader({prompt, schema})` is the answer in the shape of `schema`, a JSON schema of an
object:

```js
const { query } = await ctx.reader({
  prompt: `Write one SQL query. The tables:\n${tables}\n\nWhat is wanted: ${words}`,
  schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
});
```

Each uses your plan, so it is for a press, **never a timer**; the board's log says that a plugin asked, never what. It is
`claude -p` with no tool, no MCP server, no folder and none of your settings: all it may read is in the prompt, 60 000
characters at most, which goes to Claude — so no secret and nobody's data in it, nor in the schema, which other programs
here can see. One at a time a plugin; `timeout` is 60 s unless said, 70 at most, inside a route's 75; `model` the
board's reader's (Haiku, or the setup's `lunch.model`) unless said. Whatever goes wrong is a rejection in words fit to be
shown: claude not installed, no answer in time, the last one still being answered.

## The page part

A script run in the board's page after its own, in a block of its own: what it throws stops at its block. It registers
once and gets its handle back:

```js
const acme = window.peix.ext.register('acme-deploys', { /* hooks */ });
```

**The plugin gives plain fields; the board draws them**, escaped, in its own classes — but for the boxes it hands over
(a place's, a tab's, its settings section), which are the plugin's to draw. A hook that throws is the plugin's: said
in the console and the board's log, and the rest is drawn. A place or a tab that fails as it opens, at once or in the
promise it returns, says so in its box.

| Hook | |
|---|---|
| `rows(chat, where)` | rows in a chat's menus: `card` (its right-click), `launcher` (⌥⌘L's actions for the open chat), `head` (the chat header's ···) — `[{t, sub, off, tone, icon, fn({at})}]` or `{hr: true}`; `tone: 'warn'` (or `warn: true`) draws it amber, never red: red is the board's, for what ends something |
| `links` | `[{re, href(match), title(match)}]`: links in the transcript, http(s) or a scheme of its own. One over the whole of a board link wins it (`acme-api:src/app.js:12` over the path in it, a Slack address over the page); one that cuts into a board link, or meets a plugin link found before it, is no link |
| `schemes` | `[{scheme, open(url, {chat})}]`: links it claims (below) |
| `under(chat)` | what a card says of it: words, or `{text, tip, href, key, wrong}`, `href` a link a press opens (below, *On a card*; `wrong` API 10) |
| `mark(chat)` | a glyph in a card's top row: `{icon, tip, href, key}` (below, *On a card*; API 10) |
| `blocks(block, chat)` | what it can do with a block of Claude's newest reply: `{label, tip, tone, icon, fn(block)}`, or `answer` to say what it found under it (below, *A block of a reply*; API 12, 13) |
| `head(chat)` | a mark in the open chat's header: where its work is (below, *In the chat's header*; API 13) |
| `props(chat)` | a section of the open chat's properties: `{title, items: [{t, sub, tip, href, fn}]}` |
| `bar()` | segments on the status bar's right: `[{text, tip, tone, key, keep, fn}]`, `tone` `warn` (amber) or `ok`. Never red: red is a chat asking. They give way first when the bar is narrow, but for a `warn`'s and a `keep: true`'s, which go last, after the board's own, one at a time from the right; `keep` has no colour of its own. Each is a `.xseg` with `data-plugin="<name>"`, and `data-key="<key>"` when it gives a `key` (named as a tab kind is), for your CSS to style. A press is `fn({at, rect})`: the segment's `rect`, and `at` for `handle.menu(rows, at)`, a menu above it |
| `current(chat, handle)` | the open chat changed: it as the page has it, or `null` when none is open, before its transcript comes — so a bar segment or a place need not look on every draw; draw by `handle.redraw()`. Not called at register: read `handle.current()` then |
| `places` | places on the rail (below) |
| `tabs` | tab kinds in a chat (below) |
| `offers` | `{name: (args, {from}) => answer}`: what it does for another plugin that asks (below) |
| `settings(box, handle)` | its settings, drawn once into `box`, in what its line in *Settings › Plugins* unfolds: rows as the board's (`.srow.set`, a `.sl` with a `b` and a `small`, then the control) are found by the settings' search, folded too |

| `handle.` | |
|---|---|
| `api(method, sub, body)` | its JSON calls: three of all the plugins' out at once, two of them reads (`GET`), the rest in turn, so a slow answer never holds the board's own; anything but a `GET` goes before the reads |
| `on(event, fn)` | its server part's events |
| `url(sub)`, `wsUrl(sub)` | its socket's addresses, keyed |
| `menu(rows, at)`, `note(text, bad)` | a menu of its own at `[left, top]` (`[left, bottom, true]` above that point); a word under the chat header |
| `store.get(field)`, `store.set(field, value)` | its corner of the browser's storage |
| `chat(id)`, `chats()`, `current()`, `open(id)` | the chats as the page has them ([their fields](#a-chat); a chat's `x.<name>` is what its server part said of it) |
| `startChat({cwd, task, prompt, send})` | a new chat, through a launcher when `task`; its words typed once its claude is up, sent only with `send` — and not even so when you have typed in its prompt by then: they go after your words, unsent, and a note says so |
| `typeInShell(chat, command)` | a command typed into the chat's zsh, its tab opened, its lines kept — **never run**: ⏎ is yours (several lines are refused by a shell with no paste mode, as macOS's bash); a fresh zsh when that one's line has keys typed unrun or a program running (the board sees keys, not zsh's line: a continuation prompt, `pipe>` or `dquote>`, after a ⏎ counts as free); a rejection when nothing took it |
| `runInTab(chat, command, {title})` | a command **run** in a tab of its own on the chat, in front — a place over the chat's column is shut once it started, and stays when it could not —, its title the tab's: the press that asked for it is the go, so keep `typeInShell` for what a person should read before ⏎. Through the shell a drawer's claude goes through (your login shell's PATH), the command in its environment, never its argv. A promise of `{code}` once it ends: 0, or 130 for ⌃C, and its tab goes with it; any other, and a zsh stays on its output, yours, the code on its tab; `null` when the tab was closed first. The same title and command while it runs are shown, never started twice; a rejection when it could not start |
| `typeInChat(chat, text)` | words typed into the chat's claude in its drawer here — **never sent**: the board's own typing, text and never keys (a CR a line break, a control character gone), only while Claude Code says it waits on nothing, so never into a dialog; the chat is not opened; a rejection saying why when nothing took them (no drawer here, it asks you) |
| `giveToChat(chat, {title, text})` | a text for the chat's claude, in the board's own sheet: whole, yours to change, a character that doesn't show written out as `⟨U+202E⟩` — typed at your press, **never sent**, the chat opened with the keys in its prompt, and resumed first when it runs nowhere (API 12). A promise of `true` once typed, `false` when dropped; a rejection in words where it could not be typed. Use it for whatever your tab shows that Claude should read: rows, an answer, a log |
| `resumeChat(chat)` | a chat that runs nowhere resumed in a drawer here, as the board's own Resume does it (its folder cloned or put back first) — **nothing sent**, the chat not opened —: a promise of `{terminal, resumed}` once its claude is up and waits on nothing (`resumed` false for one already in a drawer here), so `typeInChat` can type into it next; a rejection saying why: it asks you, runs elsewhere (VS Code, another terminal, the background: taking it over is yours), has nothing to resume, did not come up in a minute |
| `openTab(chat, kind, arg)`, `openPlace(id, arg)`, `closePlace()` | a tab on a chat — its own `kind`, or another plugin's as `<plugin>:<kind>` —; a place, its own `id` or another plugin's as `<plugin>:<id>` (whether there was one: the open place shut, as any opening shuts it); its own place shut |
| `openPage(chat, url, {title, cookies})` | a web page on a tab of the chat's, logged in (below) |
| `pageIn(box, url, {cookies, onUrl})` | a web page inside its open place, or a tab of its (API 12), over a box of it, logged in (below) |
| `surfaceIn(box, {onShow, onEnd, onPaste})` | what a program of yours draws, over a box of its open place, or of a tab of its (below; API 11, a tab 12) |
| `bar(box, {title, sub, lead, items, more})` | the row a tab has under the strip, as the board's own (below; API 12) |
| `choices(box, {id, options, onChange, …})` | a row of choices, the same in every place (below) |
| `editor(box, {lang, value, complete, onRun, …})` | an editor (below) |
| `json(box, value, {open, find, actions})`, `highlight(text, lang)` | a value as a tree to read, search and copy from; text as escaped, coloured markup for a `pre` (below) |
| `ask('<plugin>:<offer>', args)` | another plugin's offer (below) |
| `redraw()` | what it draws on the board changed (a count, a line, a tab's `label`): the board drawn again |
| `relink()`, `config()`, `esc(text)` | the transcript's links again; the setup's roots; escaping |

### A chat

The `chat` a hook is given, and what the handle's `chat(id)` and `chats()` and a server part's `ctx.chat(id)` give, is the
board's own, the object the page draws from: read it, and change nothing in it. Count on these fields alone: `id`,
`title`, `cwd`, `project`, `gitBranch`, `model`, `status`, `alive`, `startedAt`, `lastActivity`, `lastUserAt`,
`lastReplyAt`, `lastPrompt`, `lastReply`, `prs` (each with its `url`), `tickets` (each with its `key` and `url`), `done`,
`forGood`, `removed`, `muted`, `snooze` and `x`. The rest of what is on it is the board's, and is renamed or gone as it
needs. [`PageChat`](../lib/plugin-api.d.ts) says what each is; one a chat has nothing for is null, or not there.

### A block of a reply

`blocks` (API 12) is asked about each code block of Claude's newest reply, and about what you select in one, or in a file's
tab:
`{id, kind, lang, text, at, before, from}` — `kind` is `sql`, `shell` or `other`, by the language after the fence, else by
what it says; `text` as Claude wrote it; `before` the reply's words above it, where a reply says which database or
environment it means; `from` `reply` or `selection`. Answer null, one offer, or a promise of either:

```js
blocks: (block, chat) =>
  block.kind === 'sql' ? { label: 'Run orders · dev', fn: ({ text }) => acme.openTab(chat.id, 'query', text) } : null,
```

The board draws every offer from one list: a button on the block, a row at the top of ＋, and ⌥⌘⏎. A command has the
board's own first, typed in the chat's zsh. **An offer runs only what its label says, and only a read** (`answer`, below);
its `fn` opens or types, and what runs it is a press there. A shell command is typed and never run. `tone: 'production'`
is violet. It is asked once a block, and again when the chat's `x` or its branch changed, so
an answer that waits on your server part is fine: the button comes with it.

With `answer(box, block, at)` (API 13) the press says what it found under the block, in the transcript and over Claude's
terminal:

```js
{
  label: 'Run on orders · dev',
  first: [{ id: 'dev', t: 'dev' }, { id: 'staging', t: 'staging', sub: 'this chat speaks of it' }],
  fn: ({ text }) => acme.openTab(chat.id, 'query', text),
  async answer(box, { text, pick }, at) {
    const rows = await acme.api('/read', { sql: text, env: pick });
    if (at.where === 'beside') return acme.openTab(chat.id, 'query', text);
    box.innerHTML = table(rows);
  },
}
```

- The board has the card, its place, *Run again*, *Stop*, *Put it away* and the words of what went wrong (a rejection's). It is in the
  page's memory alone, and `box` is as you left it when the button is pressed again: the button asks who answered, with
  the row picked, and another plugin's answer starts a card of its own. Eight rows at most; more is for a tab.
- `first`, where you are not certain, is asked before anything runs; the row picked comes as `block.pick`.
- `at.where` is `words`, `terminal`, or `beside`: no room for a card, so open a tab. `at.beside()` puts the card away once
  a tab has what it shows; `at.menu(rows, button)` is the menu of its ···; `at.signal` says when nobody waits any more.
- In another chat by the time an offer calls `openTab`, you are not pulled back: the tab opens once you are back there, and
  `openTab` answers then.
- `fn` beside an `answer` is the second way, *Open it, not run*, under ▾.
- To give what it shows to Claude, `giveToChat(chat.id, { text, seen: [[cell, value], …] })`: with every value whole on
  screen there is no sheet. Put rows in a fence that says `rows`, and ⇧⌘F keeps none of them.

### On a card

Every plugin's `under` shares **one line**, plain and grey, in the row *Same height* keeps for a PR's move, so a card is
as tall with it as without. A few words, then: the first two plugins' are shown and the rest counted (`+1`, their words
in its tooltip); one beside a PR's move, or the chat's last word at *One line*. *Compact* with no *Same height* keeps no
row: they show there beside a move alone. A chat that is done or snoozed says none. What does not fit goes in `props`,
the open chat's properties; *Settings › Plugins* has a switch a plugin to keep it off cards.

`wrong: true` (API 10) is for what is wrong with this chat's own work: it comes before the other plugins' words, in the
board's violet. Never red, which is a chat asking, nor for what is only news of its repo.

`mark` is for what a chat has or came from, which a word would say the same on every card: a glyph in the top row, after
the worktree's, one a plugin, `icon` a 16 px stroke drawing as a place's. A press opens its `href`, else its chat.

Both are part of the card's markup, so nothing in them ticks; they are asked again on each draw, and `handle.redraw()`
asks for one. `tip` is the tooltip, a mark's also what a screen reader says. The words are a `.xund` and a mark an
`.xmark`, each with `data-plugin="<name>"`, and `data-key="<key>"` when it gives a `key` (named as a tab kind is), for
your CSS.

### In the chat's header

```js
head: chat =>
  news(chat) && {
    marks: [{ mark: 'on', leg: 'gone' }, { mark: 'gate', leg: 'gone' }, { mark: 'part', level: 'low' }, { mark: 'off' }],
    words: '1 of 3 on staging',
    label: '#12: merged, 1 of 3 on staging, not on production',
    tone: 'news',
    open: (box, { handle, shut }) => draw(box),
  },
```

`head` (API 13) is for one thing: where this chat's work is, while that is news. Null the rest of the time: a mark that is always there is
read by nobody. It stands after the PRs' squares, a few of the six marks on a line and 24 characters. `news` is full ink, for the
first minutes after it moved; `warn` is amber, for what is broken now and theirs; `old` fades what was read too long ago.

A press opens a box under it, empty and yours, in the marks' own parts (below); Esc, a press outside, another chat or `shut()` closes it, and
`close` of what you returned is called, once; when `open` is async and the box was shut before it answered, as soon as it does. A row in ··· opens it too. When the row is short the words go first, then all but one mark, and in the narrowest column that one, the row in ··· left: an amber
one keeps its words longest. The board keeps the marks from draw to draw, so give the same number of them and the ink runs on.

### The marks

Six marks and the parts that go with them are the board's own CSS (`public/css/marks.css`; API 13), so a plugin's box, tab or
strip says a thing with the shape the chat's header has for it:

```html
<div class="pxmcard">
  <h3 class="pxmsay">On its way to staging</h3>
  <p class="pxmwhy">1 of its 3 pods runs #12.</p>
  <span class="pxmline" aria-hidden="true"
    ><i class="pxm" data-m="on"></i><s data-l="gone"></s><i class="pxm" data-m="part" data-p="low"></i
  ></span>
</div>
```

`data-m` is `on` (there, or done), `part` (on its way: `data-p` `none`, `low` or `high`), `off` (not there), `broke` (`data-now`,
amber, only while it is still broken and theirs), `gate` (one hands it on, the next takes it: `data-shut` while nothing passed) or
`unknown` (nobody could look). The line after one is `gone`, `road` (the way ahead) or `guess`. Change the attributes in place and the
ink runs on once; a node drawn anew stands still. The rest: `.pxmsay` and `.pxmwhy`, the sentence and why; `.pxmstops` with a `.pxmstop`
each (`.pxmat`, a `b`, a `small`), a `button` only where it opens something, and `.pxmmany`, a row each of several; `.pxmprod`, violet, for the word
production; `.pxmstrip`, bars `<i style="--v: .4">` before and `.after` a moment (`<em style="--at: .7">`), a stretch nobody read `.gap`, with
`.pxmends` under it; `.pxmacts` with `.pxmbtn` (`.go` the one to press, `.bare`) and `.pxmend`, how old it is; `.pxmfoot`, a tab's foot;
`.pxmunder`, one line at a page's foot. `.pxmold` on any of them fades what was read too long ago. `.pxmbase` gives a frame of yours the marks' tones: set
`--pxm-on` to its ground when that is not the page's. Marks are `aria-hidden`: say it in words too.

### Links of its own

```js
schemes: [{ scheme: 'acmeapp', open: (url, { chat }) => acme.openPlace('envs') }]
```

A link `acmeapp:…` — a reply's own, one its `links` matcher makes, its card line's `href` — is kept in the transcript,
and a click on it is the plugin's `open`, with the chat it was in, never the system's or the browser's. A scheme is one
plugin's, the first to claim it; the web's, mail, files, a script's and the editors' cannot be claimed. A scheme no
plugin claims loses its link. The transcript is drawn as the plugin finds it: `relink()` draws it again.

### A place

```js
places: [{ id: 'devices', title: 'Simulators', icon: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.8"/>',
  area: 'list', open: (box, handle, arg) => {}, again: arg => {}, close: () => {}, back: () => false,
  count: () => 2, asks: () => false }]
```

A button on the rail after the board's places, a row in the launcher. `area` is `list` — the list's column, as Find in
every chat, the list's bar naming it with its count and the way back to the chats — or `main`, both columns as a
sheet, as Skills, Esc and a chat opened giving them back; `back` is asked first on Esc, and `true` says it stepped
back within itself. Its box is the plugin's while it is open, emptied when it shuts; one place is open at a time, the
board's or a plugin's.
`icon` is a 16 px stroke drawing, SVG shapes alone. Its count is on its
button, red only while `asks` says something asks you; a count that is not a positive whole number (0 among them)
is none, and draws no figure. *Settings › Plugins* has a switch a place for its button: one kept off the rail is still
in the launcher and opened by `openPlace`, and its button is back while it is open or `asks`.

`under: 'envs:list'` (API 13) stands a place under another's button, another plugin's too: the rail has one button for
them, and a press on it opens a menu, that place first, then each under it with its `says()` — a few plain words, 40
characters at most, from what it knows already — and a pin that puts its own button on the rail. `order` is its row, the
least first. The button's count is its own place's and nobody else's: what is under it that has to be seen `asks`, which
puts its red button on the rail, or is counted by the one on top (`handle.ask`). While the one on top is not on the
board, or is kept off the rail, each has its button as if it had no `under`; one deep, so a place that stands under
another holds none.

In the app's window the three lights stand over a `main` place's top left corner. Your head makes room for them with
`padding-left: calc(16px + var(--lights-room, 0px))`: nothing in a browser, in full screen, or on a board older than the
variable. The lights' middle is 20 px under the place's top, and what is empty of the top row drags the window.

`openPlace('devices', arg)`, from any plugin, and a banner's click hand `open` something: plain JSON, a copy. Open
already, the place hears it by `again`; one without `again` is shut and opened anew. From the rail, `arg` is undefined,
as it is when the board is loaded again and opens the place it was on.

### The bar of a tab

```js
const bar = handle.bar(box.querySelector('.head'), {
  title: 'orders.sql',
  sub: 'staging · 12 rows',
  lead: [{ id: 'db', t: 'orders', menu: true, fn: ({ at }) => handle.menu(databases(), at) }],
  items: [
    { id: 'run', t: 'Run', key: '⌘⏎', fn: run },
    { id: 'wrap', t: 'Wrap', on: wrapped, fn: wrap },
    { id: 'again', t: 'Read it again', ic: RELOAD, bare: true, fn: read },
  ],
  more: [{ t: 'Copy as CSV', fn: copy }],
});

bar.set({ ...spec, sub: 'staging · 40 rows' });
```

One row, 36 px, under the strip: the same the changes, the timeline and the sub-agents have, so a tab of yours needs no
toolbar of its own (API 12). Give it an empty box at the top of your tab. Short of room it gives way in one order: `sub`,
part by part from the last; the title, cut; `items` from the last back; then `lead`. What went is in its ···, before your
`more`, so put what is pressed most first. `on` is a button that stays pressed, `off` one that cannot be, its words why.
`tone: 'production'` is violet: for what only reads production.

### A row of choices

```js
const row = handle.choices(head.querySelector('.row'), {
  id: 'stage',
  label: 'Stage',
  options: [
    { id: 'alpha', label: 'alpha' },
    { id: 'staging', label: 'staging', short: 'stg', apart: true },
    { id: 'live', label: 'live', visit: true, say: 'read-only' },
  ],
  line: place.querySelector('.line'),
  dot: id => trouble[id],
  onChange: (id, { visit, was }) => draw(id),
});

draw(row.value);
```

For the few things a place is about — stages, regions, accounts —, drawn by the board so every plugin's is the same.
**What you press is yours in every place whose row has that `id`**, any plugin's, over a restart; a visit is not:

- an option that says `visit` is ever one: apart, violet, a lock, no key, over when the place is left, never kept;
- `at: 'alpha'` opens the row on that one as a visit, `from` in the words of the line (`'an alert'`), with a way back and
  *Stay on*. For what the place was opened with: `at: arg?.stage`, and `row.go(arg.stage, {visit: true})` in `again`;
- `off(id)` says why this place cannot do one: dimmed, the words on a hover, and the place opens on the last one it can,
  the line saying so. `dot(id)` says what needs you there, an amber dot. Both are asked again by `row.redraw()`;
- `all: 'All'` adds a button for all of them, `start: 'all'` opens on it. It is this place's own; `row.value` is `'all'`.

⌃1 to ⌃9 press them in order while the place is open. Short of width the names shorten (`short`), never their order.
Put the row in a box of its own in a head that is `display: flex; flex-wrap: wrap`, and give `line` an element under the
head for its words. Make it once, in `open`: `onChange` is for what comes after, so read `value` first. Made again while
the place is open, it stands where it was. The board closes it with the place, as it does the two below.

### An editor, and JSON to read

```js
const editor = await handle.editor(box, {
  lang: 'sql', // or json, text
  value: 'select 1',
  complete: ({ word, text, pos }) => [{ label: 'orders', kind: 'table', detail: '12 columns' }],
  onRun: (text, selected) => run(selected || text), // ⌘⏎
});

editor.mark({ from: 14, to: 20, message: 'No table is called that' }); // null for none
```

CodeMirror in the board's colours, fetched the first time one is asked for: several cursors (⌥-click, ⌃G the next match,
⇧⌘L every one), brackets, undo, its own find on ⌘F. It fills its box and grows with its text: a `max-height` on the box
has it scroll. `complete` is asked as you type, after a dot and on ⌃Space; SQL's own words come by themselves. A mark
goes once what is in it changes, and its words show on a hover alone, so say them in your place too. `value()`,
`set(text)` (⌘Z brings the last back), `selection()`, `focus()`, `find()`. Esc leaves the editor, the next one the place.

`handle.json(box, value)` draws a value of any size as a tree, long ones folded: a press on a value copies it, its menu
has *Copy path* and your `actions({path, keys, value})`. `find(text)` puts the pieces whose key or value has the words in
the tree's place, each under its path, and says how many; `set(value)` keeps what is open and what is searched.
`name: item => item.code` has the objects of a list go by a word of their own, not their position: drawn, searched, in
a piece's path. `first` and `hits` are how many children of a long value, and how many pieces, come before the *more*.

### One plugin and another

```js
offers: { access: async ({ role }, { from }) => ({ until: await grantOf(role) }) }

const { until } = await acme.ask('acme-access:access', { role: 'reader' }).catch(error => say(error.message));
```

Plain JSON both ways, copies. That plugin not on the board, no such offer or a throw is a rejection in words fit to be
shown; `ask` waits for the page's other plugins, so it can be called as yours loads. What the board cannot see in it: an
offer that changes something is still a press of the user's to begin with.

### A tab

```js
tabs: [{ kind: 'screen', title: 'Simulator', icon: '…', plus: chat => !!chat.cwd,
  mount: (box, { key, arg, chat, handle }) => ({ show() {}, hide() {}, resize({ width, height }) {}, close() {} }) }]
```

A tab of the chat's as its zsh is: its key `x:<name>:<kind>[:<arg>]`, kept over a reload and, in the app, over its quit
(so in a file: nothing secret in `arg`), moved between panes, closed by its ×. ＋ lists the kind unless `plus` says not
for that chat — words from it are the row's, `Run orders · #12 · staging`, where the title says too little of what a
press does (API 12) —; `handle.openTab` opens it from anywhere — another
plugin's too, as `<plugin>:<kind>` —, the chat opened and the tab in sight: a promise of the tab's key, refused with why (no
such chat, that plugin not on the board, no such kind). Its box is
mounted the first time it shows, with whose chat it is (`id`, `cwd`, `branch`, `title`) and whether a press opened it
just now (`asked`, API 12): false for one a reload of the board brought back, which starts nothing by itself. `show` and `hide` say when
it is on screen — a stream should rest while it is hidden —, `resize` its size, `close` its end.

### A page, logged in

```js
const { shown } = await acme.openPage(chat.id, 'https://admin.acme.dev/', {
  title: 'Admin',
  cookies: [{ name: 'acme_session', value: token, httpOnly: true, sameSite: 'Lax' }],
});
```

In the app, a page tab of the chat's, as a PR's is — the one it has at that page, else a new one —, the chat opened;
`shown` is `tab`. The cookies are set first, in a store of that page's own, and it loads only once they are: for the
URL's host alone (no Domain, never a parent's), kept in memory while the app runs, never on disk, seen by no other
page. A link of the page's own site that opens a new tab shares them; any other page does not. Opened again with new
cookies, the page loads again with them. In a browser, which cannot set another site's cookies, the URL opens in a new
window without them, and `shown` is `window`.

`pageIn` is the same page with no chat, inside a `main` place of its own:

```js
const page = await acme.pageIn(box.querySelector('.web'), 'https://admin.acme.dev/', { cookies });
```

In the app it is a view over that box, wherever the box is drawn and for as long as it shows: hidden, or the place shut,
the page is out of sight and stays loaded. Each call is a page of its own in a store of its own, so a new login never
meets what an older one left: `close()` the old one (four at once at most). `page.put(box)` moves it, and is what to call
when its box moved with no change of size or was drawn again; `page.nav('back' | 'forward' | 'reload' | 'external')`,
`page.go(url)` (the same host, the same login), `page.url()`, and `onUrl(url)` as it moves. A menu or a dialog of the
board's puts the page down while it is up; nothing of yours is drawn over it. The page has the keys once it is clicked,
Esc giving them back. In a browser, `shown` is `window` and the rest does nothing.

A box of a tab of yours is as good (API 12; `shown` is `tab`): one tab can say that a server starts, then show its page in
the same place. The page is up while its tab is in front, over its box, and ends as the tab closes. It has the keys once it
is clicked, or once its tab is gone to with it there already — never by itself as it loads —, and Esc gives them to
Claude. A link of it that opens a window is a tab of the chat's. The four at once are a place's.

A chat's Claude can be given a page opened with `looks` (API 12): `true` for one with nobody in it or a test person,
`'yours'` where they are in it as themselves, which the sheet then says. `page.give(chat)` is the whole of it: a picture
as the page stands, its address with no secret in it, its last errors (an uncaught one, a promise nobody caught, a
`console.error`, a file that didn't load), in the board's own sheet, typed at their press and never sent.
`page.point(chat, {onPoint})` waits for one click in the page, which the page never hears, and gives Claude that one
thing: its test id, or its role and words, where it is, a cut of the picture; asked again it is left.
`page.share(chat, {onShare})` lets Claude look by itself, for an hour at most: an eye on the tab, and Claude told in that
sheet of a command that shows it the page as it is then; asked again, or the page closed, it is over. Never a `'yours'`.
`page.picture()` is the picture alone, `{path, url, width, height}`, kept by the board for a day. Both are refused in
words once the page has gone to another host, and `page.looks` is false where the app is older or a browser shows the
page: draw no button for it then.

The URL is https, or http on `localhost`, `127.0.0.1` or `[::1]`. Up to 20 cookies: a name a token, a value
printable ASCII but `;`, 4096 characters the two; `path` `/`, `secure` the URL's https and `expires` (epoch ms) a
session's unless said. Anything else is a rejection that says why, naming a cookie by its place, never its value. An
app older than the board answers nothing: rejected after 10 s.

### A program's own picture

`surfaceIn` (API 11) is for what a page cannot draw fast enough: a simulator's screen, a video, a live map. A program of
your plugin's draws in an IOSurface and the app shows that surface, the same memory, over a box of your open `main`
place: a change is in the window's next frame, with nothing encoded, sent or drawn by the page.

```js
const screen = await acme.surfaceIn(box.querySelector('.glass'), { onShow, onEnd, onPaste });
await acme.api('POST', '/draw', { name: screen.name, word: screen.word }); // your server part starts the program
```

- **The program** includes the app's own [`mac/Sources/Surface.h`](../mac/Sources/Surface.h) (copy it), from C or
  Swift. It joins by the name (`peix_join`), gives its surface with the word (`peix_give`; again whenever it has another
  one), and says each change (`peix_changed`). `peix_hear` waits for the next event. Hand it the name and the word on its
  stdin, never in its arguments: the word is what the app knows it by.
- **What the hand does over the box goes to it**, places as shares of the picture: the button, a drag, the scroll with its
  phases, a pinch, the pointer, keys. Esc and any key with ⌘ stay the board's; ⌘V is `onPaste`. It is told when it is on
  show, when it has the keys and when it is over (`PEIX_SHOWN`, `PEIX_KEYS`, `PEIX_END`), as is the page: the box has `data-keys` while it does.
- **The box** is an empty element. The picture fills it, has its rounded corners, and follows it; a menu or a
  dialog of the board's puts the picture down while it is up and the box shows a still of it. Nothing of yours is drawn
  over it.
- It ends as the place shuts, or as the tab closes when its box is in one (API 12); the program may stay and join the
  next one. Four at once at most.
- **The app alone has it**, and only one as new as this: in a browser and in an older app it is a rejection, so have
  another way to show the same thing. Raise your `api` only if you have none.

`examples/surface` is one such program in C, small enough to read.

## Trying one

- Install your folder from *Settings › Plugins* and switch on **Watch it while you build it**: each file you save
  starts its server part again and reloads the board. The server part's output is in the board's log
  (`~/Library/Logs/peixairada.log`), under its name.
- A second board beside the daily one keeps experiments off it: `PORT`, `STATE_FILE`, `CONFIG_FILE`, `NOTIFY=off` and
  `USAGE=off` in a clean environment.
- The board's scenario harness runs a plugin against a throwaway server and fake CLIs:
  `npm run scenario -- <your repo>/scenarios/<name>.mjs` from the board's checkout, the scenario writing a setup file
  that names the plugin's folder and passing it as `meta.env.CONFIG_FILE` (as `scripts/scenarios/plugin-example.mjs`).

## Giving it to others

Put the folder in a GitHub repo, alone or beside others: *Settings › Plugins* takes `owner/repo`, a folder in it, and a
branch or a tag.

- **Everything it needs is in the folder.** The board clones the repo and runs no `npm install`: a package your server
  part imports is committed with it, in its `node_modules` or bundled into your file. One that is missing stops the
  plugin, and its row says which.
- **Name the keys you sign with**, in `.github/allowed_signers` at the repo's root, and sign what you push: the newest
  commit is the one checked. An update is then one press for whoever has it, and one not signed by those keys is
  refused. With no such file the Mac asks them again at each update ([how it is for them](GUIDE.md#plugins)).
- **Never rewrite the branch.** An update only goes forward: after a force-push whoever has the plugin is told to
  remove it and install it again. The same holds for a tag that is moved to a commit beside the old one.
- **Raise `version`** with each change worth a word: Settings says *0.3.0 → 0.4.0*, over the subjects of your commits.
- **Your CSS is the whole page's**: begin each class with your plugin's name, and select nothing of the board's.
- **An error of your page part** is in the reader's console, in the board's log (`the page (plugin): …`) and counted in
  its row: ask for that line in a report.

## The API's version

`PLUGIN_API` and `PLUGIN_API_MIN` (`lib/plugin-range.mjs`; `EXT_API` in `public/js/plugins.js` is the first again) say
what a board loads. A hook added or widened moves `PLUGIN_API` alone, and a plugin written before it goes on as it is:
raise its `api` only when it uses the new one. A hook removed, or changed so that an older plugin breaks, moves
`PLUGIN_API_MIN` past the last API it breaks; a board's own update says which of your plugins it would turn off, and is
not taken by itself while it would. Within 1.x that is not done to what API 3 to 9 brought
([what 1.x keeps](GUIDE.md#what-1x-keeps)); an experimental hook changes with a word in the release's notes, and the
minimum stays where it is, so look for one by its name before you call it.
