// ---- keeping the Mac awake (2026-10-08) ----------------------------------------------------------------------------
// Two switches of the status bar's (renderBar: #sbAwake, #sbLid; the header's cup and a row of ··· while the bar could
// be off, until 2026-10-14): a muted cup while the Mac may sleep, the cup in amber saying *awake* while the server
// holds idle sleep off; the lid's setting takes a password, and while it holds — the system's, whoever set it — the
// laptop is amber (red is for a chat asking).
/** The cup with nothing to hold off (2026-10-09): the Mac set never to sleep on its own on the power it draws from now
 *  (pmset's `sleep` 0 — on a charger, as System Settings › Battery › Options has it), or the lid's setting keeping it
 *  from sleeping at all. Then it is muted, on or off — on, it still holds idle sleep off the moment that changes. */
function cupMoot(status) {
  return status.lid ? 'lid' : status.idleSleep === 0 ? 'set' : '';
}

function cupTip(status, more = '') {
  const moot = cupMoot(status);
  const ac = status.power === 'ac';

  if (!moot) {
    return status.awake
      ? 'Keeping this Mac awake while the board runs: idle sleep is held off (the display may still sleep, and closing the lid still sleeps it). Click to let it sleep'
      : `Keep this Mac awake while the board runs — idle sleep held off; the display may still sleep${more}`;
  }

  const why =
    moot === 'lid'
      ? "The lid's setting keeps this Mac from sleeping at all, so there is nothing for this to hold off"
      : `${ac ? 'On power, this Mac' : 'This Mac'} is set never to sleep on its own${ac ? ' (System Settings › Battery › Options; Energy on a desktop)' : ''}, so there is nothing to hold off now — closing the lid still sleeps it`;

  const when = moot === 'lid' ? "once the lid's setting lets go" : ac ? 'on battery' : 'should that change';

  return `${why}. ${status.awake ? `On: it holds idle sleep off ${when}. Click to turn it off` : `Switch it on to hold idle sleep off ${when}`}`;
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
const noneLeft = session => !session.alive && !session.file && !termLive(session) && !visible(session);

const leaveEmpty = session => {
  const from = session.links?.find(link => link.k === 'branch' && link.dir === 'in' && state.sessions.has(link.id))?.id;

  if (from) openSession(from);
  else leaveChat();
};

function leaveChat(head = NO_CHAT.head, log = NO_CHAT.log, color = null) {
  state.current = null;
  home.chats = false;
  home.left = null;
  state.entries = [];
  Object.assign(logOf, { id: null, gen: null, upto: null, waiting: false, pending: [] });
  history.replaceState(null, '', location.pathname);
  hidePr();
  syncTerm(null);
  const menu = $('#hmenu');

  if (menu.open) menu.close();
  $('#prlist').hidden = true;
  $('#chat').classList.remove('vsc');
  tintChat(color);
  $('#shead').innerHTML = head;
  delete $('#shead').dataset.sid;
  $('#log').innerHTML = log;
  drawn.head = drawn.menu = drawn.prs = null;
  postChat(null);
  layoutNotch();
  renderResume(null);
  if (log === NO_CHAT.log) showHome(); // nothing open: the home (2026-10-10)
  drawSides(); // the rail's place, the properties gone (rail.js)
}

// A new chat has no session until claude registers; the server ties the two by pid and says so
// over SSE, at which point the pane switches to it. `task` names a launcher of the folder's Taskfile (newChatIn).
// `more` (2026-10-31, a merge): `{prompt, from}` — the handoff you started, and the chats it merges — the server picks
// the new chat's id and says it, so the column opens on it at once. What the server answered once the chat started,
// else nothing (2026-12-10, for the merge's ticks).
async function newChat(cwd, task = null, more = null) {
  if (skillsOn()) skClose(); // a new chat takes the column back from Skills (2026-12-12)
  if (loopsOn()) lpClose(); // …or Loops
  if (isHidden(cwd)) showProject(cwd); // working in a folder again is the plainest way of saying it belongs on the board

  let started;
  let box = null; // box: the column saying a clone is under way, while it is still on show

  try {
    started = await withCheckout(
      `new:${cwd}`,
      () => api('POST', '/api/terminals', { cwd, task, ...more, ...termSize() }),
      clone => {
        leaveChat(
          `<h2>${noFolder(cwd) ? '' : `<span class="repo">${esc(folderName(cwd))}</span>`}<span class="sep"></span><span class="t">cloning ${esc(clone.ref)}…</span></h2>`,
          `<div class="empty clonebox" data-dir="${esc(clone.dir)}"><b>Cloning ${esc(clone.ref)}</b> into ${esc(homePath(clone.dir))}: the folder is not checked out yet, and the chat starts once it is.<span class="cp"></span><i class="cbar"></i></div>`,
          repoColor(cwd),
        );

        box = $('#log .clonebox');
      },
    );
  } catch (error) {
    if (!box || box.isConnected) {
      $('#log').innerHTML = `<div class="empty">Could not start a chat: ${esc(error.message)}</div>`;
    } else note($('#shead'), `Could not start a chat in ${folderName(cwd)}: ${error.message}`, true);
    return;
  }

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
  attachTerm(curTerm(), started.terminal);
  if (started.sessionId) openSession(started.sessionId); // an id the board picked: no registry to wait on
  return started;
}
