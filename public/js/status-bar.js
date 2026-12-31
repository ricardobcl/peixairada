// ---- the status bar: the machine at the window's foot (2026-10-09) ------------------------------------------------
// The studies' F (Orca's): on the left what waits on you — the questions, the quiet mark, the board's chat room —, the
// faces on the chats' PRs (people.js), the fish's lane, with what it has for you beside it, and on the right the machine — a clone under way, an update to
// take, loops held back, then what the settings add: CPU, memory, Claude's memory, asked of the server every 3 s while
// shown —, the plan usage as small meters (a click: its rows in a panel over the board), the Mac kept awake and the
// clock. Always shown. Drawn when its markup changes (setHtml), from renderBoard, the usage, the awake state, the
// stream's open and error, and each stats answer.
const bar = {
  stats: {},
  conn: true,
  lost: false,
  panel: /** @type {string|null} */ (null),
  back: /** @type {HTMLElement|null} */ (null), // what had the keys as the panel opened, out of the bar
  busy: false,
  xsegs: [], // the bar slot's segments, as last drawn (barSlots)
};

const fmtBytes = bytes =>
  bytes >= 2 ** 30 ? `${(bytes / 2 ** 30).toFixed(1)} GB` : `${Math.round(bytes / 2 ** 20)} MB`;

// A meter past 90 % is red, as the plan usage's (2026-12-19; the ink and a ! before): its figure says it without colour
const hotInk = percent => (percent >= 90 ? 'var(--needs)' : 'var(--watch)');

// A quiet meter (2026-12-14, the proposal's quiet meters — CPU's and memory's): its tag and pie, its figure from
// QUIET_FROM % up and under the pointer. The figure is in the markup either way, shown by the class, so a number that
// changes every 3 s is not the bar's busiest thing while it is low.
const QUIET_FROM = 80;

const sbMeter = (label, pct, text, color, tip = `${label}: ${text}`, html = null, quiet = false) =>
  `<span class="m${quiet && !(pct >= QUIET_FROM) ? ' q' : ''}" title="${esc(tip)}"><span class="mtg">${esc(label)}</span><i style="--p:${Math.max(0, Math.min(100, pct)).toFixed(1)}%;--u:${color}"></i><b>${html ?? esc(text)}</b></span>`;

// The pixel fish (the home's, 2026-10-10), 26 × 11, head to the left: # its body, = its scales, o its eye.
const FISH = [
  '..........######..........',
  '.......############.....##',
  '.....################..###',
  '...####=####=####=####.###',
  '..##o##=####=####=#######.',
  '.###=##=####=####=######..',
  '..######=####=####=######.',
  '...#####=####=####=###.###',
  '.....################..###',
  '.......############.....##',
  '..........######..........',
];

// …and swimming in the status bar at the pace of the agents at work (2026-10-11, RunCat's cat): `#sbSwim`, a lane of
// its own outside the bar's redrawn slots, the fish an SVG of those pixels — its tail one of its own, wagging. The
// swim is one animation whose pace follows the count (swimPaceTo keeps its place), back and forth, turning at either end
// (it went off the left and came back on the right before). It never stops: nothing at work, it potters at half the pace.
// But with something for you (bar.js's fishHas, 2026-12-27) it comes to its post at the lane's left end and stays there, only
// its tail moving, its word beside it (swimPose).
// Its lips are a path of their own (m, 2026-10-11, late night): hidden, its mouth is open. The whole fish is a box
// (.fw) a pat can turn, the swimmer's own transform being the swim's.
// Boxes, not SVG groups (2026-10-13): the swimmer a span, its body (.fb) and its tail (.ft) an svg each — WebKit never
// hands an SVG group's transform to the compositor, so the tail's wag, always running, kept every frame of the board
// on the main thread (a style pass and a walk of every layer, each frame); an svg in an HTML box it does.
const fishRuns = (from, to, ch, rows = FISH) =>
  rows
    .flatMap((line, row) =>
      [...line.slice(from, to).matchAll(new RegExp(`[${ch}]+`, 'g'))].map(
        match => `M${match.index + from} ${row}h${match[0].length}v1h-${match[0].length}z`,
      ),
    )
    .join('');

const SWIM_ROWS = FISH.map((line, row) => (row === 5 ? `.mmm${line.slice(4)}` : line));

const FISH_BODY = `<path class="b" d="${fishRuns(0, 21, '#', SWIM_ROWS)}"/><path class="b m" d="${fishRuns(0, 21, 'm', SWIM_ROWS)}"/><path class="s" d="${fishRuns(0, 21, '=')}"/><path class="e" d="${fishRuns(0, 21, 'o')}"/>`;
const FISH_TAIL = `<path class="b" d="${fishRuns(21, 26, '#')}"/>`;

const SWIM_FISH =
  `<span class="swimmer" aria-hidden="true"><span class="fw"><svg class="fb" viewBox="0 0 21 11" width="21" height="11" shape-rendering="crispEdges">${FISH_BODY}</svg>` +
  `<svg class="ft" viewBox="21 0 5 11" width="5" height="11" shape-rendering="crispEdges">${FISH_TAIL}</svg>` +
  '<svg class="fflag" viewBox="0 0 11 10" width="11" height="10" shape-rendering="crispEdges"><path class="pole" d="M2 0h1v10h-1z"/><path class="b" d="M3 0h7v1h-1v1h-1v1h1v1h1v1h-7z"/></svg></span></span>'; // a goal's flag, up while one is reached (.gold)

const REST_FISH = `<svg class="restfish" viewBox="0 0 26 11" width="52" height="22" shape-rendering="crispEdges" aria-hidden="true">${FISH_BODY}${FISH_TAIL}</svg>`; // the empty list's, still

const swim = {
  n: -1,
  anim: null,
  w: 0,
  h: 0,
  food: [],
  eaten: 0,
  dart: false,
  raf: 0,
  patAt: -Infinity,
  out: false, // at lunch
  under: false, // dived: the living one is up in its box (fishDives)
  is: '', // swim, or at its `post`…
  want: '', // …or what it will be once it is back
  at: { x: 0, dir: -1 }, // where it is while it does not swim, and which way it faces
  dash: /** @type {Animation | null} */ (null), // on its way to its post
};

// The lane is the bar's free room (2026-10-11, later), so its width moves: the swim's path is the lane's width and its
// length keeps the fish's speed in pixels (92 px in 6 s, as in the 64 px lane it had), and a new width keeps where the
// fish was. One iteration is a length each way: right to left head first, turned at the left (a mirror, at once — a
// pixel fish has no frames between), left to right, turned at the right.
const SWIM_PAD = 2;
const swimEnd = width => Math.max(SWIM_PAD, width - 26 - SWIM_PAD);

const swimFrames = width => [
  { transform: `translateX(${swimEnd(width)}px) scaleX(1)` },
  { transform: `translateX(${SWIM_PAD}px) scaleX(1)`, offset: 0.5 },
  { transform: `translateX(${SWIM_PAD}px) scaleX(-1)`, offset: 0.5 },
  { transform: `translateX(${swimEnd(width)}px) scaleX(-1)` },
];

const swimMs = width => Math.max(1000, (6000 * 2 * (swimEnd(width) - SWIM_PAD)) / 92);
const swimRate = count => [0.5, 1, 1.35, 1.9, 2.3][Math.min(count, 4)] + Math.max(0, count - 4) * 0.45;
// The pace is the swim's length, not its playback rate (2026-10-13): a rate other than 1 had WebKit resolve the swim on
// the main thread every frame. A new pace or a new lane keeps where the fish is in its loop, at the new length.
const swimLen = () => swim.anim.effect.getTiming().duration;

function swimPaceTo(width = swim.w) {
  const anim = swim.anim;
  const oldLength = swimLen();
  const progress = (anim.currentTime % oldLength) / oldLength;
  const newLength = swimMs(width) / swimPace();

  if (Math.abs(newLength - oldLength) < 1) return;
  anim.effect.updateTiming({ duration: newLength });
  anim.currentTime = progress * newLength;
}

new ResizeObserver(() => {
  const lane = $('#sbSwim');
  const anim = swim.anim;
  const width = lane.clientWidth;

  if (!width || width === swim.w || !swim.is) return;

  if (anim) {
    anim.effect.setKeyframes(swimFrames(width));
    swimPaceTo(width);
  } else if (swim.is === 'swim') {
    swim.at.x = swimEnd(width) / 2; // still, but in the lane
    swimStand(lane);
  }

  swim.w = width;
}).observe($('#sbSwim'));

// ---- swimming, or at its post ----
const FISH_POST = 28; // its left edge at its post, px: where its line has it too (.fline), and the living one room to grow

/** Where it stands while it does not swim. */
const swimStand = lane => {
  const { x, dir } = swim.at;

  lane.querySelector('.swimmer').style.transform = `translate(${x}px, 0) scaleX(${-dir})`;
};

/** The swim on again, from `at` and the way it faces. */
function swimOn(lane, at) {
  const width = lane.clientWidth || 64;
  const way = swimEnd(width) - SWIM_PAD;
  const along = way ? Math.min(1, Math.max(0, (at.x - SWIM_PAD) / way)) : 0;
  const duration = swimMs(width) / swimPace();
  const fish = lane.querySelector('.swimmer');

  fish.style.transform = '';
  swim.w = width;
  swim.anim = fish.animate(swimFrames(width), { duration, iterations: Infinity, id: 'swim' });
  swim.anim.currentTime = duration * (at.dir < 0 ? (1 - along) / 2 : (1 + along) / 2);
}

/** What it does from now on: `swim`, or stand at its `post`, from where it is. `soon`: there at once, not seen on its way.
 *  Out at lunch or under, it does so once it is back. Under reduced motion it stands still, mid-lane or at its post. */
function swimPose(is, soon = false) {
  swim.want = is;
  if (is === swim.is && !soon) return;
  if ((swim.out || swim.under) && swim.is) return;

  const lane = $('#sbSwim');
  const fish = lane.querySelector('.swimmer');
  const first = !swim.is;
  const from = first ? { x: swimEnd(lane.clientWidth || 64) / 2, dir: -1 } : fishAt(); // the lane's middle, heading left
  const still = soon || first || REDUCED.matches || document.hidden;

  swim.is = lane.dataset.is = is;
  swim.dash?.cancel();
  swim.anim?.cancel();
  swim.anim = null;
  swimFed(lane);
  noteMotion(null, `fish:${is}`);

  if (is === 'swim' && !REDUCED.matches) swimOn(lane, from);
  else {
    swim.at = is === 'post' ? { x: FISH_POST, dir: 1 } : { x: swimEnd(lane.clientWidth || 64) / 2, dir: -1 };
    swimStand(lane);
  }

  if (!still && is === 'post') swimDash(lane, fish, from);
}

/** Back in its lane, there at once: what it is to do now, and a swim again if motion was let on meanwhile. */
const swimAgain = () => {
  if (swim.want !== swim.is || (swim.is === 'swim' && !swim.anim && !REDUCED.matches)) swimPose(swim.want, true);
};

/** To its post from where it was, head first, the farther the faster: half a second at most. There it turns to its word. */
function swimDash(lane, fish, from) {
  const far = Math.abs(from.x - FISH_POST);

  if (far < 3) return;
  const face = from.x > FISH_POST ? 1 : -1;

  lane.classList.add('dashes');

  const dash = (swim.dash = fish.animate(
    [
      { transform: `translate(${from.x}px, 0) scaleX(${face})` },
      { transform: `translate(${FISH_POST}px, 0) scaleX(${face})` },
    ],
    { duration: Math.min(520, Math.max(180, far * 1.1)), easing: 'cubic-bezier(.3, 0, .2, 1)', id: 'dash' },
  ));

  dash.onfinish = dash.oncancel = () => {
    if (swim.dash !== dash) return;
    swim.dash = null;
    lane.classList.remove('dashes');
  };
}

/** `then` once it is at its post: now, or as it gets there. */
const swimThere = then => (swim.dash ? swim.dash.finished.then(then, then) : then());

// macOS's switch flipped while it swims (REDUCED is of a later part)
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
  if (swim.is) swimPose(swim.is, true);
});

/** The fish at the pace of `working` (chats and their agents at work), or at half of it while you are gone fishing
 *  (`until`: when that ends); at its post with something for you — the lane's name saying which, in words, as its tooltip
 *  does: the fish itself is hidden from a reader. */
function swimAt(working, until = 0) {
  const lane = $('#sbSwim');

  if (!lane) return;

  if (!lane.firstChild) {
    lane.innerHTML = SWIM_FISH;
    lane.firstChild.addEventListener('pointerenter', pat);
  }

  const has = fishHas();
  const count = until ? 0 : working;
  const atWork = working ? `${working} at work` : 'Nothing at work';

  const is = has ? 'post' : 'swim';

  const does = has
    ? has.thinks && !has.words
      ? 'the fish is thinking'
      : 'the fish has something for you'
    : count
      ? 'the fish swims at their pace'
      : 'the fish potters at half pace';

  // gold, a flag on its back, while a goal is reached whose chat you have not opened since (2026-12-29)
  const won = goalsWon();

  const reached = won.length
    ? `Goal reached: ${won[0].aim}${won.length > 1 ? `, and ${won.length - 1} more` : ''}. `
    : '';

  lane.classList.toggle('gold', !!won.length);

  const said = `${reached}${atWork} — ${until ? `gone fishing till ${hhmm(until)}, ` : ''}${until && is === 'swim' ? 'so ' : ''}${does}`;

  if ((lane.dataset.tip ?? lane.title) !== said) lane.title = said; // under the pointer the title is the tip's (tip.js)
  if (lane.getAttribute('aria-label') !== said) lane.setAttribute('aria-label', said);
  fishHitSays(has ? `${reached}${has.tip}` : said);
  fishBeside(lane, has);

  const paced = count !== swim.n;

  if (paced) {
    swim.n = count;
    lane.classList.toggle('rest', !count);
    lane.style.setProperty('--wag', count ? `${Math.max(0.14, 0.5 / Math.sqrt(count))}s` : '1.6s');
    noteMotion(null, 'swim', count);
  }

  swimPose(is);
  if (paced && swim.anim) swimPaceTo();
}

// The seabed (2026-11-01, round XIX's W2; a switch, off by default): the lane's floor is your day, from the first turn to
// the end of a working day or now. Its height is how many chats were at work in each five minutes, red flecks along the
// top where one sat waiting on you. Change-blind by design: drawn once a minute, one canvas, nothing moves, and nothing
// in it asks for your eye. Hover says the hour in the lane's tooltip. Blocked minutes are never made a score.
const BED_STEP = 5 * 60_000;
const BED_SPAN = 8 * 3600e3;
const BED_EVERY_MS = 60_000;

const bed = { day: null, at: 0, busy: false, cols: null };

async function bedLoad(force) {
  if (!prefs.laneBed) {
    if (bed.cols) bedDraw();
    return;
  }

  if (bed.busy || document.hidden || (!force && Date.now() - bed.at < BED_EVERY_MS)) return;
  bed.busy = true;

  try {
    bed.day = await api('GET', `/api/today?since=${new Date().setHours(0, 0, 0, 0)}`);
    bed.at = Date.now();
  } catch {
    // the server away: the bed as last drawn, and asked again on the next tick (bed.at unmoved)
  } finally {
    bed.busy = false;
  }

  bedDraw();
}

function bedCols() {
  const spans = (bed.day?.chats || []).flatMap(chat => chat.spans || []).filter(span => span.from);
  const now = Date.now();

  if (!spans.length) return null;

  const hour = 3600e3;
  const midnight = new Date().setHours(0, 0, 0, 0);
  const first = Math.max(midnight, Math.min(...spans.map(span => Date.parse(span.from))));

  const start = Math.floor(first / hour) * hour;
  const end = Math.max(start + BED_SPAN, now + hour / 2);
  const count = Math.ceil((end - start) / BED_STEP);

  const cols = Array.from({ length: count }, () => ({ w: 0, a: 0 }));

  for (const chat of bed.day.chats) {
    for (const kind of ['w', 'a']) {
      // a chat counts once in a column, however many spans it had there
      const hit = new Set();

      for (const span of chat.spans || []) {
        if (span.k === kind && span.from) {
          const from = Math.max(start, Date.parse(span.from));
          const to = span.to ? Date.parse(span.to) : now;

          for (
            let column = Math.floor((from - start) / BED_STEP);
            column <= Math.min(count - 1, Math.floor((to - 1 - start) / BED_STEP));
            column++
          ) {
            if (column >= 0) hit.add(column);
          }
        }
      }

      for (const column of hit) cols[column][kind]++;
    }
  }

  return { start, end, n: count, cols };
}

function bedDraw() {
  const lane = $('#sbSwim');

  if (!lane?.firstChild) return;
  let canvas = lane.querySelector('canvas.bed');

  if (!prefs.laneBed) {
    canvas?.remove();
    bed.cols = null;
    lane.onpointermove = null;
    return;
  }

  bed.cols = bedCols();

  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'bed';
    canvas.setAttribute('aria-hidden', 'true');
    lane.prepend(canvas);

    lane.onpointermove = event => {
      if (!bed.cols || !prefs.laneBed) return;

      const index = Math.floor((event.offsetX / bed.w) * bed.cols.n);
      const col = bed.cols.cols[index];

      const at = /** @type {HTMLElement} */ (event.target);

      if (!col || (at !== lane && at !== canvas && !at.matches('.fhit'))) return;

      (at === canvas ? lane : at).title =
        `${new Date(bed.cols.start + index * BED_STEP).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}: ${col.w} at work${col.a ? `, ${col.a} waiting on you` : ''}`;
    };
  }

  const width = (bed.w = lane.clientWidth);
  const height = lane.clientHeight;
  const dpr = devicePixelRatio || 1;

  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const context = canvas.getContext('2d');

  context.scale(dpr, dpr);
  context.clearRect(0, 0, width, height);
  if (!bed.cols) return;

  const css = getComputedStyle(lane);
  const bw = width / bed.cols.n;

  context.fillStyle = css.getPropertyValue('--muted');
  context.globalAlpha = 0.3;

  bed.cols.cols.forEach((col, index) => {
    const barHeight = Math.min(height - 3, col.w * 3.2);

    if (barHeight) context.fillRect(index * bw, height - barHeight, Math.max(1, bw - 0.5), barHeight);
  });

  context.globalAlpha = 1;
  context.fillStyle = css.getPropertyValue('--needs');

  bed.cols.cols.forEach((col, index) => {
    if (col.a) context.fillRect(index * bw, 0, Math.max(1.5, bw - 0.5), 2);
  });

  noteMotion(null, 'bed:draw', bed.cols.n);
}

$('#laneBed').checked = !!prefs.laneBed;

$('#laneBed').addEventListener('change', event => {
  prefs.laneBed = event.target.checked;
  savePrefs();
  bedDraw();
  bedLoad(true);
});

new ResizeObserver(() => {
  if (prefs.laneBed && bed.cols) bedDraw();
}).observe($('#sbSwim'));

new MutationObserver(() => {
  if (prefs.laneBed && bed.cols) bedDraw();
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-theme', 'data-frame'],
});

// It eats (2026-10-11, late night): now and then it blurps a bubble or three out ahead of it and swims after them — its
// mouth open for the last few pixels, darting the last DART_PX at DART times its pace — and gulps each one it reaches,
// the bubble drawn into its mouth and its body swelling; every third one gulped, a burp rises. One it turned away from
// rises and pops after FOOD_MS. The pointer on it is a pat: it wiggles, and blurps one if none is out. Where its mouth
// is comes from the swim's own clock (fishAt), never a rect, so the frame loop (feed) reads no layout; it runs only
// while a bubble is out. None of it under reduced motion: there is no swim to chase with.
const DART = 3;
const DART_PX = 10;
const FOOD_MS = 12_000;
const SPIT_MS = 420;

const fishAt = () => {
  if (!swim.anim) return swim.at;
  const length = swimLen();
  const progress = (swim.anim.currentTime % length) / length;
  const end = swimEnd(swim.w);

  return progress < 0.5
    ? { x: end + (SWIM_PAD - end) * progress * 2, dir: -1 }
    : { x: SWIM_PAD + (end - SWIM_PAD) * (progress - 0.5) * 2, dir: 1 };
};

const mouthOf = fish => fish.x + (fish.dir < 0 ? 1 : 25); // its lips' front pixel, whichever way it faces
const swimPace = () => swimRate(Math.max(0, swim.n)) * (swim.dart ? DART : 1);

function blurp(count = 1 + Number(Math.random() < 0.35) + Number(Math.random() < 0.12)) {
  const lane = $('#sbSwim');

  if (!swim.anim || swim.food.length || !lane || swimHid(lane)) return false;

  const fish = fishAt();
  const mouth = mouthOf(fish);
  const room = fish.dir < 0 ? mouth - SWIM_PAD - 1 : swimEnd(swim.w) + 25 - mouth;
  const d0 = 16 + Math.random() * 12;

  const at = [];

  for (let index = 0; index < count; index++) {
    const distance = Math.min(d0 + index * 8, room - 4);

    if (distance < 8 || at.includes(mouth + fish.dir * distance)) break;
    at.push(mouth + fish.dir * distance);
  }

  if (!at.length) return false;
  swim.h = lane.clientHeight;
  at.forEach((left, index) => setTimeout(() => spit(lane, left), index * 150));
  noteMotion(null, 'blurp', at.length);
  return true;
}

function spit(lane, left) {
  // out of its mouth to `left`, where it bobs
  if (!swim.anim) return;

  const mouth = mouthOf(fishAt());
  const size = 3 + Math.round(Math.random() * 2);
  const top = Math.round(swim.h / 2 + Math.random() * 3 - 2);
  const el = document.createElement('i');

  el.className = 'bub food';
  el.style.cssText = `left: ${left - size / 2}px; top: ${top - size / 2}px; width: ${size}px; height: ${size}px`;
  lane.append(el);

  el.animate(
    [
      { transform: `translate(${mouth - left}px, ${swim.h / 2 - top}px) scale(.3)`, opacity: 0 },
      { opacity: 0.95, offset: 0.2 },
      { transform: 'none', opacity: 0.95 },
    ],
    { duration: SPIT_MS, easing: EASE_OUT, fill: 'forwards' },
  );

  swim.food.push({ el, x: left, y: top, born: performance.now() });
  swim.raf ||= requestAnimationFrame(feed);
}

function feed() {
  swim.raf = 0;
  const lane = $('#sbSwim');

  if (!swim.anim) return;

  const fish = fishAt();
  const mouth = mouthOf(fish);
  const now = performance.now();

  let near = Infinity;

  for (const bubble of [...swim.food]) {
    const ahead = (bubble.x - mouth) * fish.dir; // how far before its mouth

    if (ahead <= 1 && ahead > -10) gulp(bubble, mouth, lane);
    else if (now - bubble.born > FOOD_MS) lose(bubble);
    else if (ahead > 0) near = Math.min(near, ahead);
  }

  lane.classList.toggle('open', near < 6);

  if (near < DART_PX !== swim.dart) {
    swim.dart = !swim.dart;
    swimPaceTo();
    if (swim.dart) noteMotion(null, 'dart');
  }

  if (swim.food.length) swim.raf = requestAnimationFrame(feed);
}

function gulp(bubble, mouth, lane) {
  swim.food.splice(swim.food.indexOf(bubble), 1);
  const from = getComputedStyle(bubble.el).transform;

  bubble.el.getAnimations().forEach(anim => anim.cancel());

  bubble.el.animate(
    [
      { transform: from, opacity: 0.95 },
      { transform: `translate(${mouth - bubble.x}px, ${swim.h / 2 - bubble.y}px) scale(.2)`, opacity: 0 },
    ],
    { duration: 110, easing: EASE_OUT, fill: 'forwards' },
  ).onfinish = () => bubble.el.remove();

  lane
    .querySelector('.fb')
    .animate([{ transform: 'none' }, { transform: 'scale(1.1, 1.25)', offset: 0.35 }, { transform: 'none' }], {
      duration: 320,
      easing: EASE_OUT,
    });

  noteMotion(null, 'gulp', ++swim.eaten);
  if (swim.eaten % 3 === 0) setTimeout(burp, 600);
}

/** Whether it is not to be seen in its lane: at lunch, or alive in its box. */
const swimHid = lane => swim.out || swim.under || lane.classList.contains('fup');

/** What it had to eat is let go of, as it does something else. */
function swimFed(lane) {
  for (const bubble of [...swim.food]) lose(bubble);
  swim.dart = false;
  lane.classList.remove('open');
}

function lose(bubble) {
  swim.food.splice(swim.food.indexOf(bubble), 1);

  bubble.el.animate(
    [
      { transform: 'none', opacity: 0.95 },
      { transform: 'translateY(-9px) scale(1.4)', opacity: 0 },
    ],
    { duration: 700, easing: EASE_OUT, fill: 'forwards' },
  ).onfinish = () => bubble.el.remove();
}

function burp() {
  // a bubble rising from its mouth, whichever way it faces
  const lane = $('#sbSwim');

  if (!swim.anim || document.hidden || swimHid(lane)) return;

  const fish = fishAt();
  const bubble = document.createElement('i');

  bubble.className = 'bub';
  bubble.style.left = `${mouthOf(fish) - 2}px`;
  bubble.style.top = `${swim.h / 2 - 3}px`;
  lane.append(bubble);

  bubble.animate(
    [
      { transform: 'translate(0, 0) scale(.5)', opacity: 0 },
      { opacity: 0.9, offset: 0.15 },
      { transform: `translate(${fish.dir * 4}px, -12px) scale(1)`, opacity: 0 },
    ],
    { duration: 1400, easing: 'ease-out', fill: 'forwards' },
  ).onfinish = () => bubble.remove();

  noteMotion(null, 'burp');
}

// Out to lunch (2026-10-18; lunchBar): the fish swims off the bar the way it faces, its swim held where it was; back, the
// swim goes on and the fish swims in from behind — fed, round-bellied a while, and it burps. Seen or not: away (the
// screen locked, the page hidden) it is simply gone, and under reduced motion it simply is or is not.
function swimOff(seen = true) {
  const lane = $('#sbSwim');

  if (!lane?.firstChild || swim.out) return;
  swim.out = true;
  noteMotion(null, 'lunch:off');

  if (!seen || REDUCED.matches) {
    lane.classList.add('out');
    return;
  }

  const fish = fishAt();
  const distance = fish.dir < 0 ? fish.x + 34 : lane.clientWidth - fish.x + 8;

  swim.anim?.pause();

  lane.querySelector('.fw').animate([{ transform: 'none' }, { transform: `translateX(${-distance}px)` }], {
    duration: Math.max(500, distance * 9),
    easing: 'ease-in',
  }).onfinish = () => {
    if (swim.out) lane.classList.add('out');
  };
}

function swimBack(fed) {
  const lane = $('#sbSwim');

  if (!lane?.firstChild || !swim.out) return;
  swim.out = false;
  lane.classList.remove('out');
  noteMotion(null, fed ? 'lunch:fed' : 'lunch:in');
  swimAgain();
  if (REDUCED.matches) return;
  swim.anim?.play();

  const fish = fishAt();
  const distance = fish.dir < 0 ? lane.clientWidth - fish.x + 8 : fish.x + 34;
  const ms = Math.max(600, distance * 10);

  lane
    .querySelector('.fw')
    .animate([{ transform: `translateX(${distance}px)` }, { transform: 'none' }], { duration: ms, easing: EASE_OUT });

  if (!fed) return;

  lane
    .querySelector('.fb')
    .animate(
      [{ transform: 'scale(1.08, 1.3)' }, { transform: 'scale(1.08, 1.3)', offset: 0.85 }, { transform: 'none' }],
      { duration: 9000, easing: EASE_OUT },
    );

  setTimeout(burp, ms + 300);
}

// Its box (2026-12-27): one fish, so it goes there under the bar. Pressed, it tips over and dives where it is as the living
// one comes up in its water (body.js calls both); the box shut, it jumps out where it dived, or at its post. Under reduced
// motion it is simply gone, and there again.
function fishDives() {
  const lane = $('#sbSwim');

  if (!lane?.firstChild || swim.under || swim.out) return;
  swim.under = true;
  swim.dash?.finish();
  swim.anim?.pause();
  swimFed(lane);
  noteMotion(null, 'fish:dive');

  // …or it went from beside its line, where it was the living one already
  if (REDUCED.matches || document.hidden || lane.classList.contains('fup')) {
    lane.classList.add('fup');
    return;
  }

  const dive = lane.querySelector('.fw').animate(
    [
      { transform: 'none' },
      { transform: 'translateY(-3px) rotate(10deg)', offset: 0.3 },
      { transform: 'translate(-9px, 32px) rotate(-58deg)' }, // its head is to the left in here, whichever way it faces
    ],
    { duration: 190, easing: 'ease-in', fill: 'forwards', id: 'dive' },
  );

  dive.onfinish = () => {
    if (swim.under) lane.classList.add('fup');
    dive.cancel();
  };
}

/** The living one is gone: this one is back. `there`: it went under in its box, over this end of the lane, and that is
 *  where it comes out. */
function fishJumps(from = null) {
  const lane = $('#sbSwim');

  lane.classList.remove('fup');
  if (!swim.under) return;
  swim.under = false;
  noteMotion(null, 'fish:jump');
  for (const anim of lane.querySelector('.fw').getAnimations()) if (anim.id === 'dive') anim.cancel();
  swimAgain();
  if (REDUCED.matches) return;

  if (from && swim.anim) {
    swim.anim.cancel();
    swimOn(lane, from);
  } else swim.anim?.play();

  lane
    .querySelector('.fw')
    .animate(
      [
        { transform: 'translate(7px, 30px) rotate(50deg)' },
        { transform: 'translateY(-4px)', offset: 0.6 },
        { transform: 'none' },
      ],
      { duration: 260, easing: 'ease-out', id: 'jump' },
    );
}

function pat() {
  const now = performance.now();
  const lane = $('#sbSwim');

  if (REDUCED.matches || swimHid(lane) || now - swim.patAt < 1200) return;
  swim.patAt = now;

  lane
    .querySelector('.fw')
    .animate(
      [
        { transform: 'none' },
        { transform: 'rotate(-14deg)' },
        { transform: 'rotate(10deg)' },
        { transform: 'rotate(-5deg)' },
        { transform: 'none' },
      ],
      { duration: 560, easing: EASE_OUT },
    );

  lane.querySelector('.ft').animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(.4)' }], {
    duration: 70,
    iterations: 8,
    direction: 'alternate',
  });

  noteMotion(null, 'pat');
  setTimeout(() => blurp(1), 400);
}

setInterval(() => {
  // now and then a blurp — and the empty list's fish (renderSessionList), resting, a bubble from its mouth
  const nf = !document.hidden && !REDUCED.matches && document.querySelector('#slist > .none .nfish');

  if (nf && Math.random() < 0.5) {
    const bubble = document.createElement('i');

    bubble.className = 'bub';
    bubble.style.left = '3px';
    bubble.style.top = '8px';
    nf.append(bubble);

    bubble.animate(
      [
        { transform: 'translate(0, 0) scale(.5)', opacity: 0 },
        { opacity: 0.9, offset: 0.15 },
        { transform: 'translate(-6px, -18px) scale(1)', opacity: 0 },
      ],
      { duration: 1600, easing: 'ease-out', fill: 'forwards' },
    ).onfinish = () => bubble.remove();
  }

  const lane = $('#sbSwim');

  if (document.hidden || !lane || REDUCED.matches) return;
  if (Math.random() < (lane.classList.contains('rest') ? 0.5 : 0.35)) blurp();
}, 2600);

// A mute shows (2026-11-01, round XIX's S7; an inhibit must be unmistakable, as the FAA has it), and every quiet with it
// (2026-12-14, the proposal's quiet): one chip, right after the questions, for whatever keeps the board from calling you
// — notifications off (a slash through the menu bar's fish too), refused by macOS, or gone fishing (its sign stays in the lane) —,
// the stronger named, the other counted and in its tooltip. A click ends the one it names, as each ends anywhere.
// Notifications off says how long past the first hour and nods once as each hour turns, so one left on by accident
// gets noticed.
const QUIET = {
  notify: hours => ({
    said: `notifications off${hours ? ` · ${hours}h` : ''}`,
    tip: `Notifications are off${hours ? ` for ${hours} h` : ''}: chats still count here, no banner comes`,
    end: 'to turn them on',
  }),
  refused: () => ({
    said: 'macOS blocks notifications',
    tip: 'macOS does not let peixAIrada notify you: chats still count here, no banner comes',
    end: 'to open System Settings',
  }),
  fishing: () => ({
    said: `quiet till ${hhmm(fishing.until)}`,
    tip: `Gone fishing till ${hhmm(fishing.until)}: questions still ring, the rest waits and arrives as one`,
    end: 'to come back now',
  }),
};

function quietSeg() {
  if (state.notifications) {
    if (prefs.mutedAt) {
      delete prefs.mutedAt;
      savePrefs();
    }

    quietSeg.h = 0;
  } else if (!prefs.mutedAt) {
    prefs.mutedAt = Date.now();
    savePrefs();
  }

  const hours = state.notifications ? 0 : Math.floor((Date.now() - prefs.mutedAt) / 3600e3);

  const whys = /** @type {(keyof typeof QUIET)[]} */ (
    [!state.notifications ? 'notify' : state.refused && 'refused', fishing.until && 'fishing'].filter(Boolean)
  );

  if (!whys.length) return [];

  if (!state.notifications && hours > (quietSeg.h ?? hours) && !REDUCED.matches) {
    requestAnimationFrame(() => {
      noteMotion(null, 'mute:remind', hours);

      $('#sbLeft .mute')?.animate([{ transform: 'none' }, { transform: 'translateY(-3px)' }, { transform: 'none' }], {
        duration: 420,
        easing: SPRING,
      });
    });
  }

  if (!state.notifications) quietSeg.h = hours;
  const [first, ...more] = whys.map(why => QUIET[why](hours));

  const tip = `${first.tip} — click ${first.end}${more.map(one => `. Also ${one.tip.charAt(0).toLowerCase()}${one.tip.slice(1)}`).join('')}`;

  return [
    `<button class="seg mute" data-quiet="${whys[0]}" title="${esc(tip)}">${ICON.bellOff}<span class="wd">${esc(first.said)}</span>${more.length ? `<s>+${more.length}</s>` : ''}</button>`,
  ];
}

// The chats asking you, longest wait first (2026-11-01, round XIX's S4): the bar's count and its list, the launcher's
// too — the ones on the board, as the Dock counts them, so the count and the list cannot disagree.
const askingNow = () =>
  [...state.sessions.values()].filter(session => heardFrom(session) && askingLoud(session)).sort(byWait);

/** The list a click on the count opens (2026-12-14, the proposal's asking list; it walked to the next before): a row a
 *  chat, longest wait first — its state's glyph, its project and title, how long, and what it asks where the board
 *  can read it. A row opens its chat. */
function askPanel() {
  const asks = askingNow();

  const rows = asks.map(
    session =>
      `<button type="button" class="sbask" data-ask="${esc(session.id)}" style="${repoStyle(chatColor(session))}" title="${esc([projSaid(session), session.title].filter(Boolean).join(' · '))} — open it"><i data-rank="asking" aria-hidden="true"></i><span class="t">${projSaid(session) ? `<b>${projIcon(session.project)}${esc(session.project)}</b>` : ''}${chatIcon(session)}${ticks(esc(session.title))}</span><time data-at="${esc(new Date(askedAt(session)).toISOString())}"></time><span class="q">${esc(askWords(session))}</span></button>`,
  );

  return rows.length
    ? `<div class="sbpanel left askp" role="dialog" aria-label="Asking you" tabindex="-1"><div class="uhd"><span>asking you</span><span>longest wait first</span></div>${rows.join('')}${sitOffer(' askgo', 0, asks)}</div>`
    : '';
}

/** The bar's panel in its own box (2026-12-01, the review; any panel's since 2026-12-14): redrawn when its own markup
 *  changes, never with the bar's machine numbers — and a control of it that had the keys has them again after a
 *  redraw. */
function drawBarPanel() {
  const box = $('#sbPanel');
  const had = box.contains(document.activeElement) ? document.activeElement : null;

  const which =
    had &&
    (had.matches('.sbpanel')
      ? '.sbpanel'
      : [
          'data-ug',
          'data-ugs',
          'data-ugspan',
          'data-ugfit',
          'data-track',
          'data-uopen',
          'data-utable',
          'data-ask',
          'data-awake',
        ]
          .filter(name => had.hasAttribute(name))
          .map(name => `[${name}="${CSS.escape(had.getAttribute(name))}"]`)[0]);

  setHtml(
    box,
    bar.panel === 'usage' ? usagePanel() : bar.panel === 'ask' ? askPanel() : bar.panel === 'awake' ? awakePanel() : '',
  );

  if (bar.panel === 'ask') fillAges(box);
  if (which && !box.contains(had)) /** @type {HTMLElement} */ (box.querySelector(which))?.focus();

  // the app's pages go down under it, as under a dialog, and back once it is put away (2026-12-03): a page of the pane
  // is a native view over the chat column, and the panel rises into the column's right end, where a split puts its page
  if (!!box.firstElementChild !== !!drawBarPanel.up) {
    drawBarPanel.up = !!box.firstElementChild;
    repostPane();
  }
}

// GitHub not read (2026-12-31): why, in the words for what to do about it, and since when; the bar's segment and Home's
// line. Amber: it is yours to mend, and no chat asks.
const BLIND = {
  login: ['gh auth login', 'gh is not signed in: run gh auth login in a terminal'],
  gh: ['gh is not installed', 'gh, GitHub’s command line, is not installed: brew install gh, then gh auth login'],
  limit: ['its limit is reached', 'GitHub’s limit for you is reached for now'],
  net: ['no network', 'There is no network'],
};

function blindSaid() {
  const { kind, why, since } = state.blind;
  const [word, what] = BLIND[kind] || ['', why];
  const day = since ? dayIn(since) : '';

  return {
    head: `GitHub not read${since ? ` since ${day === 'today' ? '' : `${day} `}${hhmm(since)}` : ''}`,
    word,
    what,
    old: since ? 'The PRs here stand as they were then' : 'Nothing here says how a PR stands',
  };
}

function blindSeg() {
  if (!state.blind) return '';
  const { head, word, what, old } = blindSaid();

  return `<button class="seg blind" title="${esc(`${what}. ${old}. Click to ask again`)}">${BANG}<span class="wd">${esc(head)}${word ? ` · ${esc(word)}` : ''}</span></button>`;
}

const blindAsk = () =>
  api('POST', '/api/prs/again', {}).catch(error => note($('#sbar .blind'), `Not asked: ${error.message}`, true));

/** Jira's refusal of your token (2026-12-31): amber as well, and a click opens where another is pasted. */
const jiraSeg = () =>
  state.jiraRefused
    ? `<button class="seg blind jira" title="${esc(`Jira says: ${state.jiraRefused}. A token lasts a year at most; until it has a new one, a chat’s tickets are old, or not shown. Click for Settings › Jira`)}">${BANG}<span class="wd">Jira refused your token</span></button>`
    : '';

function renderBar() {
  if (!state.snapshots) return;

  const all = [...state.sessions.values()];

  const asks = askingNow();
  const ask = asks.length;
  const askWait = ask ? waitWord(Date.now() - askedAt(asks[0])) : ''; // the longest wait (2026-11-01, round XIX's S4)

  if (!ask && bar.panel === 'ask') bar.panel = null; // the last one answered: nothing left to list

  // The two sides by scope (2026-12-14, the proposal's sides): on the left what waits on you — the questions first,
  // then the quiet mark, then the chat room —, on the right the machine, its news first — a clone, the board's update,
  // the loops held back — where the lane already flexes, then its meters, the plan usage, the cup and the clock. The
  // connection is the rail's fish (rail.js; the bar's first segment until 2026-12-13).
  const left = [
    // the live chats and the drawers and shells went (2026-10-11, later); what waits on you stays, only while there is
    // one — in the words the lanes use (2026-10-12: *asking* before). Next, which named what to read too, went
    // (2026-11-25): the questions' count is back on its own. What is watching went too (2026-12-12): each card's light
    // says it.
    ...(ask
      ? [
          `<button class="seg ask${bar.panel === 'ask' ? ' on' : ''}" data-panel="ask" aria-haspopup="dialog" aria-controls="sbPanel" aria-expanded="${bar.panel === 'ask'}" title="Chats waiting on your answer${askWait ? `, the longest ${askWait}` : ''} — a click lists them, longest wait first"><em>${rn('asking', ask)} asking${askWait ? ` · ${askWait}` : ''}</em></button>`,
        ]
      : []),
    ...quietSeg(),
    chatSeg(), // the chat (2026-10-17)
  ];

  const right = [
    // what you tick, pin or name is taken all the same, and goes with the server if it stops before a save
    ...(state.unsaved
      ? [
          `<span class="seg unsaved" title="${esc(`The board can’t write its state file: ${state.unsaved}. What you tick, pin or name is kept until the server stops, and saved once it can be; it tries again every minute`)}">${BANG}<span class="wd">not saving: ${esc(state.unsaved)}</span></span>`,
        ]
      : []),
    blindSeg(),
    jiraSeg(),
    ...lostSeg(),
    ...(state.config?.error
      ? [
          `<button class="seg unsaved" id="sbSetup" title="${esc(`${state.config.error}. ${state.config.unread ? 'The board started without it: the defaults stand and nothing runs by itself' : 'The board keeps what it had'} until the file reads — click for Settings › Projects`)}">${BANG}<span class="wd">setup not read</span></button>`,
        ]
      : []),
    ...[...state.clones.values()].map(
      clone =>
        `<span class="seg cl" title="gh repo clone ${esc(clone.ref)} into ${esc(homePath(clone.dir))} — ${esc(cloneSays(clone))}">${ICON.download}<span class="wd">cloning <b>${esc(clone.ref)}</b></span><i style="--p:${(clone.percent || 0) / 100}"></i>${clone.percent || 0}%</span>`,
    ),
    updSeg(),
    plugOffSeg(), // the plugins that are off for good (2026-12-31)…
    plugSeg(), // …and their updates (2026-12-21)
    ...lpHoldSeg(), // loops held back (2026-12-14): how many, till when
    ...goatSeg(), // Ronaldo's goals to go (2026-12-16, goat.js), by the fish's lane
    ...barSlots(), // a plugin's (2026-12-19)
  ];

  const st = bar.stats;
  const want = prefs.barStats || [];
  const stat = [];

  if (want.includes('cpu')) {
    stat.push(
      sbMeter(
        'CPU',
        st.cpu ?? 0,
        st.cpu == null ? '…' : `${st.cpu}%`,
        hotInk(st.cpu),
        `${st.cpu == null ? 'CPU' : `CPU ${st.cpu}%`} — every core's time spent busy, the last 3 s`, // its figure said, shown or not
        st.cpu == null ? null : `${rn('cpu', st.cpu)}%`,
        true,
      ),
    );
  }

  if (want.includes('mem')) {
    const pct = st.mem ? Math.round((st.mem.used / st.mem.total) * 100) : null;

    stat.push(
      st.mem
        ? sbMeter(
            'RAM',
            pct,
            `${pct}%`,
            hotInk(pct),
            `RAM ${pct}% — memory used, as Activity Monitor counts it: ${fmtBytes(st.mem.used)} of ${fmtBytes(st.mem.total)}`,
            `${rn('mem', pct)}%`,
            true,
          )
        : sbMeter('RAM', 0, '…', 'var(--watch)', undefined, null, true),
    );
  }

  if (want.includes('claude')) {
    stat.push(
      `<span class="m cm" title="what the Claude processes running hold in memory (their children aside)"><span class="mtg">Claude</span><b>${st.claude?.rss != null ? fmtBytes(st.claude.rss) : '…'}</b>${st.claude?.n ? ` · ${st.claude.n}` : ''}</span>`,
    );
  }

  if (stat.length) right.push(`<span class="seg">${stat.join('')}</span>`);

  if (!usage.off) {
    const ws = (usage.data?.windows || []).filter(win => !uGrant(win));

    // a meter per window, each named (usageSeg, 2026-12-14; a glyph of two on most plans from 2026-11-29)
    right.push(
      `<button class="seg us${bar.panel === 'usage' ? ' on' : ''}${usage.err && usage.data ? ' stale' : ''}" data-panel="usage" aria-haspopup="dialog" aria-controls="sbPanel" aria-expanded="${bar.panel === 'usage'}" title="${esc(`Claude plan usage${usage.err ? ` — ${usage.err}${usage.retryAt ? `, asking again ${uWhenAt(usage.retryAt)}` : ''}${usage.data?.fetchedAt ? `; these from ${hhmm(usage.data.fetchedAt)}` : ''}` : ''}${usage.data?.windows?.length ? `\n${usage.data.windows.map(uTip).join('\n')}` : ''}\nClick for the panel`)}">${ws.length ? usageSeg(ws) : `<span class="unote">usage: ${esc(usage.err || (usage.data ? 'nothing reported' : 'asking…'))}</span>`}</button>`,
    );
  }

  // keeping the Mac awake, always here (2026-10-09): one cup since 2026-12-14 (with the lid's laptop before), its word
  // the one of three that holds, a click the three (awakePanel); muted while it sleeps as usual or has nothing to hold
  // off (cupMoot), orange while it holds idle sleep off, amber with the lid closed too
  const aw = state.awake;
  const awNow = awakeNow(aw);

  right.push(
    `<button class="seg aw ${awNow}${cupMoot(aw) === 'set' ? ' moot' : ''}${bar.panel === 'awake' ? ' on' : ''}" id="sbAwake" data-panel="awake" aria-haspopup="dialog" aria-controls="sbPanel" aria-expanded="${bar.panel === 'awake'}" title="${esc(cupTip(aw))}">${ICON.cup}<span class="wd">${state.lidAsking ? 'Touch ID…' : AWAKE[awNow].word}</span></button>`,
  );

  // the clock, far right (2026-10-11, later): the time on a 24-hour clock whatever the locale (2026-10-11, late
  // night; the who-lines' 12 before), the day in its tooltip — the menu bar's is hidden in the fill. Drawn again on
  // the minute (clockTick).
  const now = new Date();

  right.push(
    `<span class="seg clock" title="${esc(now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}">${esc(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }))}</span>`,
  );

  setHtml($('#sbLeft'), left.join(''));

  swimAt(
    all.reduce(
      (total, session) => total + (session.alive && session.status === 'working' ? 1 + (session.agents || 0) : 0),
      0,
    ),
    fishing.until,
  );

  lunchBar();
  fishingBar();
  bedLoad();

  // a segment at a time: a figure every 3 s took the keys, and a press begun, off the buttons beside it (2026-12-26)
  const machine = right.filter(Boolean);

  setKids($('#sbRight'), machine);
  $('#sbRight')._drawn = machine.join(''); // what fitBar reads as news
  goatHop();
  drawBarPanel();
  fitBar();

  rollSoon();
}

/** What parts outside the core put on the bar (the bar slot: a plugin's), after the board's news: words, never red —
 *  red is a chat asking —, amber where one warns. */
function barSlots() {
  bar.xsegs = fill('bar');

  return bar.xsegs.map(
    (seg, index) =>
      `<button type="button" class="seg xseg${seg.tone ? ` ${seg.tone}` : ''}${seg.kept ? ' kept' : ''}" data-xseg="${index}" data-plugin="${esc(seg.plugin)}"${seg.key ? ` data-key="${esc(seg.key)}"` : ''}${seg.tip ? ` title="${esc(seg.tip)}"` : ''}><span>${esc(seg.text)}</span></button>`,
  );
}

// A full bar gives way (2026-12-14, the proposal's fit; the right side fell off a narrow window before, the clock first):
// in a declared order, never by position — the lane down to nothing; then words to their glyphs, the faces down to
// GitHub's mark; then the meters' figures (Claude's memory, which has no pie, with them); then the meters' tags, pies
// alone; then the faces. The asking count and the clock never go. `#sbar[data-fit]` names the steps taken (the CSS);
// `fitBar` takes them all back for one layout — nothing given way, no paint between —, reads every width at once, and
// writes the fewest steps whose room covers what is over. A step only hides or narrows: none of what it touches has a
// transition, so taking it back for a read starts nothing. Again when the bar's markup, the faces or the place change,
// and on a resize.
// A plugin's segments go first (2026-12-19), when there are any — but for those it keeps (`keep`, and every `tone:
// 'warn'`, 2026-12-20), which go last, after the board's own meters and faces: an environment down is worth more than
// a figure. These go one at a time, the last on the bar first (`data-gone`, 2026-12-28): all six went for a few pixels.
const BAR_FIT = ['plugins', 'lane', 'words', 'figures', 'tags', 'faces', 'kept'];

function fitBar(force = false) {
  const sbar = $('#sbar');
  const left = $('#sbLeft');
  const people = $('#sbPeople');
  const right = $('#sbRight');

  const lane = $('#sbSwim');
  const word = /** @type {any} */ (lane.querySelector('.fishseg'));

  const key = [
    left._drawn,
    people._drawn,
    people.className,
    people.hidden,
    right._drawn,
    $('#main').className,
    lane.dataset.is === 'post',
    lane.classList.contains('thinks'),
    word?._drawn,
  ].join('|');

  if (!force && key === fitBar.key) return;
  fitBar.key = key;
  if (sbar.dataset.fit) delete sbar.dataset.fit;
  for (const seg of sbar.querySelectorAll('.xseg[data-gone]')) seg.removeAttribute('data-gone');

  const shown = el => el.getClientRects().length > 0;
  const width = el => (shown(el) ? el.getBoundingClientRect().width : 0);
  const px = (el, prop) => parseFloat(getComputedStyle(el)[prop]) || 0;

  /** what the elements a step hides take, the gap or margin each leaves behind with it */
  const room = (sel, apart) =>
    [...sbar.querySelectorAll(sel)].filter(shown).reduce((total, el) => total + width(el) + apart(el), 0);

  const gap = el => px(el.parentElement, 'columnGap');
  const faces = width(people);
  const fold = width(people.querySelector('.pgh') || people); // folded, the box shows GitHub's mark alone

  // …its padding and edge round it
  const mark = faces && fold + px(people, 'paddingLeft') + px(people, 'paddingRight') + px(people, 'borderRightWidth');

  const laneLeast = word ? word.offsetLeft + word.offsetWidth : px(lane, 'minWidth');
  const over = width(left) + faces + laneLeast + width(right) - (sbar.clientWidth - px(sbar, 'paddingLeft') * 2);

  const saves = {
    plugins: room('#sbRight .xseg:not(.kept)', gap),
    kept: 0, // one at a time, below
    lane: lane.dataset.is === 'post' ? 0 : laneLeast, // at its post the fish keeps the room for it and its word
    words: room('#sbLeft .wd, #sbRight .wd', gap) + room('#sbSwim .wd', el => px(el, 'marginLeft')) + faces - mark,
    figures: room('#sbRight .m:not(.cm) > b', gap) + room('#sbRight .m.cm', el => px(el, 'marginLeft')),
    tags: room('#sbRight .m:not(.cm) > .mtg', gap),
    faces: mark,
  };

  const kept = [...sbar.querySelectorAll('#sbRight .xseg.kept')].map(el => ({ el, takes: width(el) + gap(el) }));
  const steps = [];
  const gone = [];
  let short = over;

  for (const step of BAR_FIT) {
    if (short <= 0.5) break;
    if (step === 'plugins' && !saves.plugins) continue; // none on the bar
    steps.push(step);
    short -= saves[step];

    while (step === 'kept' && kept.length && short > 0.5) {
      const { el, takes } = kept.pop();

      gone.push(el);
      short -= takes;
    }
  }

  const folded = `${Math.ceil(mark)}px`;

  if (people.style.getPropertyValue('--sbfold') !== folded) people.style.setProperty('--sbfold', folded); // its own: none below it restyled
  if (steps.length) sbar.dataset.fit = steps.join(' ');
  for (const el of gone) el.dataset.gone = '';
}

new ResizeObserver(() => fitBar(true)).observe($('#sbar')); // a new width: the window's, the app's minimum 760 px

async function loadStats() {
  const want = prefs.barStats || [];

  if (!want.length || bar.busy || document.hidden) return;
  bar.busy = true;

  try {
    bar.stats = await api('GET', `/api/stats?want=${want.join(',')}`);
  } catch {
    bar.stats = {};
  }

  bar.busy = false;
  renderBar();
}

setInterval(loadStats, 3000);

(function clockTick() {
  renderBar();
  setTimeout(clockTick, 60_000 - (Date.now() % 60_000) + 50);
})(); // on the minute, the bar's clock

/** The bar's panel over the board (2026-12-14, the proposal's panel keys): which is open — `usage`, `ask`, `awake` —, its button
 *  saying so (aria-expanded), the keys going into it as it opens. Put away by Esc (themes.js), its button again or a
 *  click elsewhere; the keys come back (`keys`) when they were in the bar: to what had them as it opened, else its button. */
function barPanel(which = null, keys = true) {
  const from = bar.panel;
  const on = /** @type {HTMLElement} */ (document.activeElement);
  const had = $('#sbar').contains(on) || on === document.body;

  if (which === from) return;
  if (!from) bar.back = had ? null : on;
  bar.panel = which;
  renderBar();

  const to = /** @type {HTMLElement} */ (
    which
      ? $('#sbPanel > .sbpanel')
      : keys && had && from
        ? bar.back?.checkVisibility()
          ? bar.back
          : $(`#sbar [data-panel="${from}"]`)
        : null
  );

  to?.focus({ preventScroll: true });
  if (!to) keysBack();
}

/** The state file did not read as the server began: where it is, and what the board is without. */
function lostSeg() {
  if (!state.lost) return [];
  const { file, unread, at } = state.lost;
  const yours = 'your ticks, pins, titles and projects are in it, not on the board';

  return unread
    ? [
        `<span class="seg unsaved" title="${esc(`The board could not read its state file, ${homePath(file)}: ${yours}, and nothing you change now is kept. Once it can be read, restart the board`)}">${BANG}<span class="wd">state not read</span></span>`,
      ]
    : [
        `<button class="seg unsaved" id="sbLost" title="${esc(`The state file did not parse on ${new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long' })}, ${hhmm(at)}, and the board started afresh. It is kept as ${homePath(file)}: ${yours}. Click to put this away: the file stays, and what was kept of your usage goes at the next start unless Settings › Usage is on again`)}">${BANG}<span class="wd">started afresh</span></button>`,
      ];
}

$('#sbar').addEventListener('click', event => {
  const opener = event.target.closest('[data-panel]');
  const slotted = event.target.closest('[data-xseg]');

  if (slotted) return bar.xsegs[+slotted.dataset.xseg]?.fn?.(slotted.getBoundingClientRect()); // a part's own (barSlots), where it is

  if (opener) {
    barPanel(bar.panel === opener.dataset.panel ? null : opener.dataset.panel);
    return;
  }

  const graphTab = event.target.closest('.upan [data-ug]');

  if (graphTab) {
    uGraphs.key = graphTab.dataset.ug;
    uGraphs.back = 0;
    renderBar();
    return;
  } // the panel's graph: which window

  if (event.target.closest('.upan [data-track]')) {
    barPanel(null, false);
    settingsAt('usage', '#trackUsage');
    return;
  } // what is not tracked: where to turn it on (2026-12-01)

  if (event.target.closest('.upan [data-ugspan], .upan [data-ugfit]')) {
    uFlip(event.target.closest('[data-ugspan]') ? 'span' : 'fit');
    renderBar();
    return;
  } // the graph's time — now or the whole window — and its height — fitted or to the cap —, kept (2026-12-02)

  const graphStep = event.target.closest('.upan [data-ugs]');

  if (graphStep && !graphStep.disabled) {
    uGraphs.back = Math.max(0, uGraphs.back + Number(graphStep.dataset.ugs));
    renderBar();
    return;
  } // …and back through the ones that are over (2026-12-01)

  const project = event.target.closest('.upan [data-uopen]');

  if (project) {
    uProj.open = uProj.open === project.dataset.uopen ? null : project.dataset.uopen;
    renderBar();
    return;
  } // a project's line: its counts and its chats, one at a time (2026-12-01)

  if (event.target.closest('.upan [data-utable]')) {
    uTableOpen();
    return;
  } // …and every project and chat (2026-12-01)

  if (event.target.closest('#sbChat')) {
    chatSegClick();
    return;
  }

  if (event.target.closest('.seg.blind.jira')) return void settingsAt('jira', '#jiraSet');
  if (event.target.closest('.seg.blind')) return void blindAsk();

  if (event.target.closest('#sbSetup')) {
    settingsAt('setup', '#setupError');
    return;
  }

  if (event.target.closest('#sbLost')) {
    api('DELETE', '/api/lost-state').catch(error => note($('#sbLost'), error.message, true));
    return;
  }

  const quiet = event.target.closest('.seg.mute');

  if (quiet) {
    const why = quiet.dataset.quiet;

    if (why === 'notify') setNotify(true);
    else if (why === 'refused') notifyAsk();
    else if (why === 'fishing') backFromFishing();
    return;
  } // the quiet it names ends (2026-12-14), as it ends anywhere

  const asked = event.target.closest('.askp [data-ask]');

  if (asked) {
    barPanel(null, false);
    openSession(asked.dataset.ask, { locate: true });
    return;
  } // a row of the asking list: its chat

  if (event.target.closest('.askp [data-go="sit"]')) {
    barPanel(null, false);
    sitOpen();
    return;
  }

  if (event.target.closest('.seg.lphold')) {
    settingsAt('loops', '#lrPause');
    return;
  } // loops held: Settings › Loops says why

  if (event.target.closest('.seg.xnew')) {
    settingsAt('plugins', '#plugUpd');
    return;
  } // the plugins' updates

  if (event.target.closest('.seg.xoff')) return void settingsAt('plugins', '#plugBad');

  const upg = event.target.closest('.seg.upg');

  if (upg) {
    if (reload.want && reload.why !== 'server') location.reload();
    else if (upg.dataset.take) updNow();
    else updatesOpen();
    return;
  }

  const awake = event.target.closest('.awp [data-awake]');

  if (awake && !state.lidAsking) {
    barPanel(null);
    awakeTo(awake.dataset.awake, $('#sbAwake'));
  } // one of the cup's three (2026-12-14)
});

document.addEventListener('click', event => {
  const path = event.composedPath();

  if (!bar.panel || path.includes($('#sbPanel'))) return;
  if (path.some(el => el instanceof HTMLElement && el.dataset.panel)) return; // its button, drawn anew by now
  barPanel(null, false);
}); // a click elsewhere, the bar's other segments too; the path: the button clicked is drawn anew under the click

// What else the bar says (prefs.barStats): Settings › Appearance's checkboxes, or a right-click on the bar (2026-10-16,
// ctxRows) — the settings' boxes follow either way. The goat (2026-12-16) is one of them, kept in a pref of its own
// (prefs.goat), so it shows on a board whose meters were picked before it came, as on a new one.
const BAR_STATS = [
  ['cpu', 'CPU'],
  ['mem', 'Memory'],
  ['claude', 'Claude’s memory'],
  ['goat', 'Ronaldo’s goat'],
];

/** The keys of BAR_STATS the bar shows now. */
const barShows = () => [...(prefs.barStats || []), ...(prefs.goat ? ['goat'] : [])];

function setBarStats(on) {
  const goatWas = prefs.goat;

  prefs.barStats = BAR_STATS.map(([key]) => key).filter(key => key !== 'goat' && on.includes(key));
  prefs.goat = on.includes('goat');
  savePrefs();
  for (const box of $('#sbarStats').querySelectorAll('input')) box.checked = barShows().includes(box.dataset.stat);
  bar.stats = {};
  renderBar();
  loadStats();
  if (prefs.goat && !goatWas) loadGoat();
}

for (const box of $('#sbarStats').querySelectorAll('input')) {
  box.checked = barShows().includes(box.dataset.stat);

  box.addEventListener('change', () =>
    setBarStats([...$('#sbarStats').querySelectorAll('input:checked')].map(input => input.dataset.stat)),
  );
}

renderBar();
loadStats();
