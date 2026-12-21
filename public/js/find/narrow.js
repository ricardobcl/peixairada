// ---- find in a place's own list (2026-12-21) ------------------------------------------------------------------------
// PRs and Loops narrow as the chat list does: every word typed is in something of a row's, ↑ ↓ go from one row to the
// next, ⏎ opens it, esc brings the rest back. The place draws its rows itself, asking `narrowed` of each.
/** Whether a place's list is being searched for something. */
const narrowing = id => find.on && find.kind.id === id && !!foldWord(find.word);

/** Whether what a row says has every word typed; always, while its place is not searched. */
function narrowed(id, ...said) {
  if (!narrowing(id)) return true;
  const text = foldText(said.flat(2).filter(Boolean).join('\n'));

  return foldWord(find.word)
    .split(' ')
    .every(word => text.includes(word));
}

/** What a piece of markup says. */
const bareText = html => unesc(html.replace(/<[^>]+>/g, ' '));

/** A place's list as a kind: `rows`, its rows' selector, `keyOf` one's name, `draw` the list drawn, `open` one opened. */
function narrowKind({ id, hint, host, list, rows, keyOf, draw, open }) {
  let now = null;

  const els = () => [.../** @type {NodeListOf<HTMLElement>} */ ($(list).querySelectorAll(rows))];

  const drawn = () => {
    kind.drawing = true; // its own, not one to look at again (findDrawn)
    draw();
    kind.drawing = false;
  };

  const kind = findKind({
    id,
    hint,
    inList: true,
    drawing: false,
    host: () => $(host),
    open: () => drawListBar(), // its magnifier pressed

    run(fresh) {
      const { at } = find;

      if (fresh) now = null;
      drawn();
      find.hits = foldWord(find.word) ? els().map(keyOf) : [];
      const same = find.hits.indexOf(now);

      find.at = same >= 0 ? same : Math.min(Math.max(0, now ? at : 0), find.hits.length - 1);
      if (fresh) $(list).scrollTop = 0;
      kind.light();
    },

    light() {
      now = find.hits[find.at] ?? null;
      for (const el of els()) el.classList.toggle('fnow', now !== null && keyOf(el) === now);

      lightHits(
        foldWord(find.word)
          .split(' ')
          .filter(Boolean)
          .flatMap(word => findIn($(list), word, el => !!el.closest(rows))),
        null,
      );
    },

    go(key) {
      els()
        .find(el => keyOf(el) === key)
        ?.scrollIntoView({ block: 'nearest' });
    },

    key(event) {
      if (event.key !== 'Enter' || event.shiftKey || event.metaKey || event.altKey || event.ctrlKey) return false;
      const el = els().find(one => keyOf(one) === find.hits[find.at]);

      if (el) open(el);
      return true;
    },

    shut() {
      now = null;
      for (const el of els()) el.classList.remove('fnow');
      drawn();
      drawListBar();
    },
  });

  return kind;
}

const PRS_FIND = narrowKind({
  id: 'prs',
  hint: 'Find a PR',
  host: '#flist',
  list: '#prsl',
  rows: '.pprow',
  keyOf: el => el.dataset.url,
  draw: () => ppDraw(),
  open: el => /** @type {HTMLElement} */ (el.querySelector('.ppa')).click(),
});

const LOOPS_FIND = narrowKind({
  id: 'loops',
  hint: 'Find a loop',
  host: '#lpfind',
  list: '#lplist',
  rows: '.lprow',
  keyOf: el => el.dataset.id || `chat:${el.dataset.chat}:${el.querySelector('.lpn').textContent}`,
  draw: () => lpDraw(),
  open: el => el.click(),
});
