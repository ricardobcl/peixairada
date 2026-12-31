// The plugin API, 13 (2026-12-28): what a plugin's two parts are handed — its server part's `ctx` (lib/pluginhost.mjs)
// and its page part's `window.peix.ext` (public/js/plugins.js) — for a plugin author's editor to complete. A change
// here is a change there, and moves PLUGIN_API (lib/plugin-range.mjs). What says API 10 or later is experimental, the
// rest stays through 1.x (docs/GUIDE.md, What 1.x keeps). docs/PLUGINS.md says the rest; examples/plugin is a small whole one.

/** plugin.json */
export interface PluginManifest {
  /** a-z, 0-9 and -, 32 at most: its routes, its settings (`x.<name>`), its tabs' keys */
  name: string;
  /** the least plugin API it needs: a board loads what asks for 3 up to its own, 13 */
  api: 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
  version?: string;
  description?: string;
  /** an ES module whose `start(ctx)` runs in a process of its own */
  server?: string;
  /** a script run in the board's page, after the page's own */
  page?: string;
  /** a stylesheet after the page's */
  css?: string;
}

// ---- the server part -----------------------------------------------------------------------------------------------

export interface PluginRequest {
  method: string;
  /** past /api/x/<name> */
  path: string;
  query: Record<string, string>;
  body: any;
}

export interface PluginChatRef {
  id: string;
  cwd: string | null;
}

/** A PR that is a chat's own work, as `ChatBrief.own` gives it. */
export interface ChatPr {
  url: string;
  /** `owner/name` */
  repo: string;
  /** a draft is open; null while GitHub has not been asked */
  state: 'open' | 'merged' | 'closed' | null;
  /** GitHub's time; null for one that is not merged, or when nobody read it */
  mergedAt: string | null;
}

/** A chat as a server part is told it: nothing of its transcript but its title. */
export interface ChatBrief {
  id: string;
  cwd: string | null;
  project: string | null;
  branch: string | null;
  title: string;
  status: string;
  /** a question of Claude's waits on you */
  asking: boolean;
  alive: boolean;
  done: boolean;
  muted: boolean;
  snoozed: boolean;
  lastActivity: string | null;
  /** its PRs' URLs */
  prs: string[];
  /** of those, the ones that are its own work (API 13): it opened or worked on them, and nobody else opened them. The repos
   *  they touch are the `repo`s here. A sweep over many people's repos has many: weigh it before you call them theirs */
  own: ChatPr[];
  /** its Jira tickets' keys */
  tickets: string[];
  /** what this plugin's `summarize` said of it */
  x: unknown;
}

export interface PluginContext {
  readonly name: string;
  /** its folder */
  readonly dir: string;
  readonly api: number;
  /** where it may serve HTTP of its own — the page reaches it under /x/<name>/, streams and WebSockets too — or null */
  readonly socketPath: string | null;
  /** the board's log, under its name */
  log(...args: unknown[]): void;
  /** its part of the setup file, `x.<name>`: a copy, current as the setup changes */
  config(): Record<string, any>;
  /** `fn(config)` with its new `x.<name>` (a copy) each time a change of the setup changed it — the file edited, or the
   *  board saving it —, not for a change elsewhere in it; `config()` and `roots()` say the new setup by then */
  onConfig(fn: (config: Record<string, any>) => unknown): void;
  /** the setup's roots */
  roots(): { dir: string; org: string }[];
  /** a path, `~` as the home folder */
  home(path: string): string;
  /** where a command is, as the board finds its own */
  findBin(name: string): Promise<string | null>;
  /** a folder's Taskfile tasks that launch claude */
  launchers(cwd: string): Promise<{ name: string; desc?: string }[]>;
  /** a chat as the page sees it */
  chat(id: string): Promise<PageChat | null>;
  /** every chat on the board, briefly */
  chats(): Promise<ChatBrief[]>;
  /** every chat, and again each time one changes or goes (their ids), no page open */
  onChats(fn: (chats: ChatBrief[], news: { changed: string[]; gone: string[] }) => unknown): void;
  /** its JSON calls, /api/x/<name>/…: `{status?, body}`, or nothing for one not its own */
  route(fn: (request: PluginRequest) => { status?: number; body?: any } | null | undefined | Promise<{ status?: number; body?: any } | null | undefined>): void;
  /** every word of yours and Claude's: `bag` its own per chat, begun again when the chat is read again */
  onText(fn: (bag: Record<string, any>, text: string, at: { ts: string; by: 'user' | 'claude' }) => void): void;
  /** what a chat's summary carries as `x.<name>`, small and plain; null for nothing */
  summarize(fn: (bag: Record<string, any>, chat: PluginChatRef) => unknown): void;
  /** a chat's `x.<name>` set now (API 5): small, plain JSON, null for nothing; a chat not on the board is ignored. The
   *  later of this and `summarize` wins */
  tell(chatId: string, value: unknown): void;
  /** where a chat's PRs are out (API 13), said after a PR's name in its Slack cards: `words` as 'merged · not on sandbox',
   *  40 characters at most; null for nothing. Kept until said again, or the plugin ends; a chat not on the board is ignored */
  out(chatId: string, said: { url: string; words: string }[] | null): void;
  /** `fn` every `ms`, a second at least; a stop back */
  every(ms: number, fn: () => unknown): () => void;
  /** an event to every page, heard by the handle's `on(event)` */
  broadcast(event: string, data?: unknown): void;
  /** a notification, as the board's are; a press of one of its buttons comes to `onAlert` */
  alert(alert: {
    id?: string;
    title: string;
    body?: string;
    chat?: string;
    actions?: { id: string; title: string }[];
    /** what a click on the banner opens instead of its chat: one of its places — its `arg` handed to the place's `open`,
     *  plain JSON, 2000 characters at most (API 9) —, or a tab on its chat */
    open?: { place: string; arg?: unknown } | { tab: string; arg?: string | null };
  }): void;
  onAlert(fn: (press: { id: string; action: string; chat: string | null }) => unknown): void;
  /** a new chat in `cwd`, a folder under the setup's roots, through `task` when it names one of `launchers(cwd)`, its
   *  `text` typed once its claude is up, never sent: only within a minute of a press of one of its alerts, one chat a
   *  press. A task the folder does not list (none where Claude Code has not trusted it) is a rejection saying so */
  startChat(options: { cwd: string; text?: string; task?: string | null }): Promise<{
    terminal: string;
    sessionId: string | null;
    typed: boolean;
    why: string | null;
  }>;
  /** Claude asked once (API 9), for a press and never on a timer: each uses your plan. `prompt` (60 000 characters at most)
   *  has all it may read — it has no tool, no MCP server, no folder and none of your settings —, and nothing secret;
   *  `schema`, a JSON schema of an object, is the answer's shape. A rejection in words fit to be shown when claude is not
   *  installed, gives no answer in `timeout` ms (60 000 unless said, 70 000 at most, inside a route's 75 s) or is still
   *  answering this plugin's last one: one at a time. `model`: the board's reader's unless said. Ended with the plugin */
  reader<Answer = any>(options: { prompt: string; schema: Record<string, any>; timeout?: number; model?: string }): Promise<Answer>;
  /** its own file in the board's state folder */
  readState(): any;
  writeState(value: unknown): void;
  /** a folder of its own in the board's state folder — a cache, a database —, made the first time it is read: 0700,
   *  this user's alone. Its code's folder is `dir` */
  readonly dataDir: string;
  /** what `kubectl` may change without a question in the chats the board starts (API 13): the clusters by the name a
   *  context has, `*` for any letters in one. With a list said, a command that changes any other, or names no cluster,
   *  asks you first in Claude Code's own dialog, and is a no while nobody is here. Reads never ask. The last list said
   *  holds while the plugin is on; none said by any plugin, and the board asks nothing */
  gate(rules: { kubectl: { free: string[] } }): void;
  /** something Claude may ask of the plugin (API 13): a tool in the chats the board starts, on the list Claude reads.
   *  Said in `start`; the same name again, in other words, takes its place */
  tool(spec: ToolSpec): void;
}

/** A tool a plugin lends Claude. `input` is a JSON schema of an object; `at.chat`, the chat it is asked in. */
export interface ToolSpec<Input = any> {
  /** a-z, 0-9 and _: Claude knows it as `mcp__peixairada__<plugin>_<name>` */
  name: string;
  /** one line, over what it answered */
  title: string;
  /** what Claude reads: what it is for, and when to reach for it */
  description: string;
  input: { type: 'object'; properties: Record<string, any>; required?: string[] };
  /** null, or no `ask` at all: the call runs. Else a question put to the user where they type, over `code` whole. The
   *  answers are the board's: they see it first, Claude gets it, or no. While nobody is here nothing runs */
  ask?(input: Input, at: { chat: string }): ToolQuestion | null | Promise<ToolQuestion | null>;
  /** its answer, a table or a text; what it throws Claude reads, so say what to do about it */
  run(input: Input, at: { chat: string }): ToolAnswer | Promise<ToolAnswer>;
}

export interface ToolQuestion {
  /** a word over the question, 12 letters at most */
  chip: string;
  /** production is drawn in violet */
  tone?: 'production';
  /** the question itself, one line */
  title: string;
  /** Claude's own reason, said as Claude's */
  why?: string;
  /** what would run, shown whole: one that does not fit the chat's window is refused */
  code?: string;
}

export interface ToolAnswer {
  columns?: string[];
  rows?: unknown[][];
  text?: string;
  /** a few words beside its title */
  note?: string;
}

// ---- the page part -------------------------------------------------------------------------------------------------

/** A chat as the page has it, and as `ctx.chat(id)` gives it: the board's own, the very object the page draws, so read it
 *  and change nothing. **What is named here is what a plugin may count on** (test/plugin-chat.test.mjs); the rest is the
 *  board's, renamed or gone as it needs. A time is an ISO string; what a chat has none of is null or not there. */
export type PageChat = Record<string, any> & {
  id: string;
  title: string;
  cwd?: string;
  /** its repo's folder, by its name */
  project?: string;
  gitBranch?: string;
  model?: string;
  /** `working`, `needs-input` (Claude asks you) or `idle`; `stale` once its claude has ended, `unknown` for one with no
   *  word that says */
  status?: string;
  /** its claude runs, here or elsewhere */
  alive?: boolean;
  /** when it came to be, for one the board saw begin with no word in it yet; null for the rest */
  startedAt?: string | null;
  lastActivity?: string | null;
  lastUserAt?: string | null;
  lastReplyAt?: string | null;
  /** your last words, and Claude's, cut short */
  lastPrompt?: string | null;
  lastReply?: string | null;
  prs?: ({ url: string } & Record<string, any>)[];
  tickets?: ({ key: string; url: string } & Record<string, any>)[];
  /** ticked, and ticked for good; taken off the board, which `chats()` still has */
  done?: boolean;
  forGood?: boolean;
  removed?: boolean;
  muted?: boolean;
  /** put away till a time or an event: something while it is, null else */
  snooze?: Record<string, any> | null;
  /** what each plugin's server part said of it, `x.<name>` */
  x?: Record<string, any>;
};

export interface PluginRow {
  t: string;
  sub?: string;
  off?: boolean;
  /** amber, the board's working ink; never red, which is the board's own (`warn: true` is the same) */
  tone?: 'warn';
  /** @deprecated `tone: 'warn'` */
  warn?: boolean;
  /** a 16 px stroke drawing, SVG shapes alone */
  icon?: string;
  fn: (at: { at?: [number, number] }) => unknown;
}

export interface PluginPlace {
  id: string;
  title: string;
  icon: string;
  /** the list's column (as PRs), or both columns (as Skills) */
  area: 'list' | 'main';
  /** `arg`: what `openPlace(id, arg)` or a banner opened it with (API 9); undefined from the rail, the launcher or a reload */
  open(box: HTMLElement, handle: PluginHandle, arg?: any): void;
  /** opened again with something in hand while it is open (API 9); a place without it is shut and opened anew */
  again?(arg: any): void;
  close?(): void;
  /** Esc in a `main` place: true when it stepped back within itself, else the place shuts (API 8) */
  back?(): boolean;
  /** on its rail button and the list's bar; red only while `asks`; anything but a positive whole number is none */
  count?(): number;
  asks?(): boolean;
  /** whether the rail shows it */
  shown?(): boolean;
  /** the place whose button this one stands under (API 13), `<plugin>:<id>`: while that one is on the rail, this has no
   *  button of its own unless pinned, and is a row of that button's menu. That one gone or off the rail, it has its button
   *  as before; so has one under a place that itself stands under another. One that `asks` has its red button always */
  under?: string;
  /** a few words for its row in that menu (API 13): `5 rows read`, `nothing of yours`. Plain, 40 characters at most, from
   *  what it knows already: it is asked again on every draw while the menu is up. None, and its count is there */
  says?(): string;
  /** its place among the rows of that menu (API 13), the least first; those with none after, as the plugins load */
  order?: number;
}

export interface PluginTabLife {
  show?(): void;
  hide?(): void;
  resize?(size: { width: number; height: number }): void;
  close?(): void;
}

export interface PluginTab {
  key: string;
  arg: string | null;
  chat: { id: string; cwd: string | null; branch: string | null; title: string };
  handle: PluginHandle;
  /** opened by a press just now (API 12); false for one a reload of the board brought back, which starts nothing by itself */
  asked: boolean;
}

export interface PluginTabKind {
  kind: string;
  title: string;
  icon?: string;
  /** its tab's name for a chat, the title else */
  label?(chat: PluginTab['chat'], arg: string | null): string;
  /** whether ＋ lists it for this chat; words (API 12) are the row's, where the title says too little of what it does */
  plus?(chat: PluginTab['chat']): boolean | string;
  mount(box: HTMLElement, tab: PluginTab): PluginTabLife | void;
}

/** A block of a reply of Claude's, or what is selected in one or in a file's tab (API 12): a copy, to read. */
export interface PluginBlock {
  /** the same for the same block while its reply stands */
  id: string;
  /** a query, a command, or neither: by the language it names, else by what it says */
  kind: 'sql' | 'shell' | 'other';
  /** the language as Claude wrote it after the fence, or a file's by its name; '' for none */
  lang: string;
  /** as Claude wrote it, no line break at its end; of a file, what is selected to the character */
  text: string;
  /** when it was said, ISO; null when not known, and for a file's */
  at: string | null;
  /** the reply's own words above it, its other blocks left out, 2000 characters at most, the nearest last: what it is
   *  said to be, where it is said to run; '' for a file's */
  before: string;
  from: 'reply' | 'selection';
}

/** What a plugin can do with a block (API 12): a button on it, a row at the top of ＋, ⌥⌘⏎. With `answer`, `fn` or both.
 *  An offer runs only what its label says, and only a read; a shell command is typed and never run. */
export interface PluginOffer {
  /** on the button: `Run orders · dev`; 48 characters at most */
  label: string;
  tip?: string;
  /** violet: production */
  tone?: 'production';
  /** a 16 px stroke drawing, SVG shapes alone */
  icon?: string;
  /** pressed. It opens or types, and never runs: what runs it is a press there. A throw or a rejection is said, in its
   *  words. Beside an `answer` it is the second way, a row under the button's ▾ */
  fn?(block: PluginBlock): unknown;
  /** pressed: it runs what its label says, a read, and says what it found in `box`, under the block (API 13). The board
   *  holds the card, its place, its scroll, Run again and what went wrong; it is in memory alone, gone with a reload.
   *  Pressed again, `box` is as it was left. Eight rows at most: more is for beside */
  answer?(box: HTMLElement, block: PluginBlock & { pick?: string }, at: PluginAnswerAt): Promise<void> | void;
  /** a question first, where the answer is not certain: rows of a menu; the picked one's `id` is handed on as `block.pick`
   *  (API 13) */
  first?: { t: string; id: string; sub?: string }[];
}

export interface PluginAnswerAt {
  chat: PageChat;
  handle: PluginHandle;
  /** where `box` stands: in the transcript, over Claude's terminal, or `beside`: there is no room for a card (a low window,
   *  a selection), `box` is shown nowhere, and the answer opens a tab of its own */
  where: 'words' | 'terminal' | 'beside';
  /** the card was put away, or run again: what it waits for is of no more use */
  signal: AbortSignal;
  /** what it shows stands beside now: the card here goes */
  beside(): void;
  /** the menu of its ···: these rows, then the board's own, Run again and Put it away */
  menu(rows: { t: string; fn(): void }[], button: HTMLElement): void;
}

/** One of the six marks (docs/PLUGINS.md, The marks) and the line after it. */
export interface PluginMark {
  /** there or done; on its way; not there; broke; handed on; nobody could look */
  mark: 'on' | 'part' | 'off' | 'broke' | 'gate' | 'unknown';
  /** how far a `part` is: none unless said */
  level?: 'none' | 'low' | 'high';
  /** a `broke` that is broken still, and theirs to mend: amber */
  now?: boolean;
  /** a `gate` nothing has passed yet */
  shut?: boolean;
  /** the one that stays when there is room for one: what broke, else the furthest it is, unless said */
  lead?: boolean;
  /** the line to the next mark: walked, the way ahead (unless said), or a guess */
  leg?: 'gone' | 'road' | 'guess';
}

export interface PluginHooks {
  /** a chat's menus: `card`, its right-click; `launcher`, ⌥⌘L's actions; `head`, the chat header's ··· */
  rows?(chat: PageChat, where: 'card' | 'launcher' | 'head'): (PluginRow | { hr: true })[];
  /** links in the transcript, http(s) or a scheme of its own; one over the whole of a board link wins it, one that cuts
   *  into a board link or meets a plugin link found before it is no link */
  links?: { re: RegExp; href(match: RegExpMatchArray): string | null; title?(match: RegExpMatchArray): string }[];
  /** links it claims, `acmeapp:…`: clicked in the transcript or on its card line, its `open` */
  schemes?: { scheme: string; open(url: string, at: { chat: PluginTab['chat'] | null }): unknown }[];
  /** its section of Settings › Plugins: drawn into `box`, or its markup returned */
  settings?(box: HTMLElement, handle: { name: string; api: PluginHandle['api']; esc(text: string): string }): void | string | Promise<void | string>;
  /** the open chat changed: it, or null when none is; not called at register (read `handle.current()` then) */
  current?(chat: PageChat | null, handle: PluginHandle): void;
  places?: PluginPlace[];
  tabs?: PluginTabKind[];
  /** what it does for another plugin that asks (`handle.ask('<this plugin>:<name>', args)`, API 9), `from` the asker's
   *  name: its answer or a promise of it, plain JSON both ways; a throw is the asker's rejection, in its words */
  offers?: Record<string, (args: any, at: { from: string }) => any>;
  /** a few words on a card, on the one line every plugin's share, none on a chat done or snoozed: a `.xund` with
   *  `data-plugin`, and `data-key` from `key` (named as a tab kind is). `wrong` (API 10): something of this chat's is
   *  wrong, so it comes first, in violet */
  under?(chat: PageChat): string | { text: string; tip?: string; href?: string; key?: string; wrong?: boolean } | null;
  /** a glyph in a card's top row (API 10), after the worktree's: what the chat has or came from, `icon` a 16 px stroke
   *  drawing as a place's; none on a chat done or snoozed. An `.xmark` with `data-plugin` and `data-key`, as `under`'s */
  mark?(chat: PageChat): { icon: string; tip: string; href?: string; key?: string } | null;
  /** what it can do with a block of the newest reply, or with a selection (API 12): one offer, null for none, or a promise
   *  of either. Asked once a block, and again once the chat's `x` or its branch changed */
  blocks?(block: PluginBlock, chat: PageChat): PluginOffer | null | Promise<PluginOffer | null>;
  /** a mark in the open chat's header (API 13), after its PRs: where its work is. Null while there is no news, which is most
   *  of the time. Asked on each draw, so it only reads; `handle.redraw()` asks again */
  head?(chat: PageChat): {
    /** six at most */
    marks: PluginMark[];
    /** 'on production': 24 characters */
    words: string;
    /** the whole of it in a sentence, for a screen reader and the tooltip */
    label: string;
    /** `news` for the first minutes after it moved; `warn` for what is broken now, and theirs */
    tone?: 'warn' | 'news' | null;
    /** read too long ago */
    old?: boolean;
    /** pressed: its box under the header, empty and the plugin's to draw (`.pxmsay`, `.pxmstops`, …), until Esc, a press
     *  outside, another chat, or `shut()`; `close` is told once, of an async one shut early as soon as it answers */
    open(box: HTMLElement, at: { chat: PageChat; handle: PluginHandle; shut(): void }): void | { close?(): void } | Promise<void | { close?(): void }>;
  } | null;
  /** a section of the open chat's properties */
  props?(chat: PageChat): { title?: string; items: { t: string; sub?: string; tip?: string; href?: string; fn?(): unknown }[] } | null;
  /** segments on the status bar: never red */
  bar?(): {
    text: string;
    tip?: string;
    /** amber or green; a `warn` gives way last on a narrow bar, after the board's own parts, one at a time from the right */
    tone?: 'warn' | 'ok';
    /** its `data-key`, beside `data-plugin`, for the plugin's CSS: named as a tab kind is (lower case, digits, `-`) */
    key?: string;
    /** gives way last, as a `warn` does, in no colour of its own */
    keep?: boolean;
    /** pressed: the segment's rect, and where `handle.menu` puts a menu above it */
    fn?(where: { at: [number, number, true]; rect: { left: number; top: number; width: number; height: number } }): unknown;
  }[];
}

/** A cookie a page is opened with: its URL's host's alone (no Domain), held in memory by the app, never on disk. */
export interface PageCookie {
  /** a token: letters, digits, !#$%&'*+-.^_`|~ */
  name: string;
  /** printable ASCII but `;`; name and value 4096 characters at most, 20 cookies */
  value: string;
  /** `/` unless said */
  path?: string;
  /** the URL's https unless said */
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
  /** epoch ms; none, a session's */
  expires?: number;
}

/** A web page of a place's own, or of a tab's (pageIn): over its box while that is in front and the box shows, kept
 *  loaded else; a tab's ends with its tab. */
export interface PlacePage {
  /** `window`: a browser's, where the rest does nothing */
  readonly shown: 'place' | 'tab' | 'window';
  /** where it is now */
  url(): string;
  /** over another box; its own is followed as what is around it changes size (or said again, moved by anything else) */
  put(box: HTMLElement): void;
  /** a browser's buttons; `external` its address in your browser */
  nav(what: 'back' | 'forward' | 'reload' | 'external'): void;
  /** another address of the same host, in the same login; throws for another host */
  go(url: string): void;
  /** whether Claude may be given it: opened with `looks`, in an app that can (API 12) */
  readonly looks: boolean;
  /** a picture of it as it stands, kept by the board for a day: its path, and `url` to show it (API 12). Rejected in
   *  words without `looks`, in a browser, and once the page is on another host */
  picture(): Promise<{ path: string; url: string; width: number; height: number }>;
  /** Give to Claude (API 12): a picture of it, its address with no secret in it and its last errors, in the board's own
   *  sheet, typed into that chat's claude at their press and never sent. True once typed, false when dropped; rejected in
   *  words */
  give(chatId: string, given?: { title?: string }): Promise<boolean>;
  /** Click a thing in it (API 12): the next click in the page, which the page never hears, says which one Claude is told
   *  of — its test id, or its role and words, where it is, a cut of the picture — in the same sheet. Asked again, or Esc,
   *  it is left: false. `onPoint` hears it begin and end, for your button */
  point(chatId: string, given?: { title?: string; onPoint?(on: boolean): unknown }): Promise<boolean>;
  /** Let Claude look by itself (API 12): the tab shared for an hour at most, an eye on it, Claude told in the same sheet of
   *  a command that shows it the page as it is then. Asked again it is shared no more; so it is once the page is closed.
   *  True once told. Refused for a page opened with `looks: 'yours'`. `onShare` hears `shared`, `looking` and `''` */
  share(chatId: string, given?: { title?: string; onShare?(how: '' | 'shared' | 'looking'): unknown }): Promise<boolean>;
  shared(): '' | 'shared' | 'looking';
  close(): void;
}

/** What a program of the plugin's own draws, over a box of its open `main` place or of a tab of its (surfaceIn, API 11; a
 *  tab, API 12), as the app shows it. */
export interface PlaceSurface {
  /** the port that program joins by, and the word it says first: told to it by the plugin's server part, on its stdin,
   *  never in its arguments */
  readonly name: string;
  readonly word: string;
  /** over another box; its own is followed as what is around it changes size (or said again, moved by anything else) */
  put(box: HTMLElement): void;
  close(): void;
}

export interface PlaceSurfaceOptions {
  /** its first picture is on the window, and again after its program went and another joined */
  onShow?(): unknown;
  /** its program is gone; what it showed last stays until another joins, or `close()` */
  onEnd?(): unknown;
  /** ⌘V, while it has the keys */
  onPaste?(): unknown;
}

// ---- the bar of a tab (API 12) ------------------------------------------------------------------------------------------

export interface PluginBarItem {
  /** its own among the bar's: what keeps the focus as the bar is set again */
  id: string;
  /** its words, two or three; with `bare`, its name for a hover, the ··· and a screen reader */
  t: string;
  /** a 16 px stroke drawing before them, SVG shapes alone */
  ic?: string;
  /** the glyph alone */
  bare?: boolean;
  /** a press opens a menu (`handle.menu(rows, at)`): a caret after it */
  menu?: boolean;
  tip?: string;
  /** its key, as said beside it: `⌘⏎` */
  key?: string;
  /** one that stays pressed, and whether it is */
  on?: boolean;
  /** dimmed; as words, why, said on a hover and a press */
  off?: boolean | string;
  /** violet: it reads production */
  tone?: 'production';
  /** `at`: where `handle.menu` goes for it, under the button, or under the ··· for one that folded */
  fn(where: { at: [number, number] }): unknown;
}

export interface PluginBarSpec {
  /** what the tab shows, short: a file, a branch, a database. Cut where there is no room, `tip` or itself on a hover */
  title?: string;
  ic?: string;
  /** the title in the code face */
  mono?: boolean;
  tip?: string;
  /** what there is to say of it, muted: its parts between ` · ` go one at a time from the last, where there is no room */
  sub?: string;
  /** beside the title: what picks what the tab shows */
  lead?: PluginBarItem[];
  /** at the right, the one you want most first: they fold into the ··· from the last back */
  items?: PluginBarItem[];
  /** the ···'s own rows, after what folded */
  more?: (PluginRow | { hr: true })[];
}

export interface PluginBar {
  /** drawn again as the spec says now; what has not changed keeps its node */
  set(spec: PluginBarSpec): void;
  /** gone; the board does it as the tab closes */
  close(): void;
}

// ---- a row of choices (API 9) -----------------------------------------------------------------------------------------

/** One of the few things a place is about: the board knows its id and its words, never what it is. */
export interface PluginChoice {
  /** letters, digits, `_ . : -`, 64 at most; never `all` */
  id: string;
  label: string;
  /** its name where the row is short of width; the label's first three letters unless said */
  short?: string;
  /** said on a hover, after its name */
  tip?: string;
  /** only ever a visit: apart, violet, a lock; never remembered, no key, over as the place is left */
  visit?: boolean;
  /** what the line under the row says after its name on a visit: `read-only` */
  say?: string;
  /** apart from the rest, in a tray of its own (a `visit` one always is) */
  apart?: boolean;
}

export interface PluginChoicesOptions {
  /** the row's name (a-z, 0-9, -): every row with it, any plugin's, opens on the one last pressed in any of them */
  id: string;
  options: PluginChoice[];
  /** why this place cannot do that one, dimmed then, the words said on a hover and a press; null when it can */
  off?(id: string): string | null | undefined | false;
  /** what needs you there, in words: an amber dot. It moves nothing; null for nothing known */
  dot?(id: string): string | null | undefined | false;
  /** a button before the options, for all of them at once: its label. Its id is `all`; this place's own, never carried */
  all?: string;
  /** `all`: open on it */
  start?: 'all';
  /** open on that one as a visit, yours left as it is and a way back shown; no visit when it is yours already. For what
   *  the place was opened with (`arg`): leave it out when the row is made again */
  at?: string | null;
  /** what brought `at`, for the line: `an alert` */
  from?: string;
  /** what the options are, one of them, for the line and a screen reader: `Environment` */
  label?: string;
  /** where the line under the row goes (whose this is, the way back): an element of the place, made a bar across it,
   *  hidden while there is nothing to say. Not said, it goes under the row, at the head's foot */
  line?: HTMLElement;
  /** another one shown, by a press, a key, the way back or `go`; not called for the one it opens on: read `value`. `was`
   *  is the one before — the same when a visit was made yours (Stay): nothing to read again then */
  onChange(id: string, at: { visit: boolean; was: string }): void;
}

/** The row, drawn by the board in the box it was given. */
export interface PluginChoices {
  /** the one shown: an option's id, or `all` */
  readonly value: string;
  readonly visiting: boolean;
  /** shown as a press would, yours from then on, or as a visit; false for one this place cannot do or has not */
  go(id: string, options?: { visit?: boolean; from?: string }): boolean;
  /** `off` and `dot` asked again */
  redraw(): void;
  /** gone; the board does it as the place shuts */
  close(): void;
}

// ---- an editor, JSON to read (API 9) ----------------------------------------------------------------------------------

export interface PluginCompletion {
  label: string;
  /** beside it, muted: a type, a table */
  detail?: string;
  /** its words in a box beside the list, for the one picked */
  info?: string;
  /** what is typed for it, the label unless said */
  apply?: string;
  /** its colour, the one the language gives it */
  kind?: 'keyword' | 'table' | 'column' | 'function' | 'value' | 'text';
  /** -99 to 99: before or after others that match as well */
  boost?: number;
}

export interface PluginEditorOptions {
  lang?: 'sql' | 'json' | 'text';
  value?: string;
  placeholder?: string;
  /** what it holds, for a screen reader: `Query` */
  label?: string;
  readOnly?: boolean;
  /** line numbers */
  lines?: boolean;
  /** what could come at `pos`: `word` is what is typed of it, from `from`. Asked as you type and on ⌃Space, its answers
   *  narrowed by the board as the word grows; with `sql`, the language's own words come too */
  complete?(at: {
    text: string;
    pos: number;
    from: number;
    word: string;
    /** asked for with ⌃Space */
    asked: boolean;
  }): PluginCompletion[] | null | Promise<PluginCompletion[] | null>;
  /** typed or pasted; never for `set` */
  onChange?(text: string): void;
  /** ⌘⏎: all of it, and what is selected (empty when nothing is) */
  onRun?(text: string, selected: string): void;
}

/** An editor in the board's colours: several cursors (⌥-click, ⌃G the next match, ⇧⌘L every one), brackets, undo, a find
 *  of its own (⌘F). The board's keys stay the board's; Esc shuts what is open in it, then gives the keys back. */
export interface PluginEditor {
  value(): string;
  /** all of it replaced; ⌘Z brings the last back */
  set(text: string): void;
  selection(): { from: number; to: number; text: string };
  focus(): void;
  /** a range drawn as wrong, its words on a hover, until what is in it changes; null for none */
  mark(wrong: { from: number; to?: number; message: string } | null): void;
  /** its find, opened on what is selected */
  find(): void;
  close(): void;
}

export interface PluginJsonOptions {
  /** searched from the start, as `find` does */
  find?: string;
  /** how many levels are open at first; as much as reads well unless said */
  open?: number;
  /** what an object in a list is called in place of its position — drawn, searched as a key is, in a piece's path —,
   *  nothing for its position; `keys` ends with it. A path copied keeps the position */
  name?(item: any, keys: (string | number)[]): string | null | undefined;
  /** how many children of a long value are drawn before its "more": 20 of one with over 100, unless said; said, a long
   *  one has over twice as many */
  first?: number;
  /** how many of the pieces found are drawn before the "more": 30 unless said */
  hits?: number;
  /** more rows for a value's menu, after Copy value and Copy path */
  actions?(at: { path: string; keys: (string | number)[]; value: unknown }): (PluginRow | { hr: true })[];
}

/** A value as a tree: coloured, folded where it is long, a value copied on a press. */
export interface PluginJson {
  /** another value, what is folded and searched kept */
  set(value: unknown): void;
  /** the pieces whose key or value has these words, each under its path; '' for all of it again: how many there are */
  find(text: string): number;
  close(): void;
}

export interface PluginHandle {
  readonly name: string;
  /** its JSON calls: /api/x/<name>/<sub> */
  api(method: string, sub?: string, body?: unknown): Promise<any>;
  /** its server part's events (ctx.broadcast) */
  on(event: string, fn: (data: any) => void): void;
  /** at [left, top], or above [left, bottom, true]; under the chat header when not said */
  menu(rows: (PluginRow | { hr: true })[], at?: [number, number] | [number, number, boolean]): void;
  note(text: string, bad?: boolean): void;
  store: { get(field: string, fallback?: unknown): any; set(field: string, value: unknown): void };
  /** a new chat in a folder, through a launcher when `task`, its words typed in once its claude is up */
  startChat(options: { cwd: string; task?: string | null; prompt?: string; send?: boolean }): Promise<any>;
  open(id: string): void;
  chat(id: string): PageChat | null;
  chats(): PageChat[];
  current(): string | null;
  /** the transcript drawn again: its links as they are now */
  relink(): void;
  config(): { roots: { dir: string; org: string }[] };
  esc(text: string): string;
  /** what it draws on the board changed: the board drawn again */
  redraw(): void;
  /** one of its places, or another plugin's as `<plugin>:<id>`, opened (the open place shut): whether there was one.
   *  `arg`, plain JSON, is handed to its `open`, or to its `again` when it is open already (API 9) */
  openPlace(id: string, arg?: unknown): boolean;
  closePlace(): void;
  /** a command typed into a chat's zsh, never run: on a line of its own, a fresh zsh when that one's is taken; rejects
   *  when nothing took it */
  typeInShell(chatId: string, command: string): Promise<void>;
  /** words typed into a chat's claude in its drawer here, never sent: text, not keys (a CR is a line break), only while
   *  Claude Code waits on nothing (never into a dialog); rejects saying why when nothing took them */
  typeInChat(chatId: string, text: string): Promise<void>;
  /** a text for the chat's claude in a sheet, whole and theirs to change, a character that doesn't show written out:
   *  typed at their press, never sent, the chat opened with the keys in its prompt; one that runs nowhere is resumed
   *  first (API 12). True once typed, false when dropped; rejected in words where it could not be typed. `title` says
   *  what the text is, short. `seen` (API 13): every value the text gives, each with the element that shows it. All of
   *  them whole on screen as it is called, and no character in the text that doesn't show, it is typed with no sheet. Rows
   *  of a database go in a fence that says `rows`: the board's own search never keeps what is in one */
  giveToChat(chatId: string, given: { title?: string; text: string; seen?: [HTMLElement, string][] }): Promise<boolean>;
  /** a chat that runs nowhere resumed in a drawer here, as the board's Resume does it — nothing sent, the chat not
   *  opened —: resolved once its claude is up and waits on nothing (`resumed` false for one already in a drawer here),
   *  so typeInChat can type into it; rejected saying why (it asks you, runs elsewhere, has nothing to resume) */
  resumeChat(chatId: string): Promise<{ terminal: string; resumed: boolean }>;
  /** a command run in a tab of its own on the chat, in front (a `main` place over it shut), titled — run, not typed: the press was the go —, through
   *  the shell a drawer's claude goes through (your login shell's PATH), the command never in its argv: `code` once it
   *  ends, 0 or 130 (⌃C) and its tab gone with it, another and a zsh stays on its output, null when the tab was closed
   *  first; the same run while it runs shown and waited for, never started twice; rejects when it could not start */
  runInTab(chatId: string, command: string, options?: { title?: string }): Promise<{ code: number | null }>;
  /** a tab of its own `kind`, or of another plugin on the board as `<plugin>:<kind>`, opened or shown: its key, or a
   *  rejection saying why not */
  openTab(chatId: string, kind: string, arg?: string | null): Promise<string>;
  /** a web page on a tab of the chat's, its cookies set for the URL's host first (the app); a browser opens a window
   *  without them. https, or http on localhost, 127.0.0.1, [::1]; rejected with the reason else */
  openPage(chatId: string, url: string, opts?: { title?: string; cookies?: PageCookie[] }): Promise<{ shown: 'tab' | 'window' }>;
  /** a web page inside its open `main` place, over `box`, an element of it, its cookies set for the URL's host first
   *  (the app), in a store of its own, never one an earlier call used; a browser opens a window without them. The same
   *  addresses as openPage's; four at once at most (API 8). A box of a tab of its is as good (API 12): the page is up
   *  while the tab is in front, has the keys while it is clicked or gone to, and ends as the tab closes */
  pageIn(
    box: HTMLElement,
    url: string,
    opts?: {
      title?: string;
      cookies?: PageCookie[];
      onUrl?(url: string): unknown;
      /** whether a chat's Claude may be given a picture of it and its errors (API 12): `true` for a page with nobody in it
       *  or a test person, `'yours'` where they are in it as themselves, which the sheet then says. Left out: never */
      looks?: boolean | 'yours';
    },
  ): Promise<PlacePage>;
  /** what a program of the plugin's draws, over `box`, an empty element of its open `main` place, with its corners: a
   *  surface shared by the two, nothing coded or sent. Ends as the place shuts; four at once at most. In a tab of its too
   *  (API 12), ended as the tab closes. Rejected in a
   *  browser and in an app older than it, where the plugin shows it another way (API 11) */
  surfaceIn(box: HTMLElement, options?: PlaceSurfaceOptions): Promise<PlaceSurface>;
  /** another plugin's offer, `<plugin>:<name>`, asked with plain JSON: its answer, a copy; rejected in words when that
   *  plugin is not on the board, does not offer it, or threw (API 9) */
  ask(what: string, args?: unknown): Promise<any>;
  /** the row a tab has under the strip, the same one the board's own tabs have, in a box at the top of its tab or its
   *  place: one height, one shape of button, what does not fit behind its ··· (API 12) */
  bar(box: HTMLElement, spec: PluginBarSpec): PluginBar;
  /** a row of choices in a box of its place's head, shared by its id across plugins (API 9). Made once, as the place
   *  opens; made again while the place is open, it stands where it was */
  choices(box: HTMLElement, options: PluginChoicesOptions): PluginChoices;
  /** an editor in a box, which it fills; fetched the first time one is asked for (API 9) */
  editor(box: HTMLElement, options?: PluginEditorOptions): Promise<PluginEditor>;
  /** a value as a tree to read, search and copy from (API 9) */
  json(box: HTMLElement, value: unknown, options?: PluginJsonOptions): PluginJson;
  /** text as escaped, coloured markup for a `pre`, in a language the board colours (`sql`, `json`, `javascript`…); one
   *  it does not know, or a very long one, is only escaped (API 9) */
  highlight(text: string, lang: string): string;
  /** its own server's address under /x/<name>/, keyed: a picture, a stream, a fetch */
  url(sub?: string): string;
  wsUrl(sub?: string): string;
}

export interface PluginPage {
  register(name: string, hooks?: PluginHooks): PluginHandle;
  api: number;
}
