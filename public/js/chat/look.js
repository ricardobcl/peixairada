// ---- a chat's icon and colour (2026-12-11, round XXXIV) ----------------------------------------------------------
// One popover, #lookPop, from the header's mark (the chat's icon on its colour, a plain square until it has one), a
// card's right-click menu or ⌥⌘L's Icon… and Colour…. On top whose colour — This chat, or All of its project, on This
// chat each time it opens —, Claude Code's eight colours (LOOK_COLORS), ⌀ to let go and ＋ for any (the Mac's panel).
// Below, every emoji (vendor/emoji-*.json, fetched the first time), the cursor in its search: ⏎ takes the first found,
// an emoji typed or pasted there — the Mac's own picker types into it — is taken at once. With no search, the ones its
// title's words call for (GET …/look), the recent ones, then every group. No icon, one skin tone kept, and More… (the
// Mac's Character Viewer, in the app). A pick lands at once and the popover stays; a click outside or Esc closes it.
// A chat's look is the board's (PUT /api/sessions/:id/look, the state file), never the transcript's.

/** The header's mark: its icon, or a quiet square in its colour; a click opens the popover, ⌥-click lets the colour go. */
const lookSq = session => {
  const icon = iconOf(session);
  const say = `${icon ? `Its icon, ${icon}, and colour` : 'An icon or a colour for this chat'} — ⌥-click lets its colour go`;

  return `<button type="button" class="sq pick${icon ? ' lk' : ''}" data-id="${esc(session.id)}"${session.cwd ? ` data-name="${esc(colorKey(session.cwd))}"` : ''} aria-haspopup="dialog" aria-label="${esc(say)}" title="${esc(say)}">${icon ? esc(icon) : ''}</button>`;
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

async function setChatLook(id, patch, anchor = null) {
  const shown = { ...lookHeld.get(id), ...patch };

  if (patch.icon === null) delete shown.icon; // let go: none held, not a held '' from a moment ago
  lookHeld.set(id, shown);
  lookDraw();
  const held = shown;

  try {
    const look = await api('PUT', `/api/sessions/${id}/look`, patch);
    const session = state.sessions.get(id);

    if (session) {
      Object.assign(session, { color: look.color, icon: look.icon, iconFrom: look.iconFrom, title: look.title });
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
};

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
      `<button type="button" class="lksw" data-color="${hex}" style="--s:${skinColor(hex)}" aria-pressed="${on === hex}" aria-label="${word}" title="${word}"></button>`,
  );

  setHtml(
    $('#lkSw'),
    `<button type="button" class="lksw none" data-color="" aria-pressed="${!on}" aria-label="${esc(none)}" title="${esc(none)}"></button>${swatches.join('')}<button type="button" class="lksw any${other ? ' own' : ''}" data-any="1"${other ? ` style="--s:${skinColor(on)}"` : ''} aria-pressed="${other}" aria-label="Any colour…" title="Any colour — the colour panel"></button>`,
  );
}

/** The emoji under the search: its title's, the recent ones and every group — or what the search finds. */
function lkEmoji(session, again = false) {
  const query = $('#lkQ').value.trim();
  const tone = lkTone();

  $('#lkTabs').hidden = !!query || !lk.data;
  $('#lkTop').hidden = !!query;

  if (!query) {
    const worn = [...state.sessions.values()]
      .filter(chat => chat.id !== session.id && ['own', 'title'].includes(chat.iconFrom))
      .map(iconOf);

    const recent = [...new Set([...lkRecent(), ...worn])].filter(Boolean).slice(0, LK_COLS);
    const hints = lk.hints.map(ch => lkToned(ch, tone));

    setHtml(
      $('#lkTop'),
      `${hints.length ? `<div class="lkl">For this title</div><div class="lkcells">${hints.map(ch => lkCell(ch)).join('')}</div>` : ''}${recent.length ? `<div class="lkl">Recent</div><div class="lkcells">${recent.map(ch => lkCell(ch)).join('')}</div>` : ''}`,
    );
  }

  if (!lk.data) {
    setHtml($('#lkGrid'), '<p class="lknone">Loading every emoji…</p>');
    return;
  }

  if (query) {
    const found = lkFind(query);

    setHtml(
      $('#lkGrid'),
      found.length
        ? `<div class="lkcells">${found
            .slice(0, 360)
            .map(row => lkCell(row.tone ? lkToned(row.ch, tone) : row.ch, row.name))
            .join('')}</div>`
        : `<p class="lknone">No emoji called “${esc(query)}” — type or paste one, or More…</p>`,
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

function lkIcon(icon) {
  const session = state.sessions.get(lk.id);

  if (!session) return;

  if (icon) {
    prefs.iconRecent = [icon, ...lkRecent().filter(other => other !== icon)].slice(0, 24);
    savePrefs();
  }

  setChatLook(session.id, { icon });
}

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
  if (cell) return lkIcon(cell.dataset.icon);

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

    if (first) lkIcon(first.dataset.icon);
    return;
  }

  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -LK_COLS, ArrowDown: LK_COLS }[event.key];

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
