// ---- a half's terminal that stopped drawing for good, put right (2026-12-19) ----------------------------------------
// A half has one xterm, and every drawer attached there is written into it (attachTerm resets it): one that stops drawing
// for good leaves every chat and zsh in that half blank until the page loads again. So it went on 2026-12-19 in the app,
// a chat resumed: its drawer froze, every drawer switched to after it was blank, the server and the holders sending all
// the while, until the app was restarted. What stopped it was never seen (the app's web view has no inspector, and the
// page told no one: page-errors.js tells the server's log now), but two things in the page stop a half so:
// - xterm parses its writes on a timer of its own, and a throw in a parse or in a write's callback ends that run with the
//   write still at the head of its queue and no timer set: every later write waits behind it, and a reset leaves the
//   queue as it is (xterm 5.5's WriteBuffer). xterm sets its timer as a write is queued, and a timer runs before those
//   set after it for later, so a head still there QUEUE_STUCK_MS after it was seen has had its run, and threw. That xterm
//   goes, a new one takes its place, and the drawer is attached to it again (rebuildTerm): REBUILDS_MAX times a page at
//   most, as one let go keeps its GPU context until it is collected (term-gpu.js).
// - What reaches the screen waits while a refit, a nudge or a repaint is awaited (`refits`, toXt), each taking its own
//   off the count when done. A count with none of them left (no repaint awaited, no nudge, no refit's callback queued),
//   or below 0, holds every byte after it for good (heldForNothing): let go as its last wait would be.
// Each is a line in the server's log, with the column's drawers as they stood (termSaid).
const QUEUE_STUCK_MS = 500;
const REBUILDS_MAX = 3;
let rebuilds = 0;

/** The write xterm parses next, its bytes and its callback (a write parsed since puts another there), or null with none
 *  queued. */
function queueHead(xt) {
  const queue = xt?._core?._writeBuffer;

  if (!(queue?._writeBuffer?.length > queue._bufferOffset)) return null;
  return [queue._writeBuffer[queue._bufferOffset], queue._callbacks[queue._bufferOffset]];
}

/** A look again QUEUE_STUCK_MS after a write was seen queued: the same one at the head is a queue that stopped. */
function watchQueue(tm) {
  const xt = tm.xt;
  const head = !tm.queueWatch && queueHead(xt);

  if (!head) return;

  tm.queueWatch = setTimeout(() => {
    tm.queueWatch = 0;
    const now = queueHead(xt);

    if (tm.xt === xt && now && now[0] === head[0] && now[1] === head[1]) rebuildTerm(tm);
  }, QUEUE_STUCK_MS);
}

/** A half's xterm that stopped parsing, let go: a new one in its place, and the drawer it showed attached to that. */
function rebuildTerm(tm) {
  if (rebuilds >= REBUILDS_MAX) {
    if (rebuilds++ === REBUILDS_MAX) {
      termHealSay(
        tm,
        `its xterm stopped parsing, after ${REBUILDS_MAX} made anew: left as it is till the page loads again`,
      );
    }

    return;
  }

  rebuilds++;
  termHealSay(tm, 'its xterm stopped parsing: a new one, the drawer attached to it again');
  const shown = !!tm.id;

  detachTerm(tm);

  try {
    tm.xt.dispose(); // its element, its renderer and its add-ons with it
  } catch (error) {
    console.warn(`a drawer's stopped xterm, not let go whole: ${error.message}`); // the new one goes in all the same
  }

  Object.assign(tm, {
    xt: null,
    fit: null,
    gpu: null,
    gpuSized: null,
    refits: 0,
    held: [],
    gridDue: null,
    still: null,
    parsedAt: 0,
  });

  const session = shown && state.sessions.get(state.current);

  if (session) syncTerm(session); // attached anew: a new xterm (ensureXterm)
  if (!tm.id) showDrawer(tm, false);
}

/** A count of waits on the screen that nothing is left to end. */
const heldForNothing = tm => tm.refits < 0 || (tm.refits > 0 && !tm.hold && !tm.nudges?.size && !queueHead(tm.xt));

/** …ended as its last wait would be: what it held let through at the grid due, then the fit's own word. */
function letGoHeld(tm) {
  termHealSay(tm, `its screen was held for nothing (refits ${tm.refits}, ${tm.held?.length || 0} held): let go`);
  tm.refits = 1;
  unhold(tm);
  setTimeout(() => fitTerm(tm));
}

/** A half put right, in the server's log. */
const termHealSay = (tm, what) => pageSay('drawer', `half ${tm.g}: ${what}`);
