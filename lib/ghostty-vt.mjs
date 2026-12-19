// libghostty-vt, Ghostty's terminal library, as WebAssembly: the few calls of its C API the holder needs (2026-12-19).
// The module is the official build, GHOSTTY_VT_SOURCE byte for byte, vendored as lib/vendor/ghostty-vt-<version>.wasm:
// its minisign signature (the .minisig beside it) checked against the key in Ghostty's PACKAGING-LIBGHOSTTY.md, which
// signs Ghostty's releases; its SHA-256 here, which `npm run check` and every load hold it to. It imports nothing:
// memory, pointers and handles are the C API's, read and written through `exports.memory`, which an allocating call can
// grow — so every view of it is made anew per access (wasm.h). Pointers and size_t are 4 bytes; a struct's layout is
// ghostty_type_json()'s.
//   const vt = await loadGhosttyVt();
//   const term = vt.terminal(80, 24, { history: 5000 });
//   term.write('hello\r\n'); term.vtSave(EXTRA.cursor); term.html(); term.historyRows(); term.resize(100, 30); term.free();
// A call that fails throws, its GhosttyResult said; the library itself never fails a write (bad input is its to handle).
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const GHOSTTY_VT_VERSION = '1.1.0';
export const GHOSTTY_VT_SOURCE = `https://release.files.ghostty.org/libghostty-vt/${GHOSTTY_VT_VERSION}/ghostty-vt-${GHOSTTY_VT_VERSION}.wasm`;
export const GHOSTTY_VT_SHA256 = '9f8d64ca39a1a74391dcf3bfff0eb4f6899c51a613b499581b5566ba64120acf';
export const GHOSTTY_VT_WASM = fileURLToPath(
  new URL(`./vendor/ghostty-vt-${GHOSTTY_VT_VERSION}.wasm`, import.meta.url),
);

// GhosttyResult
const SUCCESS = 0;

const RESULTS = {
  '-1': 'out of memory',
  '-2': 'invalid value',
  '-3': 'out of space',
  '-4': 'no value',
  '-5': 'io error',
};

// GhosttyTerminalOption
const OPT_SCROLLBACK_MAX_BYTES = 28;
const OPT_SCROLLBACK_MAX_LINES = 29;
const OPT_CONTINUATION_MAX_BYTES = 32;
const OPT_MODE_DEFAULT = 34;

// GhosttyTerminalData
const DATA_COLS = 1;
const DATA_ROWS = 2;
const DATA_CURSOR_X = 3;
const DATA_CURSOR_Y = 4;
const DATA_ACTIVE_SCREEN = 6;
const DATA_CURSOR_VISIBLE = 7;
const DATA_CURSOR_SGR_STYLE = 10;
const DATA_MOUSE_TRACKING = 11;
const DATA_SCROLLBACK_ROWS = 15;
const DATA_MODE = 37;
const DATA_VT_GROUND = 38;
const DATA_MEMORY_USAGE = 42;

// GhosttyFormatterOption, GhosttyFormatterFormat
const FMT_EMIT = 1;
const FMT_UNWRAP = 2;
const FMT_TRIM = 3;
const FMT_EXTRAS = 5;
const FORMAT = { plain: 0, vt: 1, html: 2 };

/** GhosttyFormatterExtras: what a VT save restores besides the cells (formatter.h). */
export const EXTRA = {
  palette: 1 << 0,
  modes: 1 << 1,
  scrollingRegion: 1 << 2,
  tabstops: 1 << 3,
  pwd: 1 << 4,
  keyboard: 1 << 5,
  cursor: 1 << 6,
  style: 1 << 7,
  hyperlink: 1 << 8,
  protection: 1 << 9,
  kittyKeyboard: 1 << 10,
  charsets: 1 << 11,
};

const SIZE_MAX = 0xffffffff; // wasm32's size_t

/** The module's exports: its memory, and the C API's functions, each taking and returning numbers.
 * @typedef {{ memory: WebAssembly.Memory, [name: string]: any }} VtExports */

/**
 * Compile and instantiate the module, once its bytes are the vendored file's (`sha256`, null for another build). One
 * instance per process: every terminal made from it shares its memory.
 * @param {string} [file] @param {string | null} [sha256]
 */
export async function loadGhosttyVt(
  file = GHOSTTY_VT_WASM,
  sha256 = file === GHOSTTY_VT_WASM ? GHOSTTY_VT_SHA256 : null,
) {
  const bytes = await readFile(file);
  const sum = createHash('sha256').update(bytes).digest('hex');

  if (sha256 && sum !== sha256) throw new Error(`${file} is not the vendored build: its SHA-256 is ${sum}`);
  const module = await WebAssembly.compile(bytes);
  const instance = await WebAssembly.instantiate(module, {});

  return new GhosttyVt(/** @type {VtExports} */ (instance.exports));
}

/** Whether this checkout's engine loads and parses (an update's pre-flight, server/update.mjs): its version, or a throw. */
export async function selfCheck() {
  const vt = await loadGhosttyVt();
  const term = vt.terminal(20, 2, { history: 10 });

  try {
    term.write('\x1b[1mok\r\n');
    if (!term.vtSave().toString('utf8').includes('ok')) throw new Error('a line written did not come back');
    return vt.version;
  } finally {
    term.free();
  }
}

export class GhosttyVt {
  /** @param {VtExports} exports */
  constructor(exports) {
    this.ex = exports;
    this.slot = this.call('ghostty_wasm_alloc_opaque');
    this.scratch = this.call('ghostty_wasm_alloc', 64); // option values and out-parameters, one call at a time
    this.inPtr = 0;
    this.inCap = 0;
    if (!this.slot || !this.scratch) throw new Error('libghostty-vt: out of memory');
    this.version = this.cString(this.call('ghostty_version'));
  }

  /** @param {string} name @param {...number} args @returns {number} */
  call(name, ...args) {
    return this.ex[name](...args);
  }

  /** @param {string} what @param {number} result */
  check(what, result) {
    if (result !== SUCCESS) throw new Error(`libghostty-vt: ${what}: ${RESULTS[result] ?? result}`);
  }

  view() {
    return new DataView(this.ex.memory.buffer);
  }

  bytes(ptr = 0, len = this.ex.memory.buffer.byteLength - ptr) {
    return new Uint8Array(this.ex.memory.buffer, ptr, len);
  }

  /** @param {number} ptr */
  cString(ptr) {
    const mem = this.bytes();
    let end = ptr;

    while (mem[end]) end++;
    return Buffer.from(mem.subarray(ptr, end)).toString('utf8');
  }

  /** The handle a constructor left in the opaque slot, its result checked first. @param {string} what @param {number} result */
  take(what, result) {
    this.check(what, result);
    return this.call('ghostty_wasm_take_opaque', this.slot);
  }

  /** At least `len` bytes of input buffer, kept between writes. @param {number} len */
  input(len) {
    if (len > this.inCap) {
      if (this.inPtr) this.call('ghostty_wasm_free', this.inPtr, this.inCap);
      this.inCap = Math.max(len, 64 * 1024);
      this.inPtr = this.call('ghostty_wasm_alloc', this.inCap);
      if (!this.inPtr) throw new Error('libghostty-vt: out of memory');
    }

    return this.inPtr;
  }

  /** A buffer the library allocated (ptr, len at `out`), copied out and freed. @param {number} out */
  takeAlloc(out) {
    const view = this.view();
    const ptr = view.getUint32(out, true);
    const len = view.getUint32(out + 4, true);
    const copy = Buffer.from(this.bytes(ptr, len));

    if (ptr) this.call('ghostty_free', 0, ptr, len);
    return copy;
  }

  /**
   * A terminal of this size. `history` caps its scrollback in rows; history is kept in whole pages, so a few more
   * survive. The byte cap is lifted (its default keeps about 330 rows), and the parser's unfinished bytes are tracked
   * from the first write, so a save taken mid sequence can carry them (`continuation`).
   * @param {number} cols @param {number} rows @param {{ history?: number, carryMax?: number }} [opts]
   */
  terminal(cols, rows, { history = 5000, carryMax = 1 << 20 } = {}) {
    const handle = this.take('terminal_new', this.call('ghostty_terminal_new', 0, this.slot, cols, rows));
    const term = new VtTerminal(this, handle);

    term.setSize(OPT_SCROLLBACK_MAX_BYTES, SIZE_MAX);
    term.setSize(OPT_SCROLLBACK_MAX_LINES, history);
    term.setSize(OPT_CONTINUATION_MAX_BYTES, carryMax);
    return term;
  }
}

export class VtTerminal {
  /** @param {GhosttyVt} vt @param {number} handle */
  constructor(vt, handle) {
    this.vt = vt;
    this.handle = handle;
  }

  /** @param {number} option @param {number} value */
  setSize(option, value) {
    const { vt } = this;

    vt.view().setUint32(vt.scratch, value, true);
    vt.check(`terminal_set ${option}`, vt.call('ghostty_terminal_set', this.handle, option, vt.scratch));
  }

  /** Feed the parser: what the PTY said, as a string (UTF-8 here) or as bytes. @param {string | Uint8Array} data */
  write(data) {
    const { vt } = this;

    if (typeof data === 'string') {
      if (!data) return;
      const ptr = vt.input(data.length * 3); // UTF-8 never takes more than 3 bytes per UTF-16 unit
      const { written } = new TextEncoder().encodeInto(data, vt.bytes(ptr, vt.inCap));

      vt.call('ghostty_terminal_vt_write', this.handle, ptr, written);
    } else if (data.length) {
      const ptr = vt.input(data.length);

      vt.bytes(ptr, data.length).set(data);
      vt.call('ghostty_terminal_vt_write', this.handle, ptr, data.length);
    }
  }

  /** @param {number} cols @param {number} rows */
  resize(cols, rows) {
    this.vt.check('terminal_resize', this.vt.call('ghostty_terminal_resize', this.handle, cols, rows, 0, 0));
  }

  /** @param {number} data @param {'u32' | 'u16' | 'u8' | 'i32' | 'u64'} type */
  get(data, type = 'u32') {
    const { vt } = this;

    vt.check(`terminal_get ${data}`, vt.call('ghostty_terminal_get', this.handle, data, vt.scratch));
    const view = vt.view();

    if (type === 'u8') return view.getUint8(vt.scratch);
    if (type === 'u16') return view.getUint16(vt.scratch, true);
    if (type === 'i32') return view.getInt32(vt.scratch, true);
    if (type === 'u64') return Number(view.getBigUint64(vt.scratch, true));
    return view.getUint32(vt.scratch, true);
  }

  get cols() {
    return this.get(DATA_COLS, 'u16');
  }

  get rows() {
    return this.get(DATA_ROWS, 'u16');
  }

  /** Rows of history above the screen. */
  historyRows() {
    return this.get(DATA_SCROLLBACK_ROWS);
  }

  /** Where the cursor is on the screen, and whether it shows. */
  cursor() {
    return {
      x: this.get(DATA_CURSOR_X, 'u16'),
      y: this.get(DATA_CURSOR_Y, 'u16'),
      visible: !!this.get(DATA_CURSOR_VISIBLE, 'u8'),
    };
  }

  /** Whether the alternate screen is the one shown. */
  altScreen() {
    return this.get(DATA_ACTIVE_SCREEN, 'i32') === 1;
  }

  /** Whether the parser is between sequences (nothing unfinished). */
  ground() {
    return !!this.get(DATA_VT_GROUND, 'u8');
  }

  /** Bytes the terminal holds, by its own count. */
  memoryUsage() {
    return this.get(DATA_MEMORY_USAGE);
  }

  /** Whether the pen new text is written with has a background colour (GhosttyStyle: its bg_color's tag at 4). */
  penBackground() {
    const { vt } = this;

    vt.check('cursor style', vt.call('ghostty_terminal_get', this.handle, DATA_CURSOR_SGR_STYLE, vt.scratch));
    return vt.view().getUint8(vt.scratch + 4) !== 0;
  }

  /** Whether any mouse tracking (9, 1000, 1002, 1003) is on. */
  mouseTracking() {
    return !!this.get(DATA_MOUSE_TRACKING, 'u8');
  }

  /** GhosttyTerminalModeConfig at the scratch: the mode packed (bit 15 for ANSI), then its value. */
  modeConfig(mode, ansi = false, value = false) {
    const { vt } = this;
    const view = vt.view();

    view.setUint16(vt.scratch, (mode & 0x7fff) | (ansi ? 0x8000 : 0), true);
    view.setUint8(vt.scratch + 2, value ? 1 : 0);
    return vt.scratch;
  }

  /** A mode's value: DEC private unless `ansi`. @param {number} mode @param {boolean} [ansi] */
  mode(mode, ansi = false) {
    const { vt } = this;

    vt.check(`mode ${mode}`, vt.call('ghostty_terminal_get', this.handle, DATA_MODE, this.modeConfig(mode, ansi)));
    return !!vt.view().getUint8(vt.scratch + 2);
  }

  /** A mode set now and after a reset (RIS) too. @param {number} mode @param {boolean} value @param {boolean} [ansi] */
  modeDefault(mode, value, ansi = false) {
    const { vt } = this;

    vt.check(
      `mode default ${mode}`,
      vt.call('ghostty_terminal_set', this.handle, OPT_MODE_DEFAULT, this.modeConfig(mode, ansi, value)),
    );
  }

  /**
   * The screen formatted: 'vt' (cells and their styles, history included, plus `extras`), 'html' or 'plain'.
   * `trim` drops the blank rows at the end — a VT save written into another terminal keeps them, or the rows land
   * that many lines too low.
   * `unwrap` writes a row the terminal wrapped as the one line it was, which another terminal wraps again — its rows
   * then carry their wrap, where a CR LF between them would not.
   * @param {'vt' | 'html' | 'plain'} [emit] @param {{ extras?: number, trim?: boolean, unwrap?: boolean }} [opts]
   * @returns {Buffer}
   */
  format(emit = 'vt', { extras = 0, trim = emit !== 'vt', unwrap = false } = {}) {
    const { vt } = this;
    const formatter = vt.take('formatter_new', vt.call('ghostty_formatter_terminal_new', 0, vt.slot, this.handle));

    try {
      const view = vt.view();

      view.setInt32(vt.scratch, FORMAT[emit], true);
      vt.check('formatter emit', vt.call('ghostty_formatter_set', formatter, FMT_EMIT, vt.scratch));
      view.setUint8(vt.scratch, trim ? 1 : 0);
      vt.check('formatter trim', vt.call('ghostty_formatter_set', formatter, FMT_TRIM, vt.scratch));
      view.setUint8(vt.scratch, unwrap ? 1 : 0);
      vt.check('formatter unwrap', vt.call('ghostty_formatter_set', formatter, FMT_UNWRAP, vt.scratch));
      view.setUint32(vt.scratch, extras, true);
      vt.check('formatter extras', vt.call('ghostty_formatter_set', formatter, FMT_EXTRAS, vt.scratch));

      vt.check(
        'formatter_format_alloc',
        vt.call('ghostty_formatter_format_alloc', formatter, 0, vt.scratch, vt.scratch + 4),
      );

      return vt.takeAlloc(vt.scratch);
    } finally {
      vt.call('ghostty_formatter_free', formatter);
    }
  }

  /** The VT save: the screen, history first, as sequences another terminal can be written. @param {number} [extras] */
  vtSave(extras = 0, { unwrap = true } = {}) {
    return this.format('vt', { extras, unwrap });
  }

  html() {
    return this.format('html').toString('utf8');
  }

  /** The bytes of a sequence the parser has begun and not finished: empty at ground. */
  continuation() {
    const { vt } = this;

    vt.check(
      'continuation_alloc',
      vt.call('ghostty_terminal_continuation_alloc', this.handle, 0, vt.scratch, vt.scratch + 4),
    );

    return vt.takeAlloc(vt.scratch);
  }

  /** The whole terminal in Ghostty's binary snapshot format — both screens, every mode, the parser's state. */
  snapshot() {
    const { vt } = this;

    vt.check(
      'snapshot_encode_alloc',
      vt.call('ghostty_snapshot_encode_alloc', this.handle, 0, vt.scratch, vt.scratch + 4),
    );

    return vt.takeAlloc(vt.scratch);
  }

  /** A second terminal restored from this one's snapshot, to change without touching this one. */
  copy() {
    const { vt } = this;
    const snap = this.snapshot();
    const ptr = vt.call('ghostty_wasm_alloc', snap.length);

    if (!ptr) throw new Error('libghostty-vt: out of memory');

    try {
      vt.bytes(ptr, snap.length).set(snap);
      const decoder = vt.take('decoder_new', vt.call('ghostty_snapshot_decoder_new_buf', 0, vt.slot, ptr, snap.length));

      try {
        return new VtTerminal(vt, vt.take('decode', vt.call('ghostty_snapshot_decoder_decode', decoder, vt.slot)));
      } finally {
        vt.call('ghostty_snapshot_decoder_free', decoder);
      }
    } finally {
      vt.call('ghostty_wasm_free', ptr, snap.length);
    }
  }

  free() {
    if (this.handle) this.vt.call('ghostty_terminal_free', this.handle);
    this.handle = 0;
  }
}
