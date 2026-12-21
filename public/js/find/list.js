// ---- find in the list (2026-12-21) -----------------------------------------------------------------------------------
// ⌘F in the list narrows it to the chats that match, in their lanes and their order, every lane open and done, idle and
// snoozed chats among them; ↑ ↓ go from one to the next, ⏎ opens it and leaves the list as it is, esc brings the rest
// back. Every word typed has to be in something of the chat's: where a card shows none of it — its branch, a PR, a
// ticket, what you last asked — the card's last line says what it was.
const listFind = { now: null, top: 0, opened: false };

/** What a chat is found by: what its card's first two lines show, then the rest, each with the mark it is said under. */
const findFields = session => [
  { text: session.title },
  { text: session.project },
  { mark: ICON.branch, name: 'Branch', text: session.gitBranch },
  ...(session.prs || []).map(pr => ({
    mark: ICON.pr,
    name: 'PR',
    text: `${pr.label}${pr.title ? ` · ${pr.title}` : ''}`,
  })),
  ...(session.tickets || []).map(ticket => ({
    mark: ICON.ticket,
    name: 'Ticket',
    text: `${ticket.key}${ticket.summary ? ` · ${ticket.summary}` : ''}`,
  })),
  { mark: ICON.you, name: 'You', text: session.lastPrompt },
  { mark: ICON.claude, name: 'Claude’s title', text: session.aiTitle },
  { mark: ICON.claude, name: 'Agent', text: session.agent && `@${session.agent}` },
];

const FIELD_ROOM = 24; // characters kept before the word, in a line that is cut at its end

/** The words, or null: the list is not being searched. */
const listWords = () => {
  const word = find.on && find.kind.id === 'list' && foldWord(find.word);

  return word ? word.split(' ').filter(Boolean) : null;
};

/** Whether a chat matches, and what its card says of it: `test(session)`, `why(session)` → markup. Null: every chat. */
function listFound() {
  const words = listWords();

  if (!words) return null;

  const read = session =>
    findFields(session)
      .filter(field => field.text)
      .map(field => ({ ...field, folded: foldText(field.text) }));

  return {
    test(session) {
      const fields = read(session);

      return words.every(word => fields.some(field => field.folded.includes(word)));
    },

    why(session) {
      const fields = read(session);
      const shown = fields.filter(field => !field.mark);
      const word = words.find(one => !shown.some(field => field.folded.includes(one)));

      if (!word) return '';

      const field = fields.find(one => one.mark && one.folded.includes(word));
      const from = Math.max(0, field.folded.indexOf(word) - FIELD_ROOM);

      return `<div class="fwhy" title="${esc(`${field.name}: ${field.text}`)}"><b>${field.mark}</b>${from ? '…' : ''}${ticks(esc(field.text.slice(from, from + 200)))}</div>`;
    },
  };
}

const listCards = () => [...document.querySelectorAll('#slist > .card[data-id]')].map(el => el.dataset.id);

const LIST_FIND = findKind({
  id: 'list',
  hint: 'Find a chat',
  inList: true,
  host: () => $('#flist'),

  open() {
    Object.assign(listFind, { now: null, top: $('#slist').scrollTop, opened: false });
    $('#sessions').classList.add('finding');
    drawListBar();
  },

  run(fresh) {
    if (fresh) listFind.now = null;
    drawCards.still = true; // the cards do not slide at each letter
    renderBoard();
    drawCards.still = false;
    if (fresh) $('#slist').scrollTop = 0;
    saidAsk();
  },

  light() {
    const now = find.hits[find.at] ?? null;

    listFind.now = now;

    for (const el of document.querySelectorAll('#slist > .card.fnow')) {
      if (/** @type {HTMLElement} */ (el).dataset.id !== now) el.classList.remove('fnow');
    }

    const list = $('#slist');

    if (now) list.querySelector(`:scope > .card[data-id="${CSS.escape(now)}"]`)?.classList.add('fnow');
    const take = el => !!el.closest('.card .title, .card .repo, .card .fwhy');

    lightHits(
      (listWords() || []).flatMap(word => findIn(list, word, take)),
      null,
    );
  },

  go(id) {
    $(`#slist > .card[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
  },

  key(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.metaKey || event.altKey || event.ctrlKey) return false;
    const id = find.hits[find.at];

    if (!id) return true;
    listFind.opened = true;
    openSession(id);
    return true;
  },

  shut() {
    $('#sessions').classList.remove('finding');
    document.querySelector('#slist > .card.fnow')?.classList.remove('fnow');
    drawCards.still = true;
    renderBoard();
    drawCards.still = false;
    if (listFind.opened) followedCard();
    else $('#slist').scrollTop = listFind.top;
  },
});

/** The open chat's card in sight. */
const followedCard = () =>
  $(`#slist > .card[data-id="${CSS.escape(state.current || '')}"]`)?.scrollIntoView({ block: 'nearest' });

/** The list drawn (renderSessionList), whatever drew it: the matches are the cards there are, the one you are on kept. */
function listFindDrawn() {
  if (!find.on || find.kind !== LIST_FIND) return;
  const at = find.at;

  find.hits = listWords() ? listCards() : [];
  const same = find.hits.indexOf(listFind.now);

  find.at = same >= 0 ? same : Math.min(Math.max(0, listFind.now ? at : 0), find.hits.length - 1);
  LIST_FIND.light();
  findSay();
}

// the list gone from sight — hidden, or another place in it — takes its box along
hear('place:changed', () => {
  if (find.on && find.kind.inList && (prefs.listHidden || prefs.space || findPlaceKind() !== find.kind)) {
    findShut({ keys: false });
  }
});

/** The kind of what the list's column shows. */
function findPlaceKind() {
  const at = placeBar();

  return at ? at.find || null : LIST_FIND;
}
