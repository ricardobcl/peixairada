// The holder's screen (2026-12-19): a drawer's every cell, its history and its modes, and the save a page that attaches
// writes into its own xterm to draw the same. One shape, two engines:
//   ghostty  libghostty-vt as WebAssembly (lib/ghostty-vt.mjs), the one used
//   xterm    @xterm/headless and its serialize addon, as before: when the WebAssembly does not load, or TERM_ENGINE=xterm
//   const { screen, why } = await openScreen({ cols, rows, history, engine });  // why: the fallback's reason, if it fell back
//   screen.write(data)  screen.parsed(fn)  screen.resize(cols, rows, done)  screen.save()  screen.clear()  screen.cols
// `parsed(fn)` runs fn once what was written is on the screen: at once for ghostty, which parses as it is given, behind
// its queue for xterm, which parses on its own schedule. `resize` calls `done` once the screen has its new size (xterm's
// refit waits on its parser; ghostty's is done on return). `save()` is read inside `parsed`.
import { EXTRA, loadGhosttyVt } from './ghostty-vt.mjs';
import { refit } from './refit.mjs';

/**
 * @typedef {object} HeldScreen
 * @property {'ghostty' | 'xterm'} engine
 * @property {number} cols
 * @property {number} rows
 * @property {(data: string) => void} write
 * @property {(fn: () => void) => void} parsed
 * @property {(cols: number, rows: number, done: () => void) => void} resize
 * @property {() => string} save
 * @property {() => void} clear
 */

/**
 * The screen of a drawer this size, on ghostty unless `engine` is 'xterm' or the WebAssembly fails to load.
 * @param {{ cols: number, rows: number, history: number, engine?: string, wasm?: string }} opts — `wasm`, another file
 * @returns {Promise<{ screen: HeldScreen, why: string | null }>}
 */
export async function openScreen({ cols, rows, history, engine, wasm }) {
  let why = engine === 'xterm' ? 'TERM_ENGINE=xterm' : null;

  if (!why) {
    try {
      const vt = await loadGhosttyVt(wasm);

      // A fifth more than the page keeps (2026-12-19): Ghostty drops history a page at a time (hundreds of rows, more
      // the narrower), so at the cap it holds between a page under it and the cap — 4452 to 5000 rows at 80 columns. With
      // the margin, at least the page's 5000 from 60 columns up; the page drops the rest as it reads the save.
      return {
        screen: new GhosttyScreen(vt.terminal(cols, rows, { history: history + Math.ceil(history / 5) })),
        why: null,
      };
    } catch (error) {
      why = `libghostty-vt did not load: ${error.message}`;
    }
  }

  return { screen: await xtermScreen(cols, rows, history), why };
}

// ---- ghostty ----

/**
 * What a VT save carries besides the cells, for xterm.js 5.5 on the page — each extra on purpose (formatter.h):
 *   tabstops         yes: TBC and HTS, before the cells; xterm's reset() put its own back
 *   scrollingRegion  yes, DECSTBM; its DECSLRM is dropped (`DECSLRM`): xterm 5.5 has no left and right margins, and
 *                    reads CSI Pl;Pr s as SCOSC, a save of the cursor over the program's own
 *   cursor           yes: CUP, and the last cell again when a wrap was pending
 *   style            yes: the pen new text is written with
 *   hyperlink        yes: the cursor's open OSC 8 (the cells' own links are in the cells, which xterm's save dropped)
 *   protection       yes: DECSCA, which xterm 5.5 has
 *   charsets         yes: the designations and the shift, after the cells (which carry their glyphs already)
 *   modes            no: written ahead of the cells, where a ?7l cut a wrapped row short and a 4h shifted it, and with
 *                    modes xterm 5.5 lacks (2026, 69, 1007, 2027); xterm's are read one by one instead (`xtermModes`)
 *   palette          no: OSC 4 for all 256 colours, the page's theme painted over
 *   pwd              no: OSC 7, which xterm 5.5 ignores (and 1.1.0 writes a NUL into)
 *   keyboard         no: modifyOtherKeys, which xterm 5.5 lacks
 *   kittyKeyboard    no: the Kitty keyboard protocol's flags, which xterm 5.5 lacks
 * The cursor's shape (DECSCUSR) is in none of them, as it was in none of xterm's save: Ghostty's render state has it.
 */
const XTERM_EXTRAS =
  EXTRA.tabstops |
  EXTRA.scrollingRegion |
  EXTRA.cursor |
  EXTRA.style |
  EXTRA.hyperlink |
  EXTRA.protection |
  EXTRA.charsets;

/** The modes xterm 5.5 has and a page relies on, with xterm's value after reset(): [mode, ANSI?, xterm's default]. */
const XTERM_MODES = /** @type {const} */ ([
  [4, true, false], // insert (IRM)
  [1, false, false], // application cursor keys (DECCKM)
  [6, false, false], // origin (DECOM)
  [7, false, true], // autowrap (DECAWM)
  [25, false, true], // the cursor shown (DECTCEM)
  [45, false, false], // reverse wraparound
  [66, false, false], // application keypad (DECNKM)
  [1004, false, false], // focus in and out reported
  [2004, false, false], // bracketed paste
  [2031, false, false], // told when the ground turns dark or light: xterm 5.5 has no word of it, the page does (hearLook)
]);

/** The sequences that put xterm's modes as this terminal has them, from xterm's state after reset(). */
function xtermModes(term) {
  let out = '';

  for (const [mode, ansi, xtermDefault] of XTERM_MODES) {
    const on = term.mode(mode, ansi);

    if (on !== xtermDefault) out += `\x1b[${ansi ? '' : '?'}${mode}${on ? 'h' : 'l'}`;
  }

  // the mouse: one tracking and one encoding at a time, in xterm as in Ghostty; the encodings xterm 5.5 has
  if (term.mouseTracking()) {
    const tracking = [1003, 1002, 1000, 9].find(mode => term.mode(mode));

    if (tracking) out += `\x1b[?${tracking}h`;
  }

  const encoding = [1016, 1006].find(mode => term.mode(mode));

  if (encoding) out += `\x1b[?${encoding}h`;
  return out;
}

const CUP = /\x1b\[\d+;\d+H/g;
const DECSTBM = /\x1b\[\d+;\d+r$/;
const DECSLRM = /\x1b\[\d+;\d+s$/;

/**
 * Where the formatter's state after the cells begins: its cursor (CUP, always written), a scroll region right before it.
 * No cell writes a CUP — the formatter moves within the cells by CR, LF and CUF — so the last one is the cursor's.
 * @param {string} vt
 */
function stateAt(vt) {
  let cup = -1;

  for (const from of [Math.max(0, vt.length - 65536), 0]) {
    CUP.lastIndex = from;
    for (let match; (match = CUP.exec(vt));) cup = match.index;
    if (cup >= 0 || !from) break;
  }

  return cup;
}

/**
 * The formatter's save made xterm's: its modes between the cells and the cursor, DECSLRM out. The formatter, told no
 * modes, writes the cursor's row from the screen's top; under origin mode xterm reads it from the region's, so it is
 * written from there. With no history (`bare`) the blank rows at the bottom go, as xterm's own save leaves them out:
 * the cursor is put by row, and a page still shorter than the screen scrolls none of it away for them.
 * @param {string} vt @param {string} modes @param {{ origin?: boolean, bare?: boolean }} [opts]
 */
function placeModes(vt, modes, { origin = false, bare = false } = {}) {
  const cup = stateAt(vt);

  if (cup < 0) return vt + modes;
  let head = vt.slice(0, cup);

  if (DECSLRM.test(head)) head = head.replace(DECSLRM, '');
  const region = DECSTBM.exec(head)?.[0] ?? '';

  head = head.slice(0, head.length - region.length);
  if (bare) head = head.replace(/(?:\r\n)+$/, '');
  let tail = vt.slice(cup);

  if (origin) {
    const top = Number(/\d+/.exec(region)?.[0] ?? 1);

    tail = tail.replace(/^\x1b\[(\d+);/, (_, row) => `\x1b[${Math.max(1, Number(row) - top + 1)};`);
  }

  return head + modes + region + tail;
}

/**
 * The save of a ghostty terminal for xterm.js 5.5 (2026-12-19): the history and the screen, its state, and the bytes of
 * a sequence still coming, so the output that follows a page's attach is parsed as it would have been without one.
 * On the alternate screen, the primary goes first — read off a copy switched back to it, as the program will — then
 * ?1049h, as xterm's own save does, and the alternate screen with the state.
 * @param {import('./ghostty-vt.mjs').VtTerminal} term
 */
export function xtermSave(term) {
  let out = '';

  if (term.altScreen()) {
    const copy = term.copy();

    try {
      // a sequence still open is let go first (CAN), or the switch is read as the rest of it
      copy.write(`${copy.ground() ? '' : '\x18'}\x1b[?${copy.mode(1049) ? 1049 : 47}l`);

      out += placeModes(copy.vtSave(EXTRA.tabstops | EXTRA.cursor | EXTRA.style).toString('utf8'), '', {
        bare: !copy.historyRows(),
      });
    } finally {
      copy.free();
    }

    out += '\x1b[?1049h\x1b[H';
  }

  out += placeModes(term.vtSave(XTERM_EXTRAS).toString('utf8'), xtermModes(term), {
    origin: term.mode(6),
    bare: !term.historyRows(),
  });

  return out + openBytes(term).toString('utf8');
}

/**
 * The bytes of a sequence the program has begun and not ended, which a save ends with and a write of the board's own goes
 * around: none at ground, and none when it outgrew the cap (1 MiB) — its start is lost then, as xterm's save lost every one.
 * @param {import('./ghostty-vt.mjs').VtTerminal} term
 */
function openBytes(term) {
  if (term.ground()) return Buffer.alloc(0);

  try {
    return term.continuation();
  } catch {
    return Buffer.alloc(0); // unavailable, said above: nothing to carry
  }
}

/**
 * The board's own sequences, written between the program's: one still open is let go first (CAN), or they are read as
 * the rest of it, and its bytes are written again after, so what the program sends next ends it as it would have.
 * @param {import('./ghostty-vt.mjs').VtTerminal} term @param {() => void} fn
 */
function between(term, fn) {
  const open = !term.ground();
  const carry = openBytes(term);

  if (open) term.write('\x18');
  fn();
  if (carry.length) term.write(carry);
}

/**
 * ⌘K on a ghostty terminal, as xterm's clear() does it on the page's: the cursor's line moved to the top, every other row
 * and the history gone, the cursor's column, the modes, the region and the pen kept — as sequences, `between` the program's.
 * @param {import('./ghostty-vt.mjs').VtTerminal} term
 */
export function xtermClear(term) {
  const { x, y } = term.cursor();

  if (!y && !term.historyRows()) return; // xterm's: nothing above the cursor's line, nothing done
  const vt = term.vtSave(EXTRA.scrollingRegion | EXTRA.cursor | EXTRA.style).toString('utf8');
  const cup = stateAt(vt);
  const region = cup < 0 ? '' : (DECSTBM.exec(vt.slice(0, cup).replace(DECSLRM, ''))?.[0] ?? '');
  const pen = cup < 0 ? '' : (/(?:\x1b\[[\d;:]*m)+$/.exec(vt.slice(cup))?.[0] ?? '');
  const origin = term.mode(6);

  between(term, () =>
    term.write(
      `\x1b[0m${origin ? '\x1b[?6l' : ''}\x1b[r\x1b[3J${y ? `\x1b[${y}M` : ''}` +
        `${term.rows > 1 ? '\x1b[2H\x1b[J' : ''}${region}${origin ? '\x1b[?6h' : ''}\x1b[1;${x + 1}H${pen}`,
    ),
  );
}

/** The pen as the formatter writes it, after the cursor: the SGRs that end its save. */
function penOf(term) {
  const vt = term.vtSave(EXTRA.cursor | EXTRA.style).toString('utf8');
  const cup = stateAt(vt);

  return cup < 0 ? '' : (/(?:\x1b\[[\d;:]*m)+$/.exec(vt.slice(cup))?.[0] ?? '');
}

/**
 * A shrink as xterm's, which the page's is: xterm drops the rows under the cursor, from the bottom up, as many as the
 * screen loses, and only then scrolls rows into the history; Ghostty drops only blank ones and scrolls the rest (its
 * cursor ended rows higher, Claude Code's status lines still under it). So those rows are blanked first, in the default
 * pen, for Ghostty to drop. Moved to by CUD, which a scroll region's margin can stop: then it is left to Ghostty's way.
 * @param {import('./ghostty-vt.mjs').VtTerminal} term @param {number} rows
 */
function dropBelow(term, rows) {
  const { x, y } = term.cursor();
  const drop = Math.min(term.rows - rows, term.rows - 1 - y);

  if (drop <= 0) return;
  const down = term.rows - drop - y;

  term.write(`\x1b[${down}B`);
  const went = term.cursor().y - y;

  if (went === down) {
    const pen = term.penBackground() ? penOf(term) : '';

    term.write(`${pen ? '\x1b[0m' : ''}\r\x1b[J${pen}`);
  }

  term.write(`${went ? `\x1b[${went}A` : ''}\x1b[${x + 1}G`); // CUU 0 is CUU 1
}

/**
 * A ghostty terminal as lib/refit.mjs reads an xterm: its rows, the history above them, the cursor's row, and writes
 * that are parsed on return.
 * @param {import('./ghostty-vt.mjs').VtTerminal} term
 */
const asXterm = term =>
  /** @type {any} */ ({
    get rows() {
      return term.rows;
    },
    write(data, parsed) {
      term.write(data);
      parsed?.();
    },
    buffer: {
      active: {
        get baseY() {
          return term.historyRows();
        },
        get cursorY() {
          return term.cursor().y;
        },
        get length() {
          return term.historyRows() + term.rows;
        },
      },
    },
  });

class GhosttyScreen {
  engine = /** @type {const} */ ('ghostty');

  /** @param {import('./ghostty-vt.mjs').VtTerminal} term */
  constructor(term) {
    this.term = term;
    // Claude Code counts a grapheme cluster's cells whole (string-width), as Ghostty itself does by default and the
    // page's add-on (public/js/chat/xterm.js): without it, a ZWJ family is six cells and a VS16 heart one
    term.modeDefault(2027, true);
    this.broken = null;
  }

  get cols() {
    return this.term.cols;
  }

  get rows() {
    return this.term.rows;
  }

  /** A failure of the engine's is said once and leaves the screen as it was: the chat in the PTY goes on regardless. */
  guard(what, fn, fallback) {
    if (this.broken) return fallback;

    try {
      return fn();
    } catch (error) {
      this.broken = error;
      console.error(`the screen (libghostty-vt) failed in ${what}: ${error.stack || error.message} — kept as it was`);
      return fallback;
    }
  }

  /** @param {string} data */
  write(data) {
    this.guard('write', () => this.term.write(data));
  }

  /** @param {() => void} fn */
  parsed(fn) {
    fn();
  }

  /** Ghostty pulls the history back down on a grow only with the cursor on the bottom row, as xterm does
   *  (GHOSTTY_TERMINAL_OPT_RESIZE_PULL_SCROLLBACK), so it is refitted too (lib/refit.mjs), here at once: its writes are
   *  parsed on return. Its parking moves are written `between` the program's sequences, as ⌘K's are.
   *  @param {number} cols @param {number} rows @param {() => void} done */
  resize(cols, rows, done) {
    this.guard('resize', () =>
      between(this.term, () => {
        if (rows < this.term.rows) dropBelow(this.term, rows);
        refit(asXterm(this.term), rows, () => this.term.resize(cols, rows));
      }),
    );

    done();
  }

  save() {
    return this.guard('save', () => xtermSave(this.term), '');
  }

  clear() {
    this.guard('clear', () => xtermClear(this.term));
  }
}

// ---- xterm, the fallback ----

/** @returns {Promise<HeldScreen>} */
async function xtermScreen(cols, rows, history) {
  const [{ Terminal }, { SerializeAddon }, { UnicodeGraphemesAddon }] = await Promise.all([
    import('@xterm/headless').then(namespace => namespace.default ?? namespace),
    import('@xterm/addon-serialize').then(namespace => namespace.default ?? namespace),
    import('@xterm/addon-unicode-graphemes').then(namespace => namespace.default ?? namespace),
  ]);

  const screen = new Terminal({ cols, rows, scrollback: history, allowProposedApi: true });
  const ser = new SerializeAddon();

  screen.loadAddon(new UnicodeGraphemesAddon()); // the page's widths, which are Claude Code's (public/js/chat/xterm.js)
  screen.loadAddon(ser);

  // What the serialize addon leaves out of a snapshot (2026-10-14), read off the pinned xterm's core: the mouse's encoding
  // — a page that attached reported the mouse in X10's, which it never sends, so the wheel and clicks went nowhere in a TUI
  // that asked for SGR —, a hidden cursor, and the scroll region (between DECSC and DECRC: DECSTBM homes the cursor).
  /**
   * The part of xterm's core read here: private to xterm, so in none of its types.
   * @typedef {object} XtermCore
   * @property {{ scrollTop: number, scrollBottom: number }} buffer
   * @property {{ activeEncoding: string }} coreMouseService
   * @property {{ isCursorHidden: boolean }} coreService
   */
  const unserialized = () => {
    const core = /** @type {import('@xterm/headless').Terminal & { _core: XtermCore }} */ (screen)._core;
    const buffer = core.buffer;
    const enc = core.coreMouseService.activeEncoding;

    return (
      (enc === 'SGR' ? '\x1b[?1006h' : enc === 'SGR_PIXELS' ? '\x1b[?1016h' : '') +
      (core.coreService.isCursorHidden ? '\x1b[?25l' : '') +
      (buffer.scrollTop !== 0 || buffer.scrollBottom !== screen.rows - 1
        ? `\x1b7\x1b[${buffer.scrollTop + 1};${buffer.scrollBottom + 1}r\x1b8`
        : '')
    );
  };

  return {
    engine: 'xterm',
    get cols() {
      return screen.cols;
    },
    get rows() {
      return screen.rows;
    },
    write: data => screen.write(data),
    parsed: fn => screen.write('', fn),
    // refit, not resize: a screen that grows keeps what is on it anchored to the bottom (see lib/refit.mjs)
    resize: (newCols, newRows, done) => refit(screen, newRows, () => screen.resize(newCols, newRows), done),
    save: () => ser.serialize({ scrollback: history }) + unserialized(),
    clear: () => screen.clear(),
  };
}
