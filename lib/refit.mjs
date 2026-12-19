// Resizing a terminal the way an emulator with history should (2026-09-22).
//
// xterm.js only pulls lines back out of the scrollback when the screen grows if the cursor is sitting on the
// *last* line of the buffer. Claude Code's cursor is not: its live region is a box with the prompt in it and
// three status lines under it, and the cursor stays in the box. So a screen that grows — the board's drawer is
// fitted to its pane, and a window that opens small and then restores its size grows it by dozens of rows —
// appends that many blank lines at the bottom instead, and the whole session stays pinned to the top of the
// screen with black underneath it, for good (2026-09-22). Real terminals anchor what is on screen to the bottom.
//
// The trick is to park the cursor on the last line of the buffer for the length of the resize: xterm then takes
// the scrollback path, moves the cursor down with the content it pulled in, and the same number of rows up puts
// it back on the line it was on. Only a grow needs it — shrinking already scrolls rather than trims.
//
// The page keeps its own copy of this (public/js/chat/xterm.js, refitTerm: the page has no build step); keep the two in
// step by hand. The holder's Ghostty is refitted by it too (lib/holdscreen.mjs, 2026-12-19): libghostty-vt pulls the
// scrollback down only from the bottom row as well.

/**
 * @param term    an xterm Terminal (headless or not)
 * @param rows    the height it is about to become — the parking is only worth it when that is taller
 * @param resize  does the actual resize (term.resize, or the fit addon's fit(), which clears the renderer too)
 * @param done    called once the resize and the cursor's return are both applied — at once when nothing was parked.
 *                A caller that resizes again waits for it (2026-10-03: a grow parked behind the parser landed after
 *                the shrink that followed it, and the screen ended at the older size).
 */
export function refit(term, rows, resize, done = () => {}) {
  // Through write(cb), like every other read of a screen here: xterm parses what it is given on its own schedule — the
  // cursor is read once what was queued before has landed (2026-10-03; read at the call before, so output still queued
  // could move it), and a resize straight after a write lands before the write is applied.
  // The caller writes nothing else to the screen until `done`: a CUU queued behind output that came meanwhile moved
  // the cursor that output had just put in place (the holder holds its PTY's output till then, the page its socket's).
  term.write('', () => {
    const buffer = term.buffer.active;

    // rows between the cursor and the end of the buffer, never past the bottom of the screen (CUD stops there,
    // and a CUU that did not match it would leave the cursor on the wrong line)
    const tail =
      rows > term.rows && buffer.baseY > 0
        ? Math.max(0, Math.min(buffer.length - 1 - (buffer.baseY + buffer.cursorY), term.rows - 1 - buffer.cursorY))
        : 0;

    if (!tail) {
      resize();
      return void done();
    }

    // A scroll region stops CUD at its bottom margin (2026-10-14): short of the last line xterm pulls nothing, and a CUU
    // of the whole `tail` put the cursor above its line. Back only as far as it went.
    const y0 = buffer.cursorY;

    term.write(`\x1b[${tail}B`, () => {
      const went = buffer.cursorY - y0;

      resize();
      term.write(went > 0 ? `\x1b[${went}A` : '', done);
    });
  });
}
