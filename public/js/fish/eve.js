// ---- New Year's Eve in the fish's box (2026-12-28) ------------------------------------------------------------------------
// On 31 December, the first time its box is opened: three of the app icon's stars go up from the fish and burst over the
// list, and that is it for the year. Plain elements moved by the compositor, gone after; none as motion is reduced.
const FISH_EVE = 'peixairada-fish-eve'; // the year it was last kept

/** @type {[number, number, string][]} */
const EVE_STARS = [
  // where each bursts, of the sky over the box, and its colour
  [0.3, 0.42, '--accent'],
  [0.72, 0.26, '--working'],
  [0.5, 0.56, '--watch'],
];

const EVE_RAYS = 16;

/** Whether it is the night, and the first time tonight. */
function eveHere() {
  const now = new Date();

  if (now.getMonth() !== 11 || now.getDate() !== 31 || REDUCED.matches || document.hidden) return false;
  const year = String(now.getFullYear());

  try {
    if (localStorage.getItem(FISH_EVE) === year) return false;
    localStorage.setItem(FISH_EVE, year);
  } catch {
    return false; // no store: it would be every time
  }

  return true;
}

async function fishEve() {
  if (!eveHere()) return;
  const wait = ms => new Promise(done => setTimeout(done, ms));

  await wait(900); // it is up by then
  if (!fishy.open) return;
  const box = fishBox.getBoundingClientRect();
  const top = Math.max(box.top - 420, $('#slist').getBoundingClientRect().top);
  const sky = html2el('<div class="fbeve" aria-hidden="true"></div>');

  Object.assign(sky.style, {
    left: `${box.left}px`,
    top: `${top}px`,
    width: `${box.width}px`,
    height: `${box.top - top + 60}px`,
  });

  fishBox.after(sky);

  for (const [across, down, color] of EVE_STARS) {
    const to = [box.width * across, (box.top - top) * down];
    const [left, up] = live.mode === 'talk' ? live.fish.nose : [box.left + FISH_KEEPS, box.top + 20];

    if (live.mode === 'talk') {
      live.look = { x: box.left + to[0], y: top + to[1], z: 120 };
      live.readsTill = performance.now() + 1100; // it looks up at it, wherever your pointer is
      live.fish.vy -= 34;
      fishFeels('glad', 1.2);
    }

    void eveStar(sky, [left - box.left, up - top], to, color);
    await wait(620);
    if (!fishy.open) break;
  }

  await wait(2200);
  sky.remove();
}

/** One, up and then out in rays. */
async function eveStar(sky, from, to, color) {
  const star = html2el(`<i style="color:var(${color})">${FISH_BREATH}</i>`);
  const at = (/** @type {number[]} */ [left, top], more = '') => `translate(${left}px, ${top}px)${more}`;

  sky.append(star);

  await star
    .animate([{ transform: at(from, ' scale(0.6)') }, { transform: at(to, ' rotate(200deg)') }], {
      duration: 620,
      easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)',
      fill: 'forwards',
    })
    .finished.catch(() => {}); // cancelled with its sky

  star.remove();

  for (let ray = 0; ray < EVE_RAYS; ray++) {
    const spark = html2el(`<i class="ray" style="color:var(${color})">${FISH_BREATH}</i>`);
    const angle = (ray / EVE_RAYS) * Math.PI * 2 + some(0, 0.1);
    const far = (ray % 2 ? 34 : 56) * some(0.9, 1.1);
    const out = (part, drop) => [to[0] + Math.cos(angle) * far * part, to[1] + Math.sin(angle) * far * part + drop];

    sky.append(spark);

    spark.animate(
      [
        { transform: at(to), opacity: 1 },
        { transform: at(out(0.86, 8)), opacity: 1, offset: 0.45 },
        { transform: at(out(1, 34), ' scale(0.5)'), opacity: 0 },
      ],
      { duration: some(1250, 1650), easing: 'cubic-bezier(0.1, 0.7, 0.4, 1)', fill: 'forwards' },
    );
  }
}
