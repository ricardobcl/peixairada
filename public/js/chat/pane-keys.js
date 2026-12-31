// ---- the keys in a tab the board draws -------------------------------------------------
// The keys go where the active line is: what you open has them, and Esc gives them back to Claude. ⇧⌘C, the timeline and
// the sub-agents lit their pane and left the keyboard in Claude's terminal, so what you typed at the diff went into the
// prompt. Now the tab's own box has the focus (focusTerm): the arrows, space, ⇞ and ⇟ scroll it. A letter is a word to
// Claude all the same — you glanced at the diff and typed on — and goes back to its terminal with the keys, unless Claude
// is asking something, where a letter could be the answer: then the keys go and the letter does not. A plugin's box has
// the focus the same way, and what is pressed inside it is the plugin's; with a page of its over it (pageIn), the page
// has them, as a page on a tab of its own does.
const DRAWN = '#chg, #tv, #agv, #goalv, #goalp:not(.live), .xtab, .fview, .gwait';
const DRAWN_SCROLLS = '.cdiff, .tvl, .agvlog, .agsr, .glbody, .glended, .fvbody';

/** The box in front of a half when the board draws it itself; null for a terminal, the transcript, a page or nothing. */
const drawnIn = group =>
  /** @type {HTMLElement | undefined} */ (
    [...$(GEL[group].body).children].find(el => el.matches(DRAWN) && !(/** @type {HTMLElement} */ (el).hidden))
  ) || null;

/** The keys into that box, unless something in it has them already. False when there is none. */
function focusDrawn(group) {
  const box = drawnIn(group);

  if (!box) return false;
  box.tabIndex = -1; // focusable, and on no way of ⇥'s
  if (box !== document.activeElement && box.contains(document.activeElement)) return true;
  box.focus({ preventScroll: true });
  if (box.matches('.xtab, .fview')) xTabKeys(box);
  return true;
}

/** The keys back to Claude's pane, the chat's tab shown again where another covers it. */
function keysToClaude(session) {
  xPageKeys(null); // a plugin's page's, over its tab
  const half = placeOf(session).indexOf('chat');

  if (half >= 0) focusGroup(half);
  else showChat(session);
  syncTerm(session);
  focusBoard();
  /** @type {HTMLElement | null} */ (document.activeElement)?.blur(); // no terminal there, an ended chat: on nothing
  focusTerm();
}

// What had the keys can go with them in it — a place left, a menu shut — and what you type next was lost, the page's body
// having them (2026-12-26): they go back to the chat's pane.
const TAKES_WORDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
const IN_PANE_KEYS = `.tbody, ${DRAWN}`; // a terminal's, a tab's the board draws

/** The keys to the chat's pane in front, when what had them is gone or was only pressed. Never out of a text box in
 *  sight or a control ⇥ reached, nor under a dialog, a place or Space, which hears keys itself. */
function keysBack() {
  const on = /** @type {HTMLElement} */ (document.activeElement);
  const session = openChat();

  if (!session || prefs.space || placeHolds() || document.querySelector('dialog[open]')) return;
  if (on?.checkVisibility() && (on.matches(`${TAKES_WORDS}, :focus-visible`) || on.closest(IN_PANE_KEYS))) return;
  if (isPaneTab(tabOf(session)) || xp.keys) return; // a page has them: the shell's to say
  focusBoard();
  focusTerm();
}

// a place left, however it was: once what comes instead of it — another place, a key's own tab — is there
hear('place:changed', () => queueMicrotask(keysBack));

// …and every dialog and menu shut (`close` does not bubble)
document.addEventListener('close', () => keysBack(), true);

// A press on a button of the board's leaves the keys in the chat's pane, as a Mac's own buttons do: WebKit took them from
// the terminal for nobody. So does the right button on a card, and the press that only puts a menu away.
document.addEventListener(
  'mousedown',
  event => {
    const target = /** @type {HTMLElement} */ (event.target);
    const on = document.activeElement;

    if (!target.closest || target.closest('dialog, .gbody, #space')) return;
    if (!on?.closest(IN_PANE_KEYS) || (on.matches(TAKES_WORDS) && !on.closest('.tbody'))) return;

    const aside = event.button !== 0 || event.ctrlKey;
    const shut = performance.now() - ($('#ctxm')._shut ?? -Infinity) < 50; // by this press (context-menu.js)

    if (shut || target.closest('button') || (aside && target.closest('.card'))) event.preventDefault();
  },
  true,
);

// What is left is a press on the board's ground. A letter typed after it is for the terminal in front, as one typed at a
// tab the board draws is Claude's; a paste there is the list's (list/paste.js).
document.addEventListener('keydown', event => {
  if (event.key.length !== 1 || event.key === '?' || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.defaultPrevented || event.isComposing || document.activeElement !== document.body) return;
  const tm = curTerm();

  keysBack();
  if (!document.activeElement.closest('.xterm')) return;
  event.preventDefault();
  if (tm.kind !== 'claude' || !asking(state.sessions.get(tm.sessionId))) termSend(tm, event.key); // a goal's part too
});

/** What the box scrolls by for a key, null for one that does not scroll it. */
function drawnScroll(event, box) {
  const page = box.clientHeight * 0.9;

  return (
    {
      ArrowDown: 48,
      ArrowUp: -48,
      PageDown: page,
      PageUp: -page,
      ' ': event.shiftKey ? -page : page,
      Home: -box.scrollHeight,
      End: box.scrollHeight,
    }[event.key] ?? null
  );
}

$('#groups').addEventListener('keydown', event => {
  const target = /** @type {HTMLElement} */ (event.target);
  const box = target.closest?.(DRAWN);
  const session = state.sessions.get(state.current);

  if (!box || !session || event.defaultPrevented || event.metaKey || event.ctrlKey) return;
  if (target.closest('input, textarea, select, [contenteditable]')) return;
  if (target !== box && box.matches('.xtab')) return;

  if (event.key === 'Escape') {
    event.preventDefault();
    return keysToClaude(session);
  }

  if (box.matches('.gwait')) return; // a letter typed at what is coming is no word to Claude

  const scroller = [...box.querySelectorAll(DRAWN_SCROLLS)].find(el => el.clientHeight) || box;
  const by = drawnScroll(event, scroller);

  if (by !== null) {
    if (event.key === ' ' && target !== box) return; // a button's own press
    event.preventDefault();
    return scroller.scrollBy({ top: by });
  }

  const claude = claudeTm(session);

  // ? is the sheet of keys' (launcher.js)
  if (event.key.length !== 1 || event.key === '?' || !claude || placeOf(session).indexOf('chat') < 0) return;
  event.preventDefault();
  keysToClaude(session);
  if (!asking(session)) termSend(claude, event.key);
});
