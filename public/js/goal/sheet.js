// ---- a goal's sheet (2026-12-29): the tab beside its main chat -----------------------------------------------------------
// The goal, its parts by whose move they are, what was decided, and what moved since you looked: kept by the board (the
// stream's `goals`), so the chat can be cleared and the sheet stands. A plan is read here first: untick a part, then Start,
// once. A box at its foot writes to the main chat or to a part. One element, moved into its half as the agents' tab is.
//   · It opens by itself for a plan you have not seen, and leaves the keys where they are.
//   · What moved since you looked is what the board noted between your last look and this one: a sheet left for ten
//     minutes is looked at anew (the server's lookedAt).
const GOAL_KEY = 'goal:sheet';
const GOAL_LOOK_MS = 4 * 60_000; // a look said again while the sheet is in sight
const GOAL_NEWS = 6; // what moved, the newest; the rest by a press

const gsh = {
  id: '', // the goal drawn
  bar: null,
  lookAt: 0,
  cut: new Map(), // goal id → the numbers of the parts you unticked
  words: new Map(), // `goal:…` → what you write to it
  open: new Set(), // the folds you opened, by their name
  all: false, // every move since you looked, not the newest alone
  busy: false,
};

/** The sheet put on show beside its chat. */
function goalOpen(session) {
  openXTab(session, GOAL_KEY);
}

/** A plan you have not seen, with its chat open: its sheet beside it, the keys left where they are. */
function goalUnseen(session) {
  const goal = session && goalHeld(session.id);

  if (!goal || !goalFresh.delete(goal.id)) return;
  const list = xTabs.get(session.id) || [];
  const keys = focusG;

  if (list.includes(GOAL_KEY)) setTab(session, GOAL_KEY);
  else {
    xTabs.set(session.id, [...list, GOAL_KEY]);
    openNewTab(session, GOAL_KEY);
  }

  focusG = keys;
  queueMicrotask(() => state.current === session.id && syncTerm(session));
}

// ---- what is on it -------------------------------------------------------------------------------------------------------
const glBtn = (act, words, { main = false, data = '', tip = '' } = {}) =>
  `<button type="button" class="btn${main ? ' main' : ''}" data-gl="${act}"${data}${tip ? ` title="${esc(tip)}"` : ''}>${esc(words)}</button>`;

const glTime = at => (at ? `<time data-at="${esc(at)}"></time>` : '');
const partNamed = (goal, num) => goal.parts.find(part => part.n === num)?.title || '';

/** A fold that stays as you left it, whatever is drawn anew around it. */
const glFold = (name, words, html, cls = '') =>
  `<details${cls ? ` class="${cls}"` : ''} data-fold="${name}"${gsh.open.has(name) ? ' open' : ''}><summary>${words}</summary>${html}</details>`;

function sinceHtml(goal) {
  if (!goal.moves.length) return '';
  const moves = goal.moves.toReversed();
  const shown = gsh.all ? moves : moves.slice(0, GOAL_NEWS);
  const more = moves.length - shown.length;

  return `<section class="glsince"><h3>Since you looked ${glTime(goal.since)}</h3><ul>${shown
    .map(move => `<li><span>${ticks(esc(move.said))}</span>${glTime(move.at)}</li>`)
    .join('')}</ul>${more ? glBtn('all', `${more} more`) : ''}</section>`;
}

/** The plan a Start is drawn for: pressed as another comes in, it begins neither. */
const planOf = goal => ` data-plan="${esc(goal.planAt)}"`;

/** The parts not started: read before anything runs. */
function planHtml(goal) {
  const parts = goal.parts.filter(part => part.move.k === 'plan');

  if (!parts.length) return '';
  const cut = gsh.cut.get(goal.id) || new Set();
  const left = parts.filter(part => !cut.has(part.n)).length;
  const more = goal.parts.some(part => !['plan', 'cut'].includes(part.move.k));

  const row = part => {
    const after = part.after.map(num => partNamed(goal, num));

    return `<li class="glp"><label><input type="checkbox" data-cut="${part.n}"${cut.has(part.n) ? '' : ' checked'}><b>${esc(part.title)}</b><span title="${esc(part.folder || '')}">${esc([part.folder && folderName(part.folder), after.length && `after ${after.join(', ')}`].filter(Boolean).join(' · '))}</span></label>${glFold(`brief ${part.n}`, 'What it is told', `<p>${ticks(esc(part.brief)).replaceAll('\n', '<br>')}</p>${part.doneWhen ? `<p><b>Done when</b> ${ticks(esc(part.doneWhen))}</p>` : ''}`)}</li>`;
  };

  return `<section class="glplan"><h3>${more ? 'More for the plan' : 'The plan'}</h3><ul>${parts.map(row).join('')}</ul><div class="glgo">${glBtn('start', left ? `Start ${left} ${left === 1 ? 'part' : 'parts'}` : 'Leave them all out', { main: true, data: planOf(goal) })}<span>${left ? `${goal.width === 1 ? 'One' : goal.width} at a time, each a chat of its own. To change the plan, say so in the chat.` : ''}</span></div></section>`;
}

/** @type {[string, string[]][]} */
const GOAL_SECTIONS = [
  ['Yours', ['ask', 'yours']],
  ['Claude’s', ['work']],
  ['Somebody else’s', ['others']],
  ['Waiting', ['wait']],
  ['Done', ['over']],
];

const GOAL_GLYPH = { ask: 'asking', yours: 'ready', work: 'working', others: 'watching', over: 'done' };
const REPORT_SAID = { done: 'Done', checked: 'Checked', assumed: 'Assumed', open: 'Open' };

/** What a part says of itself, the board's own word beside what it can see. */
function reportHtml({ n: num, report, move }) {
  if (!report) return '';

  const rows = Object.entries(REPORT_SAID)
    .filter(([key]) => !/^(?:nothing|none)\.?$/i.test(report[key]))
    .map(
      ([key, word]) =>
        `<dt>${word}</dt><dd>${ticks(esc(report[key]))}${key === 'checked' && move.seen ? ` <small>${/no PR/.test(move.seen) ? 'it says; the board has no PR to look at' : `the board sees ${esc(move.seen)}`}</small>` : ''}</dd>`,
    );

  if (!rows.length) return '';
  const list = `<dl class="glrep">${rows.join('')}</dl>`;

  return move.k === 'over' ? glFold(`report ${num}`, 'Its report', list, 'glold') : list;
}

function partHtml(goal, part) {
  const { move } = part;
  const chat = state.sessions.get(part.chat);
  const asks = move.k === 'ask' && !move.trust ? partAsks(part) : '';
  const data = ` data-n="${part.n}"`;
  const start = `${data}${planOf(goal)}`;

  const does = [
    move.trust && glBtn('open', 'Open it', { main: true, data, tip: 'Answered there: only its own screen has it' }),
    move.k === 'ask' && !move.trust && glBtn('answer', 'Answer', { main: true, data }),
    move.stopped && glBtn('on', 'Go on', { main: true, data, tip: 'Types “continue” into it' }),
    move.k === 'wait' && glBtn('now', 'Start now', { data: start, tip: 'Whatever it waits for' }),
    move.k === 'wait' && glBtn('cut', 'Leave out', { data }),
    move.k === 'yours' && !part.chat && glBtn('now', 'Try again', { data: start }),
    move.k === 'yours' &&
      part.chat &&
      !move.prs?.some(pr => pr.state === 'open' || pr.state === 'draft') &&
      glBtn('over', 'It is done', { data }),
    move.lost &&
      part.again &&
      glBtn('now', 'Start again', {
        data: start,
        tip: 'A new chat on the same brief; this one stays, a card of its own',
      }),
    move.lost && glBtn('cut', 'Leave out', { data }),
    !part.told && glBtn('told', 'Tell it', { data, tip: 'Types the goal and what was decided into it' }),
  ].filter(Boolean);

  const prs = (move.prs || []).map(pr => chat && prLink(chat, chat.prs.find(one => one.url === pr.url) || pr)).join('');

  const name = part.chat
    ? `<button type="button" class="glname" data-gl="open"${data} title="Open it here, over the sheet">${esc(part.title)}</button>`
    : `<span class="glname">${esc(part.title)}</span>`;

  return `<li class="glpart${does.length > 2 ? ' many' : ''}" data-k="${move.k}"><i class="gpst" data-rank="${GOAL_GLYPH[move.k] || 'idle'}"></i><div><p class="gltop">${name}<span class="glsaid">${esc(move.said)}</span>${prs}<span class="grow"></span>${move.k === 'over' ? '' : glTime(move.at)}</p>${asks ? `<p class="glq">${ticks(esc(asks))}</p>` : ''}${reportHtml(part)}</div>${does.length ? `<span class="gldo">${does.join('')}</span>` : ''}</li>`;
}

function sectionHtml(goal, title, kinds) {
  const parts = goal.parts.filter(part => kinds.includes(part.move.k));

  if (!parts.length) return '';
  parts.sort((left, right) => kinds.indexOf(left.move.k) - kinds.indexOf(right.move.k) || left.n - right.n);
  return `<section class="glsec"><h3>${title} <span>${parts.length}</span></h3><ul>${parts.map(part => partHtml(goal, part)).join('')}</ul></section>`;
}

function decidedHtml(goal) {
  if (!goal.decisions.length) return '';

  const row = one => {
    const late = one.notTold.map(num => partNamed(goal, num));
    const where = one.by ? `in ${partNamed(goal, one.by)}` : '';
    const data = ` data-d="${one.n}"`;

    return `<li value="${one.n}"><p>${ticks(esc(one.text))}</p>${one.was ? `<p class="glwas">before: ${ticks(esc(one.was.text))}</p>` : ''}<p class="glmeta">${one.said ? `<button type="button" class="glsaidby" data-gl="said"${data} title="Your words, where you said them">“${esc(one.said)}”</button>` : ''}<span>${esc(where)}</span>${glTime(one.at)}<button type="button" class="gllink" data-gl="change"${data}>Change…</button></p>${late.length ? `<p class="gllate"><span>${esc(late.join(' and '))} began before this</span>${glBtn('tell', late.length === 1 ? 'Tell it' : late.length === 2 ? 'Tell both' : `Tell all ${late.length}`, { data })}</p>` : ''}</li>`;
  };

  return `<section class="gldec"><h3>Decided</h3><ol>${goal.decisions.map(row).join('')}</ol></section>`;
}

/** Whom you write to, and what. */
function toHtml(goal) {
  const picked = Number(goalField('goal:to')); // over since you picked it: it still hears what you write to it
  const parts = goal.parts.filter(part => part.chat && (part.move.k !== 'over' || part.n === picked));

  return `<form class="glto"><label>To <select data-f="goal:to" aria-label="Who hears it"><option value="0">the main chat</option>${parts.map(part => `<option value="${part.n}">${esc(part.title)}</option>`).join('')}</select></label><textarea rows="1" data-f="goal:words" placeholder="Your words, as if typed there" aria-label="What you want to say"></textarea><button type="submit" class="btn">Send</button></form>`;
}

/** A box's words, for lgKids. */
const goalField = (key, value) => {
  const id = `${gsh.id} ${key}`;

  if (value !== undefined) gsh.words.set(id, value);
  return gsh.words.get(id) ?? (key === 'goal:to' ? '0' : '');
};

/** What a goal with no parts waits for: its Claude, while that is at work, else your word. */
const goalNone = goal =>
  state.sessions.get(goal.chat)?.status === 'working'
    ? 'Claude is at work in the chat; its plan comes here for you to read.'
    : 'Say in the chat how you would split it.';

// till real goals have gone from their plan to merged parts (2026-12-31)
const GOAL_TRIAL = '<span title="Goals are on trial: look at what each part did">experimental</span>';

function goalDraw(goal) {
  const box = $('#goalv');
  const other = gsh.id !== goal.id;

  gsh.id = goal.id;

  if (other) {
    gsh.all = false;
    gsh.open.clear();
  }

  const parts = goalParts(goal);
  const work = parts.filter(part => part.move.k === 'work').length;
  const repos = goalRepos(goal);

  gsh.bar.set({
    sub: [GOAL_TRIAL, work && `${work} at work`, repos > 1 && `${repos} repos`, goal.hold && esc(goal.hold)].filter(
      Boolean,
    ),
    more: () => goalRows(goal),
  });

  const html = [
    ['score', goalScore(goal)],
    ['since', sinceHtml(goal)],
    ['plan', planHtml(goal)],
    ...GOAL_SECTIONS.map(([title, kinds]) => [title, sectionHtml(goal, title, kinds)]),
    ['none', parts.length ? '' : `<p class="glnone">No parts yet. ${goalNone(goal)}</p>`],
    ['decided', decidedHtml(goal)],
  ];

  const body = /** @type {HTMLElement} */ (box.querySelector('.glbody'));

  lgKids(
    body,
    html.filter(([, markup]) => markup).map(([key, markup]) => ({ key, html: markup })),
    goalField,
  );

  lgKids(/** @type {HTMLElement} */ (box.querySelector('.glfoot')), [{ key: 'to', html: toHtml(goal) }], goalField);
  fillAges(box);
}

/** The ··· of its bar. */
function goalRows(goal) {
  const session = state.sessions.get(goal.chat);

  return [
    { head: 'At work at once' },
    ...[1, 2, 3, 4].map(width => ({
      t: width === 1 ? 'One part' : `${width} parts`,
      on: goal.width === width,
      fn: () => void goalDo(goal, 'width', { width }),
    })),
    { hr: true },
    {
      t: 'Clear the main chat',
      sub: 'it goes on from this sheet, its past left behind',
      off: !session || !claudeTm(session) || asking(session) || session.status === 'working',
      fn: () => void goalDo(goal, 'say', { n: 0, text: '/clear' }),
    },
    {
      t: 'End the goal…',
      sub: 'its parts are chats of their own again',
      warn: true,
      fn: () => goalEnds(goal),
    },
  ];
}

/** The end of a goal asked once more, where the menu was. */
function goalEnds(goal) {
  const [left, top] = $('#ctxm')._at;

  ctxShow(
    [
      { info: 'The sheet goes. Every chat stays, and nothing more starts by itself.' },
      { t: 'End it', warn: true, fn: () => void goalDo(goal, 'over') },
      { t: 'Keep it', fn: () => {} },
    ],
    left,
    top,
    'goal',
  );
}

// ---- where it stands -------------------------------------------------------------------------------------------------------
/** The board told that you look, now and as long as you do. */
function goalLook(goal) {
  if (Date.now() - gsh.lookAt < GOAL_LOOK_MS || document.visibilityState !== 'visible') return;
  gsh.lookAt = Date.now();
  api('POST', `/api/goal/${goal.id}/look`).catch(() => (gsh.lookAt = 0)); // said again with the next draw
}

function goalPlace(session, place) {
  const box = $('#goalv');
  const half = session ? place.indexOf(GOAL_KEY) : -1;
  const goal = half < 0 ? null : goalHeld(session.id);

  goalUnseen(session);
  if (session) goalSeen();

  if (half < 0) {
    box.hidden = true;
    return;
  }

  if (!box.firstElementChild) {
    box.innerHTML = '<div class="glbar"></div><div class="glbody"></div><div class="glfoot"></div>';
    gsh.bar = tabBar(box.querySelector('.glbar'), {}, 'goal');
  }

  const host = $(GEL[half].body);

  if (box.parentElement !== host) {
    const body = box.querySelector('.glbody');
    const top = body.scrollTop;

    host.insertBefore(box, host.firstChild);
    body.scrollTop = top;
  }

  if (box.hidden) gsh.lookAt = 0;
  box.hidden = false;
  box.classList.toggle('none', !goal);

  if (!goal) {
    return lgKids(box.querySelector('.glbody'), [
      { key: 'gone', html: '<p class="glnone">This chat holds no goal now.</p>' },
    ]);
  }

  goalLook(goal);
  goalDraw(goal);
}

tabKind({
  prefix: 'goal:',
  id: 'goal',
  label: session => {
    const goal = goalHeld(session.id);
    const won = !!goal && goalWon(goal);
    const all = goal ? goalParts(goal).length : 0;

    return {
      ...{ t: 'Goal', tip: goal?.aim || 'The goal this chat held', icon: goalFlag('ic st glflag') },
      ...{ count: won ? 'Reached' : all ? `${goalDone(goal)}/${all}` : '', cls: won ? 'glwon' : '' },
      close: 'Close the sheet: the goal goes on',
    };
  },
  place: goalPlace,
  close: () => {},
  plus: session => (goalHeld(session.id) ? [{ t: 'Its goal', ic: GOAL_ICON, fn: () => goalOpen(session) }] : []),
});

setInterval(() => {
  const goal = !$('#goalv').hidden && state.goals.find(one => one.id === gsh.id);

  if (goal) goalLook(goal);
}, 60_000);

// ---- your presses ----------------------------------------------------------------------------------------------------------
/** A decision's words where you said them. */
function goalSaidAt(one) {
  every.word = one.said.replace(/…$/, '').split(' ').slice(0, 8).join(' ');
  void everyGo(one.chat, one.saidAt || one.at);
}

const GOAL_PRESS = {
  all: () => {
    gsh.all = true;
    syncTerm(state.sessions.get(state.current));
  },
  start: async (goal, button) => {
    if (gsh.busy) return;
    gsh.busy = true;
    button.setAttribute('aria-disabled', 'true');
    const body = { cut: [...(gsh.cut.get(goal.id) || [])], planAt: button.dataset.plan };

    if (await goalDo(goal, 'start', body, button)) gsh.cut.delete(goal.id);
    button.removeAttribute('aria-disabled');
    gsh.busy = false;
  },
  open: (goal, button) => partOpen(goal, Number(button.dataset.n)),
  answer: (goal, button) => partAnswer(goal, Number(button.dataset.n)),
  now: (goal, button) =>
    goalDo(goal, 'part', { n: Number(button.dataset.n), does: 'start', planAt: button.dataset.plan }, button),
  cut: (goal, button) => goalDo(goal, 'part', { n: Number(button.dataset.n), does: 'cut' }, button),
  on: (goal, button) => goalDo(goal, 'say', { n: Number(button.dataset.n), text: 'continue' }, button),
  over: (goal, button) => goalDo(goal, 'part', { n: Number(button.dataset.n), does: 'over' }, button),
  told: (goal, button) => goalDo(goal, 'part', { n: Number(button.dataset.n), does: 'tell' }, button),
  tell: (goal, button) => goalDo(goal, 'tell', { decision: Number(button.dataset.d) }, button),
  said: (goal, button) => goalSaidAt(goal.decisions.find(one => one.n === Number(button.dataset.d))),
  change: (goal, button) => {
    const words = /** @type {HTMLTextAreaElement} */ ($('#goalv textarea'));

    goalField('goal:to', '0');
    /** @type {HTMLSelectElement} */ ($('#goalv select')).value = '0';
    words.value = `Instead of decision ${button.dataset.d}: `;
    goalField('goal:words', words.value);
    words.focus();
  },
};

$('#goalv').addEventListener('click', event => {
  const button = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-gl]'));
  const goal = state.goals.find(one => one.id === gsh.id);

  if (button && goal && Object.hasOwn(GOAL_PRESS, button.dataset.gl)) void GOAL_PRESS[button.dataset.gl](goal, button);
});

$('#goalv').addEventListener('change', event => {
  const { cut } = event.target.dataset;
  const goal = state.goals.find(one => one.id === gsh.id);

  if (!cut || !goal) return;
  const left = gsh.cut.get(goal.id) || new Set();

  if (event.target.checked) left.delete(Number(cut));
  else left.add(Number(cut));
  gsh.cut.set(goal.id, left);
  goalDraw(goal);
});

$('#goalv').addEventListener(
  'toggle',
  event => {
    const { fold } = event.target.dataset;

    if (fold) gsh.open[event.target.open ? 'add' : 'delete'](fold);
  },
  true,
);

$('#goalv').addEventListener('input', event => {
  if (event.target.dataset.f) goalField(event.target.dataset.f, event.target.value);
});

$('#goalv').addEventListener('keydown', event => {
  if (!event.target.matches('.glto textarea') || event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  event.target.form.requestSubmit();
});

$('#goalv').addEventListener('submit', async event => {
  event.preventDefault();
  const goal = state.goals.find(one => one.id === gsh.id);
  const text = goalField('goal:words').trim();
  const num = Number(goalField('goal:to'));
  const button = event.target.querySelector('button');

  if (!goal || !text || gsh.busy) return;
  gsh.busy = true;
  button.disabled = true;

  if (await goalDo(goal, 'say', { n: num, text }, button)) {
    goalField('goal:words', '');
    const box = /** @type {HTMLTextAreaElement} */ ($('#goalv textarea'));

    if (box.value.trim() === text) box.value = '';
    note(button, `Sent to ${num ? partNamed(goal, num) : 'the main chat'}`);
  }

  button.disabled = false;
  gsh.busy = false;
});
