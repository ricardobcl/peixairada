// ---- every chat (2026-12-21) ----------------------------------------------------------------------------------------
// ⇧⌘F looks for a word in what you and Claude said in every chat, done ones too, by the server's index (server/find/).
// What it finds is listed in the list's place, a chat a group, the one said in last first; it takes the word a ⌘F box
// had, and its own box is narrowed by who, by when and to the project in view. A match clicked opens its chat at that
// message, with the chat's own ⌘F box on the word, and the matches stay where they are for the next one.
const EVERY_WHO = { all: 'Everyone', you: 'You', claude: 'Claude' };
const EVERY_WHEN = { any: 'Any time', week: 'Last week', month: 'Last month' };
const EVERY_DAYS = { week: 7, month: 30 };
const EVERY_LEAST = 3; // letters: what the index goes by
const EVERY_ROWS = 3; // matches of a chat, before its N more
const EVERY_WAIT = 120; // ms a word typed waits before the server is asked

const every = {
  on: false,
  word: '',
  who: 'all',
  when: 'any',
  mine: false, // the project in view alone
  said: null, // the server's answer
  now: '', // the match you are on: `<chat>:<when>`
  whole: new Set(), // the chats whose every match is listed
  err: '',
  timer: 0,
  ask: 0,
  hid: false, // the list was hidden, and is again once this shuts
  from: null,
};

const everyWord = () => foldWord(every.word);
const everyInput = () => /** @type {HTMLInputElement} */ ($('#everybox input'));
const everyProject = () => (prefs.project === ALL ? null : projectStub(prefs.project));

/** What the server is asked: the word, who said it, since when, and the chats of the project in view when they are asked for. */
const everyAsked = word => ({
  q: word,
  who: every.who,
  since: EVERY_DAYS[every.when] ? Date.now() - EVERY_DAYS[every.when] * 86_400_000 : 0,
  ids:
    every.mine && everyProject()
      ? [...state.sessions.values()].filter(session => inProject(session, everyProject())).map(session => session.id)
      : null,
});

function everySoon(wait = EVERY_WAIT) {
  clearTimeout(every.timer);
  const ask = ++every.ask;
  const word = everyWord();

  if (word.length < EVERY_LEAST) {
    Object.assign(every, { said: null, err: '', now: '' });
    return everyDraw();
  }

  every.timer = setTimeout(async () => {
    try {
      const said = await api('POST', '/api/find', everyAsked(word));

      if (ask !== every.ask) return;
      if (every.said?.word !== word) $('#saidl').scrollTop = 0;
      Object.assign(every, { said: { ...said, word }, err: '' });
    } catch (error) {
      if (ask !== every.ask) return;
      Object.assign(every, { said: null, err: error.message });
    }

    everyDraw();
  }, wait);
}

// ---- what it found ------------------------------------------------------------------------------------------------
const everyKey = (id, at) => `${id}:${at}`;

const everyHit = (chat, hit) => {
  const key = everyKey(chat.id, hit.at);
  const day = dayOf(hit.at);

  return `<button type="button" class="evhit${key === every.now ? ' now' : ''}" data-chat="${esc(chat.id)}" data-at="${hit.at}"${key === every.now ? ' aria-current="true"' : ''}><small>${EVERY_WHO[hit.who]}, ${day === 'Today' ? '' : `${day} `}${hhmm(hit.at)}</small><span>${esc(hit.before)}<mark>${esc(hit.hit)}</mark>${esc(hit.after)}</span></button>`;
};

function everyGroup(chat) {
  const session = state.sessions.get(chat.id);
  const whole = every.whole.has(chat.id);
  const hits = whole ? chat.hits : chat.hits.slice(0, EVERY_ROWS);
  const more = chat.total - hits.length;
  const project = projSaid(session);

  return `<section class="evg${session.done ? ' done' : ''}" style="${repoStyle(chatColor(session))}"><button type="button" class="evh" data-chat="${esc(chat.id)}" title="${esc(`${[project, session.title].filter(Boolean).join(' · ')}${session.done ? ' — done' : ''}`)}"><i></i>${chatIcon(session)}<b>${ticks(esc(session.title))}</b>${session.done ? '<span class="vh">, done</span>' : ''}<small>${esc(project || '')}</small></button>${hits.map(hit => everyHit(chat, hit)).join('')}${more > 0 ? `<button type="button" class="evmore" data-more="${esc(chat.id)}">${whole ? `${more} older, in the chat` : `${more} more`}</button>` : ''}</section>`;
}

const everyChats = () => (every.said?.chats || []).filter(chat => state.sessions.has(chat.id));

function everyHtml() {
  const none = (head, how, button = '') =>
    `<div class="evnone"><b>${esc(head)}</b><span>${esc(how)}</span>${button}</div>`;

  if (state.findIndex.on === false) {
    return none(
      'The search of every chat is off',
      'It needs an index of what was said in them, kept on this Mac.',
      '<button type="button" class="btn" data-settings>Settings…</button>',
    );
  }

  if (every.err) return none('The search did not answer', every.err);

  if (everyWord().length < EVERY_LEAST) {
    return none('What was said in any chat', 'By you or by Claude, in done chats too. Three letters or more.');
  }

  if (!every.said) return '';
  const chats = everyChats();

  const reading = every.said.left
    ? `<p class="evread" role="status">Still reading ${every.said.left} ${every.said.left === 1 ? 'chat' : 'chats'}: there may be more.</p>`
    : '';

  const narrowed = every.who !== 'all' || every.when !== 'any' || (every.mine && everyProject());

  return (
    reading +
    (chats.length
      ? chats.map(everyGroup).join('')
      : none('Nobody said that', narrowed ? 'Everyone, at any time, may find it.' : 'In any chat the board has.'))
  );
}

function everyChips() {
  const project = everyProject();

  setHtml(
    $('#everybox .fchips'),
    `<span>${chipsHtml('who', EVERY_WHO, every.who)}</span><span>${chipsHtml('when', EVERY_WHEN, every.when)}</span>${project ? `<span><button type="button" data-mine aria-pressed="${every.mine}">Only ${esc(viewProject(prefs.project)?.name || 'this project')}</button></span>` : ''}`,
  );
}

function everyDraw() {
  if (!every.on) return;
  everyChips();
  setHtml($('#saidl'), everyHtml());
  const chats = every.said && !every.said.off && everyWord().length >= EVERY_LEAST ? everyChats() : null;
  const total = chats?.reduce((sum, chat) => sum + chat.total, 0);

  $('#everybox .fnum').textContent = !chats ? '' : total ? `${total}${every.said.more ? '+' : ''}` : 'None';
  $('#everybox .fnum').classList.toggle('none', total === 0);
}

// ---- to a message -------------------------------------------------------------------------------------------------
/** The chat open at what was said in it `at` that time: its transcript in front, its ⌘F box on the word. */
async function everyGo(id, at) {
  const { word } = every;
  const here = find.on && find.kind === LOG_FIND && find.sid === id && foldWord(find.word) === foldWord(word);

  every.now = everyKey(id, at);
  everyDraw();
  if (!here) await openSession(id);
  const session = state.sessions.get(id);

  if (state.current !== id || !session) return; // another chat opened meanwhile

  if (!here) {
    showChat(session);
    syncTerm(session);
  }

  await olderTo(at);
  if (state.current !== id || every.now !== everyKey(id, at)) return;
  find.who = 'all';
  findOpen(LOG_FIND, { word, keys: false });
  findAt(at);
}

/** The match above or below the one you are on; `dir` 0, the one you are on. */
function everyStep(dir) {
  const rows = [...document.querySelectorAll('#saidl .evhit')];

  if (!rows.length) return;
  const was = rows.findIndex(el => el.classList.contains('now'));
  const el = /** @type {HTMLElement} */ (rows[was < 0 ? 0 : (was + dir + rows.length) % rows.length]);

  every.now = everyKey(el.dataset.chat, el.dataset.at);
  everyDraw();
  document.querySelector('#saidl .evhit.now')?.scrollIntoView({ block: 'nearest' });
}

$('#saidl').addEventListener('click', event => {
  const el = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('button'));

  if (!el) return;
  if (el.matches('[data-settings]')) return settingsAt('general', '#findRow');

  if (el.dataset.more) {
    const chat = everyChats().find(one => one.id === el.dataset.more);

    if (every.whole.has(chat.id)) return everyGo(chat.id, chat.hits.at(-1).at);
    every.whole.add(chat.id);
    return everyDraw();
  }

  const chat = everyChats().find(one => one.id === el.dataset.chat);

  if (chat) everyGo(chat.id, Number(el.dataset.at) || chat.hits[0].at);
});

// ---- the box, and the place ---------------------------------------------------------------------------------------
function everyMake() {
  const el = document.createElement('div');

  el.id = 'everybox';
  el.className = 'fhost inlist';
  el.innerHTML = findBoxHtml('<div class="fchips" role="group" aria-label="Narrow it"></div>');
  $('#flist').append(el);

  const input = el.querySelector('input');

  input.placeholder = 'Said in any chat';
  input.setAttribute('aria-label', 'Said in any chat');
  for (const button of el.querySelectorAll('.fup, .fdown')) button.remove();

  input.addEventListener('input', () => {
    if (find.on) findShut({ keys: false }); // the chat's box was on the last word
    every.word = find.word = input.value;
    every.now = '';
    every.whole.clear();
    everySoon();
  });

  el.addEventListener('keydown', event => {
    if (event.isComposing) return;

    if (event.key === 'Escape') everyShut();
    else if (event.target !== input) return;
    else if (event.key === 'ArrowDown') everyStep(1);
    else if (event.key === 'ArrowUp') everyStep(-1);
    else if (event.key === 'Enter' && !event.metaKey && !event.altKey && !event.ctrlKey) {
      if (!every.now) everyStep(0);
      const [id, at] = every.now.split(':');

      if (at) everyGo(id, Number(at));
    } else return;

    event.preventDefault();
    event.stopPropagation();
  });

  el.addEventListener('click', event => {
    const button = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('button'));

    if (!button) return;
    if (button.classList.contains('fx')) return everyShut();
    if (button.dataset.who) every.who = button.dataset.who;
    else if (button.dataset.when) every.when = button.dataset.when;
    else if ('mine' in button.dataset) every.mine = !every.mine;
    else return;

    everySoon(0);
    everyChips();
    input.focus({ preventScroll: true });
  });
}

/** ⇧⌘F, and the list's last row: every chat searched, for `word` or the one a box has. */
function everyOpen(word = null) {
  const typing = findInput() && document.activeElement === findInput();

  if (!every.on) {
    const active = document.activeElement;

    every.from = active?.closest('.fbox') ? find.from : active;
    every.hid = !!prefs.listHidden && !prefs.space;
    if (find.on && find.kind.inList) findShut({ keys: false }); // the list's own gives it the column
    placeShut('said'); // one place at a time
    showList(true);
    every.on = true;
    $('#sessions').classList.add('said');
    $('#saidl').hidden = false;
    if (!$('#everybox')) everyMake();
    word ??= find.word;
    emit('place:changed');
  }

  if (word !== null || typing) every.word = find.word = word ?? find.word;
  if (everyInput().value !== every.word) everyInput().value = every.word;
  everyDraw();
  everySoon(0);
  if (inApp) post({ type: 'focus' });
  everyInput().focus({ preventScroll: true });
  everyInput().select();
  return true;
}

function everyShut() {
  if (!every.on) return;
  const { from, hid } = every;
  const typing = !!document.activeElement?.closest('#everybox, #saidl');

  clearTimeout(every.timer);
  every.ask++;
  every.on = false;
  every.from = null;
  $('#sessions').classList.remove('said');
  $('#saidl').hidden = true;
  $('#everybox').remove();
  emit('place:changed');
  if (hid) setList(false);
  if (!typing) return;
  if (find.on) findInput().focus({ preventScroll: true });
  else if (from?.isConnected && from !== document.body && from.checkVisibility?.()) from.focus({ preventScroll: true });
  else focusTerm();
}

hear('board:drawn', everyDraw);

place({
  id: 'said',
  area: 'list',
  on: () => every.on,
  shut: everyShut,
  bar: () => ({ title: 'Every chat', key: 'esc' }),
  find: { id: 'every', own: everyOpen },
});

// ---- the list's last row: the chats a word was said in, beside those it narrowed to -------------------------------
const saidIn = { word: '', ids: /** @type {string[]} */ ([]), timer: 0 };

/** Asked as the list narrows; the row comes with the answer. */
function saidAsk() {
  const word = foldWord(find.word);

  if (saidIn.word === word) return;
  clearTimeout(saidIn.timer);
  Object.assign(saidIn, { word, ids: [] });
  if (word.length < EVERY_LEAST || state.findIndex.on === false) return;

  saidIn.timer = setTimeout(async () => {
    try {
      const said = await api('POST', '/api/find', { q: word, count: true });

      if (saidIn.word !== word || !find.on || find.kind !== LIST_FIND) return;
      saidIn.ids = said.chats.map(chat => chat.id).filter(id => state.sessions.has(id));
      if (saidIn.ids.length) LIST_FIND.run(false);
    } catch (error) {
      pageSay('find', `every chat did not answer: ${error.message}`);
    }
  }, EVERY_WAIT);
}

/** The row, or '': `listed`, the chats the list shows. */
function saidHtml(listed) {
  if (saidIn.word !== foldWord(find.word)) return '';
  const count = saidIn.ids.filter(id => !listed.has(id)).length;

  return count
    ? `<button type="button" class="gsep fsaid" title="What was said in every chat · ⇧⌘F">${ICON.find}<span>Said inside <b>${count}</b> ${listed.size ? 'more ' : ''}${count === 1 ? 'chat' : 'chats'}</span><kbd>⇧⌘F</kbd></button>`
    : '';
}

$('#slist').addEventListener('click', event => {
  if (/** @type {Element} */ (event.target).closest('.fsaid')) everyOpen(find.word);
});

// ---- Settings' switch ---------------------------------------------------------------------------------------------
function showFindIndex() {
  const { on, left, bytes, failed } = state.findIndex;

  $('#findIndex').checked = on !== false;

  $('#findSay').textContent = failed
    ? `It could not be kept: ${failed}`
    : on === false
      ? 'Off, and nothing is kept: ⇧⌘F has nothing to look in'
      : `⇧⌘F, by an index of what you and Claude said${left ? `, ${left} ${left === 1 ? 'chat' : 'chats'} still to read` : ''}. It is a copy of those words on this Mac${bytes > 1e6 ? `, ${Math.round(bytes / 1e6)} MB` : ''}; off, it is deleted`;
}

function takeFindIndex(said) {
  const was = state.findIndex;

  state.findIndex = said;
  showFindIndex();
  if (every.on && (was.on !== said.on || !said.left)) {
    everySoon(0);
  } // read to its end: there may be more
  else everyDraw();
}

$('#findIndex').addEventListener('change', async () => {
  const on = $('#findIndex').checked;

  try {
    takeFindIndex(await api('PUT', '/api/find-index', { on }));
  } catch (error) {
    $('#findIndex').checked = !on;
    note($('#findIndex'), `Could not change it: ${error.message}`, true);
  }
});
