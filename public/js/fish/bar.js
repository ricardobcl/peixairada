// ---- the status bar's fish as an agent: its line and its word (2026-12-24; Settings › General › The fish, on at first) ----
// The server says who has waited on you (server/fish/waits.mjs), and the fish says each once, by name and in your working
// hours: one line in its own lane, LINE_MS of it, several as one, and never over what you do (fishMay). What it has for you
// it says itself (2026-12-27, `fishHas`; a chip on the bar's left before, away from the fish): it comes to its post
// (status-bar.js's swimPose) and stays there, its word beside it — *2 reviews* till they are posted, *it answered you* till
// that is read —, and while it thinks it breathes the app icon's dot, cross and star. Its line opens at the same place.
// After ten minutes away its line names the chat that asks you (lane-news.js), and a press on it goes there; one on the
// fish or another line of its opens its box (box.js).
const LINE_MS = 10_000;
const LINE_IDLE_MS = 3000; // since a key or a press: it never speaks as you type

const fishy = {
  open: false,
  wait: 0, // the timer of a line that could not be said yet
  line: /** @type {any} */ (null), // …of the one up: { el, timer, go: the chat a press opens, ends }
  unread: '', // `answered` or `failed` with its box shut, or a word of yours `unsent`
  from: /** @type {any} */ (null), // what had the keys before the box
  shown: '', // the answer whose thing was shown on the list
};

const fishOn = () => !!state.fish;
const fishTalks = () => !!state.fish?.talk; // the talk is on trial: none, and its box has what waits alone
const fishAsks = () => (fishTalks() ? 'Ask the fish' : 'The fish');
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
    hit = html2el('<button type="button" class="fhit" aria-haspopup="dialog"></button>');
    hit.addEventListener('pointerenter', pat); // the fish answers the pointer, wherever on its lane
    hit.addEventListener('pointerenter', () => wavesHour()); // …and its box's sea is there by your press
    lane.append(hit);
  } else if (!fishOn()) hit?.remove();

  const words = fishHas()?.says;

  hit?.setAttribute('aria-label', fishy.open ? 'Put the fish’s box away' : `${fishAsks()}${words ? `: ${words}` : ''}`);

  hit?.setAttribute('aria-expanded', String(fishy.open));
  renderBar();
  if (fishy.open) fishBoxDraw();
}

/** What the lane says of the swim, said by the button over it. */
function fishHitSays(said) {
  const hit = /** @type {HTMLElement | null} */ ($('#sbSwim').querySelector('.fhit'));
  const words = `${fishAsks()} — ${said.replace(/^./, first => first.toLowerCase())}`;

  if (hit && (hit.dataset.tip ?? hit.title) !== words) hit.title = words;
}

/** What it has for you, at its post: its word, whether it thinks, and the same said; null for nothing. */
function fishHas() {
  if (!fishOn()) return null;
  const count = fishWaits().length;
  const thinks = fishAsking() && bar.conn;

  if (!count && !fishy.unread && !thinks && !fishy.line) return null;

  const unread =
    { answered: 'it answered you', failed: 'it could not answer', unsent: 'your word did not go' }[fishy.unread] || '';

  const words = [
    count ? `<b>${count}</b><span class="wd"> review${count > 1 ? 's' : ''}</span>` : '',
    fishy.unread ? `<span>${unread}</span>` : '',
  ].filter(Boolean);

  const says = [count ? `${several(count, 'review')} asked of you` : '', unread, thinks ? 'it is thinking' : ''].filter(
    Boolean,
  );

  const tip = thinks
    ? 'The fish is thinking about your question'
    : {
        answered: 'The fish answered you. A press opens its box',
        failed: 'The fish could not answer you. A press says why',
        unsent: 'What you said to a chat did not go. A press says why',
      }[fishy.unread] ||
      (count ? `${several(count, 'review')} asked of you, waiting two working hours or more. A press says whose` : '');

  return { words: words.join('<i>·</i>'), thinks, tip, says: says.join(', ') };
}

// The app icon's breath in the fish's own pixels: a dot, a cross, a star of eight rays
const FISH_BREATH = [
  ['.##.', '####', '####', '.##.'],
  ['..#..', '..#..', '#####', '..#..', '..#..'],
  ['...#...', '.#.#.#.', '..###..', '#######', '..###..', '.#.#.#.', '...#...'],
]
  .map(
    rows =>
      `<svg viewBox="0 0 ${rows.length} ${rows.length}" width="${rows.length}" height="${rows.length}" shape-rendering="crispEdges"><path d="${fishRuns(0, rows.length, '#', rows)}"/></svg>`,
  )
  .join('');

/** Drawn beside it (swimAt): its word, and its breath while it thinks. Both are said by the button over the lane. */
function fishBeside(lane, has) {
  let word = lane.querySelector('.fishseg');
  const was = word?._drawn;
  let breath = lane.querySelector('.fbreath');

  if (has?.words) {
    if (!word) {
      word = html2el('<span class="fishseg" aria-hidden="true"></span>');
      lane.append(word);
    }

    setHtml(word, has.words);
  } else {
    word?.remove();
    word = null;
  }

  if (has?.thinks && !breath) {
    breath = html2el(`<span class="fbreath" aria-hidden="true">${FISH_BREATH}</span>`);
    lane.append(breath);
  } else if (!has?.thinks) breath?.remove();

  lane.classList.toggle('thinks', !!has?.thinks);
  lane.classList.toggle('says', !!has?.words);
  if (word?._drawn !== was) laneSignsFit(); // fishing's and lunch's, beside it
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

/** A line on the lane, beside the fish at its post: it goes there first, and wakes there. `go`: the chat a press on it opens;
 *  else its box. False when the lane has no room for it whole. */
function fishLine(html, { id: go = null, tip = 'Open the fish’s box' } = {}) {
  const lane = $('#sbSwim');

  fishLineOff();

  const el = /** @type {HTMLButtonElement} */ (
    html2el(`<button type="button" class="fline">${REST_FISH}<span${go ? ' class="asks"' : ''}>${html}</span></button>`)
  );

  el.title = tip;
  lane.append(el);

  const words = /** @type {HTMLElement} */ (el.lastElementChild);

  if (words.offsetLeft + words.scrollWidth + 12 > lane.clientWidth) {
    el.remove();
    return false;
  }

  const line = { el, go, ends: false, timer: setTimeout(fishLineEnd, LINE_MS) };

  fishy.line = line;

  for (const type of ['pointerenter', 'focus']) el.addEventListener(type, () => line.ends || clearTimeout(line.timer));

  for (const type of ['pointerleave', 'blur']) {
    el.addEventListener(type, () => {
      if (fishy.line !== line || line.ends) return;
      clearTimeout(line.timer);
      line.timer = setTimeout(fishLineEnd, 2500);
    });
  }

  $('#fishSay').textContent = el.textContent;
  renderBar(); // to its post

  swimThere(() => {
    if (fishy.line === line) fishRise(el);
  });

  used('fish:line', { place: 'else' });
  noteMotion(null, 'fish:line', el.textContent);
  return true;
}

/** Its time is up: its words go, and the line with them once the living fish is its pixels again: one fish at a time. */
function fishLineEnd() {
  const { line } = fishy;

  if (!line || line.ends) return;
  if (REDUCED.matches) return fishLineOff();
  line.ends = true;
  fishSink();

  line.el
    .querySelector('span')
    .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: EASE_OUT, fill: 'forwards' });

  line.timer = setTimeout(function off() {
    if (live.mode) line.timer = setTimeout(off, 40);
    else fishLineOff();
  }, 220);
}

function fishLineOff() {
  if (!fishy.line) return;
  clearTimeout(fishy.line.timer);
  if (fishy.line.el.contains(document.activeElement)) /** @type {any} */ (document.querySelector('.fhit'))?.focus();
  fishy.line.el.remove();
  fishy.line = null;
  if (live.mode === 'line') fishStops();
  renderBar(); // its short word again, or off for a swim
}

/** Back after ten minutes away: the lane's line said by the fish. False, its box up: the lane says it. */
const fishBack = line => !fishy.open && fishLine(line.html, line);

$('#sbSwim').addEventListener('click', event => {
  if (!fishOn() || !(/** @type {Element} */ (event.target).closest('.fhit, .swimmer, .fline, .fishseg'))) return;
  if (event.detail > 1) return; // the second press of two: it would put away what the first opened
  const { line } = fishy;
  const go = line?.go;

  if (line) used(go ? 'fish:back' : 'fish:told', { place: 'else' });
  if (!go) return fishToggle();
  fishLineOff();
  outGo(go);
});
