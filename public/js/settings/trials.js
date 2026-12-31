// ---- Settings › Experimental (2026-12-31): the parts on trial, off until you turn one on ----------------------------------
// Six are the server's, one word for every page (server/trials.mjs: `state.trials`, `trialOn`); the button on a block and
// the pond are this page's prefs, the Slack cards the setup's, their rows here by their own files. What is off is nowhere:
// no key (TRIAL_KEYS), no button on the rail, no row of a menu, no pane of its own here (`data-trial`).
const TRIAL_BOX = {
  goals: '#trialGoals',
  talk: '#trialTalk',
  pages: '#trialPages',
  lunch: '#trialLunch',
  space: '#trialSpace',
  kinds: '#trialKinds', // the loops with a goal (2026-12-14), on their way out: a row only where there is one
};

/** Space's marks in this page, from before the switches: it is on, or was set otherwise than it comes. */
const spaceUsed = () =>
  prefs.space ||
  Object.keys(PREFS_FIRST).some(
    key => /^sp[A-Z]/.test(key) && JSON.stringify(prefs[key]) !== JSON.stringify(PREFS_FIRST[key]),
  );

function trialsShow() {
  for (const [kind, sel] of Object.entries(TRIAL_BOX)) $(sel).checked = trialOn(kind);

  $(TRIAL_BOX.kinds).closest('.srow').hidden =
    !trialOn('kinds') && !state.config.loops?.some(loop => loop.do === 'goal');

  lrDraw();

  const fish = !!state.config.fish;
  const talk = $(TRIAL_BOX.talk);

  talk.disabled = !fish;
  talk.closest('.srow').classList.toggle('off', !fish);
  talk.closest('.srow').title = fish ? '' : 'The fish has no box: Settings › General has it off';

  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('#settings [data-trial]'))) {
    const off = !trialOn(el.dataset.trial);

    if (el.matches('.spane')) el.classList.toggle('shut', off);
    else el.hidden = off;
  }

  if (!$('#settings').open) return;
  if ($(`#settings .stabs [data-tab="${sset.tab}"]`).hidden) settingsTab('trials');
  else settingsFind();
}

/** What the server says is on: at every snapshot, and as one is switched. */
function trialsNews(trials, whole = false) {
  const was = state.trials;

  state.trials = trials;

  // once a page: what it alone knows of. A page with nothing kept had no use of any
  if (whole && !prefs.trialsTold) {
    prefs.trialsTold = true;
    savePrefs();
    if (!newHere && !trialOn('space') && spaceUsed()) return void trialSet('space', true);
  }

  if (prefs.space && !trialOn('space')) spToggle();
  if (!trialOn('lunch') && $('#lunchd').open) $('#lunchd').close();
  if (!trialOn('pages')) pointLeave();

  if (!trialOn('kinds') && lp.on && !lp.compose) {
    lgBoxAside();
    lpDraw();
  }

  trialsShow();

  if (Object.keys(TRIAL_BOX).every(kind => !!was[kind] === trialOn(kind))) return;
  railBuild();
  lunchBar();
  fishDraw();

  if (!whole) {
    renderBoard();
    const session = state.sessions.get(state.current);

    if (session) renderTabs(session);
    if (session) renderFoot(session);
  }
}

async function trialSet(kind, on) {
  const row = $(TRIAL_BOX[kind]);

  try {
    trialsNews((await api('PUT', '/api/trials', { [kind]: on })).trials);
  } catch (error) {
    trialsNews(state.trials); // as the server has it
    note(row, `Could not save the switch: ${error.message}`, true);
  }
}

for (const [kind, sel] of Object.entries(TRIAL_BOX)) {
  $(sel).addEventListener('change', event => void trialSet(kind, event.target.checked));
}
