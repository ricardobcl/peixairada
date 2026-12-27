// ---- the fish awake (2026-12-24) ----------------------------------------------------------------------------------------
// The bar's pixel fish is it at rest. Awake it is a living one (public/lazy/fish.js, loaded the first time), on one canvas
// over the board: half out of the bar beside its line, in the water of its box, and across the list to the card an answer
// is about. It is drawn only while it is up: half the frames when it only hovers, none once you have been still for
// FISH_STILL_MS, and its WebGL context goes back KEEP_MS after its box shut. Where there is no WebGL 2 the pixel fish does the
// same; under reduced motion it stands still in its water.
const FISH_LEN = 68; // its body, px, and the canvas round it
const FISH_W = Math.round(FISH_LEN * 4.5);
const FISH_H = Math.round(FISH_LEN * 3.3);
const FISH_STILL_MS = 30_000;
const KEEP_FISH_MS = 60_000;

const live = {
  kit: /** @type {any} */ (null), // the module
  none: false, // no WebGL 2 here
  tries: 0, // times it could not be loaded
  fish: /** @type {any} */ (null),
  pen: /** @type {any} */ (null), // its Renderer
  canvas: /** @type {any} */ (null),
  fx: /** @type {any} */ (null), // its bubbles, drops and rings
  mode: '', // '' asleep, line, sink, talk, swim
  strip: { left: 0, top: 0, width: 0, height: 0 }, // its water: the box's, or the bar's edge beside its line
  wake: 0, // 0 its pixels … 1 itself
  deep: 0, // how far under the list's words it is
  bits: /** @type {any[]} */ ([]),
  leg: /** @type {any} */ (null),
  look: /** @type {any} */ (null), // the pointer, or your words as you type them
  readsTill: 0,
  stirred: 0,
  thinks: false,
  lit: '', // the chat whose card it lights, on whichever node that is…
  dark: 0, // …and the timer that puts it out
  sayFor: 0,
  moodTill: 0,
  next: { roam: 3, puff: 3, star: 0 },
  raf: 0, // its next frame…
  nap: 0, // …or the timer that asks for it, as it hovers
  at: 0,
  free: 0,
  colors: /** @type {any} */ ({}),
};

const FISH_MOODS = { sleepy: [0.8, 0, 0], curious: [0, 0, 1], glad: [0, 1, 0], calm: [0.06, 0, 0] };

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
  const [accent, ground, line] = tokenRgba(['--accent', '--bar', '--ink'], $('#sbar')).map(color => color.slice(0, 3));

  live.colors = {
    dark: ground[0] + ground[1] + ground[2] < 380,
    ink: hex(accent),
    ink2: hex(accent.map(value => value * 0.6)),
    water: hex(ground),
    line: hex(line),
  };
}

/** Up in `mode`, at a place; `wake`: how far it is itself already. */
function fishPut(mode, left, top, wake) {
  const { fish } = live;

  fishColors();
  Object.assign(fish, { x: left, y: top, vx: 0, vy: 0, face: 1, faceTo: 1, yaw: 0.1, path: [], front: 0 });
  fish.hist = fish.hist.map(() => [0.1, 0, 0]);
  Object.assign(live, { mode, wake, deep: 0, bits: [], leg: null, look: null, sayFor: 0, stirred: performance.now() });
  $('#sbSwim').classList.toggle('fup', mode === 'talk');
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
    for (let step = 0; step < 110; step++) live.fish.step(1 / 60); // where it would be by then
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
  live.mode = '';
  fishRests();
  $('#sbSwim').classList.remove('fup');
  $('#sbSwim .live')?.classList.remove('live');
  if (live.canvas) live.canvas.style.display = live.fx.style.display = 'none';
  clearTimeout(live.free);
  live.free = setTimeout(() => live.mode || fishFree(), KEEP_FISH_MS);
}

/** You are there: it looks, and moves again if it had stopped. */
function fishStir() {
  if (!live.mode) return;
  const slept = !live.raf && !live.nap;

  live.stirred = performance.now();
  if (!slept || REDUCED.matches) return;
  fishFeels('calm');
  fishGoes();
}

// ---- where it is ----------------------------------------------------------------------------------------------------------

/** Its line is up: it rises out of the bar beside it. */
async function fishRise(el) {
  if (!(await fishWanted(() => el.isConnected && !fishy.open))) return;
  const lane = el.getBoundingClientRect();
  const spot = lane.left + 48;

  live.strip = { left: lane.left, top: lane.top - 56, width: 190, height: 56 + lane.height };
  el.classList.add('live');
  fishPut('line', spot - 14, lane.top + 44, 0);
  live.fish.go(spot, lane.top + 17, { hurry: 0.35, face: 1 });
  fishFeels('curious', 2);
  fishGoes();
  if (!REDUCED.matches) setTimeout(() => live.mode === 'line' && fishDrops(12, true), 420);
}

function fishSink() {
  if (live.mode !== 'line') return;
  live.mode = 'sink';
  fishGoes(); // it may have dozed off, the line held by the pointer
  live.fish.go(live.fish.x + 26, live.strip.top + live.strip.height + 20, { hurry: 0.5, face: 1 });
  setTimeout(() => live.mode === 'sink' && fishStops(), 500);
}

/** Its box is up: it comes up in the water at its top. */
async function fishUp() {
  if (live.mode) fishStops();
  if (!(await fishWanted(() => fishy.open))) return;
  live.strip = fishWater();
  const { left, top, height } = live.strip;

  fishPut('talk', left + 60, top + height + 24, 0.3);
  live.fish.go(left + 88, top + height / 2, { hurry: 0.55, face: 1 });
  fishFeels(fishWaits().length ? 'curious' : 'calm', 1.8);
  fishGoes();
}

const fishDown = () => live.mode && fishStops();

const fishWater = () => {
  const { left, top, width, height } = $('#fishBox .fbtop').getBoundingClientRect();

  return { left, top, width, height };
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

  if (live.mode === 'talk') {
    live.fish.tx += across;
    live.fish.ty += down;
  }

  fishSize();
  if (!live.raf && !live.nap) fishPaint();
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
  live.fish.x += across;
  live.fish.tx += across;
  live.fish.y += down;
  live.fish.ty += down;
  fishSize();
}).observe($('#sbSwim'));

/** What an answer is about, when its card is in sight: it swims there and back, and the card lights up. */
function fishShow(id) {
  const card = document.querySelector(`#slist > .card[data-id="${CSS.escape(id)}"]`);
  const at = card?.getBoundingClientRect();
  const list = $('#slist').getBoundingClientRect();
  const foot = $('#fishBox').getBoundingClientRect().top;

  if (!at?.width || at.bottom < list.top + 24 || at.top + 24 > foot) return; // out of sight: its button is there
  if (live.mode !== 'talk' || REDUCED.matches) return fishLight(id);
  live.mode = 'swim';
  live.leg = { back: false, time: 0, id };
  fishRing(live.fish.x, live.strip.top + 8);
  fishSwim(at.right - 100, Math.min(at.bottom - 24, foot - 30), 1);
  used('fish:swim', { place: 'else' });
  noteMotion(id, 'fish:swim');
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

/** The light on a card: on its chat's, whichever node that is by now. */
function fishLight(id) {
  live.lit = id;
  clearTimeout(live.dark);
  if (id) live.dark = setTimeout(() => fishLight(''), 3200);
  fishLit();
}

function fishLit() {
  const lit = live.lit && document.querySelector(`#slist > .card[data-id="${CSS.escape(live.lit)}"]`);

  for (const card of document.querySelectorAll('#slist > .card.fishlit')) {
    card.classList.toggle('fishlit', card === lit);
  }

  if (lit) lit.classList.add('fishlit');
}

new MutationObserver(() => live.lit && fishLit()).observe($('#slist'), { childList: true }); // a card drawn anew is another node

function fishSwims(dt) {
  const { leg, fish, strip } = live;
  const away = Math.hypot(fish.tx - fish.x, fish.ty - fish.y);

  leg.time += dt;
  if (leg.time < 2.5 && (away > fish.len || fish.path.length)) return; // near enough to say which

  if (!leg.back) {
    fishLight(leg.id);
    live.leg = { back: true, time: 0 };
    return fishSwim(strip.left + 110, strip.top + strip.height / 2, -1);
  }

  live.mode = 'talk';
  live.next.roam = 5;
  fishRing(fish.x, strip.top + 8);
  fish.go(strip.left + 100, strip.top + strip.height / 2, { hurry: 0.4, face: -1 });
}

// ---- what it does ---------------------------------------------------------------------------------------------------------
/** A question is out: it breathes the app's own star till the answer comes, and then it speaks. */
function fishThinks(on) {
  if (on === live.thinks) return;
  live.thinks = on;
  fishStir();
  fishFeels(on ? 'curious' : 'calm');
  if (!on) live.sayFor = 1.6;
}

/** You type: it reads along. */
function fishReads() {
  if (!live.mode) return;
  const box = fishAsk.getBoundingClientRect();

  live.look = { x: box.left + 24 + ((fishAsk.value.length % 46) / 46) * (box.width - 40), y: box.top + 12, z: 90 };
  live.readsTill = performance.now() + 1300;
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

/** Drops off the bar's edge as it comes up, and with `pixels` its own, come off it as it wakes. */
function fishDrops(count, pixels = false) {
  const { fish, bits, strip } = live;

  for (let drop = 0; drop < count; drop++) {
    bits.push({
      kind: pixels ? 'pixel' : 'drop',
      x: fish.x + some(-0.5, 0.5) * fish.len * (pixels ? 1 : 0.5),
      y: Math.min(strip.top + 53, fish.y + some(-8, 8)),
      vx: some(-45, 45),
      vy: -some(40, pixels ? 100 : 170),
      size: some(0.9, pixels ? 2.4 : 2.2),
      time: 0,
      life: 1.2,
      dark: Math.random() < 0.3,
    });
  }
}

const fishRing = (left, top) => {
  for (let ring = 0; ring < 3; ring++) {
    live.bits.push({ kind: 'ring', x: left, y: top, time: -ring * 0.14, life: 0.95 });
  }
};

const fishBreath = kind => {
  const [left, top] = live.fish.nose;

  live.bits.push({
    kind,
    x: left,
    y: top - 2,
    size: some(1.2, 3.4),
    vy: some(26, 44),
    lean: live.fish.face * 9,
    time: 0,
    life: 1.7,
  });
};

/** In its box: it goes from one place in its water to another now and then, blows a bubble, looks at you. */
function fishRoams(dt) {
  const { fish, next, strip } = live;

  for (const what of Object.keys(next)) next[what] -= dt;

  if (live.thinks && next.star <= 0) {
    next.star = 0.7;
    fishBreath('star');
  } else if (!live.thinks && next.puff <= 0) {
    next.puff = some(4, 9);
    fishBreath('bubble');
  }

  if (next.roam > 0) return;
  next.roam = some(5, 10);
  fish.front = Math.random() < 0.3 ? 0.6 : 0;

  fish.go(strip.left + some(60, Math.max(70, Math.min(180, strip.width - 150))), strip.top + strip.height / 2, {
    face: Math.random() < 0.5 ? 1 : -1,
  });
}

// ---- its frames -----------------------------------------------------------------------------------------------------------
function fishFrame(now) {
  live.raf = 0;
  if (!live.mode) return;
  if (live.pen.lost) return fishStops(); // the browser took it back: the pixels again, a new one at the next wake
  const { fish } = live;

  const calm =
    ['talk', 'line'].includes(live.mode) && live.wake >= 1 && !live.thinks && Math.hypot(fish.vx, fish.vy) < 12;

  const dt = Math.min(0.1, Math.max(0, (now - live.at) / 1000));

  live.at = now;
  fishMoves(dt, now);
  fishPaint();

  if (!calm) {
    live.raf = requestAnimationFrame(fishFrame);
    return;
  }

  // nobody there: it dozes off where it is, and nothing is drawn till you stir
  if (!live.bits.length && now - live.stirred > (document.hasFocus() ? FISH_STILL_MS : 3000)) {
    if (fish.lidTo < 0.5) fishFeels('sleepy');
    if (fish.lid > 0.7) return;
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
  const was = fish.y;

  live.wake = clamp(live.wake + (mode === 'sink' ? -dt / 0.5 : dt / 0.95), 0, 1);
  live.deep = damp(live.deep, mode === 'swim' ? 1 : 0, 9, dt);
  fish.len = mix(low ? 19 : 40, FISH_LEN * (low ? 0.86 : 1), smooth(0, 1, live.wake) ** 1.25);
  if (live.readsTill && now > live.readsTill) Object.assign(live, { look: null, readsTill: 0 });
  fish.gaze = fish.path.length || mode === 'swim' ? null : live.look;
  if (live.moodTill && now > live.moodTill) fishFeels(live.thinks ? 'curious' : 'calm');
  live.sayFor = Math.max(0, live.sayFor - dt);
  fish.say = live.sayFor ? 0.25 + 0.25 * Math.sin(now / 70) : 0;
  for (let left = dt; left > 0; left -= 1 / 30) fish.step(Math.min(left, 1 / 30)); // a late frame, in steps it can take

  const edge = live.strip.top + 66;

  if (mode === 'line' && was > edge && fish.y <= edge) fishDrops(7);
  if (mode === 'talk') fishRoams(dt);
  if (mode === 'swim') fishSwims(dt);

  for (const bit of live.bits) {
    bit.time += dt;
    if (bit.vx === undefined) continue;
    bit.vy += 520 * dt;
    bit.x += bit.vx * dt;
    bit.y += bit.vy * dt;
  }

  live.bits = live.bits.filter(bit => bit.time < bit.life);
}

function fishPaint() {
  const { fish, pen, canvas, colors, deep, wake, strip, mode } = live;
  const { mix, smooth } = live.kit;
  const middle = fish.x - Math.cos(fish.yaw) * fish.len * 0.28;
  const whole = fish.len * 1.37;
  const cells = mix(26, Math.max(27, whole * 1.6), smooth(0.18, 0.95, wake) ** 2.2); // the bar's 26 pixels, ever finer
  const left = middle - FISH_W / 2;
  const top = fish.y - FISH_H / 2;

  pen.draw(fish, {
    cx: middle,
    cy: fish.y,
    block: wake >= 1 ? 0 : Math.max(1 / pen.dpr, whole / cells),
    pix: 1 - smooth(0.25, 0.75, wake),
    deep: deep * 0.9,
    dim: mix(0.62, colors.dark ? 0.44 : 0.36, deep),
    caustics: smooth(0.5, 1, wake),
    above: mode === 'talk' ? Math.max(0, strip.top - 9 - top) : 0, // its back may show over its water's edge
    below: mode === 'swim' ? 0 : Math.max(0, top + FISH_H - strip.top - strip.height),
    ...{ dark: colors.dark, ink: colors.ink, ink2: colors.ink2, water: colors.water },
  });

  canvas.style.transform = `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px)`;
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
  drop(pencil, bit, part, colors) {
    pencil.globalAlpha = 0.42 * (1 - part);
    pencil.fillStyle = colors.line;
    pencil.fillRect(bit.x - bit.size, bit.y - bit.size, bit.size * 2, bit.size * 2);
  },
  pixel(pencil, bit, part, colors) {
    pencil.globalAlpha = 1 - part;
    pencil.fillStyle = bit.dark ? colors.ink2 : colors.ink;
    pencil.fillRect(bit.x - bit.size, bit.y - bit.size, bit.size * 2, bit.size * 2);
  },
  ring(pencil, bit, part, colors) {
    const across = 14 + 62 * Math.sqrt(part);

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
  /** What the app's icon breathes: a dot, a star of four rays, one of eight. */
  star(pencil, bit, part, colors) {
    const rays = part < 0.26 ? 0 : part < 0.56 ? 4 : 8;
    const since = rays === 0 ? part / 0.26 : rays === 4 ? (part - 0.26) / 0.3 : (part - 0.56) / 0.44;
    const pop = rays ? 1 + 0.45 * Math.exp(-since * 9) * Math.cos(since * 14) : Math.min(1, since * 4);
    const reach = (rays === 0 ? 2.4 : rays === 4 ? 5.6 : 9) * pop;

    pencil.save();
    pencil.translate(bit.x + bit.lean * part + Math.sin(bit.time * 4 + bit.size) * 2, bit.y - 30 * bit.time);
    pencil.rotate(part * 0.5);
    pencil.globalAlpha = Math.min(1, (1 - part) * 3.2);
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
