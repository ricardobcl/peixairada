// ---- a tab that waits (2026-12-24) -------------------------------------------------------------------------------
// What takes a moment to open — a shell, the editor, a worktree made first — has its tab at the press, where it will
// stand, and the tab becomes what it waited for (tabBecomes). A page's own load is the same to look at: the shell says
// how far it is (`peixPaneLoad`), and keeps its view down until there is something in it to see. Under the tab: nothing
// for WAIT_SAID ms, so what is quick shows nothing; then what it waits for; after WAIT_CANCEL ms, for how long, and
// Cancel. A failure stays there with its reason and Retry. Nothing here takes the keys from where you put them since.
const waits = new Map(); // chat id → its waiting tabs, [{ n, kind, once, label, icon, say, at, error, … }]
let waitSeq = 0;
const WAIT_SAID = 300;
const WAIT_CANCEL = 3000;

const isWaitTab = key => /^wait:/.test(key || '');
const waitKeyOf = wait => `wait:${wait.n}`;

const waitOf = (session, key) =>
  ((session && waits.get(session.id)) || []).find(wait => waitKeyOf(wait) === key) || null;

/** The chat a waiting tab is on now: a /clear moves it to another (carryChat). */
const waitChat = wait => {
  const entry = [...waits].find(([, list]) => list.includes(wait));

  return entry ? state.sessions.get(entry[0]) || null : null;
};

/** Shells that came with the stream before the answer that says which tab waited for them: not on a tab of their own. */
const arriving = (session, id) =>
  (waits.get(session?.id) || []).some(wait => wait.kind === 'shell' && !wait.error && !wait.before.has(id));

/** A tab for what `start(say)` makes, on the chat at once. `start` answers `{ key, put, undo, value }`: the tab it
 *  becomes, `put(session)` that adds it to the chat, `undo()` for one cancelled meanwhile; it throws its reason, and
 *  `say(words)` changes what is waited for. `once` names what a second press only brings forward. Answers `value`, or
 *  null when it is cancelled: a failure is said on the tab, and waits for Retry there. */
function openWaiting(session, { kind = '', once = '', cut = undefined, ...said }, start) {
  const had = once && (waits.get(session.id) || []).find(wait => wait.once === once);

  if (had) {
    setTab(session, waitKeyOf(had));
    if (had.error) runWait(had);
    else waitShown(session);
    return had.settled;
  }

  const { promise: settled, resolve: settle } = Promise.withResolvers();
  const before = new Set(shellsOf(session).map(shell => shell.id));
  const wait = { n: ++waitSeq, kind, once, ...said, start, error: null, before, settled, settle };

  waits.set(session.id, [...(waits.get(session.id) || []), wait]);
  openNewTab(session, waitKeyOf(wait), cut);
  runWait(wait);
  return wait.settled;
}

/** The tab's half drawn, the keys in it. */
function waitShown(session) {
  if (state.current !== session.id) return;
  syncTerm(session);
  focusBoard();
  focusTerm();
}

async function runWait(wait) {
  const turn = (wait.turn = (wait.turn || 0) + 1);

  wait.at = Date.now();
  wait.error = null;
  wait.now = wait.say;
  if (waitChat(wait)) waitShown(waitChat(wait));
  let made;

  try {
    made = await wait.start(words => {
      wait.now = words;
      placeWaits();
    });
  } catch (error) {
    if (wait.turn !== turn || !waitChat(wait)) return; // closed meanwhile
    wait.error = error.message || 'No reason given';
    placeWaits();
    return;
  }

  const session = waitChat(wait);

  if (wait.turn !== turn || !session) {
    made.undo?.();
    return;
  }

  const key = waitKeyOf(wait);
  const mine = document.activeElement?.closest('.gwait')?.getAttribute('data-tab') === key;
  const had = tabsByKind(session).includes(made.key) && !(isShellTab(made.key) && arriving(session, made.key.slice(6)));

  letGoOfWait(session, wait);
  made.put?.(session);
  if (had) setTab(session, made.key);
  else tabBecomes(session, key, made.key);

  if (state.current === session.id) {
    syncTerm(session);
    if (mine) focusTerm(); // the keys were on it: they go on to what it became
  }

  wait.settle(made.value ?? null);
}

function letGoOfWait(session, wait) {
  const left = (waits.get(session.id) || []).filter(other => other !== wait);

  if (left.length) waits.set(session.id, left);
  else waits.delete(session.id);
}

/** A waiting tab closed, by its ×, ⌘W or Cancel: what it waited for is undone if it comes after all. */
function dropWait(session, wait) {
  wait.turn += 1;
  letGoOfWait(session, wait);
  wait.settle(null);
}

// ---- a page on its way ----
const loads = new Map(); // a page's key → { at, part, up, error, back }; none: it is there, or the app is older than this

/** The shell's word on a page (Pane.swift's tellLoad): `start`, how much of it is in, `up` once there is something to
 *  see, `done`, or `failed` with why, `value.back` when the page it was on before is still under it. */
window.peixPaneLoad = (key, what, value) => {
  const load = loads.get(key);
  const session = state.sessions.get(state.current);

  if (what === 'done') loads.delete(key);
  else if (what === 'start') {
    const since = load && !load.error ? load.at : Date.now(); // a redirect, or told again: still the same wait

    loads.set(key, { at: since, part: 0, up: !!value, error: null, back: false });
  } else if (what === 'failed') {
    if (load?.error === value.why) return; // told again
    loads.set(key, { at: Date.now(), part: 0, up: false, error: value.why, back: value.back });
  } else if (load && what === 'progress') load.part = value;
  else if (load && what === 'up') load.up = true;

  const front = session ? placeOf(session).indexOf(key) : -1;

  // the page is on screen from now on, or its failure is: the keys go to it if they were waiting on it, not from where you
  // took them
  const on = document.activeElement;
  const waited = front >= 0 && front === focusG && (!on || on === document.body || !!on.closest('.gwait'));

  if (waited && (what === 'up' || (what === 'done' && load && !load.up))) post({ type: 'nav', what: 'keys', key });
  placeWaits();
  if (waited && what === 'failed') focusTerm();
};

/** What a half's tab waits for: its words, its icon and what can be done. Null for a tab that waits for nothing. */
function waitSaid(session, key) {
  const wait = waitOf(session, key);

  if (wait) return { ...wait, say: wait.now };
  const load = isPaneTab(key) && loads.get(key);

  if (!load || load.up) return null;
  const editor = key.startsWith('ide:');
  const label = editor ? ideLabel(key) || 'VS Code' : bareUrl(paneUrl(key)).split('/')[0];

  return {
    ...load,
    page: !editorAsleep(key),
    icon: editor ? ICON.vscode : ICON.globe,
    say: editor ? 'Opening VS Code Web' : `Opening ${label}`,
    fails: `${editor ? 'VS Code Web' : label} did not open`,
  };
}

/** A tab's wait, as its half shows it. */
function waitingHtml(said) {
  const button = (what, words, tip) => `<button type="button" data-w="${what}" title="${esc(tip)}">${words}</button>`;

  if (said.error) {
    return `${said.icon}<p role="alert">${esc(said.fails)}</p><p class="mu">${esc(said.error[0].toUpperCase() + said.error.slice(1))}</p><div class="gkinds">${button('retry', 'Retry', 'Try again')}${
      said.back ? button('under', 'Back to the page', 'The page as it was before this one') : ''
    }${said.page ? button('out', 'Open in the browser', 'This address in your browser') : ''}${button('close', 'Close the tab', 'Close this tab · ⌘W')}</div>`;
  }

  const late = Date.now() - said.at >= WAIT_CANCEL;

  return `${said.icon}<p role="status">${esc(said.say)}…</p>${
    late
      ? `<p class="mu tnum" data-since="${said.at}"></p><div class="gkinds">${button('cancel', 'Cancel', 'Stop waiting and close this tab · ⌘W')}</div>`
      : ''
  }`;
}

let waitTimer = null;

/** Each half on a tab that waits says so, the others nothing; and again when there is more to say. */
function placeWaits(session = state.sessions.get(state.current) || null) {
  const place = placeOf(session);
  const now = Date.now();

  let next = Infinity;

  clearTimeout(waitTimer);

  for (const tm of terms) {
    const host = $(tm.el.body);
    const key = place[tm.g];
    const said = session && key ? waitSaid(session, key) : null;

    let el = /** @type {HTMLElement} */ (host.querySelector(':scope > .gwait'));

    if (!said) {
      el?.remove();
      continue;
    }

    if (!el) el = host.appendChild(html2el('<div class="gwait"></div>'));
    const waited = now - said.at;
    const quiet = !said.error && waited < WAIT_SAID;

    el.dataset.tab = key;
    el.classList.toggle('quiet', quiet);
    el.classList.toggle('failed', !!said.error);
    setHtml(el, waitingHtml(said));
    if (said.error) continue;
    const since = el.querySelector('[data-since]');

    if (since) since.textContent = `${Math.floor(waited / 1000)} s`;

    next = Math.min(
      next,
      quiet ? WAIT_SAID - waited : waited < WAIT_CANCEL ? WAIT_CANCEL - waited : 1000 - (waited % 1000),
    );
  }

  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.ptab > .pload'))) {
    const load = loads.get(/** @type {HTMLElement} */ (el.closest('.ptab')).dataset.tab);
    const shown = !!load && !load.error && now - load.at >= WAIT_SAID;

    el.style.opacity = shown ? '1' : '0';
    el.style.transform = `scaleX(${load ? Math.max(0.04, load.part) : 1})`;
    if (load && !load.error && !shown) next = Math.min(next, WAIT_SAID - (now - load.at));
  }

  if (next < Infinity) waitTimer = setTimeout(placeWaits, next + 5);
}

$('#groups').addEventListener('click', event => {
  const button = event.target.closest?.('.gwait [data-w]');
  const session = state.sessions.get(state.current);

  if (!button || !session) return;
  const key = button.closest('.gwait').dataset.tab;
  const wait = waitOf(session, key);
  const what = button.dataset.w;

  if (what === 'cancel' || what === 'close') return dropTab(session, key);

  if (wait) {
    runWait(wait);
    return;
  }

  if (what === 'retry' && key.startsWith('ide:')) {
    wakeEditor(session, key); // its server may be gone, or somewhere else by now
    return;
  }

  // a page's: `retry`, `under` for the one it was on before, or `out`, in the browser
  post({ type: 'nav', what: what === 'out' ? 'external' : what, key });
});

// ---- a file saved off a page (2026-12-26) ----
/** The shell's word on a file a page gave you: `saving` it to Downloads, `saved` at `more`, `failed` for the reason
 *  `more`, or `refused`, `name` its site, for want of a press of yours. Said by the chat's name: under the strip a page's
 *  own view would cover it. */
window.peixSaved = (name, what, more) => {
  const at = $('#shead');
  const said = name.length > 30 ? `${name.slice(0, 17)}…${name.slice(-12)}` : name; // one line of a note, its button with it

  if (what === 'refused') return void note(at, `A file from ${said}, not asked for, was not saved`, true);
  if (what === 'failed') return void note(at, `${said} was not saved: ${more}`, true);
  if (what === 'saving') return void note(at, `Saving ${said} to Downloads…`);

  const show = () =>
    api('POST', '/api/finder', { path: more }).catch(error => note(at, `Not shown: ${error.message}`, true));

  note(at, `Saved ${said}`, false, ['Show in Finder', show]);
};
