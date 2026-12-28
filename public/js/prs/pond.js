// ---- the pond (2026-12-28): PRs' other look, off at first (Settings › PRs) -------------------------------------------
// The same PRs as the list has, each a fish: deeper has waited longer, bigger changes more lines, its colour is what
// there is to do, a bubble is a comment that waits on you, and one person's swim as a school. A press on one opens its PR
// beside the water. How it swims and is drawn is a module of its own (public/lazy/pond.js), loaded the first time.
// The list stays, unseen: it has the keys and says every PR in words, the newest first, so ↓ is the next one down. What is
// folded in it is not in the water, but for what had no news in two weeks, which lies near the bed.
// It moves only while you look: thirty pictures a second, none with the window away, still after a minute with nobody
// about, as home's sea (SEA_REST_MS), and still at all times under reduced motion.
const POND_MS = 1000 / 30;
const POND_DAY = 24 * 60 * 60_000;

/** Its colours, by what the module calls them: the first four are the water's own (prs-place.css). */
const POND_INKS = {
  top: '--pw-top',
  deep: '--pw-deep',
  bed: '--pw-bed',
  ink: '--pw-ink',
  reply: '--accent',
  fix: '--needs',
  review: '--working-ink',
  merge: '--idle',
  wait: '--muted',
};

const pond = {
  kit: /** @type {any} */ (null), // the module
  tries: 0, // times it could not be loaded
  lost: false, // …and the list is shown for it, till you ask for the pond again
  water: /** @type {any} */ (null), // its Pond
  units: /** @type {any[]} */ ([]),
  stocked: '', // what swims, as last put in
  lines: new Map(), // address → { mark, lines }: how many it changes, at a commit
  asking: false,
  unread: '', // the ones whose lines did not come, not asked again till GitHub is read again
  inks: /** @type {any} */ (null),
  size: [0, 0],
  seconds: 3, // its own clock: it stands while the pond does
  raf: 0,
  last: 0,
  stirred: 0,
  resting: false,
  frames: 0,
  at: /** @type {number[] | null} */ (null), // the pointer, over the water
  under: /** @type {string | null} */ (null), // …and the PR of the fish there
};

/** Whether the pond is what is shown, the switch on and its module there. */
const pondOn = () => prefs.prsPond && prefs.prsLook === 'pond' && !pond.lost;

const pondSince = row => row.at || row.updated;

/** What swims, the newest first: what the tab in front lists, or what your word finds. */
function pondUnits() {
  const units = ppFinding()
    ? ppFound()
    : ppParts()
        .filter(part => !part.fold || part.key === 'older')
        .flatMap(part => part.units);

  return [...units].sort((left, right) => pondSince(right.lead).localeCompare(pondSince(left.lead)));
}

/** Which commit a PR's lines are good for, as the server has it (server/prs/lines.mjs). */
const pondMark = row => row.head || row.updated;

/** A unit as the module has it: a stack one fish, as long as all of it. */
function pondFish({ lead, rows }) {
  const lines = rows.map(row => pond.lines.get(row.url)?.lines).filter(count => count != null);

  return {
    key: lead.url,
    school: lead.who?.login || '',
    days: Math.round(((Date.now() - ppTime(pondSince(lead))) / POND_DAY) * 50) / 50,
    lines: lines.length ? lines.reduce((sum, count) => sum + count, 0) : null,
    talk: rows.reduce((sum, row) => sum + (row.talk || 0), 0),
    step: ppKind(lead),
  };
}

const PP_LOOKS = { list: 'List', pond: 'Pond' };

const pondSwitchHtml = () =>
  prefs.prsPond
    ? Object.entries(PP_LOOKS)
        .map(
          ([key, name]) =>
            `<button type="button" data-as="${key}" aria-pressed="${pondOn() === (key === 'pond')}">${name}</button>`,
        )
        .join('')
    : '';

/** What its colours are, with how many of each, and what depth and size say. */
function pondSaysHtml() {
  const kinds = pond.units.map(unit => ppKind(unit.lead));
  const steps = STEP_NEEDS.filter(kind => kinds.includes(kind));
  const rest = kinds.filter(kind => kind === 'wait').length;

  const marks = [
    ...steps.map(kind => [kind, STEP_SAY[kind], kinds.filter(one => one === kind).length]),
    ...(rest ? [['wait', 'Not yours to do', rest]] : []),
  ].map(([kind, name, count]) => `<span data-s="${kind}"><i></i>${name} <b>${count}</b></span>`);

  const talks = pond.units.some(unit => unit.rows.some(row => row.talk));
  const size = pond.unread ? 'How big each one is was not read.' : 'Bigger changes more lines.';

  return `<div>${marks.join('')}</div><p>Deeper has waited longer. ${size}${talks ? ' A bubble is a comment that waits on you.' : ''}</p>`;
}

/** The pond as the rows are now, or the list again: with each draw of the list (ppDrawList). */
function pondDraw() {
  setHtml($('#pplook'), pondSwitchHtml());
  pond.units = pp.on && pondOn() ? pondUnits() : [];
  const shown = pond.units.length > 0;

  $('#prs').classList.toggle('pond', shown);
  $('#pppond').hidden = !shown;

  if (!shown) {
    pond.at = pond.under = null;
    return;
  }

  setHtml($('#pppondsay'), pondSaysHtml());
  void pondFill();
}

/** The water is as big as its box. */
function pondSized() {
  if (pond.size[0]) pond.water.size(...pond.size);
}

/** The module, or the list for good where it does not load. */
async function pondLoad() {
  try {
    pond.kit ||= await import(`/lazy/pond.js${pond.tries ? `?${pond.tries}` : ''}`);

    if (!pond.water) {
      pond.water = new pond.kit.Pond();
      pondSized(); // its box had its size while this loaded, and nobody says it again
    }
  } catch (error) {
    console.error('the pond', error); // the list does for it
    pond.tries++; // a module that failed is kept as failed, by its address
    pond.lost = true;
    ppDraw();
    note($('#pplook'), 'The pond did not load', true);
  }

  return !!pond.water;
}

async function pondFill() {
  if (!pond.water && !(await pondLoad())) return;
  if ($('#pppond').hidden) return;
  const fish = pond.units.map(pondFish);
  const stocked = JSON.stringify(fish);

  if (stocked !== pond.stocked) {
    pond.stocked = stocked;
    pond.water.stock(fish);
  }

  pondShow();
  void pondLines();
}

/** How many lines each changes, asked once a commit; until it is known a fish has a size between. */
async function pondLines() {
  const rows = pond.units.flatMap(unit => unit.rows);
  const due = rows.filter(row => pond.lines.get(row.url)?.mark !== pondMark(row));
  const which = JSON.stringify([pp.list?.at, due.map(row => row.url)]);

  if (pond.asking || !due.length || which === pond.unread) return;
  pond.asking = true;

  try {
    const { lines } = await api('POST', '/api/prs/lines', { urls: due.map(row => row.url) });

    for (const row of due) pond.lines.set(row.url, { mark: pondMark(row), lines: lines[row.url] ?? null });
    pond.unread = '';
  } catch (error) {
    console.error('the pond’s sizes', error); // said under the water
    pond.unread = which;
  }

  pond.asking = false;
  pondDraw();
}

/** Its inks, read again when the board wears others (retheme). */
function pondInks() {
  pond.inks = null;
  if (!$('#pppond').hidden) pondShow();
}

/** One picture of it, `dt` seconds on. */
function pondPaint(dt) {
  const canvas = /** @type {HTMLCanvasElement} */ ($('#pppond canvas'));

  pond.inks ||= Object.fromEntries(
    tokenRgba(Object.values(POND_INKS), $('#pppond')).map(([red, green, blue, alpha], at) => [
      Object.keys(POND_INKS)[at],
      `rgb(${red} ${green} ${blue} / ${alpha / 255})`,
    ]),
  );

  pond.water.swim(pond.seconds, dt);
  pondUnder();

  pond.water.paint(canvas.getContext('2d'), pond.inks, {
    seconds: pond.seconds,
    under: pond.under,
    sel: pond.units.find(unit => unit.rows.some(row => row.url === pp.sel))?.lead.url,
    keys: document.activeElement === $('#pplist'),
    font: getComputedStyle(document.body).fontFamily,
  });

  pond.frames++;
}

/** Whether there is a pond to be seen. */
const pondSeen = () => pp.on && pond.water && pond.size[0] > 0 && pond.units.length > 0;

/** Something in it changed: seen in its next picture, or in one made for it while it stands still. */
function pondShow() {
  if (!pondSeen() || pond.raf) return;
  if (REDUCED.matches || pond.resting) return pondPaint(60); // all there at once
  pondRun();
}

function pondRun() {
  if (pond.raf || !pondSeen() || REDUCED.matches) return;
  pond.resting = false;
  pond.last = performance.now();

  const step = now => {
    pond.raf = 0;
    if (!pondSeen()) return; // gone from sight: its size coming back, or the next draw, begins it again

    if (now - pond.stirred > SEA_REST_MS) {
      pond.resting = true;
      return;
    }

    if (document.visibilityState === 'visible' && now - pond.last >= POND_MS - 2) {
      const dt = Math.min(0.1, (now - pond.last) / 1000);

      pond.last = now;
      pond.seconds += dt;
      pondPaint(dt);
    }

    pond.raf = requestAnimationFrame(step);
  };

  pond.raf = requestAnimationFrame(step);
}

for (const kind of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
  document.addEventListener(
    kind,
    () => {
      pond.stirred = performance.now();
      if (pond.resting) pondRun();
    },
    { capture: true, passive: true },
  );
}

// ---- the pointer ------------------------------------------------------------------------------------------------------

/** The fish under it, which swims on under a pointer that is still, and what is said of its PR. */
function pondUnder() {
  const tip = $('#pppondtip');
  const fish = pond.at && pond.water.hit(...pond.at);
  const unit = fish && pond.units.find(one => one.lead.url === fish.key);

  pond.under = unit ? fish.key : null;
  $('#pppond').classList.toggle('over', !!unit);
  tip.hidden = !unit;
  if (!unit) return;
  setHtml(tip, pondTipHtml(unit, fish));

  const [width, height] = pond.size;
  const left = Math.max(8, Math.min(width - tip.offsetWidth - 8, fish.x - tip.offsetWidth / 2));
  const over = fish.y - fish.long * 0.5 - tip.offsetHeight - 8;
  const top = over > 4 ? over : Math.min(height - tip.offsetHeight - 4, fish.y + fish.long * 0.5 + 12);

  tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function pondTipHtml({ lead, rows }, fish) {
  const school = pond.units.filter(unit => fish.school && unit.lead.who?.login === fish.school).length;
  const since = rel(ppTime(pondSince(lead)));

  const more = [
    lead.tab === 'yours' ? `waits ${since}` : `${since} ago`,
    fish.lines != null && ppMany(fish.lines, 'line'),
    rows.length > 1 && `${rows.length} in a stack`,
    school > 1 && `${fish.school} waits on ${school}`,
  ].filter(Boolean);

  return `<b>${ticks(esc(lead.title))}</b><span>${esc(ppShort(lead))}${lead.why ? ` · ${esc(lead.why)}` : ''}</span><span>${esc(more.join(' · '))}</span>`;
}

function pondPoint(event) {
  const box = $('#pppond').getBoundingClientRect();

  pond.at = event && [event.clientX - box.left, event.clientY - box.top];
  if (!pond.raf && pondSeen()) pondPaint(0);
}

$('#pppond canvas').addEventListener('pointermove', pondPoint);
$('#pppond canvas').addEventListener('pointerleave', () => pondPoint(null));

$('#pppond canvas').addEventListener('click', event => {
  pondPoint(event);
  $('#pplist').focus({ preventScroll: true });
  const fish = pond.water?.hit(...pond.at);

  if (!fish) return;
  used('press:prFish');
  ppPick(fish.key);
});

for (const kind of ['focus', 'blur']) $('#pplist').addEventListener(kind, pondShow);

new ResizeObserver(([entry]) => {
  const canvas = /** @type {HTMLCanvasElement} */ ($('#pppond canvas'));
  const { width, height } = entry.contentRect;
  const dots = Math.min(devicePixelRatio || 1, 2);

  if (width && !pond.size[0]) {
    pond.stirred = performance.now(); // come up: a minute before it rests
    pond.resting = false;
  }

  pond.size = [width, height];
  canvas.width = Math.round(width * dots);
  canvas.height = Math.round(height * dots);
  canvas.getContext('2d').setTransform(dots, 0, 0, dots, 0, 0);
  if (!width || !pond.water) return;
  pondSized();
  if (pond.raf) pondPaint(0);
  else pondShow();
}).observe($('#pppond'));

// ---- the switches -----------------------------------------------------------------------------------------------------

/** The list or the pond, the same PR open. */
function pondAs(look) {
  if ((look === 'pond') === pondOn()) return;
  prefs.prsLook = look;
  savePrefs();
  pond.lost = false;
  pond.stirred = performance.now();
  ppPile.sel = null; // a person's head is the list's alone
  if (look === 'pond') used('press:prPond');
  ppSettle();
  ppDraw();
  $('#pplist').focus({ preventScroll: true });
  document.querySelector('#pplist .sel')?.scrollIntoView({ block: 'nearest' });
}

$('#prsPond').checked = prefs.prsPond;

$('#prsPond').addEventListener('change', event => {
  prefs.prsPond = /** @type {HTMLInputElement} */ (event.target).checked;
  savePrefs();
  ppDraw();
});
