// What the page's script finds besides the DOM, for its type check (scripts/typecheck-page.mjs): the vendored builds'
// globals (ESLint's pageGlobals, eslint.config.mjs), what the window carries for the app's shell and the harness, and
// what the page's elements carry. Not served: the page is only what lib/page.mjs puts together.

// The vendored builds (public/vendor/), each its package's file byte for byte, so each typed by its package.
declare const marked: typeof import('marked');
declare const DOMPurify: typeof import('dompurify').default;
declare const Terminal: typeof import('@xterm/xterm').Terminal; // xterm's build puts its exports on the window
declare const FitAddon: typeof import('@xterm/addon-fit');
declare const WebLinksAddon: typeof import('@xterm/addon-web-links');
declare const WebglAddon: typeof import('@xterm/addon-webgl');
declare const UnicodeGraphemesAddon: typeof import('@xterm/addon-unicode-graphemes');

/** highlight.js as the page calls it: its CDN build ships no types. */
interface HighlightResult {
  value: string;
  language?: string;
  relevance: number;
}

declare const hljs: {
  getLanguage(name: string): object | undefined;
  highlight(code: string, options: { language: string; ignoreIllegals?: boolean }): HighlightResult;
  highlightAuto(code: string, languageSubset?: string[]): HighlightResult;
};

/** What `queryLocalFonts()` lists (the Local Font Access API, Chrome's): a font installed on this computer. */
interface FontData {
  family: string;
  fullName: string;
  postscriptName: string;
  style: string;
}

/** Where the window stands, as the app's shell tells it for About (`details`, peixDetails). */
interface ShellDetails {
  app?: string;
  macos: string;
  mode: string;
  w: number;
  h: number;
  inset: number;
  zoom: number;
  screen?: [number, number, number];
  housing?: boolean;
  screens: number;
  views?: [number, number, number, number][];
}

/** What a plugin's page script reaches (public/js/plugins.js); `api` is the board's PLUGIN_API. */
interface PluginPage {
  register: (name: string, hooks?: object) => object;
  api: number;
}

/** The camera housing on a filled screen, in this page's px (peixFill). */
interface Notch {
  top: number;
  left: number;
  right: number;
}

interface Window {
  /** WebKit's way to the app's shell, in the app (WKWebView's script message handlers); absent in a browser. */
  webkit?: { messageHandlers?: { hub?: { postMessage(message: unknown): void } } };
  /** Safari's older name for AudioContext. */
  webkitAudioContext?: typeof AudioContext;
  /** Chrome's Local Font Access; absent in WebKit. */
  queryLocalFonts?: () => Promise<FontData[]>;
  /** The board's key, handed over by the app before the page's script runs. */
  PEIX_KEY?: string;
  /** What this app can do that an older one could not, handed over with it (BoardView.swift's giveKey). */
  PEIX_CAN?: string[];

  /** A read-only window on the page's closure for the console and the harness (`ctx.peix`): copies, never the live objects. */
  peix: Record<string, Function> & { ext?: PluginPage };
  /** A drawer's geometry, for the console and the harness. */
  peixDebug: (half?: number) => object;
  /** The harness's stand-ins: a drawer for a chat no drawer can run for (by its id), and how long a tile stays open. */
  peixSpDrawer?: Record<string, object>;
  peixSpOpenMs?: number;

  // What the app's shell calls (mac/Sources/), each by its name on the window.
  peixDrop: (paths: unknown) => boolean;
  peixMute: (id: string) => void;
  peixDone: (id: string) => void;
  peixReply: (id: string, text: string, at: string) => Promise<boolean>;
  peixYes: (id: string, at: string) => Promise<boolean>;
  peixDragging: (on: boolean) => void;
  peixLights: (box: { w: number; h: number } | null) => void;
  peixLinkOut: (url: string) => boolean;
  peixPaneUrl: (key: string, url: string) => void;
  peixPaneLoad: (key: string, what: string, value?: any) => void;
  peixSaved: (name: string, what: string, more: string | null) => void;
  peixPaneFocus: (key: string) => void;
  peixPaneClose: (key: string) => void;
  peixPaneOpen: (key: string, url: string) => boolean;
  peixPageReady: (seq: number, error: string | null) => void;
  peixPageLook: (seq: number, error: string | null, got: any) => void;
  peixSurface: (key: string, what: string, detail: string | null) => void;
  peixPluginOpen: (hash: string, chat?: string) => boolean;
  peixFishing: (on: boolean, min?: number) => void;
  peixFront: (on: boolean, at?: number) => void;
  peixSnooze: (id: string) => void;
  peixAway: (away: boolean) => void;
  peixLunch: (act: string) => void;
  peixLoop: (hash: string) => void; // a loop's run, from its banner (2026-12-14)
  peixPluginAct: (hash: string, action: string, chat?: string) => void; // a plugin's banner's button (2026-12-19)
  peixKey: (code: string, mods?: string) => void;
  peixPane: (visible: boolean, left: number) => void;
  peixFill: (on: boolean, notch: Notch | null) => void;
  peixFindBar: () => { word: string; dark: boolean } & Record<'raise' | 'edge' | 'ink' | 'muted' | 'miss', number[]>;
  peixFindWord: (word: string) => void;
  peixFolder: (path: string) => void;
  peixVoiceOver: (on: boolean) => void;
  peixNotify: (refused: boolean) => void;
  peixDetails: (details: ShellDetails) => void;
}

/** Every element of this page is an HTML or an SVG one, and both have a dataset, focus(), a tabIndex and a style
 *  (HTMLOrSVGElement, ElementCSSInlineStyle): so has what querySelector() and closest() hand back, typed as a bare
 *  Element. */
interface Element extends HTMLOrSVGElement, ElementCSSInlineStyle {}

interface Element {
  /** The markup a box was last drawn from, kept on it so the same is not drawn again (setHtml, morph); null: draw anew. */
  _drawn?: string | null;
  /** A line's markup as last drawn (the timeline's lines, an agent's row). */
  _html?: string;
  /** Graphite's menu: the button that opened it, and when it was shut (a press on that button shuts it, not again). */
  _from?: string;
  _shut?: number;
}
