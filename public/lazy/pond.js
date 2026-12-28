// The pond of the PRs place (2026-12-28): each PR a fish. Deeper has waited longer, bigger changes more lines, its colour is
// what there is to do, a bubble is a comment that waits on you, and one person's PRs swim as a school. A module of its
// own, which the page imports from /lazy/pond.js the first time the pond is shown (js/prs/pond.js has the rest: what
// swims in it, its pace, the pointer).
// **Where a fish is, is numbers alone** — stock(), size() and swim() touch no page, so a test runs them in Node —, and
// paint() puts them on a canvas. Its place follows from its PR alone, never from chance: the same PRs are the same pond
// after a reload. Places are px, y down; times are seconds.

const TAU = Math.PI * 2;
/** The water's surface, px from the top, and what its bed takes of the bottom: the legend lies on it. */
const SURFACE = 26;
const BED = 74;
/** The depths' names are on the left, and no fish stays over them. */
const NAMES = 74;
const EDGE = 12;
/** The bed is this many days down; whatever has waited longer lies on it. */
const DEEPEST = 45;

const DEPTHS = /** @type {[number, string][]} */ ([
  [1, 'a day'],
  [3, 'three days'],
  [7, 'a week'],
  [14, 'two weeks'],
  [30, 'a month'],
]);

const SMALLEST = 20;
const BIGGEST = 84;
const NO_LINES = 30; // how long one is whose lines nobody has said yet
/** How far one swims to either side of its place. */
const SWAY = 12;
const MANY = 45; // more fish than this, and each is smaller

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** `now`, on its way to `goal` for `dt` seconds. */
const damp = (now, goal, rate, dt) => goal + (now - goal) * Math.exp(-rate * dt);

/** 0…1 out of a word, the same each time. */
function chance(word) {
  let hash = 2166136261;

  for (let at = 0; at < word.length; at++) hash = Math.imul(hash ^ word.charCodeAt(at), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
}

/** How far down a wait of so many days is, 0…1: a day more counts for less the longer it has been. */
export const depthOf = days => clamp(Math.log1p(Math.max(0, days)) / Math.log1p(DEEPEST), 0, 1);

/** How long a fish of so many lines is, px. */
export const lengthOf = lines =>
  lines == null ? NO_LINES : clamp(SMALLEST - 2 + Math.sqrt(lines) * 1.05, SMALLEST, BIGGEST);

/**
 * @typedef {{ key: string, school: string, days: number, lines: number | null, talk: number, step: string }} Pr what
 *   swims: `school` is who waits on you, '' for nobody
 * @typedef {Pr & { homeX: number, homeY: number, goal: number, long: number, x: number, y: number, way: number,
 *   phase: number, pace: number, new: boolean }} Swimmer
 */

/** Who one swims with, and turns as one with: its school, or nobody. */
const together = one => one.school || one.key;

/** How far across each school has its middle, 0…1: side by side in an order of chance, the more in it the more room. */
function lanesOf(fish) {
  const many = new Map();

  for (const one of fish) many.set(together(one), (many.get(together(one)) || 0) + 1);
  const schools = [...many].sort(([left], [right]) => chance(left) - chance(right));
  const room = schools.reduce((sum, [, count]) => sum + Math.sqrt(count), 0);
  let taken = 0;

  return new Map(
    schools.map(([name, count]) => {
      const wide = Math.sqrt(count) / room;

      taken += wide;
      return [name, taken - wide / 2];
    }),
  );
}

export class Pond {
  constructor() {
    /** @type {Swimmer[]} */
    this.fish = [];
    this.width = 0;
    this.height = 0;
  }

  /** Where a wait of so many days is, px. */
  level(days) {
    const top = SURFACE + 26;

    return top + Math.max(0, this.height - BED - 22 - top) * depthOf(days);
  }

  /** What swims in it from now on; one that was there goes on from where it is. @param {Pr[]} prs */
  stock(prs) {
    const was = new Map(this.fish.map(one => [one.key, one]));

    this.fish = prs.map(pr => {
      return {
        ...(was.get(pr.key) || { x: 0, y: 0, way: 1, long: 0, new: true }),
        ...pr,
        homeX: 0,
        homeY: 0,
        goal: 0,
        phase: chance(`${together(pr)} phase`) * TAU,
        pace: 0.12 + 0.12 * chance(`${together(pr)} pace`),
      };
    });

    this.settle();
  }

  size(width, height) {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    for (const one of this.fish) one.new = true; // at its place at once: a pond that changed its size is another picture
    this.settle();
  }

  /** Each fish's own place: down by its wait, across by its school, and moved over where two would lie on each other. */
  settle() {
    if (!this.width) return;
    const scale = clamp(this.width / 560, 0.75, 1.4) * Math.min(1, Math.sqrt(MANY / Math.max(1, this.fish.length)));
    const low = NAMES;
    const high = this.width - EDGE;
    const lanes = lanesOf(this.fish);

    for (const one of this.fish) {
      one.goal = Math.max(SMALLEST * 0.8, lengthOf(one.lines) * scale);
      one.homeY = this.level(one.days);
      one.homeX = low + (high - low) * lanes.get(together(one));
      one.homeX += (chance(one.key) - 0.5) * 60 * scale;
    }

    for (let turn = 0; turn < 60; turn++) {
      for (let at = 0; at < this.fish.length; at++) {
        for (let next = at + 1; next < this.fish.length; next++) apart(this.fish[at], this.fish[next]);
      }

      for (const one of this.fish) {
        const near = low + one.goal * 0.75;

        one.homeX = clamp(one.homeX, near, Math.max(near, high - one.goal * 0.86)); // its tail in sight
      }
    }
  }

  /** Moved on to `seconds`, `dt` of them since the last time. */
  swim(seconds, dt) {
    for (const one of this.fish) {
      const turn = seconds * one.pace + one.phase;
      const across = one.homeX + Math.sin(turn) * SWAY;
      const down = one.homeY + Math.sin(seconds * 0.8 + chance(one.key) * TAU) * 2.5;

      one.x = one.new ? across : damp(one.x, across, 2.4, dt);
      one.y = one.new ? down : damp(one.y, down, 2.4, dt);
      one.long = one.new ? one.goal : damp(one.long, one.goal, 3, dt);
      one.way = Math.tanh(Math.cos(turn) * 6);
      one.new = false;
    }
  }

  /** The fish at a place, the nearest where two are, or null. */
  hit(atX, atY) {
    let best = null;
    let near = 1;

    for (const one of this.fish) {
      const far = Math.hypot(
        (atX - one.x) / Math.max(15, one.long * 0.72),
        (atY - one.y) / Math.max(12, one.long * 0.34),
      );

      if (far < near) [best, near] = [one, far];
    }

    return best;
  }

  /**
   * One picture of it. `inks` are colours as a canvas takes them; `under` is the key of the fish under the pointer, `sel`
   * the open PR's, `keys` whether the list's keys are here.
   * @param {CanvasRenderingContext2D} pen
   * @param {{ top: string, deep: string, bed: string, ink: string, [step: string]: string }} inks
   * @param {{ seconds: number, under?: string | null, sel?: string | null, keys?: boolean, font?: string }} how
   */
  paint(pen, inks, { seconds, under = null, sel = null, keys = false, font = 'sans-serif' }) {
    const { width, height } = this;

    pen.clearRect(0, 0, width, height);
    water(pen, this, inks, seconds);
    pen.font = `500 11px ${font}`;
    pen.textBaseline = 'bottom';
    pen.fillStyle = inks.ink;

    for (const [days, name] of DEPTHS) {
      const line = Math.round(this.level(days));

      pen.globalAlpha = 0.16;
      pen.fillRect(EDGE, line, width - EDGE * 2, 1);
      pen.globalAlpha = 0.72;
      pen.fillText(name, EDGE, line - 2);
    }

    const lit = this.fish.find(one => one.key === under);

    // the small ones over the big, or they are not seen
    for (const one of [...this.fish].sort((left, right) => right.long - left.long)) {
      const aside = lit && one !== lit && !(lit.school && one.school === lit.school);

      pen.globalAlpha = aside ? 0.28 : 1;
      body(pen, one, inks[one.step] || inks.wait, seconds, one === lit ? 1.1 : 1);
      if (!aside) bubbles(pen, one, inks.ink, seconds);
    }

    const open = this.fish.find(one => one.key === sel);

    if (open) {
      pen.globalAlpha = keys ? 1 : 0.6;
      pen.strokeStyle = inks.ink;
      pen.lineWidth = keys ? 2 : 1.25;
      pen.beginPath();
      pen.ellipse(open.x - open.way * open.long * 0.14, open.y, open.long * 0.9 + 5, open.long * 0.42 + 6, 0, 0, TAU);
      pen.stroke();
    }

    pen.globalAlpha = 1;
  }
}

/** Two that lie on each other, each moved a part of the way off: across alone, for how deep one is says something. */
function apart(one, other) {
  const wide = (one.goal + other.goal) * 0.74 + (one.school && one.school === other.school ? 2 : SWAY);
  const tall = (one.goal + other.goal) * 0.26 + 4;
  const across = other.homeX - one.homeX;
  const down = other.homeY - one.homeY;

  if (Math.abs(across) >= wide || Math.abs(down) >= tall) return;
  const push = (wide - Math.abs(across)) * 0.25 * (across < 0 || (!across && one.key > other.key) ? -1 : 1);

  one.homeX -= push;
  other.homeX += push;
}

/** The water, its surface and its bed. */
function water(pen, { width, height }, inks, seconds) {
  const wave = (level, tall, at) => {
    pen.beginPath();
    pen.moveTo(0, height);

    for (let across = 0; across <= width + 12; across += 12) {
      pen.lineTo(
        across,
        level + Math.sin(across * 0.012 + seconds * 0.7 + at) * tall + Math.sin(across * 0.027 - seconds * 0.5) * 1.5,
      );
    }

    pen.lineTo(width + 12, height);
    pen.closePath();
  };

  const depths = pen.createLinearGradient(0, SURFACE, 0, height);

  depths.addColorStop(0, inks.top);
  depths.addColorStop(1, inks.deep);
  pen.fillStyle = inks.top;
  pen.globalAlpha = 0.5;
  wave(SURFACE - 9, 4, 1.4);
  pen.fill();
  pen.globalAlpha = 1;
  pen.fillStyle = depths;
  wave(SURFACE - 3, 3, 0);
  pen.fill();

  pen.fillStyle = inks.bed;
  pen.beginPath();
  pen.moveTo(0, height);

  for (let across = 0; across <= width + 16; across += 16) {
    pen.lineTo(across, height - BED + 12 - Math.sin(across * 0.011 + 1) * 6 - Math.sin(across * 0.031) * 3);
  }

  pen.lineTo(width + 16, height);
  pen.fill();
}

/** One fish, facing where it goes. */
function body(pen, one, ink, seconds, big) {
  const { long } = one;
  const tall = long * 0.44;
  const wag = Math.sin(seconds * (3 + one.pace * 14) + one.phase + one.homeX) * long * 0.07;
  const faces = (one.way < 0 ? -1 : 1) * Math.max(0.3, Math.abs(one.way));

  pen.save();
  pen.translate(one.x, one.y);
  pen.scale(faces * big, big);
  pen.fillStyle = ink;

  pen.beginPath();
  pen.moveTo(-long * 0.38, 0);
  pen.quadraticCurveTo(-long * 0.6, -tall * 0.2 + wag * 0.4, -long * 0.86, -tall * 0.62 + wag);
  pen.quadraticCurveTo(-long * 0.7, wag * 0.7, -long * 0.86, tall * 0.62 + wag);
  pen.quadraticCurveTo(-long * 0.6, tall * 0.2 + wag * 0.4, -long * 0.38, 0);
  pen.fill();

  pen.beginPath();
  pen.moveTo(-long * 0.12, -tall * 0.4);
  pen.quadraticCurveTo(-long * 0.02, -tall * 0.98, long * 0.2, -tall * 0.74);
  pen.lineTo(long * 0.2, -tall * 0.3);
  pen.fill();

  const lens = new Path2D();

  lens.moveTo(long * 0.56, 0);
  lens.bezierCurveTo(long * 0.36, -tall * 0.72, -long * 0.16, -tall * 0.72, -long * 0.46, -tall * 0.06);
  lens.lineTo(-long * 0.46, tall * 0.06);
  lens.bezierCurveTo(-long * 0.16, tall * 0.72, long * 0.36, tall * 0.72, long * 0.56, 0);
  pen.fill(lens);

  // its back lit from above, its belly in its own shade
  pen.save();
  pen.clip(lens);
  pen.fillStyle = 'rgb(0 0 0 / 0.16)';
  pen.fillRect(-long, tall * 0.14, long * 2, tall);
  pen.fillStyle = 'rgb(255 255 255 / 0.16)';
  pen.fillRect(-long, -tall, long * 2, tall * 0.66);
  pen.restore();

  pen.fillStyle = 'rgb(255 255 255 / 0.95)';
  pen.beginPath();
  pen.arc(long * 0.33, -tall * 0.12, Math.max(1.7, long * 0.055), 0, TAU);
  pen.fill();
  pen.fillStyle = 'rgb(20 24 23)';
  pen.beginPath();
  pen.arc(long * 0.345, -tall * 0.12, Math.max(0.9, long * 0.032), 0, TAU);
  pen.fill();
  pen.restore();
}

/** What waits on you, going up from its mouth: a bubble a comment, six at most. */
function bubbles(pen, one, ink, seconds) {
  const many = Math.min(one.talk, 6);
  const rise = Math.min(38, one.y - SURFACE - 12); // they end at the surface

  pen.strokeStyle = ink;
  pen.lineWidth = 1.2;

  for (let at = 0; at < many; at++) {
    const up = (seconds * 0.16 + at / many + chance(one.key)) % 1;

    pen.globalAlpha = 0.85 * (1 - up);
    pen.beginPath();

    pen.arc(
      one.x + (one.way < 0 ? -1 : 1) * one.long * 0.62 + Math.sin(up * 9 + at) * 3,
      one.y - 4 - up * rise,
      1.8 + up * 2.2,
      0,
      TAU,
    );

    pen.stroke();
  }
}
