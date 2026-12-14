// ---- a chat's icon and colour (2026-12-11, round XXXIV) ----------------------------------------------------------
// One popover, #lookPop, from the header's mark (the chat's icon on its colour, a plain square until it has one), a
// card's right-click menu or ⌥⌘L's Icon… and Colour…. On top whose colour — This chat, or All of its project, on This
// chat each time it opens —, Claude Code's eight colours (LOOK_COLORS), ⌀ to let go and ＋ for any (the Mac's panel).
// Below, every emoji (vendor/emoji-*.json, fetched the first time), the cursor in its search: ⏎ takes the first found,
// an emoji typed or pasted there — the Mac's own picker types into it — is taken at once. With no search, the ones its
// title's words call for (GET …/look), the people, the recent ones, then every group. No icon, one skin tone kept, and
// More… (the Mac's Character Viewer, in the app). A pick lands at once and the popover stays; a click outside or Esc
// closes it.
// An icon can be a person's GitHub face (2026-12-14), so a chat about someone is found by them: the people on this chat's
// PRs first, then those other chats wear and those on every chat's PRs. A search finds them by login or name beside the
// emoji; after an @ it finds people alone, and asks GitHub for the rest (GET …/people).
// A chat's look is the board's (PUT /api/sessions/:id/look, the state file), never the transcript's.

/** The header's mark: its icon, or a quiet square in its colour; a click opens the popover, ⌥-click lets the colour go. */
const lookSq = session => {
  const icon = iconOf(session);
  const say = `${icon ? `Its icon, ${icon}, and colour` : 'An icon or a colour for this chat'} — ⌥-click lets its colour go`;

  return `<button type="button" class="sq pick${icon ? ' lk' : ''}${iconPerson(session) ? ' who' : ''}" data-id="${esc(session.id)}"${session.cwd ? ` data-name="${esc(colorKey(session.cwd))}"` : ''} aria-haspopup="dialog" aria-label="${esc(say)}" title="${esc(say)}">${iconHtml(session)}</button>`;
};

/** Where the popover opens from the keyboard: under the header's mark. */
const lookAt = () => ($('#shead .sq.pick') || $('#shead')).getBoundingClientRect();

/** ⌥-click on the mark: the colour it wears goes — the chat's own, else its project's (Claude Code's /color is its). */
function lookLetGo(session, sq) {
  const name = session.cwd ? colorKey(session.cwd) : null;

  if (lookOf(session, 'color')) setChatLook(session.id, { color: null }, sq);
  else if (name && projCfg(name).color && !session.promptColor) clearColor(name);
}

// Shown at once, held till the server's summary has it (LOOK_HOLD_MS past its answer), the colour panel's preview too;
// a refusal puts back what the server has, and says so. An icon let go (null) is not held: the server says what then.
const LOOK_HOLD_MS = 1000;
let lookRaf = 0;

function lookDraw() {
  if (lookRaf) return;

  lookRaf = requestAnimationFrame(() => {
    lookRaf = 0;
    renderBoard();
    const session = state.sessions.get(state.current);

    if (session) renderHead(session);
    if ($('#lookPop').open) lkFill();
  });
}

function lookShow(id, patch) {
  lookHeld.set(id, { ...lookHeld.get(id), ...patch });
  lookDraw();
}

/** `face`: the address of the face, when the icon is a person. */
async function setChatLook(id, patch, anchor = null, face = null) {
  const shown = { ...lookHeld.get(id), ...patch, ...('icon' in patch && { face }) };

  if (patch.icon === null) {
    delete shown.icon; // let go: none held, not a held '' from a moment ago
    delete shown.face;
  }

  lookHeld.set(id, shown);
  lookDraw();
  const held = shown;

  try {
    const look = await api('PUT', `/api/sessions/${id}/look`, patch);
    const session = state.sessions.get(id);

    if (session) {
      Object.assign(session, {
        color: look.color,
        icon: look.icon,
        iconFrom: look.iconFrom,
        face: look.face,
        title: look.title,
      });
    }

    setTimeout(() => {
      if (lookHeld.get(id) !== held) return;
      lookHeld.delete(id);
      lookDraw(); // the server's own from here, should a push have said otherwise meanwhile
    }, LOOK_HOLD_MS);

    lookDraw();
    return true;
  } catch (error) {
    if (lookHeld.get(id) === held) lookHeld.delete(id);
    lookDraw();

    note(
      anchor || ($('#lookPop').open ? $('#lkQ') : id === state.current ? $('#shead') : cardNodes.get(id)?.el),
      `Could not set it: ${error.message}`,
      true,
    );

    return false;
  }
}

// ---- the popover --------------------------------------------------------------------------------------------------
const lk = {
  id: null,
  scope: 'chat', // whose colour the swatches set: 'chat', or 'project' — all of its project's chats
  hints: [], // what its title's words call for, the server's
  data: null, // every emoji: { rows: [{ ch, group, tone, name, words }], groups: [name] }, once fetched
  loading: null,
  grid: new Map(), // skin tone → the groups' markup, made once
  from: null, // what had the focus before it opened, given it back — the header's mark drawn anew, its new node
  shut: 0, // when a press outside closed it: the same press on the mark leaves it closed
  found: new Map(), // a login in lower case → { login, name, avatar }: whom GitHub said, the page's life
  asked: new Map(), // what was typed after an @, since it opened → the logins GitHub found, null till then, or its error
  askTimer: 0,
};

const LK_ASK_MS = 250; // GitHub is asked once the typing rests this long
const LK_ROWS = 60; // the people an @ lists, at most

const LK_TABS = ['😀', '👋', '🐻', '🍔', '✈️', '⚽', '💡', '🔣', '🏁']; // the groups' own, in the data's order
const LK_TONES = ['', '\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];
const LK_TONE_NAMES = ['no skin tone', 'light', 'medium-light', 'medium', 'medium-dark', 'dark'];
const LK_COLS = 9;
const LK_GRAPHEME = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const LK_BASE = /\p{Emoji_Modifier_Base}/u;
const lkTone = () => (Number.isInteger(prefs.skinTone) && LK_TONES[prefs.skinTone] !== undefined ? prefs.skinTone : 0);

const lkRecent = () =>
  Array.isArray(prefs.iconRecent) ? prefs.iconRecent.filter(icon => typeof icon === 'string') : [];

// One emoji, whole: RGI's own list (the `v` flag), or any pictograph where an engine lacks it
const LK_ONE = (() => {
  try {
    return new RegExp('^\\p{RGI_Emoji}$', 'v');
  } catch (error) {
    console.debug('no RGI_Emoji here, any pictograph instead', error);
    return /^\p{Extended_Pictographic}/u;
  }
})();

/** An emoji in the kept skin tone, if it takes one: after each person or hand in it, a handshake between two aside. */
function lkToned(ch, tone) {
  if (!tone) return ch;
  const points = [...ch];

  return points
    .map(point =>
      LK_BASE.test(point) && !(point === '\u{1F91D}' && points.length > 1) ? point + LK_TONES[tone] : point,
    )
    .join('')
    .replace(/([\u{1F3FB}-\u{1F3FF}])️/gu, '$1');
}

/** Every emoji and the words that find it: unicode-emoji-json's names and groups, emojilib's keywords. */
function lkData() {
  lk.loading ||= Promise.all([api('GET', '/vendor/emoji-groups.json'), api('GET', '/vendor/emoji-words.json')]).then(
    ([groups, words]) => {
      if (!Array.isArray(groups)) throw new Error('no emoji came');

      lk.data = {
        groups: groups.map(group => group.name),
        rows: groups.flatMap((group, index) =>
          group.emojis.map(row => ({
            ch: row.emoji,
            group: index,
            tone: !!row.skin_tone_support,
            name: row.name,
            words: ` ${[row.name, ...(words[row.emoji] || [])].join(' ').toLowerCase().replace(/_/g, ' ')}`,
          })),
        ),
      };

      if ($('#lookPop').open) lkFill(true);
    },
  );

  lk.loading.catch(error => {
    lk.loading = null; // asked again the next time it opens

    if ($('#lookPop').open) {
      setHtml($('#lkGrid'), `<p class="lknone">The emoji did not come: ${esc(error.message)}</p>`);
    }
  });

  return lk.loading;
}

const lkCell = (ch, name = ch) =>
  `<button type="button" class="lke" data-icon="${esc(ch)}" aria-label="${esc(name)}" title="${esc(name)}">${esc(ch)}</button>`;

/** What a search finds, the names that start with it first: every word of it starts a word of the emoji's. */
function lkFind(query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = lk.data.rows.filter(row => terms.every(term => row.words.includes(` ${term}`)));
  const lead = query.toLowerCase();

  return [...hits.filter(row => row.name.startsWith(lead)), ...hits.filter(row => !row.name.startsWith(lead))];
}

// ---- its people ---------------------------------------------------------------------------------------------------

/** Everyone the popover knows, once each: the one it wears, its PRs', those other chats wear, every PR's, GitHub's. */
function lkPeople(session) {
  const by = new Map();
  const chats = [...state.sessions.values()];

  const all = [
    iconPerson(session),
    ...peopleOf([session]),
    ...chats.map(iconPerson),
    ...peopleOf(chats),
    ...lk.found.values(),
  ];

  for (const person of all) {
    if (!person) continue;
    const key = person.login.toLowerCase();
    const had = by.get(key);

    if (!had) by.set(key, { login: person.login, avatar: person.avatar, name: lk.found.get(key)?.name });
    else had.avatar ||= person.avatar;
  }

  return [...by.values()];
}

const lkSaid = person => (person.name ? `${person.name} (@${person.login})` : `@${person.login}`);

const lkFace = person =>
  `<button type="button" class="lke who" data-icon="@${esc(person.login)}" aria-label="${esc(lkSaid(person))}" title="${esc(lkSaid(person))}">${faceHtml(person)}</button>`;

/** A person as a row, for an @: their face, name and login — two faces can look alike. */
const lkRow = person =>
  `<button type="button" class="lke who row" data-icon="@${esc(person.login)}" aria-label="${esc(lkSaid(person))}">${faceHtml(person)}${person.name ? `<span class="lkn">${esc(person.name)}</span>` : ''}<span class="lkat">@${esc(person.login)}</span></button>`;

/** A name as it is searched: no accents, no capitals, a login's parts as words. */
const lkPlain = text =>
  ` ${String(text || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[-_.\s]+/g, ' ')
    .trim()}`;

/** Those a search finds: after an @, any part of a login or name, and whom GitHub found for it; else the start of a
 *  word, from two letters. The login typed whole first, then those with a word that starts so. */
function lkFindPeople(session, query) {
  const at = query[0] === '@';
  const typed = query.replace(/^@/, '').trim().toLowerCase();
  const term = lkPlain(typed);

  if (!at && typed.length < 2) return [];
  const asked = lk.asked.get(typed);
  const said = new Set(at && Array.isArray(asked) ? asked : []);

  const rank = person =>
    person.login.toLowerCase() === typed ? 0 : lkPlain(`${person.login} ${person.name || ''}`).includes(term) ? 1 : 2;

  return lkPeople(session)
    .filter(person => {
      const words = lkPlain(`${person.login} ${person.name || ''}`);

      return said.has(person.login) || words.includes(at ? term.trim() : term);
    })
    .sort((left, right) => rank(left) - rank(right));
}

/** Ask GitHub who was typed after the @, once the typing rests. */
function lkAsk(session, typed) {
  const asked = lk.asked;

  clearTimeout(lk.askTimer);
  if (typed.length < 2 || asked.has(typed)) return;

  lk.askTimer = setTimeout(async () => {
    if (!$('#lookPop').open) return;
    asked.set(typed, null);

    try {
      const { people } = await api('GET', `/api/sessions/${session.id}/people?q=${encodeURIComponent(typed)}`);

      for (const { login, name, face } of people) lk.found.set(login.toLowerCase(), { login, name, avatar: face });

      asked.set(
        typed,
        people.map(person => person.login),
      );
    } catch (error) {
      asked.set(typed, error);
    }

    if ($('#lookPop').open && lk.id === session.id) lkFill();
  }, LK_ASK_MS);
}

/** What an @ found, and what GitHub says of it. */
function lkPeopleHtml(session, query) {
  const typed = query.slice(1).trim().toLowerCase();
  const people = lkFindPeople(session, query);
  const asked = lk.asked.get(typed);

  const say =
    typed.length < 2
      ? 'Type a name, or any GitHub login'
      : asked instanceof Error
        ? `Could not look on GitHub: ${asked.message}`
        : !asked
          ? 'Looking on GitHub…'
          : people.length
            ? ''
            : `Nobody called “${query.slice(1).trim()}” in your repositories — a GitHub login typed whole finds anyone`;

  return `${people.slice(0, LK_ROWS).map(lkRow).join('')}${say ? `<p class="lknone">${esc(say)}</p>` : ''}`;
}

function lkGroups(tone) {
  if (!lk.grid.has(tone)) {
    lk.grid.set(
      tone,
      lk.data.groups
        .map((name, index) => {
          const rows = lk.data.rows.filter(row => row.group === index);
          const high = Math.ceil(rows.length / LK_COLS) * 34 + 22;

          return `<section data-group="${index}" style="contain-intrinsic-size: auto ${high}px"><h5>${esc(name)}</h5><div class="lkcells">${rows.map(row => lkCell(row.tone ? lkToned(row.ch, tone) : row.ch, row.name)).join('')}</div></section>`;
        })
        .join(''),
    );
  }

  return lk.grid.get(tone);
}

/** The colours: whose (S1), then ⌀, the eight and ＋. */
function lkColours(session) {
  const name = session.cwd ? colorKey(session.cwd) : null;
  const all = lk.scope === 'project' && !!name;
  const on = all ? projCfg(name).color || null : lookOf(session, 'color');
  const named = Object.values(LOOK_COLORS);
  const count = name ? [...state.sessions.values()].filter(chat => chat.cwd && colorKey(chat.cwd) === name).length : 0;
  const wears = LOOK_COLORS[session.promptColor] ? `Claude Code’s ${session.promptColor}` : `${session.project}’s`;
  const none = all ? `No colour for ${session.project}` : `No colour of its own: ${wears}`;
  const other = !!on && !named.includes(on);

  setHtml(
    $('#lkSeg'),
    name
      ? `<button type="button" data-scope="chat" aria-pressed="${!all}">This chat</button><button type="button" data-scope="project" aria-pressed="${all}">All of ${esc(session.project)} (${count})</button>`
      : '',
  );

  $('#lkSeg').hidden = !name;

  const swatches = Object.entries(LOOK_COLORS).map(
    ([word, hex]) =>
      `<button type="button" class="lksw" data-color="${hex}" style="--s:${hex}" aria-pressed="${on === hex}" aria-label="${word}" title="${word}"></button>`,
  );

  setHtml(
    $('#lkSw'),
    `<button type="button" class="lksw none" data-color="" aria-pressed="${!on}" aria-label="${esc(none)}" title="${esc(none)}"></button>${swatches.join('')}<button type="button" class="lksw any${other ? ' own' : ''}" data-any="1"${other ? ` style="--s:${on}"` : ''} aria-pressed="${other}" aria-label="Any colour…" title="Any colour — the colour panel"></button>`,
  );
}

/** The emoji under the search: its title's, the recent ones and every group — or what the search finds. */
function lkEmoji(session, again = false) {
  const query = $('#lkQ').value.trim();
  const tone = lkTone();
  const at = query[0] === '@';

  lkAsk(session, at ? query.slice(1).trim().toLowerCase() : '');

  $('#lkTabs').hidden = !!query || !lk.data;
  $('#lkTop').hidden = !!query;

  if (!query) {
    const worn = [...state.sessions.values()]
      .filter(chat => chat.id !== session.id && ['own', 'title'].includes(chat.iconFrom) && !iconPerson(chat))
      .map(iconOf);

    const recent = [...new Set([...lkRecent(), ...worn])].filter(Boolean).slice(0, LK_COLS);
    const hints = lk.hints.map(ch => lkToned(ch, tone));
    const people = lkPeople(session).slice(0, LK_COLS - 1);
    const anyone = 'Anyone on GitHub — an @ and their name or login';

    setHtml(
      $('#lkTop'),
      `${hints.length ? `<div class="lkl">For this title</div><div class="lkcells">${hints.map(ch => lkCell(ch)).join('')}</div>` : ''}${people.length ? `<div class="lkl">People</div><div class="lkcells">${people.map(lkFace).join('')}<button type="button" class="lke at" data-at="1" aria-label="${esc(anyone)}" title="${esc(anyone)}">@</button></div>` : ''}${recent.length ? `<div class="lkl">Recent</div><div class="lkcells">${recent.map(ch => lkCell(ch)).join('')}</div>` : ''}`,
    );
  }

  if (at) return void setHtml($('#lkGrid'), lkPeopleHtml(session, query));

  if (!lk.data) {
    setHtml($('#lkGrid'), '<p class="lknone">Loading every emoji…</p>');
    return;
  }

  if (query) {
    const found = lkFind(query);
    const people = lkFindPeople(session, query).slice(0, LK_COLS);

    setHtml(
      $('#lkGrid'),
      `${people.length ? `<div class="lkl">People</div><div class="lkcells">${people.map(lkFace).join('')}</div>${found.length ? '<div class="lkl">Emoji</div>' : ''}` : ''}${
        found.length
          ? `<div class="lkcells">${found
              .slice(0, 360)
              .map(row => lkCell(row.tone ? lkToned(row.ch, tone) : row.ch, row.name))
              .join('')}</div>`
          : `<p class="lknone">No emoji called “${esc(query)}” — type or paste one, @ for a person, or More…</p>`
      }`,
    );

    $('#lkGrid').scrollTop = 0;
    return;
  }

  if (again || !$('#lkGrid').querySelector('section')) {
    setHtml(
      $('#lkTabs'),
      lk.data.groups
        .map(
          (name, index) =>
            `<button type="button" data-group="${index}" aria-label="${esc(name)}" title="${esc(name)}">${LK_TABS[index] || '•'}</button>`,
        )
        .join(''),
    );

    setHtml($('#lkGrid'), lkGroups(tone));
  }
}

/** The one it wears pressed, wherever it is; No icon pressed when it has none on purpose. */
function lkPressed(session) {
  const icon = iconOf(session);
  const pop = $('#lookPop');

  for (const cell of pop.querySelectorAll('.lke[aria-pressed="true"]')) cell.setAttribute('aria-pressed', 'false');

  if (icon) {
    for (const cell of pop.querySelectorAll(`.lke[data-icon="${CSS.escape(icon)}"]`)) {
      cell.setAttribute('aria-pressed', 'true');
    }
  }

  const held = lookHeld.get(session.id);
  const none = held && 'icon' in held ? held.icon === '' : session.iconFrom === 'none';
  const tone = `Skin tone: ${LK_TONE_NAMES[lkTone()]} — click for the next`;

  $('#lkNone').setAttribute('aria-pressed', String(none));
  $('#lkNone').title = none ? 'No icon, on purpose — click again to let its title give it one' : 'No icon';
  $('#lkTone').textContent = `✋${LK_TONES[lkTone()]}`;
  $('#lkTone').setAttribute('aria-label', tone);
  $('#lkTone').title = tone;
}

function lkFill(again = false) {
  const session = state.sessions.get(lk.id);

  if (!session) return void $('#lookPop').close();
  lkColours(session);
  lkEmoji(session, again);
  lkPressed(session);
}

/** The popover at `at` (a rectangle: under it, or over it with no room below), its search or its colours focused. */
function lookOpen(session, at, focus = 'search') {
  const pop = $('#lookPop');

  if (!pop.open) lk.from = document.activeElement;
  lk.id = session.id;
  lk.scope = 'chat';
  lk.hints = [];
  lk.asked = new Map(); // asked again each time: whom GitHub did not have may be there by now
  $('#lkQ').value = '';
  $('#lkHint').hidden = true;
  lkFill(true);
  if (!lk.data) lkData();

  api('GET', `/api/sessions/${session.id}/look`).then(
    look => {
      if (lk.id !== session.id || !pop.open) return;
      lk.hints = look.hints || [];
      lkFill();
    },
    error => console.debug('no title icons for it', error), // the row is a help; the rest of the popover stands
  );

  if (!pop.open) pop.show();
  const width = pop.offsetWidth;
  const height = pop.offsetHeight;
  const below = at.bottom + 6;
  const top = below + height > innerHeight - 8 && at.top - height - 6 > 8 ? at.top - height - 6 : below;

  pop.style.left = `${Math.max(8, Math.min(at.left, innerWidth - width - 8))}px`;
  pop.style.top = `${Math.max(8, Math.min(top, innerHeight - height - 8))}px`;
  $('#lkGrid').scrollTop = 0;

  /** @type {HTMLElement} */ (
    focus === 'colour'
      ? pop.querySelector('#lkSw [aria-pressed="true"]') || pop.querySelector('#lkSw button')
      : $('#lkQ')
  ).focus({ preventScroll: true });

  repostPane();
}

function lookClose() {
  const pop = $('#lookPop');

  if (!pop.open) return;
  const inside = pop.contains(document.activeElement);

  pop.close();
  if (!inside) return;
  const mark = lk.from?.matches?.('#shead .sq.pick') ? $('#shead .sq.pick') : null;
  const back = /** @type {HTMLElement} */ (lk.from?.isConnected ? lk.from : mark);

  back?.focus({ preventScroll: true });
}

function lkIcon(icon, face = null) {
  const session = state.sessions.get(lk.id);

  if (!session) return;

  if (icon && icon[0] !== '@') {
    prefs.iconRecent = [icon, ...lkRecent().filter(other => other !== icon)].slice(0, 24);
    savePrefs();
  }

  setChatLook(session.id, { icon }, null, face);
}

/** A cell picked: the emoji, or the person with the face it shows. */
const lkPick = cell => lkIcon(cell.dataset.icon, cell.querySelector('img')?.src);

function lkColour(hex) {
  const session = state.sessions.get(lk.id);
  const name = session?.cwd ? colorKey(session.cwd) : null;

  if (!session) return;
  if (lk.scope !== 'project' || !name) return void setChatLook(session.id, { color: hex || null });
  if (!hex) return clearColor(name);
  colorAt = '#shead';
  colorWas.set(name, projCfg(name).color ?? null);
  previewColor(name, hex);
  setColor(name, hex).then(() => $('#lookPop').open && lkFill());
}

$('#lookPop').addEventListener('click', event => {
  const target = /** @type {HTMLElement} */ (event.target);
  const cell = target.closest('.lke');
  const swatch = target.closest('.lksw');
  const scope = target.closest('#lkSeg button');
  const tab = target.closest('#lkTabs button');
  const session = state.sessions.get(lk.id);

  if (!session) return;

  if (cell?.dataset.at) {
    $('#lkQ').value = '@';
    $('#lkQ').focus();
    return lkFill();
  }

  if (cell) return lkPick(cell);

  if (scope) {
    lk.scope = scope.dataset.scope === 'project' ? 'project' : 'chat';
    return lkColours(session);
  }

  if (swatch?.dataset.any) {
    const name = session.cwd ? colorKey(session.cwd) : null;

    return lk.scope === 'project' && name
      ? openColorPicker(swatch.getBoundingClientRect(), name)
      : openColorPicker(swatch.getBoundingClientRect(), null, session);
  }

  if (swatch) return lkColour(swatch.dataset.color);

  if (tab) {
    const section = /** @type {HTMLElement} */ (
      $('#lkGrid').querySelector(`section[data-group="${tab.dataset.group}"]`)
    );

    if (section) $('#lkGrid').scrollTop = section.offsetTop - $('#lkGrid').offsetTop;
  }
});

$('#lkNone').onclick = () => lkIcon($('#lkNone').getAttribute('aria-pressed') === 'true' ? null : '');

$('#lkTone').onclick = () => {
  prefs.skinTone = (lkTone() + 1) % LK_TONES.length;
  savePrefs();
  lkFill(true);
};

// More…: the Mac's Character Viewer, which types into the search, focused for it — the app asks the shell; a browser
// cannot, so it says the keys
$('#lkMore').onclick = () => {
  $('#lkQ').focus();

  if (inApp) post({ type: 'emoji' });
  else {
    $('#lkHint').textContent = '⌃⌘Space, or 🌐E, opens the Mac’s emoji here: the one you pick is its icon.';
    $('#lkHint').hidden = false;
  }
};

$('#lkQ').addEventListener('input', event => {
  const box = $('#lkQ');
  const typed = box.value.trim();
  const first = LK_GRAPHEME.segment(typed)[Symbol.iterator]().next().value?.segment || '';

  // an emoji typed, pasted or picked from the Mac's own, alone: its icon at once, the search as it was
  if (first && first === typed && LK_ONE.test(first) && !(/** @type {InputEvent} */ (event).isComposing)) {
    box.value = '';
    lkIcon(first);
  }

  const session = state.sessions.get(lk.id);

  if (session) {
    lkEmoji(session);
    lkPressed(session);
  }
});

$('#lookPop').addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    return lookClose();
  }

  if (event.target === $('#lkQ') && event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    const first = /** @type {HTMLElement} */ ($('#lkQ').value.trim() ? $('#lkGrid').querySelector('.lke') : null);

    if (first) lkPick(first);
    return;
  }

  const down = document.activeElement.matches('.lke.row') ? 1 : LK_COLS; // a person a row, nine emoji to one
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -down, ArrowDown: down }[event.key];

  if (!step) return;
  const cells = [...$('#lookPop').querySelectorAll('.lke')].filter(cell => !cell.closest('[hidden]'));
  const at = cells.indexOf(/** @type {HTMLElement} */ (document.activeElement));

  if (event.target === $('#lkQ')) {
    if (event.key !== 'ArrowDown' || !cells.length) return;
    event.preventDefault();
    return void (/** @type {HTMLElement} */ (cells[0]).focus());
  }

  if (at < 0) return;
  event.preventDefault();
  const next = /** @type {HTMLElement} */ (cells[at + step]);

  if (next) next.focus();
  else if (step < 0) $('#lkQ').focus();
});

document.addEventListener(
  'pointerdown',
  event => {
    const pop = $('#lookPop');

    if (pop.open && !event.composedPath().includes(pop)) {
      lookClose();
      lk.shut = performance.now();
    }
  },
  true,
);

// The header's mark: capture, before the header's own clicks
document.addEventListener(
  'click',
  event => {
    const sq = /** @type {HTMLElement} */ (event.target).closest?.('.sq.pick');
    const session = sq && state.sessions.get(sq.dataset.id);

    if (!session) return;
    event.stopPropagation();
    event.preventDefault();
    if (event.altKey) return lookLetGo(session, sq);
    if (performance.now() - lk.shut < 300 && lk.id === session.id) return; // that press closed it
    lookOpen(session, sq.getBoundingClientRect());
  },
  true,
);

// Settings' Icons from titles (round XXXIV's F5): the server's switch, every page's
function showAutoIcons() {
  $('#autoIcons').checked = !!state.autoIcons;
}

$('#autoIcons').addEventListener('change', async () => {
  const on = $('#autoIcons').checked;

  try {
    const result = await api('PUT', '/api/auto-icons', { on });

    state.autoIcons = result.on;
  } catch (error) {
    $('#autoIcons').checked = !on;
    note($('#autoIcons'), `Could not change it: ${error.message}`, true);
  }
});
