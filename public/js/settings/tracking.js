// What the board tracks of your usage (2026-12-01): Settings › Usage, each kind off until you turn it on. The server's
// setting (`tracking` in the state file), so every page and the app agree; a detail of the tokens is off with them.
// Turned off, nothing more is kept; Forget… deletes what was.
const TRACK = {
  usage: '#trackUsage',
  tokens: '#trackTokens',
  chats: '#trackChats',
  model: '#trackModel',
  cwd: '#trackCwd',
};

const TRACK_SUB = { chats: '#trackChatsRow', model: '#trackModelRow', cwd: '#trackCwdRow' };
const track = { kept: null };

function showTracking() {
  const on = state.tracking || {};

  for (const [kind, sel] of Object.entries(TRACK)) $(sel).checked = !!on[kind];

  for (const [kind, sel] of Object.entries(TRACK_SUB)) {
    const row = $(sel);
    const say = row.querySelector('small');

    row.classList.toggle('off', !on.tokens);
    $(TRACK[kind]).disabled = !on.tokens;
    say.textContent = on.tokens ? say.dataset.d : say.dataset.off;
  }

  const kept = track.kept;
  const many = (count, one, more) => `${count.toLocaleString()} ${count === 1 ? one : more}`;

  $('#keptWord').textContent = !kept
    ? '…'
    : kept.points + kept.replies + kept.chats
      ? `${many(kept.points, 'usage point', 'usage points')} · ${many(kept.replies, 'reply', 'replies')} · ${many(kept.chats, 'chat', 'chats')}`
      : 'Nothing kept';
}

/** What changed for what shows it: the cards' counts and the panel. */
function trackingMoved() {
  loadTokens();
  if (state.snapshots) renderBar();
}

async function loadTracking() {
  try {
    const data = await api('GET', '/api/tracking');

    state.tracking = data.tracking;
    track.kept = data.kept;
  } catch {} // the switches as the stream last said

  showTracking();
}

async function setTrack(kind, on) {
  const was = state.tracking;

  state.tracking = { ...was, [kind]: on };
  showTracking();

  try {
    const data = await api('PUT', '/api/tracking', { [kind]: on });

    state.tracking = data.tracking;
    track.kept = data.kept;
  } catch (error) {
    state.tracking = was;
    note($(TRACK[kind]), `Could not save the switch: ${error.message}`, true);
  } // refused: it shows what the server has

  showTracking();
  trackingMoved();
}

for (const [kind, sel] of Object.entries(TRACK)) {
  $(sel).addEventListener('change', event => setTrack(kind, event.target.checked));
}

const keptSure = on => {
  $('#keptSure').hidden = !on;
  $('#keptForget').setAttribute('aria-expanded', String(on));
};

$('#keptForget').onclick = () => {
  keptSure(true);
  $('#keptNo').focus();
};

$('#keptNo').onclick = () => {
  keptSure(false);
  $('#keptForget').focus();
};

$('#keptYes').onclick = async () => {
  keptSure(false);

  try {
    track.kept = (await api('POST', '/api/tracking/forget', {})).kept;
  } catch (error) {
    note($('#keptForget'), `Could not forget it: ${error.message}`, true);
  }

  showTracking();
  trackingMoved();
};
