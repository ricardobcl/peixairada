// ---- The last word to the thread a chat came from (2026-12-24) ---------------------------------------------------------
// Every PR of the chat's own merged, the foot of its transcript offers one line for the thread, once. *Write it* has a
// small claude write it (the server's slack/lastword.mjs), then it is a draft's box as any other (slack-draft.js): yours
// to edit, sent by two presses or not at all. The header's ··· has the same offer in a dialog, for a chat whose drawer is
// over its transcript. Not offered while its Claude is at work.

/** What a chat's foot has of it: the summary's `slackLast`, or null. */
function lastShown(session) {
  const last = slackOn() && session?.slackLast;

  return last && !(last.state === 'offer' && session.status === 'working') ? last : null;
}

const lastHead = prs => (prs === 1 ? 'Its PR is merged.' : prs ? `Its ${prs} PRs are merged.` : 'Its PRs are merged.');

function lastHtml(last) {
  const button = (act, label) => `<button type="button" class="btn" data-last="${act}">${label}</button>`;
  const row = (words, ...buttons) => `<div class="slkask"><p>${words}</p>${buttons.join('')}</div>`;
  const no = button('no', 'Not this time');

  if (last.state === 'writing') return row('Writing a line for the thread…');
  if (last.state === 'failed') return row(`Not written: ${esc(last.error)}`, button('write', 'Try again'), no);
  if (last.state === 'sent') return draftHtml(last.draft);

  if (last.state === 'written') {
    return `${row('A last word to the thread, if you want one.', no)}${draftHtml(last.draft)}`;
  }

  if (last.maybe) {
    return row(
      'A line to the thread may have gone already: look in Slack first.',
      button('write', 'Write another'),
      no,
    );
  }

  return row(`${lastHead(last.prs)} Tell the thread it came from?`, button('write', 'Write a line'), no);
}

/** The offer drawn in its box, its nodes kept while it says the same. */
function lastDraw(box, last) {
  if (last.draft) slkd.words.set(last.draft, last.text);
  setHtml(box, lastHtml(last));
}

/** …at the foot of the open chat's transcript: before what waits, the presence line and the new-reply pill. */
function lastFoot(log, session) {
  const last = lastShown(session);

  let box = log.querySelector(':scope > .slklast');

  if (!last) return void box?.remove();
  const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const after = log.querySelector(':scope > .peerq, :scope > .presence, :scope > .lognew');

  if (!box) box = html2el('<aside class="slklast" aria-label="A last word to its Slack thread"></aside>');
  if (box.parentNode !== log || box.nextElementSibling !== after) log.insertBefore(box, after);
  lastDraw(box, last);
  draftsDraw();
  if (stick) log.scrollTop = log.scrollHeight;
}

/** …and in the dialog, for the chat it is open on; shut once there is none. */
function lastDialog() {
  const dlg = /** @type {HTMLDialogElement} */ ($('#slkdlg'));
  const box = dlg.open && dlg.querySelector('.slklast');

  if (!box) return;
  const last = lastShown(state.sessions.get(dlg.dataset.chat));

  if (last) lastDraw(box, last);
  else dlg.close();
}

function lastOpen(session) {
  draftDialog(session, html2el('<aside class="slklast"></aside>'));
}

async function lastPress(event) {
  const button = event.target.closest('.slklast [data-last]');

  if (!button) return;
  const session = state.sessions.get(button.closest('dialog')?.dataset.chat || state.current);

  if (!session) return;
  const asked = api('POST', '/api/slack/last', { chat: session.id, do: button.dataset.last });

  button.disabled = true; // the stream says the rest

  try {
    await asked;
  } catch (error) {
    button.disabled = false;
    note(button, `Not done: ${error.message}`, true);
  }
}

for (const at of [$('#log'), $('#slkdlg')]) at.addEventListener('click', lastPress);
