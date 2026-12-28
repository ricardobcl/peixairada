const sea = {
  s: null,
  cv: null,
  img: null,
  lut: null,
  masks: null,
  cell: 0,
  t0: 0,
  last: 0,
  raf: 0,
  leap: null,
  next: 0,
  stirAt: 0,
  rested: false,
  board: null,
  still: null,
  key: '', // the scene's: its look, and at night the moon's age
  night: false,
  alpha: null,
};

const SEA_W = 200;
const SEA_H = 100;
const SEA_HZ = 56;
const SEA_FPS = 15;
// what home shows of it (2026-12-12): a band round the horizon, the sky's top and the near water left out
const SEA_TOP = 38;
const SEA_ROWS = 40;
const SEA_BOATS = 6;
const SEA_BUOYS = 5;
// the board's own lights, inks past the picture's, which never picks them: a question's buoy; at night a boat's
// masthead light and its glow on the water, the fish's spray, the lighthouse's beam
const SEA_LAMPS = { buoy: '#ff5a4f', lantern: '#ffd27e', lanternDim: '#b8873e', spray: '#86f0d2', beam: '#fff2c8' };
const seaLamp = name => sea.s.look.palette.length + Object.keys(SEA_LAMPS).indexOf(name);
// the lighthouse on the point at night: its lamp's cell, the tower under it to the headland
const SEA_LAMP_AT = [47, 46];

// a boat, a chat at work: hull, mast and two sails, dark against the glow
const BOAT = ['...#...', '...##..', '..###..', '..####.', '.#####.', '...#...', '######.', '.####..'];
const LEAP_MS = 1700;

// a minute alone and the sea rests; a test server's is seconds (PAGE_CLOCKS, served in the head)
const SEA_REST_MS =
  Number(document.querySelector('meta[name="peix-clocks"]')?.getAttribute('data-sea-rest-ms')) || 60_000;

const seaStir = () => {
  sea.stirAt = performance.now();
  if (sea.rested && sea.cv?.isConnected && !state.current) seaRun();
};

for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
  document.addEventListener(ev, seaStir, { capture: true, passive: true });
}

// the fish's cells for this moment of a leap: FISH at .85 scale, mirrored when it swims right, turned along its path
function seaFish(lvl, col, progress, lp) {
  const centerX = lp.x0 + lp.dir * 44 * progress;
  const centerY = lp.y0 - 24 * 4 * progress * (1 - progress);
  const vx = lp.dir * 44;
  const vy = -24 * 4 * (1 - 2 * progress);

  const th = Math.max(-0.75, Math.min(0.75, lp.dir > 0 ? Math.atan2(vy, vx) : Math.atan2(-vy, -vx)));
  const cosine = Math.cos(th);
  const sn = Math.sin(th);
  const SC = 0.85;
  const dark = lp.dark; // tilted along its path, never past ~43°

  for (let sy = Math.floor(centerY - 12); sy <= centerY + 12; sy++) {
    for (let sx = Math.floor(centerX - 15); sx <= centerX + 15; sx++) {
      if (sx < 0 || sx >= SEA_W || sy < 0 || sy >= SEA_H || sy > lp.y0 + 1) continue; // under the water line, unseen

      const dx = sx + 0.5 - centerX;
      const dy = sy + 0.5 - centerY;
      const pu = (dx * cosine + dy * sn) / SC;
      const pv = (-dx * sn + dy * cosine) / SC;

      let px = Math.floor(pu + 13);
      const py = Math.floor(pv + 5.5);

      if (lp.dir > 0) px = 25 - px;
      const ch = FISH[py]?.[px];

      if (!ch || ch === '.') continue;
      const index = sy * SEA_W + sx;

      lvl[index] = ch === 'o' ? 1 : 3;
      col[index] = ch === 'o' ? lp.eye : dark;
    }
  }

  // spray where it leaves the water and where it goes back in
  for (const [splash, xe] of [
    [progress / 0.14, lp.x0],
    [(progress - 0.86) / 0.2, lp.x0 + lp.dir * 44],
  ]) {
    if (splash < 0 || splash > 1) continue;

    for (let drop = 0; drop < (lp.glow ? 14 : 9); drop++) {
      const sx = Math.round(xe + (((drop * 37) % 9) - 4) * (0.6 + splash));
      const sy = Math.round(lp.y0 - 1 - ((drop * 53) % 5) * Math.sin(splash * Math.PI));

      if (sx >= 0 && sx < SEA_W && sy >= 0 && sy < SEA_H) {
        lvl[sy * SEA_W + sx] = 1 + (drop % 2);
        col[sy * SEA_W + sx] = lp.foam;
      }
    }

    // at night the water lights where it broke, a ring going out
    for (let cell = -6; lp.glow && cell <= 6; cell++) {
      const sx = Math.round(xe) + cell;

      if (sx >= 0 && sx < SEA_W && sea.s.hash(cell + 7, Math.floor(splash * 12)) < 0.5 * (1 - splash)) {
        lvl[(lp.y0 + 1) * SEA_W + sx] = 1;
        col[(lp.y0 + 1) * SEA_W + sx] = lp.foam;
      }
    }
  }
}

/** The board on the sea (2026-12-12): a boat per chat at work, left of the sun, and a buoy per question right of it,
 *  its light blinking. `sea.board` is home's word (drawHome). At night a dark boat is lost on a dark sea, so each
 *  shows its masthead light and that light broken on the water under it, and a buoy's light, when on, a red streak. */
function seaBoard(lvl, col, seconds) {
  const { boats = 0, buoys = 0 } = sea.board || {};
  const dark = sea.s.nearest(0.035, 0.025, 0.08);
  const { hash } = sea.s;

  const put = (cell, level, ink) => {
    lvl[cell] = level;
    col[cell] = ink;
  };

  for (let boat = 0; boat < Math.min(boats, SEA_BOATS); boat++) {
    const left = 64 + boat * 10; // between the headland and the sun's glitter
    const top = SEA_HZ - 5 + (boat % 3) * 3;

    BOAT.forEach((line, row) => {
      for (let cell = 0; cell < line.length; cell++) {
        if (line[cell] === '#') put((top + row) * SEA_W + left + cell, 3, dark);
      }
    });

    if (!sea.night) continue;
    put((top - 1) * SEA_W + left + 3, 3, seaLamp('lantern'));
    put((top - 1) * SEA_W + left + 2, 1, seaLamp('lanternDim'));
    put((top - 1) * SEA_W + left + 4, 1, seaLamp('lanternDim'));

    for (let down = 9; down < 16; down++) {
      const wobble = Math.round(Math.sin(seconds * 2.3 + down * 1.7 + boat) * 0.8);

      if (hash(down + boat * 31, Math.floor(seconds * 6)) < 0.75 - down * 0.035) {
        put((top + down) * SEA_W + left + 3 + wobble, down < 11 ? 2 : 1, seaLamp(down < 12 ? 'lantern' : 'lanternDim'));
      }
    }
  }

  for (let buoy = 0; buoy < Math.min(buoys, SEA_BUOYS); buoy++) {
    const at = (SEA_HZ + 8 + (buoy % 2) * 5) * SEA_W + 156 + buoy * 8;
    const lit = Math.floor(seconds * 1.5 + buoy) % 2 === 0;

    // its light over a body two cells wide, three tall
    for (const [cell, level] of [
      [at - SEA_W, lit ? 3 : 1],
      [at, 3],
      [at + 1, 3],
      [at + SEA_W, 3],
      [at + SEA_W + 1, 3],
      [at + 2 * SEA_W, 2],
      [at + 2 * SEA_W + 1, 2],
    ]) {
      put(cell, level, seaLamp('buoy'));
    }

    for (let down = 3; sea.night && lit && down < 9; down++) {
      const wobble = Math.round(Math.sin(seconds * 3 + down * 1.3 + buoy) * 0.7);

      if (hash(down + buoy * 17, Math.floor(seconds * 6)) < 0.85 - down * 0.08) {
        put(at + down * SEA_W + wobble, 1, seaLamp('buoy'));
      }
    }
  }
}

/** The lighthouse on the point, at night: its beam sweeps the sky, turning faster and reaching further while a
 *  question waits. */
function seaLighthouse(lvl, col, seconds) {
  const [lampX, lampY] = SEA_LAMP_AT;
  const { hash, nearest } = sea.s;
  const tower = nearest(0.5, 0.52, 0.6);
  const band = nearest(0.42, 0.12, 0.12);
  const beam = seaLamp('beam');
  const asking = (sea.board?.buoys || 0) > 0;

  const put = (cell, level, ink) => {
    lvl[cell] = level;
    col[cell] = ink;
  };

  for (let row = lampY + 1; row <= 53; row++) {
    put(row * SEA_W + lampX, 3, row % 3 === 0 ? band : tower);
    put(row * SEA_W + lampX + 1, row >= 51 ? 3 : 2, row % 3 === 0 ? band : tower);
  }

  const turn = seconds * (asking ? 0.9 : 0.45);
  const toward = Math.cos(turn);
  const side = Math.sin(turn);
  // the lamp flashes as the beam faces us
  const flash = Math.max(0, toward) ** 6;

  put(lampY * SEA_W + lampX, 3, beam);
  put(lampY * SEA_W + lampX + 1, flash > 0.3 ? 3 : 2, beam);

  for (const [dx, dy] of flash > 0.5
    ? [
        [-1, 0],
        [2, 0],
        [0, -1],
        [1, -1],
      ]
    : []) {
    put((lampY + dy) * SEA_W + lampX + dx, 1, beam);
  }

  // the beam across the sky, fainter as it turns away
  const reach = 110 * Math.abs(side) * (asking ? 1 : 0.6);
  const strength = (0.35 + 0.65 * Math.max(0, toward)) * (asking ? 1 : 0.55);
  const way = side >= 0 ? 1 : -1;

  for (let step = 3; step < reach; step++) {
    const column = lampX + way * step;

    if (column < 0 || column >= SEA_W) break;

    const spread = 0.4 + step * 0.045;
    const middle = lampY - step * 0.06;

    for (let row = Math.max(SEA_TOP, Math.floor(middle - spread)); row <= Math.ceil(middle + spread); row++) {
      const cell = row * SEA_W + column;

      if (row >= SEA_HZ || lvl[cell] >= 3) continue;

      const lift = (1 - step / reach) * (1 - Math.abs(row + 0.5 - middle) / (spread + 0.5)) * strength;

      if (hash(cell, Math.floor(seconds * 8)) < lift * 0.9) put(cell, Math.min(3, lvl[cell] + 1), beam);
    }
  }
}

/** Home's count for the sea; one frame for it where no loop is drawing (at rest, under reduced motion). */
function seaTell(boats, buoys) {
  if (sea.board?.boats === boats && sea.board?.buoys === buoys) return;
  sea.board = { boats, buoys };

  if (sea.img && sea.cv?.isConnected && !sea.raf) {
    seaPaint(sea.still ?? (performance.now() - sea.t0) / 1000, performance.now());
  }
}

function seaLeap(now) {
  const dir = Math.random() < 0.5 ? 1 : -1;

  sea.leap = {
    at: now,
    dir,
    x0: sea.s.look.at[0] - dir * 22 + Math.round((Math.random() - 0.5) * 20), // out of the light's path
    y0: SEA_HZ + 12 + Math.round(Math.random() * 6),
    dark: sea.s.nearest(0.035, 0.025, 0.08),
    eye: sea.s.nearest(1, 0.85, 0.6),
    foam: sea.night ? seaLamp('spray') : sea.s.nearest(1, 0.87, 0.75),
    glow: sea.night,
  };

  sea.next = now + LEAP_MS + 16_000 + Math.random() * 24_000;
}

function seaPaint(seconds, now) {
  if (!sea.lut) seaInks();

  const { s: scene, img, lut, masks, cell } = sea;
  const d32 = new Uint32Array(img.data.buffer);
  const n2 = cell * cell;
  const row = SEA_W * cell;

  scene.frame(seconds);

  if (sea.leap) {
    const progress = (now - sea.leap.at) / LEAP_MS;

    if (progress >= 1.25) sea.leap = null;
    else seaFish(scene.lvl, scene.col, Math.min(1, progress), sea.leap);
  }

  if (sea.night) seaLighthouse(scene.lvl, scene.col, seconds);
  seaBoard(scene.lvl, scene.col, seconds);
  d32.fill(0); // no ground of its own: the page's shows between the dots

  for (let gridRow = SEA_TOP; gridRow < SEA_TOP + SEA_ROWS; gridRow++) {
    for (let gridColumn = 0; gridColumn < SEA_W; gridColumn++) {
      const index = gridRow * SEA_W + gridColumn;
      const level = scene.lvl[index];

      if (!level) continue;

      const base = (gridRow - SEA_TOP) * cell * row + gridColumn * cell;
      const off = (scene.col[index] * 3 + level - 1) * n2;
      const mask = masks[level - 1];

      for (let dot = 0; dot < mask.length; dot++) d32[base + mask[dot].o] = lut.px[off + mask[dot].p];
    }
  }

  sea.cv.getContext('2d').putImageData(img, 0, 0);
  sea.frames = (sea.frames || 0) + 1;
}

const seaKey = ({ name, phase }) => (name === 'night' ? `night ${phase.toFixed(2)}` : name);

/** The hour's scene (2026-12-15), picked only as home comes up, never under your eyes: a home drawn anew, or the page
 *  shown again (seaBack). Whether it changed. `at` is the harness's clock. */
function seaHour(at = Date.now()) {
  const { name, phase } = seaWhen(at);
  const key = seaKey({ name, phase });

  sea.cv?.setAttribute('aria-label', `${SEA_SAYS[name]}: a boat for each chat at work, a buoy for each question`);
  if (sea.s && sea.key === key) return false;
  sea.key = key;
  sea.night = name === 'night';
  sea.s = makeSea({ ...SEA_LOOKS[name], phase });
  sea.lut = null; // its inks
  sea.leap = null; // the fish's were the last scene's
  return true;
}

/** The page shown again: home's sea takes the hour's scene before it is seen. */
function seaBack(at) {
  if (!sea.img || !sea.cv?.isConnected || state.current || !seaHour(at)) return;
  if (!sea.raf) seaPaint(sea.still ?? (performance.now() - sea.t0) / 1000, performance.now());
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') seaBack();
});

// each ink at each dot size, as the pixels it covers: the scene's palette, then the board's lamps
function seaInks() {
  const { alpha, cell } = sea;
  const hexRgb = hex => [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
  /** @param {number[]} rgb red, green, blue @param {number} cover how much of the dot it covers, its alpha */
  const pack = ([red, g2, blue], cover) => ((Math.round(cover * 255) << 24) | (blue << 16) | (g2 << 8) | red) >>> 0;
  const n2 = cell * cell;
  const inks = [...sea.s.look.palette, ...Object.values(SEA_LAMPS)];
  const px = new Uint32Array(inks.length * 3 * n2);

  inks.forEach((color, ci) => {
    const rgb = hexRgb(color);

    for (let level = 0; level < 3; level++) {
      for (let pixel = 0; pixel < n2; pixel++) {
        const coverage = alpha[level][pixel];

        px[(ci * 3 + level) * n2 + pixel] = pack(rgb, coverage);
      }
    }
  });

  sea.lut = { px };
}

function seaMount(cv) {
  // a dot as wide as the band makes it (the column's width over the grid's), 10 device px at most: past that the
  // canvas is stretched, which a halftone forgives
  const cell = Math.max(3, Math.min(10, Math.round(((cv.clientWidth || 520) * (devicePixelRatio || 1)) / SEA_W)));

  if (sea.cv === cv && sea.s && sea.cell === cell) {
    if (!sea.rested) seaRun();
    return;
  } // home drawn again (every few seconds): a sea at rest stays so

  const anew = sea.cv !== cv;

  sea.cv = cv;
  sea.cell = cell;
  if (anew || !sea.s) seaHour();
  sea.stirAt = performance.now(); // home come up: a minute before it rests
  cv.width = SEA_W * cell;
  cv.height = SEA_ROWS * cell;
  sea.img = new ImageData(cv.width, cv.height);
  // each glyph once, as the pixels it covers and how much of each
  const glyph = document.createElement('canvas');

  glyph.width = glyph.height = cell;
  const gx = glyph.getContext('2d', { willReadFrequently: true });

  gx.textAlign = 'center';
  gx.textBaseline = 'middle';
  gx.font = `${cell * 1.3}px ui-monospace, Menlo, monospace`;
  gx.fillStyle = '#fff';
  const alpha = [];

  sea.masks = [...'·•●'].map(ch => {
    gx.clearRect(0, 0, cell, cell);
    gx.fillText(ch, cell / 2, cell / 2 + cell * 0.05);

    const pixels = gx.getImageData(0, 0, cell, cell).data;
    const mask = [];

    for (let pixel = 0; pixel < cell * cell; pixel++) {
      if (pixels[pixel * 4 + 3] > 8) {
        mask.push({ p: pixel, o: Math.floor(pixel / cell) * SEA_W * cell + (pixel % cell) });
      }
    }

    alpha.push(Float32Array.from({ length: cell * cell }, (_, pixel) => pixels[pixel * 4 + 3] / 255));
    return mask;
  });

  sea.alpha = alpha;
  sea.lut = null;
  sea.t0 = performance.now();
  sea.next = sea.t0 + 5000;

  if (REDUCED.matches) {
    seaLeap(sea.t0);
    sea.leap.at = sea.t0 - LEAP_MS / 2;
    sea.still = 20;
    seaPaint(20, sea.t0);
    sea.leap = null;
    return;
  }

  seaRun();
}

function seaRun() {
  if (sea.raf || REDUCED.matches) return;
  sea.rested = false;

  const step = now => {
    sea.raf = 0;
    if (!sea.cv?.isConnected || state.current) return; // home gone: the loop ends, showHome starts it again

    if (now - sea.stirAt > SEA_REST_MS && !sea.leap) {
      sea.rested = true;
      return;
    } // nobody about: the last frame stays

    if (document.visibilityState === 'visible' && now - sea.last >= 1000 / SEA_FPS - 2) {
      sea.last = now;
      if (!sea.leap && now >= sea.next) seaLeap(now);
      seaPaint((now - sea.t0) / 1000, now);
    }

    sea.raf = requestAnimationFrame(step);
  };

  sea.raf = requestAnimationFrame(step);
}
