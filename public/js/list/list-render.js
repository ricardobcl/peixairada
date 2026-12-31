function renderSessionList(project) {
  const pc = projColor(project);
  const box = $('#sessions');

  if (pc) box.style.setProperty('--repo', pc);
  else box.style.removeProperty('--repo');
  // a filter (FILTERS) narrows the list before anything else counts it, and shows every match, folded or not
  const flt = listFilter();
  const pool = flt ? project.sessions.filter(flt.test) : project.sessions;
  const found = listFound(); // ⌘F's word (2026-12-21, find/list.js) narrows what there is, a filter's own or all
  const every = allLanes(); // …and both show every match, whatever is folded

  // Pinned (2026-11-24, round XXX): under its filter (FILTERS.prio), its chats as a section in your order; the list as
  // it stands has none since 2026-12-16. There a pinned chat leads its lane, the pinned in your order (2026-12-17). The
  // project in view's alone (T5); a snoozed one keeps its slot out of sight (X1), in Snoozed.
  const focus = flt === FILTERS.prio;
  const queue = !!flt?.sort; // one queue in the filter's own order, no lanes (2026-12-12)
  const sec = focus;
  const pIds = new Set(project.sessions.map(session => session.id));

  const pinAt = new Map(state.priority.map((id, at) => [id, at]));
  const pinned = session => pinAt.has(session.id);
  const secIds = new Set(sec ? state.priority.filter(id => pIds.has(id) && !asleep(state.sessions.get(id))) : []);
  const secZz = sec ? state.priority.filter(id => pIds.has(id) && asleep(state.sessions.get(id))).length : 0;
  const inView = session => every || !laneShut(rankOf(session));

  // may let go of a person no longer in view, as it draws the status bar's faces — but a filter over every project's
  // chats neither asks nor is narrowed by one; out of sight under Space, the list keeps the person for when it is back
  // (Space is not narrowed by one)
  const who =
    flt?.scope === 'all'
      ? null
      : (prefs.space ? personIn(pool) : renderPeople(pool.filter(inView)))
        ? prefs.person
        : null;

  // the person narrows the project's chats, not only the filter's
  const narrow = session => !who || hasPerson(session, who);

  const list = pool.filter(session => narrow(session) && (!found || found.test(session)));

  const secCards = state.priority
    .map(id => secIds.has(id) && state.sessions.get(id))
    .filter(session => session && narrow(session) && (!found || found.test(session)));

  const rest = secIds.size ? list.filter(session => !secIds.has(session.id)) : list;
  const counts = {};

  for (const session of list) counts[bucket(session)] = (counts[bucket(session)] || 0) + 1;

  // clauding on top, then ready, done last (2026-09-20: one rule between the live cards and the ready ones, which
  // needs a group above it); inside each group your last touch, newest first. A finished job moves its card
  // into the ready group, where its last prompt puts it. The pinned lead each group, in your order (2026-12-17).
  // Snoozed by when each wakes, the soonest first, one waiting on something after (2026-11-24, round XXX's W1)
  const wakeOrder = (left, right) =>
    rankOf(left) !== 'snoozed'
      ? 0
      : String(left.snooze?.until || '~').localeCompare(String(right.snooze?.until || '~'));

  const byPin = (left, right) => (pinAt.get(left.id) ?? Infinity) - (pinAt.get(right.id) ?? Infinity) || 0; // NaN: neither

  const board = (left, right) =>
    RANK[rankOf(left)] - RANK[rankOf(right)] || byPin(left, right) || wakeOrder(left, right) || byWord(left, right);

  const ordered = rest.slice().sort(board);

  const held = {};
  const seen = {}; // a long lane's newest LANE_CAP (laneMore lets one go), not under a filter

  const shown = ordered.filter(inView).filter(session => {
    // a filter shows every match, folded or not
    const lane = rankOf(session);

    if (every || !CAPPED.has(lane) || laneMore.has(lane)) return true;
    seen[lane] = (seen[lane] || 0) + 1;
    if (seen[lane] <= LANE_CAP || session.id === state.current) return true;
    held[lane] = (held[lane] || 0) + 1;
    return false;
  });

  // No ＋ since 2026-09-28: ⌥⌘N, which opens on
  // the project in view.
  const ranks = shown.map(rankOf);
  const lanes = ordered.map(rankOf); // a lane's head over each group (laneHtml), folded or not

  // …and a day's label over every run of cards from one day in a lane (2026-10-12; under it before, where it read as
  // the next run's): the lane's first card, and every card whose day is not the one before it — but never today's
  // (2026-10-14; a lane all today had none before): a lane's cards are newest first, so the cards over its first label
  // are today's, and the line it took is a card's room. A lane's pinned cards, over its days, have none.
  const days = shown.map(session => (pinned(session) ? '' : dayName(session)));
  const inLane = {};

  for (const lane of lanes) inLane[lane] = (inLane[lane] || 0) + 1;

  // how many of a lane's chats hold a new reply, folded or not (2026-12-17, the new-reply study's X1): said on its head,
  // and a click there shows them alone, a muted one's neither; never under a filter, whose list is its own
  const freshIn = {};

  if (!every) {
    for (const session of ordered) {
      if (freshReply(session) && !session.muted) freshIn[rankOf(session)] = (freshIn[rankOf(session)] || 0) + 1;
    }
  }

  // the timeline's runs: the cards of one day *and* one state group in a row
  tl.runs = [];
  const secOpen = sec && secCards.length; // the section's cards come first in the list: one run of their own

  if (secOpen) tl.runs.push({ g: 'prio', day: '', at: wordAt(secCards[0]), i: 0, n: secCards.length });
  const k0 = secOpen ? secCards.length : 0;

  if (!focus && !queue) {
    shown.forEach((session, index) => {
      const run = tl.runs[tl.runs.length - 1];
      const pin = pinned(session); // a lane's pinned, one run of their own

      if (run && run.g === ranks[index] && run.day === days[index] && run.pin === pin) run.n++;
      else tl.runs.push({ g: ranks[index], day: days[index], at: wordAt(session), i: index + k0, n: 1, pin });
    });
  }

  const dayBefore = index =>
    days[index] &&
    days[index] !== 'Today' &&
    (index === 0 || ranks[index - 1] !== ranks[index] || days[index - 1] !== days[index])
      ? dayHtml(days[index])
      : '';

  // All caught up (2026-10-11): nothing in the project waits on you — no question and no ready chat — while the list
  // still holds something (the clauding, the idle, the done): a still head where the Ready lane goes, before the idle
  // and done lanes. Not under a filter, which is about something else.
  const zero = !every && !list.some(session => ['asking', 'ready'].includes(rankOf(session))) && list.length > 0;

  const items = [];

  // the section's head reads as every lane's, its count beside the name; then a tally of what its cards do, since
  // nothing sorts them by it (T4), cut short first when the list is narrow, and Clear done, which never is (D2)
  // none pinned, its filter says so
  if (sec) {
    const pinned = secCards.length;
    const done = secCards.filter(session => session.done).length;
    const live = secCards.filter(session => !session.done);

    const ask = live.filter(asking).length;
    const work = live.filter(session => bucket(session) === 'working').length;

    const bits = [
      ask ? `<em>${ask} asking</em>` : '',
      work ? `<u>${work} clauding</u>` : '',
      done ? `${done} done` : '',
      secZz ? `+${secZz} snoozed` : '',
    ].filter(Boolean);

    const extra =
      (bits.length ? `<span class="tally">${bits.join(' · ')}</span>` : '') +
      (done
        ? `<button type="button" class="clr" title="${done === 1 ? 'Unpin the ticked chat' : `Unpin the ${done} ticked chats`}">Clear done</button>`
        : '');

    if (pinned || !found) items.push({ key: 'lane:prio', html: laneHtml('prio', pinned, false, true, extra) });

    if (!pinned && !found) {
      items.push({
        key: 'prio:empty',
        html: `<div class="gsep pempty" data-pempty>${secZz ? 'Every pinned chat is snoozed: each comes back to its place' : 'Nothing pinned — ⌥⌘U shows every chat again, then a card’s pin or ⌥⌘I pins one'}</div>`,
      });
    }

    secCards.forEach((session, index) =>
      items.push({ id: session.id, html: cardHtml(session, index, null, secCards.length, found) }),
    );
  }

  const why = session => flt?.why?.(session) || null; // what the filter says of a chat, on its card

  if (queue) {
    shown
      .map(session => [session, why(session)])
      .sort(flt.sort)
      .forEach(([session, said]) => items.push({ id: session.id, html: cardHtml(session, null, said, 0, found) }));
  } else if (!focus) {
    for (const lane of new Set(lanes)) {
      // the lanes present, in rank order: each its head, then its cards unless folded
      if (zero && (lane === 'idle' || lane === 'done') && !items.some(item => item.html === ZERO_HTML)) {
        items.push({ html: ZERO_HTML });
      }

      // a lane's lines keyed by the lane (2026-11-01): its head one node, folded or not, and a day's line the lane's own
      items.push({
        key: `lane:${lane}`,
        html: laneHtml(
          lane,
          inLane[lane],
          !every && laneShut(lane),
          every,
          freshIn[lane] ? newHtml(freshIn[lane], lane) : '',
        ),
      });

      if (every || !laneShut(lane)) {
        shown.forEach((session, index) => {
          if (ranks[index] !== lane) return;
          const dayLine = dayBefore(index);

          if (dayLine) items.push({ key: `day:${lane}:${days[index]}`, html: dayLine });
          items.push({ id: session.id, html: cardHtml(session, null, null, 0, found) });
        });
      }

      if (held[lane] && !laneShut(lane)) items.push({ key: `more:${lane}`, html: moreHtml(lane, held[lane]) });
    }
  }

  if (zero && !items.some(item => item.html === ZERO_HTML)) items.push({ html: ZERO_HTML });

  if (project.key !== ALL && items.length && !found) {
    const othersLine = othersHtml(project);

    if (othersLine) items.push({ key: 'others', html: othersLine });
  }

  const saidLine = found && saidHtml(new Set(list.map(session => session.id))); // the word in what was said (every.js)

  if (saidLine) items.push({ key: 'said', html: saidLine });

  // An empty list (2026-10-11) is the home's fish, resting, over what is empty and the key that fills it — a bubble
  // now and then (the bar's own interval), nothing else moving.
  const [none, how] = found
    ? ['No chat matches', 'by its title, project, branch, PRs, tickets or your last words · esc shows every chat again']
    : flt
      ? [flt.none, flt.how || 'the bar’s × shows every chat again']
      : project.key !== ALL
        ? ['No chats in this project', 'the bar’s × shows every project, or ⌥⌘N starts one']
        : ['No chats yet', '⌥⌘N starts one'];

  if (!found && !flt) bornRows(items, project);
  undoRows(items); // where a chat just ticked stood, its Done · Undo (tick.js)

  const drawn = drawCards(
    items,
    `<div class="none"><span class="nfish">${REST_FISH}</span><b>${esc(none)}</b><span>${esc(how)}</span></div>`,
  );

  fillLive($('#slist'));
  fillAges($('#slist'));
  fillTokens($('#slist'));
  fillAgents();
  fadeSoon(); // the live line first: a wake-up's is an age to fill
  const opening = drawCards.opening;

  drawCards.opening = null;
  if (opening) openRun($('#slist'), opening.g, opening.lr, opening.gap); // a lane opened, its cards filled in
  caughtUp(zero);
  if (drawn) phaseAnims();
  listFindDrawn();
  listChanged();
}
