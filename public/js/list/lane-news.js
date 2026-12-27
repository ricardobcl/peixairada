// A line over the lane (round XIX's M3, M4): news for a few seconds, and a click puts it away. Under the pointer it stays.
const LANE_NEWS_MS = 9000;

function laneNews(html) {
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
  el.title = 'A click puts it away';
  el.innerHTML = html;

  el.addEventListener('click', event => {
    event.stopPropagation();
    el.remove();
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
// hidden tab), one line says what changed, counted from the board's own state with no model involved. Resuming is the
// costly moment, and this answers "what did I miss" before you go hunting. Nothing changed, nothing is said.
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
  const line = outLine(since);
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
 *  come back once there is room. On a sign's or the dishes' arrival, a new word of lunch's, and every new width of the
 *  lane. */
function laneSignsFit() {
  const lane = $('#sbSwim');

  if (!lane) return;
  const room = lane.clientWidth;

  const unfit = (/** @type {HTMLElement} */ el) =>
    el.classList.contains('ltick')
      ? room < Math.max(0, ...[...el.children].map(item => /** @type {HTMLElement} */ (item).offsetWidth)) // a place's dish whole
      : el.offsetLeft + el.offsetWidth > room;

  for (const el of /** @type {NodeListOf<HTMLElement>} */ (lane.querySelectorAll('.fsign, .lsign, .ltick'))) {
    const out = unfit(el);

    if (el.classList.contains('unfit') !== out) el.classList.toggle('unfit', out);
  }
}

new ResizeObserver(laneSignsFit).observe($('#sbSwim'));

window.peixFishing = (on, min) => {
  if (on) goFishing(min);
  else backFromFishing();
}; // the harness's: a fishing of any length

const outUi = { at: 0 };

function wentOut(at = Date.now()) {
  if (!outUi.at) outUi.at = at;
}

function cameBack() {
  const since = outUi.at;

  seaBack(); // home's sea takes the hour's light, before it is seen

  outUi.at = 0;
  if (!since || Date.now() - since < OUT_MS) return;
  home.out = { since, at: Date.now() }; // home says it first, while it is news (2026-12-12)
  homeSoon();
  if (fishing.until) return; // fishing, the catch will say it

  setTimeout(() => {
    const line = outLine(since);

    if (line && !(fishOn() && fishBack(line, since))) laneNews(line);
  }, 400); // the stream's news of the moment first
}

/** The chats that landed since, and those asking. */
function outNews(since) {
  const iso = new Date(since).toISOString();

  const all = [...state.sessions.values()].filter(
    session => visible(session) && !session.done && !session.muted && !asleep(session),
  );

  const landed = all.filter(
    session => !asking(session) && session.status !== 'working' && (session.lastReplyAt || '') > iso,
  );

  return { landed, asks: all.filter(asking) };
}

function outLine(since) {
  const news = outNews(since);
  const landed = news.landed.length;
  const asks = news.asks.length;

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
