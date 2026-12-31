// ---- a link pasted on the list (2026-12-24) -----------------------------------------------------------------------------
// ⌘V with the keys in no box, on the list or Home: a PR's link or a Slack thread's goes where it belongs — the chat that
// has it, or a new one in its folder — with your words for that kind (Settings › Loops). No dialog: it stands in the
// outbox's line for ten seconds, with Undo and Send now (server/paste.mjs). Anything else pasted there is nothing, as ever.
const PASTE_LINK =
  /^https?:\/\/(?:www\.)?(?:github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]|[\w-]+(?:\.enterprise)?\.slack\.com\/archives\/)\S*$/;

/** Whether a paste now is the list's: nothing that takes words has the keys, and no place, dialog or fish's box is over it. */
function pasteOnList() {
  const at = /** @type {HTMLElement} */ (document.activeElement);

  return (
    !at?.matches?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])') &&
    !document.querySelector('dialog[open]') &&
    !placeOpen() &&
    !fishy.open
  );
}

// WebKit offers ⌘V to a page with no box only when this says so
document.addEventListener('beforepaste', event => {
  if (pasteOnList()) event.preventDefault();
});

document.addEventListener('paste', async event => {
  const text = event.clipboardData?.getData('text/plain').trim() || '';

  if (event.defaultPrevented || !pasteOnList() || !PASTE_LINK.test(text)) return;
  event.preventDefault();

  try {
    const cwd =
      prefs.project === ALL
        ? ''
        : projectStub(prefs.project).cwds?.[0] || (/^c:/.test(prefs.project) ? '' : prefs.project);

    const { desk } = await api('POST', '/api/paste', { text, cwd });

    if (desk) return ppGo(desk); // Claude has it already: there is a review to read, or one being written
    await lpLoad();
  } catch (error) {
    note($('#gbar'), `The link was not sent: ${error.message}`, true);
  }
});
