// ---- the button on a block (2026-12-24, on trial: Settings › Terminal) ------------------------------------------------
// What can be done with a query or a command, on it. In the transcript, on every block's own edge once it is in sight, a
// folded one's on its row. Over Claude's terminal, on the newest reply's blocks alone, at the left by the code: on the
// blank row above it, else at the end of its first line, else of its last, never over a word. Drawn by the board, in a
// layer over the cells: Claude Code draws nothing for it, moves nothing and hears nothing of a press on it.
//
// A block is found by the rows' words, whole and in order (blockRows), and taken only where the transcript has those rows
// (blockThere): the same query in an older reply gets none. Not found — cut at the edge, under Claude's own panel, still
// streaming — it has no button, and ⌥⌘⏎ and ＋ have it still. A question open, a drag, the wheel: none meanwhile.
const buttonsHeld = new Map(); // a block's id → {block, entry}: what its button presses

/** What a press on a block does, from its button, its key or a row of a list: its first offer; with an answer under it
 *  (answers.js) the same asked again, of who gave it and where; what is on its way stopped. */
function blockPress(block, [first]) {
  const stands = answers.get(block.id);

  if (!stands) return { offer: first, says: first.label, go: at => pressOffer(first, block, at) };
  const { offer } = stands;

  return stands.going
    ? { offer, says: 'Stop', go: () => stands.going && answerGone(stands) }
    : { offer, says: 'Run again', go: at => pressOffer(offer, stands.block, at) };
}

function offerButton(block, entry, over) {
  const { offer, says } = blockPress(block, entry.list);
  const stands = answers.has(block.id); // where is said in what stands there, and it can be put away
  const tip = `${offer.tip || offer.label}${replyBlocks().some(one => one.id === block.id) ? ' · ⌥⌘⏎' : ''}`;
  const tab = over ? ' tabindex="-1"' : ''; // over the terminal ⌥⌘⏎ is the keyboard's way

  buttonsHeld.set(block.id, { block, entry });
  return `<span class="offb${offer.tone === 'production' && !stands ? ' prod' : ''}" data-b="${esc(block.id)}"><button type="button" class="offgo"${tab} title="${esc(tip)}">${offerIcon(offer)}<span>${esc(says)}</span></button>${stands || offerWays(entry.list).length > 1 ? `<button type="button" class="offmore"${tab} aria-haspopup="menu" title="What else can be done with it" aria-label="What else can be done with it"><svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="m5 6.8 3 3 3-3"/></svg></button>` : ''}</span>`;
}

document.addEventListener('click', event => {
  const button = /** @type {Element} */ (event.target).closest?.('.offb button');

  if (!button) return;
  event.preventDefault(); // on a fold's row it would open the fold
  const at = /** @type {HTMLElement} */ (button.closest('.offb'));
  const { block, entry } = buttonsHeld.get(at.dataset.b) || {};
  const place = at.closest('.tbody') ? 'terminal' : 'words';

  if (!entry?.list.length) return;

  if (button.matches('.offgo')) return void blockPress(block, entry.list).go({ at, place });

  if (ctxJustShut('offer')) return;
  const box = at.getBoundingClientRect();
  const stands = answers.get(block.id);

  ctxShow(
    [
      ...offerWays(entry.list).map(offer => ({
        t: offer.label,
        tip: offer.tip,
        ic: offerIcon(offer),
        prod: offer.tone === 'production',
        fn: () => pressOffer(offer, block, { at: $('#shead'), place }),
      })),
      ...(stands ? [{ hr: true }, { ...awayRow(stands), ic: ICON.close }] : []),
    ],
    box.left,
    box.bottom + 4,
    'offer',
  );
});

// a press on one never takes the keys, nor what is selected; and over a terminal it is not the terminal's
for (const type of ['mousedown', 'mouseup']) {
  document.addEventListener(
    type,
    event => {
      if (!(/** @type {Element} */ (event.target).closest?.('.offb'))) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
}

// ---- in the transcript
const logBlocks = new Map(); // a pre in sight → {block, entry}

/** A block of the transcript by its `pre`. */
function blockOf(session, pre) {
  const msg = pre.closest('.msg.assistant');

  return msg ? turnBlocks(session, turnTo(msg)).find(block => blockEls.get(block.id) === pre) : null;
}

function drawLogButton(pre) {
  const { block, entry } = logBlocks.get(pre);
  const box = pre.closest('.codebox');
  const host = box?.parentElement.matches('.codefold') ? box.parentElement.querySelector('summary') : box;
  const had = host?.querySelector(':scope > .offb');
  const html = prefs.blockButtons && entry.list.length ? offerButton(block, entry, false) : '';

  if (!host || (had?._drawn || '') === html) return;
  had?.remove();
  if (!html) return;
  host.insertAdjacentHTML('beforeend', html);
  host.lastElementChild._drawn = html;
}

const blockSight = new IntersectionObserver(
  seen => {
    const session = state.sessions.get(state.current);

    for (const { target, isIntersecting } of seen) {
      const pre = target.querySelector('pre');

      if (!isIntersecting) {
        logBlocks.delete(pre);
        continue;
      }

      const block = session && $('#log').dataset.sid === session.id && pre?.isConnected ? blockOf(session, pre) : null;

      if (!block) continue;
      logBlocks.set(pre, { block, entry: blockOffers(block, session) });
      drawLogButton(pre);
    }
  },
  { rootMargin: '200px' },
);

const blocksWatched = new WeakSet();

/** The transcript's blocks drawn since, or all of them, `anew`: each asked what can be done with it once it is in sight. */
function watchBlocks(anew = false) {
  for (const box of $('#log').querySelectorAll('.msg.assistant .text :is(.codefold, .codebox)')) {
    if (!prefs.blockButtons) break; // no plugin is asked what it would do with one
    if ((!anew && blocksWatched.has(box)) || box.parentElement.matches('.codefold')) continue;
    blocksWatched.add(box);
    blockSight.unobserve(box);
    blockSight.observe(box);
  }

  answersStand();
  termButtons();
}

// ---- over Claude's terminal
const seenPlaces = { log: '', told: new Map() }; // a block's id → [{from, said, found}], the rows read to tell it and what they told
const PLACES_KEPT = 12; // a block
const YOURS = /^\s*[❯>] \S/; // a word of yours, as Claude Code draws it

/** Whether Claude's prompt is there: a panel of its own stands in its place. Read off the screen's last rows, wherever the
 *  scrollback is. */
function promptShown(xt) {
  const buffer = xt.buffer.active;
  const said = at => buffer.getLine(buffer.baseY + at)?.translateToString(true) || '';

  for (let at = xt.rows - 2; at >= 0; at--) {
    if (/^\s*─{10}/.test(said(at)) && /^\s*[❯>!#]/.test(said(at + 1))) return true;
  }

  return false;
}

/** The rows in sight over Claude's prompt: each squashed, and as drawn. */
const viewRows = xt =>
  Array.from({ length: promptAt(xt) }, (_, at) => {
    const line = xt.buffer.active.getLine(xt.buffer.active.viewportY + at);
    const drawn = (line?.translateToString(true) || '').trimEnd(); // a row drawn again is blank by spaces

    return { drawn, text: drawn.replace(SQUASH, '') };
  });

/** Where a block's words stand on the rows, whole or down to the last row in sight: [{first, last, whole, skip}], `skip`
 *  the marks drawn before its first line. */
function blockRows(rows, text) {
  const out = [];

  for (let first = 0; first < rows.length; first++) {
    const row = rows[first].text;
    const bare = row.replace(MARGIN, '');
    const start = [row, bare, bare.replace(LIST_MARK, '')].find(form => form && text.startsWith(form));

    if (!start) continue;
    let done = start.length;
    let last = first;
    let next = first + 1;

    for (; done < text.length && next < rows.length; next++) {
      if (!rows[next].text) continue;
      if (!text.startsWith(rows[next].text, done)) break;
      done += rows[next].text.length;
      last = next;
    }

    const whole = done === text.length;

    if (whole || (next === rows.length && done >= PLACE_MIN)) {
      out.push({ first, last, whole, skip: row.length - start.length });
    }
  }

  return out;
}

/** Whether rows that say what a block says are that block, by what is round them. The same words in an older reply too, and
 *  nothing round them to tell: this one's, with no word of yours under it. The answer stands while the rows it was read off
 *  do: a frame of Claude's spinner costs a look at those. */
function blockThere(xt, rows, spot, pre) {
  const log = $('#log');
  const buffer = xt.buffer.active;
  const at = buffer.viewportY + spot.first;
  const of = `${log.dataset.sid} ${logView.n} ${xt.cols}`;

  if (seenPlaces.log !== of) {
    seenPlaces.told.clear();
    seenPlaces.log = of;
  }

  const said = row => (buffer.getLine(row)?.translateToString(true) || '').trimEnd();
  const id = blockId(pre);
  const told = seenPlaces.told.get(id) || [];
  let one = told.find(had => had.said.every((text, row) => said(at + had.from + row) === text));

  if (!one) {
    const texts = [...log.querySelectorAll('.msg .text')].reverse().map(wordsOf);
    const own = texts.find(words => words.nodes.some(({ node }) => pre.contains(node)));

    if (!own) return false; // the transcript being drawn again: asked again at the next frame
    let [top, end] = [at, at];

    const read = {
      length: buffer.length,
      getLine: row => {
        top = Math.min(top, row);
        end = Math.max(end, row);
        return buffer.getLine(row);
      },
    };

    const start = own.nodes.find(({ node }) => pre.contains(node)).start;
    const places = rowPlaces(read, at, texts);
    const here = places.filter(place => place.words === own && place.from <= start && place.to > start);

    one = {
      from: top - at,
      said: Array.from({ length: end - top + 1 }, (_, row) => said(top + row)),
      found: !here.length ? 'none' : here.length === places.length ? 'own' : 'like',
    };

    seenPlaces.told.set(id, [one, ...told].slice(0, PLACES_KEPT));
  }

  return one.found === 'own' || (one.found === 'like' && !rows.slice(spot.last + 1).some(row => YOURS.test(row.drawn)));
}

const blockId = pre => [...blockEls].find(([, el]) => el === pre)?.[0] || '';

const widthsHad = new Map(); // a button's markup → its width, measured once

function buttonWidth(layer, html) {
  const key = `${layer.style.getPropertyValue('--cell')} ${html.replace(/ data-b="[^"]*"/, '')}`;

  if (!widthsHad.has(key)) {
    const probe = htmlNodes(`<div class="offp">${html}</div>`).firstElementChild;

    layer.append(probe);

    widthsHad.set(
      key,
      probe.getBoundingClientRect().width /
        (layer.offsetWidth ? layer.getBoundingClientRect().width / layer.offsetWidth : 1),
    );

    probe.remove();
  }

  return widthsHad.get(key);
}

/** The column a button takes on a row after what is drawn there, or null with no room for it. */
const afterRow = (drawn, need, cols) => (drawn.length + 2 + need <= cols ? drawn.length + 2 : null);

const WHEEL_MS = 260; // the rows still going, after a notch

/** Out of the way: of a drag over the words, till it is let go; of the wheel, till the rows stand still. */
function buttonsAway(tm, ms = 0) {
  clearTimeout(tm.awayTimer);
  tm.away = true;
  drawTermButtons(tm);
  if (ms) tm.awayTimer = setTimeout(() => buttonsBack(tm), ms);
}

function buttonsBack(tm) {
  clearTimeout(tm.awayTimer);
  tm.away = false;
  drawTermButtons(tm);
}

/** Claude's terminal as it is now drawn: its newest reply's buttons where their blocks stand. Runs as xterm draws a frame,
 *  so the page is only read here: the cells' size is xterm's own. */
function drawTermButtons(tm) {
  const { xt } = tm;
  const screen = xt?.element?.querySelector('.xterm-screen');
  const session = state.sessions.get(tm.sessionId);

  const on =
    prefs.blockButtons &&
    !tm.away &&
    tm.id &&
    tm.kind === 'claude' &&
    session &&
    session.id === state.current &&
    !asking(session) &&
    promptShown(xt);

  const offered = on
    ? replyBlocks()
        .map(block => ({ block, entry: blockOffers(block, session) }))
        .filter(({ entry }) => entry.list.length)
    : [];

  let layer = /** @type {HTMLElement} */ (screen?.querySelector(':scope > .offl'));
  const cell = xt?._core?._renderService?.dimensions?.css?.cell;

  tm.spots = null;
  if (!offered.length || !(cell?.height > 0)) return layer?.remove();
  const rows = viewRows(xt);
  const spots = [];

  for (const { block, entry } of offered) {
    const pre = blockEls.get(block.id);
    const spot = blockRows(rows, block.text.replace(SQUASH, '')).findLast(one => blockThere(xt, rows, one, pre));

    if (spot) spots.push({ block, entry, spot });
  }

  if (!spots.length) return layer?.remove();
  tm.spots = spots.map(({ block, spot }) => ({ id: block.id, first: spot.first, last: spot.last }));

  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'offl';
    screen.append(layer);
  }

  layer.style.setProperty('--cell', `${cell.height}px`);
  const el = $(tm.el.term);
  const headed = el.matches(UNDER_HEAD) && el.classList.contains('under'); // its first rows are under the header

  const covered = headed
    ? Math.ceil((parseFloat($('#chat').style.getPropertyValue('--float-h')) || 0) / cell.height)
    : 0;

  setHtml(
    layer,
    spots
      .map(({ block, entry, spot }) => {
        const html = offerButton(block, entry, true);
        const need = Math.ceil(buttonWidth(layer, html) / cell.width);
        const { drawn } = rows[spot.first];
        const code = rowRead(xt.buffer.active, xt.buffer.active.viewportY + spot.first)?.cells || [0];
        const marks = Math.max(0, spot.skip - (MARGIN.exec(rows[spot.first].text)?.[0].length || 0)); // rowRead left the margin's out
        const left = Math.min(code[marks] ?? 0, Math.max(0, xt.cols - need));

        const at = [
          spot.first > 0 && !rows[spot.first - 1].drawn && [spot.first - 1, left],
          [spot.first, afterRow(drawn, need, xt.cols)],
          spot.whole && [spot.last, afterRow(rows[spot.last].drawn, need, xt.cols)],
        ].find(place => place && place[1] !== null && place[0] >= covered);

        return !at
          ? ''
          : `<div class="offat${at[0] < spot.first ? ' above' : ''}" style="top:${(at[0] * cell.height).toFixed(2)}px;left:${(at[1] * cell.width).toFixed(2)}px">${html}</div>`;
      })
      .join(''),
  );
}

/** Every pane that has Claude's terminal. */
function termButtons() {
  for (const tm of terms) if (tm.kind === 'claude') drawTermButtons(tm);
}

/** A half's drags and wheel, once a half (xterm.js). */
function hookButtons(tm) {
  const body = $(tm.el.tbody);

  body.addEventListener('mousedown', event => {
    if (event.button !== 0 || event.ctrlKey || tm.kind !== 'claude') return;
    buttonsAway(tm);
    window.addEventListener('mouseup', () => buttonsBack(tm), { once: true, capture: true });
  });

  body.addEventListener('wheel', () => tm.kind === 'claude' && !tm.away && buttonsAway(tm, WHEEL_MS), {
    capture: true,
    passive: true,
  });
}

// ---- kept up
let buttonsOf = ''; // the open chat's plugins' say and branch, when its offers were last asked

/** The blocks in sight asked again: what the plugins know of the chat changed, or a plugin came. */
function offersAgain() {
  const session = state.sessions.get(state.current);

  for (const [pre, held] of logBlocks) {
    if (!session || !pre.isConnected) logBlocks.delete(pre);
    else held.entry = blockOffers(held.block, session);
  }
}

hear('offers:changed', id => {
  if (!id) offersAgain();
  for (const [pre, { block }] of logBlocks) if (!id || block.id === id) drawLogButton(pre);
  termButtons();
});

hear('board:drawn', () => {
  const session = state.sessions.get(state.current);
  const of = session ? JSON.stringify([session.id, session.gitBranch, session.x ?? null]) : '';

  if (of !== buttonsOf) {
    buttonsOf = of;
    offersAgain();
    for (const pre of logBlocks.keys()) drawLogButton(pre);
  }

  termButtons(); // a question opened, or answered
});

hear('chat:current', () => {
  buttonsHeld.clear();
  logBlocks.clear();
});

$('#blockButtons').checked = prefs.blockButtons;

$('#blockButtons').addEventListener('change', event => {
  prefs.blockButtons = event.target.checked;
  savePrefs();
  for (const button of $('#log').querySelectorAll('.offb')) button.remove();
  blockSight.disconnect();
  logBlocks.clear();
  watchBlocks(true);
});
