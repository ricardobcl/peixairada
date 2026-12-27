// The status bar's fish, alive: what its pixels turn into when it wakes, drawn by WebGL 2. A module of its own, which the
// page imports from /lazy/fish.js the first time it wants it: a board whose fish never wakes never loads it.
// **A Fish is numbers alone**: where it is, where it was told to go, and what its body does about it, moved on by step().
// It touches no page, so a test runs it in Node. **A Renderer is one canvas that follows a fish.** The body is one mesh,
// made once, in lengths of the fish along a straight spine; each frame the vertex shader hangs it on the spine as it
// bends now (Fish.spine). It is drawn into a multisampled buffer, and a last pass lays that on the canvas: in blocks
// while it wakes, dim and wavering while it is under something.
// Places are px of whoever draws it, y down; in the shaders y is up. Times are seconds, angles radians.

const TAU = Math.PI * 2;
/** How many places the spine is given at, and how far they reach: from the nose, in lengths of the body, past the tail fin. */
const KNOTS = 30;
const REACH = 1.75;
/** How far the eye that sees it is from the page, px, and how far over it: its tail beats sideways, which from its flank is
 *  only nearer and farther. */
const EYE_FAR = 900;
const FROM_ABOVE = 0.2;

export const clamp = (value, low, high) => (value < low ? low : value > high ? high : value);
export const mix = (from, to, part) => from + (to - from) * part;

/** 0 up to `from`, 1 past `to`, eased in between. */
export const smooth = (from, to, value) => {
  const part = clamp((value - from) / (to - from), 0, 1);

  return part * part * (3 - 2 * part);
};

/** `now`, moved towards `goal` for `dt` seconds: `rate` is how fast, a second. The same whatever the frame rate. */
export const damp = (now, goal, rate, dt) => mix(goal, now, Math.exp(-rate * dt));

/** A smooth curve through `values` at the places `where`, that never swings past one (a monotone cubic). */
function curve(where, values) {
  const widths = where.slice(1).map((end, at) => end - where[at]);
  const slopes = widths.map((width, at) => (values[at + 1] - values[at]) / width);

  const tangents = where.map((_, at) => {
    const before = slopes[at - 1] ?? slopes[0];
    const after = slopes[at] ?? before;

    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });

  return along => {
    const at = Math.max(
      0,
      widths.findLastIndex((_, index) => where[index] <= along),
    );

    const part = clamp((along - where[at]) / widths[at], 0, 1);
    const eased = part * part * (3 - 2 * part);
    const leaving = part * (1 - part) ** 2 * tangents[at];
    const arriving = part * part * (part - 1) * tangents[at + 1];

    return mix(values[at], values[at + 1], eased) + (leaving + arriving) * widths[at];
  };
}

// ---- its shape, in lengths of its body: the app icon's lens and round eye, with the pixel fish's stripes (the shader's)

/** How far the back is over the spine, the belly under it and the flanks beside it, from the nose (0) to the tail (1). */
const ALONG = [0, 0.012, 0.05, 0.14, 0.29, 0.45, 0.6, 0.76, 0.9, 1];
const BACK = curve(ALONG, [0, 0.03, 0.085, 0.17, 0.268, 0.318, 0.312, 0.232, 0.122, 0.094]);
const BELLY = curve(ALONG, [0, 0.03, 0.082, 0.164, 0.26, 0.31, 0.3, 0.218, 0.114, 0.09]);

const FLANK = curve(
  [0, 0.012, 0.05, 0.14, 0.29, 0.45, 0.6, 0.78, 0.92, 1],
  [0, 0.03, 0.075, 0.132, 0.186, 0.202, 0.176, 0.096, 0.04, 0.016],
);

const EYE = { along: 0.232, up: 0.088, radius: 0.078, out: 0.68 };

/** A half wave over 0…1, its top moved by `lean`. */
const hump = (part, lean) => Math.sin(Math.PI * part ** lean);

/** The tail fin, forked: `part` runs from its lower tip to its upper one, `out` from its root to its edge. */
function tailFin(part, out) {
  const lobe = part * 2 - 1;
  const reach = 0.36 * (1 - 0.34 * (1 - Math.abs(lobe) ** 1.5)) * (1 - 0.1 * Math.abs(lobe) ** 6);

  return [0.95 + reach * out, mix(0.07 * lobe, 0.31 * lobe * (0.94 + 0.06 * out), out ** 0.72)];
}

/** A fin along the back or the belly (`side` 1 or -1), from `front` to `rear`, its edge swept behind its root. */
const ridgeFin = (side, front, rear, sweep, height) => (part, out) => {
  const along = mix(front, rear, part);
  const root = (side > 0 ? BACK : BELLY)(along);

  return [
    along + sweep * out * (0.35 + 0.65 * part),
    side * (root * 0.86 + (height(part) + root * 0.14) * out), // its root is inside the body
  ];
};

/** The fins in the middle: sheets of `cells`, how much they give (`flex`), and `at`, their shape. */
const MIDDLE_FINS = [
  { cells: [40, 16], flex: 0.3, at: tailFin },
  { cells: [34, 9], flex: 0.16, at: ridgeFin(1, 0.36, 0.82, 0.17, part => 0.035 + 0.125 * hump(part, 0.78) ** 0.8) },
  { cells: [24, 9], flex: 0.16, at: ridgeFin(-1, 0.62, 0.84, 0.15, part => 0.03 + 0.1 * hump(part, 0.75) ** 0.8) },
];

/** The pair it sculls with, the pectorals: a fan off a root on the flank, how `broad`, opened over `angles`. */
const PECTORAL = {
  at: [0.45, -0.085, 0.95],
  broad: 0.075,
  angles: [0.32, -0.78],
  reach: part => 0.15 + 0.11 * hump(part, 0.62),
};

const KIND = { body: 0, middle: 1, paired: 2, eye: 3 };

/** The body's skin at `along`, `angle` round it (0 is a flank, a quarter turn the back). */
function skin(along, angle) {
  const across = Math.cos(angle);
  const upward = Math.sin(angle);
  const swell = value => Math.sign(value) * Math.abs(value) ** 0.92;
  const end = along > 0.9 ? Math.sqrt(Math.max(0, 1 - ((along - 0.9) / 0.1) ** 2.4)) : 1; // it closes, round, inside the tail's root

  return [along, (upward > 0 ? BACK : BELLY)(along) * swell(upward) * end, FLANK(along) * swell(across) * end];
}

/** Which way the skin faces there, off its neighbours. */
function skinNormal(along, angle) {
  const less = (one, other) => one.map((value, axis) => value - other[axis]);
  const down = less(skin(Math.min(1, along + 0.004), angle), skin(Math.max(0, along - 0.004), angle));
  const round = less(skin(along, angle + 0.02), skin(along, angle - 0.02));
  const across = [1, 2, 0].map((axis, at) => down[axis] * round[(at + 2) % 3] - down[(at + 2) % 3] * round[axis]);
  const size = Math.hypot(...across);

  if (size < 1e-9) return [-1, 0, 0]; // the nose, a point
  const [, up, out] = skin(along, angle);
  const outward = across[1] * up + across[2] * out < 0 ? -size : size;

  return across.map(value => value / outward);
}

/**
 * The mesh. `place` is where a corner is along, over and beside the spine, and its KIND; `detail` four numbers the
 * shaders read by kind (see where each is made); `facing` its normal, but a paired fin's: which side.
 */
function buildMesh() {
  const place = [];
  const detail = [];
  const facing = [];
  const solid = [];
  const fins = [];

  /** A sheet of cells, two triangles each, its corners from `at(part, out)`, both 0…1. */
  const sheet = (into, columns, rows, at) => {
    for (let column = 0; column <= columns; column++) {
      for (let row = 0; row <= rows; row++) {
        const corner = at(column / columns, row / rows);
        const here = place.length / 4;
        const before = here - rows - 1; // the same row, a column back

        place.push(...corner.place);
        detail.push(...corner.detail);
        facing.push(...corner.facing);
        if (column && row) into.push(before - 1, here - 1, before, before, here - 1, here);
      }
    }
  };

  // the body, its corners closer together at the head. detail: along, and round it from the back (0) to the belly (1)
  sheet(solid, 72, 36, (part, turn) => {
    const along = part ** 1.55;
    const angle = turn * TAU + Math.PI / 2;

    return {
      place: [...skin(along, angle), KIND.body],
      detail: [along, Math.abs(((turn + 0.5) % 1) - 0.5) * 2, 0, 0],
      facing: skinNormal(along, angle),
    };
  });

  // the eyes, spheres set into the head. detail: the radius, the side
  for (const side of [1, -1]) {
    sheet(solid, 12, 18, (part, turn) => {
      const ring = Math.sin(part * Math.PI);

      return {
        place: [EYE.along, EYE.up, side * FLANK(EYE.along) * EYE.out, KIND.eye],
        detail: [EYE.radius, side, 0, 0],
        facing: [Math.cos(part * Math.PI), ring * Math.cos(turn * TAU), ring * Math.sin(turn * TAU)],
      };
    });
  }

  // detail: along the fin, out from its root, which fin, how much it gives
  MIDDLE_FINS.forEach(({ cells, flex, at }, fin) => {
    sheet(fins, cells[0], cells[1], (part, out) => ({
      place: [...at(part, out), 0, KIND.middle],
      detail: [part, out, fin, flex],
      facing: [0, 0, 1],
    }));
  });

  // detail: along the fin, out from its root, and how far back and up that corner is from the root
  const { at, broad, angles, reach } = PECTORAL;

  for (const side of [1, -1]) {
    sheet(fins, 16, 8, (part, out) => {
      const angle = mix(angles[0], angles[1], part);
      const length = reach(part) * out;
      const root = broad * (0.5 - part); // its upper ray off the root's top, so the fan opens and never crosses itself

      return {
        place: [at[0] + root * 0.4, at[1] + root, side * FLANK(at[0]) * at[2], KIND.paired],
        detail: [part, out, length * Math.cos(angle), length * Math.sin(angle)],
        facing: [0, side, 0],
      };
    });
  }

  return { corners: [place, detail, facing], solid, fins };
}

// ---- the shaders

/** `#rrggbb` as three numbers, 0…1. */
const channels = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
/** …as light, a GLSL vec3: the shading adds light up, and the last line of FISH_FRAGMENT turns it back. */
const asLight = hex => `vec3(${channels(hex).map(value => (value ** 2.2).toFixed(9))})`;

/** What the vertex shader and the fragment shader both know. */
const SHARED = `#version 300 es
precision highp float;
const int BODY = ${KIND.body}, MIDDLE = ${KIND.middle}, PAIRED = ${KIND.paired};
const float EYE_FAR = ${EYE_FAR}.;
const vec3 UP = vec3(0., ${Math.cos(FROM_ABOVE).toFixed(6)}, ${Math.sin(FROM_ABOVE).toFixed(6)}); // as seen from a little above
const float GILL = .4; // where its gill is, along the body
uniform float time, mouth, gill, wide;`;

const FISH_VERTEX = `${SHARED}
layout(location = 0) in vec4 place;
layout(location = 1) in vec4 corner;
layout(location = 2) in vec3 facing;
uniform vec4 spineAt[${KNOTS}]; // where, and its roll
uniform vec3 spineTo[${KNOTS}]; // which way it heads
uniform vec2 halfView; // half the canvas, px
uniform float middle, size, finUp, squash; // the canvas's middle, y down; the fish's length
uniform vec2 wave; // the swimming wave: its phase, and how far it throws a fin
uniform vec3 flap; // the pectorals' angles, left and right, and how hard they scull
uniform vec2 lift; // …and how high each pectoral's tip is held
uniform vec3 gaze;
out vec3 world, normal, pupil, upward, ahead;
out vec4 detail;
out float side;
flat out int kind;

void spine(float along, out vec3 at, out vec3 to, out vec3 up, out vec3 right) {
  float knot = clamp(along / ${REACH}, 0., .9999) * ${KNOTS - 1}., part = fract(knot);
  int before = int(knot);
  vec4 here = mix(spineAt[before], spineAt[before + 1], part);
  at = here.xyz;
  to = normalize(mix(spineTo[before], spineTo[before + 1], part));
  vec3 level = normalize(cross(to, UP)), over = cross(level, to);
  right = level * cos(here.w) + over * sin(here.w);
  up = over * cos(here.w) - level * sin(here.w);
}

void main() {
  kind = int(place.w + .5);
  detail = corner;
  vec3 spot = place.xyz, at, to, up, right;
  float along = spot.x;
  if (kind == BODY) {
    float nose = 1. - smoothstep(0., .085, along);
    spot.y += mouth * nose * (spot.y < 0. ? -.042 : .012);
    spot.x -= mouth * nose * .02;
    along = max(0., spot.x);
    float cover = smoothstep(GILL - .105, GILL, along) * (1. - smoothstep(GILL, GILL + .027, along));
    cover *= 1. - smoothstep(.3, .95, abs(corner.y * 2. - 1.));
    spot.yz += normalize(facing.yz + 1e-5) * gill * cover * .016;
    spot.yz *= 1. - squash * vec2(.55, .3);
    spine(along, at, to, up, right);
    at += (to * (along - spot.x) + up * spot.y + right * spot.z) * size;
    normal = normalize(up * facing.y + right * facing.z - to * facing.x);
  } else if (kind == MIDDLE) {
    // a sheet whose far edge trails behind its root, so the spine's own wave runs on through it
    spine(along, at, to, up, right);
    float loose = corner.y * corner.y * corner.w, beat = wave.x - along * 7.5 - corner.y * 1.6;
    float sway = loose * (sin(beat) * wave.y + (.1 + .22 * flap.z) * sin(time * 2.1 + corner.x * 5. + corner.y * 2.));
    at += (up * spot.y * mix(1., finUp, corner.y) * (1. - squash * .4) + right * sway) * size;
    normal = normalize(right + to * .5 * loose * cos(beat) + up * .12 * sin(corner.x * 40.));
  } else if (kind == PAIRED) {
    side = facing.y;
    float lag = corner.y * corner.y;
    float angle = (side > 0. ? flap.x : flap.y) + lag * .55 * sin(time * 5.2 + corner.x * 2.2 + side) * flap.z;
    spine(along, at, to, up, right);
    vec3 outward = right * side, back = outward * sin(angle) - to * cos(angle);
    float rise = (side > 0. ? lift.x : lift.y) * corner.y;
    at += (up * (spot.y + corner.w + rise) + right * spot.z + back * corner.z) * size;
    normal = normalize(outward * cos(angle) + to * sin(angle));
  } else {
    side = corner.y;
    spine(along, at, to, up, right);
    normal = to * facing.x + up * facing.y + right * facing.z;
    at += (up * spot.y * (1. - squash * .55) + right * spot.z + normal * corner.x * (1. + .13 * wide)) * size;
    upward = up;
    ahead = to;
    // the pupil goes after what it looks at, as far as an eye on that side can
    vec3 axis = normalize(right * side + to * .22 + up * .06), look = normalize(gaze - at);
    pupil = normalize(axis + look * .62 * smoothstep(-.35, .5, dot(look, axis)));
  }
  world = at;
  float nearer = (EYE_FAR - at.z) / EYE_FAR;
  gl_Position = vec4(at.x / halfView.x, (at.y + middle) / halfView.y, -at.z / 600. * nearer, nearer);
}`;

const FISH_FRAGMENT = `${SHARED}
in vec3 world, normal, pupil, upward, ahead;
in vec4 detail;
in float side;
flat in int kind;
uniform float dark, caustics, lid, joy, brow, pix;
uniform vec3 ink, ink2, water; // the bar's fish, its stripes and its eye
out vec4 colour;
float striped = 0., eyed = 0.; // what a spot is to the bar's fish, which has only those three

const vec3 BACK = ${asLight('#a8431f')}, FLANK = ${asLight('#dc6c3c')}, BELLY = ${asLight('#ffe6c4')};
const vec3 FIN = ${asLight('#c9552a')}, FIN_TIP = ${asLight('#f7a066')};
const vec3 STRIPE = ${asLight('#7a2f16')}, INK = ${asLight('#54200f')};
const float TOON = .62; // how much of a drawing it is, the rest a real fish
const float JAW = .085; // how far along its mouth reaches

/** 1 up to low, 0 past high. */
float fall(float low, float high, float value) { return 1. - smoothstep(low, high, value); }

float hash(vec2 at) {
  at = fract(at * vec2(123.34, 456.21));
  at += dot(at, at + 45.32);
  return fract(at.x * at.y);
}

float noise(vec2 at) {
  vec2 cell = floor(at), part = fract(at);
  part = part * part * (3. - 2. * part);
  vec2 left = vec2(hash(cell), hash(cell + vec2(0, 1))), right = vec2(hash(cell + vec2(1, 0)), hash(cell + vec2(1, 1)));
  vec2 row = mix(left, right, part.x);
  return mix(row.x, row.y, part.y);
}

float clouds(vec2 at) { return noise(at) * .55 + noise(at * 2.1 + 7.) * .28 + noise(at * 4.3 + 3.) * .17; }

/** The net of light that ripples draw on what is under them. */
float caustic(vec2 at, float now) {
  vec2 start = mod(at * 6.2832, 6.2832) - 250., bent = start;
  float sum = 1.;
  for (int turn = 1; turn <= 4; turn++) {
    float when = now * (1. - 3.5 / float(turn));
    bent = start + vec2(cos(when - bent.x) + sin(when + bent.y), sin(when - bent.y) + cos(when + bent.x));
    sum += 1. / length(vec2(start.x / (sin(bent.x + when) / .005), start.y / (cos(bent.y + when) / .005)));
  }
  return pow(abs(1.17 - pow(sum / 4., 1.4)), 8.);
}

/** Lit as a drawing is: a shade, a tone and a light, with hard edges, and ink where it turns away. */
vec3 drawn(vec3 base, vec3 facing, vec3 eye, float gloss, float ripple) {
  vec3 sun = normalize(vec3(-.32, .72, .68));
  float towards = dot(facing, sun), soft = max(fwidth(towards), .012);
  float lit = smoothstep(.02 - soft, .10 + soft, towards), top = smoothstep(.62 - soft, .70 + soft, towards);
  vec3 shade = base * mix(mix(vec3(.80, .60, .52), vec3(.66, .47, .45), dark), vec3(1.04), lit);
  shade *= 1. + top * vec3(.24, .20, .14);
  shade += base * base * smoothstep(.25, .75, -facing.y) * .22;
  shade *= 1. + ripple * lit * .45;
  shade += smoothstep(.986 - soft, .991 + soft, max(0., dot(facing, normalize(sun + eye)))) * vec3(.46, .38, .26) * gloss;
  return mix(shade, INK, smoothstep(.66, .92, 1. - max(0., dot(facing, eye))) * .45);
}

/** Lit as a wet thing is: sky and sun, light back up off the board, a shine, and a rim of the water's colour. */
vec3 real(vec3 base, vec3 facing, vec3 eye, float gloss, float sheen, float ripple) {
  vec3 sun = normalize(vec3(-.35, .72, .66)), tint = mix(vec3(1.), base * 2.2 + .2, .6);
  float direct = max(0., dot(facing, sun) * .62 + .38), shine = max(0., dot(facing, normalize(sun + eye)));
  vec3 sky = mix(vec3(.34, .33, .31), vec3(.66, .70, .70), facing.y * .5 + .5) * mix(1.05, .62, dark);
  vec3 shade = base * (sky * .55 + direct * direct * vec3(1.42, 1.32, 1.18) * (1. + ripple * 1.25));
  shade += base * base * max(0., -facing.y) * .25;
  shade += (pow(shine, 140.) * .55 * gloss + pow(shine, 18.) * sheen * .34 * tint) * (1. + ripple);
  float rim = pow(1. - max(0., dot(facing, eye)), 3.2) * (.3 + .7 * smoothstep(-.4, .8, facing.y));
  return shade + rim * mix(vec3(.15, .19, .19), vec3(.10, .24, .29), dark);
}

vec3 light(vec3 base, vec3 facing, vec3 eye, float gloss, float sheen, float ripple) {
  return mix(real(base, facing, eye, gloss, sheen, ripple), drawn(base, facing, eye, gloss, ripple), TOON);
}

vec3 body(vec3 facing, vec3 eye, float ripple) {
  float along = detail.x, arc = detail.y; // arc: from the back (0) to the belly (1)
  float level = arc * 2. - 1., bulge = 1. - level * level;
  float tone = arc + .05 * (clouds(vec2(along * 9., arc * 5.)) - .5);
  vec3 skin = mix(BACK, FLANK, smoothstep(0., .3456, tone));
  skin = mix(skin, BELLY, smoothstep(.5992, .8208, tone) * (.38 + .62 * smoothstep(.015, .11, along)));
  skin = mix(skin, FIN, smoothstep(.86, 1., along) * .8);

  // the scales, each lying over the one behind it; none where they would be finer than the pixels
  vec2 grid = vec2(along * 17., arc * 8.);
  float shown = .34 * smoothstep(GILL - .07, GILL + .10, along) * fall(.86, .99, along);
  shown *= fall(.3, .85, max(fwidth(grid.x), fwidth(grid.y)));
  float edge = 0., tilt = 0., own = 0.;
  for (int back = 2; back >= 0; back--) {
    float column = floor(grid.x) - float(back), odd = mod(column, 2.) * .5;
    vec2 centre = vec2(column, floor(grid.y - odd) + .5 + odd), off = grid - centre;
    float away = length(off * vec2(.56, 1.12));
    if (away < .86) {
      edge = smoothstep(.56, .86, away);
      tilt = off.x * .5 - .5;
      own = hash(centre);
      break;
    }
  }
  skin *= 1. + shown * ((own - .5) * .18 - edge * .34 + .08);
  skin += shown * .03 * smoothstep(.1, .55, 1. - edge) * smoothstep(0., .5, own) * BELLY;
  vec3 uneven = vec3(hash(vec2(own, 1.7)), hash(vec2(own, 4.1)), hash(vec2(own, 9.3))) - .5;
  facing = normalize(facing + shown * uneven * .34);
  float sheen = .3 * (1. + shown * (tilt * .5 + .35 - edge * .6));

  // the pixel fish's three stripes
  float bars = 0.;
  for (float bar = 0.; bar < 3.; bar++) {
    float thick = (.027 - bar * .004) * (1. + .5 * pix) * fall(.05, .62 - bar * .03, abs(level + .22));
    bars = max(bars, fall(thick - .004, thick + .008, abs(along - GILL - .165 - bar * .135 - .045 * bulge)) * smoothstep(.002, .012, thick));
  }
  skin = mix(skin, STRIPE, bars * .78);
  striped = bars;

  // the gill's cover, lifting as it breathes, and the one stroke that draws it
  float past = along - (GILL + .001 + .045 * bulge - .02 * level), cover = fall(.55, .95, abs(level));
  skin *= 1. - cover * (.22 + .5 * gill) * exp(-pow(max(0., past) / (.010 + .012 * gill), 1.2)) * step(0., past);
  skin *= 1. + cover * .16 * exp(-pow(max(0., -past) / .02, 1.5)) * step(past, 0.);
  float beyond = max(0., abs(level + .02) - .50) * .30, blur = fwidth(past) + .002;
  float stroke = fall(.0185 - blur, .0185 + blur, length(vec2(past + .006, beyond)));
  skin = mix(skin, STRIPE * .75, stroke * TOON);

  // the mouth: a line from the lip up to its corner, open as it breathes and speaks
  float corner = .5392 + .17 * max(0., -brow) - .05 * joy, low = clamp((1. - arc) / (1. - corner), 0., 1.);
  float jaw = JAW * (1. + .3 * joy) * (.42 + .58 * low * low), gape = mouth * JAW * .60 * sqrt(max(0., 1. - low * low));
  float line = .005744 * (.45 + .55 * low), soft = fwidth(along) * .75 + .001;
  float lip = fall(line - soft, line + soft, max(jaw - along, along - jaw - gape));
  skin = mix(skin, mix(vec3(.09, .012, .01), INK * .8, TOON), lip * smoothstep(corner - .035, corner + .01, arc) * .9);

  // the line along its side, and what a glad fish does with its cheeks
  float dashes = step(.3, along) * step(along, .93) * step(.45, fract(along * 8.5));
  skin *= 1. - .1064 * shown * dashes * fall(.004, .012, abs(arc - .40 - .06 * sin(along * 3.4 - .4)));
  float blush = fall(.02, .085, length(vec2(along - .30, (arc - .60) * .42))) * TOON;
  return light(mix(skin, BACK * 1.15, blush * (.16 + .34 * joy)), facing, eye, 1. - .5 * shown * edge, sheen, ripple);
}

vec3 eyeball(vec3 facing, vec3 eye) {
  vec3 axis = normalize(ahead * .2 + normalize(cross(ahead, upward)) * side);
  float iris = dot(facing, normalize(mix(axis, normalize(pupil), .8))), soft = fwidth(iris) + .004;
  float edge = .7 - .16 * wide;
  vec3 ball = mix(vec3(.93, .90, .84), vec3(.022, .014, .012), smoothstep(edge - soft, edge + soft, iris));
  eyed = smoothstep(edge - soft, edge + soft, iris);
  ball = mix(ball, INK, fall(.30 - soft, .30 + soft, dot(facing, axis))) * (.86 + .14 * smoothstep(-.3, .5, facing.y));
  ball += pow(max(0., dot(facing, normalize(normalize(vec3(-.35, .8, .62)) + eye))), 160.) * 2.6;
  ball += pow(max(0., dot(facing, normalize(normalize(vec3(.6, -.3, .7)) + eye))), 60.) * .22;

  // the lid comes down over it, tipped by the brow; glad, it is shut in an arc
  vec3 drawnAt = normalize(axis + eye * 1.6), fore = normalize(ahead - drawnAt * dot(ahead, drawnAt));
  float across = dot(facing, fore), height = dot(facing, normalize(cross(fore, drawnAt)) * -side) + brow * across;
  float thin = fwidth(height) + .01, glad = smoothstep(.35, .6, joy);
  float hem = mix(1.25, -.3, lid) - .5 * lid * (1. - across * across);
  float smile = fall(.2 - thin, .2 + thin, abs(height - .42 + 1.2 * across * across)) * step(abs(across), .84);
  float lash = fall(.17 - thin, .17 + thin, abs(height - hem)) * step(.10, lid) * (1. - glad);
  vec3 skin = light(mix(FLANK * 1.06, BACK, .08), facing, eye, .1, .1, 0.);
  ball = mix(ball, skin, max(max(smoothstep(hem - thin, hem + thin, height), glad), smoothstep(.88, .98, lid)));
  return mix(ball, INK * .7, max(lash, smile * glad) * .95);
}

/** A fin: rays that fork on their way out, thinner between them. */
vec4 fin(vec3 facing, vec3 eye, float ripple) {
  float far = detail.y;
  int which = kind == MIDDLE ? int(detail.z + .5) : 3;
  float ray = detail.x * vec4(11., 9., 7., 12.)[which];
  float one = abs(fract(ray) - .5) * 2., two = abs(fract(ray * 2. + .5) - .5) * 2.;
  float ribs = mix(smoothstep(.55, .95, one), smoothstep(.5, .95, two), smoothstep(.45, .75, far));
  ribs *= fall(.35, .9, fwidth(ray)) * .783;
  float hem = 1. - .38 * (.035 * (1. - one) + .02 * hash(vec2(floor(ray), float(which))));
  vec3 skin = mix(mix(FIN, FIN_TIP, smoothstep(.1, .9, far)), STRIPE, smoothstep(.84, .95, far) * (kind == PAIRED ? .75 : .5 - .35 * dark));
  skin *= mix(mix(1.08, .74, ribs), mix(.86, 1.3, ribs), dark);
  if (dot(facing, eye) < 0.) facing = -facing;
  float through = .5 + .5 * abs(dot(facing, normalize(vec3(-.35, .86, .5))));
  vec3 shade = light(skin, facing, eye, .25, .12, ripple * .8) + skin * through * mix(.32, .42, dark);
  float solid = mix(mix(.97, .5, smoothstep(0., .95, far)) + ribs * .3, .97, mix(TOON * .8, .9, dark));
  return vec4(shade, clamp(solid * (kind == PAIRED ? .86 : 1.), 0., .98) * fall(hem - .03, hem, far));
}

void main() {
  vec3 eye = normalize(vec3(0., 0., EYE_FAR) - world), facing = normalize(normal);
  float ripple = caustics * caustic(world.xy / 210. + world.z / 400., time * .55);
  vec4 seen = kind == BODY ? vec4(body(facing, eye, ripple), 1.)
    : kind == MIDDLE || kind == PAIRED ? fin(facing, eye, ripple)
    : vec4(eyeball(facing, eye), 1.);
  if (seen.a < .01) discard;
  vec3 shade = max(seen.rgb, 0.);
  shade = pow(shade / (1. + .18 * shade), vec3(1. / 2.2));
  colour = vec4(mix(shade, mix(mix(ink, ink2, striped), water, eyed), pix) * seen.a, seen.a);
}`;

/** One triangle over the whole canvas. */
const LAST_VERTEX = `#version 300 es
out vec2 at;
void main() {
  at = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(at * 2. - 1., 0., 1.);
}`;

const LAST_FRAGMENT = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D fish;
uniform vec2 canvas;
uniform float block, pix, time, dim, deep;
uniform vec3 water, bed; // where its water's bed begins, from the canvas's lower left, and how wide a dot is (0: none)
out vec4 colour;

/** The rows of dots its water ends in stand in front of it: fewer the higher, none over the fifth. */
bool bedded(vec2 spot) {
  if (bed.z == 0.) return false;
  vec2 dots = floor((spot - bed.xy) / bed.z);
  float row = dots.y, column = mod(dots.x, 8.);
  return row < 1. || row == 1. && mod(column, 2.) == 0. || row == 2. && mod(column, 2.) == 1.
    || row == 3. && mod(column, 4.) == 1. || row == 5. && column == 3.;
}

void main() {
  vec2 from = at * canvas;
  colour = vec4(0.);
  if (bedded(from)) return;
  from.x += deep * 3.2 * sin(from.y * .09 + time * 4.);
  if (block > 1.05) {
    vec2 middle = (floor(from / block) + .5) * block;
    vec4 mean = vec4(0.);
    for (int spot = 0; spot < 9; spot++)
      mean += texture(fish, (middle + vec2(spot / 3 - 1, spot % 3 - 1) * block * .3) / canvas);
    mean /= 9.;
    vec4 heart = texture(fish, middle / canvas); // a block of the bar's own is one colour whole, never a mean
    vec3 own = mix(mean.rgb / max(mean.a, .001), heart.rgb / max(heart.a, .001), pix * step(.9, heart.a));
    colour = mix(mean, vec4(own, 1.) * step(.42, mean.a), max(pix, smoothstep(1.05, 2.4, block)));
  } else colour = texture(fish, from / canvas);
  colour.rgb = mix(colour.rgb, water * colour.a, deep * dim);
  colour *= 1. - deep * dim * .55;
}`;

/**
 * A canvas with the fish on it, over nothing. It throws where there is no WebGL 2: whoever wants a fish then keeps the
 * pixel one. A browser keeps few contexts a page, and may take one back: `lost` is true from then on, and what is left to
 * do is free() it and make another, on a new canvas.
 */
export class Renderer {
  /**
   * @param {HTMLCanvasElement} canvas with no context yet
   * @param {{ preserve?: boolean }} [options] `preserve`: what is drawn can be read back later (a picture of it), which costs
   */
  constructor(canvas, { preserve = false } = {}) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false, // both are the buffer's it is drawn in
      depth: false,
      preserveDrawingBuffer: preserve,
      powerPreference: 'low-power',
    });

    if (!gl) throw new Error('no WebGL 2 for the fish');
    this.gl = gl;
    this.canvas = canvas;
    this.width = this.height = 0; // the canvas, px of the page…
    this.dpr = 1; // …and how many of its own each is
    this.lost = false;

    this.onLost = event => {
      event.preventDefault();
      this.lost = true;
    };

    canvas.addEventListener('webglcontextlost', this.onLost);
    /** @type {[string, object][]} what it has on the GPU: the kind, the thing */
    this.made = [];
    this.spineAt = new Float32Array(KNOTS * 4);
    this.spineTo = new Float32Array(KNOTS * 3);

    try {
      this.body = this.program(FISH_VERTEX, FISH_FRAGMENT);
      this.last = this.program(LAST_VERTEX, LAST_FRAGMENT);
      this.nothing = this.make('VertexArray'); // the last pass reads no buffer
      this.load(buildMesh());
    } catch (error) {
      this.free();
      throw error;
    }

    this.lasting = this.made.length; // what comes after is of one size of the canvas
  }

  /** A Buffer, a Program…, to be given back. */
  make(kind) {
    const thing = this.gl[`create${kind}`]();

    this.made.push([kind, thing]);
    return thing;
  }

  /** Gives back all it made but the first `kept`. */
  drop(kept) {
    for (const [kind, thing] of this.made.splice(kept)) this.gl[`delete${kind}`](thing);
  }

  /** A program, and where its uniforms are by name. */
  program(...sources) {
    const { gl } = this;
    const program = this.make('Program');

    const shaders = sources.map((source, index) => {
      const shader = gl.createShader(index ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);

      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });

    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const said = [...shaders.map(shader => gl.getShaderInfoLog(shader)), gl.getProgramInfoLog(program)];

      throw new Error(
        `the fish's shaders did not compile: ${said.filter(Boolean).join(' ') || 'the context was lost'}`,
      );
    }

    for (const shader of shaders) gl.deleteShader(shader); // the program has them

    /** @type {Record<string, WebGLUniformLocation>} */
    const at = {};

    for (let index = 0; index < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); index++) {
      const name = gl.getActiveUniform(program, index).name.replace('[0]', '');

      at[name] = gl.getUniformLocation(program, name);
    }

    return { program, at };
  }

  /** Takes a program up with its uniforms: each a number, or two to four. */
  use({ program, at }, values) {
    this.gl.useProgram(program);

    for (const [name, value] of Object.entries(values)) {
      const numbers = [value].flat();

      this.gl[`uniform${numbers.length}fv`](at[name], numbers);
    }
  }

  load({ corners, solid, fins }) {
    const { gl } = this;

    this.mesh = this.make('VertexArray');
    gl.bindVertexArray(this.mesh);

    corners.forEach((numbers, index) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.make('Buffer'));
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(numbers), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, index < 2 ? 4 : 3, gl.FLOAT, false, 0, 0);
    });

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.make('Buffer'));
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([...solid, ...fins]), gl.STATIC_DRAW);
    this.solid = solid.length;
    this.fins = fins.length;
  }

  /** The canvas's size, in px of the page; `dpr` of its own to each. Nothing is drawn before it is told. */
  size(width, height, dpr) {
    const { gl, canvas } = this;
    const across = Math.round(width * dpr);
    const down = Math.round(height * dpr);

    Object.assign(this, { width, height, dpr });
    if (this.lost || (this.drawn && canvas.width === across && canvas.height === down)) return;
    canvas.width = across;
    canvas.height = down;
    this.drop(this.lasting);
    this.drawn = this.make('Framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.drawn);

    for (const [format, part] of [
      [gl.RGBA8, gl.COLOR_ATTACHMENT0],
      [gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT],
    ]) {
      const buffer = this.make('Renderbuffer');

      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, format, across, down);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, part, gl.RENDERBUFFER, buffer);
    }

    // …and its samples put together, in a texture for the last pass: the one there is, so it stays bound
    const texture = this.make('Texture');

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, across, down);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.flat = this.make('Framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.flat);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  }

  /**
   * Draws `fish` as it is now, the canvas's middle at `cx`, `cy` of the fish's own px.
   * While it wakes: `block`, how wide its blocks are, px (0: none), and `pix`, how much of the bar's colours they have
   * (1: only those). Under something: `deep`, how much of it is (0…1), and `dim`, how far that takes it to the water.
   * `ink`, `ink2` and `water` are the bar's fish, its stripes and what is behind it, each #rrggbb. `caustics` (0…1):
   * the ripples' light on it. `above` and `below`: so many px at the canvas's top and foot are left empty; `bed`: where
   * the bed of its water begins, px off the canvas's left, whose dots stand in front of it over what is left empty.
   */
  draw(
    fish,
    {
      cx = fish.x,
      cy = fish.y,
      dark = false,
      block = 0,
      pix = 0,
      deep = 0,
      dim = 0.62,
      caustics = 1,
      above = 0,
      below = 0,
      bed = null,
      ink = '#b4532d',
      ink2 = '#6c321b',
      water = '#f1f0ec',
    } = {},
  ) {
    if (this.lost || !this.drawn) return;
    const { gl, spineAt, spineTo } = this;
    const { width, height } = this.canvas;
    const { t: time, mouth, gill, finUp, squash, lid, joy, brow, wide } = fish;

    const inks = { ink: channels(ink), ink2: channels(ink2), water: channels(water) };

    fish.spine(spineAt, spineTo);
    for (let knot = 0; knot < KNOTS; knot++) spineAt[knot * 4] -= cx;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.drawn);
    gl.viewport(0, 0, width, height);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    this.use(this.body, {
      ...{ time, mouth, gill, finUp, squash, lid, joy, brow, wide, caustics, middle: cy, size: fish.len },
      dark: dark ? 1 : 0,
      ...inks,
      pix,
      halfView: [this.width / 2, this.height / 2],
      wave: [fish.phase, 0.55 * fish.amp + 0.1],
      flap: [fish.flapL, fish.flapR, fish.scull],
      lift: [fish.liftL, fish.liftR],
      gaze: [fish.gx - cx, -fish.gy, fish.gz],
    });

    gl.uniform4fv(this.body.at.spineAt, spineAt);
    gl.uniform3fv(this.body.at.spineTo, spineTo);
    gl.bindVertexArray(this.mesh);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.drawElements(gl.TRIANGLES, this.solid, gl.UNSIGNED_SHORT, 0);
    // the fins over it, seen through and through each other
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawElements(gl.TRIANGLES, this.fins, gl.UNSIGNED_SHORT, this.solid * 2);

    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.flat);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    this.use(this.last, {
      ...{ pix, deep, dim, time, block: block * this.dpr, canvas: [width, height] },
      water: inks.water,
      bed: bed === null ? [0, 0, 0] : [bed * this.dpr, below * this.dpr, 2 * this.dpr],
    });

    // the canvas is empty at each frame's start, so what the scissors keep out stays so
    const foot = Math.round(clamp(below * this.dpr, 0, height));

    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, foot, width, Math.max(0, height - foot - Math.round(above * this.dpr)));
    gl.bindVertexArray(this.nothing);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }

  /** Gives everything back, the context too: a browser keeps few. The canvas is of no more use. */
  free() {
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.drop(0);
    if (!this.gl.isContextLost()) this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.lost = true;
  }
}

// ---- the fish itself

/** How fast it swims when nothing hurries it, px a second. */
const CRUISE = 230;
/** How steep it swims at most, and how long it gathers itself before it sets off, its eyes there already. */
const STEEPEST = 1.25;
const GATHERS = 0.15;
/** Which way it faces at rest: along the page, turned this much towards you. */
const TOWARDS_YOU = 0.32;
/** Its head's turns are kept this many times a second, for as long as its tail is behind them. */
const HISTORY_HZ = 120;
const HISTORY = 90;
/** The point of it that is at `x`, `y`: this far along its body. */
const PIVOT = 0.36;

export class Fish {
  /** @param {{ len?: number, x?: number, y?: number }} [options] `len`: its body without the tail fin, px */
  constructor({ len = 68, x: startX = 0, y: startY = 0 } = {}) {
    this.len = len;
    // where it is, how fast it goes (px a second), and where it is off to
    this.x = this.tx = startX;
    this.y = this.ty = startY;
    this.vx = this.vy = 0;
    /** @type {[number, number][]} the places it goes to after this one */
    this.path = [];
    this.hurry = 0; // 0: at its ease … 1: as fast as it goes
    this.face = -1; // 1 right, -1 left
    /** @type {number | null} the way to face once there; null: as it came */
    this.faceTo = null;
    this.front = 0; // 1: it looks straight at you, not along the page

    // how it holds itself
    this.yaw = Math.PI; // 0 heads right, a quarter turn at you
    this.pitch = this.roll = this.yawV = 0;
    /** @type {[number, number, number][]} yaw, pitch and roll of a moment ago, the newest first */
    this.hist = Array.from({ length: HISTORY }, () => [this.yaw, this.pitch, this.roll]);
    this.unkept = 0;
    this.squash = this.squashV = 0;
    /** @type {number | null} */
    this.speed = null;

    // how it swims: a few beats, then a glide
    this.t = Math.random() * 100;
    this.beating = false;
    this.phase = 0;
    this.amp = 0.25;
    this.there = false; // at its place, held there by its fins
    this.gather = 0; // for how long still it draws itself together, about to go
    this.bend = this.bendV = 0; // its whole body curved, over 0 its nose and its tail towards you

    // its fins, its gills, its mouth
    this.flapL = this.flapR = 0.6;
    this.liftL = this.liftR = 0;
    this.oar = 0; // where the pectorals are in their stroke
    this.brake = 0; // 1: they are held out to stop it
    this.scull = this.finUp = 1;
    this.effort = this.breath = this.gill = this.mouth = 0;
    // how far off its place it is as it hovers, across, down and bent, and where that drifts to
    this.drift = [0, 0, 0];
    this.driftTo = [0, 0, 0];
    this.driftIn = 0;
    this.say = 0; // how far its mouth is held open: more than its breath while it speaks
    this.asleep = this.asleepTo = 0; // 1: eyes shut, fins folded, hardly a beat; where it lies is up to who draws it

    // its face: what it shows, and what it was told to
    this.lid = 0; // 0 open … 1 shut
    this.lidTo = this.lidHeld = 0.06;
    this.joy = this.joyTo = 0; // 1: eyes shut in an arc, cheeks red
    this.brow = this.browTo = 0; // under 0 worried, over 0 cross
    this.wide = this.wideTo = 0; // 1: its pupils wide
    this.blinkIn = 1.5;
    this.blinkT = 9;

    // its eyes: what they are on, and the small jumps they make round it
    /** @type {{ x: number, y: number, z?: number } | null} what to look at, `z` px out from the page; null: where it goes */
    this.gaze = null;
    this.gx = startX;
    this.gy = startY;
    this.gz = 600;
    this.jumpIn = this.jumpX = this.jumpY = 0;

    /** Where its nose was when it was last drawn. */
    this.nose = [startX, startY];
  }

  /** Straight there, and then `face` that way (1 right, -1 left). `hurry`: 0…1. */
  go(toX, toY, { hurry = 0, face = null } = {}) {
    this.path = [];
    this.tx = toX;
    this.ty = toY;
    this.hurry = hurry;
    this.faceTo = face;
    this.there = false;

    // at rest, and somewhere to go: it draws itself together first
    if (Math.hypot(this.vx, this.vy) < 40 && Math.hypot(toX - this.x, toY - this.y) > this.len * 0.6) {
      this.gather = GATHERS;
    }
  }

  /** The same, as a fish gets there: a steep way is swum in a bend, which stays `within` those two x. */
  swim(toX, toY, { within = [-Infinity, Infinity], ...options } = {}) {
    const across = toX - this.x;
    const down = toY - this.y;
    const steep = Math.abs(down) > Math.max(1.15 * Math.abs(across), this.len * 1.4);

    if (!steep) return this.go(toX, toY, options);
    const out = this.x + across / 2 + this.face * Math.min(90, Math.abs(down) * 0.2);

    this.go(clamp(out, within[0], within[1]), this.y + down / 2, options);
    this.path = [[toX, toY]];
  }

  /** Moves it on by `elapsed` seconds; a frame that came late counts as a short one. */
  step(elapsed) {
    if (!(elapsed > 0)) return; // two frames at one time: nothing moved, and nothing is divided by it
    const dt = Math.min(elapsed, 1 / 24);

    this.t += dt;

    if (this.path.length && Math.hypot(this.tx - this.x, this.ty - this.y) < this.len * 0.8) {
      [this.tx, this.ty] = this.path.shift();
    }

    const across = this.tx - this.x;
    const down = this.ty - this.y;
    const away = Math.hypot(across, down);
    const close = Math.max(this.len * 0.35, Math.hypot(this.vx, this.vy) * 0.1);

    // once there it is there, though it comes in a little too far: its fins put that right, it does not turn for it
    this.there = !this.path.length && away < (this.there ? this.len : close);
    const near = this.there;

    this.asleep = damp(this.asleep, this.asleepTo, this.asleepTo ? 1.6 : 6, dt);
    this.gather = Math.max(0, this.gather - dt);
    if (!this.gather) this.turn(dt, near, across, down);
    this.advance(dt, near, across, down, away);
    this.curl(dt, near, across);
    this.breathe(dt);
    this.express(dt);
    this.look(dt, near || !away ? 0 : across / away, near || !away ? 0 : down / away);
    this.remember(dt);
  }

  /** Head first to where it goes; there, the way it was asked to face. A turn comes round towards you. */
  turn(dt, near, across, down) {
    // it turns round for what is behind it, not for what is over it
    if (!near && Math.abs(across) > Math.max(6, Math.abs(down) * 0.25)) this.face = across < 0 ? -1 : 1;
    else if (near && this.faceTo) this.face = this.faceTo;

    const side = this.face < 0 ? Math.PI - TOWARDS_YOU : TOWARDS_YOU;
    const want = mix(side, Math.PI / 2 - this.face * 0.25, this.front);

    this.yawV += ((want - this.yaw) * (near ? 26 : 44) - this.yawV * (near ? 8.5 : 9.5)) * dt;
    this.yawV = clamp(this.yawV, -9, 9);
    this.yaw += this.yawV * dt;

    // its nose at where it is off to, and once it is on its way along the way it goes, so that it never slides
    const going = smooth(0.8, 2.6, Math.hypot(this.vx, this.vy) / this.len);
    const ahead = mix(Math.max(Math.abs(across), this.len * 0.25), Math.abs(this.vx), going);
    const rest = 0.1 * this.brake - 0.07 * this.asleep;
    const climb = near ? rest : clamp(Math.atan2(mix(-down, -this.vy, going), ahead), -STEEPEST, STEEPEST);

    this.pitch = damp(this.pitch, climb + 0.02 * Math.sin(this.t * 0.9), near ? 5 : 9, dt);
    this.roll = damp(this.roll, clamp(-this.yawV * 0.05, -0.4, 0.4) + 0.1 * this.asleep, 6, dt);
  }

  /** Its tail drives it the way it points, in beats and glides; the last of the way its pectorals stop it. */
  advance(dt, near, across, down, away) {
    const { hurry, len } = this;
    const awake = 1 - 0.8 * this.asleep;
    const speed = Math.hypot(this.vx, this.vy);
    const cruise = CRUISE * (1 + 0.9 * hurry);

    // as fast as it can still stop from, but not for a bend on the way
    const stops = len * 1.5 * (1 + 0.6 * hurry);
    const top = this.path.length ? cruise : cruise * Math.sqrt(Math.min(1, away / stops));

    // some beats, till it goes faster than it needs to; then it glides, straight, till it has slowed down
    if (near || this.gather) this.beating = false;
    else if (this.beating ? speed > top * 1.08 : speed < top * (hurry > 0.3 ? 0.92 : 0.72)) {
      this.beating = !this.beating;
    }

    const headX = Math.cos(this.yaw) * Math.cos(this.pitch);
    const headY = -Math.sin(this.pitch);
    const straight = away ? clamp(0.15 + (headX * across + headY * down) / away, 0.1, 1) : 0; // little while it still turns
    const pace = away ? ((this.beating ? top * 1.3 : top * 0.6) * straight) / away : 0;

    const [goalX, goalY] = near
      ? [(across + this.drift[0] * awake) * 3.2, (down + this.drift[1] * awake) * 3.2]
      : this.gather
        ? [-headX * len * 0.45, -headY * len * 0.45] // back a little, on its fins
        : [across * pace, down * pace];

    const rate = near ? 5.5 : this.gather ? 8 : this.beating ? 4 + 1.5 * Math.min(1, hurry) : speed > top ? 7 : 1.3;

    this.vx = damp(this.vx, goalX, rate, dt);
    this.vy = damp(this.vy, goalY, rate, dt);
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // wide and slow enough to be seen; none as it glides, but for a turn
    const turning = Math.abs(this.yawV) * 0.1;
    const idle = near ? 0.16 * awake : 0.05;
    const swing = this.beating ? 1 + 0.3 * Math.min(1, hurry) : idle + Math.min(0.4, turning);
    const lengths = speed / len; // a second

    this.amp = damp(this.amp, swing, this.beating ? 11 : 5, dt);
    this.phase += TAU * (this.beating ? 1.6 + 3.9 * (1 - Math.exp(-lengths / 4)) : 0.7 * awake + turning) * dt;

    // stretched as it shoots off, squashed as it gathers itself and as it stops
    const push = (speed - (this.speed ?? speed)) / dt / len;
    const pressed = this.gather ? -0.14 : clamp(push * 0.012, -0.14, 0.12);

    this.speed = speed;
    this.squashV += ((pressed - this.squash) * 190 - this.squashV * 15) * dt;
    this.squash = clamp(this.squash + this.squashV * dt, -0.22, 0.22);
    // it glides in with its pectorals held out
    const stopping = !this.beating && !this.gather && !this.path.length && away < stops;

    this.brake = damp(this.brake, stopping ? smooth(0.25, 1.1, lengths) : 0, 9, dt);
  }

  /** Its whole body, bent as it gathers itself, whips past straight as it goes; at rest it is never quite straight. */
  curl(dt, near, across) {
    const about = this.gather && across * this.face < 0; // it will turn round: its nose starts that way
    const goal = this.gather ? (about ? 0.75 : 0.5) * -this.face : near ? this.drift[2] * (1 - this.asleep) : 0;

    this.bendV += ((goal - this.bend) * (near ? 14 : 260) - this.bendV * (near ? 6 : 16)) * dt;
    this.bend += this.bendV * dt;

    this.drift = this.drift.map((value, at) => damp(value, this.driftTo[at], 1.1, dt));
    this.driftIn -= dt;
    if (this.driftIn > 0) return;
    this.driftIn = 0.7 + Math.random() * 2.2;
    this.driftTo = [0.06 * this.len, 0.05 * this.len, 0.4].map(most => (Math.random() - 0.5) * most);
  }

  /** Faster after an effort; and the fins that hold it still, folded back at speed and asleep, held out to stop it. */
  breathe(dt) {
    const lengths = this.speed / this.len; // a second

    this.effort = damp(this.effort, clamp(lengths / 2 + this.hurry, 0, 1), this.effort < lengths / 2 ? 1.5 : 0.25, dt);
    this.breath += TAU * (0.75 - 0.4 * this.asleep + this.effort * 1.1) * dt;

    const drawn = 0.5 + 0.5 * Math.sin(this.breath);
    const sip = 0.42 * (0.5 + 0.5 * Math.sin(this.breath + 1.2)) ** 2;

    this.gill = damp(this.gill, drawn ** 1.6 * (0.6 + 0.4 * this.effort), 14, dt);
    this.mouth = damp(this.mouth, Math.max(this.say, sip), 14, dt);

    // an oar's stroke: quick back, slow forward and higher; harder the farther it is off its place
    const fold = Math.max(smooth(0.8, 2.2, lengths) * (1 - this.brake), this.asleep);
    const off = Math.hypot(this.tx + this.driftTo[0] - this.x, this.ty + this.driftTo[1] - this.y) / this.len;

    this.oar += TAU * (0.8 + 1.1 * clamp(off * 12, 0, 1)) * (1 - 0.8 * this.brake) * dt;
    this.scull = damp(this.scull, 1 - 0.65 * fold, 4, dt);

    for (const [flap, lift, late] of /** @type {['flapL' | 'flapR', 'liftL' | 'liftR', number][]} */ ([
      ['flapL', 'liftL', 0],
      ['flapR', 'liftR', 2.2 + 0.9 * Math.sin(this.t * 0.31)],
    ])) {
      const at = this.oar + late;
      const rows = 0.95 + 0.62 * Math.sin(at + 0.5 * Math.sin(at));

      this[flap] = damp(this[flap], mix(mix(rows, 0.16, fold), 1.5, this.brake), 20, dt);
      this[lift] = damp(this[lift], 0.07 * Math.cos(at) * (1 - fold) * (1 - this.brake) + 0.05 * this.brake, 20, dt);
    }

    this.finUp = damp(this.finUp, 1 - 0.35 * fold + 0.1 * this.brake, 6, dt);
  }

  /** Its face, towards what it was told to show, with a blink now and then. */
  express(dt) {
    this.blinkIn -= dt;
    this.blinkT += dt;

    if (this.blinkIn < 0) {
      this.blinkT = 0;
      this.blinkIn = Math.random() < 0.2 ? 0.28 : 1.8 + Math.random() * 3.6; // now and then, two in a row
    }

    const blink = this.blinkT < 0.2 ? Math.sin((Math.PI * this.blinkT) / 0.2) : 0;

    this.lidHeld = damp(this.lidHeld, this.lidTo, 9, dt);
    this.lid = Math.max(this.lidHeld, blink, smooth(0.45, 0.7, this.asleep)); // shut in a moment: half a lid looks cross
    this.joy = damp(this.joy, this.joyTo, 10, dt);
    this.brow = damp(this.brow, this.browTo, 9, dt);
    this.wide = damp(this.wide, this.wideTo, 8, dt);
  }

  /** Its eyes go in small jumps, ahead of its body: to what it was told to look at, else the way it goes. */
  look(dt, aheadX, aheadY) {
    this.jumpIn -= dt;

    if (this.jumpIn <= 0) {
      this.jumpIn = 0.5 + Math.random() * 1.6;
      this.jumpX = (Math.random() - 0.5) * 160;
      this.jumpY = (Math.random() - 0.5) * 110;
    }

    const goal = this.gaze || { x: this.x + aheadX * 300, y: this.y + aheadY * 300 };
    const jump = this.gaze ? 0.25 : 1;

    this.gx = damp(this.gx, goal.x + this.jumpX * jump, 22, dt);
    this.gy = damp(this.gy, goal.y + this.jumpY * jump, 22, dt);
    this.gz = damp(this.gz, goal.z ?? 500, 22, dt);
  }

  remember(dt) {
    for (this.unkept += dt; this.unkept >= 1 / HISTORY_HZ; this.unkept -= 1 / HISTORY_HZ) {
      this.hist.unshift([this.yaw, this.pitch, this.roll]);
      this.hist.pop();
    }
  }

  /** Its yaw, pitch and roll `ago` seconds ago. */
  past(ago) {
    const at = clamp(ago * HISTORY_HZ, 0, this.hist.length - 1.001);
    const newer = this.hist[Math.floor(at)];
    const older = this.hist[Math.floor(at) + 1];

    return newer.map((value, axis) => mix(value, older[axis], at % 1));
  }

  /**
   * Its spine now, y up: each part heads where the head headed a moment ago, and the swimming wave runs back along it.
   * @param {Float32Array} places filled in with KNOTS of x, y, z and the roll there
   * @param {Float32Array} headings filled in with KNOTS of the way it heads there
   */
  spine(places, headings) {
    const gap = REACH / (KNOTS - 1);
    const half = gap * this.len * (1 + 0.6 * this.squash) * 0.5;
    const pivot = Math.round(PIVOT / gap);

    for (let knot = 0; knot < KNOTS; knot++) {
      const along = knot * gap;
      const lag = along < 1 ? 0.33 * Math.max(0, along - 0.12) : 0.29 + 0.16 * (along - 1);
      const [yaw, pitch, roll] = this.past(0.03 + lag);
      const swing = 0.07 + 0.42 * clamp(along - 0.1, 0, 0.95) ** 1.4 + 0.1 * Math.max(0, along - 1);
      const wave = Math.sin(this.phase - (along < 1 ? along * 5.6 : 5.6 + (along - 1) * 2.6));
      const heading = yaw + this.amp * swing * wave + this.bend * (along - PIVOT);

      headings[knot * 3] = Math.cos(heading) * Math.cos(pitch);
      headings[knot * 3 + 1] = Math.sin(pitch);
      headings[knot * 3 + 2] = Math.sin(heading) * Math.cos(pitch);
      places[knot * 4 + 3] = roll;
    }

    // seen from a little above: what is nearer is lower
    const [sine, cosine] = [Math.sin(FROM_ABOVE), Math.cos(FROM_ABOVE)];

    for (let knot = 0; knot < KNOTS; knot++) {
      const [up, near] = [headings[knot * 3 + 1], headings[knot * 3 + 2]];

      headings[knot * 3 + 1] = up * cosine - near * sine;
      headings[knot * 3 + 2] = up * sine + near * cosine;
    }

    places.set([this.x, -this.y, 0], pivot * 4);

    /** One knot's place off its neighbour's, half the way each of the two heads. */
    const lay = (knot, from, way) => {
      for (let axis = 0; axis < 3; axis++) {
        const heads = headings[knot * 3 + axis] + headings[from * 3 + axis];

        places[knot * 4 + axis] = places[from * 4 + axis] + way * heads * half;
      }
    };

    for (let knot = pivot + 1; knot < KNOTS; knot++) lay(knot, knot - 1, -1);
    for (let knot = pivot - 1; knot >= 0; knot--) lay(knot, knot + 1, 1);
    this.nose = [places[0], -places[1]];
  }
}
