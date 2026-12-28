// ---- the living fish, home from its box (2026-12-28) ----------------------------------------------------------------------
// The box is gone at once, the keys back where they were, and only the fish is still in the air: out of the water that was
// there, over in an arc and down into the bar, to its post when it has something for you, else ahead of itself; from there
// it is the bar's pixels, which swim on. Where that can't be seen, or motion is reduced, it is them at once.
const LEAP_RISE = 64; // how far over its water it goes, px…
const LEAP_PULL = 2500; // …and what brings it down, px a second, each second
const LEAP_AHEAD = 96;

const fishDrops = (left, top, count, speed) => {
  for (let drop = 0; drop < count; drop++) {
    const way = -Math.PI / 2 + some(-0.95, 0.95);

    live.bits.push({
      kind: 'drop',
      x: left,
      y: top,
      vx: Math.cos(way) * speed * some(0.4, 1.4),
      vy: Math.sin(way) * speed * some(0.6, 1.3),
      size: Math.random() < 0.4 ? 3 : 2,
      water: Math.random() < 0.7,
      time: 0,
      life: some(0.45, 0.65),
    });
  }
};

/** Off, its box just gone. False where it would not be seen. */
function fishLeaps() {
  const { fish, strip } = live;
  const lane = $('#sbSwim').getBoundingClientRect();

  if (live.mode !== 'talk' || REDUCED.matches || document.hidden || !swim.under || live.pen.lost) return false;
  if (fishBox.classList.contains('over') || lane.width < 160) return false; // over the chat, or no bar to go to
  if (fish.y > strip.top + strip.height) return false; // it was still on its way up
  const post = !!fishHas();
  const ends = Math.min(lane.right, strip.left + strip.width) - 40;
  const to = post ? lane.left + FISH_POST + 13 : Math.max(lane.left + 40, Math.min(ends, fish.x + LEAP_AHEAD));
  const speed = Math.sqrt(2 * LEAP_PULL * LEAP_RISE);
  const last = speed / LEAP_PULL + Math.sqrt((2 * (LEAP_RISE + lane.top + 34 - fish.y)) / LEAP_PULL);
  const top = fish.y - LEAP_RISE - 70;

  live.leap = { time: 0, last, from: [fish.x, fish.y], across: (to - fish.x) / last, speed, floor: lane.top, post };
  live.mode = 'leap';
  live.bits = [];
  live.strip = { left: strip.left - 40, top, width: strip.width + 80, height: lane.bottom - top };
  Object.assign(fish, { asleep: 0, asleepTo: 0, path: [], say: 0 });
  fishFeels('glad', 2);
  fishDrops(fish.x + 16, fish.y - 8, 9, 150);
  fishSize();
  fishGoes();
  noteMotion(null, 'fish:leap', post ? 'post' : 'ahead');
  return true;
}

/** In the air: nose first along its arc, round to the other side when that is where it goes. */
function fishFlight(dt) {
  const { leap, fish } = live;
  const { clamp, damp } = live.kit;

  if (leap.down) {
    if (!live.bits.length) fishStops(); // its splash has settled
    return;
  }

  leap.time += dt;
  fish.t += dt;
  fish.vx = leap.across;
  fish.vy = LEAP_PULL * leap.time - leap.speed;
  fish.x = leap.from[0] + leap.across * leap.time;
  fish.y = leap.from[1] - leap.speed * leap.time + (LEAP_PULL * leap.time ** 2) / 2;
  const nose = Math.atan2(-fish.vy, Math.abs(leap.across) * 2.6 + 60);
  const left = leap.across < 0;

  fish.pitch = damp(fish.pitch, clamp(nose, -1.35, 1.1), 15, dt);
  fish.yaw = damp(fish.yaw, left && leap.time > 0.06 ? Math.PI - 0.2 : 0.2, 9, dt);
  fish.phase += Math.PI * 10 * dt;
  fish.amp = damp(fish.amp, 1.15, 12, dt);
  fish.bend = 0.35 * Math.sin(leap.time * 13);
  fish.squash = damp(fish.squash, 0.1, 8, dt);
  fish.speed = fish.len * 2;
  fish.breathe(dt);
  fish.express(dt);
  fish.look(dt, left ? -0.4 : 0.4, fish.vy > 0 ? 1 : -1);
  fish.remember(dt);

  if (!leap.wet && fish.y > leap.floor - 24) {
    leap.wet = true;
    fishDrops(fish.x + 6, leap.floor, 16, 190);
  }

  if (leap.time < leap.last) return;
  const lane = $('#sbSwim');
  const own = lane.querySelector('.swimmer').offsetWidth / 2;
  const at = fish.x - lane.getBoundingClientRect().left - own;

  leap.down = true;
  live.canvas.style.display = 'none';
  fishJumps({ x: leap.post ? FISH_POST : Math.max(0, Math.min(swimEnd(lane.clientWidth), at)), dir: 1 });
}
