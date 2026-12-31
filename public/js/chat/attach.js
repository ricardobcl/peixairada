// ---- attachments: files dropped on the board, images pasted --------------------------------
// What claude wants is a path: an @-mention (`@dir/file`, a space escaped as `\ ` — how the CLI itself writes
// one) typed into the drawer's prompt. In the Mac app the shell sees the
// pasteboard and calls peixDrop with the real paths (WebKit never sees the drag); a plain browser only gets the
// bytes, so the page uploads them (PUT /api/attach) and gets a path back. Images pasted with ⌘V: in the app
// the drawer's claude reads the Mac clipboard itself on ⌃V (verified: `[Image #1]` on the prompt line), so
// that key is sent for it; in a browser elsewhere the clipboard is that machine's, so the image is uploaded.
const atMention = path => `@${path.replace(/ /g, '\\ ')}`;
const shellWord = path => `'${path.replace(/'/g, `'\\''`)}'`;
/** A word as a shell reads it: as it is when nothing in it is the shell's, else quoted (2026-11-06: a branch's name). */
const shArg = path => (/^[\w./@%+=:,-]+$/.test(path) ? path : shellWord(path));

function attachPaths(paths) {
  if (!paths.length) return false;

  // a name with a control character in it would be keys, not a name (2026-11-06): refused whole, said where the drop went
  if (paths.some(path => hasCtl(String(path)))) {
    note($('#shead'), 'Not typed: a dropped file\u2019s name has a control character or a bidi mark in it', true);
    return false;
  }

  const text = `${paths.map(atMention).join(' ')} `;
  const session = state.sessions.get(state.current);

  // the drawer in the half with the keys, else the claude one: a zsh holder carries the chat's id too, and a drop
  // on the zsh tab typed an @-mention into the shell (2026-10-03) — a shell gets the path quoted as a shell word
  // …and the drawer of a goal's part, beside the main chat, takes what is dropped while it has the keys
  const live = terms.filter(
    term =>
      term.id &&
      term.xt &&
      term.exited === null &&
      (term.sessionId === state.current ||
        (term.g === focusG && partOfGoal(term.sessionId)?.goal.chat === state.current)),
  );

  const tm = live.find(term => term.g === focusG) || live.find(term => term.kind === 'claude') || live[0];

  if (tm) {
    focusGroup(tm.g);
    termSend(tm, tm.kind === 'shell' ? overBlank(tm, `${paths.map(shellWord).join(' ')} `) : text);
    tm.xt.focus();
    return true;
  }

  note(
    $('#shead'),
    !session
      ? 'Pick a chat first, then drop the file'
      : session.alive
        ? `Nowhere to put it: ${takeable(session) ? 'take it over' : attachable(session) ? 'attach it' : 'open its Claude'} here (⌥⌘C) first, then drop again`
        : resumable(session)
          ? 'Nowhere to put it: resume the chat first, then drop again'
          : 'Nowhere to put it on this chat',
    true,
  );

  return false;
}

async function uploadFiles(files) {
  const paths = [];

  await keySafe();

  for (const file of files) {
    try {
      const response = await askServer(
        `/api/attach?session=${encodeURIComponent(state.current || 'new')}&name=${encodeURIComponent(file.name || 'pasted.png')}`,
        { method: 'PUT', body: file, headers: keyHeaders() },
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) throw new Error(whyNot(response, data));
      paths.push(data.path);
    } catch (error) {
      note($('#shead'), `Could not save ${file.name || 'the file'}: ${error.message}`, true);
    }
  }

  return paths;
}

const setDropping = on => $('#chat').classList.toggle('dropping', on);
const hasFiles = event => [...(event.dataTransfer?.types || [])].includes('Files');

document.addEventListener('dragover', event => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  setDropping(true);
});

document.addEventListener('dragleave', event => {
  if (hasFiles(event) && !event.relatedTarget) setDropping(false);
});

document.addEventListener('drop', async event => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  setDropping(false);
  attachPaths(await uploadFiles([...event.dataTransfer.files]));
});

window.peixDrop = paths => {
  const list = Array.isArray(paths) ? paths : [];

  return chatTakesDrop(list) || attachPaths(list);
}; // the Mac app, with real paths — the chat's panel's when it has the keys (room.js)

// A notification answered where it shows (the app's, 2026-10-12): Done is the card's ✓ (offered only where the card
// offers it), a reply is typed into the chat's Claude in its drawer here — over the page's own socket to it when the
// chat is open, else one opened for the reply and closed after it, which sends no size, so the drawer is not resized.
// A chat muted, or back (2026-11-02): the server's word, for every page and poster, shown at once and taken back if refused.
function setMuted(id, on) {
  const show = muted => {
    const session = state.sessions.get(id);

    if (!session) return;
    session.muted = muted;
    renderBoard();
    if (id === state.current) renderHead(session);
  };

  show(on);

  api('POST', `/api/sessions/${id}/mute`, { on }).catch(error => {
    show(!on);
    note($('#shead'), `Could not ${on ? 'mute' : 'unmute'} it: ${error.message}`, true);
  });
}

window.peixMute = id => setMuted(id, true); // the banner's *Mute this chat*

window.peixDone = id =>
  withEnds(id, found => {
    const session = state.sessions.get(id);

    if (!session || session.done || !canTick(session)) return;
    if (watchEnds(session, found) && !armedOn(id)) openSession(id, { locate: true });
    if (tickGate(id, $('#shead'), found)) tickNow(id, true, $('#shead'));
  }); // one whose Done would end something: shown, and asked once more

// A banner's reply is for the turn it was about (2026-11-27, the external audit's lead 5): `at` is its alert's time, and a
// chat that has moved on since — a word of yours, another reply — or that is asking takes none, nor does one with a
// draft of yours in its prompt, which would go with it. Refused, it says so, with the words you wrote, which are nowhere
// else: a banner of its own with the app behind (`unsent`), a note on the board. Its Yes (2026-12-24) is held to the same,
// and goes by the road the foot's does, so a chat that runs nowhere is resumed for it. A page still loading (an update,
// the app just opened) waits for its chats first; one that is not there at all, the shell says it (Notifications.swift).
async function bannerSays(id, at, send, text = '') {
  const until = Date.now() + 20_000;

  while (!state.snapshots && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 200));
  const session = state.sessions.get(id);
  const since = time => time && at && String(time) > String(at);

  const no = !session
    ? state.snapshots
      ? 'it is not on the board'
      : 'the board was still loading'
    : asking(session)
      ? ASKS_FIRST
      : since(session.lastUserAt) || since(session.lastReplyAt)
        ? 'the chat has moved on since that banner — read it first'
        : await send(session);

  if (!no) return true;
  const said = `${no}${text && `. You wrote: “${text}”`}`;

  note($('#shead'), `Reply not sent${session ? ` to “${session.title}”` : ''}: ${said}`, true);

  if (inApp) {
    post({
      type: 'alert',
      kind: 'unsent',
      heading: ['Reply not sent', session && projSaid(session)].filter(Boolean).join(' · '),
      project: session ? projSaid(session) : '',
      title: session?.title || '',
      snippet: said,
      sessionId: id,
    });
  }

  return false;
}

window.peixReply = (id, text, at) =>
  bannerSays(id, at, session => drawerType(session, text, true, { empty: true }), text);

window.peixYes = (id, at) =>
  bannerSays(id, at, async session => {
    try {
      await api('POST', `/api/sessions/${id}/say`, { text: 'yes', at: session.lastReplyAt, by: 'banner' });
      return '';
    } catch (error) {
      return error.message.replace(/^not sent: /, '');
    }
  });

/** Words typed into the chat's Claude in its drawer here, as you would type them — newlines as Claude Code's own
 *  (ESC CR), then ⏎ when `send` (unsent: there for you to read and send): over the page's own socket to it when it is
 *  attached, else one opened for the words and closed after them, which sends no size, so the drawer is not resized.
 *  Never while it asks, nor, `empty`, over words of yours in its prompt; unsent, apart from them (typeIn). Null once typed,
 *  else why not.
 * @param {{ empty?: boolean, apart?: boolean }} [options] */
async function drawerType(session, text, send, options = { apart: !send }) {
  const drawerTerm = drawerOf(session);
  const body = forClaude(text);

  if (!drawerTerm) return 'it has no drawer here';
  if (!body) return 'there are no words to type';
  if (asking(session)) return ASKS_FIRST;
  const tm = claudeTm(session);

  if (tm) return typeIn(tm.ws, body, send, options);
  await keySafe();
  const ws = new WebSocket(keyed(`${location.origin.replace(/^http/, 'ws')}/api/terminals/${drawerTerm.id}/ws`));

  return new Promise(res => {
    ws.onopen = async () => {
      const no = await typeIn(ws, body, send, options);

      setTimeout(() => ws.close(), 200);
      res(no);
    };

    ws.onerror = () => res('its drawer did not answer');
  });
}
