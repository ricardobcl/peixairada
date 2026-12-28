// ---- the fish awake (2026-12-24) ----------------------------------------------------------------------------------------
// The bar's pixel fish is it at rest. Awake it is a living one (public/lazy/fish.js, loaded the first time), on one canvas
// over the board. At its own place it changes where it is: beside its line it grows out of the bar's pixels, and goes back
// into them. To go elsewhere it goes under, and comes up nose first in the water of its box; from there it swims across
// the list to the card an answer is about. In its box it keeps to the left FISH_KEEPS px, facing the words, and settles:
// each rest is longer than the last. With nothing waiting it has more water (water.js), and goes about in it. Once you
// have been still for FISH_STILL_MS it lies down on its water's bed, shuts its eyes, and is drawn no more. It is drawn only while it is up, half the frames when it only hovers, and its WebGL context
// goes back KEEP_FISH_MS after its box shut. Where there is no WebGL 2 the pixel fish does the same; under reduced motion
// it stands still in its water.
const FISH_LEN = 68; // its body, px, and the canvas round it…
const LINE_LEN = 44; // …beside its line, whole over the bar…
const PIXEL_LEN = 19; // …and as the bar's pixels, 26 across with its tail
const FISH_W = Math.round(FISH_LEN * 4.5);
const FISH_H = Math.round(FISH_LEN * 3.3);
const FISH_KEEPS = 110; // of its box's width, from the left: the words have the rest
const FISH_BACK = 0.28; // its canvas's middle, behind the point of it that has its place, in lengths of its body
const FISH_STILL_MS = 30_000;
const KEEP_FISH_MS = 60_000;
const FISH_LIT_MS = 3200;

const live = {
  kit: /** @type {any} */ (null), // the module
  none: false, // no WebGL 2 here
  tries: 0, // times it could not be loaded
  fish: /** @type {any} */ (null),
  pen: /** @type {any} */ (null), // its Renderer
  canvas: /** @type {any} */ (null),
  fx: /** @type {any} */ (null), // its bubbles, drops and rings
  mode: '', // '' its pixels, line, sink, dive, talk, swim, leap
  was: { mode: '', at: 0 }, // …and the one before, till when
  from: [0, 0], // where its pixels are beside its line
  spot: [0, 0], // its place in its water, off the water's left edge and its middle
  strip: { left: 0, top: 0, width: 0, height: 0 }, // its water: the box's, or the bar's edge beside its line
  wake: 0, // 0 its pixels … 1 itself
  deep: 0, // how far under the list's words it is
  bits: /** @type {any[]} */ ([]),
  leg: /** @type {any} */ (null),
  leap: /** @type {any} */ (null), // its way home from its box (leap.js)
  look: /** @type {any} */ (null), // the pointer, or your words as you type them
  readsTill: 0,
  stirred: 0,
  thinks: false,
  sayFor: 0,
  stars: /** @type {any[]} */ ([]), // your words on their way to it (fishFlies)
  moodTill: 0,
  lit: '', // the chat whose card it lights, on whichever node that is…
  dark: 0, // …and the timer that puts it out
  moves: 0, // times it has shifted since it came up
  next: { roam: 0, star: 0 }, // seconds till it shifts, and till the next star
  raf: 0, // its next frame…
  nap: 0, // …or the timer that asks for it, as it hovers
  at: 0,
  free: 0,
  colors: /** @type {any} */ ({}),
};

const FISH_MOODS = { curious: [0, 0, 1], glad: [0, 1, 0], calm: [0.06, 0, 0] };

function fishFeels(mood, seconds = 0) {
  if (!live.fish) return;
  const [lid, joy, wide] = FISH_MOODS[mood];

  Object.assign(live.fish, { lidTo: lid, joyTo: joy, wideTo: wide });
  live.moodTill = seconds ? performance.now() + seconds * 1000 : 0;
}

/** The module and its canvases, made on the first wake; false where it cannot be drawn. */
async function fishBody() {
  clearTimeout(live.free);
  if (live.none) return false;
  if (live.pen && !live.pen.lost) return true;

  try {
    live.kit ||= await import(`/lazy/fish.js${live.tries ? `?${live.tries}` : ''}`);
    if (live.pen && !live.pen.lost) return true; // asked twice while it loaded
    fishFree();
    live.canvas = html2el('<canvas class="fishcv" aria-hidden="true"></canvas>');
    live.fx = html2el('<canvas class="fishfx" aria-hidden="true"></canvas>');
    live.pen = new live.kit.Renderer(live.canvas);
    live.fish = new live.kit.Fish({ len: FISH_LEN });
    document.body.append(live.fx, live.canvas);
  } catch (error) {
    console.error('the living fish', error); // its pixels do for it, this time
    if (!live.kit) live.tries++;
    live.none = /no WebGL/.test(error.message);
    live.pen = null;
    return false;
  }

  return true;
}

/** The same, and still wanted once it is here; what was made for nobody goes back. */
async function fishWanted(wanted) {
  if (!(await fishBody())) return false;
  if (!wanted() && !live.mode) fishStops();
  return wanted();
}

function fishFree() {
  live.pen?.free();
  live.canvas?.remove();
  live.fx?.remove();
  live.pen = live.fish = live.canvas = live.fx = null;
}

/** Its inks: the bar's own fish's, as the half it is on has them. */
function fishColors() {
  const hex = channels => `#${channels.map(value => Math.round(value).toString(16).padStart(2, '0')).join('')}`;

  const [accent, ground, line, drop, gold] = tokenRgba(
    ['--accent', '--bar', '--ink', '--watch', '--working'],
    $('#sbar'),
  ).map(color => color.slice(0, 3));

  live.colors = {
    dark: ground[0] + ground[1] + ground[2] < 380,
    ink: hex(accent),
    ink2: hex(accent.map(value => value * 0.6)),
    water: hex(ground),
    line: hex(line),
    drop: hex(drop),
    gold: hex(gold),
  };
}

// the other half, or an accent of your own: it changes with it where it is
const fishDyed = new MutationObserver(() => {
  if (!live.mode) return;
  fishColors();
  if (!live.raf && !live.nap) fishPaint();
});

fishDyed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-frame'] });
fishDyed.observe(colorsSheet, { childList: true });

/** Up in `mode`, at a place; `wake`: how far it is itself already. */
function fishPut(mode, left, top, wake) {
  const { fish } = live;
  const len = wake ? FISH_LEN : PIXEL_LEN;

  fishColors();
  Object.assign(fish, { len, x: left, y: top, vx: 0, vy: 0, face: 1, faceTo: 1, yaw: 0.1, path: [], front: 0 });
  Object.assign(fish, { asleep: 0, asleepTo: 0, finUp: wake ? 1 : 0.2 }); // its pixels hold their fins in: they go up as it wakes
  fish.hist = fish.hist.map(() => [0.1, 0, 0]);
  Object.assign(live, { mode, wake, deep: 0, bits: [], leg: null, look: null, sayFor: 0, stirred: performance.now() });
  if (mode === 'talk') fishDives(); // the bar's pixels are away till it stops
  fishBox.classList.toggle('feeds', mode === 'talk' && !REDUCED.matches);
  fishSize();
}

function fishSize() {
  const { strip, fx, pen } = live;
  const dpr = Math.min(2, devicePixelRatio || 1);

  pen.size(FISH_W, FISH_H, dpr);
  live.canvas.style.width = `${FISH_W}px`;
  live.canvas.style.height = `${FISH_H}px`;
  fx.width = Math.round(strip.width * dpr);
  fx.height = Math.round(strip.height * dpr);

  Object.assign(fx.style, {
    left: `${strip.left}px`,
    top: `${strip.top}px`,
    width: `${strip.width}px`,
    height: `${strip.height}px`,
  });
}

function fishGoes() {
  live.canvas.style.display = live.fx.style.display = 'block';

  if (REDUCED.matches) {
    Object.assign(live.fish, { blinkIn: 99, len: live.mode === 'talk' ? FISH_LEN : LINE_LEN });
    for (let step = 0; step < 200; step++) live.fish.step(1 / 60); // where it would be by then
    live.wake = 1;
    fishPaint();
    return;
  }

  live.at = performance.now();
  if (!live.raf && !live.nap) live.raf = requestAnimationFrame(fishFrame);
}

/** No frame of it is asked for. */
function fishRests() {
  cancelAnimationFrame(live.raf);
  clearTimeout(live.nap);
  live.raf = live.nap = 0;
}

function fishStops() {
  live.was = { mode: live.mode, at: performance.now() };
  live.mode = '';
  live.leap = null;
  fishBox.classList.remove('feeds');
  fishRests();
  fishJumps(live.was.mode === 'dive' ? { x: FISH_POST, dir: 1 } : null);
  $('#sbSwim .live')?.classList.remove('live');
  if (live.canvas) live.canvas.style.display = live.fx.style.display = 'none';
  clearTimeout(live.free);
  live.free = setTimeout(() => live.mode || fishFree(), KEEP_FISH_MS);
}

/** You are there: it opens its eyes and rises, and is drawn again if it had stopped. */
function fishStir() {
  if (!live.mode) return;
  live.stirred = performance.now();
  live.fish.asleepTo = 0;
  if (!live.raf && !live.nap && !REDUCED.matches) fishGoes();
}

// ---- where it is ----------------------------------------------------------------------------------------------------------

/** Its line is up: it grows out of the bar's own pixels beside it, where they are, and stands whole over the bar. */
async function fishRise(el) {
  if (!(await fishWanted(() => el.isConnected && !fishy.open))) return;
  if (live.mode === 'leap') fishStops(); // still in the air from its box
  const lane = el.getBoundingClientRect();
  const own = el.querySelector('svg').getBoundingClientRect();
  const middle = own.left + own.width / 2;
  const half = LINE_LEN * 0.7;

  live.strip = { left: lane.left, top: lane.top - 56, width: 190, height: 56 + lane.height };
  live.from = [middle + PIXEL_LEN * FISH_BACK, own.top + own.height / 2];
  el.classList.add('live');
  fishPut('line', live.from[0], live.from[1], 0);

  live.fish.go(Math.max(middle, lane.left + half) + LINE_LEN * FISH_BACK, lane.bottom - 3 - LINE_LEN * 0.37, {
    hurry: 0.1,
    face: 1,
  });

  fishFeels('curious', 2);
  fishGoes();
}

/** Its line's time is up: back into its pixels, where they were. */
function fishSink() {
  if (live.mode !== 'line') return;
  live.mode = 'sink';
  fishGoes(); // it may have dozed off, the line held by the pointer
  live.fish.asleepTo = 0;
  live.fish.go(live.from[0], live.from[1], { hurry: 0.1, face: 1 });
  setTimeout(() => live.mode === 'sink' && fishStops(), 500);
}

/** From beside its line to its box: under the bar's edge, nose down. */
async function fishPlunges() {
  const { fish, strip } = live;

  live.mode = 'dive';
  live.bits = [];
  $('#sbSwim').classList.add('fup');
  fishGoes();
  fish.go(fish.x + 24, strip.top + strip.height + 70, { hurry: 2, face: 1 });
  Object.assign(fish, { vx: 70, vy: 150, gather: 0 }); // at once: you pressed
  await new Promise(done => setTimeout(done, 130));
}

/** Its box is up: it comes up in the water at its top, nose first, and turns to the words. */
async function fishUp() {
  const beside = live.was.mode === 'line' && performance.now() - live.was.at < 100;

  if (live.mode) fishStops();
  if (!(await fishWanted(() => fishy.open))) return;
  if (beside && !REDUCED.matches) await fishPlunges();
  if (!fishy.open) return void (live.mode && fishStops());
  live.strip = fishWater();
  live.spot = fishPlaces();
  live.moves = 0;
  live.next = { roam: fishRest(), star: 0 };
  const [left, middle] = fishSpot();

  // from deep enough that its nose comes first, and the bar's pixels are under by then: one fish at a time
  fishPut('talk', left - 22, live.strip.top + live.strip.height + 74, 1);
  live.fish.go(left, middle, { hurry: beside ? 1 : 0.55, face: 1 }); // …it is late already, coming from its line
  live.fish.gather = 0; // nobody sees it draw itself together down there
  fishFeels(fishWaits().length ? 'curious' : 'calm', 1.8);
  fishGoes();
}

/** …and is away: home in a leap, or at once. */
const fishDown = () => live.mode && (fishLeaps() || fishStops());

/** Its box's water, down to the bed: a line under it is no water. */
const fishWater = () => {
  const water = $('#fishBox .fbtop');
  const { left, top, width } = water.getBoundingClientRect();

  return { left, top, width, height: water.clientHeight };
};

/** The box grows upwards as you talk, or moves with the list and the window: its water goes along, and the fish with it. */
function fishFollows() {
  if (!live.pen || (live.mode !== 'talk' && live.mode !== 'swim')) return;
  const was = live.strip;

  live.strip = fishWater();
  const across = live.strip.left - was.left;
  const down = live.strip.top - was.top;

  // …and once more as it sets off: the answer that sent it made the box taller
  if (live.mode === 'talk' || (!live.leg.back && live.leg.time < 0.2)) {
    live.fish.x += across;
    live.fish.y += down;
  }

  for (const bit of live.bits) {
    bit.x += across;
    bit.y += down;
  }

  if (live.mode === 'talk') [live.fish.tx, live.fish.ty] = fishSpot();
  fishSize();
  fishPaint(); // now, not at its next frame: its water is there already
}

new ResizeObserver(fishFollows).observe($('#fishBox'));

// the lane gives way as the bar's counts come and go: what stands in it goes along
new ResizeObserver(() => {
  if (live.mode !== 'line' && live.mode !== 'sink') return;
  const lane = $('#sbSwim').getBoundingClientRect();
  const across = lane.left - live.strip.left;
  const down = lane.top - 56 - live.strip.top;

  if (!across && !down) return;
  live.strip = { ...live.strip, left: lane.left, top: lane.top - 56 };
  live.from = [live.from[0] + across, live.from[1] + down];
  live.fish.x += across;
  live.fish.tx += across;
  live.fish.y += down;
  live.fish.ty += down;
  fishSize();
}).observe($('#sbSwim'));

const fishCard = id => (id ? document.querySelector(`#slist > .card[data-id="${CSS.escape(id)}"]`) : null);

/** The light on a card: on its chat's, whichever node that is by now. */
function fishLight(id, last = FISH_LIT_MS) {
  live.lit = id;
  clearTimeout(live.dark);
  if (id) live.dark = setTimeout(() => fishLight(''), last);
  fishLit();
}

function fishLit() {
  const lit = fishCard(live.lit);

  for (const card of document.querySelectorAll('#slist > .card.fishlit')) {
    card.classList.toggle('fishlit', card === lit);
  }

  lit?.classList.add('fishlit');
}

new MutationObserver(() => live.lit && fishLit()).observe($('#slist'), { childList: true }); // a card drawn anew is another node

/** Where its card is, when that is in sight on the list and not under the box. */
function fishSeen(id) {
  const at = fishCard(id)?.getBoundingClientRect();
  const list = $('#slist').getBoundingClientRect();
  const foot = $('#fishBox').getBoundingClientRect().top;

  return at?.width && at.bottom >= list.top + 24 && at.top + 24 <= foot ? at : null;
}

/** What an answer is about, when its card is in sight: the card lights up, and it swims there, stays a moment, and back. */
function fishShow(id) {
  const at = fishSeen(id);

  if (!at) return; // out of sight: its button is there
  fishLight(id);
  if (live.mode !== 'talk' || REDUCED.matches) return;
  live.mode = 'swim';
  live.leg = { id, back: false, time: 0, stays: 0, look: null, clear: false };
  fishRing(live.fish.x, live.strip.top + 8);
  fishSwim(...fishByCard(at), -1);
  used('fish:swim', { place: 'else' });
  noteMotion(id, 'fish:swim');
}

/** Where it stands at a card: at its right end, level with it, never over its box. */
const fishByCard = at => [
  at.right - 78,
  Math.min(at.top + at.height / 2, $('#fishBox').getBoundingClientRect().top - 26),
];

/** Whether it would lie over words or a mark there: by a card's empty end it is as solid as in its water. */
function fishCovers(left, top) {
  const own = { left: left - FISH_LEN * 0.95, right: left + FISH_LEN * 0.45, top: top - 22, bottom: top + 22 };
  const range = document.createRange();

  /** What of `rect` shows in `within`, more than a pixel of it under the fish. */
  const under = (rect, within = rect) =>
    Math.min(rect.right, within.right, own.right) - Math.max(rect.left, within.left, own.left) > 1 &&
    Math.min(rect.bottom, within.bottom, own.bottom) - Math.max(rect.top, within.top, own.top) > 1;

  const covers = el => {
    if (el.matches('svg, img, .mxs')) return under(el.getBoundingClientRect());

    return [...el.childNodes].some(node => {
      if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) return false;
      range.selectNodeContents(node);
      return [...range.getClientRects()].some(rect => under(rect, el.getBoundingClientRect()));
    });
  };

  return [...$('#slist').children].some(
    row => under(row.getBoundingClientRect()) && [...row.querySelectorAll('*')].some(covers),
  );
}

/** Off, the faster the farther: a second and a half, whatever the way; over the list alone, never the chat beside it. */
function fishSwim(left, top, face) {
  const far = Math.hypot(left - live.fish.x, top - live.fish.y);

  const list = $('#slist').getBoundingClientRect();

  live.fish.swim(left, top, {
    hurry: live.kit.clamp(far / 260, 0.8, 2),
    face,
    within: [list.left + 80, list.right - 90],
  });
}

/** On its way to a card, by it, or on its way back; where it goes may move meanwhile, and it goes along. */
function fishSwims(dt) {
  const { leg, fish, strip } = live;
  const at = leg.back ? null : fishSeen(leg.id); // scrolled out of the list, it turns back
  const [left, top] = at ? fishByCard(at) : fishSpot();

  leg.time += dt;
  if (fish.path.length) fish.path[fish.path.length - 1] = [left, top];
  else [fish.tx, fish.ty] = [left, top];

  if (at) {
    if (!fish.there && leg.time < 4) return;

    if (!leg.stays) {
      fishLight(leg.id, 2600);
      leg.clear = !fishCovers(left, top);
    }

    leg.stays += dt;
    leg.look = { x: at.left + 90, y: at.top + 20, z: 90 }; // at its title
    if (leg.stays < 1.8) return;
  }

  if (!leg.back) {
    live.leg = { ...leg, back: true, time: 0, stays: 0, look: null, clear: false };
    return fishSwim(...fishSpot(), 1);
  }

  if (leg.time < 3 && (fish.path.length || Math.abs(fish.y - top) > 9 || Math.abs(fish.x - left) > fish.len)) return;
  Object.assign(live, { mode: 'talk', leg: null });
  live.next.roam = fishRest();
  fishRing(fish.x, strip.top + 8);
}

// ---- what it does ---------------------------------------------------------------------------------------------------------
/** A question is out: it breathes the app's own star till the answer comes, and then it speaks, turned a little to you. */
function fishThinks(on) {
  if (on === live.thinks) return;
  live.thinks = on;
  fishStir();
  fishFeels(on ? 'curious' : 'calm');
  if (on) return;
  live.bits = live.bits.map(bit => (bit.kind === 'star' ? { ...bit, gone: 0 } : bit)); // its words are back where they rose
  live.sayFor = 1.6;
  live.next.roam = Math.max(live.next.roam, 8); // it keeps still while you read
}

/** Your word swims from its button (`from`) to its mouth, the app icon's breath: out to the box's edge, up it and in along the
 *  bed of its water, over no word. On its box, so it goes along as that changes height. */
function fishFlies(from, ms) {
  if (!from || REDUCED.matches) return null;
  const box = fishBox.getBoundingClientRect();
  const at = from.getBoundingClientRect();
  const [left, top] = [at.left + at.width / 2 - box.left, at.top + at.height / 2 - box.top];
  const [edge, bed, turn] = [box.width - 9, fishWater().height - 1, 14];

  const [toX, toY] =
    live.mode === 'talk' ? [live.fish.nose[0] - box.left, live.fish.nose[1] - box.top] : [FISH_KEEPS, bed / 2];

  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const el = html2el(`<i class="fbstar" aria-hidden="true">${FISH_BREATH}</i>`);

  line.setAttribute(
    'd',
    `M${left} ${top}H${edge - turn}Q${edge} ${top} ${edge} ${top - turn}V${bed + turn}Q${edge} ${bed} ${edge - turn} ${bed}H${toX + 44}Q${toX + 18} ${bed} ${toX} ${toY}`,
  );

  const long = line.getTotalLength();

  const way = Array.from({ length: 41 }, (_, step) => {
    const part = step / 40;
    const spot = line.getPointAtLength(long * part * part * (3 - 2 * part));

    return [spot.x, spot.y];
  });

  el.style.setProperty('--ms', `${ms}ms`);
  fishBox.append(el);

  el.animate(
    { transform: way.map(([across, down]) => `translate(${across}px, ${down}px)`) },
    { duration: ms, fill: 'forwards' },
  );

  const star = { el, way, ms, at: performance.now() };

  live.stars.push(star);
  fishStir();
  return star;
}

/** …and is there, or was taken back. */
function fishLands(star) {
  star?.el.remove();
  live.stars = live.stars.filter(one => one !== star);
}

/** It has eaten your word. */
function fishGulps() {
  if (live.mode !== 'talk' || REDUCED.matches) return;
  live.sayFor = 0.5;
  live.fish.squashV += 2.2;
  live.fish.vx += 20;
  fishFeels('glad', 1.1);
  setTimeout(() => live.mode === 'talk' && fishBreath('bubble'), 420);
}

/** Your word went: a hop and a wriggle, and its fins bring it back. */
function fishHops() {
  if (live.mode !== 'talk' || REDUCED.matches) return;
  const { fish } = live;

  fishStir();
  fish.vy -= 62;
  fish.yawV += 6.5;
  fish.amp = 1.1;
  fish.squashV += 1.6;
  fishFeels('glad', 0.9);
}

/** You type: it reads along. */
function fishReads() {
  if (!live.mode) return;
  const box = fishAsk.getBoundingClientRect();

  live.look = { x: box.left + 24 + ((fishAsk.value.length % 46) / 46) * (box.width - 40), y: box.top + 12, z: 90 };
  live.readsTill = performance.now() + 1300;
  live.next.roam = Math.max(live.next.roam, 4); // and it keeps still meanwhile
  fishStir();
}

document.addEventListener(
  'pointermove',
  event => {
    if (!live.mode || performance.now() < live.readsTill) return;
    live.look = { x: event.clientX, y: event.clientY, z: 220 };
    fishStir();
  },
  { passive: true },
);

const some = (least, most) => least + Math.random() * (most - least);

const fishRing = (left, top) => {
  for (let ring = 0; ring < 3; ring++) {
    live.bits.push({ kind: 'ring', x: left, y: top, time: -ring * 0.14, life: 0.95 });
  }
};

const fishBreath = kind => {
  const [left, top] = live.fish.nose;
  const vy = some(26, 44);

  live.bits.push({
    kind,
    x: left,
    y: top - 2,
    size: some(1.2, 3.4),
    vy,
    lean: live.fish.face * 34,
    time: 0,
    life: kind === 'star' ? 1.7 : Math.max(0.3, Math.min(1.7, (top - live.strip.top - 6) / vy)), // a bubble ends at the top of the water
  });
};

/** How long it keeps its place: longer each time, but where it goes about. */
const fishRest = () => (fbox.calm ? some(3, 6) : Math.min(60, 6 * 2 ** live.moves) * some(0.8, 1.2));

/** A place in its water, its nose short of the words and its tail short of the edge; the calm water, anywhere under them. */
function fishPlaces() {
  if (!fbox.calm) return [FISH_KEEPS - 32 + some(-7, 7), some(-1, 4)];
  const [least, most, was] = [60, live.strip.width - 60, live.spot[0]];
  const left = was - 80 > least;
  const right = was + 80 < most;

  // somewhere else in it, never a step aside
  return [
    left && (!right || Math.random() < 0.5) ? some(least, was - 80) : some(right ? was + 80 : least, most),
    some(20, 42),
  ];
}

/** Its water got deeper, or is the strip over the rows again: a place in that. */
function fishSettles() {
  if (live.mode !== 'talk') return;
  live.moves = 0;
  live.next.roam = fishRest();
  fishFollows();
  live.spot = fishPlaces();
  live.fish.go(...fishSpot(), { hurry: 0.3, face: fbox.calm ? null : 1 });
}

/** …on the page now: asleep, down on the bed. */
function fishSpot() {
  const { strip, spot, fish, kit } = live;
  const deep = kit.smooth(0, 0.6, fish.asleep) * (strip.height / 2 - FISH_LEN * 0.3);

  return [strip.left + spot[0], strip.top + strip.height / 2 + spot[1] * (1 - fish.asleep) + deep];
}

/** In its box: it keeps its place, and now and then it shifts a little, with a bubble. */
function fishRoams(dt) {
  const { fish, next, thinks } = live;

  fish.front = live.sayFor ? 0.35 : 0;
  [fish.tx, fish.ty] = fishSpot();
  for (const what of Object.keys(next)) next[what] -= dt;

  if (thinks && next.star <= 0) {
    next.star = 0.7;
    fishBreath('star');
  }

  if (next.roam > 0 || thinks || fish.asleepTo) return;
  live.moves++;
  next.roam = fishRest();
  live.spot = fishPlaces();
  if (fbox.calm) fish.go(...fishSpot(), { hurry: 0.05 }); // turning the way it goes
  fishBreath('bubble');
}

// ---- its frames -----------------------------------------------------------------------------------------------------------
function fishFrame(now) {
  live.raf = 0;
  if (!live.mode) return;
  if (live.pen.lost) return fishStops(); // the browser took it back: the pixels again, a new one at the next wake
  const { fish } = live;

  const home = ['talk', 'line'].includes(live.mode);
  const busy = live.thinks || live.stars.length;
  const calm = (home || live.leg?.stays) && live.wake >= 1 && !busy && Math.hypot(fish.vx, fish.vy) < 12;

  const dt = Math.min(0.1, Math.max(0, (now - live.at) / 1000));

  live.at = now;
  if (live.mode === 'leap') fishFlight(dt);
  else fishMoves(dt, now);
  if (!live.mode) return;
  fishAges(dt);
  fishPaint();

  if (!calm) {
    live.raf = requestAnimationFrame(fishFrame);
    return;
  }

  // nobody there: it lies down and shuts its eyes, and nothing is drawn till you stir
  if (home && !live.bits.length && now - live.stirred > (document.hasFocus() ? FISH_STILL_MS : 3000)) {
    fish.asleepTo = 1;
    if (fish.asleep > 0.98) return;
  }

  // to hover, thirty a second do: a frame asked for is a pass over the page, whatever is drawn in it
  live.nap = setTimeout(() => {
    live.nap = 0;
    live.raf = requestAnimationFrame(fishFrame);
  }, 20);
}

function fishMoves(dt, now) {
  const { fish, mode } = live;
  const low = mode === 'line' || mode === 'sink';
  const { clamp, damp, mix, smooth } = live.kit;
  const long = fish.len;

  live.wake = clamp(live.wake + (mode === 'sink' ? -dt / 0.5 : dt / 0.95), 0, 1);
  live.deep = damp(live.deep, mode === 'swim' && !live.leg.clear ? 1 : 0, 9, dt);
  if (mode !== 'dive') fish.len = mix(PIXEL_LEN, low ? LINE_LEN : FISH_LEN, smooth(0, 0.55, live.wake)); // it grows first, in its pixels…
  if (low) fish.y -= (fish.len - long) * 0.24; // …from its foot up
  if (live.readsTill && now > live.readsTill) Object.assign(live, { look: null, readsTill: 0 });
  fish.gaze = live.leg ? live.leg.look : live.look;
  if (live.moodTill && now > live.moodTill) fishFeels(live.thinks ? 'curious' : 'calm');
  live.sayFor = Math.max(0, live.sayFor - dt);
  fish.say = live.sayFor ? 0.25 + 0.25 * Math.sin(now / 70) : 0;
  const hunts = mode === 'talk' && fishHunts(dt);

  if (mode === 'talk' && live.stars.length) fishAwaits(now);
  for (let left = dt; left > 0; left -= 1 / 30) fish.step(Math.min(left, 1 / 30)); // a late frame, in steps it can take

  if (mode === 'talk' && !hunts) fishRoams(dt);
  if (mode === 'swim') fishSwims(dt);
}

/** Its bubbles, stars and drops, a moment older. */
function fishAges(dt) {
  for (const bit of live.bits) {
    bit.time += dt;
    if ('gone' in bit) bit.gone += dt / 0.15;
  }

  live.bits = live.bits.filter(bit => bit.time < bit.life && !(bit.gone >= 1));
}

/** Your word is on its way: it follows it with its eyes, and opens its mouth as it comes. */
function fishAwaits(now) {
  const [{ way, ms, at }] = live.stars;
  const part = live.kit.clamp((now - at) / ms, 0, 1);
  const [left, top] = way[Math.round(part * (way.length - 1))];

  live.fish.gaze = { x: live.strip.left + left, y: live.strip.top + top, z: 60 };
  if (part > 0.84) live.fish.say = 1;
}

function fishPaint() {
  const { fish, pen, canvas, colors, deep, wake, strip, mode } = live;
  const { mix, smooth } = live.kit;

  if (live.leap?.down) return fishPaintBits();
  const floor = live.leap ? live.leap.floor : strip.top + strip.height;
  const whole = fish.len * 1.37;
  const cells = mix(26, Math.max(27, whole * 1.6), smooth(0.4, 1, wake) ** 1.8); // the bar's 26 pixels, and then ever finer
  const sharp = value => Math.round(value * pen.dpr) / pen.dpr; // the canvas on the screen's own pixels, the fish between them
  const left = sharp(fish.x - Math.cos(fish.yaw) * fish.len * FISH_BACK - FISH_W / 2);
  const top = sharp(fish.y - FISH_H / 2);

  pen.draw(fish, {
    cx: left + FISH_W / 2,
    cy: top + FISH_H / 2,
    block: wake >= 1 ? 0 : Math.max(1 / pen.dpr, whole / cells),
    pix: 1 - smooth(0.35, 0.75, wake),
    deep: deep * 0.9,
    dim: mix(0.62, colors.dark ? 0.44 : 0.36, deep),
    caustics: smooth(0.5, 1, wake),
    above: mode === 'talk' ? Math.max(0, strip.top - 9 - top) : 0, // its back may show over its water's edge
    below: mode === 'swim' ? 0 : Math.max(0, top + FISH_H - floor),
    ...{ dark: colors.dark, ink: colors.ink, ink2: colors.ink2, water: colors.water },
  });

  canvas.style.transform = `translate(${left}px, ${top}px)`;
  canvas.style.mixBlendMode = deep > 0.45 ? (colors.dark ? 'lighten' : 'multiply') : 'normal'; // under the words
  fishPaintBits();
}

function fishPaintBits() {
  const { fx, strip, bits, colors, pen } = live;

  if (!bits.length && !fx.dirty) return;
  const pencil = fx.getContext('2d');

  fx.dirty = bits.length > 0;
  pencil.setTransform(pen.dpr, 0, 0, pen.dpr, 0, 0);
  pencil.clearRect(0, 0, strip.width, strip.height);
  pencil.translate(-strip.left, -strip.top);

  for (const bit of bits) if (bit.time > 0) FISH_BITS[bit.kind](pencil, bit, bit.time / bit.life, colors);
  pencil.globalAlpha = 1;
}

/** @type {Record<string, (pencil: any, bit: any, part: number, colors: any) => void>} */
const FISH_BITS = {
  ring(pencil, bit, part, colors) {
    const across = 12 + 30 * Math.sqrt(part); // short of the words

    pencil.globalAlpha = 0.34 * (1 - part) ** 1.5;
    pencil.strokeStyle = colors.line;
    pencil.lineWidth = 1.6 * (1 - part) + 0.4;
    pencil.beginPath();
    pencil.ellipse(bit.x, bit.y, across, across * 0.5, 0, 0, 7);
    pencil.stroke();
  },
  bubble(pencil, bit, part, colors) {
    pencil.globalAlpha = 0.5 * (1 - part);
    pencil.strokeStyle = colors.line;
    pencil.lineWidth = 0.9;
    pencil.beginPath();

    pencil.arc(
      bit.x + Math.sin(bit.time * 5 + bit.size) * 2.4,
      bit.y - bit.vy * bit.time,
      bit.size * (0.7 + 0.5 * part),
      0,
      7,
    );

    pencil.stroke();
  },
  crumb(pencil, bit, _part, colors) {
    const [left, top] = [Math.round(bit.x + Math.sin(bit.time * 3) * 2), Math.round(bit.y)];

    pencil.globalAlpha = 1;
    pencil.fillStyle = colors.ink2;
    pencil.fillRect(left - 3, top - 2, 6, 4);
    pencil.fillRect(left - 2, top - 3, 4, 6);
    pencil.fillStyle = colors.gold;
    pencil.fillRect(left - 2, top - 2, 4, 4);
  },
  /** Of the water, in the bar's own pixels. */
  drop(pencil, bit, part, colors) {
    const fall = 310 * bit.time ** 2;

    pencil.globalAlpha = Math.min(1, 2.4 * (1 - part));
    pencil.fillStyle = bit.water ? colors.drop : colors.line;

    pencil.fillRect(
      Math.round((bit.x + bit.vx * bit.time) / 2) * 2,
      Math.round((bit.y + bit.vy * bit.time + fall) / 2) * 2,
      bit.size,
      bit.size,
    );
  },
  /** What the app's icon breathes: a dot, a star of four rays, one of eight. */
  star(pencil, bit, part, colors) {
    const rays = part < 0.26 ? 0 : part < 0.56 ? 4 : 8;
    const since = rays === 0 ? part / 0.26 : rays === 4 ? (part - 0.26) / 0.3 : (part - 0.56) / 0.44;
    const pop = rays ? 1 + 0.45 * Math.exp(-since * 9) * Math.cos(since * 14) : Math.min(1, since * 4);
    const reach = (rays === 0 ? 2.4 : rays === 4 ? 5.6 : 9) * pop;

    pencil.save();
    pencil.translate(bit.x + bit.lean * (0.15 + part), bit.y - 20 * part); // up and ahead of it, one after another, inside the water
    pencil.rotate(part * 0.5);
    pencil.globalAlpha = Math.min(1, (1 - part) * 3.2) * (1 - (bit.gone ?? 0));
    pencil.fillStyle = pencil.strokeStyle = colors.ink;
    pencil.lineCap = 'round';
    pencil.lineWidth = 2.6;
    pencil.beginPath();

    if (!rays) {
      pencil.arc(0, 0, reach, 0, 7);
      pencil.fill();
    }

    for (let ray = 0; ray < rays; ray++) {
      const angle = (ray / rays) * Math.PI * 2;

      pencil.moveTo(Math.cos(angle) * 1.2, Math.sin(angle) * 1.2);
      pencil.lineTo(Math.cos(angle) * reach, Math.sin(angle) * reach);
    }

    pencil.stroke();
    pencil.restore();
  },
};
