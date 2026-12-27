// ---- the status bar's fish as an agent: its line and its count (2026-12-24; Settings › General › The fish, off at first) ---
// The server says who has waited on you (server/fish/waits.mjs), and the fish says each once: one line in its own lane,
// LINE_MS of it, several as one, and never over what you do (fishMay). The count beside it stays till your reviews are
// posted. After ten minutes away its line names the chat that asks you (lane-news.js), and a press on it goes there; one on
// the fish, another line of its or its count opens its box (box.js).
const LINE_MS = 10_000;
const LINE_IDLE_MS = 3000; // since a key or a press: it never speaks as you type

const fishy = {
  open: false,
  wait: 0, // the timer of a line that could not be said yet
  line: /** @type {any} */ (null), // …of the one up: { el, timer, go: the chat a press opens }
  unread: false, // it answered with its box shut
  from: /** @type {any} */ (null), // what had the keys before the box
  shown: '', // the answer whose thing was shown on the list
};

const fishOn = () => !!state.fish;
const fishWaits = () => state.fish?.waits || [];
const fishHold = () => !fishy.open && document.querySelector('#sbSwim > :is(.lnews, .ltick, .lsign, .fsign, .fline)');

/** `since 09:40`, `since Friday`. */
const sinceSaid = at => (dayOf(at) === 'Today' ? hhmm(at) : dayOf(at));

/** Whether a line may come up now: somebody is here, and neither types nor reads what it would lie by. */
const fishMay = () =>
  document.hasFocus() &&
  !document.querySelector('dialog[open]') &&
  !fishing.until &&
  !swim.out &&
  !(inApp && state.paneVisible) &&
  Date.now() - inputAt > LINE_IDLE_MS &&
  !fishHold();

/** The stream's word on it: who waits, and whether its talk moved. */
function fishNews(data) {
  const was = state.fish;

  state.fish = data;

  if (!data) {
    if (was) fishShut();
    fishLineOff();
    clearTimeout(fishy.wait);
  }

  fishTalkNews(was?.talk, data?.talk);
  fishDraw();
  fishSpeak();
}

/** The bar's side of it, and the box when it is open. */
function fishDraw() {
  const lane = $('#sbSwim');
  let hit = lane.querySelector('.fhit');

  if (fishOn() && !hit && lane.firstChild) {
    hit = html2el('<button type="button" class="fhit"></button>');
    lane.append(hit);
  } else if (!fishOn()) hit?.remove();

  hit?.setAttribute('aria-label', fishy.open ? 'Put the fish’s box away' : 'Ask the fish');
  hit?.setAttribute('aria-expanded', String(fishy.open));
  renderBar();
  if (fishy.open) fishBoxDraw();
}

/** What the lane says of the swim, said by the button over it. */
function fishHitSays(said) {
  const hit = /** @type {HTMLElement | null} */ ($('#sbSwim').querySelector('.fhit'));
  const words = `Ask the fish — ${said.replace(/^./, first => first.toLowerCase())}`;

  if (hit && (hit.dataset.tip ?? hit.title) !== words) hit.title = words;
}

/** Its count, on the bar's left: never red, which is a chat's question. */
function fishSeg() {
  const count = fishWaits().length;

  if (!fishOn() || !(count || fishy.unread)) return [];

  const words = [
    count ? `${count}<span class="wd">&nbsp;review${count > 1 ? 's' : ''}</span>` : '',
    fishy.unread ? '<span>it answered you</span>' : '',
  ].filter(Boolean);

  const tip = count
    ? `${several(count, 'review')} asked of you, waiting two working hours or more. A press says whose`
    : 'The fish answered you. A press opens its box';

  return [
    `<button type="button" class="seg fishseg${fishy.open ? ' on' : ''}" data-fish aria-haspopup="dialog" aria-expanded="${fishy.open}" title="${esc(tip)}">${words.join('<i>·</i>')}</button>`,
  ];
}

/** What waits, unsaid so far, said once: in its box when that is open, else on the lane as soon as it may, in your working
 *  hours alone (the server's word, which it sends as they begin). */
function fishSpeak() {
  clearTimeout(fishy.wait);
  const unsaid = fishWaits().filter(one => !one.said);

  if (!unsaid.length || (!fishy.open && state.fish.hours === false)) return;

  // not before the line on coming back, which would take its place: it is said once
  if (fishy.open || (!outUi.due && fishMay() && fishWaitWords(unsaid).some(words => fishLine(words)))) {
    fishTold(unsaid);
    return;
  }

  fishy.wait = setTimeout(fishSpeak, 3000);
}

/** Who has waited, by name, the longest first: the whole of it, and a shorter one for a lane with no room for that. */
function fishWaitWords(waits) {
  const [first, ...rest] = waits;
  const since = one => esc(sinceSaid(one.since));
  const alone = `<b>${esc(first.author)}</b> has waited on #${first.number} since ${since(first)}`;

  if (!rest.length) return [alone];

  const names = [...new Set(waits.map(one => one.author))].map(name => `<b>${esc(name)}</b>`);
  const short = `${alone}, <b>${rest.length} more</b>`;

  if (rest.length === 1) {
    return [`${alone}, <b>${esc(rest[0].author)}</b> on #${rest[0].number} since ${since(rest[0])}`, short];
  }

  const all =
    names.length > 1
      ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} wait for your review`
      : `${names[0]} waits for ${waits.length} reviews`;

  return [`${all}, the first since ${since(first)}`, short];
}

function fishTold(waits) {
  for (const one of waits) one.said = true;

  api('POST', '/api/fish/said', { keys: waits.map(one => one.key) }).catch(error => {
    console.error('fish said', error); // said again after a reload, no more than that
  });
}

/** A line on the lane beside the fish. `go`: the chat a press on it opens; else its box. False when the lane has no room for
 *  it whole. */
function fishLine(html, { id: go = null, tip = 'Open the fish’s box' } = {}) {
  const lane = $('#sbSwim');

  fishLineOff();

  const el = /** @type {HTMLButtonElement} */ (
    html2el(`<button type="button" class="fline">${REST_FISH}<span${go ? ' class="asks"' : ''}>${html}</span></button>`)
  );

  el.title = tip;
  lane.append(el);

  if (el.scrollWidth > lane.clientWidth) {
    el.remove();
    return false;
  }

  fishy.line = { el, go, timer: setTimeout(fishLineEnd, LINE_MS) };
  el.addEventListener('pointerenter', () => clearTimeout(fishy.line?.timer));
  el.addEventListener('focus', () => clearTimeout(fishy.line?.timer));

  for (const type of ['pointerleave', 'blur']) {
    el.addEventListener(type, () => {
      if (fishy.line?.el === el) fishy.line.timer = setTimeout(fishLineEnd, 2500);
    });
  }

  $('#fishSay').textContent = el.textContent;
  fishRise(el);
  used('fish:line', { place: 'else' });
  noteMotion(null, 'fish:line', el.textContent);
  return true;
}

/** Its time is up: the fish goes under with it. */
function fishLineEnd() {
  const el = fishy.line?.el;

  if (!el) return;
  if (REDUCED.matches) return fishLineOff();
  fishSink();

  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, easing: EASE_OUT, fill: 'forwards' }).onfinish = () => {
    if (fishy.line?.el === el) fishLineOff();
  };
}

function fishLineOff() {
  if (!fishy.line) return;
  clearTimeout(fishy.line.timer);
  if (fishy.line.el.contains(document.activeElement)) /** @type {any} */ (document.querySelector('.fhit'))?.focus();
  fishy.line.el.remove();
  fishy.line = null;
  if (live.mode === 'line') fishStops();
}

/** Back after ten minutes away: the lane's line said by the fish. False: the lane says it. */
const fishBack = line => !!state.config?.fish?.back && !fishy.open && fishLine(line.html, line);

$('#sbSwim').addEventListener('click', event => {
  if (!fishOn() || !(/** @type {Element} */ (event.target).closest('.fhit, .swimmer, .fline'))) return;
  const go = fishy.line?.go;

  if (!go) return fishToggle();
  fishLineOff();
  outGo(go);
});
