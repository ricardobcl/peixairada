// ---- the goat (2026-12-16) ------------------------------------------------------------------------------------------
// Ronaldo's road to 1,000 official goals, on the status bar's right by the fish's lane (renderBar: #sbGoat): a goat —
// the G.O.A.T. — facing the fish, and the goals still to go, rolling as one goes in; from 1,000 on, the count, in the
// accent. Its tooltip the count by clubs and country and when Wikipedia was read (server/goat.mjs), a click the career
// statistics there. Asked at load and every GOAT_ASK_MS while it shows and the page is in sight; the server reads
// Wikipedia at most every half hour, so the asks between are its answer kept. A goal seen come in makes the goat hop,
// the 1,000th three times; the first count it shows, none. Off (prefs.goat, on at first) with the status bar's other
// parts: Settings › Appearance, a right-click on the bar, the launcher. Hidden while there is no count to show.
const GOAT_ASK_MS = 5 * 60_000;
const GOAT_AT = 1000;
const GOAT_STATS = 'https://en.wikipedia.org/wiki/Cristiano_Ronaldo#Career_statistics';

/** @type {{ data: { goals: number | null, club?: number | null, country?: number | null, at?: number | null, error?: string | null } | null, busy: boolean, askedAt: number, seen: number | null }} */
const goat = { data: null, busy: false, askedAt: 0, seen: null };

async function loadGoat() {
  if (!prefs.goat || goat.busy || document.hidden) return;
  goat.busy = true;
  goat.askedAt = Date.now();

  try {
    goat.data = await api('GET', '/api/goat');
  } catch (error) {
    goat.data = { goals: null, ...goat.data, error: error.message }; // on purpose: its last count kept, the tooltip says why
  }

  goat.busy = false;
  renderBar();
}

setInterval(loadGoat, GOAT_ASK_MS);

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - goat.askedAt >= GOAT_ASK_MS) loadGoat();
}); // back in sight after a while: asked at once, not at the next tick

/** The bar's segment, or none: switched off, or no count yet. */
function goatSeg() {
  const data = goat.data;

  if (!prefs.goat || data?.goals == null) return [];
  const left = GOAT_AT - data.goals;
  const won = left <= 0;
  const read = data.at ? `${dayOf(data.at) === 'Today' ? '' : `${dayOf(data.at)} `}${hhmm(data.at)}` : '';

  const tip = [
    won
      ? `Ronaldo: ${data.goals.toLocaleString('en-US')} official goals — past 1,000!`
      : `Ronaldo: ${data.goals} official goals, ${left} to go for 1,000`,
    `${data.club} for clubs, ${data.country} for Portugal`,
    `Wikipedia's count, read at ${read}${data.error ? `; not read since: ${data.error}` : ''}`,
    'A click opens the career statistics',
  ].join('\n');

  return [
    `<button type="button" class="seg goat${won ? ' won' : ''}" id="sbGoat" title="${esc(tip)}">${ICON.goat}<b>${rn('goat', won ? data.goals : left)}</b><span class="wd">${won ? 'goals' : 'to go'}</span></button>`,
  ];
}

/** After the bar is drawn: a goal come in since the count last shown makes the goat rear up and hop — the 1,000th,
 *  three times. */
function goatHop() {
  const goals = prefs.goat ? (goat.data?.goals ?? null) : null;
  const from = goat.seen;

  if (goals === from) return;
  goat.seen = goals;

  const glyph = $('#sbGoat .ic');

  if (from === null || goals === null || goals < from || !glyph || REDUCED.matches) return;
  const thousand = from < GOAT_AT && goals >= GOAT_AT;

  noteMotion(null, 'goat:hop', goals);

  glyph.animate(
    [
      { transform: 'none' },
      { transform: 'translateY(-5px) rotate(12deg)', offset: 0.35 },
      { transform: 'none', offset: 0.6 },
      { transform: 'translateY(-2px) rotate(5deg)', offset: 0.8 },
      { transform: 'none' },
    ],
    { duration: 760, easing: 'ease-out', iterations: thousand ? 3 : 1 },
  );
}

$('#sbar').addEventListener('click', event => {
  if (event.target.closest('#sbGoat')) openExternal(GOAT_STATS);
});

loadGoat();
