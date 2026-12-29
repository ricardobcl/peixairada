// ---- a part over its goal's sheet (2026-12-29) ---------------------------------------------------------------------------
// A part's own chat, opened beside the main one without leaving it: its live drawer on a tab of the sheet's pane, under a
// bar whose first button is the way back. One at a time, the next in its place. A part whose Claude has ended shows its
// last words instead, and what brings it back. Its question stands at the main chat's foot too (goal/foot.js).
const isPartTab = key => /^part:\d+$/.test(key || '');
const gpt = { bar: null, sid: '', words: new Map(), starting: '' };

/** The part a tab of a chat's is, and its chat. */
function partOfTab(session, key) {
  const goal = isPartTab(key) && goalHeld(session?.id);
  const part = goal && goal.parts.find(one => one.n === Number(key.slice(5)));

  return part?.chat ? { goal, part, chat: state.sessions.get(part.chat) || null } : null;
}

/** …and its live drawer, for the half that shows it (syncTerm). */
function partTerm(session, key) {
  const chat = partOfTab(session, key)?.chat;

  return chat && termLive(chat) ? chat.terminal : null;
}

function partOpen(goal, num) {
  const session = state.sessions.get(goal.chat);
  const key = `part:${num}`;

  if (!session) return;
  const list = xTabs.get(session.id) || [];
  const was = list.find(isPartTab);

  if (was && was !== key) {
    // the next in its place
    const half = homeOf(session, was);

    xTabs.set(
      session.id,
      list.map(one => (one === was ? key : one)),
    );

    if (isSplit(session)) homes.get(session.id)?.set(key, half);
    homes.get(session.id)?.delete(was);
  }

  openXTab(session, key);
}

/** Back to the sheet: the part's tab shut, the part as it was. */
function partBack(session, key) {
  closeTab(session, key);
  goalOpen(session);
}

/** A part's question, answered in the sitting: every one it has, its reply over it. */
function partAnswer(goal, num) {
  const part = goal.parts.find(one => one.n === num);

  sit.left.delete(`chat:${part?.chat}`); // put off before: asked for now
  sitOpen(`chat:${part?.chat}`);
}

/** Its last words, whole, once. */
async function partWords(chat) {
  const key = `${chat.id}:${chat.lastReplyAt}`;

  if (gpt.words.has(key) || !chat.lastReplyAt) return;
  gpt.words.set(key, '');

  try {
    gpt.words.set(key, (await api('GET', `/api/sessions/${chat.id}/reply`)).text);
  } catch {
    gpt.words.delete(key); // asked again with the next draw
    return;
  }

  const session = state.sessions.get(state.current);

  if (session) syncTerm(session);
}

/** Its Claude again, in a drawer here. */
async function partResume(chat, button) {
  if (gpt.starting === chat.id) return;
  gpt.starting = chat.id;

  try {
    await api('POST', `/api/sessions/${chat.id}/terminal`, {});
  } catch (error) {
    note(button, sentence(error.message), true);
  }

  gpt.starting = '';
}

function partPlace(session, place) {
  const box = $('#goalp');
  const half = session ? place.findIndex(isPartTab) : -1;
  const at = half < 0 ? null : partOfTab(session, place[half]);

  if (half < 0) {
    box.hidden = true;
    return;
  }

  if (!box.firstElementChild) {
    box.innerHTML = '<div class="glbar"></div><div class="glended"></div>';
    gpt.bar = tabBar(box.querySelector('.glbar'), {}, 'part');
  }

  const host = $(GEL[half].body);

  if (box.parentElement !== host) host.insertBefore(box, host.firstChild);
  box.hidden = false;
  const chat = at?.chat;
  const live = !!chat && termLive(chat);

  gpt.sid = chat?.id || '';
  box.classList.toggle('live', live);

  gpt.bar.set({
    lead: [
      {
        id: 'sheet',
        t: '‹ The sheet',
        tip: 'Back to the goal; the part goes on',
        fn: () => partBack(session, place[half]),
      },
    ],
    sub: at ? [esc(at.part.move.said), ...(at.part.tree ? [esc(at.part.tree)] : [])] : [],
    items: chat
      ? [
          {
            id: 'alone',
            t: 'Open it alone',
            tip: 'The whole chat: its changes, its PRs, its tabs',
            fn: () => openSession(chat.id),
          },
        ]
      : [],
  });

  if (live) return;
  if (chat) void partWords(chat);
  const words = chat && gpt.words.get(`${chat.id}:${chat.lastReplyAt}`);

  setHtml(
    box.querySelector('.glended'),
    chat
      ? `<p class="glnone">${chat.alive ? `Its Claude runs ${esc(runsSaid(chat))}.` : 'Its Claude has ended.'} ${chat.alive ? '' : `<button type="button" class="btn" data-gp="resume">Go on here</button>`}</p>${words ? `<div class="text">${md(words, chat.cwd).html}</div>` : ''}`
      : '<p class="glnone">Its chat is no longer on the board.</p>',
  );
}

/** From a part's own chat to its goal: the main chat, this one over its sheet. */
async function goalOfPart(session) {
  const at = goalsIn.get(session.id);
  const main = at && state.sessions.get(at.goal.chat);

  if (!main) return;
  await openSession(main.id, { locate: true });
  if (state.current === main.id) partOpen(at.goal, at.part.n);
}

tabKind({
  prefix: 'part:',
  id: 'part',
  label: (session, key) => {
    const at = partOfTab(session, key);

    return {
      t: at?.part.title || 'A part',
      tip: at ? `${at.part.title}: ${at.part.move.said}` : '',
      icon: `<i class="gpst" data-rank="${GOAL_GLYPH[at?.part.move.k] || 'idle'}"></i>`,
      close: 'Back to the sheet: the part goes on',
    };
  },
  place: partPlace,
  close: () => {},
  plus: () => [],
});

$('#goalp').addEventListener('click', event => {
  const button = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-gp="resume"]'));
  const chat = button && state.sessions.get(gpt.sid);

  if (chat) void partResume(chat, button);
});
