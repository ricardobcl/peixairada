// ---- a chat that waits on somebody (2026-12-23, server/waits.mjs) -------------------------------------------------------
// The line at the chat's foot: on whom it waits, what wakes it, your words for then, and its switch. It stands through a
// turn too (the server says `busy`), so a drawer above it is not resized at every reply.

/** What the line says after whom it waits on. */
function waitWords(wait) {
  const moves = wait.of === 1 ? `${esc(wait.pr)} moves` : `any of its ${wait.of} PRs moves`;

  if (wait.looking) return 'Looking again now';
  if (!wait.sw) return 'You’ll have to ask';
  if (wait.asks) return 'It asks you something first';
  if (wait.hold) return `Won’t look by itself: ${esc(wait.hold)}`;
  if (wait.due) return 'It moved. Looks in a moment';
  if (wait.busy) return `Then looks again when ${moves}`;
  return `Looks again when ${moves}`;
}

/** How its last look went, when nothing came of it: the foot's and the card's. */
const lookedSaid = wait =>
  wait?.looked && !wait.looking
    ? `looked ${new Date(wait.looked.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, nothing new`
    : '';

function renderWait(session) {
  if (session && session.id !== state.current) return;
  const box = $('#waitline');
  const wait = session?.wait;

  if (
    box.dataset.id === session?.id &&
    box.contains(document.activeElement) &&
    document.activeElement.id === 'waitWords'
  ) {
    return; // your words, being written
  }

  box.hidden = !wait;
  box.dataset.id = session?.id || '';
  if (!wait) return;
  const words = wait.words || state.config.auto.looks.words;
  const looked = lookedSaid(wait);

  setHtml(
    box,
    `<span class="t" role="status"><b>Waits on ${esc(wait.on)}</b><span title="${esc(wait.looked?.why || '')}">${waitWords(wait)}${looked ? ` · ${esc(looked)}` : ''}</span></span>
      ${wait.sw ? `<label class="wsay" title="What the board types into this chat then. Empty: the words in Settings › Loops"><span class="vh">What it’s told then</span><span class="wv" data-v="${esc(words)}"><input type="text" id="waitWords" maxlength="400" spellcheck="false" autocomplete="off" value="${esc(words)}"></span></label>` : ''}
      <input type="checkbox" class="sw" role="switch" id="waitSw"${wait.sw ? ' checked' : ''} aria-label="Look again by itself" title="${wait.sw ? 'It looks again by itself: one turn of Claude’s each time' : 'It stays as it is till you ask'}">`,
  );
}

async function setWaits(body, el) {
  const session = state.sessions.get(state.current);

  if (!session) return;

  try {
    const { wait } = await api('POST', `/api/sessions/${session.id}/wait`, body);

    session.wait = wait;
  } catch (error) {
    note(el, error.message, true);
  }

  $('#waitline')._drawn = null; // as it is now, whatever was pressed
  renderWait(state.sessions.get(state.current));
}

$('#waitline').addEventListener('change', event => {
  if (event.target.id === 'waitSw') setWaits({ on: event.target.checked }, event.target);
});

$('#waitline').addEventListener('input', event => {
  if (event.target.id === 'waitWords') event.target.parentElement.dataset.v = event.target.value; // as wide as what it says
});

$('#waitline').addEventListener('keydown', event => {
  if (event.target.id !== 'waitWords' || !['Enter', 'Escape'].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();

  if (event.key === 'Escape') event.target.value = event.target.defaultValue;
  event.target.blur();
});

$('#waitline').addEventListener('focusout', event => {
  const input = event.target;

  if (input.id !== 'waitWords') return;
  if (input.value.trim() !== input.defaultValue) setWaits({ words: input.value }, input);
  else renderWait(state.sessions.get(state.current));
});

/** A card whose chat looked and found nothing: a word in the row its PR's move would have, and no more. */
function lookedHtml(session) {
  const said = session.done ? '' : lookedSaid(session.wait);

  return said
    ? `<div class="state prlook" title="${esc(session.wait.looked.why)}"><span class="q">${esc(said)}</span></div>`
    : '';
}
