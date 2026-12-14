// ---- the header's own controls (2026-12-14) ---------------------------------------------------------------------------
// Every action of the open chat lived under ··· from 2026-09-24; since 2026-12-14 a few fixed ones stand in the row,
// between its news and ···, in the same order whatever the chat's state: ✓ Done; and after ···, last, the properties'
// switch, over their column. Borderless icons as ··· is; Done alone carries its word while the row has room. In the app
// the header's bare ground is the title bar (BAR_BARE): each control is a button, so it takes its own press.

/** Why the chat cannot be ticked: at work — a turn, or a question to you — or nothing to tick yet; '' when it can. */
function doneWhy(session) {
  if (session.done || canTick(session)) return '';
  if (asking(session)) return 'Not while it asks you — answer it first';
  if (session.alive && session.status !== 'idle') return 'Not while it is at work — Done would end it mid-turn';
  return 'Nothing to tick yet — it has said nothing';
}

const DONE_ALT = '⌥-click deletes it from the board: its claude ends, the transcript stays';

// ↩: a done chat's slot brings it back
const BACK_GLYPH =
  '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.5 2.5 6.5l3 3"/><path d="M2.5 6.5h6.75a3.5 3.5 0 0 1 0 7H7.5"/></svg>';

/** ✓ Done, or ↩ Bring back on a done chat: the card's tick, in the row. Greyed while the chat is at work, saying why. */
function doneCtl(session) {
  if (session.done) {
    return `<button type="button" class="hctl hdone back" id="doneBtn" title="${esc(`Bring it back — untick it, as the card's ↩ · ${DONE_ALT}`)}">${BACK_GLYPH}${ICON.forget}<span class="hw">Bring back</span></button>`;
  }

  const why = doneWhy(session);
  const ends = why ? '' : watchEnds(session);

  const tip = why
    ? `${why} · ${DONE_ALT}`
    : `${ends ? `Tick it done — it ends its watch: ${ends}, so it asks once more` : 'Tick it done — it comes back on new activity'}; the next chat to do opens · ${DONE_ALT}`;

  return `<button type="button" class="hctl hdone${why ? ' off' : ''}" id="doneBtn"${why ? ' aria-disabled="true"' : ''} title="${esc(tip)}">${ICON.tick}${ICON.forget}<span class="hw">Done</span></button>`;
}

// ---- the properties' switch (2026-12-14; the rail's foot had it, the window's other corner) -------------------------
// Last in the row, beside the column it shows and hides, pressed while it shows. The column gives way to the chat
// under 1280 px, or 1600 px beside a split chat (props.css): pressed is what shows, whatever prefs.gProps says.
const PROPS_ROOM = matchMedia('(min-width: 1280px)');
const PROPS_ROOM_SPLIT = matchMedia('(min-width: 1600px)');

/** Whether the window has room for the column beside the chat, as props.css has it. */
const propsRoom = () => (splitNow() ? PROPS_ROOM_SPLIT : PROPS_ROOM).matches;

/** Whether the open chat's properties show: switched on, room for them, and nothing else in the chat's column. */
const propsShown = () => !!openChat() && !!prefs.gProps && propsRoom() && !skillsOn() && !loopsOn() && !prefs.space;

const PROPS_GLYPH =
  '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M10 2.5v11"/></svg>';

/** The switch: none in Space, which has no properties. */
const propsCtl = () =>
  prefs.space
    ? ''
    : `<button type="button" class="hctl hprops${propsShown() ? ' on' : ''}" id="propsBtn" aria-pressed="${propsShown()}" aria-label="The properties" title="The open chat’s properties — show or hide them">${PROPS_GLYPH}</button>`;

/** The switch as the column stands: its draw asks, and a header drawn before it changed is drawn again. */
function propsSync(session) {
  const button = $('#propsBtn');

  if (button && button.getAttribute('aria-pressed') !== String(propsShown())) {
    drawn.head = null;
    renderHead(session);
  }
}

function propsToggle() {
  prefs.gProps = !propsShown();
  savePrefs();
  drawSides();
}

for (const query of [PROPS_ROOM, PROPS_ROOM_SPLIT]) query.addEventListener('change', () => drawSides()); // room come or gone

/** The controls' presses, bound on every draw of the header as its other buttons' are: they act on the chat as it is. */
function wireHeadCtls(session) {
  const props = $('#propsBtn');

  if (props) props.onclick = propsToggle;

  const done = /** @type {HTMLButtonElement} */ ($('#doneBtn'));

  if (done) {
    done.onclick = event => {
      const cur = state.sessions.get(session.id) || session;

      if (event.altKey) return removeChat(cur.id, done);
      if (cur.done) tickDone(cur.id, false, done);
      else if (doneWhy(cur)) return note(done, doneWhy(cur));
      else tickDone(cur.id, true, done); // the card's own path: the page's copy first, and the next chat opens

      const now = state.sessions.get(session.id);

      if (now && state.current === now.id) renderHead(now); // still open (brought back, or a watch armed): its slot says so
    };
  }
}
