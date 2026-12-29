// ---- a drawer whose server is away (2026-12-26) -----------------------------------------------------------------------
// The server starts again in two to four seconds, and the claude or the zsh runs on in its holder. Its last screen stays
// up meanwhile, says it is reconnecting, and what you type at it is kept: typed in once that same drawer is back, in
// order and once (typeKept). Into a claude it goes as the board's own words do (typeIn), so never into a question it
// asks; nor where it was an answer to one, nor once it is old. What is not typed stays in words over the terminal, for
// your press. A zsh's is counted, never shown: it may be a password.
const awayKeys = new Map(); // a drawer's id → { keys, at, asks, going, why }: each key as it came
const AWAY_SAID = 400; // a server back sooner says nothing
const KEYS_OLD_MS = 30_000;
const KEY_GAP_MS = 20;

// what a terminal says by itself: focus in and out, the mouse, an answer to a query (server/terminals/draft.mjs)
const SAYS_ITSELF = /\x1b\[(?:[IO]|<[\d;]+[Mm]|[?>]?[\d;]*[cnRuy])|\x1b[P\]][^\x07\x1b]*(?:\x07|\x1b\\)/g;

const isText = key => !/^[\x00-\x1f\x7f]/.test(key);

/** Keys for a drawer that is away, kept in their order; and while those kept are being typed, the ones after them. */
function keepKeys(tm, data) {
  const key = data.replace(SAYS_ITSELF, '');

  if (!key) return;
  const session = state.sessions.get(tm.sessionId); // a part's drawer stands beside another chat (goal/part.js)

  const kept = awayKeys.get(tm.id) || {
    keys: [],
    at: Date.now(),
    asks: tm.kind === 'claude' && !!session && asking(session),
  };

  awayKeys.set(tm.id, kept);
  if (key === '\x7f' && !kept.going && kept.keys.length && isText(kept.keys.at(-1))) {
    kept.keys.pop();
  } // on what is not typed yet
  else kept.keys.push(key);
  awaySay(tm);
}

/** What was kept, as words: ⏎ shows, any other key that is no letter does not. */
const keptSaid = keys =>
  keys
    .join('')
    .replace(/\x1b\r/g, ' ')
    .replace(/\r/g, '⏎')
    .replace(/\x1b(?:\[[\d;]*[A-Za-z~]|O[A-Z]|.)?/g, '')
    .replace(CTL, '')
    .trim();

/** …for a line: the end of them, or how many for a zsh. */
function keptShort(keys, shell, most = 60) {
  const words = shell ? '' : keptSaid(keys);

  if (!words) return `${keys.length} ${keys.length === 1 ? 'key' : 'keys'}`;
  return `“${words.length > most ? `…${words.slice(-most)}` : words}”`;
}

/** The kept keys into the drawer they were typed at: a claude's a line at a time, its ⏎ after it, each only while it asks
 *  nothing. `asked`: at your press, whatever their age. */
async function typeKept(tm, asked = false) {
  const { id, ws, kind } = tm;
  const kept = awayKeys.get(id);

  if (!kept || kept.going) return;
  const old = Date.now() - kept.at;

  // refused once, or cut off half way by the server going again: at your press alone, or it could go in twice
  if (asked) kept.why = '';
  else if (kept.asks) kept.why ||= 'it was asking you something';
  else if (old > KEYS_OLD_MS) kept.why ||= `that was ${Math.round(old / 1000)} s ago`;

  kept.going = !kept.why;

  while (kept.going && kept.keys.length) {
    if (kind === 'shell') {
      ws.send(JSON.stringify({ t: 'in', d: kept.keys.splice(0).join('') }));
      break;
    }

    // letters in one go, any other key by itself: what comes in one read with an esc or a ⏎ is taken for something else
    const other = kept.keys.findIndex(key => !isText(key));
    const line = other < 0 ? [...kept.keys] : kept.keys.slice(0, other);
    const enter = kept.keys[other] === '\r';

    if (!line.length && !enter) line.push(kept.keys[0]);
    const why = await typeIn(ws, line.join(''), enter);

    if (!why || /typed, not sent$/.test(why)) kept.keys.splice(0, line.length + (enter && !why ? 1 : 0));

    if (why) {
      kept.why = why;
      break;
    }

    await new Promise(resolve => setTimeout(resolve, KEY_GAP_MS));
  }

  kept.going = false;
  if (!kept.keys.length) awayKeys.delete(id);
  else if (tm.id !== id) sayLeft(id, kind === 'shell');
  if (tm.id === id) awaySay(tm);
}

const runsYet = id =>
  [...state.sessions.values()].some(session =>
    [session.terminal, ...shellsOf(session)].some(term => term?.id === id && term.exited === null),
  );

/** A drawer left, or ended, with keys kept for it: typed as you come back to it, or said and gone with it. */
function sayLeft(id, shell, ended = !runsYet(id)) {
  const kept = awayKeys.get(id);

  if (!kept?.keys.length) return;
  kept.ended ||= ended;
  if (kept.going) return; // being typed: said once that stops, should it stop short
  const what = keptShort(kept.keys, shell, 200);

  if (kept.ended) awayKeys.delete(id);

  note(
    $('#shead'),
    kept.ended
      ? `Not typed, its terminal has ended: ${what}`
      : `Not typed yet, till you are back in its terminal: ${what}`,
    true,
  );
}

/** Over a half's terminal: that it is reconnecting, with what is kept, or what was not typed and why. */
function awaySay(tm) {
  const host = $(tm.el.body);
  const kept = tm.id ? awayKeys.get(tm.id) : null;
  const some = !!kept?.keys.length;
  const el = host.querySelector(':scope > .taway');

  if (!(tm.gone ? some || Date.now() - tm.goneSince >= AWAY_SAID : kept?.why)) return void el?.remove();
  const words = some ? ` ${esc(keptShort(kept.keys, tm.kind === 'shell'))}` : '';

  const html = tm.gone
    ? `<span role="status">Reconnecting…</span><span class="mu">${some ? `Kept till it is back:${words}` : 'What you type is kept'}</span>`
    : `<span role="alert">Not typed${words}: ${esc(kept.why)}</span><button type="button" data-kept="type">Type it</button><button type="button" data-kept="drop">Drop it</button>`;

  setHtml(el || host.appendChild(html2el('<div class="taway"></div>')), html);
}

/** Its server is away, since `at`: said once it has been a while. */
function awayFrom(tm, at = Date.now()) {
  if (!tm.gone) tm.goneSince = at;
  tm.gone = true;
  setTimeout(() => awaySay(tm), AWAY_SAID + 5);
}

$('#groups').addEventListener('click', event => {
  const button = event.target.closest?.('.taway [data-kept]');
  const tm = button && terms.find(term => $(term.el.body).contains(button));

  if (!tm) return;
  if (button.dataset.kept === 'type') void typeKept(tm, true);
  else awayKeys.delete(tm.id);
  awaySay(tm);
  focusGroup(tm.g);
  focusTerm();
});
