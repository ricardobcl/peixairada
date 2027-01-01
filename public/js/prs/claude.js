// ---- its chat's Claude, beside the open PR or on a tab of it (2026-12-28) --------------------------------------------
// The comment to read on the left, Claude to tell on the right: ⌘2 puts the PR's chat beside it, and a window too narrow
// for both has it on a tab, as pressing Claude's tab does. It is the chat itself (#chat), its tabs and its foot with it,
// laid beside #prs or over #ppchat: nothing is attached twice, and a chat is written to from one place. It is the open
// chat meanwhile, so the keys that act on one act on it; the chat you came from is back in its column when you leave.
// With it beside, going down the list goes through the chats too. A PR no chat has offers to start one, with your words.
const PP_BESIDE = 940; // px of the window's body: less has no room for two sheets
const PP_CHAT_MS = 180; // a key held down the list passes the chats by

const ppc = {
  beside: false, // as you left it, while the board is open
  url: null, // the PR whose chat shows, behind pp.sel while you go down the list
  id: null, // …the chat, the same till you go to another PR
  way: null, // how it was last laid: `side <id>`, `tab <id>`
  keys: false, // the keys are in it
  opened: null, // the chat the place opened last
  from: null, // the one open before the place
  started: new Map(), // address → the chat you began on it from here
  busy: null, // the PR a chat is being started on
  wrong: '',
  soon: 0,
};

const ppcRoom = () => $('#main').clientWidth >= PP_BESIDE;

/** How the chat shows with the open PR: `side`, `tab`, or not. */
function ppcMode() {
  if (!pp.on || !pp.sel || (pp.side === 'list' && !ppWide())) return null;
  if (pp.view === 'claude') return 'tab';
  return ppc.beside && ppcRoom() ? 'side' : null;
}

const PP_CHAT = {
  seen: () => !!ppc.id && ppc.id === state.current,
  keys: () => ppc.keys,

  // a key that acts on the chat in sight: what it opens there has the keys
  take: () => {
    ppc.keys = true;
  },
};

/** A chat of yours: none Claude writes a review in, till you ask for it. */
const ppcOwn = id => {
  const chat = id && state.sessions.get(id);

  return chat && !chat.removed && (!chat.runOf || chat.runOf.shown) ? chat : null;
};

/** The PR's chat: the one you began here, its home, else the one Claude worked on it in, once you asked for that. */
const ppcChat = row =>
  ppcOwn(ppc.started.get(row.url)) || ppcOwn(row.chat?.id) || ppcOwn(ppLook(row.url)?.claude?.session);

const ppcRow = () => ppRow(ppc.url) || (pp.row?.url === ppc.url ? pp.row : null);

// ---- drawn ---------------------------------------------------------------------------------------------------------------
/** The chat where the place has it, or the offer to start one; opened when it is another, and measured once it stands. */
function ppcDraw() {
  const main = $('#main');
  const mode = ppcMode();

  if (mode) ppc.url ||= pp.sel;
  else Object.assign(ppc, { url: null, id: null, keys: false });
  const row = mode && ppcRow();
  const chat = row ? state.sessions.get(ppc.id) || ppcChat(row) : null;

  ppc.id = chat?.id || null;
  main.classList.toggle('pcside', mode === 'side');
  main.classList.toggle('pctab', mode === 'tab');
  main.classList.toggle('pcchat', !!chat);
  $('#ppchat').hidden = mode !== 'tab';
  $('#ppstart').hidden = !row || !!chat;
  if (row && !chat) ppcStartDraw(row);
  if (mode === 'tab') ppcPlace();

  const way = chat && `${mode} ${chat.id}`;

  if (way === ppc.way) return;
  ppc.way = way;

  if (!chat) return repostPane();
  ppc.opened = chat.id;
  if (state.current !== chat.id) return void openSession(chat.id);
  drawn.head = null;
  renderHead(chat);
  syncTerm(chat);
}

/** The tab's chat over its box, its foot corners the sheet's where nothing is under it. */
function ppcPlace() {
  const rect = $('#ppchat').getBoundingClientRect();
  const { style } = $('#main');
  const last = $('#ppfoot').hidden;

  for (const side of ['left', 'top', 'width', 'height']) style.setProperty(`--pc-${side}`, `${rect[side]}px`);
  style.setProperty('--pc-round', last ? `0 0 12px ${ppWide() ? 0 : 12}px` : '0');
}

new ResizeObserver(() => ppcMode() === 'tab' && ppcPlace()).observe($('#ppchat'));

let ppcHad = true; // the room for two sheets

new ResizeObserver(() => {
  if (ppcHad === ppcRoom()) return;
  ppcHad = !ppcHad;
  ppDraw();
}).observe($('#main'));

// ---- where the keys are --------------------------------------------------------------------------------------------------
for (const type of ['pointerdown', 'focusin']) {
  document.addEventListener(
    type,
    event => {
      const el = /** @type {Element} */ (event.target);
      const was = ppc.keys;

      if (!ppc.id || !el.closest) return;
      if (el.closest('#chat')) ppc.keys = true;
      else if (el.closest('#prs')) ppc.keys = false;
      if (ppc.keys !== was) repostPane(); // a page of the chat's has them no more, or again
    },
    true,
  );
}

/** The keys to its Claude, or to the box that begins one. */
function ppcTake() {
  if (!ppc.id) return $('#ppstart textarea')?.focus();
  ppc.keys = true;
  focusBoard();
  focusTerm();
  if (!$('#chat').contains(document.activeElement)) /** @type {HTMLElement} */ (document.activeElement)?.blur(); // it has ended: on nothing
  repostPane();
}

function ppcLeave() {
  ppc.keys = false;
  xp.keys = null;
  focusBoard();
  $('#pplist').focus({ preventScroll: true });
  repostPane();
}

// ---- opened and shut -----------------------------------------------------------------------------------------------------
/** The PR's chat with the keys in it: beside the PR where there is room, on its tab with none or when `tab` asks. */
function ppcOpen({ tab = false } = {}) {
  if (!pp.sel) return;
  used('press:prClaude');
  ppc.beside = !tab && ppcRoom();
  if (!ppc.beside) pp.view = 'claude';
  else if (pp.view === 'claude') pp.view = 'about';
  pp.side = 'pr';
  ppDraw();
  ppcTake();
}

/** Off the PR's side: the list has the keys. */
function ppcAside() {
  ppc.beside = false;
  ppDraw();
  ppcLeave();
}

/** Beside a PR, the next one's chat, once you stay on it. */
function ppcFollow() {
  clearTimeout(ppc.soon);
  if (!ppcMode()) return;

  ppc.soon = window.setTimeout(() => {
    if (ppc.url === pp.sel) return;
    Object.assign(ppc, { url: pp.sel, id: null, wrong: '' });
    ppcDraw();
  }, PP_CHAT_MS);
}

/** A /clear in it: the same Claude under another id, its PR's still. */
function ppcCarry(from, to) {
  if (!from || ppc.id !== from) return;
  ppc.started.set(ppc.url, to);
  ppc.opened = ppc.id = to;
}

/** The place left: the chat you were on before it, back in its column. */
function ppcBack() {
  const { opened, from } = ppc;

  Object.assign(ppc, { opened: null, from: null });
  if (!opened || state.current !== opened || from === opened) return;
  if (from && state.sessions.has(from)) void openSession(from);
  else leaveChat();
}

/** ⌘1 the PR, ⌘2 its chat, ⌘0 the PR alone, while a PR is open. */
function ppcHot(code, mods) {
  if (mods !== 'cmd' || !pp.sel) return false;
  if (code === 'Digit2') ppcOpen();
  else if (code === 'Digit1') ppcLeave();
  else if (code === 'Digit0' && ppc.beside && !ppc.keys) ppcAside();
  else return false;
  return true;
}

// ---- no chat has it --------------------------------------------------------------------------------------------------------
/** What the new chat begins with, till you say otherwise: your words for a PR's link, or for yours what it is about. */
const ppcWords = row =>
  ppWord(row.url, 'start') ??
  `${row.mine ? 'look at' : state.config?.auto?.paste?.pr || 'review'} ${row.url}${row.mine ? ' and say what it needs' : ''}`;

function ppcStartHtml(row) {
  const look = ppLook(row.url);
  const claude = look?.claude;
  const it = `<b>${esc(ppShort(row))}</b>`;
  const wrong = ppc.wrong ? `<p class="ppwrong" role="alert">${esc(ppc.wrong)}</p>` : '';

  if (claude?.session && !ppAtWork(claude)) {
    return `${wrong}<p class="pslead">Claude has a chat of its own on ${it}. It opens here, to read or go on in.</p><div class="psfoot"><button type="button" class="btn main" data-ps="own">Open that chat</button></div>`;
  }

  if (ppAtWork(row)) {
    return `<p class="pslead">Claude is on ${it}, in a chat of its own. It opens here once it is done.</p>`;
  }

  const where = look?.folder ? ` in ${esc(folderName(look.folder))}` : '';
  const none = look && !look.folder ? ' Its repo is not on this Mac, so the chat has no folder.' : '';
  const busy = ppc.busy === row.url;

  return `${wrong}<p class="pslead">No chat has ${it}.${none}</p><textarea rows="3" aria-label="What the new chat begins with"></textarea><div class="psfoot"><button type="button" class="btn main" data-ps="start"${busy || !look ? ' disabled' : ''}>${busy ? 'Starting…' : `Start a chat${where}`}</button></div>`;
}

function ppcStartDraw(row) {
  const box = $('#ppstart');
  const keys = box.contains(document.activeElement);

  box.dataset.url = row.url;
  if (!setHtml(box, ppcStartHtml(row))) return;
  const words = box.querySelector('textarea');

  if (words) words.value = ppcWords(row);
  if (keys) (words || box.querySelector('button'))?.focus();
}

/** A chat the server just told of, once the page has it. */
async function ppcHere(id, ms = 5000) {
  for (const t0 = Date.now(); !ppcOwn(id) && Date.now() - t0 < ms;) {
    await new Promise(resolve => setTimeout(resolve, 60));
  }
}

/** One of `work`'s chats, shown where the offer stood, the keys in it. */
async function ppcBegin(row, work) {
  if (ppc.busy) return;
  Object.assign(ppc, { busy: row.url, wrong: '' });
  ppcDraw();

  try {
    const id = await work();

    await ppcHere(id);
    ppc.started.set(row.url, id);
    pp.words.delete(`${row.url}|start`);
  } catch (error) {
    ppc.wrong = error.message;
  }

  ppc.busy = null;
  ppDraw();
  if (ppc.id && ppc.url === row.url) ppcTake();
}

const ppcStart = row =>
  ppcBegin(row, async () => {
    const words = ppcWords(row).trim();
    const prompt = words.includes(row.url) ? words : `${words} ${row.url}`.trim(); // by its link the chat is the PR's
    const cwd = ppLook(row.url)?.folder || state.about.scratch;
    const { sessionId } = await api('POST', '/api/terminals', { cwd, prompt, ...termSize() });

    used('press:prStart');
    return sessionId;
  });

/** The chat Claude reviewed or fixed it in, on the list from now on. */
const ppcOwned = row => ppcBegin(row, async () => (await api('POST', '/api/prs/chat', { url: row.url })).session);

$('#ppstart').addEventListener('click', event => {
  const press = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-ps]'));
  const row = ppcRow();

  if (press && row) void (press.dataset.ps === 'own' ? ppcOwned(row) : ppcStart(row));
});

$('#ppstart').addEventListener('input', event => {
  pp.words.set(`${ppc.url}|start`, /** @type {HTMLTextAreaElement} */ (event.target).value);
});

$('#ppstart').addEventListener('keydown', event => {
  if (event.key === 'Escape' && !event.isComposing) {
    event.preventDefault();
    event.stopPropagation();
    return ppcLeave();
  } // the words stay, the list has the keys

  if (event.key !== 'Enter' || !cmdHeld(event) || event.shiftKey || event.altKey || event.repeat) return;
  event.preventDefault();
  if (ppcRow()) void ppcStart(ppcRow());
});
