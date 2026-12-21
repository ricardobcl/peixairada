// The plugin API, 8 (2026-12-21): what a plugin's two parts are handed — its server part's `ctx` (lib/pluginhost.mjs)
// and its page part's `window.peix.ext` (public/js/plugins.js) — for a plugin author's editor to complete. A change
// here is a change there, and moves PLUGIN_API (lib/plugin-range.mjs). docs/PLUGINS.md says the rest; examples/plugin
// uses all of it.

/** plugin.json */
export interface PluginManifest {
  /** a-z, 0-9 and -, 32 at most: its routes, its settings (`x.<name>`), its tabs' keys */
  name: string;
  /** the least plugin API it needs: a board loads what asks for 3 up to its own, 8 */
  api: 3 | 4 | 5 | 6 | 7 | 8;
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
  chat(id: string): Promise<Record<string, any> | null>;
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
    /** what a click on the banner opens instead of its chat: one of its places, or a tab on its chat */
    open?: { place: string } | { tab: string; arg?: string | null };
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
  /** its own file in the board's state folder */
  readState(): any;
  writeState(value: unknown): void;
  /** a folder of its own in the board's state folder — a cache, a database —, made the first time it is read: 0700,
   *  this user's alone. Its code's folder is `dir` */
  readonly dataDir: string;
}

// ---- the page part -------------------------------------------------------------------------------------------------

/** A chat as the page has it: its id, title, folder, branch, PRs, tickets, `x.<name>` — the board's summary. */
export type PageChat = Record<string, any> & { id: string; title: string; cwd?: string; gitBranch?: string };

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
  open(box: HTMLElement, handle: PluginHandle): void;
  close?(): void;
  /** Esc in a `main` place: true when it stepped back within itself, else the place shuts (API 8) */
  back?(): boolean;
  /** on its rail button and the list's bar; red only while `asks`; anything but a positive whole number is none */
  count?(): number;
  asks?(): boolean;
  /** whether the rail shows it */
  shown?(): boolean;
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
}

export interface PluginTabKind {
  kind: string;
  title: string;
  icon?: string;
  /** its tab's name for a chat, the title else */
  label?(chat: PluginTab['chat'], arg: string | null): string;
  /** whether ＋ lists it for this chat */
  plus?(chat: PluginTab['chat']): boolean;
  mount(box: HTMLElement, tab: PluginTab): PluginTabLife | void;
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
  /** a line under a card's title: a `.xund` with `data-plugin`, and `data-key` from `key` (named as a tab kind is) */
  under?(chat: PageChat): string | { text: string; tip?: string; href?: string; key?: string } | null;
  /** a section of the open chat's properties */
  props?(chat: PageChat): { title?: string; items: { t: string; sub?: string; tip?: string; href?: string; fn?(): unknown }[] } | null;
  /** segments on the status bar: never red */
  bar?(): {
    text: string;
    tip?: string;
    /** amber or green; a `warn` gives way last on a narrow bar, after the board's own parts */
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

/** A web page of a place's own (pageIn): over its box while the place is open and the box shows, kept loaded else. */
export interface PlacePage {
  /** `window`: a browser's, where the rest does nothing */
  readonly shown: 'place' | 'window';
  /** where it is now */
  url(): string;
  /** over another box, or its own again after it moved with no change of size */
  put(box: HTMLElement): void;
  /** a browser's buttons; `external` its address in your browser */
  nav(what: 'back' | 'forward' | 'reload' | 'external'): void;
  /** another address of the same host, in the same login; throws for another host */
  go(url: string): void;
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
  /** one of its places, or another plugin's as `<plugin>:<id>`, opened (the open place shut): whether there was one */
  openPlace(id: string): boolean;
  closePlace(): void;
  /** a command typed into a chat's zsh, never run: on a line of its own, a fresh zsh when that one's is taken; rejects
   *  when nothing took it */
  typeInShell(chatId: string, command: string): Promise<void>;
  /** words typed into a chat's claude in its drawer here, never sent: text, not keys (a CR is a line break), only while
   *  Claude Code waits on nothing (never into a dialog); rejects saying why when nothing took them */
  typeInChat(chatId: string, text: string): Promise<void>;
  /** a chat that runs nowhere resumed in a drawer here, as the board's Resume does it — nothing sent, the chat not
   *  opened —: resolved once its claude is up and waits on nothing (`resumed` false for one already in a drawer here),
   *  so typeInChat can type into it; rejected saying why (it asks you, runs elsewhere, has nothing to resume) */
  resumeChat(chatId: string): Promise<{ terminal: string; resumed: boolean }>;
  /** a command run in a tab of its own on the chat, in front, titled — run, not typed: the press was the go —, through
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
   *  addresses as openPage's; four at once at most (API 8) */
  pageIn(
    box: HTMLElement,
    url: string,
    opts?: { title?: string; cookies?: PageCookie[]; onUrl?(url: string): unknown },
  ): Promise<PlacePage>;
  /** its own server's address under /x/<name>/, keyed: a picture, a stream, a fetch */
  url(sub?: string): string;
  wsUrl(sub?: string): string;
}

export interface PluginPage {
  register(name: string, hooks?: PluginHooks): PluginHandle;
  api: number;
}
