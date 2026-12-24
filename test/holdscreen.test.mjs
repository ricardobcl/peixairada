// lib/holdscreen.mjs: the holder's screen on libghostty-vt, and the save it gives a page (2026-12-19). The same bytes go
// into Ghostty and into a page's xterm (@xterm/headless with the page's widths); Ghostty's save is written into a fresh
// one, as a page that attaches does; and the two xterms must agree on every cell of the history and the screen (text,
// width, colours, attributes, the wrap), the cursor, the screen shown and the modes — then on what the output after the
// attach does to them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { graphemes } from '../lib/graphemes.mjs';
import { openScreen, xtermSave } from '../lib/holdscreen.mjs';
import { EXTRA, loadGhosttyVt } from '../lib/ghostty-vt.mjs';
import { refit } from '../lib/refit.mjs';
import { tmpDir, waitFor } from '../lib/testserver.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { Terminal } = await import('@xterm/headless').then(imported => imported.default ?? imported);

const { UnicodeGraphemesAddon } = await graphemes();

/** A page's xterm: its history and widths (public/js/chat/xterm.js, ensureXterm). */
function pageXterm(cols, rows) {
  const term = new Terminal({ cols, rows, scrollback: 5000, allowProposedApi: true });

  term.loadAddon(new UnicodeGraphemesAddon());
  return term;
}

/** @returns {Promise<void>} */
const written = (term, data) => new Promise(resolve => term.write(data, resolve));

/** xterm's core, private to it: the parts compared here. */
const core = term =>
  /** @type {{ buffer: { scrollTop: number, scrollBottom: number }, coreMouseService: { activeEncoding: string },
   *  coreService: { isCursorHidden: boolean } }} */ (/** @type {any} */ (term)._core);

/** A cell as the page draws it: palette colours by index whether SGR 31 or 38;5;1 set them (both draw the same). */
function cellOf(line, col) {
  const cell = line.getCell(col);

  if (!cell) return null;
  const color = (mode, value) => (mode === 0 ? 'default' : mode === 0x3000000 ? `rgb ${value}` : `palette ${value}`);
  const ext = /** @type {any} */ (cell).extended;

  return [
    cell.getChars() || ' ',
    cell.getWidth(),
    color(cell.getFgColorMode(), cell.getFgColor()),
    color(cell.getBgColorMode(), cell.getBgColor()),
    ['Bold', 'Dim', 'Italic', 'Underline', 'Blink', 'Inverse', 'Invisible', 'Strikethrough', 'Overline']
      .filter(name => cell[`is${name}`]())
      .join(' '),
    cell.isUnderline() ? `${ext?.underlineStyle ?? 1} ${ext?.underlineColor ?? -1}` : '',
  ].join('|');
}

/** Every row of the history and the screen, the cursor, the screen shown and the modes, as text to compare. */
function stateOf(term) {
  const buffer = term.buffer.active;
  const rows = [];

  for (let row = 0; row < buffer.length; row++) {
    const line = buffer.getLine(row);
    const cells = [];

    for (let col = 0; col < term.cols; col++) cells.push(cellOf(line, col));
    // trailing blanks in the default style are the same blank, written or not
    while (cells.length && cells.at(-1) === ' |1|default|default||') cells.pop();
    rows.push(`${line.isWrapped ? '↩' : ' '}${cells.join('·')}`);
  }

  const { modes } = term;
  const inner = core(term);

  return {
    rows,
    cursor: [buffer.cursorX, buffer.cursorY, buffer.baseY],
    screen: buffer.type,
    modes: {
      ...modes,
      mouseEncoding: inner.coreMouseService.activeEncoding,
      cursorHidden: inner.coreService.isCursorHidden,
      region: [inner.buffer.scrollTop, inner.buffer.scrollBottom],
    },
  };
}

/** What a page that attached has, against what a page that saw every byte has, and after `then` too. */
async function sameScreen(stream, { cols = 80, rows = 24, chunk = 4096, then = '' } = {}) {
  const { screen, why } = await openScreen({ cols, rows, history: 5000 });

  assert.equal(why, null, 'the screen is ghostty');
  const live = pageXterm(cols, rows);

  for (let at = 0; at < stream.length; at += chunk) {
    const part = stream.slice(at, at + chunk);

    screen.write(part);
    live.write(part);
  }

  await written(live, '');
  const attached = pageXterm(cols, rows);
  const save = screen.save();

  await written(attached, save);

  assert.deepEqual(
    stateOf(attached),
    stateOf(live),
    'the page that attached has the screen of the one that saw it all',
  );

  if (then) {
    screen.write(then);
    await written(live, then);
    await written(attached, then);
    assert.deepEqual(stateOf(attached), stateOf(live), 'and the output after the attach does the same to both');
  }

  return { screen, save, live };
}

/** A Claude-style stream, drawn as Claude Code's renderer does: committed lines written once above a live region (the
 *  region erased, the lines, the region again under them), the region redrawn in place in synchronized frames, in
 *  truecolour, dim and bold, with the spinner and the bullets, OSC 8 links, wide characters and lines that wrap. */
function claudeStream(frames = 400, live = 8) {
  const region = frame => {
    let out = '';

    for (let row = 0; row < live; row++) {
      const hue = (frame * 7 + row * 19) % 255;

      out += `\x1b[2K\x1b[38;2;${hue};${255 - hue};180m${row ? '│' : '✻ Thinking…'}\x1b[0m \x1b[2mrow ${row} of ${frame}\x1b[22m`;
      if (row < live - 1) out += '\r\n';
    }

    return out;
  };

  let out = region(0);

  for (let frame = 1; frame < frames; frame++) {
    out += `\x1b[?2026h\x1b[${live - 1}A\r`;

    if (frame % 5 === 0) {
      out += `\x1b[J\x1b[1m⏺\x1b[22m line ${frame} 😀 中文 \x1b]8;;https://example.test/${frame}\x1b\\link\x1b]8;;\x1b\\`;
      if (frame % 15 === 0) out += ` ${'a long one that wraps '.repeat(6)}`;
      out += `\r\n  \x1b[2m⎿  ${'detail '.repeat(frame % 7)}\x1b[22m\r\n`;
    }

    out += `${region(frame)}\x1b[?2026l`;
  }

  return out;
}

test('a Claude-style stream: history, frames, colours, links, wide characters and a wrapped line, the same on attach', async () => {
  const { screen } = await sameScreen(claudeStream(), { cols: 100, rows: 30, then: '\x1b[3A\r\x1b[2K❯ typed after' });

  assert.equal(screen.engine, 'ghostty');
});

test('every SGR attribute a page draws, and colours of every kind', async () => {
  const styles = [
    '1',
    '2',
    '3',
    '4',
    '4:3',
    '5',
    '7',
    '8',
    '9',
    '53',
    '31',
    '92',
    '38;5;208',
    '48;5;17',
    '38;2;1;2;3',
    '48;2;250;0;9',
    '4;58;2;0;255;0',
    '1;3;4;9;38;5;45;48;2;9;9;9',
  ];

  await sameScreen(`${styles.map(sgr => `\x1b[${sgr}m[${sgr}]\x1b[0m`).join(' ')}\r\nplain`, { then: ' more' });
});

test('clusters, wide characters at the edge and combining marks take the cells Claude Code gives them', async () => {
  await sameScreen(`${'x'.repeat(19)}中 then ${'y'.repeat(18)}👨‍👩‍👧z\r\né ä ❤️ 👍🏽 ✻⏺⎿●❯ ⏵⏵ ▐▛███▜▌ 1️⃣ 🇵🇹\r\n`, {
    cols: 20,
    rows: 6,
    then: '\x1b[2;3Hover',
  });
});

test('the modes a page relies on, the scroll region and the cursor in it, a pending wrap, after the cells', async () => {
  // DECAWM off and IRM on are written after the cells, which ahead of them a long wrapped row was cut short by
  const stream =
    `${'w'.repeat(30)}\r\n\x1b[?1h\x1b=\x1b[?2004h\x1b[?1004h\x1b[?1002h\x1b[?1006h\x1b[?25l\x1b[?45h\x1b[4h` +
    '\x1b[2;5r\x1b[?7l\x1b[3;1Hinside the region and past the edge\x1b[5;20Hedge';

  await sameScreen(stream, { cols: 20, rows: 8, then: 'Q\r\nnext\x1b[1;1Htop' });
});

test('a program that asked to be told of dark and light is known by the save', async () => {
  const vt = await loadGhosttyVt();
  const term = vt.terminal(20, 4, { history: 100 });

  term.write(Buffer.from('\x1b[?2031hhello'));
  assert.match(xtermSave(term), /\x1b\[\?2031h/);
  term.write(Buffer.from('\x1b[?2031l'));
  assert.doesNotMatch(xtermSave(term), /2031/);
  term.free();
});

test('origin mode: the cursor relative to the region, where the output after it lands', async () => {
  await sameScreen('a\r\nb\r\nc\x1b[3;6r\x1b[?6h\x1b[2;4Hhere', { cols: 20, rows: 8, then: '\x1b[1;1Hhome' });
});

test('the alternate screen over a primary with history: both kept, the way back to the primary too', async () => {
  let primary = '';

  for (let line = 0; line < 60; line++) primary += `primary ${line}\r\n`;

  const { save } = await sameScreen(
    `${primary}\x1b[1mbold pen\x1b[?1049h\x1b[2J\x1b[H\x1b[?1000h\x1b[?1006h\x1b[2;7r\x1b[4;3Hin the editor`,
    { cols: 30, rows: 10, then: '\x1b[?1049lback on the primary' },
  );

  assert.match(save, /\x1b\[\?1049h/, 'the save enters the alternate screen after the primary');
});

test('a save taken in the middle of a sequence carries its start: the output after it ends it as it would have', async () => {
  for (const [stream, then] of [
    ['before \x1b[3', '1mred after'],
    ['before \x1b]8;;https://example.test', '\x1b\\linked\x1b]8;;\x1b\\ plain'],
    ['title \x1b]0;a tit', 'le\x07 text'],
    ['\x1b[?20', '04h bracketed'],
  ]) {
    const { save } = await sameScreen(stream, { then });

    assert.ok(
      save.endsWith(stream.slice(stream.lastIndexOf('\x1b'))),
      `the unfinished bytes end the save: ${JSON.stringify(stream)}`,
    );
  }
});

test("a resize or a ⌘K while a sequence is open goes around it: the program's next bytes end it as they would have", async () => {
  for (const act of ['grow', 'shrink', 'clear']) {
    const { screen } = await openScreen({ cols: 40, rows: 10, history: 100 });

    screen.write('one\r\ntwo\r\nthree \x1b]8;;https://example.test\x1b\\link\x1b]8;;\x1b\\ then \x1b[3');

    if (act === 'clear') screen.clear();
    else {
      await /** @type {Promise<void>} */ (new Promise(resolve => screen.resize(40, act === 'grow' ? 14 : 8, resolve)));
    }

    screen.write('1mred\x1b[0m after');

    const page = pageXterm(40, act === 'grow' ? 14 : act === 'shrink' ? 8 : 10);

    await written(page, screen.save());
    const buffer = page.buffer.active;
    const line = buffer.getLine(buffer.baseY + buffer.cursorY);

    assert.match(
      line?.translateToString(true) ?? '',
      /^three link then red after$/,
      `${act}: no byte of it read as text`,
    );

    assert.equal(line?.getCell(16)?.getFgColor(), 1, `${act}: the SGR that was open is red`);
  }
});

test('the line-drawing set and the tab stops a program set, kept for what it writes next', async () => {
  await sameScreen('\x1b(0lqqk\r\n\x1b[3g\x1b[5G\x1bH\x1b[12G\x1bHtabs set', { then: '\r\tA\tB x\x1b(B q' });
});

test('⌘K: the cursor line on top, the rest and the history gone — as xterm clear() leaves the page', async () => {
  let stream = '';

  for (let line = 0; line < 50; line++) stream += `line ${line}\r\n`;
  stream += '\x1b[44mpen\x1b[2;12r\x1b[20;1H❯ the prompt\x1b[5D';

  const cols = 40;
  const rows = 24;
  const { screen } = await openScreen({ cols, rows, history: 5000 });
  const live = pageXterm(cols, rows);

  screen.write(stream);
  await written(live, stream);
  screen.clear();
  live.clear();

  const attached = pageXterm(cols, rows);

  await written(attached, screen.save());
  assert.deepEqual(stateOf(attached), stateOf(live));
  assert.equal(attached.buffer.active.length, rows, 'no history left');

  for (const term of [live, attached]) await written(term, 'X\r\nnext');
  screen.write('X\r\nnext');
  const again = pageXterm(cols, rows);

  await written(again, screen.save());
  assert.deepEqual(stateOf(again), stateOf(live), 'and what is written after it lands the same, in the pen kept');
});

/** The same bytes and resizes into Ghostty and into a page's xterm, refitted as the page refits it (lib/refit.mjs):
 *  after each, the page that attaches then has the screen of the one that saw it all. `steps`: [cols, rows, bytes]. */
async function sameAfterResizes(stream, steps, { cols = 80, rows = 24 } = {}) {
  const { screen } = await openScreen({ cols, rows, history: 5000 });
  const live = pageXterm(cols, rows);

  screen.write(stream);
  await written(live, stream);

  for (const [index, [toCols, toRows, bytes = '']] of steps.entries()) {
    await /** @type {Promise<void>} */ (new Promise(resolve => screen.resize(toCols, toRows, resolve)));

    await /** @type {Promise<void>} */ (
      new Promise(resolve => refit(live, toRows, () => live.resize(toCols, toRows), resolve))
    );

    screen.write(bytes);
    await written(live, bytes);
    const attached = pageXterm(toCols, toRows);

    await written(attached, screen.save());
    assert.deepEqual(stateOf(attached), stateOf(live), `after resize ${index + 1}, to ${toCols}×${toRows}`);
  }

  return screen;
}

test('a resize does to the screen what it does to the page: a grow pulls the history down, a shrink drops the rows under the cursor', async () => {
  // refit.test.mjs's screen: 100 lines, then a live region whose cursor is two rows above the end. Ghostty pulls the
  // history down on a grow only with the cursor on the bottom row, as xterm does (so both are refitted, lib/refit.mjs),
  // and on a shrink drops only blank rows, where xterm drops the rows under the cursor (so they are blanked, dropBelow)
  let stream = '';

  for (let index = 0; index < 100; index++) stream += `L${index}\r\n`;
  stream += 'PROMPT\r\nstatus1\r\nstatus2\x1b[2A\x1b[3C';

  const screen = await sameAfterResizes(stream, [
    [80, 60],
    [80, 20],
    [80, 30],
    [80, 45],
    [80, 71],
    [60, 71, 'typed'],
    [100, 25],
    [100, 23, '\x1b[44m'],
    [100, 21, 'blue'],
  ]);

  assert.equal(
    /** @type {any} */ (screen).term.penBackground(),
    true,
    'the pen kept through the rows blanked for a shrink',
  );

  // under a scroll region; with nothing above to pull down; on the alternate screen
  await sameAfterResizes('a\r\nb\r\nc\r\nd\x1b[1;3r\x1b[2;1H', [
    [80, 30],
    [80, 10],
  ]);

  await sameAfterResizes('hello\r\nthere\x1b[1A', [[80, 40]]);

  await sameAfterResizes(`${stream}\x1b[?1049h\x1b[Hin the editor\r\nline 2`, [
    [80, 30],
    [70, 12],
  ]);
});

test('history: what the page keeps of it is the same, past the 5000 rows', async () => {
  let stream = '';

  for (let line = 0; line < 6000; line++) stream += `history line ${line} \x1b[3${line % 8}mcoloured\x1b[0m\r\n`;
  const { screen } = await sameScreen(stream, { cols: 60, rows: 20, chunk: 65536 });
  const vt = /** @type {any} */ (screen).term;

  assert.ok(vt.historyRows() >= 5000, `Ghostty kept ${vt.historyRows()} rows, at least the page's 5000`);
});

test(
  "the fake claude's own output, a turn and the repaints of resizes, the same on attach after each",
  { timeout: 30_000 },
  async () => {
    const nodePty = await import('node-pty').then(namespace => namespace.default ?? namespace);
    const claudeDir = tmpDir('peix-hs-');

    const sizes = [
      [90, 26],
      [80, 30],
      [80, 22],
      [100, 22],
      [100, 40],
    ];

    const parts = sizes.map(() => '');
    let at = 0;

    // The answer and the region under it, drawn whole (drawLive's end). A resize before that can find the cursor waiting
    // at the edge of a full line, which a narrower screen wraps: Ghostty takes it on to the wrapped row, as terminals do,
    // xterm leaves it on the first, and what comes next lands a blank row apart
    const turnDrawn = part => part.includes('Done in') && part.includes('\x1b[?25h', part.indexOf('Done in'));

    const pty = nodePty.spawn(
      process.execPath,
      [join(ROOT, 'scripts', 'fakes', 'fakeclaude.mjs'), '--session-id', '6f1c3f62-0d55-4f7e-9a43-1f2d3c4b5a69'],
      { name: 'xterm-256color', cols: 90, rows: 26, cwd: claudeDir, env: { ...process.env, CLAUDE_DIR: claudeDir } },
    );

    pty.onData(data => (parts[at] += data));

    try {
      await waitFor(() => parts[0].includes('❯'), { what: "the fake's prompt" });
      pty.write(`show me 😀 and 中文 and ${'a line long enough to wrap '.repeat(4)}\r`);
      await waitFor(() => turnDrawn(parts[0]), { what: 'its answer' });

      for (const [cols, rows] of sizes.slice(1)) {
        at++;
        pty.resize(cols, rows);
        await waitFor(() => parts[at].includes('\x1b[?25h'), { what: `the repaint at ${cols}×${rows}` }); // drawLive's end
      }

      pty.write('again\r');
      await waitFor(() => turnDrawn(parts[at]), { what: 'the second answer' });
    } finally {
      pty.kill();
    }

    const [[cols, rows]] = sizes;

    const screen = await sameAfterResizes(
      parts[0],
      sizes.slice(1).map(([toCols, toRows], index) => [toCols, toRows, parts[index + 1]]),
      { cols, rows },
    );

    // and a repaint takes no row of the transcript (2026-12-26: a grow's took its last ones, a turn's end among them)
    const page = pageXterm(...sizes.at(-1));

    await written(page, screen.save());
    const { active } = page.buffer;
    const text = Array.from({ length: active.length }, (_, row) => active.getLine(row).translateToString(true));

    assert.equal(text.filter(row => row.includes('✻ Done in')).length, 2, `both turns' ends:\n${text.join('\n')}`);
  },
);

test('the binding: VT and HTML saves, the history count, a copy, and its errors said', async () => {
  const vt = await loadGhosttyVt();
  const term = vt.terminal(20, 4, { history: 100 });

  assert.equal(vt.version, '1.1.0');
  term.write(Buffer.from('a\r\nb\r\nc\r\nd\r\ne\r\n\x1b[1mbold'));
  assert.equal(term.historyRows(), 2);

  assert.match(
    term.vtSave(EXTRA.cursor).toString('utf8'),
    /^a\r\nb\r\nc\r\nd\r\ne\r\n\x1b\[0m\x1b\[1mbold.*\x1b\[4;5H$/s,
  );

  assert.match(term.html(), /<div[^>]*>[\s\S]*bold/);
  assert.match(xtermSave(term), /bold/);
  const copy = term.copy();

  assert.equal(copy.historyRows(), 2);
  copy.free();
  term.free();
  assert.throws(() => vt.terminal(0, 0), /libghostty-vt: terminal_new: invalid value/);
});

test('TERM_ENGINE=xterm, or a WebAssembly that will not load, keeps the screen in xterm and says why', async () => {
  const { screen, why } = await openScreen({ cols: 40, rows: 10, history: 100, engine: 'xterm' });

  assert.deepEqual([screen.engine, why], ['xterm', 'TERM_ENGINE=xterm']);
  screen.write('\x1b[?2004hhello');
  const save = await new Promise(resolve => screen.parsed(() => resolve(screen.save())));

  assert.match(save, /hello/);
  assert.match(save, /\x1b\[\?2004h/);

  const broken = join(tmpDir('peix-hs-'), 'ghostty-vt.wasm');

  writeFileSync(broken, 'not a module');
  const fell = await openScreen({ cols: 40, rows: 10, history: 100, wasm: broken });

  assert.equal(fell.screen.engine, 'xterm');
  assert.match(fell.why ?? '', /^libghostty-vt did not load: /);
});

test('the graphemes addon’s table is a buffer of its own, not a slice of the pool Node cuts small ones from', async () => {
  // a process of its own: the addon decodes it once, as it loads
  const { stdout } = await promisify(execFile)(process.execPath, [
    '--input-type=module',
    '-e',
    `import { graphemes } from ${JSON.stringify(new URL('../lib/graphemes.mjs', import.meta.url).href)};
     const from = Buffer.from;
     const tables = [];
     Buffer.from = (...args) => {
       const made = from(...args);
       if (args[1] === 'base64') tables.push(made.byteOffset === 0 && made.buffer.byteLength === made.length);
       return made;
     };
     const pool = Buffer.poolSize;
     await Promise.all([graphemes(), graphemes()]);
     console.log(JSON.stringify([tables, Buffer.poolSize === pool]));`,
  ]);

  assert.deepEqual(JSON.parse(stdout), [[true], true], 'its own, and the pool as it was after');
});
