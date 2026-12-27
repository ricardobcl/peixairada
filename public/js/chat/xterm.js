/** A web link clicked in a drawer: a PR on its tab, a Slack thread in the chat, any other page where Settings › General ›
 *  Links says. */
const termWebLink = (tm, uri) =>
  GH_PR.test(uri) ? showPr(uri.match(GH_PR)[0]) : slackInChat(tm, uri) || openExternal(uri);

function ensureXterm(tm) {
  if (tm.xt) return;

  tm.xt = new Terminal({
    fontFamily: termFontFamily(),
    fontSize: termFontSize(),
    lineHeight: 1.1,
    cursorBlink: true,
    scrollback: 5000,
    theme: xtTheme(),
    macOptionIsMeta: prefs.optMeta !== false,
    screenReaderMode: readerOn(),
    // Claude Code writes every link as an OSC 8 hyperlink — a bare URL too —, and xterm's own provider for those, asked
    // before the web-links addon, has nothing but confirm() and window.open() without a handler: in the app's view both
    // are a no, and no click on a link in a drawer opened anything (2026-11-25). http(s) only, as xterm's default.
    linkHandler: {
      activate: (_event, uri) => tm.linkPress && termWebLink(tm, uri), // guardLinks
      hover: (event, uri) => termSays(tm, () => linkTip({ href: uri, tm })).hover(event),
      leave: tipOff,
    },
    allowProposedApi: true, // xterm 5.5 keeps `unicode`, which the widths' add-on registers with, behind it
  });

  // ⌘+ / ⌘- / ⌘0 are the chat's size, not keys for claude; handled here, and the document handler skips them.
  // Shift+Enter: xterm.js sends the same \r as Enter, which submits the prompt. Claude reads ESC CR
  // (Option+Enter) as a newline — it is what its own /terminal-setup binds Shift+Enter to in VS Code's
  // terminal, which is xterm.js too. Sent on keydown; the keypress that follows is swallowed as well,
  // or it would put the \r through anyway (a custom handler that returns false leaves _keyDownHandled unset).
  // ⌥ is also how a non-US keyboard composes: @ is ⌥2 on a Portuguese layout, | is ⌥1. macOptionIsMeta turns
  // that off wholesale — xterm takes the third-level-shift path only when `isMac && !macOptionIsMeta` — so ⌥2
  // went out as ESC 2 and there was no way to type an @, of all characters. ⌥ over a letter stays Meta (readline's
  // ⌥b / ⌥f / ⌥⌫, and the ⌥Enter newline) unless it composed ASCII and no letter (ALT_ASCII); over a digit or a
  // punctuation key we send what macOS already composed, which is `e.key` itself. A dead key ('Dead') is longer than one character and falls through to xterm as before.
  // ⌘⏎ and ⇧⌘⏎ (2026-12-11): xterm.js sends them as a plain ⏎, which submits the draft. No terminal on a Mac sends ⌘
  // (iTerm's ⇧⌘⏎ zooms the pane, and so does the board's, from its capture listener), so ⌘ over ⏎ is dropped here: a
  // slip of ⇧ while reaching for the board's key sends nothing. On a Linux the same keys are Ctrl's.
  tm.xt.attachCustomKeyEventHandler(event => {
    if (event.key === 'Enter' && cmdHeld(event)) {
      event.preventDefault();
      return false;
    }

    if (event.key === 'Enter' && event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      if (event.type === 'keydown') termSend(tm, overBlank(tm, '\x1b\r'));
      return false;
    }

    if (onLinux && event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey) {
      // a Linux terminal's own: copy what is selected, paste (the browser's, which xterm hears), clear
      if (event.code === 'KeyV') return false;

      if (event.code === 'KeyC' || event.code === 'KeyK') {
        event.preventDefault();
        if (event.type !== 'keydown') return false;

        if (event.code === 'KeyK') clearTerm(tm);
        else if (tm.xt.hasSelection()) {
          void navigator.clipboard.writeText(tm.xt.getSelection()).catch(error => pageSay('copy', error.message));
        }

        return false;
      }
    }

    if (
      !onLinux && // Alt composes nothing there: it is Meta over a digit too
      prefs.optMeta !== false &&
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      event.key.length === 1 &&
      (ALT_COMPOSES.test(event.code) || ALT_ASCII.test(event.key))
    ) {
      event.preventDefault();
      if (event.type === 'keydown') termSend(tm, overBlank(tm, event.key));
      return false;
    }

    if (event.metaKey && keyOf(event) === 'KeyK' && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      if (event.type === 'keydown') clearTerm(tm);
      return false;
    }

    const edit = macEdit(event);

    if (edit) {
      event.preventDefault();
      if (event.type === 'keydown') termSend(tm, overBlank(tm, edit));
      return false;
    }

    return !(event.type === 'keydown' && chatZoomKey(event));
  });

  // A character's width as Claude Code counts it (2026-12-19): xterm's own table is Unicode 6's, where an emoji is one
  // cell and a ZWJ family three, so Claude Code's columns and the drawer's parted after one. The holder loads the same.
  tm.xt.loadAddon(new UnicodeGraphemesAddon.UnicodeGraphemesAddon());
  tm.fit = new FitAddon.FitAddon();
  tm.xt.loadAddon(tm.fit);
  exactFit(tm);
  tm.xt.registerLinkProvider({ provideLinks: (lineNumber, cb) => cb(termWords(tm, lineNumber)) }); // the transcript's own

  tm.xt.loadAddon(
    new WebLinksAddon.WebLinksAddon((_event, uri) => tm.linkPress && termWebLink(tm, uri), {
      hover: (event, uri) => termSays(tm, () => linkTip({ href: uri, tm })).hover(event),
      leave: tipOff,
    }),
  );

  // the paths on a line (2026-09-26)
  tm.xt.registerLinkProvider({
    provideLinks: (lineNumber, cb) => {
      termLinks(tm, lineNumber).then(links => links !== null && cb(links));
    },
  });

  tm.xt.open($(tm.el.tbody));
  exactGlyphs(tm.xt);
  wearGpu(tm);

  // the accent picked in the popup of a key held down (2026-12-31): it takes the letter's place, which xterm leaves out
  tm.xt.textarea.addEventListener('input', event => {
    const { data, inputType } = /** @type {InputEvent} */ (event);

    if (inputType === 'insertReplacementText' && /^\p{L}$/u.test(data || '')) termSend(tm, `\x7f${data}`);
  });

  // A drawer attached anew comes up at its end (2026-10-29): the attach's reset shrinks xterm's scroll area, and WebKit
  // clamps the old drawer's scroll position to 0 and says so a frame later — once the snapshot is parsed, before xterm
  // has moved its scrollbar to the end — so xterm took that 0 for a hand scrolling to the top, and stayed there. While
  // it settles (`settleUntil`, until a nudge lets go and SETTLE_MIN_MS past the snapshot at the least), a scroll that
  // leaves the end is put back; xterm's own listener ran first, this one undoes it in the same event, before a frame is
  // drawn.
  //   Put back too (2026-12-24): a body grown by a row of the chat's going (its foot, a draft's line) before its grid
  // has. The browser clamps the scroll to the end there is, says so before the body's observer runs, and xterm took it for
  // a hand two rows up, for good. At the end of its scroll area it is at its end, whatever the rows say.
  const viewport = $(tm.el.tbody).querySelector('.xterm-viewport');

  viewport.addEventListener('scroll', () => {
    const buffer = tm.xt.buffer.active;

    const settling = performance.now() < tm.settleUntil;
    const atEnd = viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1;

    if (buffer.viewportY >= buffer.baseY) {
      // the late one in the same frame as xterm's own move of the scroller is one event, which xterm lets by as its own:
      // the end drawn with the scroller at the top, where the next turn of the wheel would jump to
      if (settling && !atEnd) tm.xt._core.viewport?.syncScrollArea?.(true);
      return;
    }

    const kept = settling || atEnd;

    fitNote(tm, 'scrolled up', { by: buffer.baseY - buffer.viewportY, kept });
    if (kept) tm.xt.scrollToBottom();
  });

  tm.xt.onData(data => {
    outKey(tm, data);
    termSend(tm, overBlank(tm, data));
  });

  hearLook(tm);
  hearPastes(tm);

  tm.xt.onWriteParsed(() => {
    tm.parsedAt = performance.now(); // for the log, should it stop (termSaid)
    roomSoon(tm); // under the floating header or behind it (checkRoom)
    termWrote(tm); // ⌘F's box open on it (find/term.js)
    keptWrote(tm); // a chat just resumed: whether there is a screen to see (kept-words.js)
  });

  tm.xt.onResize(() => {
    termWrote(tm);
    answersWide(tm);
  });

  tm.xt.onRender(() => {
    if (tm.kind !== 'claude') return;
    drawTermButtons(tm);
    laidPlace(tm);
  });

  // The rest is the half's, not its xterm's: once, whatever xterm a stuck one is replaced by (rebuildTerm).
  if (tm.hooked) return;
  tm.hooked = true;
  guardLinks(tm);
  hookButtons(tm);
  hookWordMenu(tm);

  $(tm.el.tbody).addEventListener('mousedown', event => {
    tm.blank = null;
    noteDrag(tm, event);
    focusGroup(tm.g); // typing in a half is being in it
  });

  new ResizeObserver(() => fitTerm(tm)).observe($(tm.el.tbody));
  // The observer sees the body change size — not xterm's cell change size under it. On a display-scale change
  // (the window moved to another screen, a monitor plugged or unplugged, the lid reopened) xterm re-measures the
  // cell and repaints every row at the new height — device.char.height is ceil(h × dpr), the cell floor(× 1.1),
  // so it rounds differently per scale — and refits nothing: the grid no longer matches the body until something
  // calls fit(), which is what ⌘+ did by hand. Refit on that, and on focus and on coming back into view, the
  // moments a page that sat behind something comes back; fit() sends a resize only when the numbers moved.
  watchDpr(tm);

  // And back in front it says its size again (2026-10-14): another page on the same drawer — a second window, a browser
  // beside the app — sized the PTY meanwhile, and `sent` alone kept this one quiet for good. At the size it has, the
  // kernel sends no SIGWINCH: nothing repaints.
  const again = () => {
    tm.sent = null;
    fitTerm(tm);
  };

  window.addEventListener('focus', again);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') again();
  });
}

// The same rule as lib/refit.mjs, kept by hand (this page has no build step): a screen that grows has to park
// its cursor on the last line of the buffer for the length of the resize, or xterm appends blank rows at the
// bottom instead of pulling the scrollback back down, and the session stays stuck at the top of a black pane.
// The fit addon does the resize itself, so it is what gets wrapped — it clears the renderer first, which a
// bare resize would not.
// Like it, the caller writes nothing to the screen until `done` (toXt holds the socket's frames meanwhile). Unlike it,
// whether to park is read at the call, not behind the queue: a fit that waited a tick left the grid at its old size
// for the nudge and termSize to read, and an attach nudged the PTY to the wrong height (2026-10-03). A park waits anyway.
function refitTerm(xt, rows, resize, done = () => {}) {
  const buffer = xt.buffer.active;

  const tail =
    rows > xt.rows && buffer.baseY > 0
      ? Math.max(0, Math.min(buffer.length - 1 - (buffer.baseY + buffer.cursorY), xt.rows - 1 - buffer.cursorY))
      : 0;

  if (!tail) {
    resize();
    return void done();
  }

  // Parked from where the cursor is once the parser's queue has landed, and back only as far as it went (2026-10-14,
  // lib/refit.mjs): a scroll region stops CUD at its bottom margin, and output still queued at the call moves it.
  xt.write('', () => {
    const active = xt.buffer.active;
    const y0 = active.cursorY;
    const down = Math.max(0, Math.min(active.length - 1 - (active.baseY + y0), xt.rows - 1 - y0));

    if (!down) {
      resize();
      return void done();
    }

    xt.write(`\x1b[${down}B`, () => {
      const went = active.cursorY - y0;

      resize();
      xt.write(went > 0 ? `\x1b[${went}A` : '', done);
    });
  });
}

/** What reaches a drawer's screen, in order — held while a refit, a nudge or a repaint is awaited (`refits`): the socket's
 *  bytes as they came, anything else as a function. */
const toXt = (tm, piece) => {
  if (tm.refits) tm.held.push(piece);
  else piece();
};

/** Where among what is held the PTY took the size awaited (`sized`). */
const SIZED = () => {};

/** The holder's PTY took a size: what came before it was drawn for the grid as it is, and is no part of the repaint. */
function ptySized(tm, { cols, rows }) {
  const due = tm.hold || tm.gridDue;

  tm.saysSized = true;
  if (!due || due.cols !== cols || due.rows !== rows || tm.held.includes(SIZED)) return;
  tm.held.push(SIZED);
  if (!tm.hold) return;
  tm.hold.got = 0;
  if (!tm.sizeTimer) tm.hold.arm(paintsItself(tm) ? REPAINT_WAIT_MS : 0); // a shell repaints nothing to wait for
}

/** How many of the held pieces are the old grid's: those before the PTY's new size, all of them while it has not taken one
 *  it was told — none known with a holder from before it said so. */
function heldBefore(tm, grid) {
  const at = tm.held.indexOf(SIZED);

  return at >= 0 ? at : grid.told && tm.saysSized ? tm.held.length : 0;
}

/** What was held, written in order: the bytes in a row as one write, which xterm parses whole before it draws (2026-11-05:
 *  a frame landing between two of them showed a repaint's top and not its bottom). */
function flushHeld(tm, count = tm.held.length) {
  let bytes = [];

  const write = () => {
    if (!bytes.length) return;
    const all = new Uint8Array(bytes.reduce((total, chunk) => total + chunk.length, 0));
    let at = 0;

    for (const chunk of bytes) {
      all.set(chunk, at);
      at += chunk.length;
    }

    bytes = [];
    tm.xt.write(all);
  };

  for (const piece of tm.held.splice(0, count)) {
    if (typeof piece === 'function') {
      write();
      piece();
    } else bytes.push(piece);
  }

  write();
}

/** One wait on the screen over: the last lets what was held through — at the grid a repaint was awaited for, first, and
 *  no frame drawn until the bytes are parsed (holdFrames), so none shows the one without the other. */
function unhold(tm) {
  if (--tm.refits > 0) return;

  const grid = tm.gridDue;
  const ws = tm.ws;

  tm.gridDue = null;
  if (grid) fitNote(tm, 'grid', { to: `${grid.cols}x${grid.rows}` });
  if (!grid || (grid.cols === tm.xt.cols && grid.rows === tm.xt.rows)) return flushHeld(tm);
  // Drawn for the grid as it is, and on it (2026-12-27): on the next one the last lines of a reply stood rows off, and the
  // repaint's clear took them, on this page alone, until the chat was opened again.
  flushHeld(tm, heldBefore(tm, grid));
  tm.refits = 1;
  tm.goingIn = performance.now() + REPAINT_MAX_MS;

  tm.xt.write('', () => {
    if (tm.ws !== ws) {
      tm.goingIn = 0;
      return unhold(tm); // another drawer since: its own fit sizes it
    }

    keepEnd(tm);
    const go = holdFrames(tm);

    refitTerm(
      tm.xt,
      grid.rows,
      () => {
        try {
          if (!tm.still) tm.xt._core._renderService.clear(); // held, it is cleared as it draws again
          tm.xt.resize(grid.cols, grid.rows);
        } catch {
          // the drawer let go meanwhile: no terminal left to size
        }
      },
      () => {
        tm.goingIn = 0;
        unhold(tm);
        tm.xt.write('', go); // the repaint parsed: drawn with its grid, in one frame
        keepEnd(tm);
        setTimeout(() => fitTerm(tm));
      },
    );
  });
}

// No frame between a grid's resize and the repaint for it (2026-12-13). xterm parses in slices of 12 ms and lets a frame
// through between two: a resize that took most of one (the scrollback reflowed, a canvas sized anew, a loaded Mac) left
// the repaint for the next slice, and the frame between showed the new grid with the old drawing — torn or stale, one
// run in a few of drawer-repaint's, as text and on the GPU. So its renderer is held as xterm holds a terminal scrolled out of sight (its IntersectionObserver's
// way in): what is drawn stays, the resize waits with it, until `go`, REPAINT_MAX_MS at most. `tm.still` is the grid
// on the screen meanwhile (peix.grid). An xterm without that way in draws as before.
function holdFrames(tm) {
  const renders = tm.xt._core?._renderService;

  if (typeof renders?._handleIntersectionChange !== 'function' || renders._isPaused !== false) return () => {};

  const go = () => {
    clearTimeout(cap);
    if (tm.still !== still) return;
    tm.still = null;
    renders.clear(); // what the resize would have cleared
    renders._handleIntersectionChange({ isIntersecting: true });
    tm.xt.refresh(0, tm.xt.rows - 1);
    drawNow(tm.xt); // every row drawn in this task, the grid's change with it: no frame, nor a reader, sees one alone
  };

  const still = (tm.still = { cols: tm.xt.cols, rows: tm.xt.rows, go });
  const cap = setTimeout(go, REPAINT_MAX_MS);

  renders._handleIntersectionChange({ isIntersecting: false });
  return go;
}

// A TUI's screen follows its repaint (2026-11-05). What a claude or vim shows is its drawing for one size: put on another
// grid it is cut off or short, and the repaint for the new size comes once the PTY hears of it — two looks of the whole
// screen, 130 ms apart at the least, every time the column changed shape, and a torn frame now and then besides (the real
// CLI's ESC[2J and 20 KB of screen, in chunks, wrapped in nothing that holds a frame). So the page's grid stays as it is
// and the PTY is told; what comes is held until it has stopped coming, and the grid and the repaint go in together.
// The wait: REPAINT_WAIT_MS for the repaint to start — REPAINT_BYTES since the PTY was told, more than a spinner's tick or
// the modes the real one says first —, then REPAINT_QUIET_MS past its last byte (the real one answers in 6-23 ms, its 20 KB
// within a millisecond; a turn's output comes slower than that), REPAINT_MAX_MS at most: a claude that does not answer, or
// whose output never pauses, is as before, only later. Each size the PTY is told has its own (2026-12-29): counted from the
// first, a drag with a pause in it had a second size go just before the end, and its grid put on with the drawing for the
// size before it. Nor does a wait begin while the last grid goes in (`goingIn`): it held back the repaint behind that one.
// A zsh at its prompt is not one: its lines are xterm's to reflow, at once, as a terminal does.
const REPAINT_WAIT_MS = 150;
const REPAINT_QUIET_MS = 16;
const REPAINT_MAX_MS = 250;
const REPAINT_BYTES = 200;
const FIT_STILL_MS = 120;
const GOING_IN_MS = 8; // a look again at whether the last grid is in

/** The last of what each drawer's fit decided, for the console and the harness (`peix.fits(g)`): a report of a wrong drawer
 *  reads it before anyone guesses (2026-11-05). */
const fitNote = (tm, ev, details = {}) => {
  const log = (tm.fitLog ||= []);

  log.push({ t: Math.round(performance.now()), ev, grid: `${tm.xt?.cols}x${tm.xt?.rows}`, ...details });
  if (log.length > 40) log.shift();
};

const paintsItself = tm =>
  !!(
    tm.snapped &&
    tm.ws?.readyState === 1 &&
    tm.exited === null &&
    (tm.kind === 'claude' || tm.xt.buffer.active.type === 'alternate')
  );

/** Nothing printed yet: a shell still on its way to its first prompt. */
const unwritten = ({ xt }) => {
  const { baseY, cursorX, cursorY } = xt.buffer.active;

  return !baseY && !cursorX && !cursorY;
};

// A shell that has printed nothing has no line to reflow, and its first is as wide as its PTY: zsh fills a row with
// blanks before its prompt. On a grid already narrower, the PTY not told yet, that row wrapped and the prompt stood a row
// lower than in the holder, on this page alone, until the chat was opened again (2026-12-30). So until then its grid goes
// in where the PTY took the size, as a TUI's.
const followsPty = tm =>
  paintsItself(tm) || !!(tm.snapped && tm.saysSized && tm.ws?.readyState === 1 && tm.exited === null && unwritten(tm));

function awaitRepaint(tm, size, told) {
  let hold = tm.hold;
  const fresh = !hold;

  if (!hold) {
    if (size.cols === tm.xt.cols && size.rows === tm.xt.rows) return; // the grid is already the size: nothing to wait for
    keepEnd(tm); // the body moves now, the grid later
    hold = tm.hold = { ws: tm.ws, timer: 0, cap: setTimeout(() => endHold(tm, hold), REPAINT_MAX_MS) };

    hold.arm = ms => {
      clearTimeout(hold.timer);
      hold.timer = setTimeout(() => endHold(tm, hold), ms);
    };

    hold.resume = () => hold.arm(hold.got >= REPAINT_BYTES ? REPAINT_QUIET_MS : REPAINT_WAIT_MS); // a size that was to go and did not: the wait as it was
    tm.refits = (tm.refits || 0) + 1;
    tm.held ||= [];
  }

  hold.cols = size.cols;
  hold.rows = size.rows;
  if (told) hold.told = true;
  if (told) hold.got = 0;

  if (told && !fresh) {
    clearTimeout(hold.cap);
    hold.cap = setTimeout(() => endHold(tm, hold), REPAINT_MAX_MS);
  }

  if (told) hold.arm(REPAINT_WAIT_MS);
  else if (fresh) hold.arm(0);
  else hold.resume(); // the PTY already that size: nothing more is coming

  fitNote(tm, 'wait', { to: `${size.cols}x${size.rows}`, told });
}

/** The wait over — answered, or given up on: the grid the PTY was told of, then everything that came. */
function endHold(tm, hold = tm.hold) {
  if (!hold || tm.hold !== hold) return;
  clearTimeout(hold.timer);
  clearTimeout(hold.cap);
  tm.hold = null;
  tm.gridDue = tm.ws === hold.ws ? { cols: hold.cols, rows: hold.rows, told: !!hold.told } : null;
  fitNote(tm, 'let go', { to: `${hold.cols}x${hold.rows}`, same: tm.ws === hold.ws, refits: tm.refits });
  unhold(tm);
  setTimeout(() => fitTerm(tm)); // the layout moved meanwhile, or the screen stopped being a TUI's: the fit's own word
}

/** A wait dropped with its drawer — detached, ended: nothing it held is that screen's any more. */
function dropHold(tm) {
  tm.gridDue = null; // a grid let go before the socket went, still behind a nudge
  const hold = tm.hold;

  if (!hold) return;
  clearTimeout(hold.timer);
  clearTimeout(hold.cap);
  tm.hold = null;
  tm.held = [];
  tm.refits = Math.max(0, (tm.refits || 0) - 1);
}

// A layout change from a hand still at work — a bar held, the window being resized — goes to the PTY once it has stopped
// moving (2026-10-03: a splitter drag sent one resize per column it crossed, each a SIGWINCH and a whole repaint); any
// other at once (2026-11-05), but one following another within FIT_STILL_MS, which is the layout still moving too.
let handDown = false;
let windowMovedAt = 0;

addEventListener(
  'mousedown',
  () => {
    handDown = true;
  },
  true,
);

addEventListener(
  'mouseup',
  () => {
    handDown = false;
    for (const tm of terms) if (tm.sizeTimer) fitTerm(tm, true);
  },
  true,
); // let go: now

addEventListener('blur', () => {
  handDown = false;
});

addEventListener(
  'mousemove',
  event => {
    if (!event.buttons) handDown = false;
  },
  true,
); // let go outside the window

addEventListener(
  'resize',
  () => {
    windowMovedAt = performance.now();
    for (const tm of terms) keepEnd(tm);
  },
  true,
); // the clamp's scroll event comes before the body's observer

const moving = () => handDown || performance.now() - windowMovedAt < FIT_STILL_MS;
// A drawer at its end stays there through a resize (2026-11-05): the body changes size before the grid, or the grid
// before its scroll area, and the browser clamps the viewport's scroll a frame later, which xterm takes for a hand
// scrolling up — the soak found a drawer with its scrollback in view and its prompt below the fold, before this change
// too. Kept as an attach is (`settleUntil`, its scroll listener), for KEEP_END_MS past the resize; one scrolled up stays so.
const KEEP_END_MS = 400;

const keepEnd = tm => {
  const buffer = tm.xt?.buffer.active;

  if (buffer && buffer.viewportY >= buffer.baseY) {
    tm.settleUntil = Math.max(tm.settleUntil || 0, performance.now() + KEEP_END_MS);
  }
};

// A place over the chat takes its drawers out of the layout, and xterm sizes its scroll area off a screen of no height for
// the lines that come meanwhile: a screen short (2026-12-28). As the chat came back the browser cut the scroll it had kept
// to that, so a drawer you had scrolled up went to its end, or the next turn of the wheel to near its start. So the
// scroller goes back to the row xterm shows, yours or the end, in the task that brings the chat back: before the scroll's
// own event is told. One that did not move tells none, and xterm is not left waiting for it: it would take your next turn
// of the wheel for that one.
hear('place:changed', () => {
  for (const tm of terms) {
    const viewport = tm.xt?._core.viewport;
    const scroller = tm.xt?.element?.querySelector('.xterm-viewport');

    if (!viewport || !scroller) continue;
    const back = tm.covered;

    tm.covered = !scroller.getClientRects().length;
    if (!back || tm.covered) continue;
    const was = scroller.scrollTop;

    viewport.syncScrollArea?.(true);
    if (scroller.scrollTop === was) viewport._ignoreNextScrollEvent = false;
  }
});

/** The page's grid to the body at once, the old way: xterm reflows what it holds (a zsh's lines, a screen no app answers for). */
function fitLocal(tm, size) {
  if (size.cols === tm.xt.cols && size.rows === tm.xt.rows) return;
  keepEnd(tm);
  tm.refits = (tm.refits || 0) + 1;
  tm.held ||= [];

  refitTerm(
    tm.xt,
    size.rows,
    () => {
      try {
        tm.fit.fit();
      } catch {
        // the drawer let go meanwhile, or not on screen to measure: the next fit sizes it
      }
    },
    () => {
      unhold(tm);
      keepEnd(tm);
    },
  );
}

function fitTerm(tm, now = false) {
  if (!tm) {
    for (const term of terms) fitTerm(term, now);
    return;
  }

  if (!tm.xt || $(tm.el.term).hidden) return;
  let size;

  try {
    size = tm.fit.proposeDimensions();
  } catch {
    return;
  }

  if (!size || !(size.cols > 1) || !(size.rows > 1)) return;
  const same = grid => grid && grid.cols === size.cols && grid.rows === size.rows;

  // nothing new: the PTY has the size, the grid has it or will once its repaint is in (a body's observer says it twice)
  fitNote(tm, 'fit', {
    d: `${size.cols}x${size.rows}`,
    sent: tm.sent && `${tm.sent.cols}x${tm.sent.rows}`,
    hold: !!tm.hold,
    paints: paintsItself(tm),
    now,
    moving: moving(),
    refits: tm.refits || 0,
  });

  if (same(tm.sent) && same(tm.hold || tm.xt)) {
    if (tm.sizeTimer) {
      clearTimeout(tm.sizeTimer);
      tm.sizeTimer = 0;
      tm.hold?.resume();
    }

    return;
  }

  keepEnd(tm); // the body moved: whatever comes next, a drawer at its end stays there
  if (!followsPty(tm)) fitLocal(tm, size);
  clearTimeout(tm.sizeTimer);
  tm.sizeTimer = 0;

  const send = () => {
    tm.sizeTimer = 0;

    if (performance.now() < tm.goingIn && followsPty(tm)) {
      tm.sizeTimer = setTimeout(send, GOING_IN_MS);
      return;
    }

    if (prefs.termSize?.cols !== size.cols || prefs.termSize?.rows !== size.rows) {
      prefs.termSize = { cols: size.cols, rows: size.rows };
      savePrefs();
    } // what a drawer started before any xterm exists asks for

    // Only a size that moved goes to the PTY (2026-09-27): the holder resizes it unchecked. `sent` is this
    // attachment's: a new socket starts over (attachTerm), so the holder always hears the first size.
    const told = tm.ws?.readyState === 1 && !same(tm.sent);

    if (told) {
      tm.sent = { cols: size.cols, rows: size.rows };
      tm.sentAt = performance.now();
      tm.ws.send(JSON.stringify({ t: 'resize', cols: size.cols, rows: size.rows }));
    }

    fitNote(tm, 'send', { d: `${size.cols}x${size.rows}`, told, paints: paintsItself(tm) });
    if (followsPty(tm)) awaitRepaint(tm, size, told);
    else fitLocal(tm, size);
  };

  if (now || (!moving() && !tm.hold && performance.now() - (tm.sentAt || 0) > FIT_STILL_MS)) send();
  else {
    if (tm.hold) clearTimeout(tm.hold.timer);
    tm.sizeTimer = setTimeout(send, FIT_STILL_MS);
  } // a newer size on its way: the wait holds for it
}

// The media query is for the scale of the moment, so it is re-armed after each change; xterm listens to the
// same change and re-measures in its handler, and the refit must run after that — hence the timeout.
function watchDpr(tm) {
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
    'change',
    () => {
      setTimeout(() => fitTerm(tm), 50);
      watchDpr(tm);
    },
    { once: true },
  );
}

// A drawer the floating header covers starts under it while its screen has room (2026-10-11, late night): a terminal
// draws from its top — Claude Code's banner, a zsh's first prompt — and the header hid the start of every new chat.
// Once the screen is full it runs up behind the header as the transcript's words do, older lines faint under it.
// Room is the longest run of blank rows on the screen: full is two at most (a fullscreen claude keeps a blank first
// row and one over its prompt); back under the header takes room for the rows it covers and ROOM_MORE besides — a
// /clear, a /compact. The band between, and a want seen twice ROOM_MS apart, keep it from see-sawing: every change is
// a resize and a whole repaint, and a repaint read between its clear and its draw is a blank screen. Kept per
// drawer (`underOf`), so a chat switched back to comes up as it was left; one never seen starts under unless resumed.
const UNDER_HEAD = ':is(#groups:not(.stack) > .grp, #groups.stack > .grp:first-child).nostrip > .gbody > .gterm';

const ROOM_FULL = 2;
const ROOM_MORE = 4;
const ROOM_MS = 200;

const underOf = new Map(); // drawer id → it sits under the header

function setUnder(tm, on) {
  if (tm.id) underOf.set(tm.id, on);
  tm.roomWant = null;
  $(tm.el.term).classList.toggle('under', on);
}

function blankRun(xt) {
  const buffer = xt.buffer.active;

  let run = 0;
  let most = 0;

  for (let row = 0; row < xt.rows; row++) {
    if (
      buffer
        .getLine(buffer.baseY + row)
        ?.translateToString(true)
        .trim()
    ) {
      run = 0;
    } else most = Math.max(most, ++run);
  }

  return most;
}

function roomSoon(tm) {
  if (!tm.roomTimer) {
    tm.roomTimer = setTimeout(() => {
      tm.roomTimer = 0;
      checkRoom(tm);
    }, ROOM_MS);
  }
}

function checkRoom(tm) {
  const el = $(tm.el.term);

  if (!tm.id || !tm.xt || el.hidden || !el.matches(UNDER_HEAD)) return;
  if (tm.refits || tm.sizeTimer) return roomSoon(tm); // a refit, a nudge or a repaint under way: the screen is between two sizes

  const fh = parseFloat($('#chat').style.getPropertyValue('--float-h')) || 0;
  const cell = $(tm.el.tbody).querySelector('.xterm-screen')?.offsetHeight / tm.xt.rows;

  if (!fh || !(cell > 0)) return;

  const under = el.classList.contains('under');
  const room = blankRun(tm.xt);

  const want = under ? room > ROOM_FULL : room >= Math.ceil(fh / cell) + ROOM_MORE;

  if (want === under) {
    tm.roomWant = null;
    return;
  }

  if (tm.roomWant !== want) {
    tm.roomWant = want;
    return roomSoon(tm);
  }

  setUnder(tm, want);
  fitTerm(tm, true); // the PTY told at once: the repaint at the new size is what fixes the screen
}

// For the next "the drawer looks wrong" report: the numbers that decide the terminal's grid, readable from the
// console (the page's script is one closure, so nothing else in it is). Grid vs body vs what fit would propose.
// A read-only window on this closure for the console and the harness (scripts/scenario.mjs reads it as ctx.peix):
// copies, never the live objects. The page's script is one IIFE, so nothing else in it is reachable.
window.peix = {
  alert: alert => onAlert(alert), // the harness's: an alert as the stream would bring it (2026-11-01)
  priority: () => [...state.priority], // the pinned chats' order as this page holds it (2026-11-24)
  commit: (sha, opts) => openCommit(state.current, sha, opts), // a commit opened as a link over it opens it
  update: () => state.update ?? null, // the updater's word as this page last heard it (2026-11-27: the releases' scenario)
  details: () => detailsText(), // About's Copy details (2026-11-04), its text with no clipboard touched
  colors: given => (colorsWear(colorsKept(given ?? colorsHeld())), JSON.stringify(colorsShown)), // an accent and a ground worn as the colour panel's preview is, none the setup's back (2026-12-13: the inks' check)
  spFall: () => (spFall(true), document.querySelectorAll('#spsky .spfall').length), // Space's falling star, now (2026-11-18): the harness's, which cannot wait the minute
  spVisit: () => (spVisit(true), document.querySelector('#spsky .spvis')?.className || ''), // a planet or comet, now (2026-11-19)
  pond: () => ({
    running: !!pond.raf,
    resting: pond.resting,
    frames: pond.frames,
    under: pond.under,
    size: pond.size,
    fish: (pond.water?.fish || []).map(({ key, school, step, lines, talk, x, y, long }) => ({
      key,
      school,
      step,
      lines,
      talk,
      x,
      y,
      long,
    })),
  }), // PRs' pond (2026-12-28): its places are the canvas's, and in no element
  sea: () => ({
    leaping: !!sea.leap,
    frames: sea.frames || 0,
    running: !!sea.raf,
    resting: sea.rested,
    cell: sea.cell,
    board: sea.board,
    scene: sea.key, // its hour's (2026-12-15): dawn, day, dusk, or night and the moon's age
  }), // home's sea (2026-10-12)
  seaAt: at => (seaBack(at), sea.key), // home's sea at another moment, as the page coming back would take it
  // the sea in the fish's box (2026-12-28), as it is or at another moment
  waves(at) {
    if (at) {
      wavesHour(at);
      wavesPaint();
    }

    return { scene: waves.key, frames: waves.frames, resting: waves.rested, calm: fbox.calm };
  },
  seaWhen: (at, lat, lon) => seaWhen(at, lat == null ? undefined : { lat, lon }), // the scene then, there or here
  tip: () => ({ on: !!tip.el?.matches(':popover-open'), text: tip.text, side: tip.side, ...tipParts(tip.text) }), // a control's name under the pointer (2026-12-12)
  tipParts, // a title in its parts, for the harness
  loops: () => (lp.on ? lpClose() : lpOpen()), // the page of Loops, open or shut
  loopPage: url => (lpOpenPage(url), lp.page), // a page opened from Loops as a thing's Open it on GitHub opens it (2026-12-16)
  goals: () => structuredClone(state.goals), // as the stream said them (2026-12-29)
  goat: () => loadGoat().then(() => goat.data), // the goat asked now, as its five minutes would (2026-12-16)
  // `rendering`: a draw still to come — the list's (renderBoardSoon) and the frames queued after one (2026-10-14: the
  // counts' roll, the fades, the list's ends and timeline, the rings' phase), which ctx.settle() missed —, or a drawer's
  // screen between two grids (`refits`)
  state: () => ({
    current: state.current,
    snapshots: state.snapshots,
    rendering: !!(
      renderBoardSoon.t ||
      rollSoon.f ||
      fadeSoon.f ||
      listChanged.queued ||
      phaseAnims.queued ||
      terms.some(term => term.hold || term.sizeTimer || term.refits)
    ),
    project: prefs.project,
    person: prefs.person,
    sessions: state.sessions.size,
    projects: state.projects.map(project => project.name),
    pins: [...state.pins],
    paneVisible: state.paneVisible,
    paneLeft: state.paneLeft,
    fill: state.fill,
    notch: state.notch,
    lights: state.lights, // the window's, and where the page keeps room for them (2026-11-27)
    hidden: [...state.hidden],
    paneGh: Object.fromEntries([...state.paneGh].map(([id, keys]) => [id, keys.map(pageUrl)])),
    paneTabs: Object.fromEntries([...state.paneGh].map(([id, keys]) => [id, [...keys]])),
    tab: state.sessions.has(state.current) ? tabOf(state.sessions.get(state.current)) : null,
    tabs: state.sessions.has(state.current) ? tabKeys(state.sessions.get(state.current)) : [],
    pr: shownPr.url,
    split: splitNow(),
    stacked: stackNow(),
    zoomed: zoomed.get(state.current) ?? null,
    focusG,
    halves: state.sessions.has(state.current) ? placeOf(state.sessions.get(state.current)) : [null, null],
    strips: state.sessions.has(state.current)
      ? placeOf(state.sessions.get(state.current)).map((_, half) => keysIn(state.sessions.get(state.current), half))
      : [[], []],
    tiles: trees.has(state.current) && splitNow() ? JSON.parse(JSON.stringify(trees.get(state.current))) : null,
    seen: [...(tileSeen.get(state.current) || [])], // the arrows' memory, the keys' last tile first
    timeline: {
      k: tl.k,
      want: tl.want,
      press: !!tl.press,
      shown: $('#sessions').classList.contains('tlshow'),
      runs: tl.runs.map(run => ({ g: run.g, day: run.day, n: run.n, i: run.i })),
    },
    termId: curTerm().id,
    termSession: curTerm().sessionId,
    termExited: curTerm().exited,
    reload: reload.want ? { to: reload.want, why: reload.why } : null,
    editor: prefs.editor,
    editors: state.editors,
    audio: audio?.state ?? null,
    swim: {
      n: swim.n,
      pace: swimRate(Math.max(0, swim.n)),
      rate: swim.anim ? +(swimMs(swim.w) / swimLen()).toFixed(3) : 0,
      dart: swim.dart,
      food: swim.food.map(bite => bite.x),
      eaten: swim.eaten,
    },
  }), // the bar's fish: its pace without a dart, what it has to eat (lane x)
  tileSizes: () =>
    state.sessions.has(state.current)
      ? tileSizes(state.sessions.get(state.current), treeOf(state.sessions.get(state.current)))
      : null, // each tile's box and body as the room checks read them (2026-11-26)
  spMini: tid => sp.minis.get(tid) || sit.minis.get(tid) || null, // the hidden xterm of a drawer asking, Space's (2026-11-24) or the sitting's, live
  session: id => {
    const session = state.sessions.get(id || state.current);

    return session ? structuredClone(session) : null;
  },
  motion: () => MOTION.map(move => ({ ...move })), // the list's last moves: {id, kind: flip | enter | leave, at}
  sessions: () =>
    [...state.sessions.values()].map(session => ({
      id: session.id,
      project: session.project,
      cwd: session.cwd,
      env: session.env || null,
      title: session.title,
      status: session.status,
      alive: session.alive,
      prs: (session.prs || []).length,
      terminal: session.terminal?.id || null,
      agents: session.agents || 0,
      tasks: session.tasks || [],
      ask: session.ask || null,
    })),
  prefs: () => ({ ...prefs }),
  tour: () => ({
    open: $('#tour').open,
    at: tour.i,
    step: tour.steps[tour.i]?.id || null,
    steps: tour.steps.map(step => step.id),
    drawn: tour.drawn,
    parts: tour.els.map(el => {
      const card = el.closest('#slist > .card');

      const cls =
        [...el.classList].map(className => `.${className}`).join('') +
        (el.dataset.place ? `[data-place="${el.dataset.place}"]` : ''); // a rail place, among its like

      return el.id
        ? `#${el.id}`
        : card
          ? `#slist > .card[data-id="${card.dataset.id}"]${card === el ? '' : ` ${cls}`}`
          : el.localName + cls;
    }),
  }), // the tour (2026-10-14)
  term: half => window.peixDebug(half),
  fits: half => (terms[half ?? focusG].fitLog || []).slice(),
  grid: half => {
    const tm = terms[half ?? focusG];

    return {
      cols: tm.xt?.cols ?? null,
      rows: tm.xt?.rows ?? null,
      id: tm.id,
      refits: tm.refits || 0,
      hold: tm.hold ? { cols: tm.hold.cols, rows: tm.hold.rows } : null,
      ...(tm.still && { cols: tm.still.cols, rows: tm.still.rows }), // its frames held: the grid still on the screen
    };
  }, // a drawer's grid, reading no layout: lib/framewatch.mjs reads it every frame (2026-11-05)
  xt: half => terms[half ?? focusG]?.xt ?? null, // a half's xterm itself, live: lib/framewatch.mjs hears it draw
  gpus: () => terms.map(tm => !!tm.gpu), // which of the column's terminals the GPU draws
  screen: half => screenRows(terms[half ?? focusG]?.xt),
  /** The whole buffer, scrollback included — what a row that scrolled off the screen went into. */
  links: async (lineNumber, half) =>
    [termWords(terms[half ?? focusG], lineNumber), await termLinks(terms[half ?? focusG], lineNumber)]
      .flatMap(links => links || [])
      .map(link => ({
        text: link.text,
        href: link.href,
        range: link.range,
      })),
  /** The newest reply's blocks, each with what can be done with it, and one of those pressed by its place in the two. */
  offers: async () =>
    JSON.parse(
      JSON.stringify(
        await Promise.all(replyBlocks().map(async block => ({ ...block, offers: await blockOffers(block).all }))),
      ),
    ),
  offerPress: async (at, which = 0) => {
    const block = replyBlocks()[at];

    return pressOffer((await blockOffers(block).all)[which], block);
  },
  buffer: half => {
    const buffer = terms[half ?? focusG].xt?.buffer.active;
    const out = [];

    for (let index = 0; buffer && index < buffer.length; index++) {
      out.push(buffer.getLine(index)?.translateToString(true) || '');
    }

    return out;
  },
};

/** What a terminal's screen shows, a string a row: the page's own rows where the DOM draws them; drawn on the GPU, none
 *  of its text is in the page, and the rows are the buffer's. */
function screenRows(xt) {
  if (!xt) return [];
  const drawn = [...(xt.element?.querySelectorAll('.xterm-rows > div') ?? [])];
  const buffer = xt.buffer.active;

  const rows = drawn.length
    ? drawn.map(row => row.textContent)
    : Array.from({ length: xt.rows }, (_, row) => buffer.getLine(buffer.viewportY + row)?.translateToString() ?? '');

  return rows.map(row => row.replace(/\s+$/, ''));
}

window.peixDebug = (half = focusG) => {
  const tm = terms[half];
  const body = $(tm.el.tbody);
  const sc = body.querySelector('.xterm-screen');
  const cs = getComputedStyle(body);
  const hundredths = value => Math.round(value * 100) / 100;

  return {
    dpr: devicePixelRatio,
    zoom: prefs.chatZoom,
    cols: tm.xt?.cols,
    rows: tm.xt?.rows,
    propose: tm.fit?.proposeDimensions(),
    body: {
      w: hundredths(body.clientWidth - parseFloat(cs.paddingLeft)),
      h: hundredths(body.clientHeight - parseFloat(cs.paddingTop)),
    },
    screen: sc && { w: hundredths(sc.getBoundingClientRect().width), h: hundredths(sc.getBoundingClientRect().height) },
    ws: tm.ws?.readyState ?? null,
    id: tm.id,
    exited: tm.exited,
    split: splitNow(),
  };
};

// A half as the server's log has it when something goes wrong (page-errors.js, term-heal.js): its last FITS_SAID fits
// among the rest.
const FITS_SAID = 12;

/** A half in a line, for the server's log: its drawer, what its screen waits on, and its last fits (fitNote). */
function termSaid(tm) {
  const xt = tm.xt;
  const queue = xt?._core?._writeBuffer;
  const now = performance.now();

  const fits = (tm.fitLog || [])
    .slice(-FITS_SAID)
    .map(({ t, ev, grid, ...more }) =>
      [`-${Math.round(now - t)}ms`, ev, grid, ...Object.entries(more).map(([name, value]) => `${name}=${value}`)].join(
        ' ',
      ),
    );

  return [
    `half ${tm.g}: ${tm.id ? `drawer ${tm.id} (${tm.kind})` : 'no drawer'}`,
    xt ? `grid ${xt.cols}x${xt.rows}` : 'no xterm',
    `refits ${tm.refits || 0} (${tm.held?.length || 0} held, ${tm.hold ? `a repaint at ${tm.hold.cols}x${tm.hold.rows}` : 'no repaint'} awaited, ${tm.nudges?.size || 0} nudges)`,
    queue &&
      `queue ${queue._writeBuffer.length - queue._bufferOffset} writes, ${queue._pendingData} bytes, parsed ${tm.parsedAt ? `${Math.round(now - tm.parsedAt)} ms ago` : 'never'}`,
    `frames ${tm.still ? 'held' : xt?._core?._renderService?._isPaused ? 'paused' : 'free'}`,
    tm.gpu ? 'on the GPU' : 'as text',
    `socket ${['connecting', 'open', 'closing', 'closed'][tm.ws?.readyState] ?? 'none'}`,
    `fits: ${fits.join(' | ') || 'none'}`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** The column's halves that have had a drawer, a line each. */
const termsSaid = () => terms.filter(tm => tm.xt || tm.id).map(termSaid);

// The size a new drawer is started at. No xterm yet (the first ⌥⌘C after a reload) means no measurement, so
// the last one this browser fitted is the guess — a far better one than a fixed 120×30, which every drawer then
// had to grow out of.
const termSize = () => {
  const xt = curTerm().xt || terms[0].xt;

  return xt ? { cols: xt.cols, rows: xt.rows } : { cols: 120, rows: 30, ...(prefs.termSize || {}) };
};

// A nudge makes whatever runs in a drawer repaint its whole screen: the PTY a row less, then the real size. Only the PTY
// is resized, xterm here is not; the repaint lands over what is on screen. Claude Code paints its screen once and then
// rewrites only the cells that change, so a page must start from the screen it drew. An attach is nudged only when the
// screen it was sent cannot be that one (`snapStands`): saved by xterm (a holder from before 2026-12-19, or the
// fallback: Unicode 6 widths, a sequence cut in half dropped), or at another size than this page's. Ghostty's save at
// the page's size is that screen, cell for cell: the real CLI in the lab (lib/reallab.mjs), 31 changes of its screen in
// each renderer, the save against a page that never left, the same every time (2026-12-19). A nudge there repainted only
// what Claude Code had not drawn yet (an Escape it answers late, a hint run out), which a page that never left does not
// show either. So a switch between drawers of one size sends nothing and holds nothing, and keys typed straight away
// echo at once. ⌘K's clear nudges always (clearTerm): the screen is empty, and whatever runs draws it again.
// Every attach was nudged from 2026-09-20, when it replayed a byte buffer cut mid-stream (blank rules, a status line of
// lone digits), through xterm's snapshot that replaced it (166dac38), to 2026-12-19.
// Two steps, the second once the first is answered: a resize handler that debounces and compares sizes would see the
// same size twice if both arrived together, and repaint nothing. An answer to the row short — REPAINT_BYTES since it
// went, then REPAINT_QUIET_MS with nothing — is the claude having read that size, its repaint being drawn for it, so
// the true size is a change to whatever it compares. With no answer the true size goes NUDGE_GAP_MS after it. The
// second send re-reads the size, in case the layout moved.
// The row-short repaint is never shown (2026-10-11, late afternoon): a chat switched to drew its drawer a row high
// for 150 ms, then dropped it — Claude Code pins its prompt to the bottom of the size it is told. The nudge starts
// once the snapshot is on screen (its first frame, attachTerm), and what the socket brings from then until the true
// size's repaint has come is held (toXt) and written at once, so the xterm parses both repaints together and paints
// the second. That repaint is known as the first was, but not before NUDGE_BACK_MS after the true size went, nor before
// twice the time the first answer took: what comes sooner may be the row short's repaint come late, or a turn's output
// (the real one answers in 6-23 ms). Till it has come, the hold waits as it always did, NUDGE_QUIET_MS with nothing and
// NUDGE_FLOOR_MS at the least, or twice the first answer's time if that is longer (a claude that took 100 ms to answer
// showed its row-short screen when let go at 80), and NUDGE_MAX_MS at most. Keys typed meanwhile echo when it lets go:
// on a fixed 150 ms pause and that wait, 225-306 ms after a chat was switched to (2026-12-19). The attach stays settling
// (settleUntil) SETTLE_MIN_MS past the snapshot all the same, the hold's least length before: WebKit's late scroll event,
// two frames on and more on a busy page, comes after a hold this short (drawer-at-end).
const NUDGE_GAP_MS = 150;
const NUDGE_BACK_MS = 40;
const NUDGE_FLOOR_MS = 80;
const NUDGE_QUIET_MS = 60;
const NUDGE_MAX_MS = 600;
const SETTLE_MIN_MS = 250;
const SETTLE_FRAMES = 4;
const SETTLE_MAX_MS = 2000;

/** The screen an attach was sent is the one drawn, on a grid of its size: Ghostty's save (the server's `exact`), at the
 *  size this page told the PTY. */
const snapStands = tm => {
  const said = tm.snapSaid;
  const told = tm.sent;

  return !!(
    said?.exact &&
    told &&
    said.cols === told.cols &&
    said.rows === told.rows &&
    tm.xt.cols === told.cols &&
    tm.xt.rows === told.rows
  );
};

/** The attach settles SETTLE_MIN_MS past its screen being drawn, and that is told by frames, not by the clock from the
 *  snapshot's coming: WebKit's late scroll event is a frame or two behind, however long a busy page takes to draw one. */
function settleOnceDrawn(tm) {
  const { ws } = tm;

  const after = frames => {
    if (frames) requestAnimationFrame(() => after(frames - 1));
    else if (tm.ws === ws) tm.settleUntil = Math.min(tm.settleUntil, performance.now() + SETTLE_MIN_MS);
  };

  toXt(tm, () => tm.xt.write('', () => after(SETTLE_FRAMES)));
}

function nudgeTerm(tm) {
  if (!tm.xt || tm.ws?.readyState !== 1) return;

  const ws = tm.ws;
  const { cols, rows } = tm.sent || tm.xt; // the size the PTY was told: the grid may be waiting for its repaint (2026-11-05)
  const start = performance.now();

  let got = 0; // bytes since the last size went
  let lastAt = tm.outAt || 0;
  let answeredIn = null; // how long the row short's answer took to come; null while none has
  let back = 0; // when the true size went
  let answerBy = 0; // with that size's answer in, the hold lets go no sooner
  let noneBy = 0; // without it, no sooner either
  let timer = 0;
  let cap = 0;

  const wait = (due, then) => {
    clearTimeout(timer);
    timer = setTimeout(then, Math.max(0, due - performance.now()));
  };

  const stop = () => {
    clearTimeout(timer);
    clearTimeout(cap);
    return tm.nudges.delete(nudge);
  };

  const release = () => {
    if (!stop()) return;
    if (tm.ws === ws) tm.settleUntil = Math.min(tm.settleUntil, start + SETTLE_MIN_MS);
    unhold(tm);
  };

  const sendBack = () => {
    clearTimeout(timer);
    clearTimeout(cap);
    if (tm.ws !== ws || ws.readyState !== 1) return release();
    const size = tm.sent || tm.xt;

    ws.send(JSON.stringify({ t: 'resize', cols: size.cols, rows: size.rows }));
    back = performance.now();
    got = 0;
    answerBy = back + Math.max(NUDGE_BACK_MS, 2 * (answeredIn ?? 0));
    noneBy = back + Math.max(NUDGE_FLOOR_MS, 2 * (answeredIn ?? 0));
    cap = setTimeout(release, NUDGE_MAX_MS);
    wait(Math.max(noneBy, lastAt + NUDGE_QUIET_MS), release);
  };

  const nudge = {
    /** The socket's bytes, as they come (openTermSocket). */
    heard: bytes => {
      const now = performance.now();

      got += bytes;
      lastAt = now;

      if (!back) {
        if (got < REPAINT_BYTES) return;
        answeredIn ??= now - start;
        wait(now + REPAINT_QUIET_MS, sendBack);
      } else if (answeredIn !== null && got >= REPAINT_BYTES) wait(Math.max(answerBy, now + REPAINT_QUIET_MS), release);
      else wait(Math.max(noneBy, now + NUDGE_QUIET_MS), release);
    },
    /** Gone with its drawer (detachTerm): what it held is no screen's now, and is not written. */
    drop: () => {
      if (stop()) tm.refits = Math.max(0, tm.refits - 1);
    },
  };

  tm.refits = (tm.refits || 0) + 1;
  tm.held ||= [];
  (tm.nudges ||= new Set()).add(nudge);
  ws.send(JSON.stringify({ t: 'resize', cols, rows: Math.max(5, rows - 1) }));
  cap = setTimeout(sendBack, NUDGE_GAP_MS);
}

// The drawer is its half's whole body whenever it shows — the transcript hides under it (placeLog).
function showDrawer(tm, on) {
  $(tm.el.term).hidden = !on;
  requestAnimationFrame(() => fitTerm(tm));
}

/** Its xterm emptied for a drawer's screen. What the last one had still to be parsed outlives a reset, and would be drawn
 *  into this one: a second goes behind it, and the screen on its way is written after both. A reset leaves the height of
 *  a row at 0 until the next frame, by which a scroll or a wheel event before that is divided: every draw threw after the
 *  one, the other made arrow keys without end. So it is measured at once. */
function emptyScreen(tm) {
  const { xt } = tm;

  const empty = () => {
    outsRedrawn(xt);
    xt.reset();
    xt._core.viewport?.syncScrollArea?.(true);
  };

  empty();
  if (queueHead(xt)) xt.write('', empty);
}

function attachTerm(tm, term) {
  const again = tm.lost && tm.id === term.id && !!tm.xt; // the same drawer, its server back or still away
  const { goneSince } = tm;

  detachTerm(tm);

  if (heldForNothing(tm)) {
    termHealSay(tm, 'its screen was held for nothing at an attach: let go');
    tm.refits = 0; // what it held was the last drawer's, dropped below
  }

  ensureXterm(tm);
  tm.stale = again; // its last screen stays till the new one is here (openTermSocket)
  if (!again) emptyScreen(tm);
  watchQueue(tm); // a queue that stopped keeps its head through the reset
  gpuAgain(tm); // given up on a while ago: the GPU again, refitted with the rest of the attach
  tm.held = []; // what the last socket had waiting behind a refit is that drawer's

  // The box you opened this chat from gives its keys up; a drawer that comes by itself (the server back, a chat resumed
  // by the fish) takes them from no box you write in.
  tm.openedFrom = state.current && syncedChat === state.current ? null : document.activeElement;

  Object.assign(tm, {
    id: term.id,
    sessionId: term.sessionId,
    cwd: term.cwd,
    kind: term.shell ? 'shell' : 'claude',
    exited: term.exited,
    sent: null,
    lost: false,
    settleUntil: performance.now() + SETTLE_MAX_MS,
  });

  setUnder(tm, underOf.get(term.id) ?? !term.resume); // before the first fit: as it was left, a new one under the header
  drawer.err = null;
  if (again || !keyTrusted) awayFrom(tm, again ? goneSince : Date.now());
  showDrawer(tm, true);
  // its socket once the server is proven (2026-11-27, key.js): never keyless meanwhile, which the server turns away
  const gen = (tm.attachGen = (tm.attachGen || 0) + 1);

  const font = termFontSoon(); // …and the picked font had, so the PTY is told the size of its cells first (2026-12-12)

  if (keyTrusted && !font) openTermSocket(tm, term);
  else {
    Promise.all([keySafe(), font]).then(
      () => tm.attachGen === gen && tm.id === term.id && !tm.ws && openTermSocket(tm, term),
    );
  }
}

function openTermSocket(tm, term) {
  const ws = new WebSocket(keyed(`${location.origin.replace(/^http/, 'ws')}/api/terminals/${term.id}/ws`));

  ws.binaryType = 'arraybuffer';
  tm.ws = ws;

  ws.onopen = () => {
    tm.retry = 0;
    tm.snapped = false;
    tm.snapSaid = null;
    tm.saysSized = false;
    tm.followsLook = false; // until its save says so
    tm.saidLook = null;
    cardsDrop(tm);
    sayLook(tm);
    fitTerm(tm, true);
    aheadTyped(tm);
    const at = document.activeElement;

    if (tm.g === focusG && !placeHolds() && (!boxKeeps(at) || at === tm.openedFrom)) tm.xt.focus();
    readFocusFromScreen(tm);
  };

  ws.onmessage = event => {
    if (tm.ws !== ws) return;

    if (typeof event.data !== 'string') {
      const data = new Uint8Array(event.data);

      tm.outAt = performance.now();

      if (tm.stale) {
        tm.stale = false;
        tm.settleUntil = performance.now() + SETTLE_MAX_MS;
        toXt(tm, () => emptyScreen(tm));
      }

      if (tm.hold && (tm.hold.got += data.length) >= REPAINT_BYTES && !tm.sizeTimer) tm.hold.arm(REPAINT_QUIET_MS); // it is coming: until it stops
      if (tm.refits && heldForNothing(tm)) letGoHeld(tm);
      if (tm.refits) tm.held.push(data);
      else tm.xt.write(data);
      watchQueue(tm);
      for (const nudge of tm.nudges || []) nudge.heard(data.length);

      // the screen as the holder has it is up: as it stands, or the repaint, unseen, behind it
      if (!tm.snapped) {
        tm.snapped = true;
        fitNote(tm, 'snap', { d: tm.snapSaid && `${tm.snapSaid.cols}x${tm.snapSaid.rows}`, stands: snapStands(tm) });
        if (snapStands(tm)) settleOnceDrawn(tm);
        else nudgeTerm(tm);
        tm.gone = false;
        awaySay(tm);
        void typeKept(tm);
      }

      return;
    }

    const message = JSON.parse(event.data);

    // `snap`: the screen that follows, its size and whether it is the one drawn
    if (message.t === 'snap') tm.snapSaid = message;
    else if (message.t === 'cards') cardsHeard(tm, message.cards);
    else if (message.t === 'sized') ptySized(tm, message);
    else if (message.t === 'exit') termEnded(tm, message.code, message.why);
    else if (message.t === 'clear') toXt(tm, () => tm.xt.write('', () => tm.xt.clear())); // after what is already queued, or it repaints over the clear (see termhold)
  };

  // The socket dropped with the drawer still running — a server restart, a holder adopted again — or never opened:
  // the drawer is `lost`, and the open chat is synced again a moment later, which attaches anew (2026-10-03: the
  // last screen stayed up, every key went nowhere, and only a reload brought it back). Backing off to 5 s while the
  // server is down; an exit or another chat ends it (attachTerm and detachTerm clear `lost`).
  ws.onclose = () => {
    if (tm.ws !== ws) return;
    tm.ws = null;
    dropHold(tm);
    if (tm.exited !== null || !tm.id) return;
    doubtServer(); // whatever answers next on the port proves itself before the key goes to it
    tm.lost = true;
    awayFrom(tm);
    tm.retry = (tm.retry || 0) + 1;
    clearTimeout(tm.retryTimer);

    tm.retryTimer = setTimeout(
      () => {
        const session = state.sessions.get(state.current);

        if (tm.lost && session) syncTerm(session);
      },
      Math.min(5000, 250 * 2 ** tm.retry),
    );
  };
}

function detachTerm(tm) {
  dropHold(tm);
  cardsDrop(tm);
  laidClear(tm);
  for (const nudge of tm.nudges || []) nudge.drop();
  tm.still?.go(); // what it held drawn, before another drawer's screen
  clearTimeout(tm.sizeTimer);
  tm.sizeTimer = 0;
  const ws = tm.ws;

  tm.ws = null;

  if (ws) {
    ws.onclose = null;
    ws.close();
  }

  clearTimeout(tm.retryTimer);

  Object.assign(tm, {
    id: null,
    sessionId: null,
    cwd: null,
    kind: null,
    exited: null,
    sent: null,
    lost: false,
    gone: false,
    settleUntil: 0,
  });
}

/** A claude that failed as it started: the code, and what it had printed. */
const endedSays = (code, why, when = 'as it started') =>
  `Claude ended ${when}, exit ${code}${why ? ', saying' : ', and said nothing'}`;

const endedHtml = (code, why, when) =>
  `<p>${endedSays(code, why, when)}${why ? ':' : '.'}</p>${why ? `<pre class="endsaid">${esc(why)}</pre>` : ''}`;

/** The same of a chat whose drawer did, until its next one (the server forgets it with the drawer, in minutes): null. */
const endedOf = session => (session?.terminal?.exited && session.terminal.why != null ? session.terminal : null);

// The process ended: the drawer goes and the transcript is the pane again (a stale chat now — the resume bar shows,
// and waits for its button: the claude was ended, here or by itself, not left).
// A new chat that died before it registered says so where its transcript would be, and one that failed as it started, new
// or resumed, says what it had printed (`why`, the server's: the screen it was on goes with the drawer).
function termEnded(tm, code, why = null) {
  const wasNew = !tm.sessionId && !state.current;
  const { id } = tm;
  const its = tm.kind === 'claude' && tm.sessionId !== state.current && state.sessions.get(tm.sessionId); // a part's, beside the open chat

  if (!its) dropKept();
  sayLeft(tm.id, tm.kind === 'shell', true);
  focusView.delete(tm.sessionId); // the view was that process's, not the chat's
  underOf.delete(tm.id);
  detachTerm(tm);
  awaySay(tm);
  showDrawer(tm, false);

  if (wasNew) {
    $('#log').innerHTML =
      `<div class="empty">${why === null ? `It ended (exit ${code}) before a chat began.` : endedHtml(code, why, 'before a chat began')}</div>`;
  }

  const session = state.sessions.get(state.current);

  if (its?.terminal?.id === id) {
    its.terminal = { ...its.terminal, exited: code, why };
    syncTerm(session);
  } else if (session) {
    if (session.terminal?.id === id) session.terminal = { ...session.terminal, exited: code, why }; // the stream's a moment later
    if (why !== null) logEmptySay($('#log'));
    renderTabs(session);
    renderHead(session);
  }
}
