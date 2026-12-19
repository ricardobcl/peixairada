<!-- The drawer on Ghostty (2026-12-19): what libghostty-vt and ghostty-web are, measured against xterm.js on this Mac,
and the plan in two phases. Phase 1, the holder on libghostty-vt with the page still on xterm.js, is built
(`lib/holdscreen.mjs`). Phase 2, the page, is the plan below and is not started. -->

# The drawer on Ghostty

Ghostty's terminal core is a library with a stable C ABI. It parses a terminal's output 4 to 25 times faster than
xterm.js's headless build, saves the whole screen 20 times faster, and restores it exactly, an unfinished escape
sequence included. The board moves to it in two phases:

1. **The holder** (`lib/termhold.mjs`), where the gains are certain. It runs libghostty-vt's official WebAssembly build,
   and the page stays on xterm.js 5.5. The attach protocol does not change.
2. **The page**, where the gains are real but the browser side is young. This is the plan below.

Neither phase makes scrolling smooth: Ghostty, like xterm.js, scrolls a terminal by whole rows. A pixel-smooth HTML
copy of a drawer's history was built (branch `drawer-scroll-view`, 2026-12-19) but is parked. Claude Code 2.1's
fullscreen renderer, on by default, keeps its history to itself: the alternate screen with mouse tracking, so the wheel
is claude's and the terminal holds no history to copy. The copy only works for a claude on the classic renderer
(`CLAUDE_CODE_NO_FLICKER=0`, or `"tui": "default"`). If the drawers ever run that, Ghostty's HTML save (2–3 ms for 5000
rows, against 33–42 ms from xterm's) can feed it.

## What there is (2026-12-19)

- **libghostty-vt**: Ghostty's parser and terminal state, with no dependencies.
  - 1.0 shipped on 2026-11-06, the first with a stable C ABI, and 1.1 on 2026-12-10 (tags `vt-1.0.0`, `vt-1.1.0`).
  - Each release publishes signed files at `release.files.ghostty.org/libghostty-vt/<version>/`: the source, a macOS and
    iOS xcframework, and a WebAssembly build (ReleaseFast, 1.3 MB, no imports; and a ReleaseSmall one).
  - What it offers:
    - the terminal itself, with history pruned in whole pages;
    - a formatter that writes the screen as plain text, VT sequences (with chosen "extras": modes, scroll region,
      palette, cursor, Kitty keyboard flags, character sets, hyperlink) or HTML;
    - binary snapshots that carry the parser's unfinished bytes;
    - selection, search, key and mouse encoders, Kitty graphics, and a render-state API for a renderer to read once a
      frame.
  - Two traps: the default scrollback byte cap keeps about 330 rows, so lift `SCROLLBACK_MAX_BYTES`; and a save made
    mid sequence is refused unless continuation tracking was on before the bytes were written.
- **libghostty**, the full embedding (renderer, views), is still the macOS app's internal API and not stable.
- **ghostty-web** (Coder, MIT): an xterm.js-shaped `Terminal` over its own WebAssembly build of libghostty-vt, drawn on a
  canvas. 0.4.0 is the stable release, with `next` builds published until today. It has a fit addon, link providers,
  search, IME and composition, and restores from a binary snapshot (`new Terminal({ snapshot })`).
  - It has no line height, no Option-as-Meta switch, no screen-reader mode, no WebGL renderer and no `onWriteParsed`.
  - Its `smoothScrollDuration` is deprecated: "no easing is applied".

## Measured on this Mac (2026-12-19)

The same input for every engine: 160×50, 5000 lines of history, fed in 16 KB pieces; median of three interleaved runs.
The screens matched. The scripts were kept in the session's scratchpad (`vt-bench.mjs`, `vt-matrix.mjs`,
`native-bench/vt-native.c`, `vt-browser.mjs`).

| The holder's job | xterm headless 5.5 | Ghostty, WebAssembly | Ghostty 1.1, native |
|---|---|---|---|
| 40 MB of Claude Code-style screen updates | 439 ms | 126 ms | 90 ms |
| 30 MB of `git log -p --color` | 405 ms | 108 ms | 53 ms |
| 40 MB of plain text | 348 ms | 38 ms | 14 ms |
| Save the screen and history (every attach) | 31 ms | 5 ms (binary) | 1.4 ms (VT) |
| Restore it | 16 ms | 7 ms | 2 ms |
| The history as HTML | 33–42 ms | — | 2–3 ms |
| Memory of the process | 204–232 MB | 138–153 MB | 41–62 MB, with the 30–40 MB input |

Coder's native Node binding (`@coder/libghostty-vt-node` 0.1.0-beta.0) took 450 ms on the first row: it is built from
a pre-1.0 commit without SIMD.

| The page's job, headless Chrome, no GPU | xterm.js 5.5, DOM renderer | ghostty-web (`next`) |
|---|---|---|
| Write the 40 MB stream | 880 ms, no long task | 4.96 s, one 4.9 s long task |
| Attach: a new terminal from the saved screen, drawn | 53 ms | 65 ms |

ghostty-web's time is its own JavaScript, not Ghostty's. In a profile, the WebAssembly work came to about 150 ms; the
rest was `refreshViews`, `decodeRow` and `decodeCell`, which copy the whole viewport into objects after every write. A
copy once a frame would remove it. Headless Chrome draws WebGL in software, so xterm's WebGL renderer was not compared.

## Phase 1, the holder

- The official WebAssembly file, vendored with its SHA-256, behind a thin binding of the board's own. @xterm/headless
  stays as the fallback (`TERM_ENGINE=xterm`, or a module that fails to load), because holders outlive updates and a
  server adopts old and new ones side by side.
- The attach save is Ghostty's VT formatter, with chosen extras and the unfinished bytes appended. It replaces
  `serialize()` plus `unserialized()`, which reaches into xterm's private core.
- The page aligns its character widths with Ghostty's through xterm's graphemes add-on (13 of 156 test strings still
  differ, none of Claude Code's own glyphs). It used Unicode 6, while Ghostty and Claude Code use current widths.

What it buys the user: about half the CPU for a busy drawer, less memory per drawer, and an exact attach mid sequence.
The switch itself gains little: Claude Code's fullscreen renderer leaves no history in the terminal, so a real drawer's
save is about 5 KB, under a millisecond on either engine; the 30 ms saved on a 5000-row save matter only to a classic
renderer or a shell.

Built (2026-12-19), measured on the real holder with the inputs fed through its PTY, xterm against Ghostty:

| | TUI | `git log -p` | text |
|---|---|---|---|
| CPU over 40 MB | 960 → 580 ms | 810 → 470 ms | 770 → 350 ms |
| Memory after 7 attaches | 195 → 118 MB | 182 → 116 MB | 194 → 119 MB |
| Save round trip | 50 → 16 ms | 29 → 9 ms | 42 → 17 ms |

An idle holder is 67 → 64 MB, a drawer starts 10 ms sooner (53 → 43 ms), and the four live drawers' screens, both
screens of each, came back cell for cell through Ghostty's save. Three things were not as planned:

- Ghostty pulls history down on a grow only from the bottom row, as xterm does, so `lib/refit.mjs` refits it too.
- A shrink: Ghostty drops only blank rows under the cursor, xterm whatever is there, so the holder blanks first the rows
  xterm would drop (`dropBelow`).
- Ghostty prunes history a page at a time, so a 5000-row cap keeps 4452 to 5000 rows at 80 columns. The holder's cap
  is 6000, at least 5000 from 60 columns up; the save carries the extra rows and the page drops them.

**Then the attach's nudge, only when it is needed (built).** Every attach ended with `nudgeTerm`: the PTY a row short,
then its true size, so Claude Code repainted over the snapshot, and the drawer's output was held until it had. The
nudge came on 2026-09-20 with the snapshot itself (`166dac38`), which replaced a cut byte replay. It stayed as a safety
net, because xterm's snapshot could differ from what Claude Code had drawn: widths (Unicode 6 against current ones),
the bytes of a sequence cut in half. Now the server says, just before the snapshot, its size and whether Ghostty saved
it, and the page nudges only when the save is xterm's or the size is not the page's (`snapStands`). A switch between
drawers of one size sends nothing and holds nothing.

Checked on the real CLI in the lab (`lib/reallab.mjs`: 2.1.311, its own HOME, no API), in both renderers, through 31
changes of its screen each: words, emoji, flags and ZWJ families typed, the cursor moved through them, lines cleared,
the slash menu, `?`, the wheel and Page Up through a transcript of flags, CJK, combining marks and a table, `/model`,
⌃O, Esc Esc. After each, the holder's save written into the page's xterm, against a page that never left (the same
stream into the page's xterm): the same 62 times of 62. Then a nudge, and the save once its repaint was in, against the
one before:

- Fullscreen: the same 31 of 31, given 3 s after each key. Given 0.7 s, four differed, each where Claude Code had not
  drawn yet: an Escape it answers late (three times), a hint run out (once). A page that never left shows those too.
- Inline (`tui: default`; with no setting at all 2.1.311 is fullscreen): the same 17 of 31. A resize there reprints the
  transcript, so rows the renderer had left in place (a prompt box shrunk, a menu closed) move by a row or more. Nothing
  the snapshot got wrong either.

The cursor's shape is still unsaved (DECSCUSR, which Ghostty's render state has).

## Phase 2, the page

**Why do it**: one engine at both ends.

- An attach restores the holder's binary snapshot as it is: every mode, the unfinished bytes, nothing replayed.
- The two screens cannot differ in a character's width.
- The page can encode keys with Ghostty's encoder, Kitty's protocol included. If Claude Code asks for it, Shift+Enter
  and ⌥ are real keys and no longer the board's workarounds (ESC CR, `ALT_COMPOSES`). This needs checking against a real
  Claude Code.

**Two routes**:

- **A. ghostty-web as it is, with fixes sent upstream.** The least code on our side. It needs the viewport copied once a
  frame (upstream), a screen-reader mode, a line height and Option as Meta, and a GPU renderer or a measured canvas in
  WebKit.
- **B. A thin page terminal of the board's own** over the holder's very WebAssembly file: Ghostty's render state read
  once a frame, drawn by DOM rows (`setHtml`-style, cheap to diff) or WebGL under the board's `GPU_MAX`, with the
  board's own keys and accessibility. More code, but nothing waits on another project, and the same version runs at
  both ends by construction.

Start with A behind a setting. Take B if the fixes don't land upstream in a reasonable time, or if A's canvas costs too
much in WebKit.

**Steps**, each one a check before the next:

1. Phase 1 lands and runs for a week of daily use.
2. A spike: ghostty-web for one half's drawer behind a pref, as text, with no GPU. Run `npm run scenarios -- drawer`
   and list what breaks.
3. The upstream fix for the viewport copy, measured with `vt-browser.mjs`'s stream: 4.96 s now, about 150 ms of real
   work.
4. Attach by binary snapshot when the holder's and the page's libghostty-vt versions match. The holder says its version
   in its hello, the page in its attach; otherwise the VT save, as in phase 1. The snapshot format is outside Ghostty's
   ABI promise, and a holder can be days older than the page.
5. Port what the board takes from xterm.js:
   - **The public API**: `rows` and `cols` (62 uses), `buffer.active` (23), `write` (22), `loadAddon`, `focus`,
     `resize`, `refresh`, `clear`, `reset`, `open`, `scrollToBottom`, `registerLinkProvider`, `onWriteParsed`,
     `onResize`, `onData`, `attachCustomKeyEventHandler`, and the options `theme`, `fontSize`, `fontFamily`,
     `macOptionIsMeta`, `screenReaderMode`, `lineHeight` and `linkHandler`.
   - **xterm's private renderer**, in five places: `drawer.js` (twice), `term-gpu.js`, `xterm.js` (twice).
   - **The add-ons**: fit, web-links and WebGL (with `GPU_MAX` and the lost-context path).
   - **The timing built on how xterm parses and draws**: `nudgeTerm`, the REPAINT and NUDGE holds, `holdFrames`, the
     refits. Re-measure each, don't carry it over blindly.
   - **The harness**: `peix.screen` reads `.xterm-rows` or the buffer.
6. Accessibility before any default: what `screenReaderMode` gives today, or better.
7. WebKit: `npm run shell`, `npm run perf`, the web process's memory, and GPU contexts.
8. Make it the default after a soak, then drop xterm.js from the page. The holder keeps @xterm/headless until no xterm
   holder can still be adopted.

**Open questions**:

- Does Claude Code turn on Kitty's keyboard protocol, or grapheme clustering (mode 2027), in a terminal that answers for
  them?
- How fast is ghostty-web's canvas in WKWebView with a GPU, against xterm's WebGL renderer?
- Will ghostty-web track libghostty-vt's releases? If route A depends on it, its pace is ours.

**Not now**: native drawer views through the full libghostty in the app. Its embedding API is not stable yet, and a
browser still needs a web terminal. Look again when it is.

## Sources

- [Ghostty](https://github.com/ghostty-org/ghostty): the `vt-1.0.0` and `vt-1.1.0` tags, `include/ghostty/vt/`,
  `.github/workflows/release-lib-vt.yml`, `PACKAGING-LIBGHOSTTY.md`
- [libghostty is coming](https://mitchellh.com/writing/libghostty-is-coming)
- [libghostty-vt 1.0 brings a stable C ABI](https://alternativeto.net/news/2026/11/libghostty-1-0-brings-a-stable-c-abi-for-terminals/)
- [coder/ghostty-web](https://github.com/coder/ghostty-web) and its
  [README](https://cdn.jsdelivr.net/npm/ghostty-web@0.4.0/README.md)
