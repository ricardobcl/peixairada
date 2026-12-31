function showHome() {
  if (state.current) return;
  if (!$('#log .home')) $('#log').innerHTML = '<div class="home" id="home"></div>';
  drawHome();
  loadDay();

  if (!home.timer) {
    home.timer = setInterval(() => {
      if (!state.current && $('#home')) loadDay();
      else {
        clearInterval(home.timer);
        home.timer = 0;
      }
    }, 60_000);
  }
}

async function loadDay() {
  if (home.asking) return;
  home.asking = true;

  try {
    home.day = await api('GET', `/api/today?since=${new Date().setHours(0, 0, 0, 0)}`);
  } catch {
    // the server away: home draws the day as last read, asked again on its next look
  } finally {
    home.asking = false;
  }

  drawHome();
}

const homeSoon = (fetch = false) => {
  if (state.current || !$('#home')) return;
  if (fetch) loadDay();

  if (!home.soon) {
    home.soon = setTimeout(() => {
      home.soon = 0;
      drawHome();
    }, 300);
  }
};

function hotHome() {
  placeShut(null, 'main');
  home.chats = false;
  const session = openChat();

  // a new chat with no session yet too: its row on the list is the way back (list/unborn.js)
  if (state.current || curTerm().id) {
    leaveChat();
    home.left = session && { id: session.id, away: putAway(session) };
    if (!session) renderBoardSoon(); // the row, no longer lit
  } else {
    showHome();
    drawSides(); // Home lit again, if Chats was
  }

  focusBoard();
}

const putAway = session => !!session.done || asleep(session);

/** The rail's Chats at home: the chat Home was asked for from, open again — not one ticked, snoozed or deleted since,
 *  nor in Space, whose nodes are the chats. */
function homeBack() {
  const session = !state.current && !prefs.space && home.left && state.sessions.get(home.left.id);

  if (!session || session.removed || noneLeft(session) || (putAway(session) && !home.left.away)) return;
  openSession(session.id);
}

// What wants you, by reason, as home lists it (wantsWhy, the core's: one meaning with the Dock's badge).
const HOME_KINDS = [
  ['ask', 'Asking you'],
  ['words', 'Ended on a question'],
  ['loop', 'From your loops'],
  ['move', 'PRs that need you'],
  ['reply', 'New replies'],
  ['back', 'Back'],
];

const HOME_WORK_MAX = 8;
const HOME_OUT_MS = 15 * 60_000; // how long *while you were out* stays said

// what the registry alone says of one: a dialog's words are never in the transcript, or come with their answer
const ASK_WAITS = { 'permission prompt': 'Wants your permission', 'input needed': 'Has a question for you' };

/** What a chat asks, in words (2026-12-12): its question, else the tool's ask, else what Claude Code says it waits on.
 *  Home's rows and the status bar's list of the chats asking (2026-12-14). */
function askWords(session) {
  const ask = session.ask || {};

  return ask.tool === 'ExitPlanMode'
    ? 'Wants its plan approved'
    : ask.tool === 'PermissionRequest'
      ? `Wants permission${ask.text ? `: ${ask.text}` : ''}`
      : ask.text || ASK_WAITS[ask.waitingFor] || ask.waitingFor || 'A question';
}

/** The question itself (2026-12-12), not that there is one: its words, its answers once the transcript has them. */
function homeAsk(session) {
  const ask = session.ask || {};
  const what = askWords(session);

  const answers = (ask.labels || []).map((label, index) => `${index + 1} ${label}`).join(' · ');

  return `${esc(what)}${answers ? `<small>${esc(answers)}</small>` : ask.options ? `<small>${ask.options} answers</small>` : ''}`;
}

const HOME_WHY = {
  ask: homeAsk,
  loop: session => lpHomeWhy(session),
  words: session => ticks(esc(session.closing)),
  move: (session, why) => homePrs(session, why.prs || [why.pr]),
  reply: session => ticks(esc(session.lastReply || 'replied')),
  back: session => esc(session.wokeWhy || 'back from its snooze'),
};

/** A chat's PRs on its row (2026-12-14: every one that needs you, not the newest move alone): the most pressing in
 *  full — its step's word, the PR, its title, why —, the others of its step after it, then the other steps', each PR
 *  a link. The repo is named where the chat's PRs span several. */
function homePrs(session, prs) {
  const [first, ...rest] = prs;
  const full = new Set((session.prs || []).map(prRepo)).size > 1;
  const link = pr => prLink(session, pr, { plain: true, full });
  const links = list => list.map(link).join(', ');
  const same = rest.filter(pr => stepK(pr) === stepK(first));

  const others = STEP_ORDER.filter(kind => kind !== stepK(first))
    .map(kind => [kind, rest.filter(pr => stepK(pr) === kind)])
    .filter(([, list]) => list.length)
    .map(([kind, list]) => `<span class="hstep">${stepTag(kind)} ${links(list)}</span>`)
    .join('');

  return `<span class="hstep">${stepTag(stepK(first))} <b>${link(first)}</b>${first.title && first.title !== session.title ? ` ${esc(first.title)}` : ''}${stepWhy(first) ? ` · ${esc(stepWhy(first))}` : ''}${same.length ? ` · and ${links(same)}` : ''}</span>${others}`;
}

// a row and not a button (2026-12-14): the PR it names is a link of its own in it
const homeRow = (session, kind, at, html, step = '') =>
  `<div class="hitem" role="button" tabindex="0" data-id="${esc(session.id)}" data-k="${kind}"${step ? ` data-step="${step}"` : ''} style="${repoStyle(chatColor(session))}" title="${esc([projSaid(session), session.title].filter(Boolean).join(' · '))} — open it"><i class="hg"${kind === 'move' || kind === 'merge' ? '' : ` data-rank="${rankOf(session)}"`} aria-hidden="true"></i><span class="ht">${projSaid(session) ? `<b>${projIcon(session.project)}${esc(session.project)}</b>` : ''}${chatIcon(session)}${ticks(esc(session.title))}</span>${at ? `<time data-at="${esc(at)}"></time>` : '<span></span>'}<span class="hw">${html}</span></div>`;

const several = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** What wants you, as Home lists it and as its heading and its name on the rail count it: the chats by reason, a question
 *  first and the longest wait leading, then the newest first; a loop by its questions, as the sitting takes them. */
function homeWants() {
  // of every chat, not the listed alone: a goal's part has no card, and what it asks is yours all the same
  const wants = [...state.sessions.values()].map(session => [session, wantsWhy(session)]).filter(([, why]) => why);
  const by = Object.fromEntries(HOME_KINDS.map(([kind]) => [kind, wants.filter(([, why]) => why.k === kind)]));

  // …and a chat whose last reply ends on a question (2026-12-24), new to you or not, where nothing more pressing says it
  const first = new Set([...by.ask, ...by.loop, ...by.move, ...by.back].map(([session]) => session.id));

  by.words = sitAll()
    .filter(one => one.session?.closing && !first.has(one.session.id))
    .map(({ session }) => [session, { k: 'words', at: session.closingAt || session.lastReplyAt }]);

  by.reply = by.reply.filter(([session]) => !by.words.some(([other]) => other === session));
  by.ask.sort(([left], [right]) => byWait(left, right));

  for (const kind of ['loop', 'move', 'reply', 'back']) {
    by[kind].sort(([, left], [, right]) => String(right.at || '').localeCompare(String(left.at || '')));
  }

  const wanted = new Set(HOME_KINDS.flatMap(([kind]) => by[kind].map(([session]) => session.id)));

  const loops =
    lpWaiting().filter(run => !run.session).length +
    lgAsking().reduce((sum, loop) => sum + lgIn(loop, 'ask').length, 0) +
    (lp.data?.offers || []).length;

  return { by, wanted, loops, count: wanted.size + loops + (lp.data?.desk || []).length };
}

/** The briefing: what wants you and what is at work, as a paragraph. */
function homeSays(by, work, ready = []) {
  const out = [];
  const rest = [];
  const needs = by.move.flatMap(([, why]) => why.prs || [why.pr]);
  const merges = ready.flatMap(([, prs]) => prs);

  if (by.ask.length) {
    out.push(
      `<em>${by.ask.length === 1 ? `${esc(projSaid(by.ask[0][0]) || 'A chat')} is stopped on a question` : `${by.ask.length} chats are stopped on questions`}</em>.`,
    );
  }

  if (by.words.length) rest.push(`${several(by.words.length, 'chat')} ended on a question`);

  if (needs.length) {
    rest.push(
      needs.length === 1
        ? `<b>${esc(prNum(needs[0]))}</b> needs your ${stepK(needs[0])}`
        : `<b>${needs.length} PRs</b> need you`,
    );
  }

  if (merges.length) {
    rest.push(
      merges.length === 1
        ? `<b>${esc(prNum(merges[0]))}</b> is ready to merge`
        : `${merges.length} PRs are ready to merge`,
    );
  }

  if (by.reply.length) {
    rest.push(`${several(by.reply.length, 'chat')} ${by.reply.length === 1 ? 'has' : 'have'} replied`);
  }

  if (by.back.length) rest.push(`${by.back.length} ${by.back.length === 1 ? 'is' : 'are'} back from a snooze`);

  if (rest.length) {
    const line = rest.length > 1 ? `${rest.slice(0, -1).join(', ')} and ${rest.at(-1)}` : rest[0];

    out.push(`${line[0] === '<' ? line : line[0].toUpperCase() + line.slice(1)}.`);
  }

  const crew = work.filter(session => session.agents).sort((left, right) => right.agents - left.agents)[0];

  out.push(
    work.length
      ? `${several(work.length, 'chat')} ${work.length === 1 ? 'is' : 'are'} at work${crew ? `; ${ticks(esc(crew.title))} has ${several(crew.agents, 'agent')} out` : ''}.`
      : 'Nothing is at work.',
  );

  return out.join(' ');
}

/** GitHub not read: what of this page is old, and what to do about it. `led`: the heading over it says since when. */
function homeBlind(led) {
  if (!state.blind) return '';
  const { head, what, old } = blindSaid();

  return `<p class="hsays">${led ? '' : `<b>${esc(head)}.</b> `}${esc(what)}. ${esc(old)}.</p>`;
}

const HOME_PRS = [
  ['review', 'review', 'reviews'],
  ['fix', 'fix', 'fixes'],
];

/** The reviews and the fixes that wait on you in PRs and stand in no row here (2026-12-31), which a caught up Home left
 *  out. The replies are the sitting's to offer; what is ready to merge is counted in nothing that wants you. */
function homePrsLeft(by) {
  const here = new Set(by.move.flatMap(([, why]) => why.prs || [why.pr]).map(pr => pr.url));
  const rows = (pp.list?.rows || []).filter(row => ppWaitsRow(row) && !row.claude && !here.has(row.url));

  const left = HOME_PRS.map(([step, one, many]) => [rows.filter(row => row.group === step).length, one, many]).filter(
    ([count]) => count,
  );

  const alone = left.length === 1 && left[0][0] === 1;

  return left.length
    ? `<p class="hsays"><button type="button" class="hgo" data-go="prs" title="Open PRs">${left.map(([count, one, many]) => several(count, one, many)).join(' and ')}</button> ${alone ? 'waits' : 'wait'} on you in PRs.</p>`
    : '';
}

/** While you were out (2026-12-12): what came since the window went behind, said first, till put away or a quarter of
 *  an hour on. `home.out` is the lane's (cameBack). */
function homeOut(all) {
  const out = home.out;

  if (!out || Date.now() - out.at > HOME_OUT_MS) return '';

  const iso = new Date(out.since).toISOString();
  const live = all.filter(session => !session.done && !session.muted && !asleep(session));

  // who asks is who does at the top of this page and in the fish's box (sitAll), and is no reply besides
  const asks = new Map(sitAll().map(one => [one.session, one.since]));

  const landed = live.filter(
    session => !asks.has(session) && session.status !== 'working' && (session.lastReplyAt || '') > iso,
  ).length;

  const asked = live.filter(session => asks.get(session) > out.since).length;

  const moved = live
    .flatMap(session => session.prs || [])
    .filter(pr => callsYou(pr) && (pr.turn.movedAt || pr.turn.at || '') > iso).length;

  const woke = live.filter(session => (session.wokeAt || '') > iso).length;

  // your loops that found something meanwhile (2026-12-14), by name
  const ran = (lp.data?.loops || [])
    .filter(loop => loop.last?.found && (loop.last.end || '') > iso)
    .map(loop => loop.name);

  const bits = [
    landed ? `${several(landed, 'reply', 'replies')} landed` : '',
    asked ? `<em>${several(asked, 'question')}</em>` : '',
    moved ? `${several(moved, 'PR')} came round` : '',
    woke ? `${woke} back from a snooze` : '',
    ran.length ? `${ran.length > 2 ? `${ran.length} loops` : ran.map(esc).join(' and ')} found something` : '',
  ].filter(Boolean);

  return bits.length
    ? `<div class="hout"><b>While you were out</b><span>${bits.join(' <s>·</s> ')}</span><button type="button" class="hx" data-go="out" title="Put it away" aria-label="Put it away">${ICON.close}</button></div>`
    : '';
}

function drawHome() {
  const el = $('#home');

  if (!el || state.current) return;

  const all = [...state.sessions.values()].filter(visible);
  const today = home.day;

  const { by, wanted, loops, count } = homeWants();

  // ready to merge (2026-12-14): rows of their own after the ones that need you — said, never counted: an approval
  // un-ticks no chat and is in no badge, so here is where one that is done with its chat is still seen
  const ready = all
    .filter(session => !session.forGood && !session.muted && !asleep(session))
    .map(session => [session, (session.prs || []).filter(pr => pr.home !== false && stepK(pr) === 'merge')])
    .filter(([, prs]) => prs.length)
    .sort(([left], [right]) => byWord(left, right));

  // at work, whatever else they want of you: said and out at sea; a row of its own only for one with none above
  const busy = all.filter(session => !session.done && (session.status === 'working' || inWatch(session))).sort(byWord);
  const atWork = busy.filter(session => !asking(session));
  const work = busy.filter(session => !wanted.has(session.id));

  const live = session =>
    session.status === 'working'
      ? `${session.doing ? `<b>${esc(toolName(session.doing.name))}</b> ${esc(pathTail(session.doing.text, session.cwd))}` : 'thinking'}${session.agents ? ` · ${several(session.agents, 'agent')}` : ''}`
      : esc((session.tasks || []).findLast(task => task.last)?.last || 'watching');

  // a loop's run that waits on you with no chat of its own (2026-12-14): a row of its own among its loop's
  const loopRows = [
    ...lpWaiting()
      .filter(run => !run.session)
      .map(lpHomeRow),
    ...lgHomeRows(), // a loop that asks: one row, however many questions (2026-12-14)
    ...lpOfferRows(), // a ticked chat's loop: keep it? (2026-12-14)
  ];

  const deskRows = sitDeskRows(); // what Claude has ready in the PRs place (2026-12-24)
  const prs = sitPrs().length; // the PRs that want a reply, offered after what asks (2026-12-28)
  const left = homePrsLeft(by);
  const unread = !pp.list && state.desk?.waits; // something waits there, the rows not here yet

  sitRows();

  const mergeRows = ready.length
    ? [
        `<div class="hsec" role="heading" aria-level="3">Ready to merge <span>${ready.reduce((sum, [, prs]) => sum + prs.length, 0)}</span></div>`,
        ...ready.map(([session, prs]) => homeRow(session, 'merge', '', homePrs(session, prs), 'merge')),
      ]
    : [];

  const list = [
    ...HOME_KINDS.flatMap(([kind, said]) => {
      const more = kind === 'loop' ? loopRows : [];

      return [
        ...(by[kind].length + more.length
          ? [
              `<div class="hsec" role="heading" aria-level="3">${said} <span>${kind === 'move' ? by.move.reduce((sum, [, why]) => sum + (why.prs || [why.pr]).length, 0) : by[kind].length + (kind === 'loop' ? loops : 0)}</span></div>`,
              ...by[kind].map(([session, why]) =>
                homeRow(session, kind, why.at, HOME_WHY[kind](session, why), kind === 'move' ? stepK(why.pr) : ''),
              ),
              ...more,
            ]
          : []),
        ...(kind === 'loop' && deskRows.length
          ? [
              `<div class="hsec" role="heading" aria-level="3">Ready in PRs <span>${deskRows.length}</span></div>`,
              ...deskRows,
            ]
          : []),
        ...(kind === 'move' ? mergeRows : []),
      ];
    }),
    ...(work.length
      ? [
          `<div class="hsec work" role="heading" aria-level="3">At work <span>${work.length}</span></div>`,
          ...work
            .slice(0, HOME_WORK_MAX)
            .map(session => homeRow(session, session.status === 'working' ? 'work' : 'watch', '', live(session))),
          ...(work.length > HOME_WORK_MAX ? [`<div class="hmore">and ${work.length - HOME_WORK_MAX} more</div>`] : []),
        ]
      : []),
  ];

  const totals = today?.totals;

  const day = !today
    ? 'Reading the day…'
    : !today.chats?.length
      ? 'Nothing yet today.'
      : `Claude worked <b>${dur(totals.worked)}</b> across ${several(today.chats.length, 'chat')} today.${totals.questions ? ` You answered ${several(totals.questions, 'question')}${totals.median != null ? ` in <b>${dur(totals.median)}</b> on the median` : ''}${totals.longest ? `; the longest waited <em>${dur(totals.longest.ms)}</em>` : ''}.` : ''}`;

  // the sea's canvas outlives every draw: each part is drawn into a box of its own (2026-10-12)
  if (!el.querySelector('.hsea')) {
    el.innerHTML =
      '<canvas class="hsea" role="img" aria-label="An ASCII sunset at sea: a boat for each chat at work, a buoy for each question"></canvas><div class="hin"><div class="hbrief"></div><div class="hloops"></div><div class="hlist"></div><div class="hslack"></div><div class="hhabit"></div><div class="hlunch"></div><div class="hfoot"></div></div>';
  }

  seaTell(atWork.length, by.ask.length);
  seaMount(el.querySelector('.hsea'));

  // each line drawn only when it changed (2026-10-14): a redraw under a press made the press click nothing
  setKids(
    el.querySelector('.hbrief'),
    [
      homeOut(all),
      `<div class="hhead" role="heading" aria-level="2">${count ? `${several(count, 'thing')} ${count === 1 ? 'wants' : 'want'} you` : state.blind ? esc(blindSaid().head) : prs || left || unread ? 'Your chats are all caught up' : 'All caught up'}</div>`,
      sitOffer('', prs),
      homeBlind(!count),
      `<p class="hsays">${homeSays(by, atWork, ready)}</p>`,
      left,
    ].filter(Boolean),
  );

  setKids(el.querySelector('.hloops'), lpHomeBlocks()); // what your loops found (2026-12-14)
  setKids(el.querySelector('.hlist'), list);
  setKids(el.querySelector('.hslack'), slackHomeLines()); // Slack's catch-up (2026-12-24)
  setHtml(el.querySelector('.hhabit'), hbHtml()); // what you repeat, offered (2026-12-24)
  setHtml(el.querySelector('.hlunch'), lunchHomeHtml());

  setKids(el.querySelector('.hfoot'), [
    `<p class="hday">${day}</p>`,
    '<div class="hkeys"><kbd>⌥⌘L</kbd> anything <s>·</s> <kbd>⌥⌘K</kbd> find <s>·</s> <kbd>⌥⌘N</kbd> new <s>·</s> <kbd>?</kbd> keys <s>·</s> <button class="hgo" data-go="tour" title="The board’s main parts, one at a time — a couple of minutes">the tour</button></div>',
  ]);

  fillAges(el);
}

$('#log').addEventListener('click', async event => {
  if (await lpHomeClick(event)) return; // a loop's run, landed here (loops.js)
  const row = event.target.closest('#home .hitem');

  if (row?.dataset.sitAt) return sitOpen(row.dataset.sitAt);
  if (row) return openSession(row.dataset.id, { locate: true });

  if (event.target.closest('#home .hsea')) {
    if (!sea.leap && sea.s && !REDUCED.matches) seaLeap(performance.now());
    return;
  }

  const go = event.target.closest('#home [data-go]')?.dataset.go;

  if (go === 'tour') tourStart();
  else if (go === 'sit') sitOpen('', { prs: true });
  else if (go === 'prs') {
    pp.tab = 'yours';
    ppOpen();
  } else if (go === 'out') {
    home.out = null;
    drawHome();
  }
});

// a row is pressed as a button is: ⏎ or the space bar on it, not on the link inside it
$('#log').addEventListener('keydown', event => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches?.('#home .hitem')) {
    event.preventDefault();
    event.target.click();
  }
});
