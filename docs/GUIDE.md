# peixAIrada — the guide

Everything the [README](../README.md) leaves out: every feature, the keys, installing in full, the settings and the
setup file, and how the pictures are made.

- [The board](#the-board) · [Beside a chat](#beside-a-chat) · [Find](#find) · [Skills](#skills) · [Loops](#loops) ·
  [The rail, the list's bar and the properties](#the-rail-the-lists-bar-and-the-properties) ·
  [Make it yours](#make-it-yours) · [Keys](#keys)
- [Chat with the people you share it with](#chat-with-the-people-you-share-it-with) · [Lunch](#lunch) · [Plugins](#plugins)
- [Install in full](#install-in-full) · [Settings and setup](#settings-and-setup) · [Hacking](#hacking)

## The board

- 🚦 **Sorted by who owes whom** — in lanes: asking you, clauding, watching (Claude will come back by itself: a
  monitor or a command still running, or a wake-up it set — *wakes at 14:30 · in 52 min*), then the rest by their last
  word — ready, and idle (untouched today and the three days before). Each lane's head wears its state's glyph and stays at the
  top while its lane scrolls under it; every row wears it too, and a reply you haven't read draws a bar
  down the row's left edge and puts the title in bold till you open the chat; its lane's head counts them (*3 new*),
  and a click on the count shows them alone; scrolled past, the list's end says how many are out of sight (*· 2 new*). A turn that ended on an API error, the token limit or a refusal, or that a restart cut off, says *stopped*
  and why on its card. *Done* is a tick you give — on its card, or ✓ Done at the top of the open chat (*Bring back* there once it is done; greyed while it is at work) — and on the chat you have open it opens the next one to do, or the home once none is left — and there, the first chat to want you again opens by itself;
  where it would end something — a watch, a command in the chat's zsh, words you typed and haven't sent — it says so and
  asks once more, and so does a delete;
  Claude Code itself deletes a chat about 30 days after its last word, pinned or not, and it leaves the board then:
  `cleanupPeriodDays` in `~/.claude/settings.json`, a number of days, keeps it longer;
  a wake-up lives in the chat's Claude, and once that ends the board has it: the card says *wakes tomorrow 09:07*, and at
  that time the board opens the chat and types it, once, however late if the Mac slept. A `/loop` with no interval goes on
  so too in [a chat that keeps going](#a-chat-that-keeps-going); in any other it ends with its Claude, and an alert says so.
  One set before the board first kept them, in a chat whose Claude has ended, does not run by itself: the card says *was
  set to wake*, and the chat's foot asks once, *Wake it then* or *Let it go*.
  After `/clear` a wake-up goes off in the chat you went on in;
  Idle and Done start folded, and a click on any lane's head folds or opens it. **+ Filter** in the list's bar shows only
  the chats Claude answered since you last looked (*New replies*), only the pinned (*Pinned only*), or only those whose
  PRs a person had a hand in. Cards are compact unless you'd rather — or large only for the chats that want you.
- 💡 **A row tells you why it's busy** — its state's glyph turns while Claude works, slower for a monitor, whose row
  keeps a light round it; a question is a red edge round the row.
- 🔔 **Alerts** — a notification when a chat finishes or needs you, one that answers you while its agents work on too;
  what the agents bring is said once the last is back. It is answered where it shows in the app: *Reply…*
  (straight into the chat's Claude, when it runs here; not over a draft of yours in its prompt, and what you wrote is
  said back to you if it could not go), *Yes* when the reply ends on a question a yes answers, which the banner then shows
  in place of the reply's start, *Done*, or *In an hour*, which snoozes the chat (a question's keeps
  *In 15 minutes*: a question wakes a snooze). The Dock badge counts the chats asking
  you and those with a new reply. The fish in the menu bar is dim when nothing wants you and full when something does, and
  its number is the questions alone; it floats belly-up if the server dies. Its menu lists the chats asking you, then
  *Show Board* and *Quit*. Settings › General has **Gather what asks nothing** (off at first): replies that only report come
  in one banner a quarter of an hour after the first, *5 chats finished*, less the ones you have read by then. A question,
  a turn that failed and a PR's turn still ring at once, and the cards show each reply as it comes. Where macOS refuses the
  app's notifications no banner comes: the status bar and Settings › General say so, and open System Settings at the app's.
- 🚥 **No title bar** (the app, in a window) — the window's three lights sit on the board's own top row, in one corner
  whatever is open, as Chrome keeps them in its tab strip. Drag the window by any empty part of that row, in every place;
  a double-click there does what your Mac's title bars do, and on a chat's title it renames the chat. Full screen,
  they come down with the menu bar. Out of it, the window comes back whole, on a screen you have.
- 🔕 **A chat muted** — its card's right-click, ··· in its header, the launcher, or *Mute this chat* on its notification: no
  banner, sound or count from it, its questions included, until you unmute it. Its card says *muted* beside the project and
  keeps showing what the chat does; a click on the word unmutes it.
- ❓ **Asking** — while a chat waits on your answer, the status bar says how many and how long the oldest has waited; a
  click lists them, longest wait first — how long each has waited and what it asks —, and a row opens it. The
  launcher's *Asking you* lists them too. Back after ten minutes away, a line over the fish names the chat that
  asked you meanwhile, with its question, and `+2` for two more; a press goes there. Nothing asked, nothing said.
- 🎣 **Gone fishing** — a quiet you choose, from the status bar's right-click or the launcher: questions still ring,
  the rest waits 25 minutes and arrives as one line; a plugin's notifications then come each by itself. Red on the
  status bar only ever means a chat is asking you (a failed update or a chat-room error is amber, with a !); while you
  fish, a chip beside it says till when, as it does for notifications off, and a click on it ends the quiet it names.
  Settings › Appearance has a trial for the fish's lane: your day as its seabed.
- 📌 **Pinned** — the pin under the pointer on a card, faint over its state's circle, pins the chat; from then on the
  pin stays there, filled. On the list a pinned chat leads its lane — asking, clauding, ready or done, as it does — the
  pinned in your order and a reply moving none of them, the rest under them by last word. The list bar's pin and count (📌 7, beside *Chats*), **⌥⌘U** or + Filter's *Pinned only* show the pinned alone, in
  your order, under a head counting who asks and who is clauding; the pin again, or ⌥⌘U, is every chat. There, drag
  one between two others to reorder; ⌥⌘⇧↑ ⌥⌘⇧↓ and the
  right-click's *Move up*, *Move down*, *To the top*, *To the bottom* work anywhere. A chat ticked there stays, dimmed,
  till the head's *Clear done*. Pin one from its card's right-click (*Pin this chat*), ⌥⌘I, ··· in its header, the
  properties' Pin or the launcher too. With a project in view, the pinned are that project's. It only filters: the
  other chats' alerts come as ever. Display's *The pin* hides the card's pin.
- 🌙 **Snooze** — a card's right-click, ⌥⌘S, ··· or the launcher puts a chat away: in an hour or three, tomorrow morning
  (Settings › Chat list says when mornings start), next week, a time you pick — or until its PR comes round to you, its
  checks finish, Claude replies or its monitor ends; 1 to 9 pick. It waits in *Snoozed*, folded after Done, saying when,
  and nothing counts it; a question from it or a word of yours wakes it. A card's moon under the pointer snoozes it too
  (off in Settings › Chat list's card). Back by itself, it is at the top of its lane, marked *back* and counted a new
  reply till you open it, with one notification. Pinned, a snoozed chat keeps its place, out of sight.
- 🐙 **PRs** — on a card, a small square for each, in the colour of **its next step**, the four that need you with a
  mark of their own: *reply* (someone wrote or pushed after your last word, or a review thread waits on you), *fix*
  (its checks fail, it conflicts or is behind its base), *review* (yours is asked, or it was pushed since you
  reviewed) and *merge* (approved, green, nothing in its way). One that waits is grey, a draft hollow, one merged or
  closed dimmed. An approval alone asks nothing of you: it shows as *merge*, or *fix* when the checks are red. Under
  the title the card says the most pressing one — `REPLY #57 · 1 comment from joel` — and, when several need you,
  counts them by step (*2 reply · 2 fix · 1 review · 2 merge*), each count a way to those PRs in the properties.
  PRs stacked on each other on
  GitHub sit together, joined by a line, base first. Past four PRs the card shows the four most pressing and how many
  more (*+8*): hover it for what they are, click it for the list in the properties. A card with one PR names it
  before its square, unless the line under the title already does. Hover a square (or the number) and it lifts, with a card about its PR: the repo and state, its
  number and title, its step and why, where its review stands and whose word that is, its threads (how many wait on
  you, how many you answered, how many are resolved), CI and whether GitHub would merge it, its place in a stack, the
  other chats that hold it — each a button to that chat —, who's on it and when it last changed; click the square for
  the PR. Rest the pointer anywhere else on the card for every PR the chat has and their latest events. The chat's header has the same squares,
  with its CI on them: a red ring when it fails, a pulse while it runs, and the number's own tick, cross or ring;
  past eight PRs it counts them by step instead (↩ 2 × 2 ◎ 1 ✓ 2), each count a way to that step's PRs.
  Its tickets are dots after them, and the git mark beside them says how many PRs there are and shows them in the
  properties (as rows under the header where the properties are put away, or the window has no room for them).
  A day after a PR merges or closes it leaves the squares for the end of that list, folded under *Merged and closed*;
  a chat with none open keeps its newest square. Settings › Chat list can put them away at once, or keep them. ⌥-click a card's ✓ or ↩ (any card, with ⌥ held at work too) to delete it from the board: its claude ends, the transcript stays, and ⌥⌘K, typed, finds it again. Ticked or deleted, its place in the list offers *Undo* for four seconds, and its claude runs on till then. *Done for good* in ··· or its right-click menu keeps a chat in Done with its PRs silent.
  Where you name in one chat a PR another chat
  opened and the chat does nothing to it, the board cannot tell work from a reference and leaves it hollow: Settings ›
  PRs can let Haiku say which. It is off until you switch it on, and nothing of a chat is read before that. On,
  Haiku reads the message that named the PR and the reply after it, both chats' titles, and the PR's title, author and
  branch, once per chat and PR — the square's card then says *by Haiku*, with an Undo.
  Take a PR off a chat from its square's right-click menu (or ⌥-click a square in the header) —
  until you name it there yourself. **A PR lives on one chat**: the one that opened it, is on its branch, pushed to it
  or reviewed it. Its move, its alert and its row on home are that chat's alone; a chat that only names it shows a
  hollow square after its own, whose card says where the PR lives, and *Make this chat its home* in the square's
  menu moves it. A reply of Claude's that lists three PRs or more the chat never touched puts none on its card.
  Wherever a PR is named — a card's lines, a row of home, the timeline — its label is a
  link to it, with a square's menu; `#12` or `widgets#12` in the transcript is one too, when the chat holds that PR.
- 📄 **Files Claude names** — a path in the transcript or a terminal is a link once the board has found the file: by its
  whole path or its end, in the chat's folder, its repo, a worktree of it or a repo beside it. A name several files have
  opens a short list, the ones the chat read or wrote first; a file on a branch alone says which. A path no file has
  stays plain text.
- 🔗 **A commit or a ticket Claude names** is a link as well, in the transcript and over its terminal, in code too: a
  commit opens on its own diff, a ticket beside the chat whatever Settings › General › Links keeps, ⌘-click on a tab behind, and
  ⌥-click takes a ticket to your browser. Only once it is known: a hash
  that git has in the chat's folder or its repo, a ticket Jira answered for. Any other stays text.
- 💬 **Chats that talk** — when one chat messages another (Claude Code's SendMessage), the card that got it says
  *← from* the chat that sent it, and its transcript shows the message where it arrived — or *queued*, while the chat
  is at work —, the sender a click away; the sender's SendMessage links back. A message is never counted as yours.
- 🤿 **Its agents, on its card** — while up to three sub-agents or teammates work, the chat's card has a row each: what it
  was asked, what it is doing, how long it has been at it, and *quiet 4m* when it has gone silent. One that finishes goes
  into a *done* row; one that fails stays until you open the chat, turns the chip red and sends an alert. Hover for its
  worktree and totals; right-click for its worktree, or to tell it something or stop it through Claude. The *3 agents*
  chip folds the rows, and the card remembers. Four or more are one line: a square each, *2 of 6 done*, *1 quiet 17m*, a
  failure first in red. A row, the line, *4 agents at work* under the transcript and *Sub-agents* in the properties all
  open the chat's Sub-agents tab. Under *Same height* rows grow the card and the line does not. Once one has ended and
  left the card, its call stays in the chat as a line of its own: *its transcript ›* still opens it. What a teammate
  writes back to the chat is a row by its name there, never words of yours: a question Claude left you still stands.
- 🗂️ **Sub-agents, on one tab** (⇧⌘A, or the header's ＋) — every agent a chat has run: its team by name, then its
  rounds, the newest first and the older ones a line each, a quiet agent leading its round in amber and one that another
  agent started under it. Pick one for what it was asked, its calls, its report or what it told the chat, and at the top
  the PR it opened and the files it edited (what a command of its wrote is not known). *Tell it…*, *Stop* and, on one
  that has ended, *Ask it more…* type into the chat's Claude and leave ⏎ to you; they are off, with why, while the chat
  runs outside the board. *Make it a chat*, on one that has ended, starts a new chat in the same folder whose first
  message is what the agent was asked and what it reported. *Reports* has what each found, one after another. In a
  narrow pane the list and the agent take turns.
- 🧬 **Workflow runs, by phase** — a run of Claude Code's scripted workflows is a group on the Sub-agents tab: its agents
  under the phase each was in, how many of each are done, the phases it has not reached. One that is over is a line that
  opens. Its agents count on the chat's card while they are out, and the chat is clauding till they end. Its script holds
  them, so there is nothing to ask of one at work.
- 🪢 **Chats under a chat** — a chat its Claude started (`claude --bg`), one you made from an agent of it, a branch: each a
  row under its card with its state and its PR, and a card of its own on the list. The Sub-agents tab lists the first
  two over the agents. A chat Claude started does not notify you when it replies — the chat that started it hears it —
  but wears its new-reply mark, and a question from it comes up as any chat's.
- 🎫 **Jira tickets** — a ticket a chat names (`ACME-12`, a link, its branch) wears its status on the card and in the
  header, beside its PRs. Set your site, email and an API token in Settings › Jira. A token lasts
  a year at most: once Jira refuses it, the status bar says so.
- 💬 **Slack threads** — with Settings › Slack on, a message of yours with a Slack link has a row under it: the thread's
  first words, who wrote them and where, how many answered. A press unfolds the thread right there. It is the thread as
  the chat's Claude read it, and says when: the board asks Slack nothing for it and keeps none of it. The thread a chat came
  from is on its card by its first words, and in its header, its ··· and its properties beside its PRs and tickets; a
  click opens it. The header's mark shows it over whatever the chat shows, a terminal too, with *Open in Slack* beside it; ⌥-click goes to Slack at once. A Slack link opens in Slack's app, at that message; ⌥-click
  opens it beside the chat, in Slack's own page, where you sign in once as in a browser. Settings › Slack turns the two round. Paste a thread's link in the launcher (⌥⌘L) or in ⌥⌘K's box, and the chat that has it comes up.
- 🧵 **Slack in Claude's own chat** — in a chat that runs here, a thread its Claude reads is a card right there, in the
  terminal: each person with their initials in a colour of their own, when, and the words as Slack sets them — bold,
  lists, code, emoji, a mention of you marked —, with the files and reactions under them. A PR or a ticket in them says
  where it stands: approved, checks failing, merged; where a plugin knows, a merged one of the chat's own says how far it is
  out as well: *merged · not on sandbox*. A long thread is folded to its
  first message and its last two, and says who the others are from until you press *more messages*. The pointer on a message
  shows *Copy*, *Give to Claude*, which has its words in the box to type them into this chat, and *Open*. A message Claude
  drafts is a card too: *Copy*, and *Send*, which names the place and sends at a second press; once sent it is one line,
  with a link to it. A click on a Slack link shows its
  thread under your message, and another puts it away; one Claude has not read is asked of Slack by that chat's own
  connector, and Claude hears nothing of it. ⌥-click, or *Open in Slack*, opens Slack. ⌃O shows Claude Code's own rows
  again. The cards wear the board's dark or light look. The board draws them with
  [a small plugin of its own](#what-a-claude-the-board-starts-is-given), while Settings › Slack is on. A chat that was
  already running has it once it is resumed, one a `task` started too.
- 🗂️ **Slack cards the board draws** — on trial, off until Settings › Experimental has them on:
  the same cards over the terminal's own rows, in the board's type, scrolling with the chat. *Edit* turns a draft's words into
  a text box in its place, and *Put Claude's back* undoes it; Esc gives the keys back to Claude. A thread's
  card has a box to answer in: *Send* says where it goes, and a second press sends your words to that thread, by the same one
  call as a draft. Words not sent are there after a reload, and in the app after it was quit.
- ✏️ **Slack drafts** — a Slack message the chat's Claude drafts is a box in the chat, and in its ··· and properties:
  to whom, in which thread, and the words, yours to edit and copy. Where Claude's own chat does not draw it,
  the last one has a line under the terminal for a day: a press on its words opens the box, *Send…* and *Copy* are beside them, and × puts the line away
  for good, not the draft. *Open the thread* goes to the draft in Slack, an edit of
  yours copied to paste over it. *Send…* says where it goes, and a second press sends it: a small claude makes that one
  call through your Claude's Slack connector, once, with exactly those words, in about 10 seconds. It goes as you, and
  Slack writes *Sent using @Claude* under it. Nothing is sent without those two presses. A draft with files says how many, on each of its forms, and has *Open in Slack* in place of *Send*: the connector sends words alone. *Reply in its thread…* asks the
  chat's Claude for a draft: the words are typed into its box, for you to say what to reply.
- 🏁 **A last word to the thread** — once every PR of a chat that came from a Slack thread is merged, the foot of the
  chat and its ··· offer a line for the thread, for three days after the merge. *Write a line* has a small claude write it, by your own instructions for
  Slack messages, in a few seconds. It is a draft like any other: edit it, and two presses send it. It says merged and
  no more, for the board cannot know what is deployed. *Not this time* puts it away for good.
- 🌊 **Slack catch-up** — a block on Home, with Settings › Slack on: *Last hour*, *Since your last full look* or *Today*,
  read when you press it. A look that leaves something out since the one before (the last hour, on a Monday) does not
  move that. Three groups: what waits on you, what asks you, what is good to know, each row with who, where and why it
  is there, and a haiku under the count. A small claude sorts what your Claude's Slack connector finds. The board then
  checks each row itself, against Slack's own answers, GitHub and your chats, and leaves out what is merged, approved,
  reviewed or answered by you, and bots; *left out as done* shows those, each with its reason. A row opens its message.
  *Start a chat* begins one on its thread, `check <link>` its first words, in the folder the thread's PRs, repos and
  tickets point to, or in one you pick. It takes a minute or two and about 2 cents. Nothing it read is stored.
- 🔔 **New replies in a thread** — Settings › Slack › *Watch the threads of open chats*, off at first. Every 15 minutes a
  small claude reads what is newer in the threads your chats came from: the 8 latest, of chats not done, muted or
  snoozed, with a word in the last three days. The card and the header then say *2 new replies*, till you open the
  thread or the chat's Claude reads it. Nothing notifies you and Claude is not told. A look takes about 10 seconds and
  costs a cent or two. There is none in the loops' quiet hours, nor while you are away from the Mac.
- 🎨 **Projects** — folders, or named sets of folders, each in a colour of your choosing.
- 🐛 **A chat's icon and colour** — click the mark between the project and the title in its header (its icon, once it
  has one), right-click its card › *Icon and colour…*, or ⌥⌘L › *Icon…* or *Colour…*. One popover: whose colour, this
  chat's or all of its project's, in Claude Code's eight colours or any; then every emoji, the cursor in its search — ⏎
  takes the first found, and an emoji typed or pasted is taken at once. The ones its title calls for and your recent
  ones come first, one skin tone is kept, *More…* opens the Mac's own picker and *No icon* takes it off. For a chat
  about someone, the icon can be their **GitHub face**: the people on its PRs are a row of their own, a search finds
  them by name beside the emoji, and **@** finds anyone else — by name in your chats' repositories, or by their GitHub
  login. A title that starts with an emoji wears it as its icon, and Claude Code's `/color` colours its chat until you
  give it another. Settings › Chat list › *Icons from titles* gives every chat with none the one its title calls for.
  The icon also starts the window's title and the chat's notifications, a face there as its `@login`.
- 🏠 **Home** — with no chat open (⌥⌘0, or Home on the rail, its name saying how many things want you): what wants you, and why.
  Under a band of sea — a boat for each chat at work, a buoy for each question, in the light of the hour where your
  time zone's city is: dawn, day, dusk, or night under tonight's moon, the boats and buoys lit and a lighthouse on the
  point; it changes only when home comes back, never while you look — every project's chats that want you,
  each row saying it (the question itself, every PR that needs you by step — *reply*, *fix*, *review* —, the reply,
  why it is back), the PRs that are ready to merge in rows of their own (said, never counted), how many
  reviews and fixes wait in PRs besides, then the chats at work
  with what each is doing, lunch, and your day in a sentence. A row opens its chat.
- 🐟 **It moves when something happens** — counts roll to their new value, a ✓ draws itself, an answered question's
  ring closes in, a PR's CI is drawn in as it lands; a clauding card names the tool it is running, a monitor's card
  its newest event; a pixel fish in the status bar swims faster the more agents are at work, and the fish atop the rail
  floats belly-up while the board has lost its server; a chat made a goal has its plate stamped on, and each part done
  pops as it turns gold. In the app the trackpad bumps as a divider snaps; sounds, if you switch them
  on. All of it stills under the system's *reduce motion*.
- 📊 **A status bar** — along the window's foot. On the left what waits on you: what asks you, the quiet you are in —
  notifications off, refused by macOS or gone fishing, one chip whose click ends it —, the chat (if you have one); then the
  people on the PRs of the chats in view (GitHub's mark unfolds their faces; a face narrows the list to that person's
  chats, and again lets go) and the fish's lane. On the right the machine: GitHub not read, with why and
  since when, since the PRs then stand as they were (a click asks again; Home says it too), Jira refusing your token, a repo being cloned, the board's own
  update, loops held back, Ronaldo's goat — the goals still to go for 1,000, read from Wikipedia, its click the
  statistics there, off from the bar's right-click —, CPU and memory (a tag and a pie, the figure from 80 % up and
  under the pointer), your plan's limits, a meter per window, each named — 5h, the week, a cap in money; on a plan
  where a model has a week of its own, W the week and F Fable's —, keeping the Mac awake — one cup whose word says
  which of three holds and whose click picks one: sleeps as usual, awake while the board runs, or awake with the lid
  closed too (by Touch ID where sudo takes it) —, and the time.
  Narrow, the bar gives way in order — the fish's lane, then words to their glyphs (the faces to GitHub's mark), then
  the meters' figures, then their names, then the faces — and the asking count and the clock never go. A click on the
  usage (there once Settings › Usage › *Show your plan's usage* is on) opens its panel (a page on a tab steps aside for it; the keys go into it, and Esc puts it away; the launcher's
  *Plan usage* opens it too): what is so (a limit reached and when it is back, else the window furthest ahead of its
  clock), each window's use against an even pace (where it would be by now, spent evenly) — in dollars for a cap in
  money; extra usage on an Enterprise seat by the month Anthropic documents, from 00:00 UTC on the 1st, and
  there, off, once it has run out or is turned off after some was spent —, its graph
  over time — up to now or the whole window, a click on its *now*; to what is in it or to the cap, a click on its top
  — and the windows before it (‹ ›), the week by product, and your chats' tokens by project. Nothing in it is a
  forecast: every number is the usage call's or the clock's.
- 🎭 **A new chat as an agent** — ⌥⌘N's *＋ new chat* (and its *new chat — no folder*) ends its line with *as Claude ▾*: click it, or type `@`, for the
  agents a chat there can be — the folder's own (`.claude/agents`), yours, your Claude Code plugins' and Claude Code's — and ⏎ takes
  one: the chat runs as it from its first word (`claude --agent`), its prompt, tools and model. The next new chat in that
  project starts on the agent you took. A PR's *Chat ▾* and ⌥⌘L by an agent's name start one too; the chat wears `@name`
  on its card and in its header, and a resume brings it back as that agent.
- 🖱 **A press on a link** — in the transcript, a terminal or a card, a click opens a file, a GitHub page or a page of this
  Mac beside the chat; ⌘-click opens it on a tab behind, and you stay where you are; ⌥-click opens it outside, in your
  editor or your browser. Any other site goes where Settings › General › Links says. Rest on a link and it says where it goes.
  A file you download from a page beside the chat goes to your Downloads folder, and the board says so, with *Show in
  Finder*; one the page starts by itself is not saved.
- 🗂 **A file beside the chat** — ＋ › Its files lists the chat's folder; a file opens in the same tab, and Back returns.
  Code is in colour, a document is drawn (Source shows its text), CSV is a table, JSON a tree, a picture a picture, and
  a log is followed at its end. The next file takes the same tab, its name slanted, until you scroll in it or
  double-click its name. It follows what Claude writes and holds the line you read. In a file's text (Source, for a
  document) a bar marks what changed since your last word, and **changed** goes to the next. Press or drag over the line numbers, or select words, and Give to Claude
  names those lines; words selected in a document go under its name as a quote. Edit opens your editor there; ⌘F finds in it. Nothing in it is ever written.
- 🔒 **What a file's tab won't show** — an `.env`, a key, a file of credentials or a text with a token in it stays covered
  until you press Show.
  Claude Code's own keys and the board's folder are never shown, nor is a file outside the chat's folder and repo that
  neither the chat nor you have named: one you type in ⌥⌘L or a new tab opens wherever it is. A restart of the board's
  server forgets those: the tab says so, and its box opens the file again. One past 2 MB shows its end.
- 🌐 **A page, a PDF or a video of a file's** — an HTML file Claude wrote is shown as the page it is, with the styles,
  scripts and pictures beside it; Source shows its text. It is cut off from the board and from the internet until you
  press **Allow the internet**, for that file alone, and it can never read your other files. A PDF and a video open in
  the same tab. In a browser instead of the app, Open puts them in a window; in Firefox and Safari, which cannot be told
  to cut a page off whole, its scripts run only once you allow it the internet.
- 📎 **Give to Claude** — what stands beside a chat goes to its Claude from one sheet: the very text, yours to change,
  with any character that doesn't show written out. ⌘⏎ types it into the prompt and leaves the keys there; sending is
  yours. A short answer already whole on screen beside the button goes with no sheet. Rows given are left out of ⇧⌘F. A chat with no Claude running is resumed first, and one that asks you something takes no words.
- 📷 **A page, given to Claude** — a page this Mac serves, beside a chat, has Claude's mark after its address: a press
  takes a picture of it, its address with the secrets left out and the last errors it met, all in that same sheet first.
  With *Pointing at a page, and sharing its tab* on (Settings › Experimental), the mark beside it waits for one click in
  the page instead, and Claude is told which thing you mean: its test id or its
  words, where it stands, and a cut of the picture (Esc leaves it). A tab's right-click has both, and in a narrow pane
  the second is there alone. The picture is kept for a day. A page on the web, where you may be logged in as yourself, has
  no such button.
- 👁 **Claude looks by itself** — on trial with it: *Let Claude look at it by itself…* on such a tab's right-click shares that one tab: Claude
  is told of a command (typed, not sent) that shows it the page as it is then, as often as it needs. The tab wears an eye
  while it is shared, filled while Claude looks. A click on the eye ends it; so do its tab closed and an hour.
- 🤝 **One chat to another** — right-click a card: *Send to this chat…* writes your words into its Claude (a chat
  with no Claude running resumes in a drawer with them, one with a draft of yours in its prompt takes none till you send
  or clear it); ⌥⌘L's *Send to a chat…* picks one. A chat running in iTerm or
  VS Code is out of reach, and says so. *Merge with…* takes two or more chats into a new one: the board writes where
  each stands — Claude Code's own recap where it has one —, you read and change it, pick the folder, and Start opens
  the new chat with it as its first prompt; the old ones are then done for good, each tied to it (one at work stays
  as it is). *Fold into…* types one chat's
  handoff into another's Claude — not sent, for you to read and send — and ticks the first one done for good, so a move on
  its PRs, which go on in the other, never brings it back; or drag its card
  onto the other: the chat it would go into lights, Esc puts it back, and letting go asks before anything happens. *Branch from
  here* (a card's menu, or the chat's ···) opens a copy of the chat in a drawer of its own, to try another way while
  the first goes on as it was. A copy Claude Code made itself (`/branch`, `/fork`) is tied the same way, and one `/bg` sent off goes on:
  the chat it left is ticked done, and its bar opens where it went. A card says no word of its ties: its right-click
  menu and the chat's ··· list them, each opening its chat, and a card's branches are rows under it.

<table>
  <tr>
    <td><img width="380" src="shots/cards-dark.webp" alt="Cards: asking, working with your move on its PR, three sub-agents, and a monitor"></td>
    <td><img width="380" src="shots/timeline-dark.webp" alt="The timeline swelled under the pointer, every day's label out"></td>
  </tr>
  <tr>
    <td align="center"><sub>asking · clauding, your move on its PR · sub-agents · watching</sub></td>
    <td align="center"><sub>point at the scrollbar and the days come out</sub></td>
  </tr>
</table>

<p align="center"><img width="760" src="shots/home-dark.webp" alt="Home: under a sunset at sea, what wants you and why, the chats at work, and the day in a sentence"><br><sub>⌥⌘0 — home: what wants you, and why</sub></p>

## Beside a chat

Each is a tab of the chat. The column is one pane, or splits into panes — side by side or stacked — when there's more than one thing to look at: the first tab beside the chat splits it in two. With the column one pane, **＋** at the right of the chat's header lists every kind of tab, each with its key, and a zsh in a new pane beside or below; split, each pane's strip ends in a + of its own, the same list, and what it opens lands in that pane — a tab open in another pane comes over. A tab is there the moment you ask for it. What takes longer than a blink says what it waits for — a zsh, the editor, a page, a repo being cloned first —, after three seconds how long it has been, with *Cancel*; what fails stays with the reason and *Retry*, and a page you followed to nowhere has *Back to the page*. A line along a page's tab is how much of it is in. Up to sixteen pages stay loaded behind the ones you see (the editor counts for four), so one you return to is as you left it; when macOS says memory is short the board keeps fewer, never letting go of one in sight, and a page let go of opens again at the address it was at. Resuming a chat keeps its words on screen until Claude has drawn its own.

A new tab's box and ⌥⌘L open whatever you type: an address, a port (`3000`), a PR (`#13`, or `shop#13` for another repo's), a ticket (`KEY-123`), a file by its path (`src/cart.ts:42`, `~/notes.md`) or by any part of its name in the chat's repo, a tab already open, one of the newest files in Downloads (*downloads* lists them) — and, last, the web. The first row is what ⏎ takes. A file opens on its tab beside the chat, at its line, one on a branch alone from that branch; from ⌥⌘L, ⌘⏎ opens it on a tab behind and ⌥⏎ in your editor. Downloads is read only when you open a new tab, or type in ⌥⌘L with a chat open; macOS may ask you once, and a no is taken: the rest works without it.

In the app the tabs, their order and the panes are there again after you quit it and open it: nothing in them loads until you look at it, and a page opens where you had followed it to. Left out are a new tab with nothing on it, a page a plugin opened logged in, an address with a password or a token in it, and a zsh that has ended. In a browser a new window starts with none.

The tab in front shows its × at its right, the others theirs under the pointer; the chat's own tab has none, since ✓ Done is what ends a chat. A zsh closed by its × or ⌘W leaves *zsh closed · Undo* in its place for ten seconds, and keeps running till then: Undo brings it back as it was. ⇧⌘T brings back any tab you closed, the last one first, in the pane and the place it had — a page at the address it stood at, a zsh within its ten seconds; ＋'s list names it. The pane the keys are in has a line in the chat's colour along the top of its strip, and its front tab's mark in that colour; the others' are grey. An empty pane offers the same kinds as buttons, or takes a tab dragged onto it. A right-click on a tab, or the control at the end of a pane's strip, opens its menu in words — close it, move it to the other pane, split right or below with it, fill the column, back to one pane, close the pane —, each row with its key, and each in ⌥⌘L too. Beside it, the layout control's icon is the column's layout, and its list a picture of each — One, Side by side, Stacked, with their keys —, past two panes a grid, with Tidy. When the header is short of room, what gives way first is the PR's reason, where the properties beside the chat say it; then Done's word; then ＋ and the layout, which become rows of ···. In a web page, ⌘-click a link to open it on a tab beside the page while you stay where you are, as in a browser; ⇧⌘-click opens it and goes there.

To split by hand, as in iTerm, ⌘D opens a zsh in a new pane beside the one you are in and ⇧⌘D one below it, whatever its shape; the pane keys below work in the chat while it has those panes, and once it is back at two ⌥⌘↑ and ⌥⌘↓ change chat again (in VS Code Web the two keys are its own). With Settings › Terminal › *Auto-tiling* on (it is off at first), every new zsh or vim gets a pane of its own without asking, split from the one you are in along its longer side — a wide one side by side, a tall one stacked, as i3's autotiling does — so every terminal stays in view; ⌘2 or ⌥⌘2 turns a split after. There ⌥⌘↑ and ⌥⌘↓ go to the pane that way, ⌥⌘← and ⌥⌘→ go through the tabs and on into the pane that way at the end of a strip, and ⌥⌘⇧ and an arrow move the pane there. ⌃⌘← and ⌃⌘→ go round the tabs of the pane you are in, and ⌥⌘⇧T opens a zsh as one more of them rather than a pane of its own; ⌃⌥⌘T does the opposite, taking the tab in front out into a pane of its own. Tabs stand by kind, in the order you opened them, until you drag one along its strip: a line shows where it goes, the order is yours from then on, and what you open next goes to its end. A tab can be dragged further, with one pane too: held a moment at the edge of a pane, the edge says *Split right* (left, above, below), and let go there it gets a pane of its own on that side (Settings › Terminal › *Split by dropping a tab on an edge* turns that off); over another pane it says *Move here*, and over that pane's strip the line shows the place. A pane moves by the grip at its strip's left, with no key held — or hold ⌥⌘⇧ and the pointer becomes the move cursor, four arrows, to press anywhere on a pane — and drag it onto another pane's middle or its tabs to put all its tabs there, or onto its edge to put it on that side. When the panes have got out of shape, *Tidy* in the layout control's list puts them back in order: Claude's on the left, then each next one the left or top half of the room left, so the bigger ones sit left and up, every split even.

<img src="shots/chat-dark.webp" alt="A chat with Claude Code resumed in the left pane, the PR's state and CI under the header, and the repo open in VS Code Web on the right">

| Key | Beside the chat |
|---|---|
| ⌥⌘C | 🖥️ **Claude Code itself** — the real terminal: resume any chat, or take over one running in iTerm or VS Code. One running in a terminal or VS Code says so on a bar under the chat, Take over beside it, and what ends with it: a reply, a question, a command it runs; one in the background (`/bg`, `/fork`, `claude --bg`) has Attach, which opens it here and leaves it running when the drawer closes. A chat whose Claude has ended resumes on a click (or ⌥⌘C), cloning its repo first when its folder isn't checked out, and making its worktree again when that was removed (on the chat's branch). It survives the board's restarts. `/voice` works in it: the first time you talk, macOS asks for the microphone for *Claude Code* itself, under System Settings › Privacy & Security › Microphone. |
| ⌥⌘T · ⌘T | 🐚 **A shell** in the chat's folder, on a tab of its own — ⌘T opens another, or on a web page or a file a blank tab, its address ready to type into. ⌘W closes the tab you are in. |
| ⌥⌘G | 🐙 **The PR on GitHub** — its page on a tab (a square in the header opens it too); its state, its CI and what it needs in the properties. With several, ⌥⌘G again from one picks another. |
| ⌥⌘E · ⌥⌘V | 🧩 **The in-app editor** on the chat's folder, on a tab: VS Code Web, or vim in a terminal (Settings › General › In-app editor) — or ⌥⌘V, the folder in the external editor: VS Code, or Zed (Settings › General › External editor), in its own window. A file path clicked in a chat opens there at its line, in the terminal too, where it is broken over two rows or has a name of its own. |
| ⇧⌘C | 🔀 **The chat's changes** — this turn's edits, committed or not, everything uncommitted, the branch against its base, or a PR's, as a diff, the scope picked from the bar over it. Commit… and Push type into its shell; a note on a line goes to Claude. ⌥⌘D, its key until 1.0, is macOS's own for the Dock: it works here too once you turn that off (System Settings › Keyboard › Keyboard Shortcuts). |
| ⌘2 · ⌥⌘2 | ◫ **Split** the column side by side, or stacked; drag a tab across, ⌘0 keeps the pane you are in alone. Press a tab's key again from it (⌥⌘C, ⌥⌘T, ⌥⌘G, ⌥⌘E, ⇧⌘C) and its pane fills the column (⌥⌘G with several PRs: their picker first); once more, all are back. |
| ⇧⌘⏎ | ⛶ **The pane you are in fills the column**, as iTerm's Maximize Active Pane: the rest wait behind it and the chat list stays; again, all are back. Split, each strip has a fill button too; a pane filling the column says *1 of 3 · Show all* on its strip, and a click there brings the rest back. In a drawer it never sends your draft, and neither does ⌘⏎. |

Changes, the timeline and the sub-agents have the same bar over them, one row of it. What it has no room for in a narrow
pane is the first thing in its ···, never gone. The files of a diff are a list beside it in a wide pane, a menu of the bar's
in a narrow one. One commit opens in the changes too, only to be read: its message, who wrote it and when, its diff; ⇧⌘C
is the folder's changes again.

What you open has the keys: arrows and space scroll the changes and the timeline, and Esc gives the keys back to Claude. So does
a letter typed there, which goes on into the prompt, unless Claude is asking you something.

**A command Claude wrote** is typed into the chat's zsh, its lines kept, and never run: ⏎ is yours. Comments and drawn
prompts are left out, since zsh would read them as commands. A `<blank>` is left selected, and what you type takes its
place; run as it is, it is a wrong name, never a file read or written. A command that starts with `!` goes into Claude's
prompt, not sent, and never after a draft of yours. One with characters that don't show is shown whole first, each marked.
Once you pressed ⏎ and it ended, its button is **Give to Claude**: what it printed, from its line to the next prompt, shown
whole first since it can hold a token, then typed into the prompt, not sent. A long one goes as its first line and its end,
and says how many lines were left out. ⇧⌘F never finds it.

**⌥⌘⏎** takes what you have selected, in the transcript, in Claude's terminal for as long as it is lit, or in a file's
tab, the changes or a zsh while you are in it; with nothing selected, the last reply's query or command. A command goes into the zsh, a query to the plugin that takes one. When the
reply has several, a short list, a digit or ⏎ to pick. It never sends what you are typing, and runs nothing but a read a
plugin's button names. The same queries and commands are at the top of ＋, a row each with its first line, for when the reply has scrolled away.

**A small button on each query or command** does the same, by the code, once Settings › Experimental has it on: over Claude's terminal on its last reply, and on
every block of the transcript. ▾ on it is what else can be done; violet is production. It keeps out of the way of a
selection, of the wheel, of Claude's own panels and of a question.

**A plugin's button can answer in place**: it runs the read it names, and the answer stands under Claude's words, in the
transcript and over its terminal, going where they go. The button, and ⌥⌘⏎ with it, is then *Run again*, the same read by
who answered it, and *Stop* while it reads. ▾ puts it away, as do the card's ··· and ⌥⌘⇧⏎, the last one first; a reload
has none, and it is Claude's only when you give it. In a low window it opens beside instead.

GitHub and VS Code open in the chat in the Mac app; in a browser they open in a tab of their own. In the app GitHub's pages
open on a tab of the chat and every other page in your browser, a link out of a page to another site too; Settings ›
General › Links keeps more sites in the board (an address's start each, like `github.com/acme` or `localhost:3000`), or
every page. Any part of a card can be left out, or the age and the ✓ kept at rest: Settings › Chat list holds a card with every part on it,
and a click on one flips it. The words beside the project are parts too: the launcher a chat was started with, by its
first word (`production` for `task production-workload`, whole in its tooltip), a worktree's mark (its branch in the
tooltip), the agent it runs as, *muted*, a message from another chat and the Slack thread it came from. The PR list under the header is as tall as you drag its foot.

<p align="center"><img width="420" src="shots/changes-dark.webp" alt="The chat's changes beside Claude: the uncommitted diff of the file it edited, Commit… and Push above it"><br><sub>⇧⌘C — the diff of what Claude just did, the list hidden for the room (⌥⌘B)</sub></p>

## Find

⌘F searches what you last clicked or typed in, and the box sits there, so where it is says what it searches. ⏎ goes to
the next match and ⇧⏎ to the one before; ⌘G and ⇧⌘G do the same with the box closed. Capitals and accents don't count
(*sao* finds *São*), and the last word is there again, selected, wherever you press ⌘F next. Esc closes it. In a browser,
⌘F again is the browser's own.

- **The list** narrows as you type, in its lanes and its order, done, idle and snoozed chats too: by title, project,
  branch, PRs, tickets and your last words. A card that matches on something it doesn't show says what on its last line.
  ↑ ↓ go from one to the next, ⏎ opens it, Esc brings the rest back. The list bar's magnifier opens it too.
- **A chat** is read from its end: the newest match first, ⏎ up to older ones, a mark down the edge for each. Everyone ·
  You · Claude · Tools narrows it by who said it. While Claude runs here, its tab turns to the transcript for as long as
  the box is open, Claude working on, and Esc brings the terminal back as it was; a question it asks meanwhile shows on
  the strip above. The count is the whole chat's however long it is; its older part comes in as you step into it, or by
  the line at the transcript's top, which says when a chat began earlier than what is there and shows more at a press.
- **A shell** is searched through all 5,000 lines it keeps, from the newest up. What you had typed at its prompt stays.
- **The changes** are searched across every file, their names too, with a count on each file's head and in the list.
- **The timeline** is read from its end, nothing folded while the box is open.
- **PRs** narrows as the list does: a PR by its title, number, repository, people or chat. Skills and Space have boxes of their own, and ⌘F goes to them.
- **A page** beside the chat has the same box in the app, on the same word. VS Code keeps its own ⌘F.

**⇧⌘F searches every chat**: what you and Claude said in all of them, done ones too, listed in the chat list's place, the
chat it was said in last first. It takes the word ⌘F's box has, and the list's own ⌘F ends in a row for it, *Said inside
12 more chats*. By who, by the last week or month, or the project in view alone narrows it. ↑ ↓ and ⏎, or a click, open a
chat at that message, its own box on the word, and the matches stay for the next one. Esc gives the list back. ⌥⌘L
opens it too: *Find what was said*. It works from an index, a copy of those words on this Mac: Settings › General ›
*Search every chat* off deletes it.

It finds the chats Claude Code still has, which are the ones with a word in the last 30 days unless you gave it more
(`cleanupPeriodDays` in `~/.claude/settings.json`). Of the older ones you keep, the list shows those done, or whose Claude
still runs; the rest are found here alone.

## Skills

⌥⌘A (the book on the rail) puts every skill your chats can reach in the chat list's place: this project's,
yours (`~/.claude/skills`), claude.ai's, your Claude Code plugins' with their commands, and Claude Code's own — folded, since
it is there for every chat. A name yours takes from the project's is struck through. Each row's dot is its state here; a line of bars is when it
was used. A skill's page has its SKILL.md, its files (a script says so), the chats that used it — each opens at the
turn —, whether Claude picks it or only you type it, the agents that preload it and what its line costs in every
chat's context; the four states (on, name only, `/` only, off) set it for the project, in its
`.claude/settings.local.json` — the file Claude Code's `/skills` writes. **Cost** shows each folder's listing against
Claude Code's budget; **Gallery**, what the marketplaces you added offer, with what each Claude Code plugin brings — installing is a
chat that runs `claude plugin install`, so you see it. **＋** makes one: described, and a chat writes it with
skill-creator; from a chat, which a new chat reads to draft one (a card's menu and the chat's ··· have *Make a skill
from it*); or blank, its folder and SKILL.md in the project or in yours, opened to write. A copy or a move home is a
chat you watch. A skill used shows as a line in the transcript, its page a click away; the chat's properties list the
ones it used. ⌥⌘K finds one after a `/`, as it is typed in a chat (its box's Skills, or ⇥, types it). Esc or ⌥⌘A again gives the chat back.

**Edit** — or a double-click on its text — turns the SKILL.md tab into its source, coloured: Tab indents, a list goes
on at ⏎, ⌘S saves and stays, Save saves and goes back to reading. Over it, its header as a form (name, who calls it,
the description and its count, the tools); under it, what Claude sees — its line in every chat's list of skills and
its share of the 1,536 characters. Write · Split · Preview; ⌘F finds and replaces. A file of its Files tab opens
read-only, and Edit makes it writable. A save never goes over a change made since you opened the file — a chat's, a
pull —: the editor shows it, and you take theirs or keep yours; if you had typed nothing, it takes the new text. An
unsaved edit stays in this browser, a dot on its row, till you save it or Cancel; if its file goes meanwhile — a
branch switched, a folder renamed — the editor says so and gives you a copy, and Skills' first page lists it. Select a passage, then *Ask
Claude…*: a chat starts in the project with it and your words. The board edits a project's skills and agents and
yours in `~/.claude/skills` and `~/.claude/agents`, nothing else under `~/.claude`; claude.ai's and a Claude Code plugin's are
read-only, since their sync rewrites them. Your own editor is on ···.

**Agents** — the switch in Skills' head — lists the custom agents a chat can run as or hand work to, grouped as the
skills are: the project's (`.claude/agents`, from its folder up), yours (`~/.claude/agents`), your Claude Code plugins', and
Claude Code's own as your chats name them; a name another takes is struck through, and a deny rule or a folder's
default agent is said on its row. An agent's page has its description, its line as the model is told it, its prompt
and its facts (tools, model, effort, colour, the skills it preloads, where it lives), every run per chat with its
tokens and time, and the runs at work now — a click opens that agent on its chat's Sub-agents tab. **Edit** works as for a
skill. **New agent** is described (a chat writes it), learnt from a chat (*Make an agent from it…* on a card's menu),
or blank; a copy into a project the board makes itself, a copy home is a chat you watch. **Cost** is what the agents'
listing costs each folder; **Gallery**, the marketplaces' Claude Code plugins. The launcher, and ⌥⌘K after a `/`, find an agent
as they find a skill. The book on the rail opens the tab you used last.

## Loops

What holds each thing the board does without you, and what does not, is one table in
[SECURITY.md](../SECURITY.md#what-runs-without-you).

### A chat that keeps going

Say it in the chat, as you would anyway: *keep reviewing all open PRs in widgets*, *add this to the loop: <link>*, a
`/loop` on PRs. Or its Claude sets a monitor, a schedule or a script that watches PRs. The board sees it, and the chat
keeps going till you stop it, on your list like any other. Words that name no PR, nor *them*, begin nothing: *run it in a
loop* is any work's. **Keep going** in the header's menu (⌥⌘L has it too) does
the same, and a chat begun with "review" and a PR's link offers it.

- **Two lines at its foot** say what it keeps at (the repos your words name, or the chat's own PRs), what it may do by
  itself, and what wakes it. **Stop** is there; "stop" in the chat does it too, and "continue" goes on.
- **What it may do by itself** is one of three: *asks before it posts*; *posts, but asks before it approves*; *posts and
  approves*. It begins with what your words say, else with what the chat did alone so far, else it asks. It is refused
  the rest whatever its Claude decides, and what you ask for yourself in the chat goes through. At any of the three, a
  `gh` command that is neither a read nor a post to a PR, an issue or a release (a workflow started, a repo deleted or
  made public) waits for you, and so does whatever goes for the board itself: its address, its key, its files. That reads
  what Claude runs and writes; a script can hide from it, as with a merge.
- **It never merges.** The board starts its Claude with merging refused, by any command it runs itself. A script it runs
  that merges inside is not seen; a Claude that was already running, or runs elsewhere, is only told, and the foot says
  *told never to merge* till you open the chat anew.
- **It wakes when something moves**: a push, a comment, a review, CI turning red, or a new PR in the repo (a draft too, if you
  said drafts). The board types what moved into the chat, as Look again does. In between it spends nothing, and past
  95 % of the week's plan it waits (your own usage line, where that is higher). A schedule its Claude set for the same
  PRs is not set again; one for something else goes on.
- **Nothing is lost meanwhile**: what moved while the Mac slept, the board restarted or the chat's drawer was closed is
  one look, and a chat whose Claude has ended is opened again for it.
- **A question of its own stops nothing.** It stands at the foot till you answer, and the chat goes on with the other
  PRs. The same holds for Look again in every chat.
- **Since you were here**: opened again, the second line counts its rounds since you left and says what it approved, where it
  asked for changes and whether something waits on you. In the transcript, rounds that found nothing fold into one line, which a
  press opens; under Claude's drawer they are as Claude Code shows them.
- **⌥⌘Z** (the circling arrow on the rail) narrows the list to the chats that keep going, in every project, and each card then
  says what it keeps at, what wakes it next and what it did last. ⌥⌘Z again, or the chip's ×, shows every chat.
- **Its card** says what it did last, with a mark for each of its last rounds: green did something, grey found nothing,
  red asked you. It is over once you tick the chat done, or no PR of its is open any more.

### Loops on a clock

**Settings › Loops** says **what goes on without you** besides those chats, a sentence each: the loops with a time of
their own and your standing yeses. *Run `npm outdated` in widgets on Mondays at 09:00, and leave it on Home.* *Post
reviews that ask for changes in widgets without asking, after 5 min in the outbox.*

- **The coloured words are yours to change**, right there, and are kept at once: how often, at what time, in which
  folder, what it does with what it finds.
- **The switch** at the right turns it on and off. What is off stays under what is on, and says since when.
- **The line under it** says what it did in the last week, and what holds it if something does. Press it for its page,
  beside the chat list: its runs, and what each found. Esc is the chat again. *What it did*, by *Looks again by itself*,
  *Goes on by itself* and *Read a PR before you open it*, opens theirs.

They run while no chat does, and hand you a result only when there is one. Three come with it, off until you switch
one on:
**Morning catch** (weekdays 08:45: what merged overnight, the PRs at your move, the chats asking you, how much of the
week's plan is left; a short turn of Claude's in a chat of its own, or on Home with no tokens), **Stale sweep** (Fridays 17:00: worktrees whose work landed, merged branches untouched for two
weeks, shells idle for days — no tokens, a button each, nothing goes on its own; a worktree with something only there is named with
why it stays, and has no button) and **Asking while you're out** (a chat that has waited on you a quarter of an hour
while the Mac sat idle: one more notification).

**A clock can be a chat that comes back.** Morning catch, and any loop where a Claude reads, can say it *in a chat of its
own*: each run is the next message of that one chat, so Monday's answer stands above last Monday's and you answer it
there. It [keeps going](#a-chat-that-keeps-going) by its clock: its foot says when next, and Stop switches the loop off. Ticked done, it is back at its
next time; while it asks you something, is at work, or holds a draft of yours, the next one waits. Deleted or done for good, a new one is begun. A morning
with nothing to say types nothing.

**New loop**, there and in ⌥⌘L, writes one as a sentence of menus: *When it is a weekday, 09:00, in widgets, a claude
reads and reports, and leaves it on Home*. It can be a command, a claude that only reads, or a claude that fixes things
in a fresh worktree of its own (never your checkout, never a push); what the claude is told is under it, what it costs
and risks beside it, and **Run it once now**. Its page has **Run now**, **Pause**, **Edit**, **Delete** and its runs:
what each found, and for a claude's, the transcript, the diff and **Continue in a drawer**. A run that found something
lands where its loop says: on Home (a block, put away by its ×), as a question to you, as a card, or only in its
history. One the Mac slept through runs once you are back (its lid shut, it wakes by itself for seconds: nothing begins
then), and says it ran late.

Claude's loops hold in the quiet hours and once the week's plan is mostly used (Settings › Loops); a time you set
inside the quiet hours still runs. Each loop also runs at most so many times a day — Settings' number, or its own in
its **Edit** — and the next waits for tomorrow; what you answer still goes. Loops live in the setup file (`loops`); what they did, in the board's state folder.

### Every question in one sitting

**Answer the 4 that ask you**, on Home, opens them one at a time, the longest wait first, wherever each is from: a chat
stopped on a question, a chat whose last reply ends on one, a loop, a review or a fix Claude has ready in the PRs
place. Each is there to the letter, with its answers numbered; a plan or a command longer than its chat's drawer shows
says that it goes on.

- **1 to 9 answer, J and K move, esc leaves.** An answer goes while the next question is already up; one that did not
  go comes back with why, once you are not writing to another. After the last you are where you were.
- **A chat's own question** has the answers its screen has; one that takes several is ticked and submitted in the
  chat. **A reply's** has the reply under it, and takes a yes or your
  words, typed into the chat; when the chat went on since, nothing is typed.
- **Two PRs or more with nothing left to say** are approved in one press, the button naming them. One whose checks fail,
  or a draft, is not among them.
- **Then the PRs that want a reply**, from Home: each with the comments that wait on you and a box under each. ⏎ goes to
  the first box, ⌘⏎ sends it, and after the last the next PR comes. *Not now* puts one away until something new comes, as
  in PRs. Opened from elsewhere, the sitting ends with the questions.
- *Not now* leaves a chat's question till it asks another, or the page is loaded again.

The status bar's list of who asks and ⌥⌘L open it too.

### A yes at the chat's foot

When the open chat's last reply ends on a question a yes answers, a row under the chat has the question, **Yes** and
*Not now*. **Yes** types it into the chat, as you would; the keys stay where they were.

- **Your usual longer answer is beside it**: *Yes, and merge*, where you said that three times in the last month to
  that kind of question (an approval, a review to post, a push, a merge, a Slack message). It is read off your own
  chats, and kept nowhere.
- **A which, a why, or one thing or another** has no row: a yes would not answer it.
- With a draft of yours in the prompt nothing is typed, and the row says so.
- *Not now* leaves the question for this page's life, in the sitting too.

### A reply cut off goes on

Close the lid on a Claude at work, or lose the connection, and its reply ends on an error that waits for a *continue*
from you. The board types it, marked as its own, once the Mac is awake with you at it and the network answers.

- The chat's foot says so ten seconds before. *Not now* leaves the reply as it is; *Go on now* does not wait.
- Only for a sleep or a lost connection, in a Claude still open in its drawer. A plan's limit, a refusal, a login or any
  other error is yours, as before, and so is a chat with a draft of yours in its prompt or one cut off three times in a
  row: the foot then has *Go on*.
- It does not call you for the cut, only for the reply that comes after. **Settings › Loops** turns it off, and so does
  its sentence under *What it did* there, over a list of what it picked up.

### A chat that has grown heavy

Every turn reads all of its chat again. Past 200k tokens, once Claude is done and no question waits, the chat's foot
says how many it holds and offers three ways on, each typed into the chat as you would type it:

- **Compact** is Claude Code's own `/compact`.
- **Review widgets#12 in a sub-agent** asks for one that starts with a fresh context, given the PR and none of what the
  chat thinks of it. It is the open PR the chat works on, the last spoken of. Nothing is posted before you say so.
- **Both** compacts, then asks for the review.
- **Make it a goal** has Claude lay out what is still open in parts, a chat each (*A goal and its parts*, below).
- *Not now* puts it aside till the chat holds 100k more.

### Ask the fish

Its box is on from the start; **Settings › General › The fish has what waits on you** turns it off. A press on the
status bar's fish, or *The fish* in the launcher (⌥⌘L), opens it, small, over the list's foot, never over a chat, with the keys in
it: ↑ ↓ walk its rows. **The talk with it is on trial**, off until Settings › Experimental has it on: its
box then has a field, and whatever you type goes there. Esc, its × or a press anywhere else puts it away, the keys go back where they
were, and what you were writing stays, over a reload too.

- **What waits, without asking**: a sentence in its water, and under it up to three other chats, the newest first, then
  your reviews in one row; *2 more chats* unfolds the rest. Two are for chats that ask you, each question whole and in
  bold, the chat's name small over it, and one for a PR of yours that is stuck, if any is. A press on a row shows what
  it said before the question. While you talk the rows fold into the sentence; a press on that brings them back.
- **One word for each**: *Yes*, *Address it*, *Fix it*… is typed into that chat, one word for all its stuck PRs; *Open*
  is for a question a yes can't answer, such as which of two, or two questions at once, and for one that a background
  task of the chat's own has had it say more under: that may have changed the answer, and the row shows it. Your
  word swims to the fish, and goes to the chat when the fish eats it, about a second and a half later; until then *Undo*
  takes it back. Shut the box, or load the page again, and it goes at once. If the chat has gone on since, or its Claude
  won't start, nothing is said and the row says why. While the pointer is on the box nothing moves under it: a row you answered says *Sent* and
  keeps its place, and what comes waits; when the pointer leaves, the next ones come up. A PR whose chat you told, and
  which is where it was, is not offered again: *Open* it to see what its chat answered. With the board's server away, it
  says that your words go when it is back.
- **Not now**, on a row while you point at it, puts that chat off until it asks something else, or until the page is
  loaded again. It is Home's *Not now*: put off in one, it is put off in both. The line at the box's foot brings them back.
- **The last one answered or put off, it goes home**, unless you are writing to it. The bar's fish opens it again. Put away, the box
  is gone at once and the keys are back; only the fish takes its time, and leaps from its water into the bar.
- **Its water is Home's sea**, in the light of the hour. Open the box with nothing waiting on you and there is more of
  it, with the fish going about in all of it. Press the water and a crumb sinks: the fish goes after it.
  On New Year's Eve, watch it the first time you open its box.
- **Ask it about the board** (the talk): who waits on you, what a chat is at, where a setting is, which key does something, how much
  of the plan is gone. The chats and PRs it names are a press away; if it is about a chat whose card is in sight, the
  fish swims there and the card lights up.
- **It can write a message for you** (the talk), to a chat or to start a new one. You see the words and where they go, and nothing
  goes until you press **Send to** the chat it names, or **Start it**. If that chat has gone on since, it says so first,
  with *Open it* and *Send anyway*. A character that doesn't show is written out, and words that begin with `!` or `/`,
  which Claude Code would run as a command, are only yours to copy.
- **One talk, which stays**, over days and restarts: an old one is a line at the foot. ↺ starts over, with ten seconds
  to undo. When an answer comes with the box away, the bar says so. *Stop* ends a question that takes too long;
  stopped, failed or with no network, its words are back in the box.
- **It says who waits for your review**, by name and once each, after two working hours and only within them (Monday to
  Friday, 09:30 to 18:30): one line in the bar, never while you type. A review asked for again counts; a bot's PR is
  nobody waiting. Its switch in Settings ends it.
- **Back after ten minutes away**, the line about the chat that asked you is the fish's own. This has a switch too: off,
  no line comes.
- **What it has for you stands beside it**, at the left end of its lane: *2 reviews* till they are posted, *it answered
  you* till you read it, a dot, a cross and a star while it thinks. With nothing for you it swims.
- When there is nothing to say it is the bar's pixel fish again. Awake it is drawn on the GPU; with nobody there
  it lies down on its water's bed, shuts its eyes and is drawn no more, and it stands still under macOS's *Reduce motion*.

It knows the board, not what was said in your chats: for that it points you to the chat. Each question is one
`claude -p` with no tools: roughly 7,000 tokens of your plan on a board of 40 chats (an estimate from the size of what is
sent), more as the talk grows, and what it thinks and writes back on top. The lines and the count cost none.

### The board notices what you repeat

At most once a day, Home has a line under what wants you: something you typed by hand again and again this last week,
and what would do it for you. *You typed “check again” 6 times in the last week, in 3 chats. Have a chat that waits on somebody look again by itself, once its PR moves?*

- **See last week with it** plays the last seven days back: a mark for each time it would have run, green where it would
  have acted alone, red where it would have asked you. **Switch it on** starts it; **Never offer this** is for good,
  however you put it next time. One you pass by comes back a week later at the earliest.
- **Every loop has its last week** before you start it: **Last week with it** is where one is written, and on the page of
  one that is off.
- It notices three things: reviews you ask a chat for after somebody asked you; “check again”, while chats do not
  look by themselves; and the same words on three days or more, at about the same time in one project.
- Counting your words costs no tokens, and they stay in memory on this Mac. The week is read from what the board
  already has, so it says when a round would have begun, never what it would have found.

### Paste a link and walk away

⌘V on the list or on Home, with the keys in no box (a click on the list's empty part takes them out of the terminal), sends
a PR's link or a Slack thread's where it belongs: to the chat that has it, or to a new one in the right folder — the PR's
checkout, or where you last worked on that Slack channel. It goes with the words you always use for that kind of link:
*review* for a PR, *check, and draft a reply* for a thread, both yours to change in **Settings › Loops**. There is no
dialog: the outbox's line says what goes and where for ten seconds, with **Undo** and **Send now**. A PR that Claude has
read already opens in the PRs place instead.

### A yes can be the last time it asks

In the PRs place, beside an answer that posts, approves or pushes, there is **Always…**. It unfolds into one
sentence — *Post reviews that ask for changes in widgets without asking, after 5 min in the outbox* — whose blanks are
yours: which reviews, in that repo, in every repo of its owner or on that PR only, and how long they wait. **Always, and
post this one** gives it. After five yeses in a row with nothing edited or dropped, the board points at the button, once.

- **The outbox**: what goes without you waits there first. It is a line over the chat list, there only while it holds
  something: what goes, where, and in how long, with **Stop** and **Send now**. Press the line to read it whole.
- **Stop turns the yes off.** The thing is a question in front of you, and that kind asks again from then on. The yes is
  a sentence in [Loops](#loops): change its words, switch it on again, see what it sent, or take it back for good.
- A push of its author's meanwhile or a no of GitHub's makes it a question again too. *Pause every loop* holds the outbox, and one the
  Mac slept past waits its whole time once more.
- A merge is never one of them, nor is anything on Slack.

**In a chat too.** Beside **Yes** at a chat's foot, **Always…** says *Say yes for me in chats to approving in widgets,
after 5 min in the outbox*: approving, asking for changes, comments and replies, or pushing to your own PRs. From then
on, when a chat's last words ask for that and for nothing else, about one open PR, nobody calls you: the yes stands in
the outbox and at the chat's foot, then the board types it, says in the chat that it was a standing yes, and tells Claude
it covers that alone.

- **It asks you as ever** when the question has anything more in it (a condition, a merge, a Slack message, several PRs, a
  new PR, `main` or any branch but the PR's, a tag, `--no-verify`, a migration, a secret), when the words before it have a doubt, when the reply
  asks you something else too, for an approval while CI is red, and for a review whose verdict it does not say.
- **Whatever you type in the chat first takes it back**, and so does a push to the PR, or its end.
- A yes given here is for chats alone, and one given in the PRs place never answers a chat.

### A chat that waits looks again by itself

When a turn ends and what is left is somebody else's — a review, a push, CI —, the chat's foot says on whom it waits.
With the switch there on, the board types *check again* into the chat once the PR moves, as you would, and says under it
what moved. It is **off at first**: each look is a turn of Claude's, on your plan, and starts the chat's Claude again
where it has ended. **Settings › Loops** › *Looks again by itself* turns it on for every chat. A chat that holds several
PRs is one wait: one look, told which moved.

- **Nothing new stays quiet.** The card keeps its place and says *looked 14:10, nothing new*: no alert, no bold title,
  a tick stands. Anything to decide is a reply like any other.
- **Its switch and its words are at the foot.** Press the words to change them for that chat (*check again, and rebase
  if it needs it*); **Settings › Loops** has both for every chat, and its sentence under *What it did* there makes it
  pinned chats only.
- **When it looks**: two minutes after the last push or comment, once the checks of a new push are done, so several
  pushes make one look. Each is a turn of Claude's: they hold in the quiet hours, as loops do, and past 95 % of the
  week's plan, where loops stop at your own line. 8 a day at most for one chat and 40 over all.
- **When it cannot**, the foot says why and the PR calls you as before: the chat runs in VS Code or another terminal, a
  draft of yours is in its prompt, its folder is gone.
- Turned on for every chat, a turn that ended over two weeks ago looks at nothing until you switch it on there.

## A goal and its parts

Work too large for one chat: one chat holds the whole, and each part is a chat of its own, started by the board on a
short brief. You talk to the one that holds it. On trial, and off until Settings › Experimental has it on: it may still
change, or go. Turned off, a goal is kept as it was for when it is on again, and its chats go on as chats.

**To begin one**, say *make this a goal*, or *split this*, in any chat; its menu has it too (**Make it a goal**), and so
does the foot of a chat that has grown heavy. The goal's **sheet** opens beside the chat at once; the plan comes to it
when Claude knows the parts, which may take some reading first: each part's title, the folder it works in, what it is
told and what it waits for. **Nothing starts before you press Start**, once for all of them; untick a part to leave it
out, or say in the chat what to change.

- **Two parts work at once**, the rest wait their turn (··· on the sheet: one to four). One that waits for another's
  merge starts by itself once it is merged. Nothing starts by itself in the quiet hours, nor once the week's plan is
  nearly spent, where loops stop too. In a git checkout a part works in a worktree of its own, on its own branch, begun
  from the default branch: this checkout's where it is ahead of origin's, else origin's. The checkout, with what you
  have not committed there, stays yours.
- **A part that stops on your plan's limit holds the goal** till the limit is back: the sheet says when, and no other
  part begins to stop on it too. One stopped on that, or on an error, calls you, keeps its place and has **Go on**, which
  types *continue* into the same chat; the board never does that by itself.
- **A part is over when every PR it opened is merged.** One with no PR is over when it reports that it is done; if
  another waits for it, that is yours to say, with *It is done*, or by ticking its chat done. One that stopped with
  nothing said, whose PR was closed or whose chat is gone can **start again**, in a new chat on the same brief, or be
  left out.
- **Change the plan** by saying so in the main chat. Parts at work stay as they are; one that waits and is told something
  else is for you to start again, and one no longer named is left out. Every part is told the goal itself first, so with
  that in other words all that wait are yours to start again. **Start begins the plan you see**: one changed as you press
  starts nothing, and says so.
- **The sheet is the board's**, kept from what it sees: how much is done, at its head and on its tab, whose move each
  part is (*Yours, Claude's, Somebody else's, Waiting, Done*), its PRs, and what moved **since you looked**. Drawing it
  costs no tokens. What only Claude knows, it says: a part ends with four lines, what it did, how it checked, what it
  assumed and what is open, and what the board can see for itself stands beside them. Its bar says *experimental* while
  goals are on trial.
- **Decided** keeps what you decided, each linked to your words. A Claude can note one only in a turn where you said
  something, or answered its question: on the board's words alone, a part's brief among them, it is refused. Change one,
  or make a new one, and the sheet names the parts that began before it; *Tell* types it into them.
- **A part's question comes to the foot of the main chat**, word for word, answered there by its number, or by *Yes*,
  while the row has room for all of it; a longer one has *Answer…*, which opens it whole. *Open it* shows the part over the
  sheet, beside the main chat, and *‹ The sheet* goes back. Whether to trust a folder new to Claude Code is asked on the
  part's own screen alone: the row says so, and *Open it* is where you answer. **To**, at the sheet's foot, says your
  words to the main chat or to a part.
- **One card for the whole goal**, told by the plate with a flag on it: how much is done, a bar along its foot for each
  part, by whose move it is, and the most pressing thing in words. Gold is what is done, all of it once you are there.
  The plate stands beside the chat's title as well, and a press on it opens the sheet. Under *Same height* a goal's
  card is still a little taller than the rest, for its bars. The main chat's own PRs are not on it: the chat's header
  has them, and so does the card with the pointer at rest on it. One of them that needs you has the card's line once
  nothing in the goal waits on you.
  The parts have no card; ⌥⌘K and ⇧⌘F find them, a question of theirs counts and calls you as any does. *Into a
  goal…* in a chat's menu makes a chat you already have a part, its past kept.
- **Once every part is done the goal is reached**, and says so once: a notification, *Goal reached*, a light over its
  card, and the status bar's fish gold with a flag on its back till you open the goal's chat. A goal whose chat is muted
  or snoozed says nothing. A part more, and it is not reached any longer.
- **Clear the main chat whenever you like** (/clear, or ··· on the sheet): the goal goes on in the next one, which reads
  the sheet first. The main chat is woken when a part reports, stops with nothing said, or you decided something in it,
  several at once, and once when the last part is over; never for any other merge. Its card muted, its parts are quiet
  too.
- **End the goal…** in the sheet's ··· takes the sheet away and nothing else: every chat stays, a card of its own again.
  Ticking the main chat done gives the parts their cards back too.

Every part is a chat's worth of your plan. Claude needs the board's tools for it: a chat the board started, on Claude
Code 2.1.358 or later. The board merges nothing.

## The rail, the list's bar and the properties

- 🧭 **The rail** — a slim column at the window's left: the fish on top is Home (⌥⌘0; amber and
  belly-up while the board has lost its server), Chats (every chat of every project; from Home, back to the chat you left; the number on it, the chats with a new
  reply you have not seen, muted ones aside), PRs (⌥⌘Y: every
  one on GitHub that waits on you, a dot while one does), Skills (⌥⌘A), the chats that keep going (⌥⌘Z, a dot when
  a loop waits on you) and Find (⌥⌘K); your saved views, each a button of its initials (right-click to remove one); your plugins' places,
  a group of their own between hairlines in its middle (it scrolls when the window is short), some under another's button, which then opens a
  menu: that place first, so ⏎ opens it, each other with a few words of what it knows and a pin that puts its own button on the rail (↑ ↓ by row, → to the pin); the switch for the chat list (⌥⌘B), over it Space's
  once Settings › Experimental has it on (⌥⌘X: a flask marks it); at its foot the launcher (⌥⌘L) and the settings (⌘,).
- 🔖 **The list's bar** — atop the list: its name (*Chats*, or a saved view's) and how many chats it holds; what
  narrows it, a chip each with its × — the project (a click picks another, as ⌥⌘P), a filter, a person on the chats'
  PRs; **+ Filter**, a menu of the project picker, the filters (*New replies*, *Pinned only*, *Keeps going*) and the people on the PRs
  in view (the status bar's faces too); **Save view**, which keeps the chips under a name as a button on the rail (in Filter's menu alone where the bar has no room); **Display**, how a chat is drawn
  — the card size, *Same height*, *Its words on one line*, *Larger when a chat needs you*, and which parts a card
  shows; and **＋**, a new chat in the project in view (⌥⌘N). A new one that Claude Code asks about first (whether you
  trust its folder, a login) has no card until you answer: a red row atop the list opens its terminal again.
- 🗂️ **PRs, the ones that wait on you** — ⌥⌘Y, or the PR mark on the rail (a dot on it while something waits): every
  open PR on GitHub that is yours, that you reviewed or that asks you, whether a chat ever touched it or not, in the
  owners your project folders name (Settings › Projects). *Your turn* is sorted by what to do — *Reply*, *Fix*,
  *Review*, *Merge* —, *Their turn* is what waits on somebody else, *Your teams* the reviews asked of a team of yours;
  what had no news in two weeks is folded. **By person**, over *Your turn*, sorts it by who waits instead, whoever has
  waited longest first, with yours that only you can move last; there a name over several is a stop of its own, and ⏎ on
  it takes them one after the other while Claude reads those to review, two at a time and each told of the others, so it
  can say what only shows with them together (*Without Claude* leaves it out). **The pond**, a second look on trial (Settings › Experimental › *PRs’ pond*, off at first, then
  *List* or *Pond* at the top), draws each PR as a fish: deeper the longer it has waited, bigger the more lines it
  changes, its colour what to do, a bubble for each comment that waits on you, one person's together as a school. A press
  on one opens its PR beside the water; the keys go down it as they do the list. ↑ ↓ walk them, ⏎ does the main thing, E puts one away until it moves, / finds.
  A PR opens beside the list with what it needs in front of you: the comments to answer, the check that failed and its
  log, what changed since your review. There you answer, approve, run the failed checks again, or merge — it asks once
  more and says how and into what; where only signed commits are taken it says so, and leaves the merge to your Mac. **Review with Claude** reads it and writes a review you edit, drop from and post as
  yours; when its author pushes, the PR comes back and *Review again* reads only what is new. With Settings › PRs › **Read a PR
  before you open it** on (off at first), it reads each one as soon as somebody asks for your review, or pushes after it: the row
  says *being read*, then *Claude read it: 1 point*, or *ready*. Only what is asked from then on counts, once each, so many a
  day; a PR one of your chats holds is left to that chat. In the app a PR's number opens **GitHub's page** on a tab of the
  PR, beside *Overview* and *Changes*, what the PR asks still at its foot; ⌥-click opens it in your browser. **⌘2 puts its chat beside it**:
  the comment on the left, Claude to tell on the right, ⌘1 and ⌘2 to go from one to the other; in a narrow window, or
  pressed there, *Claude* is a tab. Going down the list goes through the chats too, and the chat you came from is back
  when you leave. A PR no chat has offers to start one, in its checkout, with words you can change. **Have Claude fix it**
  works on yours and shows its commit before you push it. Nothing is written on GitHub but at your press, or by the
  outbox for what you said **Always** to, and a PR that moved since you opened it is shown again instead. That holds outside the prompt: the Claude that reads or
  fixes one has a `gh` that only reads and a `git` with nowhere to push, in macOS's sandbox (on Linux, [bubblewrap's](LINUX.md)), with the board, its key, its
  drawers and your setup out of its reach. (On a Mac, Claude Code's own sandbox can't start inside that one: with it on in your
  settings, its commands are refused.) Settings › PRs picks the skill that reviews.
- 📋 **The properties** — a column at the open chat's right: its status, whether it is pinned and its place
  (*Pinned · 2nd of 4*), project, folder, branch, model, where it runs, when it started and its last word; its
  checklist; its PRs by what each needs — Reply, Fix, Review, Merge, Waiting, Drafts, the done folded —, a stack as
  one block where its lowest layer with work for you sits, each row with what stands where in short words
  (`2 threads wait on you`, `× CI`, `approved · sam`, `conflicts`, `stack 2/4`), a ⋯ with its timeline, its diff, its
  branch in the editor, a new chat on it, the round let go and *Ask Claude*, and on a PR that is ready **Merge…**,
  which types `gh pr merge` into the chat's shell and runs nothing (where only signed commits are taken it says so, and
  types nothing); its tickets, its Slack threads, every other link the chat names, agents, the skills it used and
  what runs behind the turn. **Links** go by type, the last said first: artifacts by their title, files and folders,
  the repo's own files (folded), GitHub, documents (Notion, Google, Confluence, Figma) and the web. A click opens one
  as in the chat; its ⋯, or a right-click, has *Where it was said*, which goes to that message however far up, and its
  address or path to copy. A link in a block of code is not listed, nor a file that is no longer there. Status, Pin, Project, Folder, Branch and Runs are menus: done, snooze, mute; pin, unpin or move it
  among the pinned; this project alone or every one, pin the project, another; the folder in your editor, a zsh there,
  its path copied; the branch's changes, its name copied; the drawer, a take-over or a resume (⌥⌘C). The switch at
  the right end of the chat's header, over the column, puts it away and brings it back (⌥⌘F); in a window too narrow
  for the column it lays it over the chat's right side, till a click elsewhere.

## Make it yours

Every look is in Settings › Appearance and Chat list (⌘,) — the list bar's Display has the card's — or a key: the
chat list hidden and the chat the whole width (⌥⌘B, or the list's switch on the rail). The board wears one look,
Graphite, in a dark half and a light one, and *Appearance* — Auto (following macOS), Dark or Light — picks the half.
It lays the chat in a frame — the window, the list, the rail and the status bar — a step apart from it, and *Dark
frame* makes that frame the dark half round a light chat. *Accent* and *Ground* put colours of yours on it, in both
halves at once: the accent fitted to read in each, the ground a tint over the greys, each as light or as dark as it
was; *Reset* gives back Graphite's own. Your projects keep the colours you gave them, and the small text reads at
4.5:1 or better, whatever colours you pick. The board is a Mac window: the rail, the chats a sidebar of rows, the open
chat, and its properties at its right. Each row names its project beside a square of its colour. Narrow the list to
one project (⌥⌘P, + Filter's *Project…*, the properties' Project, or a card's right-click menu) and the list's bar
says it in a chip, its × letting go; opening a chat from another project lets go too.
The projects you go to most can be pinned: *Pin project <name>* in a card's right-click menu, beside the chat's own
*Pin this chat*, in the properties' Pin and Project menus and in ⌥⌘L, or *pin* beside a name in ⌥⌘P (on the
selected row). A pinned project leads ⌥⌘P's and ⌥⌘N's lists, in the order you pinned them, says *pinned* there, and
stays listed with no chat on the board; the same places unpin it.

## Chat with the people you share it with

An optional chat between boards — off until you turn it on. One chat, with no rooms: it lives in a **private GitHub
repo**, as one issue whose comments are the messages, and every board reads it with its own `gh` login, so there is no
server to run and a Mac that slept catches up when it wakes.

- **Starting it** (whoever owns it): Settings › Chat › *A new chat* comes filled in — the newest GitHub organization
  you own and `chat` (your account if you own none) — and *Make it* makes it. The board makes the repo private and
  its one issue, *Chat* (labelled `room`). A free GitHub organization is the best home: there its
  members can be readers only — on a personal account every collaborator can also push and delete anyone's messages.
- **Inviting**: the chat's **People** (the two heads in its panel, the owner's alone) suggests the people of your chats'
  PRs, most often first, and takes any GitHub login. Only the repo's admin invites, cancels an invitation or removes
  someone — GitHub refuses it from anyone else's board too.
- **Joining**: an invitation shows as *invited* in the status bar and in Settings › Chat, with *Join*; GitHub mails it
  too. A chat you're already in is listed under *Your chats*, with *Use*; any other by its repo, which the board checks
  with GitHub first: a public one is refused, and one with no chat in it asks before anything is written there. A chat set up whose repo you can't read (not made yet, renamed, access gone) shows with *Forget
  it* above the same choices.
- **Using it**: *chat* in the status bar opens the panel (its count is what you haven't read); ⏎ sends, ⇧⏎ is a new
  line, Esc closes. Markdown works and links open in your browser. A message from someone else while the panel isn't in
  front of you is a notification. ··· has the chat on GitHub, its settings, and leaving.
- **Pictures and GIFs**: the picture beside the box picks some, or paste one (a screenshot copied with ⌃⇧⌘4), or drop
  it on the panel — in the app, a file from the Finder goes to the chat while its box has the keys. Each goes up to
  GitHub at once and waits over the box (× takes one back); ⏎ sends them with your words. A picture someone dropped on
  the chat's page on GitHub shows too, and so does a link to a GIF on Giphy, Tenor or Imgur; a click shows one large.
  With *Reduce motion* on, a GIF stays still until the pointer is on it. GitHub takes a picture only from someone who
  can write where it goes, and members only read the chat: the owner's board makes a private `<chat>-files` repo beside
  it, keeps everyone in the chat a writer there, and each member's board joins it by itself.
- **Editing**: under the pointer your message has a pencil, or press ↑ in an empty box for your last one; its words go
  back in the box (its pictures stay), ⏎ saves and Esc cancels. Only your own, and not a poll.
  The × beside it deletes the message for everyone, once you say yes under it; the owner's is on every message.
- **Emoji and reactions**: the smile beside the box opens a picker you can search; or type `:` and a name (`:tad`) for
  suggestions, ⇥ or ⏎ to take one — a name closed with its colon (`:tada:`) turns into its emoji as you type. GitHub's
  `:shortcodes:` show as emoji. Under a message, its reactions — GitHub's eight —, who gave each on hover; click one to
  add or take back yours, or the message's own React button for the rest.
- **Polls**: the bar chart beside the box asks a question with two to eight answers — one answer each, or *Several
  each*. Everyone's votes show under each answer, by name; a click votes, another answer moves your vote, the same one
  again takes it back. *Lunch* fills it in with your lunch places and *Not today*. A vote is a reaction on GitHub —
  the poll's message there says which reaction is which answer —, so a vote given there counts too.

The board turns off GitHub's own emails about the chat's repo for you (its notifications, *ignored*) — otherwise every
message would mail everyone. What anyone says stays in their message: nothing from the chat is ever typed into a
terminal or handed to Claude.

## Lunch

An optional reminder that it's lunch time, and the day's menus of the places you go — on trial, off until Settings ›
Experimental has it on, which puts a Lunch pane there. Give it a time (the reminder's), the days, and each place with its Instagram account.

- **Before lunch**, through the morning, the board reads each place's menu: its posts as anyone sees them — a week's
  card, a month's dishes, a closure. A Slack channel where colleagues post the menus as screenshots is read too, if you
  name one. Claude reads each picture once, on your plan (*Read by*: Haiku unless you pick Sonnet).
- **⌥⌘M** shows them on a chalkboard, any time; home shows it too until lunch. A place's name opens its Instagram in
  your browser. *Read again* reads them now. With the chat on, *Ask the chat* asks who's going, and where, as a poll.
- **At lunch time** a sign drops into the status bar's lane over the fish — *LUNCH* — and the day's dishes scroll under
  it; a click on either is the chalkboard. A notification comes with *Menus · Going · In 15 minutes*.
- **Going**: the sign says *ENJOY* and the fish swims off the bar. Lock the Mac and it reads *BACK SOON*; come back
  (ten minutes on, at least) and the fish swims in fed, burps, and the sign says how long you were out.

Most places post the day's menu only as a story, and Instagram shows a story to no one logged out: the board never logs
in, so a story reaches it through the Slack channel, as a colleague's screenshot. A place whose story went up says so.

## Plugins

A plugin adds to the board what has no place in it — your workplace's tools, a device simulator —, from a repo or a
folder of its own. It can put a place on the rail, a kind of tab in a chat (＋ lists it), rows in a chat's menus and
the chat header's ···, a few words or a mark on a chat's card, a section in the properties, a segment on the status bar,
links in a transcript, notifications with buttons, and settings of its own in *Settings › Plugins*.

On a card, all plugins share one line under the title: two of them, what is wrong first and in violet, then *+1*, whose
tooltip has the rest. A PR's move keeps its place there and leaves room for one beside it. Chats that are done or
snoozed say nothing of the kind.

In the open chat's header a plugin may put a mark after the PRs: a few dots on a line, saying where the chat's work is by now, while that is news.
A press says why, in a box under it; Esc or a press anywhere else closes it. In a narrow column its words go first, and in the narrowest it is a row of ···.

Where plugins' places are about the same few things, stages or regions say, each has the same row of them at its top,
and the one you press is yours in all of them, over a restart too. What a link or an alert opens is a visit: yours
stays, a press away, and *Stay on* keeps the new one. One with a lock is only ever a visit, over when you leave the
place. An amber dot says something in this place needs you there, a dimmed one says on a hover why it cannot be picked,
and ⌃1 to ⌃9 press them in order (hold ⌃ to see which). If macOS switches desktops on those keys, that is
*System Settings › Keyboard › Keyboard Shortcuts › Mission Control*, off as it comes.

*Settings › Plugins* installs one. Type where it is and press **Look**:

- **A GitHub repo**: `owner/repo`, a folder in it (`owner/repo/path`), a branch or tag (`owner/repo@v2`), or its
  address on github.com. A private one is cloned with your `gh` login. The clone goes in the board's own folder.
- **A folder on this Mac**: `~/code/my-plugin`, used where it is and never copied.

Look says what it holds and, from GitHub, the commit; nothing runs yet. **Install…** asks the Mac once more, in a dialog
of its own outside the page: a plugin runs as you, with your files and your logins, so install one only from a source
you trust. It starts at once, and the page loads again with its part.

The pane says first what is not running and why, then what has an update, then each source, a line a plugin. A click on
a line unfolds it: what it is and where, a switch for each place it puts on the rail and one for what it says on cards,
its own settings; the search box finds those folded. A switch turns one plugin off, or, on the source's first row, all of it, at once; **Remove**, beside
that one, takes the source off the list.

What the ones from GitHub have new since their commit is said a plugin at a time (*login 0.3.0 → 0.4.0*), its commits a
click away, there and in **Updates & access**: the board looks along with its own update check, soon after it starts, or
when you press **Look for updates**. One there to be taken is a quiet word on the status bar; a click opens the pane.

A repo that names its keys in `.github/allowed_signers` gives only a commit one of them signed, and **Update** takes it in
one press: your yes was to the source and its keys. The button says **Update…** where the Mac asks again, in its dialog: for
a repo that names no keys, and for an update that changes them, the keys named. The page then loads again by itself — at
once where you pressed it, elsewhere once you leave it be, as after the board's own updates. An update your board is too
old for is held back until the board's own is taken. **Back…** returns to the commit before, through the Mac's dialog, and
what it left is only taken again when you say.

**Update automatically** (off at first) takes by itself what a press of **Update** would take without the Mac asking,
and only once the board is quiet: left be for two minutes, no plugin's command running in a tab, and the plugins it
changes at nothing — no call to answer, no page on a live screen, no process of theirs running, which an update would
end. The others run on, whoever presses it. The pane says what it waits for; a plugin that keeps a process running all
day is updated by a press. What a plugin works at inside its own process, with nobody waiting for it, the board cannot
see.

A folder can be **watched while you build it**: each file you save starts it again and reloads the board. A plugin whose
server part crashes, or is slow to start, is started again by itself, three times in ten minutes at most, then it is off
until you press **Start again**, as the status bar says; the board goes on without it. One
whose page part does not start says so in its row, and the errors of both parts are counted there. A place switched off the rail is still in ⌥⌘L, and its
button comes back while it is open or asks you something. One in another's menu has its switch off till you pin it.

The list is the setup file's `plugins`, and each one's settings are its `x.<name>` there. Writing a plugin:
[PLUGINS.md](PLUGINS.md).

### kubectl asks before it changes production

A plugin that knows your clusters can say which of them Claude may change freely. In the chats the board starts, a
kubectl that changes any other then asks you where you type, in Claude Code's own dialog, over the exact command: *This
changes production. Run it?* So does one that does not say which cluster it is for. It holds in auto mode and for
sub-agents; reading never asks.

- **Yes** runs it once; the next one asks again. **No** runs nothing and ends Claude's turn there.
- **While you are away** the answer is no, and Claude's reply ends with the question.
- **It is no lock**: a script can hide a command from it. A chat started by a Taskfile that leaves the board's gate out
  says so under it.

### Claude asks to read, and you see it first

A plugin may lend Claude a tool: a database it can read, say (in a chat the board started, on Claude Code 2.1.358 or
later). Where the plugin wants your word first, Claude's call asks
you where you type, with its reason and the query whole:

- **Let me see it first** shows the rows in the chat to you alone. Then you say whether Claude gets them.
- **Yes, give it to Claude** runs it, and you both see the rows.
- **No**, or Esc, runs nothing, and Claude is told. Type instead, and it is a no with your words.

It holds in auto mode and for sub-agents, whose questions say so. While you are away nothing runs, and Claude's reply ends
with the question. It is answered in the chat alone, never from Space or Home.

## Keys

| Key | Does |
|---|---|
| ⌥⌘K | find any chat; typed, done chats too, and a PR's link, a ticket's key or, with Slack on, a thread's link finds every chat that names it; `/`, the box's Skills or ⇥ a skill or agent instead |
| ⌘F · ⌘G ⇧⌘G | find in what you last clicked or typed in · the next match, the one before ([Find](#find)) |
| ⇧⌘F | find what was said in every chat, done ones too; a match opens its chat there |
| ⌥⌘N · ⌥⌘O | new chat · new chat in your ⌥⌘O project |
| ⌥⌘P | pick a project, twice for every project and back; *pin* on a row pins it |
| ⌥⌘↑ ⌥⌘↓ | previous · next chat |
| ⌥⌘I · ⌥⌘⇧↑ ⌥⌘⇧↓ | pin this chat or unpin it · its card a place up or down among the pinned |
| ⌥⌘U · ⌥⌘S | the pinned only, in your order (the list bar's pin, + Filter's *Pinned only*), and back · snooze this chat |
| ⌥⌘C | this chat's Claude, in its drawer |
| ⌥⌘⏎ · ⌥⌘⇧⏎ | what you selected, or the last reply's query or command, as its button does: typed or opened, not run, or the read its button names run and answered under it · that answer put away |
| ⌥⌘T · ⌥⌘E · ⌥⌘G | a shell · the in-app editor (VS Code Web or vim) · the PR |
| ⌥⌘V | the chat's folder in the external editor (VS Code or Zed), its own window |
| ⌘T · ⌘W | a new tab — a shell, or from a page or a file its box · close the tab you are in (VS Code Web's editors first, as in VS Code), or the place open over the chat |
| ⇧⌘T | the tab you closed last, back in its pane and its place; again, the one before |
| ⌘2 · ⌘0 | split · only the pane you are in |
| ⇧⌘⏎ | the pane you are in fills the column, and back |
| ⌥⌘B | hide the chat list, and show it again (the rail's list switch too) |
| ⌥⌘F | the open chat's properties, shown or hidden (the switch at the header's right end too); in a narrow window, over the chat |
| ⌥⌘L | the launcher: chats, projects, skills, PRs, tickets, actions, switches — and whatever a new tab's box opens (above) |
| ⌘L | the address of the page in front, to type another; ⏎ goes there, esc puts it back (VS Code Web keeps its own) |
| ⇧⌘C · ⌥⌘J | this chat's changes · its timeline, the chat and its PRs in one order: a lane per stack or loose PR, a chip per PR with its step (the ones with nothing to do folded into one, a menu of links), and at its foot what is needed now, a line a step |
| ⇧⌘A | this chat's sub-agents, on a tab: the list beside the agent picked, or their reports · again from it, its pane fills the column |
| ⌥⌘0 | home: what wants you, and why |
| ⌥⌘A | Skills, in the chat list's place: every skill your chats can reach, by where it lives · its page, its state here, the chats that used it · Cost, Gallery, ＋ a new one · the Agents tab beside it, the same for agents · esc or again, back to the chat |
| ⌥⌘Y | PRs, over the whole window: every PR on GitHub that waits on you, by what to do — Reply, Fix, Review, Merge —, then theirs and your teams' · ↑ ↓ move, ⏎ the main thing, E not now, / find, esc back · again, back to where you were |
| ⌥⌘Z | the chats that keep going, and every chat again: the list is those alone, of every project, each with what it keeps at, what wakes it next and what it did last · Stop is at a chat's foot, or say it there · the list bar's Filter has it too |
| ⌥⌘X | Space (once Settings › Experimental has it on), in the chat list's place: every chat as a node of its agents, filtered by state · ★ in a node's corner (or F) puts it first, with its own chip on top · ✓ in its other corner (or D) ticks it done · a pill on its edge counts its open PRs, pointed at their list, a click opens one beside the chat · ⌘F finds a chat by title, folder, agents or PRs · a node asking you has a pill: its question and answers open from it, a number or a click answers · right-click a node for the card's menu · its title, pointed at, its chat's card · a quiet one fades, its age beside its folder · a snoozed one is no node, and only ⌘F finds it · tied chats joined by a line · State, Project or Last word on top lays the nodes out · in ⌘F, `is:ready`, `pr:changes`, `@security`, `#storefront` are filters · the arrows go by the grid · ⇧-click or ⇧-arrows choose several, a bar ticks, stars or mutes them · the pointer on an agent shows its card · the rail's switch over the list's, and Settings › Space's · there too the sky, its falling stars, planets and comets, the card, the pods · a click opens the chat on the right, its × closes it · ⌘+ ⌘− zoom the nodes · ⌥⌘B, or a project picked (⌥⌘P), back to the list |
| ⌥⌘M | lunch (once Settings › Experimental has it on): today's menus, on a chalkboard |
| ⌃1 … ⌃9 | in a plugin's place, the choices at its top, in order (hold ⌃ to see which) |
| ⌥⌘R · ⌘R | reload the board · reload the page on its tab (VS Code Web keeps its own ⌘R) |

`?` (or *Keyboard shortcuts* in Settings) lists the rest, grouped. A right-click on a card or a PR's square has what ⌥-click and a
double-click do — rename, tick done, delete from the board, take a PR off, its icon and colour — and the launcher has the same for the open
chat.

A key with ⌘ alone, or ⇧⌘, is the letter your keyboard layout types: ⌘W is W on AZERTY and Dvorak too. One with ⌥⌘ is the
key at that letter's place on an American keyboard, but the app reads the letter while a web page has the keys.

**A right-click on a thing Claude names** — a file, a commit, a ticket, a PR, a block of code, a table — has a menu in the
transcript and over its terminal: open it beside the chat or in the editor, show it in the Finder, copy it, ask Claude
about it (you read the words first, and they are typed, not sent). A table copies as rows, for a sheet. Over the terminal
Claude is not told of that click; a table there has no menu. On plain words, on a page's link and on what you have
selected, the menu is the Mac's.

<p align="center"><img src="shots/launcher-dark.webp" alt="⌥⌘L, the launcher: chats, projects, a new chat, PRs, every switch, settings, keys" width="560"></p>

## Install in full

This is a Mac's; a Linux's, and its keys, are in [LINUX.md](LINUX.md).

**You need** macOS (it is made and run on 27 with Apple silicon, its checks run on 15; an older one, or an Intel Mac, may
work), the Xcode Command Line Tools (`xcode-select --install`), Node 22.16, or 24 and later (`brew install node`, or
mise, nvm, asdf; the search of every chat, ⇧⌘F, is missing from 23 and from an older 22), and Claude Code 2.1.358 or
later, signed in.
Install from the shell you use every day — the server takes its `PATH` and its `node`, which is how it finds `claude`,
`gh` and the rest (the commands are the [README's](../README.md#-install):
`make install`, or its parts — `make server` the packages and the login agent, `make app` the app).

**The board has a key**: only a page that holds it reads your chats or types into a terminal — a container, another
account or anything else that reaches the port gets nothing. The app has it; a browser gets it once, from
`scripts/launchd.sh open` or the button on the page that asks for it, and keeps it. The app checks that the board is
what answers before it loads a page; a browser can't: a tab reloaded while the board is down and another program holds its
port shows that program's page, which can read the key kept there. If you ever see one, load the address again until
the board is back, then make a new key (Settings › Updates & access).

**The app is built and signed on your Mac**, with your Apple Development certificate if the keychain has one: Xcode makes
one with any Apple account (Settings › Accounts › Manage Certificates), and `CODESIGN_ID` names another. Without one each
build is a new app to macOS, which may ask again for what you had allowed it, notifications too, after every update.

**On first open** the board asks where your repos live, its guess from your chats already filled in, then shows you
round its main parts — Skip it, or take it again later from Settings, ⌥⌘L or home; macOS asks to let the app show
notifications. Tick *Show how much of your Claude plan is used* there, or switch it on in Settings › Usage, and macOS asks
to let `security` read the *Claude Code-credentials* keychain item too (*Always Allow*); without it no login is read.

**Optional** — each adds one thing:

| | Adds | Install |
|---|---|---|
| [GitHub CLI](https://cli.github.com), signed in | PRs — their state, CI, who's on them and whose move — and cloning repos | `brew install gh && gh auth login` |
| VS Code | ⌥⌘E (VS Code Web beside the chat) and file links | [code.visualstudio.com](https://code.visualstudio.com) |
| [Zed](https://zed.dev) | file links in Zed instead (Settings › General) | none: picking it installs it |
| [Task](https://taskfile.dev) | new chats in folders whose Taskfile starts Claude (folders Claude Code trusts), with all a chat of the board has where its command takes `{{.CLI_ARGS}}`; a chat without says so under it | `brew install go-task` |

**Updating**: the board follows **releases** (Settings › Updates & access › Follow): the status bar says *0.2 is out*, Settings
shows what it brings, and What's new shows the notes once you have it (⌥⌘L › Release notes, again). *Every commit*
follows `main` as it lands instead. Click the status bar's word and it takes what came — a fast-forward that leaves
your own changes as they are — and restarts only what changed: the packages, the server (your chats stay open),
the page, the app, which opens again as it was: behind the app you are in, or not at all if you had closed it. When a file you changed is one the commits change too, or your branch has commits of its own,
Settings › Updates & access says so, with the command that clears the way under Details. *Update automatically* pulls on its own once you've left the
board be for two minutes, no loop is running and no plugin is at work — the pane says what it waits for —, and never
while a file is changed here. **A new server is tried first**, on a copy of your state and setup (`$TMPDIR`, gone right
after) with every outside call off: one that does not start on them, or stops a moment later, is not kept, and Settings
says why. **Only signed commits are taken**: the newest one
must be signed by a key in `.github/allowed_signers`, as your checkout has it — anything else is said (*not signed*)
and left, *Update now* too. **From a terminal**, `make update` in the checkout is *Update now*: the same checks and
restarts, each step said as it comes, the server's restart and the app's rebuild waited out, and why not when it takes
nothing, with what clears the way. With no board answering it pulls nothing. By hand — any tip, signed or not:
`git pull --ff-only && npm ci && scripts/launchd.sh restart` — the board's page follows —, and `mac/build.sh install`
when `mac/` changed. A pull by hand without the restart leaves the server on its
old code under the new page: the status bar says *the server is behind · restart*, and a click restarts it. Settings
saying *Not a git checkout* while you run the board from your clone is the app's own server holding the port: quit and
reopen peixAIrada and the login agent takes it (since 2026-11-25 the app hands it over by itself). Still saying it, a
board from before 2026-11-25 installed from a path typed in another case than the disk's: the pull by hand above, once. After
switching Node versions, or installing a CLI outside the `PATH` you installed with, run the last two install lines
again. A chat or a shell that does not start because the Node under the server was upgraded away says which command puts
it right.

**Going back to 0.3**: turn Settings › General › *Search every chat* off first (0.3 does not know the copy of your chats'
words that it keeps, and would leave it there), then, in the checkout:

```sh
git fetch --tags
git checkout v0.3.0
npm ci
scripts/launchd.sh restart
mac/build.sh install
```

Your chats, pins, titles and settings stay; what 0.3 has no place for is gone from the board's state once it has run. No
update comes while the checkout stands on a release: `git checkout main`, then the last three lines again, is the way back.

**The files as they were**: when a new version first starts, before it saves anything, the board copies `state.json`, your
setup (`config.json`) and `loops.json` into `before-<version>` in `~/Library/Application Support/peixAIrada`, so
`before-1.0.0` holds what you had before 1.0. The last two are kept. To go back to one of them and not only to the older
code, put its files back as the next paragraph says, the setup in `~/.config/peixairada`.

**A state file that did not read**: your ticks, pins, titles and projects are in `state.json`, in
`~/Library/Application Support/peixAIrada`. One that makes no sense as the board starts, cut short by a disk fault say, is
kept beside itself as `state.json.bad-<number>`; the board starts afresh, its status bar says *started afresh* and where
that file is, and what it kept of your usage stays till you click that away. One it cannot read is left as it is: the
bar says *state not read*, and nothing you change is kept until it can be read and the board is started again. To put a
file back, quit the app, then in the checkout `scripts/launchd.sh uninstall`, the file back as `state.json`, and
`scripts/launchd.sh install`. What your loops did, `loops.json` in the same folder, is kept the same way, with a line in
the board's log alone.

**Removing**: `scripts/launchd.sh uninstall`, then delete `/Applications/peixAIrada.app` — and `~/.config/peixairada`
and `~/Library/Application Support/peixAIrada` to forget your setup and the board's state. Awake with the lid closed is
the Mac's own setting and stays on without the board: `sudo pmset -a disablesleep 0` turns it off.

### What a Claude the board starts is given

Nothing is installed in Claude Code. Each Claude the board starts gets two things of the board's as flags of that run,
and nothing is written to your settings or under `~/.claude`; your own hooks and permissions stand.

- **A plugin**, on Claude Code 2.1.358 or later. It draws Slack's cards in the chat, and hands Claude the tools your
  plugins lend and, with goals on, a goal's.
- **A hook**, asked before Claude runs a command, writes a file, sets a schedule or calls a connector. It lets all of it
  through but in two places: a chat that keeps going, where it holds what you have not let the chat do, and a `kubectl`,
  where a plugin has said which clusters may be changed freely.

A Claude started in iTerm or VS Code has neither, till the board resumes its chat.

## Settings and setup

**Something wrong?** Settings › About has *Copy details*: the version, your chats' Claude Code, macOS and the shape of the window, for a report, and shown as it is copied.
No chat, path or address goes with it. **Report…** under it opens the form it goes in, on GitHub in your browser, where
anyone can read it: paste no chat and no log. A security hole has [a way of its own](../SECURITY.md#reporting-a-hole).

**Settings** — ⌘, or the cog at the rail's foot — is a sidebar of sections with a search box on top (type *dark*, *zoom*
or *key* to find a setting wherever it is):

- **General** — notifications and sounds, whether every chat is indexed for ⇧⌘F, the fish, which editor a file path opens in, and (in the app) which full screen ⌃⌘F is.
- **Appearance** — Auto, Dark or Light (Auto follows macOS), your accent and ground, a dark frame round the light chat, the app's icon (Thinking, Breath, Surface or Spinnaker: picking one closes the app and opens it again in it, your chats untouched), the text size, and what else the status
  bar shows (a right-click on the bar picks that too).
- **Chat list** — a card you click to choose its parts, down to the square of the project's colour (the list bar's Display has them too); the card size (*One line* keeps every card one height, with a line for the question, a PR that needs you, what it is doing or the last word; or larger only where a chat needs you); *Its words on one line*, for the last word at Medium, and the prompt and reply at Large.
- **Space** (while it is on, under Experimental) — Space in the list's place, its sky, which nodes fade, the lines between tied chats, and what a node says of its agents.
- **Terminal** — the drawers' font, ⌥ as Meta, and a screen reader in the drawer (on by itself while VoiceOver runs). A font you installed yourself, a Nerd Font say, is read from your Fonts folders (`~/Library/Fonts`, `/Library/Fonts`), so it is spaced as its maker drew it. Claude Code's own colours follow the board's, dark or light, once you pick *Auto* in its `/theme`. **Draw on the GPU** (on at first) is lighter on the Mac while Claude writes and joins the lines of its boxes, for some 40 MB more a terminal; at most eight terminals are drawn that way, and one the GPU lets go of is drawn as before, then on the GPU again when it next comes up half a minute on (twice at most). Turn it off for a font whose file is in neither Fonts folder (the GPU draws a stand-in, and its icons blank), to save that memory, or if a drawer tears. **Auto-tiling** gives every new zsh or vim a pane of its own, and **Split by dropping a tab on an edge** (on at first) lets a tab held at a pane's edge split it there. **A button on a query or a command** (on at first, on trial) is the one over Claude's last reply and on the transcript's blocks; ⌥⌘⏎ and ＋ do the same without it.
- **Usage** — whether the board asks for your plan's usage at all, with Claude Code's own login (off on a new board; one from
  before the switch goes on); and what it keeps of your usage, each off until you turn it on: your plan's limits over time (the
  panel's graph — the board then asks for them on its own, a page open or not, every 2 minutes or as often as you pick
  there), each reply's tokens from the transcripts (the cards' tokens, in + out, the panel's projects), and with them each
  chat's name and its project, so a chat still counts for its project once it has left the board. **What you open and
  press** counts each kind of link, tab, key and button, each plugin's place you open, and how many failed, where you
  open a chat and say yes from, and once a minute how many chats ask, work and are ready, never a chat's name, a path, a
  query or a word of yours; *Counts* lists the last two weeks. Turned off, what a switch kept is deleted; *Forget…* deletes all of it. Never a prompt or a
  reply.
- **Projects** — your repo folders and their GitHub org (⌥⌘N lists every repo and clones the ones you don't have), the
  project ⌥⌘O starts a chat in, a colour per project, and the projects you hid.
- **Jira** — your site, email and API token (the token goes to your keychain, never into the file).
- **Slack** — off until you turn it on: the threads your Slack links name and the messages Claude drafts, in the chats; a catch-up on Home; new replies, with a switch of their own.
  It needs the Slack connector on in your Claude (claude.ai › Connectors): another Slack server may give the threads and the drafts, while the catch-up and the watch use that connector alone.
- **PRs** — whether Claude reads a PR before you open it, how many a day, at what effort and with which skill of yours; and whether Haiku is asked which chat a PR lives on. Both off at first.
- **Chat** — the chat's repo: a new one, one you're in, an invitation to join; or leaving it ([Chat with the people you share it with](#chat-with-the-people-you-share-it-with)).
- **Lunch** (while it is on, under Experimental) — the reminder's time and days, and the places whose menus are read ([Lunch](#lunch)).
- **Loops** — what goes on without you and a new one, all of it paused at once, the week's use past which they hold, quiet hours and runs a day; whether a chat that waits looks again by itself, and a reply cut off goes on; and what a link pasted on the list starts.
- **Plugins** — the ones you have, each with its settings, and a box to add one ([Plugins](#plugins)).
- **Experimental** — what is on trial, each part with its switch, off at first: goals, a talk with the fish, a button on a
  query or a command, the board's own Slack cards, pointing at a page and sharing its tab, lunch, PRs' pond and Space.
  Each may change, or go. One that is off has no key, no menu row and nothing at work. A board that had used one before
  the switches came (1.0) kept it on. *The older kinds of loops* have a row only where the setup has one.
- **Updates & access** — where the board's update stands, what it follows (releases, or every commit) and whether it
  updates itself (off to begin with: the status bar says when a release came, and *Update now* takes it), whether the board's key is required yet and a new key
  (every browser then asks for it again), and where the setup file is.
- **About** — what is running, from where, the releases' notes, and *Copy details* for a report.

The sidebar's foot has the keyboard shortcuts and the tour.

After an update, *What's new* shows the release's notes once, then a page or more with an example of what changed most.
*Later* brings it back the next day; ⌥⌘L › What's new and the keys' sheet (?) open it whenever.

The setup is a file of yours, `~/.config/peixairada/config.json` (`$XDG_CONFIG_HOME` moves it) — edit it by hand or
keep it with your dotfiles; the board picks up a change within seconds. One that does not parse is never written over:
the status bar says *setup not read* until it does, and meanwhile the board keeps what it had, or, started with the file
like that, goes by the defaults and runs nothing by itself. A setup:

```json
{
  "roots": [{ "dir": "~/code", "org": "my-org" }],
  "quick": "my-service",
  "projects": { "my-service": { "abbr": "SVC", "color": "#2f7fd8" } },
  "jira": { "site": "https://my-org.atlassian.net", "email": "me@my-org.com" },
  "chat": { "repo": "my-org/chat" }
}
```

An entry the board cannot use (a loop with a cron it does not read, a colour that is not `#rrggbb`) stays in the file as
you wrote it, whatever you change in Settings; Settings › Projects names each, and why.

What the board records as you use it — done ticks, titles, pins — stays in `~/Library/Application Support/peixAIrada/`,
with its key (`key`) and VS Code Web's token (`vsweb-token`). What Settings › Usage keeps goes in `db/board.db` beside it,
a SQLite file readable by you alone.

<details>
<summary>Environment variables</summary>

| Variable | Default | |
|---|---|---|
| `PORT` | `7331` | the board's port |
| `NOTIFY` | `native` (`off` with the app) | who posts notifications |
| `USAGE` | on | `off` never asks for the plan usage, whatever Settings › Usage says |
| `JIRA_API_TOKEN` | the keychain's | the Jira token, if you'd rather not keep it in the keychain |
| `UNDO_CLOSE_MS` | 10 s | how long a zsh closed from its tab can come back; `0` ends it at once |
| `DRAWER_IDLE_MS` | 24 h | an unwatched idle Claude in its drawer ends itself, unless it is set to wake or its prompt holds words not sent; `0` never |
| `VSWEB_FRESH_MS` | 1 h | how often VS Code Web's newest build is fetched ahead of time, once you use it; `0` never |
| `CLAUDE_BIN` `GH_BIN` `CODE_BIN` `TASK_BIN` | from `PATH` | where the CLIs are |
| `CHROME` | Google Chrome | the headless Chrome lunch's Instagram looks and the browser checks run — chrome-headless-shell where Google Chrome is blocked |
| `CODESIGN_ID` | your Apple Development certificate | what signs the app: a name or a hash from `security find-identity -v -p codesigning`; `-` for none |
| `CLAUDE_DIR` · `STATE_FILE` | `~/.claude` · `~/Library/Application Support/peixAIrada/state.json` | what it reads · keeps |
| `CONFIG_FILE` | `~/.config/peixairada/config.json` (beside `STATE_FILE` when that is set) | the setup |
| `DB_FILE` | `db/board.db` beside `STATE_FILE` | what Settings › Usage keeps |
| `KEY_MODE` | — | `lax`: requests without the key answered until the app's page first brings it (the default before 2026-11-06) |

The login agent takes `PORT`, `NOTIFY`, `CHROME`, `CODESIGN_ID` and your `PATH` at `scripts/launchd.sh install`, and no other
of these from your shell: a CLI the board does not find is found once that is run where it works. Banners with no Reply, Yes or
Done on them come from the agent, not the app: a board set up by `make install` before 1.0 was left so, and
`scripts/launchd.sh install`, once more, puts it right.

</details>

### What leaves your machine

A chat's words go to Claude as Claude Code sends them, with the board or without. What the board itself asks the network
for, and what of yours goes along:

- **GitHub**, through `gh` and `git`, signed in as you: PR states and a search for your open PRs, every few minutes;
  clones, and the commits of a PR or a branch you open; what you press in PRs (answers, reviews, a check run again, a
  merge) or said **Always** to; the lines each PR changes, while its pond shows; the chat's calls, once you join one (with
  none, a look for an invitation every ten minutes); people's faces in PRs and the chat. A `git fetch` every half hour of
  the board's own checkout, for its updates, and of each plugin cloned from there.
- **Claude**, on your plan, as any of your chats' words go:
  - a PR you have it review or fix: its words, its comments and its code, with what Claude reads in the checkout. With
    Settings › PRs › *Read a PR before you open it* on (off at first), as soon as your review is asked
  - a PR's second opinion (only with its switch in Settings › PRs on): the message that named the PR in a chat that does
    not own it, the reply after it, both chats' titles and the PR's title, author and branch
  - a Slack draft or an answer you send (its words and its place, through your Claude's Slack connector); at your press,
    Home's catch-up (what it finds) and a thread's last word (the thread as the chat has it, the PRs' titles); the watch
    over your chats' threads, while its switch is on
  - a question to the fish, as you ask: your words and the talk's last ones, your chats' titles, projects and states, the
    PRs in the PRs place, your plan's use, the names of the settings and keys
  - a plugin's question, when you press what asks it; a loop's rounds, once you make one, and what they look up on
    GitHub; the pictures of lunch's menus
- **Anthropic**, for your plan's usage (only with Settings › Usage › *Show your plan's usage* on): asked with Claude Code's
  own login token, read from your keychain, kept nowhere else and sent nowhere else; while a page shows it, and on its
  own while Settings › Usage keeps it, a loop, a chat's look again or one that keeps going waits on it, or the morning
  brief or the fish asks. And a connection opened to its API and closed with nothing sent, to tell that the network is
  back for a reply it cut off.
- **Jira**, once you set it up. **Slack**, for a thread whose link you click where Claude has not read it, asked by that
  chat's connector.
- **npm's registry**, on an update that changes the board's packages (`npm ci`), and **Homebrew**, where you pick Zed as
  your editor and it is not here (`brew install --cask zed`): nothing of yours goes along.
- **VS Code**'s update service, every hour where you opened VS Code Web in the last 30 days: a new build is downloaded in
  the background (over 600 MB on disk each, kept by VS Code in `~/.vscode/cli`), the editor's server started for it on
  `127.0.0.1:7332`.
- **Instagram**, for the restaurants' pages, once lunch is set up; **Wikipedia**, for the goal counter while the status bar
  shows it (every half hour at most); a GIF's host (Giphy, Tenor, Imgur), where a message of the chat links one.
- **A plugin** you install reaches what it likes, as you.

Transcripts hold everything Claude read: keep the server on `127.0.0.1` — past it, the key crosses your network
unencrypted.

## What 1.x keeps

A release has two numbers: the second moves with anything new or mended, the first only when something of this list is
taken away. A third, in Settings › About, counts the commits since that release. Through every 1.x:

- **Your setup file**: `roots`, `quick`, `projects`, `jira`, `chat`, `colors`, `icon`, `prs`, `slack` (but its `cards`),
  `loops` (but a loop with a goal), `loopRules`, `auto`, `plugins` and `x` keep their names and what they mean. A key the
  board does not know stays in the file as you wrote it.
- **What the board keeps of yours**, your ticks, titles, pins and projects: a newer version opens what an older one left.
  An older one started over it carries along the keys it does not know, in `state.json` and in the setup, so they are
  there when you come forward again.
- **Plugins**: one that asks for the plugin API 3 to 9, and uses nothing newer, loads and works as it did.
- **The environment variables** of the table above keep their names and what they do.

Not promised, so it can change or go in any release: what is on trial (Settings › Experimental, with `fish` and `lunch` in
the setup), what the plugin API has from 10 on, the server's HTTP routes, and the tables of its database.

## Hacking

`npm test` · `npm run check` (with the lint and the format: `npm run format` is Prettier and ESLint's fixes, `npm run lint` ESLint) · `npm run scenarios` · `npm run shell` (the app's own window, read off its pixels, out of your way). The pictures are taken on a made-up board
(`scripts/readme/board.mjs`), never yours: `npm run scenario -- scripts/readme/shots.mjs` redraws the stills, and
`npm run scenario -- scripts/readme/clips.mjs --timeout 900000 [-- <clip>…]` the README's clips (animated WebP, by
libwebp's `img2webp` — `brew install webp`); VS Code Web's want the `code` CLI. The browser checks drive Google Chrome
(`CHROME` points at another; under chrome-headless-shell the one scenario that needs Chrome's newer headless is skipped); `npm run webkit` runs the board in WebKit, the app's engine, and `npm run perf` measures
what it costs there on a busy made-up board (`-- --against <commit>` beside an older one, `-- --app` the app as it
runs). The API from a terminal wants the key too: `scripts/board.sh /api/terminals` sends it; `npm run verify` and
`npm run webkit` hand the page the live board's (`KEY=` for another). [CLAUDE.md](../CLAUDE.md) holds the working
notes, [DECISIONS.md](DECISIONS.md) what is open, decided against and decided.

Home's sea is [*ocean sunset*](https://ascii.rest/ocean-sunset/) by [bas3line](https://github.com/bas3line/ascii)
(MIT), ported as it stands for dusk; the other hours, the moon, the lights and the leaping fish are ours.
