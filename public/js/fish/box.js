// ---- the fish's box (2026-12-24) --------------------------------------------------------------------------------------
// Over the list's foot, the list's width and at most half its height: the chat beside it is never covered. It opens at
// once with the keys in it, on what waits, and under that is your one lasting talk with it (talk.js). Esc, its × or a
// press elsewhere puts it away and gives the keys back to what had them, and so does a key that takes them elsewhere;
// what you were writing stays in it.
const FISH_EDGE = 8;

const fishBox = $('#fishBox');
const fishAsk = /** @type {HTMLTextAreaElement} */ ($('#fishAsk'));

function fishToggle() {
  if (fishy.open) fishShut();
  else fishOpen();
}

function fishOpen() {
  if (fishy.open || !fishOn()) return;
  const at = document.activeElement;

  barPanel(null, false);
  fishy.from = at === document.body ? null : at?.closest('.fline') ? document.querySelector('.fhit') : at;
  fishLineOff();
  fishy.open = true;
  fishy.unread = false;
  if (fishy.news && Date.now() - fishy.news.at > NEWS_MS) fishy.news = null;
  fishBox.hidden = false;
  fishTalkLoad();
  fishPlace();
  fishDraw();
  fishSpeak(); // what waits is said by the box
  fishAsk.focus({ preventScroll: true });
  fishUp();
  repostPane();
  used('fish:open', { place: 'else' });
}

/** Put away. `keys`: back to where they were; false when what you pressed takes them. */
function fishShut(keys = true) {
  if (!fishy.open) return;
  const at = document.activeElement;
  const had = at === document.body || fishBox.contains(at); // on nothing they were its own: WebKit gives a pressed button none

  fishy.open = false;
  fishy.news = null;
  fishy.off = false;
  fishy.put.clear();
  fishBox.hidden = true;
  fishDown();
  fishDraw();
  repostPane();

  if (keys && had) {
    if (fishy.from?.isConnected && fishy.from.getClientRects().length) fishy.from.focus({ preventScroll: true });
    else focusTerm();
  }

  fishy.from = null;
}

/** Where it stands: over the list's foot; with the list away, beside the rail, where the app's own pages go down for it. */
function fishPlace() {
  if (!fishy.open) return;
  const list = $('#sessions').getBoundingClientRect();
  const foot = innerHeight - $('#sbar').getBoundingClientRect().top;
  const over = list.width === 0;
  const left = over ? $('#rail').getBoundingClientRect().right : list.left;
  const tall = over ? innerHeight - foot : list.height;

  fishBox.style.left = `${Math.round(left + FISH_EDGE)}px`;
  fishBox.style.bottom = `${Math.round(foot + FISH_EDGE)}px`;
  fishBox.style.width = `${Math.round(Math.min(460, Math.max(284, (over ? 388 : list.width) - 2 * FISH_EDGE)))}px`;
  fishBox.style.maxHeight = `${Math.round(Math.max(280, tall / 2))}px`;
  fishFollows(); // moved and no larger, no observer says so
  if (fishBox.classList.contains('over') === over) return;
  fishBox.classList.toggle('over', over);
  repostPane(); // the app's own pages go down for it there, and come back
}

new ResizeObserver(fishPlace).observe($('#sessions'));
new ResizeObserver(fishPlace).observe($('#sbar'));

const fishBtn = (act, words, cls = '') => `<button type="button" class="btn${cls}" data-fb="${act}">${words}</button>`;

/** One that waits, said whole, its answers under it; a line of its own once you talk. */
function fishWaitHtml(one) {
  const talking = fishTalking();
  const claude = one.read ? ` ${esc(one.read.replace(/^./, first => first.toUpperCase()))}.` : '';
  const chat = one.chat ? ` In “${esc(one.chat)}”.` : '';
  const never = state.config?.fish?.prs ? fishBtn('never', 'Never for PRs', ' quiet') : '';

  return talking
    ? `<div class="fbw brief" data-url="${esc(one.url)}"><b>${esc(one.author)}, ${esc(one.name)}</b>${fishBtn('review', 'Open')}${fishBtn('later', 'Later')}</div>`
    : `<div class="fbw" data-url="${esc(one.url)}"><b>${esc(one.author)} waits for your review of ${esc(one.name)}</b><p>Since ${esc(sinceSaid(one.since))}: ${ticks(esc(one.title))}.${claude}${chat}</p><div class="fbacts">${fishBtn('review', 'Open the review', ' main')}${fishBtn('later', 'Later')}${never}</div></div>`;
}

/** What came while you were out: each a press from its chat. */
function fishNewsHtml() {
  const rows = (fishy.news?.rows || []).filter(row => state.sessions.has(row.id));

  if (!rows.length || fishTalking()) return [];

  return [
    `<div class="fbw"><b>While you were out</b>${rows
      .map(
        row =>
          `<button type="button" class="fbgo" data-fb="chat" data-id="${esc(row.id)}">${chatIcon(state.sessions.get(row.id))}<span>${ticks(esc(state.sessions.get(row.id).title))}</span><small${row.asks ? ' class="asks"' : ''}>${row.asks ? 'asks you' : 'landed'}</small></button>`,
      )
      .join('')}</div>`,
  ];
}

function fishBoxDraw() {
  const off = fishy.off
    ? [
        `<div class="fbw brief"><b>The fish says no more of PRs</b>${fishBtn('undo', 'Undo')}${fishBtn('settings', 'Settings')}</div>`,
      ]
    : [];

  const waits = fishWaits().filter(one => !fishy.put.has(one.key));

  setKids($('#fishBox .fbwaits'), [...fishNewsHtml(), ...off, ...waits.map(fishWaitHtml)]);
  fishTalkDraw();
}

/** *Never for PRs*, and its undo: the switch of Settings. */
async function fishPrs(on) {
  if (!(await putConfig({ fish: { ...state.config.fish, prs: on } }, fishBox))) return;
  fishy.off = !on;
  fishDraw();
}

/** What an answer, a line or a piece of news is about, opened. The box goes: you are on your way there. */
function fishGo(kind, id) {
  const place = kind === 'place' && FISH_PLACES.find(one => one.id === id);

  fishShut(false);
  if (kind === 'chat') openSession(id, { locate: true }).then(focusTerm);
  else if (kind === 'pr') ppGo(id);
  else if (kind === 'setting') {
    settingsAt(document.getElementById(id)?.closest('.spane')?.dataset.tab, `#${CSS.escape(id)}`);
  } else place?.open();
}

/** @type {Record<string, (row: any, button: any) => void>} */
const FISH_ACTS = {
  shut: () => fishShut(),
  review(row) {
    used('fish:review', { place: 'else' });
    fishGo('pr', row.dataset.url);
  },
  later(row) {
    used('fish:later', { place: 'else' });
    if (!fishTalking()) return fishShut();
    for (const one of fishWaits()) if (one.url === row.dataset.url) fishy.put.add(one.key);
    fishBoxDraw();
  },
  never() {
    used('fish:never', { place: 'else' });
    void fishPrs(false);
  },
  undo: () => void fishPrs(true),
  settings: () => fishGo('setting', 'fishRow'),
  chat: (_row, button) => fishGo('chat', button.dataset.id),
  go: (_row, button) => fishGo(button.dataset.kind, button.dataset.id),
  try: (_row, button) => fishSend(button.textContent),
  over: () => fishOver(),
  stop: (_row, button) => void fishStop(button),
  send: (row, button) => void fishPropose(row.dataset.msg, false, button),
  drop: (row, button) => void fishPropose(row.dataset.msg, true, button),
  copy(row, button) {
    copyText(ftalk.said.find(one => one.id === row.dataset.msg)?.propose.words || '').then(ok =>
      note(button, ok ? 'Copied' : 'Could not copy it', !ok),
    );
  },
};

fishBox.addEventListener('click', event => {
  const button = /** @type {any} */ (event.target).closest('[data-fb]');

  if (!button || button.disabled) return;
  FISH_ACTS[button.dataset.fb](button.closest('.fbw, .fbm'), button);
  if (fishy.open) fishAsk.focus({ preventScroll: true }); // the keys stay in it, whatever was pressed or is gone
});

// a press on one of its buttons, or on what opens it, moves no keys: WebKit gives a pressed button none, and takes them
// from what had them
document.addEventListener('mousedown', event => {
  const at = /** @type {Element} */ (event.target);

  if (fishOn() && at.closest?.('#fishBox [data-fb], #sbSwim, [data-fish]')) event.preventDefault();
});

// a press anywhere else: away with it, the keys to what was pressed, or back if that takes none
document.addEventListener(
  'pointerdown',
  event => {
    if (!fishy.open || /** @type {Element} */ (event.target).closest?.('#fishBox, .fhit, .swimmer, [data-fish]')) {
      return;
    }

    const { from } = fishy;

    fishShut(false);

    setTimeout(() => {
      if (document.activeElement !== document.body || document.querySelector('dialog[open]')) return;
      if (from?.isConnected && from.getClientRects().length) from.focus({ preventScroll: true });
    }, 0);
  },
  true,
);

// …nor does it stay up once the keys went elsewhere by themselves: a hotkey, a chat opened. A dialog may give them back.
document.addEventListener('focusin', event => {
  if (!fishy.open || /** @type {Element} */ (event.target).closest('#fishBox, .fhit, [data-fish], dialog')) return;
  fishShut(false);
});

// ---- Settings › General › The fish -----------------------------------------------------------------------------------
function fishSetDraw() {
  const set = state.config?.fish;

  $('#fishOn').checked = !!set;

  for (const [id, on] of Object.entries({ fishPrs: set?.prs, fishBack: set?.back })) {
    $(`#${id}`).checked = !!on;
    $(`#${id}`).disabled = !set;
    $(`#${id}`).closest('.srow').classList.toggle('off', !set);
    $(`#${id}`).closest('.srow').title = set ? '' : 'The fish answers no questions';
  }
}

$('#fishOn').addEventListener('change', event => {
  putConfig({ fish: event.target.checked ? {} : null }, event.target).then(fishSetDraw);
});

for (const [id, key] of [
  ['fishPrs', 'prs'],
  ['fishBack', 'back'],
]) {
  $(`#${id}`).addEventListener('change', event => {
    putConfig({ fish: { ...state.config.fish, [key]: event.target.checked } }, event.target).then(fishSetDraw);
  });
}
