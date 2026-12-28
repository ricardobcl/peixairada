// ---- the water in the fish's box (2026-12-28) ------------------------------------------------------------------------------
// Home's sea (home/sea-picture.js) at the hour it is as the box opens, never changed under your eyes. The strip over the rows
// has the water round its horizon; opened with nothing waiting (`fbox.calm`) the box has more of it, and the fish all of that.
// Only the rows that show are drawn, WAVES_FPS a second, and once you have been still as long as the fish stays awake
// none are. Under reduced motion it is one picture. The words have a ground of their own over it (fish-box.css).
const WAVES_FPS = 10;
const WAVES_FROM = { strip: 47, calm: 26 }; // the first row of the sea's grid that shows

const waves = {
  canvas: /** @type {any} */ (null),
  scene: /** @type {any} */ (null), // Home's own, where that has this hour's
  key: '',
  inks: /** @type {number[]} */ ([]),
  dot: 0, // how wide one is, in the screen's own pixels…
  covers: /** @type {number[][]} */ ([]), // …and how much of each of those a small, a middling and a large one covers
  picture: /** @type {any} */ (null),
  timer: /** @type {any} */ (0),
  rested: false,
  began: performance.now(),
  frames: 0,
};

/** The hour's scene. The first of a page takes some 50 ms to build, so it is there once a pointer comes to the bar's fish. */
function wavesHour(at = Date.now()) {
  const when = seaWhen(at);
  const key = seaKey(when);

  if (waves.key === key) return;
  const scene = sea.key === key && sea.s ? sea.s : makeSea({ ...SEA_LOOKS[when.name], phase: when.phase });

  const inks = scene.look.palette.map(ink => {
    const [red, green, blue] = [1, 3, 5].map(from => parseInt(ink.slice(from, from + 2), 16));

    return (blue << 16) | (green << 8) | red;
  });

  Object.assign(waves, { key, scene, inks });
}

/** Each dot is a square of the screen's own pixels, as sharp there as its size allows. */
function wavesDots(dot) {
  if (waves.dot === dot) return;
  waves.dot = dot;

  waves.covers = [0.3, 0.42, 0.52].map(reach => {
    const [from, to] = [dot * (0.5 - reach), dot * (0.5 + reach)];
    const line = Array.from({ length: dot }, (_, at) => Math.max(0, Math.min(at + 1, to) - Math.max(at, from, 0)));

    return line.flatMap(down => line.map(across => Math.round(255 * down * across)));
  });
}

function wavesPaint() {
  const box = $('#fishBox .fbtop');
  const [wide, tall] = [box.clientWidth, box.clientHeight];

  if (!wide || !waves.scene) return;
  const dpr = Math.min(2, devicePixelRatio || 1);

  wavesDots(Math.max(Math.round(2 * dpr), Math.ceil((wide * dpr) / SEA_W)));
  const { scene, dot, covers, inks } = waves;
  const [across, down] = [wide, tall].map(size => Math.ceil((size * dpr) / dot));
  const from = fbox.calm ? WAVES_FROM.calm : WAVES_FROM.strip;
  const canvas = (waves.canvas ||= $('#fishBox .fbsea'));
  const pencil = canvas.getContext('2d');
  const row = across * dot;

  if (canvas.width !== row || canvas.height !== down * dot) {
    Object.assign(canvas, { width: row, height: down * dot });
    Object.assign(canvas.style, { width: `${row / dpr}px`, height: `${(down * dot) / dpr}px` });
    waves.picture = pencil.createImageData(row, down * dot);
  }

  const pixels = new Uint32Array(waves.picture.data.buffer);

  pixels.fill(0); // the box's own ground shows between the dots
  scene.frame(REDUCED.matches ? 20 : (performance.now() - waves.began) / 1000, from, from + down, across);

  for (let line = 0; line < down; line++) {
    for (let column = 0; column < across; column++) {
      const cell = (from + line) * SEA_W + column;
      const level = scene.lvl[cell];

      if (!level) continue;
      const cover = covers[level - 1];
      const start = line * dot * row + column * dot;

      const ink = inks[scene.col[cell]];

      for (let under = 0; under < dot; under++) {
        for (let along = 0; along < dot; along++) {
          const much = cover[under * dot + along];

          if (much) pixels[start + under * row + along] = ((much << 24) | ink) >>> 0;
        }
      }
    }
  }

  pencil.putImageData(waves.picture, 0, 0);
  waves.frames++;
}

/** Its box is up: from here on it moves, till you are still. */
function wavesRun() {
  clearTimeout(waves.timer);
  if (!fishy.open) return;
  if (document.visibilityState === 'visible') wavesPaint();
  waves.rested = REDUCED.matches || performance.now() - sea.stirAt > (document.hasFocus() ? FISH_STILL_MS : 3000);
  if (!waves.rested) waves.timer = setTimeout(wavesRun, 1000 / WAVES_FPS);
}

function wavesUp() {
  wavesHour();
  seaStir(); // you are here, however you opened it
  wavesRun();
}

for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
  document.addEventListener(type, () => fishy.open && waves.rested && !REDUCED.matches && wavesRun(), {
    capture: true,
    passive: true,
  });
}

// the strip another height, or the box another width: at once, not at its next frame
new ResizeObserver(() => fishy.open && wavesPaint()).observe($('#fishBox .fbtop'));
