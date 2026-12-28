// ---- what a press on a block answers, under it (2026-12-28) -----------------------------------------------------------
// An offer with an `answer` (blocks.js) says here what it found: the rows of a query, under that query. The board has the
// card, its place, the way to run it again and to put it away; the plugin draws in it. A card is in this page's memory
// alone: a reload has none.
//   · In the transcript it stands after its block, put back when the message is drawn again.
//   · Over Claude's terminal it is laid by over-term.js, on rows the board's plugin keeps in that very message, where the
//     block ends: this page says which message (the transcript line's uuid), where in its words, how many rows (`underSay`;
//     the server's terminals/under.mjs). By the message, so the same query in an older reply keeps nothing.
//   · With no rows to keep — a low window, a claude without the board's plugin, a block out of sight, a selection — there
//     is no card: `where` is `beside`, and the offer opens a tab of its own.
const ANSWERS_MAX = 20; // the oldest goes
// what shows of the rows at a card's round corners: the terminal's own (tokens.css's --term-bg), as Claude Code can say it;
// never the Slack cards' (lib/claude-mod/hooks/colors.mjs)
const UNDER_GROUND = { dark: '#181715', light: '#f4f3ee' };
const UNDER_GROUNDS = Object.values(UNDER_GROUND).map(ground => parseInt(ground.slice(1), 16));
const UNDER_LEAST = 24; // rows a terminal has, for one to stand in it
const UNDER_WIDE = 120; // columns, at most
const SHOWN_MS = 400; // drawn by then, once its offer is done
const KEPT_MS = 1500; // asked for and not there: it goes beside

/**
 * @typedef {object} Answer
 * @property {string} id its block's
 * @property {string} chat
 * @property {any} offer
 * @property {any} block
 * @property {{ uuid: string, ts: string, nth: number, size: number, cut: number }} spot
 * @property {number} nr
 * @property {string} key among what is laid over a terminal
 * @property {HTMLElement} el
 * @property {HTMLElement} box the offer's to draw in
 * @property {AbortController} stop
 * @property {boolean} going
 * @property {number} pressed when
 * @property {number} shown till when it is brought into sight as it grows: a press is new
 * @property {LaidBox | null} laid
 */

/** @type {Map<string, Answer>} */
const answers = new Map(); // a block's id → what stands under it, the last pressed last
let answerNr = 0;

const blockPres = msg => [...msg.querySelectorAll('.text pre')].filter(pre => !pre.closest('.ansc'));

/** Where a block ends in its message as Claude wrote it: past the whole list one in a list is in. Null when it can't be
 *  told. */
function blockCut(text, nth, said) {
  let count = -1;
  let end = 0;
  let cut = null;

  for (const token of marked.lexer(text)) {
    end += token.raw.length;

    marked.walkTokens([token], one => {
      if (one.type === 'code' && ++count === nth && one.text.trimEnd() === said.trimEnd()) cut = end;
    });
  }

  return end === text.length ? cut : null;
}

/** A block's place: the transcript line it is in, and where in its words. */
function answerSpot(block) {
  if (block.from !== 'reply') return null;
  const older = () => [...logBlocks].find(([, held]) => held.block.id === block.id)?.[0];
  const pre = blockEls.get(block.id) || older();
  const msg = pre?.closest('.msg');

  if (!msg || !hasMd) return null;
  const nth = blockPres(msg).indexOf(pre);

  const entry = state.entries.find(
    one => one.kind === 'text' && one.role === 'assistant' && one.ts === msg.dataset.ts && one.text.includes('\n'),
  );

  const cut = entry?.uuid ? blockCut(entry.text, nth, block.text) : null;

  return cut === null ? null : { uuid: entry.uuid, ts: entry.ts, nth, size: entry.text.length, cut };
}

/** Claude's terminal, where it covers the open chat's transcript. */
const answerTerm = () =>
  ($('#log').hidden &&
    terms.find(tm => tm.kind === 'claude' && tm.id && tm.exited === null && tm.sessionId === state.current)) ||
  null;

/** Whether rows can be kept in it: its claude has the board's plugin, and there is room for them. */
const canKeep = tm => !!state.sessions.get(tm.sessionId)?.terminal?.inChat && tm.xt?.rows >= UNDER_LEAST;

const answerLaid = one => terms.find(tm => one.laid && tm.laid?.boxes.get(one.key) === one.laid) || null;
const underWide = xt => Math.max(10, Math.min(UNDER_WIDE, xt.cols - 5));

/** All that stands under this drawer's messages, for its claude to keep rows for, on the ground of the look worn. */
const undersOf = tm =>
  [...answers.values()]
    .filter(one => one.laid?.rows && answerLaid(one) === tm)
    .map(({ nr, spot: { uuid, size, cut }, laid: { rows, wide } }) => ({
      ...{ nr, uuid, size, cut, rows, wide },
      ground: UNDER_GROUND[darkNow() ? 'dark' : 'light'],
    }));

/** Those told, but as its socket opens and as the look turns: they go with the look then (sayLook). */
function underSay(tm) {
  if (tm.ws?.readyState === 1) tm.ws.send(JSON.stringify({ t: 'under', keeps: undersOf(tm) }));
}

/** A card over a terminal, its rows asked for. */
function answerLay(tm, one) {
  one.laid = {
    ...{ el: one.el, nr: one.nr, wide: underWide(tm.xt), rows: 0 },
    grounds: UNDER_GROUNDS,
    needs: underSay,
  };

  layBox(tm, one.key, one.laid);
  laidMeasure(tm);
  laidPlace(tm);
}

/** A card off the terminal it is laid on, and its rows let go. */
function answerLift(one) {
  const tm = answerLaid(one);

  if (!tm) return;
  unlay(tm, one.key);
  one.laid = null;
  underSay(tm);
}

/** A card in the transcript, after its block: as it is `pressed`, both in sight. */
function answerPlace(one, pressed = false) {
  const log = $('#log');

  const pre = [...log.querySelectorAll(`.msg.assistant[data-ts="${CSS.escape(one.spot.ts)}"]`)]
    .map(msg => blockPres(msg)[one.spot.nth])
    .find(Boolean);

  const box = pre?.closest('.codefold') || pre?.closest('.codebox');

  if (!box || box.nextElementSibling === one.el) return;
  one.el.removeAttribute('style'); // what a terminal's cells made of it
  box.after(one.el);
  if (pressed) box.scrollIntoView({ block: 'nearest' }); // `scroll-margin`: its button stands on its edge
  answerSeen(one);
}

/** A card in the transcript kept in sight: as it is pressed, as much of it as its block leaves room for, the reader at
 *  that block from then on; else the end stays the end. */
function answerSeen(one) {
  const log = $('#log');

  if (!one.going && performance.now() > one.shown) {
    if (logView.atEnd) log.scrollTop = log.scrollHeight;
    return;
  }

  const from = Math.max(log.getBoundingClientRect().top, $('#shead').getBoundingClientRect().bottom);
  const to = log.getBoundingClientRect().bottom;
  const { top } = one.el.previousElementSibling.getBoundingClientRect();

  if (top < from - 1 || top > to) return; // you scrolled on
  const below = one.el.getBoundingClientRect().bottom + 14 - to;

  if (below > 0) log.scrollTop += Math.min(below, Math.max(0, top - from - 32));
  logView.atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
}

/** Each card where it belongs now: the transcript drawn again, the terminal come or gone, another chat. */
function answersStand() {
  const tm = answerTerm();

  for (const one of answers.values()) {
    const on = answerLaid(one);

    if (one.chat !== state.current) {
      if (on) answerLift(one);
      one.el.remove();
    } else if (tm) {
      if (on !== tm && canKeep(tm)) {
        answerLift(one);
        answerLay(tm, one);
      }
    } else if (!$('#log').hidden && $('#log').dataset.sid === one.chat) {
      answerLift(one);
      answerPlace(one);
    }
  }
}

const answerSizes = new ResizeObserver(seen => {
  for (const { target } of seen) {
    const one = answers.get(/** @type {HTMLElement} */ (target.parentElement)?.dataset.b);
    const tm = one && answerLaid(one);

    if (tm) {
      laidMeasure(tm);
      laidPlace(tm);
    } else if (one?.el.isConnected) answerSeen(one);
  }
});

/** The terminal has other columns: the cards too, and they may need other rows. */
function answersWide(tm) {
  const own = [...answers.values()].filter(one => answerLaid(one) === tm);

  if (!own.length) return;
  for (const one of own) one.laid.wide = underWide(tm.xt);
  laidMeasure(tm);
  underSay(tm);
}

/** @returns {Answer} */
function answerNew(offer, block, spot) {
  const el = /** @type {any} */ (html2el)(
    `<section class="ansc" data-b="${esc(block.id)}" aria-label="${esc(offer.label)}"><div class="anscn"><div class="ansbox"></div><p class="ansno" role="status" hidden></p></div></section>`,
  );

  answerNr = (answerNr % 250) + 1;

  const one = {
    ...{ id: block.id, chat: state.current, offer, block, spot },
    ...{ nr: answerNr, key: `answer ${answerNr}`, el, box: el.querySelector('.ansbox') },
    ...{ stop: new AbortController(), going: false, pressed: 0, shown: 0, laid: null },
  };

  answers.set(block.id, one);
  answerSizes.observe(el.firstElementChild);
  while (answers.size > ANSWERS_MAX) answerGone(answers.values().next().value);
  return one;
}

/** A card put away, and what it still waits for let go. */
function answerGone(one) {
  one.stop.abort();
  if (answers.get(one.id) !== one) return;
  const keyed = one.el.contains(document.activeElement);

  answerLift(one);
  answers.delete(one.id);
  answerSizes.unobserve(one.el.firstElementChild);
  one.el.remove();
  if (keyed) keysBack();
  emit('offers:changed', one.id);
}

/** The last pressed of the open chat's. */
const answerLast = () => [...answers.values()].findLast(one => one.chat === state.current);

/** ⌥⌘⇧⏎: that one put away, then the one before it. */
function hotAnswerAway() {
  const one = answerLast();

  if (one) answerGone(one);
  else note($('#shead'), 'No answer here to put away');
  return true;
}

/** The way to put one away, in its menu and in its button's. */
const awayRow = one => ({
  t: 'Put it away',
  k: one === answerLast() ? '⌥⌘⇧⏎' : undefined,
  fn: () => answerGone(one),
});

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A notch of the wheel for the program in a terminal. */
function wheelIn(tm, deltaY) {
  const screen = tm.xt.element.querySelector('.xterm-screen');
  const { left, top, width, height } = screen.getBoundingClientRect();
  const at = { clientX: left + width / 2, clientY: top + height / 2 };

  screen.dispatchEvent(new WheelEvent('wheel', { deltaY, ...at, bubbles: true, cancelable: true }));
}

let wheeledAt = 0; // you turned the wheel over a terminal: from then on it stands where you left it

document.addEventListener(
  'wheel',
  event => {
    if (event.isTrusted && /** @type {Element} */ (event.target).closest?.('.tbody')) wheeledAt = performance.now(); // wheelIn's is not
  },
  { capture: true, passive: true },
);

const answerRows = (tm, one) => laidAt(laidRows(tm), one.laid);

/** A card whose rows came below the edge brought into sight, as far as its block stays there; never after you scrolled. */
async function intoSight(tm, one) {
  for (let turn = 0, last = null; turn < 20 && answerLaid(one) === tm && wheeledAt < one.pressed; turn++) {
    const at = answerRows(tm, one);

    if (at && (at.to >= one.laid.rows - 1 || at.top < 4 || at.top === last)) return;
    last = at?.top ?? null;
    wheelIn(tm, 60);
    await pause(80);
  }
}

/** The card's rows there, or not in time. In another chat by now it goes on: they are asked for again as you come back. */
async function answerKept(tm, one) {
  if (answerLaid(one) === tm && one.laid.shown) return true;
  if (!canKeep(tm) || !tm.spots?.some(spot => spot.id === one.id)) return false;
  if (answerLaid(one) !== tm) answerLay(tm, one);

  for (const from = performance.now(); performance.now() - from < KEPT_MS;) {
    if (one.laid?.shown || state.current !== one.chat) return true;
    await pause(30);
    if (one.stop.signal.aborted) return false;
    if (performance.now() - from > KEPT_MS / 3) await intoSight(tm, one);
  }

  return false;
}

/** What it says of a run that failed, in the card. */
function answerSay(one, words) {
  const no = /** @type {HTMLElement} */ (one.el.querySelector('.ansno'));

  no.hidden = !words;
  no.textContent = words;
}

/** The menu of a card's ···: the offer's own rows, then the board's. */
const answerMenu = one => (rows, button) => {
  const box = button.getBoundingClientRect();

  ctxShow(
    [
      ...rows,
      { t: 'Run again', fn: () => void pressOffer(one.offer, one.block, { at: one.el, place: 'words' }) },
      awayRow(one),
    ],
    box.left,
    box.bottom + 4,
    'answer',
  );
};

/** An offer pressed that answers here. Rejects where there is no card to say why. */
async function answerOffer(offer, block) {
  const stood = answers.get(block.id);
  const spot = stood?.spot || answerSpot(block);
  const had = stood?.offer.plugin === offer.plugin ? stood : null; // another's has a card of its own, and nothing of this one's

  if (had) had.stop.abort();
  else if (stood) answerGone(stood);

  const one = had || answerNew(offer, block, spot);
  const stop = new AbortController();

  Object.assign(one, { offer, block, stop, going: true, pressed: performance.now() });
  answers.delete(one.id);
  answers.set(one.id, one); // the last again
  answerSay(one, '');
  emit('offers:changed', block.id);
  const tm = answerTerm();
  let where = spot ? 'words' : 'beside';

  if (spot && tm) where = (await answerKept(tm, one)) ? 'terminal' : 'beside';
  if (stop.signal.aborted) return;
  if (where === 'words') answerPlace(one, true);
  if (where === 'beside') answerGone(one);

  const at = {
    where,
    signal: where === 'beside' ? new AbortController().signal : stop.signal,
    beside: () => answerGone(one),
    menu: answerMenu(one),
  };

  try {
    await offer.answer(one.box, block, at);
    if (where === 'terminal') await pause(150); // its rows, all of them by then
    if (!stop.signal.aborted && answerLaid(one) === tm && tm && answerRows(tm, one)) await intoSight(tm, one); // scrolled away, it stays away
  } catch (error) {
    if (where === 'beside') throw error;
    if (!stop.signal.aborted) answerSay(one, error?.message || String(error));
  } finally {
    if (one.stop === stop) Object.assign(one, { going: false, shown: performance.now() + SHOWN_MS });
    emit('offers:changed', block.id);
  }
}

hear('board:drawn', answersStand);
hear('chat:current', answersStand);
