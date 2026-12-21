// ---- PRs, a place (2026-12-14) — every PR of yours on this Mac, where the chats are listed, by what each needs -----
// A chat's properties list its own PRs by step; with a dozen chats, which PR on the Mac waits on you was a walk through
// every one of them. This is that list for all of them at once: the PRs the chats hold, each once — on its home chat
// (the server's ties) —, those you wrote, reviewed or are asked to review (`pr.step.yours`), in lanes one a step:
// Reply, Fix, Review, Merge, Waiting, then Drafts and the ones merged or closed in the last day, folded. A stack is
// one block, in the lane of its lowest layer with work for you (gpUnits, the properties' own). A row is its PR's link —
// a click opens its home chat with the PR on a tab beside it (the links' one handler, rounds.js) — with the
// properties' badges and its home chat as a button: that chat, opened, the PRs staying where they are. Only the list
// gives its place: the chat's column stays the chat's, so no pane moves (Skills and Loops take both). It is on the
// rail while a chat holds an open PR of yours. State is `pp` (list.js);
// whatever brings the chats back — a filter, a project, a view, another place (placeShut) — leaves it.
const PP_LANES = ['reply', 'fix', 'review', 'merge', 'wait', 'draft', 'done'];
const PP_SAY = { ...STEP_SAY, draft: 'Drafts', done: 'Done' };
const PP_DAY_MS = 86_400_000; // how long one merged or closed stays listed: a day, as its square stays on a card

const prsOn = () => pp.on;

/** Whether a PR is one of yours to see here: written, reviewed or asked of you — before GitHub has said, one with a turn. */
const ppYours = pr => (pr.step ? !!pr.step.yours : !!pr.turn);

/** Whether the rail shows the place: a chat holds an open PR of yours. */
const ppAny = () =>
  [...state.sessions.values()].some(
    session => visible(session) && (session.prs || []).some(pr => ['open', 'draft'].includes(pr.state) && ppYours(pr)),
  );

/** What a PR is found by beside its name: who is on it, and its home chat. */
const ppSaid = pr => [
  ...(pr.people || []).flatMap(person => [person.login, person.name]),
  state.sessions.get(pr.chatId)?.title,
];

/** The PRs listed, each once, on its home chat: yours, open — or done within the day. */
function ppPrs(now = Date.now()) {
  return allPrs().filter(pr => {
    if (!ppYours(pr) || !stepK(pr)) return false;

    return stepK(pr) !== 'done' || now - (Date.parse(pr.updated) || 0) < PP_DAY_MS;
  });
}

/**
 * …as lanes: `[step, units]`, a unit a stack or a loose PR (gpUnits); the done each on its own.
 * @returns {[string, { prs: any[], lead: any, step: string }[]][]}
 */
function ppLanes() {
  const prs = ppPrs().filter(pr => narrowed('prs', pr.label, pr.title, ppSaid(pr))); // ⌘F's word (2026-12-21, find/narrow.js)
  const open = prs.filter(pr => stepK(pr) !== 'done').sort(byStep);

  const units = [
    ...gpUnits(open),
    ...prs
      .filter(pr => stepK(pr) === 'done')
      .sort((left, right) => String(right.updated || '').localeCompare(String(left.updated || '')))
      .map(pr => ({ prs: [pr], lead: pr, step: 'done' })),
  ];

  return PP_LANES.map(kind => /** @type {[string, any[]]} */ ([kind, units.filter(unit => unit.step === kind)]));
}

const ppFolded = kind => !narrowing('prs') && (prefs.ppFold?.[kind] ?? (kind === 'draft' || kind === 'done'));

/** A PR's home chat as a button: its colour, its icon, its title. */
function ppHome(id) {
  const chat = state.sessions.get(id);

  return chat
    ? `<button type="button" class="pphome" data-chat="${esc(id)}" style="${repoStyle(chatColor(chat))}" title="${esc(`${[projSaid(chat), chat.title].filter(Boolean).join(' · ')} — the chat this PR lives on: open it`)}"><i></i>${chatIcon(chat)}<span>${ticks(esc(chat.title))}</span></button>`
    : '';
}

/** A PR's row: its link — the square in its step's colour, repo#n, its title —, its badges, its home chat. */
const ppRow = (pr, unit, shared) =>
  `<div class="pprow${unit.prs.length > 1 ? ` lay${pr === unit.lead ? ' now' : ''}` : ''}" data-url="${esc(pr.url)}" data-step="${stepK(pr)}"><a class="plnk ppa" href="${esc(pr.url)}" data-url="${esc(pr.url)}" data-sid="${esc(pr.chatId)}" target="_blank" rel="noopener" title="${esc(`${pr.label}${pr.title ? ` — ${pr.title}` : ''}\n${STEP_SAY[stepK(pr)]}${stepWhy(pr) ? `: ${stepWhy(pr)}` : ''}\nclick: its chat, and the PR on a tab beside it · right-click: more`)}"><i class="gpsq" data-state="${esc(pr.state || '')}" data-step="${stepK(pr)}"></i><b>${esc(pr.label || '')}</b><span class="ppt">${pr.title ? esc(pr.title) : 'its title on its way from GitHub…'}</span></a>${shared ? '' : ppHome(pr.chatId)}<span class="gpb">${prBadges(pr, unit.prs)}</span></div>`;

/** A unit: a loose PR's row, or a stack's block — its repo and how many are open, its home chat where every layer
 *  shares one, then its layers, base first. */
function ppUnit(unit) {
  if (unit.prs.length === 1) return ppRow(unit.prs[0], unit, false);

  const shared = new Set(unit.prs.map(pr => pr.chatId)).size === 1;
  const open = unit.prs.filter(pr => stepK(pr) !== 'done').length;

  return `<div class="ppstk" data-step="${unit.step}"><div class="ppstkh"><span><b>${esc(`${prRepo(unit.prs[0]).split('/')[1] || 'A'} stack`)}</b> · ${open} open</span>${shared ? ppHome(unit.prs[0].chatId) : ''}</div>${unit.prs.map(pr => ppRow(pr, unit, shared)).join('')}</div>`;
}

function ppHtml() {
  const lanes = ppLanes().filter(([, units]) => units.length);

  if (!lanes.length && narrowing('prs')) {
    return '<p class="ppnone">No PR matches: by its title, number, repository, people or chat.</p>';
  }

  if (!lanes.length) {
    return '<p class="ppnone">No PR of yours on a chat. One a chat opens, pushes to or reviews is listed here, by what it needs.</p>';
  }

  return lanes
    .map(([kind, units]) => {
      const folded = ppFolded(kind);

      return `<section class="pplane${folded ? ' folded' : ''}" data-lane="${kind}" aria-label="${esc(`${PP_SAY[kind]}: ${units.length}`)}"><button type="button" class="pplh" data-fold="${kind}" aria-expanded="${!folded}" title="${esc(`${STEP_MEANS[kind]} — click to ${folded ? 'list them' : 'fold them away'}`)}"><span class="chev" aria-hidden="true">›</span><b class="stg" data-step="${kind}">${stepIcon(kind)}${PP_SAY[kind]}</b><i>${units.length}</i>${kind === 'done' ? '<small>in the last day</small>' : ''}</button>${folded ? '' : units.map(ppUnit).join('')}</section>`;
    })
    .join('');
}

/** How many it lists: PRs, the folded lanes' too. */
const ppCount = () => ppPrs().length;

function ppDraw() {
  if (!pp.on) return;
  setHtml($('#prsl'), ppHtml());
  findDrawn('prs');
}

function ppOpen() {
  if (pp.on) return;
  placeShut('prs'); // one place at a time
  showList(true); // the list's column in sight
  pp.on = true;
  $('#sessions').classList.add('prs');
  $('#prsl').hidden = false;
  emit('place:changed');
  ppDraw();
}

function ppClose() {
  if (!pp.on) return;
  pp.on = false;
  $('#sessions').classList.remove('prs');
  $('#prsl').hidden = true;
  emit('place:changed');
}

/** The PRs, or back to the chats. */
function prsToggle() {
  if (pp.on) ppClose();
  else ppOpen();

  return true;
}

$('#prsl').addEventListener('click', event => {
  const target = /** @type {Element} */ (event.target);
  const fold = /** @type {HTMLElement} */ (target.closest('.pplh[data-fold]'));

  if (fold) {
    prefs.ppFold = { ...prefs.ppFold, [fold.dataset.fold]: !ppFolded(fold.dataset.fold) };
    savePrefs();
    return ppDraw();
  }

  const chat = /** @type {HTMLElement} */ (target.closest('.pphome[data-chat]'));

  if (chat) openSession(chat.dataset.chat, { locate: true });
});

// the board drawn again: the PRs with it
hear('board:drawn', ppDraw);

place({
  id: 'prs',
  area: 'list',
  on: prsOn,
  shut: ppClose,
  shown: ppAny, // on the rail while a chat holds an open PR of yours, or while it is where you are
  bar: () => ({ title: 'Pull requests', count: ppCount(), key: '⌥⌘Y' }),
  find: PRS_FIND,
  rail: {
    tip: 'PRs — every PR of yours on this Mac, by what it needs · ⌥⌘Y',
    icon: '<circle cx="4.500" cy="3.750" r="1.750"/><circle cx="4.500" cy="12.250" r="1.750"/><circle cx="11.500" cy="12.250" r="1.750"/><path d="M4.500 5.500v5M11.500 10.500V7a2 2 0 0 0-2-2H7.500M9 3.200 7.300 5 9 6.800"/>',
    code: 'KeyY',
    mods: 'altcmd',
  },
});
