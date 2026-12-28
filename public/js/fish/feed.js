// ---- a crumb for the fish (2026-12-28) ------------------------------------------------------------------------------------
// A press on its water, where nothing else takes it, drops one there: it sinks, and the fish leaves its place for it, eats it
// and goes back. For nothing but itself. No more than CRUMBS_MAX at once; none without the living fish, or as motion is
// reduced.
const CRUMBS_MAX = 5;
const CRUMB_SINKS = 13; // px a second

const fishCrumbs = () => live.bits.filter(bit => bit.kind === 'crumb');

/** Whether it would come for one. */
const fishHungry = () => live.mode === 'talk' && !REDUCED.matches && fishCrumbs().length < CRUMBS_MAX;

function fishFed(event) {
  if (!fishHungry()) return;
  live.bits.push({ kind: 'crumb', x: event.clientX, y: event.clientY, time: 0, life: Infinity, seen: false });
  fishStir();
  used('fish:feed', { place: 'else' });
}

/** After the first of them: true while there is one. */
function fishHunts(dt) {
  const { fish, strip, kit } = live;
  const crumbs = fishCrumbs();
  const [crumb] = crumbs;

  if (!crumb) return false;
  for (const one of crumbs) one.y = Math.min(one.y + CRUMB_SINKS * dt, strip.top + strip.height - 7);
  if (crumb.time < 0.12) return true;
  const side = crumb.x < fish.x ? -1 : 1;
  const goal = [crumb.x - side * 22, kit.clamp(crumb.y, strip.top + 20, strip.top + strip.height - 18)];
  const [across, down] = [Math.abs(crumb.x - fish.nose[0]), Math.abs(crumb.y - fish.nose[1])];

  if (!crumb.seen) {
    crumb.seen = true;
    fishFeels('curious', 1);
    fish.go(...goal, { hurry: 0.9, face: side });
  }

  [fish.tx, fish.ty, fish.faceTo] = [...goal, side];
  fish.gaze = { x: crumb.x, y: crumb.y, z: 40 };
  if (Math.hypot(across, down) < 46) fish.say = 1;
  if (Math.hypot(across, down) > 15 && !(across < 12 && down < 24)) return true;

  // eaten: it chews, and goes back once there is no other
  live.bits = live.bits.filter(bit => bit !== crumb);
  live.sayFor = 0.48;
  fish.squashV += 1.8;
  fishFeels('glad', 0.9);
  setTimeout(() => live.mode === 'talk' && fishBreath('bubble'), 300);
  if (crumbs.length > 1) return true;
  fish.go(...fishSpot(), { hurry: 0.25, face: fbox.calm ? null : 1 });
  live.next.roam = fishRest();
  return false;
}
