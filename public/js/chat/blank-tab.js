// ---- a blank tab: ⌘T on a page (2026-10-13) ----------------------------------------------------------------------
/** A blank tab, in front where a new tab goes, the keys in its address; `typed` is what stands in it already. */
function openBlank(session, cut, typed = '') {
  const blank = { n: ++blankSeq, q: typed, sel: 0, on: null };

  boxOpened(true);
  blanks.set(session.id, [...(blanks.get(session.id) || []), blank]);
  openNewTab(session, `new:${blank.n}`, cut); // `here`: on the keys' strip (a strip's +)
  syncTerm(session);
  focusBoard();
  focusTerm();
}

/** What the box would open, the best first: ⌥⌘L's rows (open-box.js). */
const blankRows = (session, blank) => openRows(session, blank.q, `new:${blank.n}`);

/** The half under a blank tab: the rows its box would open, the one ⏎ takes marked. */
function blankHtml(session, blank) {
  const rows = blankRows(session, blank);
  const query = blank.q.trim().toLowerCase();

  const held = blank.sel > 0 && blank.on ? rows.findIndex(row => row.id === blank.on) : -1; // the row you went to, wherever it is now

  blank.sel = held >= 0 ? held : Math.max(0, Math.min(blank.sel, rows.length - 1));
  blank.on = rows[blank.sel]?.id || null;
  return `<div class="blist">${
    rows.length
      ? rows
          .map(
            (page, index) =>
              (page.sec && page.sec !== rows[index - 1]?.sec ? `<div class="bhd">${esc(page.sec)}</div>` : '') +
              launchRow(
                page,
                index,
                rowIndex => (rowIndex === blank.sel ? ' sel' : ''),
                text => markHits(text, query),
                false,
              ),
          )
          .join('')
      : '<div class="bnone">Type an address, a file, a PR like #13, a port, or words to search the web</div>'
  }</div><div class="bkeys"><kbd>⏎</kbd> opens <kbd>↑↓</kbd> picks <kbd>esc</kbd> ${blank.q ? 'clears' : 'closes the tab'}</div>`;
}

/** Each half showing a blank tab gets its list, the other halves none. */
function placeBlanks(session, place) {
  for (const tm of terms) {
    const host = $(tm.el.body);
    const blank = session && isBlankTab(place[tm.g]) ? blankOf(session, place[tm.g]) : null;

    let el = host.querySelector(':scope > .gblank');

    if (!blank) {
      el?.remove();
      continue;
    }

    if (!el) el = host.appendChild(html2el('<div class="gblank"></div>'));
    el.dataset.tab = place[tm.g];
    if (setHtml(el, blankHtml(session, blank)) !== false) fillAges(el);
  }
}

/** The tab becomes the page: in its half and its place, in front. A link the pane does not take goes where
      openExternal sends it, and the blank tab goes. */
function fillBlank(session, key, page) {
  if (!page) return;
  const half = isSplit(session) ? homeOf(session, key) : 0;
  const typed = blankOf(session, key);
  const said = typed?.q || '';

  const again = () => {
    if (state.current !== session.id) return; // another chat by now: the tab keeps its word for when you are back
    const now = blankOf(session, key);

    if (now?.q === said) fillBlank(session, key, blankRows(session, now)[now.sel]);
  };

  if (boxHeld(session, said, page, again)) return;

  // an open tab, or a file on a tab of its own: that one in front, where the new tab was if it is new, which goes
  if (page.kind === 'tab' || page.kind === 'file') {
    const had = tabKeys(session);

    openHere(session, half, () => openRow(session, page, boxWay() === 'out' ? 'out' : 'beside'));
    const now = placeOf(session)[half];

    if (now && !had.includes(now) && tabOrder.has(session.id)) orderTab(session, now, key, half);
    if (page.kind === 'tab' && isPaneTab(page.key)) {
      closeTab(session, key);
    } // the page has the keys
    else dropTab(session, key);
    return;
  }

  const url = rowUrl(page);

  blanks.set(
    session.id,
    (blanks.get(session.id) || []).filter(blank => `new:${blank.n}` !== key),
  );

  if (!inApp || !IN_PANE.test(url)) {
    homes.get(session.id)?.delete(key);
    openExternal(url, { s: session });
    syncTerm(session);
    focusBoard();
    focusTerm();
    return;
  }

  used(useKind(url));
  const tab = pageTab(session, url) || pageKey(session, url);
  const pageTabs = state.paneGh.get(session.id) || [];

  if (!pageTabs.includes(tab)) state.paneGh.set(session.id, [...pageTabs, tab]);

  tabBecomes(session, key, tab);

  if (isSplit(session)) {
    if (!homes.has(session.id)) homes.set(session.id, new Map());
    homes.get(session.id).set(tab, half);
  }

  if (GH_PR.test(url)) shownPr.url = url;
  setTab(session, tab);
  syncTerm(session);
}

/** esc in the box: what was typed goes, and with nothing typed the tab does — it never held anything. */
function blankEscape(session, key) {
  const blank = blankOf(session, key);

  if (!blank) return;
  if (blank.q) {
    blank.q = '';
    blank.sel = 0;
    const box = /** @type {HTMLInputElement} */ (document.querySelector(`.ptab[data-tab="${key}"] .paddr`));

    if (box) box.value = '';
    syncTerm(session);
    focusTerm();
  } else dropTab(session, key);
}

/** The box's own keys and its text; a row clicked; a press on the half's empty part keeps the keys in the box. */
{
  const at = event => {
    const key = event.target.closest?.('.ptab.blank, .gblank')?.dataset.tab;
    const session = state.sessions.get(state.current);

    return { s: session, k: key, b: session && blankOf(session, key) };
  };

  $('#groups').addEventListener('input', event => {
    if (!event.target.matches?.('.paddr')) return;
    const { s: session, b: blank } = at(event);

    if (!blank) return;
    blank.q = event.target.value;
    blank.sel = 0;
    placeBlanks(session, placeOf(session));
  });

  $('#groups').addEventListener('keydown', event => {
    if (!event.target.matches?.('.paddr') || event.metaKey || event.ctrlKey || event.altKey) return;
    const { s: session, k: key, b: blank } = at(event);

    if (!blank) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      blank.sel += event.key === 'ArrowDown' ? 1 : -1;
      blank.on = null;
      placeBlanks(session, placeOf(session));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      fillBlank(session, key, blankRows(session, blank)[blank.sel]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      blankEscape(session, key);
    }
  });

  $('#groups').addEventListener('mousedown', event => {
    const list = event.target.closest?.('.gblank');

    if (!list) return;
    event.preventDefault(); // the box keeps the keys

    const { s: session, k: key, b: blank } = at(event);
    const row = event.target.closest('.pkrow');

    if (blank && row) fillBlank(session, key, blankRows(session, blank)[+row.dataset.i]);
    else focusTerm();
  });
}
