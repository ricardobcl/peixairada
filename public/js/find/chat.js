// ---- find in a chat (2026-12-21) ------------------------------------------------------------------------------------
// A chat is searched in its transcript, read from the end: the newest match first, ⏎ up to an older one. While Claude
// runs here the drawer is what its tab shows, and a full-screen terminal holds one screen of the conversation; so the
// tab turns to the transcript while the box is open (findsLog, placeLog), Claude working on underneath, and esc brings
// the drawer back as it was. A strip on top says so, and says a question Claude asks meanwhile.
const LOG_WHO = {
  you: '.msg.user, .tool.skcall[data-ts]',
  claude: '.msg.assistant',
  tools: '.tool, .toolgroup',
};

/** What covers the top of a pane's body, for a match to come up clear of it: the box, and the header over the chat. */
const findOver = () => {
  const host = find.box?.getBoundingClientRect();
  const pane = find.box?.parentElement?.getBoundingClientRect();

  return host && pane ? Math.max(0, host.bottom - pane.top) : 0;
};

/** Room for the box over a transcript's first words, or none again: what is in sight stays where it is. */
function findRoom(root, on) {
  if (!root || root.classList.contains('froom') === on) return;
  const { scrollTop, scrollHeight } = root;

  root.classList.toggle('froom', on);
  if (scrollTop > 0) root.scrollTop = scrollTop + root.scrollHeight - scrollHeight;
}

function findStrip(session) {
  const el = find.box.querySelector('.fstrip');
  const under = findsLog(session) && termLive(session);
  const asks = under && asking(session);

  el.hidden = !under;
  el.classList.toggle('asks', !!asks);

  setHtml(
    el,
    !under
      ? ''
      : asks
        ? `<b>Claude is ${esc(askWhat(session))}</b> <button type="button" class="fback">Answer it</button>`
        : `The transcript, while you search. <b>${bucket(session) === 'working' ? 'Claude is still working.' : 'Claude is still here.'}</b> Esc goes back to it.`,
  );
}

// ---- a chat longer than the page has of it (the board keeps the last 800 entries of one): the server says how many
// matches stand before the oldest entry here (server/transcript/whole.mjs), and stepping past the oldest one brings the
// part they are in, the chat drawn on upwards.
const OLDER_ROOM = 12; // entries over the match, so it does not come up as the first thing there is
const OLDER_LEAST = 150; // …and at least so many, or a common word is a fetch a match
const OLDER_DRAW = 600; // drawn at a time, a frame between
const OLDER_FILL = 120; // …where nobody asked for them: a chat just opened
const OLDER_WAIT = 160; // ms a word waits before the server is asked, one typed on asked once

const older = { key: '', before: 0, hits: [], timer: 0, look: '' }; // look: `asking`, or `failed`: none here is not None then

/** The number of the oldest entry on the page, in the chat's whole count. */
const logFrom = () => (logOf.upto == null || logOf.waiting ? 0 : Math.max(0, logOf.upto - state.entries.length));
const olderKey = word => [find.sid, logOf.gen, find.who, word].join('\n');

/** What the server found that is still not on the page: `[entry, times]`, the newest first. */
const olderHits = () =>
  older.key === olderKey(foldWord(find.word)) ? older.hits.filter(([entry]) => entry < logFrom()) : [];

function olderAsk(word) {
  const key = olderKey(word);
  const before = logFrom();

  if (older.key === key && older.before >= before) return;
  clearTimeout(older.timer);
  Object.assign(older, { key: logOf.rest ? '' : key, before, hits: [], look: '' }); // a chat still being read is asked once its numbers are in (olderFill)
  if (!word || !before || logOf.rest) return;
  older.look = 'asking';

  older.timer = setTimeout(async () => {
    try {
      const said = await api(
        'GET',
        `/api/sessions/${find.sid}/find?q=${encodeURIComponent(word)}&who=${find.who}&before=${before}`,
      );

      if (older.key !== key || older.before !== before) return;
      Object.assign(older, { hits: said.hits, look: '' });
      if (!find.on) return; // kept for the box opened again on it

      if (!find.hits.length && said.hits.length) {
        olderStep();
      } // nowhere in what is here: the newest one is up there
      else findSay();
    } catch (error) {
      if (older.key !== key) return;
      Object.assign(older, { key: '', look: 'failed' }); // asked again with the next look
      if (find.on) findSay();
      pageSay('find', `a chat's older part was not searched: ${error.message}`);
    }
  }, OLDER_WAIT);
}

/** The older part in, up to the next match in it, and that match the one you are on. */
async function olderStep() {
  const { key } = older;
  const entries = state.entries;
  const still = () => find.on && older.key === key && state.entries === entries;

  find.busy = true;
  findSay();

  try {
    for (let left = olderHits(); left.length && still(); left = olderHits()) {
      const to = logFrom();
      const from = Math.max(0, Math.min(left[0][0] - OLDER_ROOM, to - OLDER_LEAST));
      const said = await api('GET', `/api/sessions/${find.sid}/entries?from=${from}&to=${to}`);

      if (!still() || logFrom() !== to || said.gen !== logOf.gen) return;

      if (!(await olderDraw(said.entries, still))) return;
      const had = find.at >= 0;

      findRun(); // the one you are on kept, those before it found
      if (had && find.at < 1) continue; // the page reads none there after all: what the server took for one is no word as drawn
      if (find.at < 0) continue;
      if (had) find.at--;
      findLight();
      findGo();
      return;
    }
  } catch (error) {
    pageSay('find', `a chat's older part did not come: ${error.message}`);
  } finally {
    find.busy = false;
    if (find.on) findSay();
  }
}

/** Entries put over the oldest on the page, the last of them first, a frame between; false once `still` says no. */
async function olderDraw(entries, still, many = OLDER_DRAW) {
  for (let end = entries.length, start; end > 0 && still(); end = start) {
    start = Math.max(0, end - many);
    while (start > 0 && entries[start].kind !== 'text') start--; // a run of tool calls is one group: never cut in two
    logOlder(entries.slice(start, end));
    await new Promise(resolve => requestAnimationFrame(resolve));
  }

  return still();
}

/** What comes before, from the chat's entry number `from`, over what is here: the rest of what the board keeps of one just
 *  opened on its end alone (transcript/open.mjs), or a part more at a press (logTop). */
async function olderFill(from) {
  const { current: id, entries } = state;
  const to = logFrom();
  const { gen } = logOf;
  const still = () => state.current === id && state.entries === entries && logOf.gen === gen;

  try {
    const said = from < to && (await api('GET', `/api/sessions/${id}/entries?from=${from}&to=${to}`));

    if (said && still() && logFrom() === to && said.gen === gen) await olderDraw(said.entries, still, OLDER_FILL);
  } catch (error) {
    pageSay('find', `a chat's older part did not come: ${error.message}`);
  }

  if (findsLog(state.sessions.get(state.current))) findAgain();
}

/** The older part in, down to what was said `at` that time. */
async function olderTo(at) {
  const { current: id } = state;

  await logOf.rest?.promise;
  if (state.current !== id) return;
  const { entries } = state;
  const oldest = entries.find(entry => entry.ts);
  const to = logFrom();

  if (!to || !oldest || Date.parse(oldest.ts) <= at) return;

  try {
    const said = await api('GET', `/api/sessions/${id}/entries?since=${at}&to=${to}`);
    const still = () => state.current === id && state.entries === entries;

    if (still() && logFrom() === to && said.gen === logOf.gen) await olderDraw(said.entries, still);
  } catch (error) {
    pageSay('find', `a chat's older part did not come: ${error.message}`);
  }
}

/** The box, open on the chat, on the match in what was said `at` that time; that message in sight when it has none. */
function findAt(at) {
  const said = [...document.querySelectorAll('#log > :is(.msg, .skcall)[data-ts]')].filter(
    el => Date.parse(/** @type {HTMLElement} */ (el).dataset.ts) === at,
  );

  const place = find.hits.findIndex(hit => said.some(el => el.contains(hit.startContainer)));

  if (place < 0) return said[0]?.scrollIntoView({ block: 'center' });
  find.at = place;
  findLight();
  findGo();
  findSay();
}

const LOG_FIND = findKind({
  id: 'log',
  hint: 'In this chat',
  newest: true,
  who: true,
  takes: key => key === 'chat',
  host: findPane,
  root: () => $('#log'),
  over: findOver,
  take: el => find.who === 'all' || !!el.closest(LOG_WHO[find.who]),
  slow: () => state.entries.length > 400,
  more: () => olderHits().reduce((sum, [, times]) => sum + times, 0),
  count: () => ((logOf.rest || older.look === 'asking') && !find.hits.length ? '…' : null), // none in its end alone is not None yet
  part: () => older.look === 'failed',
  ran: olderAsk,

  step(dir) {
    if (!olderHits().length) return false;
    if (dir > 0 && find.at <= 0) olderStep();
    else if (dir > 0 || find.at < find.hits.length - 1) return false;
    return true; // the newest one: round to the oldest is past what is here
  },

  open() {
    syncTerm(openChat()); // the drawer steps aside
    findRoom($('#log'), true);
  },

  kept: findStrip,

  shut() {
    const session = openChat();

    findRoom($('#log'), false);

    if (session) syncTerm(session); // …and is back: the box is no longer on this chat (findsLog)
  },
});

// the Sub-agents tab: the reports, else the transcript of the agent picked, else the list
const findAgents = () =>
  $(agsAt(ags.sid).view === 'reports' ? '#agv .agsr' : agvSeen() ? '#agv .agvlog' : '#agv .agsl');

findKind({
  id: 'agent',
  hint: 'In this chat’s sub-agents',
  newest: true,
  takes: key => key === 'agents',
  host: findPane,
  root: findAgents,
  over: findOver,
  open: () => findRoom(findAgents(), true),
  shut: () => {
    for (const box of document.querySelectorAll('#agv .froom')) findRoom(box, false);
  },
});
