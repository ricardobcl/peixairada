// What the board tracks of your usage (2026-12-01): Settings › Usage, each kind off until you turn it on. The server's
// setting (`tracking` in the state file), so every page and the app agree; a chat's name and its project (a switch
// each, 2026-12-01) are off with the tokens. Turned off, a kind keeps nothing more and what it kept is deleted
// (2026-12-01); Forget… deletes all of it. A reply's folder gone, its model back: five switches (2026-12-01).
const TRACK = {
  usage: '#trackUsage',
  tokens: '#trackTokens',
  names: '#trackNames',
  projects: '#trackProjects',
  model: '#trackModel',
  uses: '#trackUses',
};

const TRACK_SUB = ['names', 'projects', 'model'];

// `asks`: the switches' saves made, `out` those not answered yet, `crossed` whether two were out at once (2026-12-01:
// two switches clicked one after the other, the first's answer — the server before the second — turned the second back
// off on the page). Crossed, the server is asked once the last is answered: it may have taken them in either order.
// `sure`: the switch whose turning off waits on a yes (2026-12-01), `looks` the counts asked for it.
const track = { kept: null, asks: 0, out: 0, crossed: false, sure: null, looks: 0, db: null };

const keptMany = (count, one, more) => `${count.toLocaleString()} ${count === 1 ? one : more}`;
const chatsOf = (count, what) => `${count.toLocaleString()} ${count === 1 ? `chat's ${what}` : `chats' ${what}s`}`;

/** What turning a switch off would delete, in words; '' when it kept nothing (2026-12-01). The tokens take every
 *  reply's model and chat's name and project with them. */
function offLoses(kind, kept) {
  if (!kept) return 'what it kept';
  if (kind === 'usage') return kept.points ? keptMany(kept.points, 'usage point', 'usage points') : '';
  if (kind === 'uses') return kept.uses ? keptMany(kept.uses, 'press counted', 'presses counted') : '';
  if (kind === 'names') return kept.names ? chatsOf(kept.names, 'name') : '';
  if (kind === 'projects') return kept.projects ? chatsOf(kept.projects, 'project') : '';
  if (kind === 'model') return kept.models ? `the model of ${keptMany(kept.models, 'reply', 'replies')}` : '';
  if (!kept.replies && !kept.chats) return '';

  const chats = [kept.names && 'names', kept.projects && 'projects'].filter(Boolean).join(' and ');

  return `the token counts${kept.models ? ' and models' : ''} of ${keptMany(kept.replies, 'reply', 'replies')}${chats ? `, with ${kept.chats.toLocaleString()} ${kept.chats === 1 ? "chat's" : "chats'"} ${chats}` : ''}`;
}

/** The yes asked under a switch's row, or put away (`null`). */
function trackSure(kind, say = '') {
  const sure = $('#trackSure');

  track.sure = kind;
  sure.hidden = !kind;
  if (!kind) return;
  $(TRACK[kind]).closest('.srow').append(sure); // in its row, as Forget…'s
  $('#trackSureSay').textContent = `Turning it off deletes ${say}.`;
  $('#trackNo').focus();
}

/** A switch turned off asks first when it kept something (2026-12-01): held on, the counts asked of the server — they
 *  grow while the transcripts are read —, then the row's yes; nothing kept, off at once. */
async function trackOff(kind) {
  const look = ++track.looks;
  let kept = null;

  $(TRACK[kind]).checked = true;

  try {
    kept = (await api('GET', '/api/tracking')).kept;
    track.kept = kept;
  } catch {
    // unknown: asked all the same
  }

  if (look !== track.looks) return; // another switch clicked since
  showTracking(); // the Kept row's counts as fresh as the question's
  const say = offLoses(kind, kept);

  if (say) trackSure(kind, say);
  else {
    trackSure(null);
    setTrack(kind, false);
  }
}

function showTracking() {
  const on = state.tracking || {};

  for (const [kind, sel] of Object.entries(TRACK)) $(sel).checked = !!on[kind];

  for (const kind of TRACK_SUB) {
    const box = $(TRACK[kind]);
    const say = box.closest('.srow').querySelector('small');

    box.closest('.srow').classList.toggle('off', !on.tokens);
    box.disabled = !on.tokens;
    say.textContent = on.tokens ? say.dataset.d : say.dataset.off;
  }

  // with the plan not asked for there is nothing to keep of it, nor how often
  $('#planOn').checked = !!state.planOn;

  for (const box of [$('#trackUsage'), $('#usagePoll')]) {
    box.disabled = !state.planOn;
    box.closest('.srow').classList.toggle('off', !state.planOn);
  }

  $('#usesShow').hidden = !on.uses;
  if (!on.uses) $('#usesList').hidden = true;
  if (track.sure && !on[track.sure]) trackSure(null); // off already, from another page
  $('#usagePoll').value = String(state.usagePoll || 2);
  // under the plan usage (2026-12-01), never off with it: it paces the status bar's limits too, kept or not
  const pollSay = $('#usagePoll').closest('.srow').querySelector('small');

  pollSay.textContent = on.usage && state.planOn ? pollSay.dataset.on : pollSay.dataset.d;
  // where it is kept (2026-12-01): its folder, a link as a path is on the board — the editor opens it
  const dir = $('#dbDir');

  if (track.db) {
    dir.textContent = track.db.shown;
    dir.href = fileUrl(track.db.dir);
    dir.title = `Opens the folder in ${editor().name}: ${track.db.file}`;
  }

  const kept = track.kept;

  $('#keptWord').textContent = !kept
    ? '…'
    : kept.points + kept.replies + kept.chats + kept.uses
      ? `${keptMany(kept.points, 'usage point', 'usage points')} · ${keptMany(kept.replies, 'reply', 'replies')} · ${keptMany(kept.chats, 'chat', 'chats')}${kept.uses ? ` · ${keptMany(kept.uses, 'press', 'presses')}` : ''}`
      : 'Nothing kept';
}

/** What changed for what shows it: the cards' counts and the panel. A kind turned off, or Forget… (`forgot`), deleted
 *  on the server what this page may still hold (2026-12-02): dropped here too, and both asked for again — the usage
 *  answers from the server's memory, its points from the database. */
function trackingMoved(before = state.tracking, forgot = false) {
  const off = Object.keys(before || {}).some(kind => before[kind] === true && state.tracking?.[kind] !== true);

  if (forgot || off) usageDropped();
  loadTokens();
  if (forgot || off) loadUsage();
  if (state.snapshots) renderBar();
}

async function loadTracking() {
  try {
    const data = await api('GET', '/api/tracking');

    state.tracking = data.tracking;
    planNews(data.plan === true);
    state.usagePoll = data.poll || state.usagePoll;
    track.kept = data.kept;
    track.db = data.db || track.db;
  } catch {
    // the switches as the stream last said
  }

  showTracking();
}

async function setTrack(kind, on) {
  const was = !!state.tracking?.[kind];
  const before = { ...state.tracking };
  const ask = ++track.asks;

  // the tokens off take their details with them (2026-12-01), as the server does: unticked at the click — and, the
  // save refused, ticked back as they were (greyed meanwhile, so no click of theirs to keep)
  const takes =
    kind === 'tokens' && !on ? Object.fromEntries(TRACK_SUB.map(sub => [sub, !!state.tracking?.[sub]])) : {};

  state.tracking = {
    ...state.tracking,
    [kind]: on,
    ...Object.fromEntries(Object.keys(takes).map(sub => [sub, false])),
  };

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
    state.tracking = { ...state.tracking, [kind]: was, ...takes }; // this one back as it was, the others as they are
    note($(TRACK[kind]), `Could not save the switch: ${error.message}`, true);
  } finally {
    track.out--;
  }

  if (!track.out && track.crossed) {
    track.crossed = false;
    await loadTracking();
  }

  showTracking();
  trackingMoved(before);
}

for (const [kind, sel] of Object.entries(TRACK)) {
  $(sel).addEventListener('change', event => {
    if (event.target.checked) {
      if (track.sure === kind) trackSure(null);
      track.looks++; // an off still asking for its counts drops its answer
      setTrack(kind, true);
    } else trackOff(kind);
  });
}

$('#trackNo').onclick = () => {
  const kind = track.sure;

  trackSure(null);
  if (kind) $(TRACK[kind]).focus();
};

$('#trackYes').onclick = () => {
  const kind = track.sure;

  trackSure(null);
  if (!kind) return;
  $(TRACK[kind]).focus();
  setTrack(kind, false);
};

$('#settings').addEventListener('close', () => trackSure(null));

$('#dbDir').addEventListener('click', async event => {
  event.preventDefault();
  if (!track.db) await loadTracking(); // clicked before the pane heard where: asked now
  if (track.db) openExternal(fileUrl(track.db.dir));
  else note($('#dbDir'), 'Could not ask the board where it keeps it', true);
});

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
  trackingMoved(state.tracking, true);
};

/** Whether the plan's usage is asked for (2026-12-31), as the server says: switched off, its numbers leave the page. */
function planNews(on) {
  const was = state.planOn;

  state.planOn = on;
  if (state.config?.loopRules) lrDraw(); // the line the loops hold at is of it
  if (was === null || was === on) return; // the page asked as it loaded
  if (on) return void loadUsage();
  Object.assign(usage, { data: null, err: '', retryAt: null, off: true });
  renderBar();
}

/** Your yes, or its end: from Settings, and from the first run's question. */
async function planSet(on) {
  planNews((await api('PUT', '/api/tracking', { plan: on })).plan);
  showTracking();
}

$('#planOn').addEventListener('change', async event => {
  try {
    await planSet(event.target.checked);
  } catch (error) {
    showTracking();
    note($('#planOn'), `Could not save it: ${error.message}`, true);
  }
});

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
