// ---- the words stay until Claude has drawn (2026-12-24) ----------------------------------------------------------
// Resume put its terminal over the transcript at once, and a real claude takes a second or two to draw in it: what you
// were reading went blank, then came back in another shape. The transcript stays over the terminal instead (placeLog)
// until there is a screen to see, and says so meanwhile, with Cancel once it is slow. The terminal is there under it all
// the while, at its size and with the keys, so its fits and holds are as ever and what you type goes in.
const kept = { sid: null, up: 0, seen: 0, timer: 0, tick: 0 }; // the chat, when its terminal came, when that had a screen
const KEPT_ROWS = 3; // rows with something in them: a screen, not a shell's first line
const KEPT_QUIET = 60; // nothing more written for that long: the screen is whole
const KEPT_WHOLE = 400; // …or this long after its first rows, for one that never stops
const KEPT_MOST = 15_000; // a claude that draws nothing is shown as it is

const keepsWords = session => !!session && kept.sid === session.id;

/** The transcript in sight kept over the terminal about to come, asked for with the press. */
function keepWords(session) {
  if (state.current !== session.id || $('#log').hidden || !state.entries.length) return;
  dropKept();
  kept.sid = session.id;
}

/** Let go of: the terminal had something to show, or none is coming. */
function dropKept() {
  if (!kept.sid) return;
  clearTimeout(kept.timer);
  clearTimeout(kept.tick);
  Object.assign(kept, { sid: null, up: 0, seen: 0, timer: 0, tick: 0 });
  document.querySelector('.kwait')?.remove();
}

function showKept() {
  const session = state.sessions.get(kept.sid);
  const log = $('#log');

  dropKept();
  if (!session || state.current !== session.id) return;
  const gone = () => syncTerm(state.sessions.get(state.current) || null);

  if (REDUCED.matches || log.hidden) return gone();

  // the words go as the terminal comes, over it for the time of a blink
  log.parentElement.classList.add('going');

  log
    .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: EASE_OUT, id: 'keptgo' })
    .finished.then(gone, gone);
}

/** The chat's terminal is on: from now it is waited for. Called by placeLog, whatever draws. */
function keptUp(session, half) {
  if (kept.up) return;
  kept.up = Date.now();
  kept.timer = setTimeout(showKept, KEPT_MOST);
  keptSays(session, half);
}

/** Something was parsed into a terminal: a screen in it, and its words are Claude's to say again. */
function keptWrote(tm) {
  if (!kept.up || tm.kind !== 'claude' || tm.id !== state.sessions.get(kept.sid)?.terminal?.id) return;
  const buffer = tm.xt.buffer.active;

  let rows = 0;

  for (let row = 0; row < tm.xt.rows && rows < KEPT_ROWS; row++) {
    if (
      buffer
        .getLine(buffer.viewportY + row)
        ?.translateToString(true)
        .trim()
    ) {
      rows++;
    }
  }

  if (rows < KEPT_ROWS) return;
  kept.seen ||= Date.now();
  clearTimeout(kept.timer);
  kept.timer = setTimeout(showKept, Math.max(0, Math.min(KEPT_QUIET, kept.seen + KEPT_WHOLE - Date.now())));
}

/** What is waited for, over the foot of the words: from WAIT_SAID on, and Cancel from WAIT_CANCEL. */
function keptSays(session, half) {
  const waited = Date.now() - kept.up;

  if (!keepsWords(session)) return;

  if (waited >= WAIT_SAID) {
    const host = $(GEL[half].body);
    const el = document.querySelector('.kwait') || html2el('<div class="kwait" role="status"></div>');

    if (el.parentElement !== host) host.append(el);

    setHtml(
      el,
      `${ICON.claude}<span>Starting Claude…</span>${
        waited >= WAIT_CANCEL
          ? '<span class="mu tnum"></span><button type="button" title="End it, and stay with the words">Cancel</button>'
          : ''
      }`,
    );

    const since = el.querySelector('.tnum');

    if (since) since.textContent = `${Math.floor(waited / 1000)} s`;
  }

  const next =
    waited < WAIT_SAID ? WAIT_SAID : waited < WAIT_CANCEL ? WAIT_CANCEL : 1000 * Math.floor(waited / 1000 + 1);

  kept.tick = setTimeout(() => keptSays(session, half), next - waited + 5);
}

$('#groups').addEventListener('click', event => {
  if (!event.target.closest?.('.kwait button')) return;
  const session = state.sessions.get(kept.sid);
  const id = session?.terminal?.id;

  dropKept();
  if (!id) return;

  api('DELETE', `/api/terminals/${id}`).catch(error => note($('#shead'), `Could not end it: ${error.message}`, true));
});
