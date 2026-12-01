// What the board tracks of your usage (2026-12-01): Settings › Usage, each kind off until you turn it on. The server's
// setting (`tracking` in the state file), so every page and the app agree; a detail of the tokens is off with them.
// Turned off, a kind keeps nothing more and what it kept is deleted (2026-12-01); Forget… deletes all of it.
const TRACK = {
  usage: '#trackUsage',
  tokens: '#trackTokens',
  names: '#trackNames',
  projects: '#trackProjects',
  model: '#trackModel',
  cwd: '#trackCwd',
};

// a chat's name and its project two switches (2026-12-01; one, `chats`, before)
const TRACK_SUB = {
  names: '#trackNamesRow',
  projects: '#trackProjectsRow',
  model: '#trackModelRow',
  cwd: '#trackCwdRow',
};

// `asks`: the switches' saves made, `out` those not answered yet, `crossed` whether two were out at once (2026-12-01:
// two switches clicked one after the other, the first's answer — the server before the second — turned the second back
// off on the page). Crossed, the server is asked once the last is answered: it may have taken them in either order.
const track = { kept: null, asks: 0, out: 0, crossed: false };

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

  $('#usagePoll').value = String(state.usagePoll || 2);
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
    state.usagePoll = data.poll || state.usagePoll;
    track.kept = data.kept;
  } catch {} // the switches as the stream last said

  showTracking();
}

async function setTrack(kind, on) {
  const was = !!state.tracking?.[kind];
  const ask = ++track.asks;

  state.tracking = { ...state.tracking, [kind]: on };
  showTracking();
  if (track.out++) track.crossed = true;

  try {
    const data = await api('PUT', '/api/tracking', { [kind]: on });

    // only the newest save's answer is the switches as they stand: an older one predates a switch clicked since
    if (ask === track.asks) {
      state.tracking = data.tracking;
      track.kept = data.kept;
    }
  } catch (error) {
    state.tracking = { ...state.tracking, [kind]: was }; // this one back as it was, the others as they are
    note($(TRACK[kind]), `Could not save the switch: ${error.message}`, true);
  } finally {
    track.out--;
  }

  if (!track.out && track.crossed) {
    track.crossed = false;
    await loadTracking();
  }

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

// How often the board asks Claude for the usage (2026-12-01): the server's, as the switches are — its own poll, how long
// an answer is kept for every page, and this page's own asking.
$('#usagePoll').addEventListener('change', async event => {
  const was = state.usagePoll;
  const minutes = Number(event.target.value);

  state.usagePoll = minutes;

  try {
    state.usagePoll = (await api('PUT', '/api/tracking', { poll: minutes })).poll;
  } catch (error) {
    state.usagePoll = was;
    note($('#usagePoll'), `Could not save it: ${error.message}`, true);
  }

  showTracking();
  if (state.snapshots) renderBar();
});
