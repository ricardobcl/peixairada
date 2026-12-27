// ---- find (2026-12-21): ⌘F where the keys are, with one box and one word for the whole board -----------------------
// ⌘F searches what was clicked or typed in last — the list, a chat, a terminal, its changes — and the box sits there, so
// where it is says what it searches. ⏎ and ⌘G step, with the box open or shut; esc shuts it and gives the keys back; the
// word is kept, and ⌘F elsewhere starts with it, selected. In a browser a second ⌘F is the browser's own.
// A place says how it is searched by a kind (findKind):
//   {id, hint, host() → the element the box goes in,
//    takes?(key, session): the tab of a pane it answers for; a place of the board names its kind as `find` (place),
//    root?() → the element whose words are read, scrolled to a match; `take` turns an element down,
//    hits?(word), light?(), go?(hit): its own, for what is no element (a terminal),
//    newest: read from the end, the newest match first and the next one older; who: it can be narrowed by who said it,
//    open?(), shut?(): the place made ready, and put back; run?(): its own narrowing, instead of matches;
//    count?() → the words by the box; key?(event) → true when it took the key; step?(dir) → true when it did the step,
//    more?() → how many matches are past what is on the page; ran?(word): the word was looked for}
const FIND_WHO = { all: 'Everyone', you: 'You', claude: 'Claude', tools: 'Tools' };

const find = {
  on: false,
  kind: null,
  key: null, // the tab it searches, and the chat it is on
  sid: null,
  word: '',
  who: 'all',
  hits: /** @type {any[]} */ ([]),
  at: -1,
  busy: false, // an older part of the chat on its way
  side: 'chat', // the column the keys were in last: `list`, `chat`, `space`
  from: null, // what had the keys when the box opened
  opened: /** @type {HTMLDetailsElement[]} */ ([]), // the folds a match opened
  soon: 0, // the search a word typed waits for
  box: null,
};

/** @type {any[]} */
const FIND_KINDS = [];

const findKind = spec => {
  FIND_KINDS.push(spec);
  return spec;
};

const findInput = () => find.box?.querySelector('input') || null;

/** Whether the box is open on this chat's transcript: a drawer over it steps aside (placeLog). */
const findsLog = session => find.on && find.kind?.id === 'log' && !!session && find.sid === session.id;

// ---- where the keys are -------------------------------------------------------------------------------------------
for (const type of ['pointerdown', 'focusin']) {
  document.addEventListener(
    type,
    event => {
      const el = /** @type {Element} */ (event.target);

      if (!el.closest || el.closest('.fbox, dialog')) return;
      if (el.closest('#sessions')) find.side = 'list';
      else if (el.closest('#space')) find.side = 'space';
      else if (el.closest('#chat')) find.side = 'chat';
    },
    true,
  );
}

hear('chat:current', () => {
  if (!prefs.space) find.side = 'chat'; // a chat opened is where you went, its card clicked or not; Space keeps the keys
});

/** The kind that searches where the keys are, or null: nothing there to search. */
function findWhere() {
  const main = placeOpen('main');

  if (main) return main.find || null;
  if (prefs.space && find.side === 'space') return SPACE_FIND;

  const session = openChat();

  if (!session || (find.side === 'list' && !prefs.listHidden && !prefs.space)) {
    return prefs.listHidden || prefs.space ? null : findPlaceKind();
  }

  const key = placeOf(session)[focusG];

  return FIND_KINDS.find(kind => kind.takes?.(key, session)) || null;
}

// ---- the box ------------------------------------------------------------------------------------------------------
/** The box's own markup, the every-chat search's too (every.js). `more`: what its second row holds. */
const findBoxHtml = more =>
  `<div class="fbox" role="search">${ICON.find}<input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Find"><output class="fnum"></output><button type="button" class="fup">${ICON.up}</button><button type="button" class="fdown">${ICON.down}</button><button type="button" class="fx" title="Close · esc" aria-label="Close">${ICON.close}</button>${more}</div>`;

const chipsHtml = (name, all, now) =>
  Object.entries(all)
    .map(
      ([key, words]) =>
        `<button type="button" data-${name}="${key}" aria-pressed="${key === now}">${esc(words)}</button>`,
    )
    .join('');

function findMake() {
  const el = document.createElement('div');

  el.className = 'fhost';
  el.innerHTML = `<p class="fstrip" role="status" hidden></p>${findBoxHtml('<div class="fchips" role="group" aria-label="Who said it" hidden></div>')}`;
  find.box = el;

  el.querySelector('input').addEventListener('input', event => {
    find.word = /** @type {HTMLInputElement} */ (event.target).value;
    clearTimeout(find.soon);
    find.soon = setTimeout(() => findRun(true), find.kind?.slow?.() ? 140 : 0); // a long transcript waits for the word
  });

  el.addEventListener('keydown', findKeyDown);

  el.addEventListener('click', event => {
    const button = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('button'));

    if (!button) return;
    if (button.classList.contains('fx')) return findShut();

    if (button.classList.contains('fback')) {
      findShut({ keys: false });
      return focusTerm();
    } // the strip's, over a question of Claude's

    if (button.classList.contains('fup')) findStep(find.kind.newest ? 1 : -1);
    else if (button.classList.contains('fdown')) findStep(find.kind.newest ? -1 : 1);
    else if (button.dataset.who) {
      find.who = button.dataset.who;
      findChips();
      findRun(true);
    } else return;

    findInput().focus({ preventScroll: true });
  });

  return el;
}

function findKeyDown(event) {
  if (event.isComposing) return;
  const { kind } = find;

  if (event.key === 'Escape') findShut();
  else if (kind.key?.(event)) {
    // the kind's: the list's ↑ ↓ ⏎
  } else if (event.key === 'Enter' && !event.metaKey && !event.altKey && !event.ctrlKey) {
    findStep(event.shiftKey ? -1 : 1);
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    findStep((event.key === 'ArrowUp') === !!kind.newest ? 1 : -1); // the way they point on the screen
  } else return;

  event.preventDefault();
  event.stopPropagation();
}

function findChips() {
  const row = find.box.querySelector('.fchips');

  row.hidden = !find.kind.who;
  if (find.kind.who) setHtml(row, chipsHtml('who', FIND_WHO, find.who));
}

/** What the box says of the word: `3 of 8`, or none. */
function findSay() {
  const { kind, hits, at, busy } = find;
  const word = foldWord(find.word);
  const more = kind.more?.() || 0; // matches past what is on the page: the older part of a long chat
  const all = hits.length + more;
  const place = kind.newest ? hits.length - at : at + 1;
  const part = kind.part?.(); // not all of it could be searched

  const said = !word
    ? ''
    : busy
      ? '…'
      : (kind.count?.() ??
        (all
          ? `${at < 0 ? 0 : place} of ${all}${part || hits.length >= FIND_MAX ? '+' : ''}`
          : part
            ? 'Search failed'
            : 'None'));

  const out = find.box.querySelector('.fnum');

  if (out.textContent !== said) out.textContent = said;
  out.classList.toggle('none', !!word && !all && said !== '…');
  for (const button of find.box.querySelectorAll('.fup, .fdown')) button.disabled = !all;
}

/** The box where its kind has it, dressed for it. */
function findPlace() {
  const { kind } = find;
  const el = find.box;
  const host = kind.host();
  const input = findInput();

  if (el.parentElement !== host) host.append(el);
  el.classList.toggle('inlist', !!kind.inList);
  input.placeholder = kind.hint;
  input.setAttribute('aria-label', kind.hint);

  const older = kind.newest ? ', an older one' : '';
  const newer = kind.newest ? ', a newer one' : '';

  el.querySelector('.fup').title = kind.newest ? `The match above${older} · ⏎ · ⌘G` : 'The match above · ⇧⏎ · ⇧⌘G';
  el.querySelector('.fdown').title = kind.newest ? `The match below${newer} · ⇧⏎ · ⇧⌘G` : 'The match below · ⏎ · ⌘G';
  findChips();
}

/** ⌘F's box opened on a kind, on the board's word or `word`. `keys: false` leaves the keys where they are. */
function findOpen(kind, { word = null, keys = true } = {}) {
  const session = openChat();
  const key = kind.takes && session ? placeOf(session)[focusG] : null;
  const same = find.on && find.kind === kind && find.key === key && find.sid === (key ? session.id : null);

  find.box ||= findMake();

  if (!same) {
    const { from } = find;

    if (find.on) findLeave();
    else find.from = document.activeElement;

    if (from && find.on) find.from = from;
    Object.assign(find, { on: true, kind, key, sid: key ? session.id : null, hits: [], at: -1, busy: false });
    kind.open?.();
  }

  if (word !== null) find.word = word;
  findPlace();
  const input = findInput();

  if (input.value !== find.word) input.value = find.word;

  if (keys) {
    if (inApp) post({ type: 'focus' });
    input.focus({ preventScroll: true });
    input.select();
  }

  if (!same || word !== null) findRun(true);
}

/** What the last kind lit, folded open and put aside, given back. */
function findLeave() {
  const { kind } = find;

  clearTimeout(find.soon);
  lightHits([], null);
  document.querySelector('.fticks')?.remove();
  for (const fold of find.opened) fold.open = false;
  Object.assign(find, { hits: [], at: -1, opened: [], busy: false, on: false });
  kind.shut?.();
}

/** The box shut: the word kept, the place as it was, the keys where they were unless `keys` says otherwise. */
function findShut({ keys = true } = {}) {
  if (!find.on) return;
  const { from } = find;

  findLeave();
  find.who = 'all';
  Object.assign(find, { kind: null, key: null, sid: null, from: null });
  find.box.remove();
  if (!keys) return;
  if (from?.isConnected && from !== document.body && from.checkVisibility?.()) from.focus({ preventScroll: true });
  else focusTerm();
}

// ---- the matches --------------------------------------------------------------------------------------------------
const kindHits = (kind, word) =>
  kind.hits ? kind.hits(word) : findIn(kind.root(), word, kind.take ? el => kind.take(el) : null, kind.newest);

/** The word looked for again: from the first match when it is `fresh` — another word, another place —, else from the
 *  one you are on, what is drawn having changed under it. */
function findRun(fresh = false) {
  const { kind } = find;

  if (!find.on) return;

  if (kind.run) kind.run(fresh);
  else {
    const was = find.hits[find.at];
    const word = foldWord(find.word);

    find.hits = word ? kindHits(kind, word) : [];
    const { hits } = find;
    const again = fresh ? -1 : hits.findIndex(hit => (kind.same || sameHit)(hit, was));

    find.at = !hits.length
      ? -1
      : again >= 0
        ? again
        : !fresh && was
          ? Math.min(find.at, hits.length - 1)
          : kind.newest
            ? hits.length - 1
            : 0;

    findLight();
    if (fresh && find.at >= 0) findGo();
    kind.ran?.(word, fresh);
  }

  findSay();
}

/** The matches lit and marked down the edge. */
function findLight() {
  const { kind, hits, at } = find;

  if (kind.light) return kind.light();
  lightHits(hits, hits[at]);
  findTicks(kind.root().parentElement, hitPlaces(kind.root(), hits));
}

/** A mark down the edge for each match, those that fall together one. */
function findTicks(host, places) {
  let el = /** @type {HTMLElement & { _at?: Map<number, HTMLElement> }} */ (document.querySelector('.fticks'));

  if (!places.length) return el?.remove();

  if (!el) {
    el = document.createElement('div');
    el.className = 'fticks';
    el.setAttribute('aria-hidden', 'true');
  }

  if (el.parentElement !== host) host.append(el);

  const marks = new Map();

  el._at = new Map();
  el.replaceChildren();

  places.forEach((place, index) => {
    const row = Math.round(place * 250);

    if (!marks.has(row)) {
      const mark = document.createElement('i');

      mark.style.top = `${(row / 250) * 100}%`;
      marks.set(row, mark);
      el.append(mark);
    }

    el._at.set(index, marks.get(row));
  });

  findTickNow();
}

function findTickNow() {
  const el = /** @type {HTMLElement & { _at?: Map<number, HTMLElement> }} */ (document.querySelector('.fticks'));

  el?.querySelector('.now')?.classList.remove('now');
  el?._at?.get(find.at)?.classList.add('now');
}

/** To the match you are on: the folds it is in opened, those the last one opened shut, and the place scrolled to it. */
function findGo() {
  const { kind, hits, at } = find;
  const hit = hits[at];

  if (!hit) return;
  if (kind.go) return kind.go(hit);

  const keep = [];

  for (
    let fold = hit.startContainer.parentElement?.closest('details');
    fold;
    fold = fold.parentElement?.closest('details')
  ) {
    if (find.opened.includes(fold)) keep.push(fold);
    else if (!fold.open) {
      fold.open = true;
      keep.push(fold);
    }
  }

  for (const fold of find.opened) if (!keep.includes(fold)) fold.open = false;
  find.opened = keep;
  showHit(kind.root(), hit, kind.over?.() || 0);
}

/** One match on, or back: round from the last to the first, but in a chat whose older part is not here (the kind's own). */
function findStep(dir) {
  const { kind, hits } = find;

  if (!find.on || find.busy || kind.step?.(dir) || !hits.length) return;
  find.at = (find.at + (kind.newest ? -dir : dir) + hits.length) % hits.length;
  if (kind.light) kind.light();
  else lightHits(hits, hits[find.at]);
  findTickNow();
  findGo();
  findSay();
}

/** What is searched was drawn again: the matches with it, once a frame. */
function findAgain() {
  if (!find.on || findAgain.due) return;

  findAgain.due = requestAnimationFrame(() => {
    findAgain.due = 0;
    findRun();
  });
}

findAgain.due = 0;

/** A place or a tab drawn again: looked at again when it is the one searched. */
const findDrawn = id => {
  if (find.on && find.kind.id === id && !find.kind.drawing) findAgain();
};

/** The open chat's panes drawn again (syncTerm): the box goes with its tab, or shuts when that has gone. */
function findKeep(session) {
  if (!find.on || !find.key) return;
  const half = session && session.id === find.sid ? placeOf(session).indexOf(find.key) : -1;

  if (half < 0) return findShut({ keys: false });
  const host = find.kind.host();

  if (find.box.parentElement !== host) host.append(find.box);
  find.kind.kept?.(session);
}

/** The pane's body its tab is in. */
const findPane = () => {
  const half = placeOf(state.sessions.get(find.sid)).indexOf(find.key);

  return $(GEL[half < 0 ? focusG : half].body);
};

// ---- the keys -----------------------------------------------------------------------------------------------------
/** ⌘F. False when it is not the board's: nothing here to search, or in a browser the second one. */
function hotFind() {
  if ($('#settings').open) {
    $('#sq').focus();
    $('#sq').select();
    return true;
  }

  if (document.querySelector('dialog[open]')) return false; // the menu's Find…, over a dialog
  if (cmFind()) return true; // a plugin's editor, the keys in it

  const kind = findWhere();
  const again = !!findInput() && document.activeElement === findInput();

  if (!kind || (again && !inApp)) return false;
  if (kind.own) return kind.own() !== false; // a place with a box of its own
  findOpen(kind);
  return true;
}

/** ⌘G, ⇧⌘G: the box open or not — shut, it opens on the last word, at its first match, and leaves the keys alone. */
function hotFindStep(dir) {
  if (cmFind(dir)) return true;

  if (find.on) {
    findStep(dir);
    return true;
  }

  const kind = findWhere();

  if (!kind || kind.own || kind.run || !foldWord(find.word)) return false;
  findOpen(kind, { keys: false });
  return true;
}

// esc with the box open and the keys not in it, but on nothing that has an esc of its own
document.addEventListener(
  'keydown',
  event => {
    if (event.key !== 'Escape' || event.metaKey || event.ctrlKey || event.altKey || !find.on) return;
    const el = /** @type {Element} */ (event.target);

    if (document.querySelector('dialog[open]') || el.closest?.('input, textarea, [contenteditable], .xterm')) return;
    event.preventDefault();
    event.stopPropagation();
    findShut();
  },
  true,
);
