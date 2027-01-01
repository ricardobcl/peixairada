// ---- Branch from here: a copy of the chat in a drawer of its own (2026-10-31) --------------------------------------
// A card's menu, the header's ···, the launcher: the server starts `claude --resume <id> --fork-session --session-id
// <new>` in the chat's folder, the new id its own, and the column opens on the copy, its drawer attached; the chat it
// copied goes on as it was, a branch of it listed on it.
async function branchChat(session) {
  if (!session?.file) return note($('#shead'), 'Nothing in it to branch yet', true);
  let result;

  try {
    result = await withCheckout(`branch:${session.id}`, () =>
      api('POST', `/api/sessions/${session.id}/branch`, termSize()),
    );
  } catch (error) {
    return note($('#shead'), `Could not branch it: ${error.message}`, true);
  }

  await openSession(result.sessionId);

  if (state.current === result.sessionId) {
    if (result.back) saidBack(result.back);
    else note($('#shead'), `A branch of “${session.title}” — that one goes on as it was`);
  }
}

const sendPick = () => pickOpen('chatpick', { ask: 'Send to a chat', back: 'launch', why: sendWhy, then: sendOpen });

function hoShow() {
  const dlg = $('#handoff');

  if (!dlg.open) {
    if (inApp) post({ type: 'focus' });
    dlg.showModal();
    repostPane();
  }

  $('#hoText').focus();
}

function sendOpen(session) {
  const why = sendWhy(session);

  if (why) return note($('#shead'), `Not to ${session.title}: ${why}`, true);
  hoFor('send', [session.id]);
  const kept = ho.kept.get(hoKey());

  ho.kept.delete(hoKey());
  $('#hoText').disabled = false;
  $('#hoGo').disabled = false;
  $('#hoTitle').textContent = 'Send to';
  $('#hoChats').innerHTML = hoChat(session);
  const textArea = $('#hoText');

  textArea.value = kept || '';
  textArea.rows = 4;
  textArea.placeholder = 'For its Claude — what you would type in its drawer';
  $('#hoWhere').hidden = true;
  hoSay(`${kept ? 'What you wrote before, which was not sent. ' : ''}${sendSay(session)}`);
  $('#hoKeys').innerHTML = '<kbd>⏎</kbd>send<kbd>⇧⏎</kbd>a new line<kbd>esc</kbd>';
  $('#hoGo').textContent = 'Send';
  hoShow();
}

const hoSay = (text, err = false) => {
  const line = $('#hoSay');

  line.textContent = text;
  line.classList.toggle('err', err);
};

/** A chat's drawer, come up with its Claude ready for words — the registry says idle — or null after `ms`. */
async function drawerReady(id, ms = 20_000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise(resolve => setTimeout(resolve, 150))) {
    const session = state.sessions.get(id);

    if (session && drawerOf(session) && session.alive && session.live?.status === 'idle') return session;
  }

  return null;
}

/** The words sent to the chat: typed into its drawer, or the resume's first prompt. Throws why not. */
async function sendTo(s0, text) {
  const session = state.sessions.get(s0.id) || s0;
  const why = sendWhy(session);

  if (why) throw new Error(`Not sent: ${why}`);

  if (drawerOf(session)) {
    const no = await drawerType(session, text, true, { empty: true });

    if (no) throw new Error(`Not sent: ${no}`);
    return;
  }

  const result = await withCheckout(session.id, () =>
    api('POST', `/api/sessions/${session.id}/terminal`, { ...termSize(), prompt: text }),
  );

  showTerminal(session, result.terminal);
  saidBack(result.back);
  if (result.prompted) return;
  const up = await drawerReady(session.id); // a drawer another ask had started: the words go in once its Claude is up

  if (!up) throw new Error('Its drawer did not come up — not sent');
  const no = await drawerType(up, text, true, { empty: true });

  if (no) throw new Error(`Not sent: ${no}`);
}

/** What the box asks for, done: the box shut once it is, or why not said in it, over your words. You can shut it, or open
 *  it for another chat, while a drawer comes up: it is then no longer this ask's to shut, and a failure is a note, your
 *  words kept for the next time you open it for the same. `ask` gets the words, and `done`, for one that is as good as
 *  done before it ends: the words are where they go, and the box is shut. Whether it was done. */
async function hoAsk(saying, about, ask) {
  const { gen } = ho;
  const key = hoKey();
  const text = $('#hoText').value;
  const mine = () => gen === ho.gen && $('#handoff').open;
  let landed = false;

  const done = () => {
    landed = true;
    if (mine()) $('#handoff').close();
  };

  ho.busy = true;
  $('#hoGo').disabled = true;
  hoSay(saying);

  try {
    await ask(text, done);
    done();
    return true;
  } catch (error) {
    if (mine()) hoSay(error.message, true);
    else {
      if (!landed) ho.kept.set(key, text);

      note(
        $('#handoff').open ? $('#hoTitle') : hoCard(about),
        `${about ? `To “${about.title}”: ` : ''}${error.message}${landed ? '' : ' — your words are back when you open its box again'}`,
        true,
      );
    }

    return false;
  } finally {
    if (gen === ho.gen) {
      ho.busy = false;
      $('#hoGo').disabled = false;
    }
  }
}

const hoCard = session =>
  (session && document.querySelector(`#slist > .card[data-id="${CSS.escape(session.id)}"]`)) || $('#shead');

async function hoGo() {
  if (ho.busy || $('#hoText').disabled) return;
  const text = $('#hoText').value;

  if (!text.trim()) return $('#hoText').focus();

  if (ho.mode === 'merge') {
    const cwd = $('#hoCwd').value;
    const from = ho.ids.slice();

    return hoAsk('Starting it…', null, async (words, done) => {
      await newChat(cwd, null, { prompt: words, from }, done);
      mergedDone(from);
    });
  }

  if (ho.mode === 'fold') {
    const [source, target] = ho.ids.map(id => state.sessions.get(id));

    if (!source || !target) return hoSay('A chat of the two is gone from the board', true);

    return hoAsk(drawerOf(target) ? 'Typing it in…' : 'Opening its drawer…', target, (words, done) =>
      foldGo(source, target, words, done),
    );
  }

  const session = state.sessions.get(ho.ids[0]);

  if (!session) return hoSay('That chat is gone from the board', true);

  const sent = await hoAsk(drawerOf(session) ? 'Sending…' : 'Opening its drawer…', session, words =>
    sendTo(session, words),
  );

  if (sent && !$('#handoff').open) note(hoCard(session), `Sent to ${session.title}`);
}

$('#hoGo').onclick = hoGo;
$('#hoCancel').onclick = () => $('#handoff').close();

$('#hoText').addEventListener('keydown', event => {
  // Send: ⏎ sends, ⇧⏎ a new line
  if (event.key !== 'Enter' || event.isComposing) return;

  if (ho.mode === 'send' ? !event.shiftKey && !event.altKey : cmdHeld(event)) {
    event.preventDefault();
    hoGo();
  }
});

window.peixDragging = on => {
  const room = !!on && $('#room').open && $('#room').contains(document.activeElement);

  $('#room').classList.toggle('dropping', room);
  setDropping(!!on && !room);
}; // the chat's panel with the keys takes the drop (chatTakesDrop)

const pastedFiles = event => [...(event.clipboardData?.files || [])];

onGroup(tm =>
  $(tm.el.tbody).addEventListener(
    'paste',
    event => {
      // capture, so xterm's own paste (the text as it is, a file's name) does not run
      const files = pastedFiles(event);
      const text = files.length ? '' : event.clipboardData?.getData('text/plain') || '';

      if (!files.length && !(text && tm.xt?.element?.contains(event.target))) return; // a box over the terminal has its own
      event.preventDefault();
      event.stopPropagation();
      if (text) tm.xt.paste(pasted(text));
      else if (inApp) termSend(tm, '\x16');
      else uploadFiles(files).then(attachPaths);
    },
    true,
  ),
);
