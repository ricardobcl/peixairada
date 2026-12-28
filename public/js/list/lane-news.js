// A line over the lane (round XIX's M3, M4): news for a few seconds. A click puts it away, and opens the chat it names
// (`id`). Under the pointer it stays.
const LANE_NEWS_MS = 9000;

function laneNews(html, { id = null, tip = 'A click puts it away' } = {}) {
  const lane = $('#sbSwim');

  if (!lane?.firstChild) return;
  lane.querySelector('.lnews')?.remove();

  const el = document.createElement('button');

  const go = () => {
    if (REDUCED.matches) el.remove();
    else {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, easing: EASE_OUT, fill: 'forwards' }).onfinish =
        () => el.remove();
    }
  };

  el.type = 'button';
  el.className = 'lnews';
  el.title = tip;
  el.innerHTML = html;

  el.addEventListener('click', event => {
    event.stopPropagation();
    el.remove();
    if (id) outGo(id);
  });

  let timer = setTimeout(go, LANE_NEWS_MS);

  el.addEventListener('pointerenter', () => clearTimeout(timer));

  el.addEventListener('pointerleave', () => {
    timer = setTimeout(go, 2500);
  });

  lane.append(el);
  noteMotion(null, 'lane:news', el.textContent);
}

// While you were out (2026-11-01, round XIX's M3): back after OUT_MS away from the board (another app in front, a lock, a
// hidden tab), one line names the chat that asked you meanwhile, in its own words, and how many more did, read from the
// board's own state with no model involved; a press goes there. Asking is Home's test of it (sitAll): a reply that ends on a
// question too, which the line called *nothing asked* (2026-12-27; it counted what landed as well, on every return).
// Nothing asked, nothing is said: the list marks what landed.
const OUT_MS = 10 * 60_000;
// Gone fishing (2026-11-01, round XIX's M4): a quiet you choose. A sign in the lane for FISH_MIN or till you say; questions
// still ring; replies and PR moves come in with no banner or chime, and the catch arrives as one line — what landed, the
// status bar saying nothing of moves since 2026-11-25 — and one banner if the app is behind. It is the safe way to try
// batching, the deciding being yours, and a mute that wears a sign cannot be forgotten.
// A plugin's alerts are held whole (2026-12-26): most name no chat, so no count of the board's would say them.
const FISH_MIN = 25;
const FISH_HELD = 50;
const FISH_NAMED = 3; // of those held, named in the catch's line

const fishing = {
  since: prefs.fishing?.since || 0,
  until: prefs.fishing?.until || 0,
  held: prefs.fishing?.held || [],
  t: 0,
};

/** The fishing kept over a reload, what it holds with it. */
function keepFishing() {
  prefs.fishing = { since: fishing.since, until: fishing.until, held: fishing.held };
  savePrefs();
}

function goFishing(min = FISH_MIN) {
  Object.assign(fishing, { since: Date.now(), until: Date.now() + min * 60_000 });
  keepFishing();
  fishingBar();
  renderBar();
}

/** A plugin's alert that came while you fish, for when you are back: its last word, when it says one of an id again. */
function fishingHolds(alert) {
  const others = fishing.held.filter(held => held.plugin !== alert.plugin || held.id !== alert.id);

  fishing.held = [...others, alert].slice(-FISH_HELD);
  keepFishing();
}

function backFromFishing() {
  if (!fishing.until) return;
  const since = fishing.since;

  const held = fishing.held.filter(alert => {
    const session = state.sessions.get(alert.sessionId);

    return !session || !(session.muted || asleep(session)); // muted or snoozed since: quiet, as one that came now
  });

  clearTimeout(fishing.t);
  Object.assign(fishing, { since: 0, until: 0, held: [] });
  delete prefs.fishing;
  savePrefs();
  fishingBar();
  renderBar();
  const line = catchLine(since);
  const more = held.length - FISH_NAMED;

  const caught = [
    line,
    ...held.slice(0, FISH_NAMED).map(alert => `<span>${esc(alert.heading)}</span>`),
    more > 0 ? `<b>${more} more</b>` : '',
  ].filter(Boolean);

  if (!caught.length) return;
  laneNews(`<b>The catch:</b>${caught.join('<i>·</i>')}`);
  chime('reply');
  if (state.notifications) for (const alert of held) pluginBanner(alert, false); // each its own, but none in front of you: the line has them
  if (!line) return;
  const plain = line.replace(/<i>·<\/i>/g, ' · ').replace(/<[^>]+>/g, '');

  if (inApp && state.notifications) {
    post({
      type: 'alert',
      kind: 'reply',
      heading: 'The catch',
      project: '',
      title: plain,
      snippet: '',
      sessionId: '',
      hash: '',
    });
  }
}

function fishingBar() {
  const lane = $('#sbSwim');

  if (!lane?.firstChild) return;
  let el = lane.querySelector('.fsign');

  clearTimeout(fishing.t);

  if (!fishing.until) {
    el?.remove();
    return;
  }

  if (Date.now() >= fishing.until) {
    backFromFishing();
    return;
  }

  fishing.t = setTimeout(backFromFishing, Math.min(fishing.until - Date.now(), 2 ** 31 - 1));
  const back = new Date(fishing.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

  if (!el) {
    el = document.createElement('button');
    el.type = 'button';
    el.className = 'fsign';
    el.innerHTML = '<span class="lswing"><b>GONE FISHING</b></span>';

    el.addEventListener('click', event => {
      event.stopPropagation();
      backFromFishing();
    });

    lane.append(el);
    laneSignsFit();
    noteMotion(null, 'fishing:sign', 'on');

    if (!REDUCED.matches) {
      el.animate([{ transform: 'translateY(-28px)' }, { transform: 'none' }], { duration: 650, easing: SPRING });
    }
  }

  el.title = `Quiet till ${back}: questions still ring, the rest waits and arrives as one. A click comes back now`;
}

/** The lane's words whole or not at all (2026-12-14): a lane narrower than a sign — fishing's, lunch's — would cut its
 *  word, and one narrower than lunch's widest dish would show the dishes as fragments over the fish; either is put out
 *  of sight (`unfit`; visibility, so it is still measured), the dishes' scroll paused. Wide enough, the dishes run as
 *  ever, their ends clipped as they scroll. The quiet chip on the bar's left says the fishing; lunch's sign and dishes
 *  come back once there is room. The fish at its post and its word have the lane's left end: a sign there is out of sight
 *  too, and the dishes run past them. On a sign's or the dishes' arrival, a new word of lunch's or the fish's, and every new
 *  width of the lane. */
function laneSignsFit() {
  const lane = $('#sbSwim');

  if (!lane) return;
  const word = /** @type {HTMLElement} */ (lane.querySelector('.fishseg'));
  const taken = word ? word.offsetLeft + word.offsetWidth : lane.dataset.is === 'post' ? 92 : 0; // …its breath at least
  const room = lane.clientWidth;

  const unfit = (/** @type {HTMLElement} */ el) =>
    el.classList.contains('ltick')
      ? room - taken < Math.max(0, ...[...el.children].map(item => /** @type {HTMLElement} */ (item).offsetWidth)) // a place's dish whole
      : el.offsetLeft < taken || el.offsetLeft + el.offsetWidth > room;

  for (const el of /** @type {NodeListOf<HTMLElement>} */ (lane.querySelectorAll('.fsign, .lsign, .ltick'))) {
    const out = unfit(el);

    if (el.classList.contains('unfit') !== out) el.classList.toggle('unfit', out);
  }

  word?.classList.toggle('over', !!lane.querySelector('.ltick'));
}

new ResizeObserver(laneSignsFit).observe($('#sbSwim'));

window.peixFishing = (on, min) => {
  if (on) goFishing(min);
  else backFromFishing();
}; // the harness's: a fishing of any length

// When you left, over a reload too: an update, or the server started again, loads the page afresh while you are away.
const OUT_KEPT = 'peix.out';
const outUi = { at: Number(sessionStorage.getItem(OUT_KEPT)) || 0, due: false }; // `due`: back, its line about to be said

function wentOut(at = Date.now()) {
  if (outUi.at) return;
  outUi.at = at;

  try {
    sessionStorage.setItem(OUT_KEPT, String(at));
  } catch (error) {
    console.error('when you left', error); // no room: a reload meanwhile forgets it
  }
}

function cameBack() {
  const since = outUi.at;

  seaBack(); // home's sea takes the hour's light, before it is seen

  outUi.at = 0;
  sessionStorage.removeItem(OUT_KEPT);
  if (!since || Date.now() - since < OUT_MS) return;
  home.out = { since, at: Date.now() }; // home says it first, while it is news (2026-12-12)
  homeSoon();
  if (fishing.until) return; // fishing, the catch will say it
  outUi.due = true;

  setTimeout(function say() {
    if (!state.snapshots) {
      setTimeout(say, 400); // loaded afresh as you came
      return;
    }

    outUi.due = false;
    const line = outLine(since);

    if (!line || (fishOn() && !state.config?.fish?.back)) return; // its switch is off: nobody says it
    if (!(fishOn() && fishBack(line))) laneNews(line.html, line);
  }, 400); // the stream's news of the moment first
}

// …and loaded in front of you, where the word that you came back came before the page: said now
setTimeout(() => {
  if (outUi.at && document.hasFocus()) cameBack();
}, 0);

/** What it asks, as it goes on from *asks*. */
const outAsks = session =>
  asking(session)
    ? askWords(session)
        .replace(/^Wants (?:your )?permission/, 'for permission')
        .replace(/^Wants its plan approved$/, 'you to approve its plan')
        .replace(/^Has a question for you$/, 'for your input')
        .replace(/^A question$/, 'a question')
    : session.closing;

/** The chat that asked you last since then, its question, and how many more did — but the one on screen, which says it
 *  itself. Null for none. */
function outLine(since) {
  const seen = placeHides() ? null : state.current;

  const [first, ...more] = sitAll()
    .filter(one => one.session && one.since > since && one.session.id !== seen)
    .sort((left, right) => right.since - left.since)
    .map(one => one.session);

  if (!first) return null;

  const others = more.length
    ? `. ${more.length === 1 ? 'Another chat' : `${more.length} more`} asked you meanwhile`
    : '';

  return {
    id: first.id,
    html: `<b class="outt">${ticks(esc(first.title))}</b> <em>asks</em> <span class="outq">${ticks(esc(outAsks(first)))}</span>${more.length ? ` <i>+${more.length}</i>` : ''}`,
    tip: `Open “${first.title}”${others}`,
  };
}

/** The chat a line named, the keys in it. */
const outGo = id => openSession(id, { locate: true }).then(focusTerm);

/** What came while you fished, counted: the chats that ask you, by Home's test, and those that landed and ask nothing. */
function catchLine(since) {
  const iso = new Date(since).toISOString();
  const calls = new Set(sitAll().flatMap(one => one.session || []));
  const asks = calls.size;

  const landed = [...state.sessions.values()].filter(
    session =>
      visible(session) &&
      !session.done &&
      !session.muted &&
      !asleep(session) &&
      !calls.has(session) &&
      session.status !== 'working' &&
      (session.lastReplyAt || '') > iso,
  ).length;

  if (!landed && !asks) return '';

  const bits = [
    landed ? `<b>${landed} landed</b>` : '',
    asks ? `<em>${asks} asking</em>` : '<span>nothing asked</span>',
  ];

  return bits.filter(Boolean).join('<i>·</i>');
}

window.peixFront = (on, at) => {
  if (on) cameBack();
  else wentOut(at);
}; // the app's: it came forward or went behind (at: the harness's clock)

addEventListener('blur', () => {
  if (!inApp) wentOut();
});

addEventListener('focus', () => {
  if (!inApp) cameBack();
});
