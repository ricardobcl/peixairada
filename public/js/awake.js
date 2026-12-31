// ---- keeping the Mac awake (2026-10-08) ----------------------------------------------------------------------------
// One cup on the status bar (renderBar: #sbAwake; 2026-12-14, the proposal's one cup — a cup and the lid's laptop, two
// switches, from 2026-10-09; the header's cup and a row of ··· while the bar could be off, until 2026-10-14): its word
// says which of three holds, and a click opens the three (awakePanel) — sleeps as usual; awake while the board runs,
// idle sleep held off; awake with the lid closed too, the lid's setting, which takes a password and holds whoever set
// it. The lid's implies the other, so they are one choice of three. Muted while the Mac sleeps as usual, and while
// there is nothing for it to hold off (cupMoot); orange while it holds; amber with the lid (red is for a chat asking).
/** The cup with nothing to hold off (2026-10-09): the Mac set never to sleep on its own on the power it draws from now
 *  (pmset's `sleep` 0 — on a charger, as System Settings › Battery › Options has it), or the lid's setting keeping it
 *  from sleeping at all. Then it is muted, on or off — on, it still holds idle sleep off the moment that changes. */
function cupMoot(status) {
  return status.lid ? 'lid' : status.idleSleep === 0 ? 'set' : '';
}

/** Which of the three holds: `lid`, `awake` or `sleep`. */
const awakeNow = status => (status.lid ? 'lid' : status.awake ? 'awake' : 'sleep');

/** The three, each a word for the cup, a name and a line for the panel. */
const AWAKE = {
  sleep: { word: 'sleeps', name: 'Sleeps as usual', say: 'Nothing held off' },
  awake: {
    word: 'awake',
    name: 'Awake while the board runs',
    say: 'Idle sleep held off; the display may still sleep, and closing the lid still sleeps it',
  },
  lid: {
    word: 'awake, lid closed',
    name: 'Awake with the lid closed too',
    say: 'No sleep at all (pmset disablesleep): Touch ID or your password each time; mind the battery and the heat in a bag',
  },
};

/** Why the cup has nothing to hold off, in a sentence, or ''. */
function cupWhy(status) {
  const ac = status.power === 'ac';

  return cupMoot(status) === 'set'
    ? `${ac ? 'On power, this Mac' : 'This Mac'} is set never to sleep on its own${ac ? ' (System Settings › Battery › Options; Energy on a desktop)' : ''}, so there is nothing to hold off now — closing the lid still sleeps it${status.awake ? `; it holds idle sleep off ${ac ? 'on battery' : 'should that change'}` : ''}`
    : '';
}

function cupTip(status) {
  const now = AWAKE[awakeNow(status)];
  const why = cupWhy(status);

  return `${now.name}: ${now.say.charAt(0).toLowerCase()}${now.say.slice(1)}${why ? `. ${why}` : ''} — click for the three choices`;
}

/** The cup's panel: the three, the one that holds checked, and why there is nothing to hold off when there is not. */
function awakePanel() {
  const status = state.awake;
  const now = awakeNow(status);
  const why = cupWhy(status);

  const row = key =>
    `<button type="button" role="radio" class="awr" data-awake="${key}" aria-checked="${key === now}"${state.lidAsking ? ' disabled' : ''}><i aria-hidden="true"></i><span><b>${AWAKE[key].name}</b><small>${esc(AWAKE[key].say)}</small></span></button>`;

  return `<div class="sbpanel awp" role="dialog" aria-label="Keeping this Mac awake" tabindex="-1"><div class="uhd"><span>this Mac</span><span>${state.lidAsking ? 'Touch ID…' : status.power === 'ac' ? 'on power' : status.power === 'battery' ? 'on battery' : ''}</span></div><div role="radiogroup" aria-label="When this Mac sleeps">${['sleep', 'awake', 'lid'].map(row).join('')}</div>${why ? `<p class="awwhy">${esc(why)}.</p>` : ''}</div>`;
}

/** One of the three taken: the lid's setting asked only when it changes, as it takes a password. */
function awakeTo(key, at) {
  const lid = key === 'lid';

  return setAwake({ awake: key !== 'sleep', ...(lid !== !!state.awake.lid ? { lid } : {}) }, at);
}

const awakeOf = data => ({
  awake: !!data.awake,
  lid: !!data.lid,
  idleSleep: data.idleSleep ?? null,
  power: data.power ?? null,
});

const awakeChanged = () => renderBar();

async function setAwake(body, at) {
  if ('lid' in body) {
    state.lidAsking = true;
    awakeChanged();
  }

  try {
    state.awake = awakeOf(await api('PUT', '/api/awake', body));
  } catch (error) {
    if (error.body && 'awake' in error.body) state.awake = awakeOf(error.body);

    if (error.message !== 'cancelled') {
      note(
        at || $('#shead'),
        `Could not ${'lid' in body ? "change the lid's setting" : 'keep the Mac awake'}: ${error.message}`,
        true,
      );
    }
  } finally {
    state.lidAsking = false;
    awakeChanged();
  }
}

// A chat whose claude ended before a first word (2026-11-04: a branch, a new one): no line of it was written, so it has
// no card and nothing to resume. The column does not stay on it: back to the chat a branch copied, else home.
const noneLeft = session => !session.alive && !session.file && !termLive(session) && !onBoard(session);

const leaveEmpty = session => {
  const from = session.links?.find(link => link.k === 'branch' && link.dir === 'in' && state.sessions.has(link.id))?.id;

  if (from) openSession(from);
  else leaveChat();
};

function leaveChat(head = NO_CHAT.head, log = NO_CHAT.log, color = null) {
  const was = state.current;

  state.current = null;
  home.chats = false;
  home.left = null;
  state.entries = [];
  Object.assign(logOf, { id: null, gen: null, upto: null, waiting: false, pending: [] });
  restIn();
  history.replaceState(null, '', location.pathname);
  hidePr();
  syncTerm(null);
  const menu = $('#hmenu');

  if (menu.open) menu.close();
  headBoxShut(); // no chat's header is drawn after this, which would have shut it
  $('#prlist').hidden = true;
  $('#chat').classList.remove('vsc');
  tintChat(color);
  $('#shead').innerHTML = head;
  delete $('#shead').dataset.sid;
  $('#log').innerHTML = log;
  $('#log').scrollTop = 0; // what comes in its place is read from its top, not where the chat was
  drawn.head = drawn.menu = drawn.prs = null;
  postChat(null);
  layoutNotch();
  renderResume(null);
  renderFoot(null);
  draftLine(null);
  if (log === NO_CHAT.log) showHome(); // nothing open: the home (2026-10-10)
  drawSides(); // the rail's place, the properties gone (rail.js)
  if (was !== null) emit('chat:current', null);
}

// A new chat has no session until claude registers; the server ties the two by pid and says so
// over SSE, at which point the pane switches to it. `task` names a launcher of the folder's Taskfile (newChatIn).
// `more` (2026-10-31, a merge): `{prompt, from}` — the handoff you started, and the chats it merges — the server picks
// the new chat's id and says it, so the column opens on it at once. What the server answered once the chat started,
// else nothing (2026-12-10, for the merge's ticks). `up`, for a box that asked and stays open meanwhile: called once the chat
// has started, before the column moves; why it did not is then thrown, the box's to say.
async function newChat(cwd, task = null, more = null, up = null) {
  const words = pick.words; // what the picker was opened with (2026-12-24): the chat's first prompt

  pick.words = '';
  if (words && !task) more = { ...more, prompt: words };
  placeShut(null, 'main'); // a new chat takes the column back from Skills, Loops or a plugin's place
  if (isHidden(cwd)) showProject(cwd); // working in a folder again is the plainest way of saying it belongs on the board

  let started;
  let box = null; // box: the column saying a clone is under way, while it is still on show

  aheadOf();

  try {
    started = await withCheckout(
      `new:${cwd}`,
      () => api('POST', '/api/terminals', { cwd, task, ...more, ...termSize() }),
      clone => {
        const lost = aheadLost(); // a clone takes minutes

        leaveChat(
          `<h2>${noFolder(cwd) ? '' : `<span class="repo">${esc(folderName(cwd))}</span>`}<span class="sep"></span><span class="t">cloning ${esc(clone.ref)}…</span></h2>`,
          `<div class="empty clonebox" data-dir="${esc(clone.dir)}"><b>Cloning ${esc(clone.ref)}</b> into ${esc(homePath(clone.dir))}: the folder is not checked out yet, and the chat starts once it is.<span class="cp"></span><i class="cbar"></i></div>`,
          repoColor(cwd),
        );

        box = $('#log .clonebox');
        if (lost) note($('#shead'), lost.trim(), true);
      },
    );
  } catch (error) {
    error.message += aheadLost();
    // in the column with nothing else in it, never over the transcript of the chat that is open, or behind its drawer
    if (box?.isConnected || (!state.current && !up)) {
      $('#log').innerHTML = `<div class="empty">Could not start a chat: ${esc(error.message)}</div>`;
    } else if (!up) note($('#shead'), `Could not start a chat in ${folderName(cwd)}: ${error.message}`, true);

    if (up) throw error;
    return;
  }

  up?.();

  // cloned while another chat was opened: the new one is on the list, and the open chat keeps its column and its drawer
  if (box && !box.isConnected) {
    note($('#shead'), `Cloned — the new chat in ${folderName(cwd)} is on the list`);
    renderBoard();
    return started;
  }

  leaveChat(
    `<h2>${noFolder(cwd) ? '' : `<span class="repo">${esc(folderName(cwd))}</span>`}<span class="sep"></span><span class="t">${more?.from?.length ? `merged from ${more.from.length} chats` : 'new chat'}${task ? ` · task ${esc(task)}` : ''}${more?.agent ? ` as @${esc(agentShort(more.agent))}` : ''}</span></h2>`,
    '<div class="empty">Say something in the terminal below — the transcript shows up here once Claude has written it.</div>',
    repoColor(cwd),
  );

  if (!inProject({ cwd }, projectStub(prefs.project))) scopeTo(ALL); // so the new chat lands in view (2026-11-04, a filter never takes a value you did not give it)
  savePrefs();
  renderBoard();
  if (ahead) ahead.id = started.terminal.id;
  attachTerm(curTerm(), started.terminal);
  if (ahead && !boxKeeps(document.activeElement) && !placeHolds()) focusTerm(); // the keys till its socket opens
  if (words && task) void extTyped('New chat', started, words, true); // a launcher takes no first prompt
  saidBack(started.back); // a merged chat's folder that was gone
  if (started.sessionId) openSession(started.sessionId); // an id the board picked: no registry to wait on
  return started;
}
