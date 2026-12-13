// ---- the board arriving, and a chat rising as it opens (2026-12-12) -----------------------------------------------
// The motion a stylesheet cannot start: <html data-gin> for the first moments of a load, under which the CSS fades the
// rows in turn, the chat rising; and the transcript coming up each time the column is given another chat. Neither
// under reduced motion. Late in the page, where the load's own work is done, so the moments are counted from there.
const arriveMoves = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

if (arriveMoves()) {
  document.documentElement.dataset.gin = '';

  // the last row's delay and its fade, no longer: a card that moves after is the list's to slide; the chat has risen by
  // then, so the window's lights and the pane's pages are placed against it again (they were measured on its way up)
  setTimeout(() => {
    delete document.documentElement.dataset.gin;
    layoutLights();
    repostPane();
  }, 900);
}

hear('chat:opened', id => {
  if (!id || !arriveMoves() || 'gin' in document.documentElement.dataset) return;

  document.getElementById('log').animate(
    [
      { opacity: 0, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', id: 'chat-open' },
  );
});
