// ---- the transcript's words on a terminal ---------------------------------------------
// While Claude runs its terminal covers the transcript, so a link is worth as much there as here: a PR's short name, a
// ticket, a plugin's link, a path Claude Code broke at the end of a row. The transcript has them all as anchors, so a
// row of the terminal is found in it (rowPlace) and carries the anchors that stand there, over as many rows as they do.
// Whitespace, rules and the marks in the margin are dropped on both sides (squash): Claude Code's own wrap, its indent
// and a table's frame then make no difference. A row is found by itself where its words stand once, else with the rows
// around it, one at a time, until one place is left; where several stay, only links they agree on. A row that is not
// there (a tool's, one still streaming, one before what the page holds) has what its own text says: a plugin's links and
// the chat's PRs, then the paths and pages the other providers find.
const SQUASH = /[\s\u2500-\u257f]+/g; // spaces and box drawing
const MARGIN = /^[⏺●❯⎿▎]+/;
const LIST_MARK = /^(?:[-•*◦▪](?:\[x?\])?|\d{1,3}\.|[a-z]{1,4}\.)/; // drawn before an item, no part of its text
const NOT_WORDS = '.cbar, .offb, .ansc, .codefold > summary, .vh, svg, style, script'; // the board's own, in a message's text
const PLACE_MIN = 12; // characters that tell a place, short of a whole message
const PLACE_ROWS = 40; // how far around a row is read
const PLACE_HITS = 2000;

const wordsHad = new WeakMap(); // a message's text → its words squashed, its anchors among them

/** A message's words with no space in them, where its anchors stand and which text node each part is: a link Claude Code
 *  draws as `words (address)`, any but a web page's, has the address too. */
function wordsOf(el) {
  const count = el.getElementsByTagName('a').length;
  const had = wordsHad.get(el);

  if (had?.count === count && had.nodes.every(({ node }) => node.isConnected)) return had; // a block coloured since has others

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const words = { count, text: '', anchors: [], nodes: [] };
  let open = null;

  const close = () => {
    if (!open) return;
    const raw = open.anchor.dataset.raw ?? open.anchor.getAttribute('href') ?? '';
    const addressed = open.anchor.dataset.raw || claimOf(raw);

    if (addressed && raw !== open.anchor.textContent) words.text += `(${unURI(raw).replace(SQUASH, '')})`;
    words.anchors.push({ anchor: open.anchor, start: open.start, end: words.text.length });
    open = null;
  };

  for (let node; (node = walker.nextNode());) {
    const parent = node.parentElement;

    if (parent.closest(NOT_WORDS)) continue;
    const anchor = /** @type {HTMLAnchorElement | null} */ (parent.closest('a[href], a[data-path]'));

    if (open?.anchor !== anchor) {
      close();
      if (anchor) open = { anchor, start: words.text.length };
    }

    words.nodes.push({ node, start: words.text.length });
    words.text += node.data.replace(SQUASH, '');
  }

  close();
  wordsHad.set(el, words);
  return words;
}

/** A row of a terminal, squashed, each character with the cell it is in; none where the row is blank or a rule. `taken`:
 *  only the cells it takes. */
function rowRead(buffer, at, taken = null) {
  const line = buffer.getLine(at);
  const cells = [];
  let text = '';

  for (let col = 0; line && col < line.length; col++) {
    const cell = line.getCell(col);
    const chars = cell?.getWidth() && (!taken || taken(col)) ? cell.getChars().replace(SQUASH, '') : '';

    text += chars;
    for (let index = 0; index < chars.length; index++) cells.push(col);
  }

  const margin = MARGIN.exec(text)?.[0].length || 0;

  return text.length > margin ? { at, text: text.slice(margin), cells: cells.slice(margin) } : null;
}

/** A row as it may stand in a message: as drawn, or without the list mark drawn before it. */
function rowForms(row) {
  const mark = LIST_MARK.exec(row.text)?.[0].length || 0;

  return mark && mark < row.text.length
    ? [row, { ...row, text: row.text.slice(mark), cells: row.cells.slice(mark) }]
    : [row];
}

/** A place with the next row down (or up) in it, or null where that row is not what follows there. */
function placeGrown(place, row, down) {
  for (const form of rowForms(row)) {
    const from = down ? place.to : place.from - form.text.length;

    if (from < 0 || !place.words.text.startsWith(form.text, from)) continue;

    return {
      words: place.words,
      from: down ? place.from : from,
      to: down ? from + form.text.length : place.to,
      rows: [...place.rows, { ...form, from }],
    };
  }

  return null;
}

/** Every place a row's words stand in the transcript. */
function rowStands(row, texts) {
  const places = [];

  for (const words of texts) {
    for (const form of rowForms(row)) {
      let from = words.text.indexOf(form.text);

      for (; from >= 0 && places.length < PLACE_HITS; from = words.text.indexOf(form.text, from + 1)) {
        places.push({ words, from, to: from + form.text.length, rows: [{ ...form, from }] });
      }
    }
  }

  return places;
}

/** Where a row of the terminal stands in the transcript: the places left, all of which have every row read. */
function rowPlaces(buffer, at, texts) {
  const row = rowRead(buffer, at);

  if (!row) return [];

  let places = rowStands(row, texts);
  const next = { down: at + 1, up: at - 1 };

  // the next row that says something, that way, tried on every place; one already at its message's end stays as it is
  const grow = way => {
    const down = way === 'down';
    let found = null;

    while (!found && Math.abs(next[way] - at) <= PLACE_ROWS && next[way] >= 0 && next[way] < buffer.length) {
      found = rowRead(buffer, next[way]);
      next[way] += down ? 1 : -1;
    }

    const grown = found
      ? places.map(place =>
          (down ? place.to === place.words.text.length : place.from === 0) ? place : placeGrown(place, found, down),
        )
      : [];

    if (!grown.some((place, index) => place && place !== places[index])) {
      next[way] = null;
      return;
    }

    places = grown.filter(Boolean);
  };

  const told = place => place.to - place.from >= PLACE_MIN || place.to - place.from === place.words.text.length;

  // a link that goes on past the rows read is read to its end
  const cut = place =>
    place.words.anchors.some(
      ({ start, end }) =>
        start < place.to && end > place.from && ((start < place.from && next.up) || (end > place.to && next.down)),
    );

  while (places.length && (next.down !== null || next.up !== null)) {
    if (places.length === 1 && told(places[0]) && !cut(places[0])) break;
    if (next.down !== null) grow('down');
    if (next.up !== null) grow('up');
  }

  return places.filter(told);
}

/** The anchors on one row of a place, as xterm's ranges. */
function placeLinks(place, at) {
  const row = place.rows.find(one => one.at === at);
  const rows = place.rows.toSorted((left, right) => left.from - right.from);

  const cellAt = index => {
    const on = rows.find(one => index >= one.from && index < one.from + one.text.length);

    return { x: on.cells[index - on.from] + 1, y: on.at + 1 };
  };

  return place.words.anchors
    .filter(
      ({ anchor, start, end }) =>
        anchor.hasAttribute('href') && end > start && start < row.from + row.text.length && end > row.from,
    )
    .map(({ anchor, start, end }) => ({
      text: anchor.textContent,
      href: anchor.getAttribute('href'),
      word: anchor.dataset.path,
      title: anchor.classList.contains('named') ? (anchor.dataset.tip ?? anchor.title) : undefined,
      range: { start: cellAt(Math.max(start, place.from)), end: cellAt(Math.min(end, place.to) - 1) },
    }));
}

/** What a row's own words say, where the transcript does not have it: a plugin's links, the chat's PRs, its commits and
 *  tickets. */
function rowOwnLinks(tm, at) {
  const { text, cell } = lineCells(tm, at) || { text: '', cell: [] };
  const prs = (state.sessions.get(tm.sessionId)?.prs || []).filter(pr => pr.number);
  const links = chatLinks(text, fill('chat:links', text)).filter(link => link.slot);

  for (const match of prs.length ? text.matchAll(REF_LINK) : []) {
    const pr = refPr(prs, match[1], match[2], Number(match[3]));
    const end = match.index + match[0].length;

    if (!pr || links.some(link => match.index < link.end && end > link.start)) continue;
    links.push({ start: match.index, end, href: pr.url });
  }

  const session = state.sessions.get(tm.sessionId);
  const ask = [];

  for (const link of session ? namedIn(text, session, ask) : []) {
    if (!links.some(one => link.start < one.end && link.end > one.start)) links.push(link);
  }

  if (ask.length) shasAsk(session.id, ask); // links the next time the pointer is on the row

  return links.map(link => ({
    text: text.slice(link.start, link.end),
    href: link.href,
    title: link.named ? link.title : undefined,
    range: { start: { x: cell[link.start] + 1, y: at + 1 }, end: { x: cell[link.end - 1] + 1, y: at + 1 } },
  }));
}

/** What a link of the transcript does when it is pressed on a terminal: as a click on it there. */
function openWord(tm, { href, word }, event) {
  if (word) {
    openPlace(tm.sessionId, word, pressAt(event));
    return;
  }

  const session = state.sessions.get(tm.sessionId);

  if (openClaimed(href, session) || namedOpen(session, href)) return;
  if (/^https?:/i.test(href)) termWebLink(tm, href);
  else openPath(href);
}

/** The links of a row of a terminal the transcript has, or its own words' where it does not: a provider's answer, asked
 *  before those for pages and paths (xterm keeps the first one's where two meet). */
function termWords(tm, lineNumber) {
  const buffer = tm?.xt?.buffer.active;
  const log = $('#log');

  if (!buffer) return undefined;

  const texts =
    tm.kind === 'claude' && tm.sessionId && log.dataset.sid === tm.sessionId
      ? [...log.querySelectorAll('.msg .text')].reverse().map(wordsOf)
      : [];

  const found = rowPlaces(buffer, lineNumber - 1, texts).map(place => placeLinks(place, lineNumber - 1));
  const agreed = found.length && found.every(links => JSON.stringify(links) === JSON.stringify(found[0]));

  const links = (agreed ? found[0] : rowOwnLinks(tm, lineNumber - 1)).map(link => ({
    ...link,
    activate: event => tm.linkPress && openWord(tm, link, event),
    ...termSays(
      tm,
      () =>
        link.title ||
        linkTip({
          href: link.href,
          title: link.word && pathLink(tm.sessionId, link.word)?.title,
          path: !!link.word,
          tm,
        }),
    ),
  }));

  return links.length ? links : undefined;
}
