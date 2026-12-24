// ---- A chat's Slack threads, over whatever it shows (2026-12-24) ---------------------------------------------------------
// The rows under your messages (slack.js) are in the transcript, and a chat that runs in a drawer has its terminal over
// that. The header's mark opens the same threads in a dialog: the one the chat came from unfolded, as its Claude read it,
// and Slack itself a button away. ⌥ goes to Slack at once, and so does the mark while its Claude has read none of them.
const slks = { open: new Set() }; // the threads unfolded in it

/** What a press on the header's mark does, for its tooltip. */
const slackShowPress = session =>
  session.slack.some(thread => thread.at)
    ? `Click: read it here · ⌥: ${slackByApp() ? (inApp ? 'beside the chat' : 'in the browser') : 'in Slack’s app'}`
    : slackPress();

function slackShow(session, alt) {
  const [first] = session.slack;
  const read = session.slack.find(thread => thread.at);

  if (alt || !read) return openExternal(first.url, { s: session });
  const dlg = /** @type {HTMLDialogElement} */ ($('#slksdlg'));

  dlg.dataset.chat = session.id;
  dlg.querySelector('.slksbox').replaceChildren();
  slks.open = new Set([read.key]);
  dlg.showModal();
  repostPane();
  slackShown();
}

const slackShownHtml = thread =>
  `<div class="slk" data-slk="${esc(thread.key)}"><div class="slksbar"><div class="slkhd"></div><button type="button" class="btn" data-slks="go" title="${esc(slackPress())}">Open in Slack</button></div><div class="slkmsgs" hidden></div></div>`;

/** The dialog as things stand, over the same nodes; shut once its chat has no thread to show. */
function slackShown() {
  const dlg = /** @type {HTMLDialogElement} */ ($('#slksdlg'));

  if (!dlg.open) return;
  const session = state.sessions.get(dlg.dataset.chat);
  const threads = (slackOn() && session?.slack) || [];

  if (!threads.length) return dlg.close();
  const list = dlg.querySelector('.slksbox');

  const had = new Map(
    [.../** @type {NodeListOf<HTMLElement>} */ (list.querySelectorAll('.slk'))].map(box => [box.dataset.slk, box]),
  );

  $('#slksT').textContent =
    threads.length > 1 ? 'Its Slack threads' : threads[0].from ? 'The Slack thread it came from' : 'Its Slack thread';

  for (const [key, box] of had) if (!threads.some(thread => thread.key === key)) box.remove();

  for (const [index, thread] of threads.entries()) {
    const box = had.get(thread.key) || html2el(slackShownHtml(thread));

    if (list.children[index] !== box) list.insertBefore(box, list.children[index] || null);

    if (thread.at) slackFill(box, session, thread, slks.open.has(thread.key));
    else {
      setHtml(
        box.querySelector('.slkhd'),
        `<div class="slkrow flat">${ICON.thread}<span class="slkt"><b>${esc(slackWords(thread))}</b><small>Not read by Claude in this chat</small></span></div>`,
      );
    }
  }
}

$('#slksdlg').addEventListener('click', event => {
  const dlg = /** @type {HTMLDialogElement} */ (event.currentTarget);
  const target = /** @type {HTMLElement} */ (event.target);
  const session = state.sessions.get(dlg.dataset.chat);
  const box = /** @type {HTMLElement} */ (target.closest('.slk'));
  const thread = session?.slack?.find(known => known.key === box?.dataset.slk);

  if (target === dlg || target.closest('#slksClose')) return dlg.close();
  const link = target.closest('.slkx a[href]');

  if (link) {
    event.preventDefault();
    dlg.close();
    const href = link.getAttribute('href');

    return GH_PR.test(href) ? showPr(href.match(GH_PR)[0]) : openExternal(href, { s: session });
  }

  if (!thread) return;

  if (target.closest('[data-slks="go"]')) {
    dlg.close();
    return openExternal(thread.url, { s: session });
  }

  if (!target.closest('.slkrow') || !thread.at) return;
  if (!slks.open.delete(thread.key)) slks.open.add(thread.key);
  slackShown();
  if (!event.detail) box.querySelector('.slkrow').focus(); // pressed by a key: the button is a new one
});

$('#slksdlg').addEventListener('close', () => repostPane());
